import { auth } from '../config/firebase';

const AI_CHAT_ENDPOINT = process.env.EXPO_PUBLIC_AI_CHAT_ENDPOINT;
const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
const GEMINI_MODEL = process.env.EXPO_PUBLIC_GEMINI_MODEL || 'gemini-2.5-flash-lite';
const OLLAMA_BASE_URL = process.env.EXPO_PUBLIC_OLLAMA_BASE_URL;
const OLLAMA_MODEL = process.env.EXPO_PUBLIC_OLLAMA_MODEL || 'llama3.2';
const REQUEST_TIMEOUT_MS = 25000;
const DEFAULT_SYSTEM_PROMPT =
  'You are a personal finance assistant inside a budgeting app. Give concise, practical advice based on the user context. Use plain language, avoid pretending to know facts not present in the context, and never claim guarantees about financial outcomes.';
const AI_LANGUAGE_MAP = {
  en: { code: 'en', name: 'English', nativeName: 'English' },
  hi: { code: 'hi', name: 'Hindi', nativeName: '\u0939\u093f\u0902\u0926\u0940' },
  te: { code: 'te', name: 'Telugu', nativeName: '\u0c24\u0c46\u0c32\u0c41\u0c17\u0c41' },
  ta: { code: 'ta', name: 'Tamil', nativeName: '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd' },
  kn: { code: 'kn', name: 'Kannada', nativeName: '\u0c95\u0ca8\u0ccd\u0ca8\u0ca1' },
};

function toSafeNumber(value) {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

function resolveAiLanguage(languageCode = 'en', languageName) {
  const normalizedCode = String(languageCode || 'en').trim().toLowerCase();
  const match = AI_LANGUAGE_MAP[normalizedCode] || AI_LANGUAGE_MAP.en;

  return {
    ...match,
    requestedName: languageName || match.name,
  };
}

function normalizeAiReplyText(text) {
  return String(text || '')
    .replace(/US\$\s*(\d[\d,]*(?:\.\d+)?)/g, '\u20B9$1')
    .replace(/\$\s*(\d[\d,]*(?:\.\d+)?)/g, '\u20B9$1');
}

function buildFinanceContextPayload(financeContext = {}) {
  const {
    totals = {},
    monthlySummary = [],
    topCategories = [],
    overspendAlerts = [],
    trendAnalysis = {},
    savingsPrediction = {},
    languageCode = 'en',
    languageName = 'English',
  } = financeContext;
  const language = resolveAiLanguage(languageCode, languageName);

  return {
    language: language.name,
    languageCode: language.code,
    languageNativeName: language.nativeName,
    currency: {
      code: 'INR',
      symbol: '\u20B9',
    },
    totals: {
      totalIncome: toSafeNumber(totals.totalIncome),
      totalExpense: toSafeNumber(totals.totalExpense),
      balance: toSafeNumber(totals.balance),
    },
    latestMonth: monthlySummary[0]
      ? {
          month: monthlySummary[0].month,
          income: toSafeNumber(monthlySummary[0].income),
          expense: toSafeNumber(monthlySummary[0].expense),
          net: toSafeNumber(monthlySummary[0].net),
        }
      : null,
    topCategories: topCategories.slice(0, 3).map((item) => ({
      name: item.name || 'Unknown',
      spent: toSafeNumber(item.spent),
    })),
    overspendCount: overspendAlerts.length,
    savingsTrend: trendAnalysis.savingsTrend || 'stable',
    projectedSavings: toSafeNumber(savingsPrediction.projectedSavings),
  };
}

function parseReply(payload) {
  if (typeof payload?.message?.content === 'string' && payload.message.content.trim()) {
    return payload.message.content.trim();
  }

  if (typeof payload?.reply === 'string' && payload.reply.trim()) {
    return payload.reply.trim();
  }

  if (typeof payload?.message === 'string' && payload.message.trim()) {
    return payload.message.trim();
  }

  if (typeof payload?.content === 'string' && payload.content.trim()) {
    return payload.content.trim();
  }

  throw new Error('AI response format is invalid.');
}

function buildSystemMessage(financeContext = {}) {
  const contextPayload = buildFinanceContextPayload(financeContext);

  return {
    role: 'system',
    content: `${DEFAULT_SYSTEM_PROMPT}

Reply entirely in ${contextPayload.language} (${contextPayload.languageCode}).
Match the app language in every reply unless the user explicitly asks for a different language.
Use Indian Rupees (INR) and the \u20B9 symbol for all money amounts.
Do not use the dollar sign unless the user is specifically asking about US dollars.

Current finance summary:
${JSON.stringify(contextPayload, null, 2)}`,
  };
}

function buildChatMessages(messages, financeContext) {
  return [
    buildSystemMessage(financeContext),
    ...messages.map((message) => ({
      role: message.role === 'assistant' ? 'assistant' : 'user',
      content: String(message.content || '').trim(),
    })),
  ].filter((message) => message.content);
}

function parseGeminiReply(payload) {
  const text = payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part?.text)
    .filter(Boolean)
    .join('\n')
    .trim();

  if (text) {
    return text;
  }

  const blockReason = payload?.promptFeedback?.blockReason;
  if (blockReason) {
    throw new Error(`Gemini blocked this prompt (${blockReason}).`);
  }

  throw new Error('Gemini response format is invalid.');
}

