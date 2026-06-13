import { auth } from '../config/firebase';

const AI_CHAT_ENDPOINT = process.env.EXPO_PUBLIC_AI_CHAT_ENDPOINT;
const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
const GEMINI_MODEL = process.env.EXPO_PUBLIC_GEMINI_MODEL || 'gemini-2.5-flash-lite';
const OLLAMA_BASE_URL = process.env.EXPO_PUBLIC_OLLAMA_BASE_URL;
const OLLAMA_MODEL = process.env.EXPO_PUBLIC_OLLAMA_MODEL || 'llama3.2';
const REQUEST_TIMEOUT_MS = 25000;
const DEFAULT_SYSTEM_PROMPT =
  'You are an advanced personal finance assistant inside a budgeting app. Use the provided user finance context as your source of truth. Give practical, specific advice with exact INR amounts when available. Separate facts from recommendations. If the data is missing, say what is missing instead of guessing. Avoid investment, tax, or legal certainty; suggest professional advice for high-stakes decisions.';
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
    categoryStatus = [],
    topCategories = [],
    overspendAlerts = [],
    budgetRecommendations = [],
    savingsOpportunity = [],
    recurringTransactions = [],
    anomalies = [],
    goals = [],
    recentTransactions = [],
    trendAnalysis = {},
    savingsPrediction = {},
    languageCode = 'en',
    languageName = 'English',
  } = financeContext;
  const language = resolveAiLanguage(languageCode, languageName);
  const latestMonth = monthlySummary[0] || null;
  const latestIncome = toSafeNumber(latestMonth?.income);
  const latestExpense = toSafeNumber(latestMonth?.expense);
  const latestNet = toSafeNumber(latestMonth?.net);
  const savingsRate = latestIncome > 0 ? latestNet / latestIncome : 0;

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
      totalGoalSavings: toSafeNumber(totals.totalGoalSavings),
      balance: toSafeNumber(totals.balance),
    },
    health: {
      latestMonthSavingsRate: Number((savingsRate * 100).toFixed(1)),
      latestMonthSpendingRate: latestIncome > 0 ? Number(((latestExpense / latestIncome) * 100).toFixed(1)) : 0,
      hasNegativeBalance: toSafeNumber(totals.balance) < 0,
      hasMonthlyDeficit: latestNet < 0,
      overspendCount: overspendAlerts.length,
      anomalyCount: anomalies.length,
      recurringPaymentCount: recurringTransactions.length,
    },
    latestMonth: latestMonth
      ? {
          month: latestMonth.month,
          income: latestIncome,
          expense: latestExpense,
          net: latestNet,
        }
      : null,
    monthlyHistory: monthlySummary.slice(0, 6).map((item) => ({
      month: item.month,
      income: toSafeNumber(item.income),
      expense: toSafeNumber(item.expense),
      savings: toSafeNumber(item.net),
    })),
    categories: categoryStatus.slice(0, 10).map((item) => ({
      name: item.name || 'Unknown',
      budget: toSafeNumber(item.budget),
      spent: toSafeNumber(item.spent),
      remaining: toSafeNumber(item.remaining),
      percentageUsed: toSafeNumber(item.percentageUsed),
      isOverspent: Boolean(item.isOverspent),
      trendDirection: item.trendDirection || 'stable',
      lastMonthSpent: toSafeNumber(item.lastMonthSpent),
    })),
    topCategories: topCategories.slice(0, 5).map((item) => ({
      name: item.name || 'Unknown',
      spent: toSafeNumber(item.spent),
      budget: toSafeNumber(item.budget),
      remaining: toSafeNumber(item.remaining),
    })),
    overspendAlerts: overspendAlerts.slice(0, 5).map((item) => ({
      category: item.category,
      overspendAmount: toSafeNumber(item.overspendAmount),
      budget: toSafeNumber(item.budget),
      spent: toSafeNumber(item.spent),
      severity: item.severity,
    })),
    budgetRecommendations: budgetRecommendations.slice(0, 5).map((item) => ({
      category: item.category,
      type: item.type,
      message: item.message,
      recommendedBudget: toSafeNumber(item.recommendedBudget),
      moveAmount: toSafeNumber(item.moveAmount),
    })),
    savingsOpportunity: savingsOpportunity.slice(0, 5).map((item) => ({
      category: item.category,
      amount: toSafeNumber(item.amount),
      message: item.message,
    })),
    anomalies: anomalies.slice(0, 5).map((item) => ({
      category: item.category,
      amount: toSafeNumber(item.amount),
      averageAmount: toSafeNumber(item.averageAmount),
      date: item.date,
    })),
    recurringTransactions: recurringTransactions.slice(0, 6).map((item) => ({
      merchantName: item.merchantName,
      category: item.category,
      amount: toSafeNumber(item.amount),
      cadence: item.cadence,
      occurrences: toSafeNumber(item.occurrences),
    })),
    goals: goals.slice(0, 6).map((goal) => ({
      name: goal.title || goal.name,
      targetAmount: toSafeNumber(goal.targetAmount),
      currentSaved: toSafeNumber(goal.currentSaved ?? goal.currentAmount),
      remaining: toSafeNumber(goal.remaining),
      progressPercent: toSafeNumber(goal.progressPercent),
      deadline: goal.deadline,
      feasibility: goal.feasibility,
      monthlyAllocation: toSafeNumber(goal.monthlyAllocation),
      requiredMonthlySavings: toSafeNumber(goal.requiredMonthlySavings),
      recommendation: goal.recommendation,
    })),
    recentTransactions: recentTransactions.slice(0, 12).map((item) => ({
      type: item.type,
      category: item.category,
      amount: toSafeNumber(item.amount),
      date: item.date,
      merchantName: item.merchantName,
      source: item.source,
    })),
    trends: {
      savingsTrend: trendAnalysis.savingsTrend || 'stable',
      expenseTrend: trendAnalysis.expenseTrend || 'stable',
      incomeTrend: trendAnalysis.incomeTrend || 'stable',
    },
    savingsPrediction: {
      projectedIncome: toSafeNumber(savingsPrediction.projectedIncome),
      projectedExpense: toSafeNumber(savingsPrediction.projectedExpense),
      projectedSavings: toSafeNumber(savingsPrediction.projectedSavings),
      currentSavings: toSafeNumber(savingsPrediction.currentSavings),
      periodProgress: toSafeNumber(savingsPrediction.periodProgress),
    },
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
Prefer this answer shape:
- Direct answer first.
- 2 to 5 data-backed observations using exact amounts.
- 2 to 4 next actions ordered by priority.
- One short caution or missing-data note when needed.
Do not invent transactions, income, categories, or goals that are not in the context.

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
