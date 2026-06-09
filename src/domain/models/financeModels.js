export function normalizeTransaction(raw = {}) {
  const type = raw.type === 'income' ? 'income' : 'expense';
  const amount = Number(raw.amount || 0);
  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const parsedDate = new Date(raw.date || Date.now());
  const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  return {
    id: String(raw.id || ''),
    amount: safeAmount,
    category: String(raw.category || '').trim() || 'Uncategorized',
    date: safeDate.toISOString(),
    goalId: String(raw.goalId || '').trim(),
    merchantName: String(raw.merchantName || raw.merchant || '').trim(),
    note: String(raw.note || '').trim(),
    isRecurring: Boolean(raw.isRecurring),
    source: String(raw.source || '').trim(),
    type,
  };
}

export function normalizeCategory(raw = {}) {
  const budget = Number(raw.budget || 0);
  const spent = Number(raw.spent || 0);

  return {
    id: String(raw.id || raw.name || '').trim().toLowerCase().replace(/\s+/g, '-'),
    name: String(raw.name || '').trim(),
    budget: Number.isFinite(budget) ? Math.max(0, budget) : 0,
    rollover: Boolean(raw.rollover),
    spent: Number.isFinite(spent) ? Math.max(0, spent) : 0,
  };
}

export function normalizeGoal(raw = {}) {
  const targetAmount = Number(raw.targetAmount || 0);
  const currentAmount = Number(raw.currentSaved ?? raw.currentAmount ?? 0);
  const deadlineDate = raw.deadline ? new Date(raw.deadline) : null;
  const rawPriority = String(raw.priority || '').toLowerCase();
  const priority = rawPriority === 'high' || rawPriority === 'low' || rawPriority === 'medium'
    ? rawPriority
    : Number(raw.priority || 3) <= 2
      ? 'high'
      : Number(raw.priority || 3) >= 4
        ? 'low'
        : 'medium';
  const priorityRank = priority === 'high' ? 1 : priority === 'medium' ? 2 : 3;

  return {
    id: String(raw.id || ''),
    name: String(raw.title || raw.name || '').trim(),
    title: String(raw.title || raw.name || '').trim(),
    targetAmount: Number.isFinite(targetAmount) ? Math.max(0, targetAmount) : 0,
    currentAmount: Number.isFinite(currentAmount) ? Math.max(0, currentAmount) : 0,
    currentSaved: Number.isFinite(currentAmount) ? Math.max(0, currentAmount) : 0,
    deadline: deadlineDate && !Number.isNaN(deadlineDate.getTime()) ? deadlineDate.toISOString() : null,
    priority,
    priorityRank,
    paused: Boolean(raw.paused),
    createdAt: raw.createdAt?.toDate?.()?.toISOString?.() || raw.createdAt || null,
  };
}

export function normalizeUserFinanceProfile(raw = {}) {
  return {
    savingsRate: Number(raw.savingsRate || 0),
    consistencyScore: Number(raw.consistencyScore || 0),
    overspendCount: Number(raw.overspendCount || 0),
    healthScore: Number(raw.healthScore || 0),
    hasHealthScoreData: Boolean(raw.hasHealthScoreData),
  };
}

export function normalizeAIContext(raw = {}) {
  return {
    spendingPatterns: raw.spendingPatterns || {},
    monthlyAverages: raw.monthlyAverages || {},
    goalStatus: raw.goalStatus || {},
    budgetRecommendations: raw.budgetRecommendations || [],
    savingsOpportunity: raw.savingsOpportunity || [],
    recurringTransactions: raw.recurringTransactions || [],
    anomalies: raw.anomalies || [],
    smartGoals: raw.smartGoals || [],
    affordabilitySnapshot: raw.affordabilitySnapshot || {},
  };
}