function buildGeminiContents(messages, financeContext) {
  const [systemMessage, ...chatMessages] = buildChatMessages(messages, financeContext);

  return {
    systemInstruction: {
      parts: [{ text: systemMessage.content }],
    },
    contents: chatMessages.map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    })),
  };
}

async function requestGeminiChat({ messages, financeContext, signal }) {
  if (!GEMINI_API_KEY) {
    throw new Error('Gemini is not configured. Add EXPO_PUBLIC_GEMINI_API_KEY in .env.');
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    GEMINI_MODEL
  )}:generateContent`;
  const payload = buildGeminiContents(messages, financeContext);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': GEMINI_API_KEY,
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    const suffix = details ? `: ${details.slice(0, 160)}` : '';
    throw new Error(`Gemini request failed (${response.status})${suffix}`);
  }

  return parseGeminiReply(await response.json());
}

async function requestOllamaChat({ messages, financeContext, signal }) {
  if (!OLLAMA_BASE_URL) {
    throw new Error(
      'Ollama is not configured. Add EXPO_PUBLIC_OLLAMA_BASE_URL and EXPO_PUBLIC_OLLAMA_MODEL in .env.'
    );
  }

  const response = await fetch(`${OLLAMA_BASE_URL.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      stream: false,
      messages: buildChatMessages(messages, financeContext),
    }),
    signal,
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    const suffix = details ? `: ${details.slice(0, 120)}` : '';
    throw new Error(`Ollama request failed (${response.status})${suffix}`);
  }

  return parseReply(await response.json());
}

async function requestCustomEndpointChat({ messages, financeContext, signal }) {
  if (!AI_CHAT_ENDPOINT) {
    throw new Error(
      'AI chat is not configured. Add EXPO_PUBLIC_OLLAMA_BASE_URL or EXPO_PUBLIC_AI_CHAT_ENDPOINT in .env.'
    );
  }

  const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
  const response = await fetch(AI_CHAT_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({
      messages,
      financeContext: buildFinanceContextPayload(financeContext),
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`AI request failed (${response.status})`);
  }

  return parseReply(await response.json());
}

export async function requestAiChatReply({ messages, financeContext }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    if (GEMINI_API_KEY) {
      const reply = await requestGeminiChat({
        messages,
        financeContext,
        signal: controller.signal,
      });
      return normalizeAiReplyText(reply);
    }

    if (OLLAMA_BASE_URL) {
      const reply = await requestOllamaChat({
        messages,
        financeContext,
        signal: controller.signal,
      });
      return normalizeAiReplyText(reply);
    }

    const reply = await requestCustomEndpointChat({
      messages,
      financeContext,
      signal: controller.signal,
    });
    return normalizeAiReplyText(reply);
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('AI request timed out. Try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
