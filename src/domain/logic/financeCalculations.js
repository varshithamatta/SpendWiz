import {
  normalizeAIContext,
  normalizeCategory,
  normalizeGoal,
  normalizeTransaction,
  normalizeUserFinanceProfile,
} from '../models/financeModels';

function monthKeyFromDate(dateValue) {
  const date = new Date(dateValue);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthWindow(referenceDate = new Date()) {
  const now = new Date(referenceDate);
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return { start, end: now };
}

function getPreviousMonthWindow(referenceDate = new Date()) {
  const now = new Date(referenceDate);
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  return { start, end };
}

function isWithinWindow(dateValue, window) {
  const date = new Date(dateValue);
  return date >= window.start && date <= window.end;
}

function toCategoryKey(value) {
  return String(value || 'Uncategorized').trim().toLowerCase();
}

function getBudgetStatus(usageRate) {
  if (usageRate > 0.9) return 'danger';
  if (usageRate >= 0.7) return 'warning';
  return 'safe';
}

function getStatusMessage(category) {
  if (category.budget <= 0) return 'No budget set yet';
  if (category.isOverspent) {
    return `Budget exceeded by ${Math.round(category.spent - category.budget)}`;
  }
  if (category.usageRate >= 0.8) {
    return `${Math.round(category.usageRate * 100)}% budget used`;
  }
  return 'Staying within budget';
}

function getTransactionMerchant(item) {
  return String(item.merchantName || item.note || item.category || '').trim();
}

function daysBetween(a, b) {
  return Math.abs(new Date(a) - new Date(b)) / (1000 * 60 * 60 * 24);
}

function getGoalWeight(goal) {
  if (goal.priority === 'high') return 6;
  if (goal.priority === 'medium') return 3;
  return 1;
}

function getMonthsUntil(dateValue, referenceDate = new Date()) {
  if (!dateValue) return null;
  const deadline = new Date(dateValue);
  if (Number.isNaN(deadline.getTime())) return null;
  const ms = deadline - referenceDate;
  return Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24 * 30)));
}

function addMonths(dateValue, months) {
  const date = new Date(dateValue);
  date.setMonth(date.getMonth() + Math.max(0, Math.ceil(months)));
  return date.toISOString();
}

export function calculateTotals(transactions) {
  const normalized = transactions.map((item) => normalizeTransaction(item));

  return normalized.reduce(
    (acc, item) => {
      if (item.type === 'income') acc.totalIncome += item.amount;
      else acc.totalExpense += item.amount;
      acc.balance = acc.totalIncome - acc.totalExpense;
      return acc;
    },
    { totalIncome: 0, totalExpense: 0, balance: 0 }
  );
}

export function buildMonthlySummary(transactions) {
  const normalized = transactions.map((item) => normalizeTransaction(item));
  const grouped = normalized.reduce((acc, item) => {
    const month = monthKeyFromDate(item.date);
    if (!acc[month]) {
      acc[month] = { month, income: 0, expense: 0, net: 0, categories: {} };
    }

    if (item.type === 'income') acc[month].income += item.amount;
    else acc[month].expense += item.amount;

    const categoryKey = String(item.category || 'Uncategorized');
    acc[month].categories[categoryKey] = (acc[month].categories[categoryKey] || 0) + item.amount;
    acc[month].net = acc[month].income - acc[month].expense;
    return acc;
  }, {});

  return Object.values(grouped).sort((a, b) => (a.month < b.month ? 1 : -1));
}

export function calculateCategorySpending(transactions, categories) {
  const normalizedCategories = categories.map((item) => normalizeCategory(item));
  const expenseItems = transactions
    .map((item) => normalizeTransaction(item))
    .filter((item) => item.type === 'expense');
  const currentWindow = getMonthWindow();
  const previousWindow = getPreviousMonthWindow();
  const currentMonthExpenses = expenseItems.filter((item) => isWithinWindow(item.date, currentWindow));
  const previousMonthExpenses = expenseItems.filter((item) => isWithinWindow(item.date, previousWindow));

  const spentByCategory = currentMonthExpenses.reduce((acc, item) => {
    const key = toCategoryKey(item.category);
    acc[key] = (acc[key] || 0) + item.amount;
    return acc;
  }, {});

  const previousSpentByCategory = previousMonthExpenses.reduce((acc, item) => {
    const key = toCategoryKey(item.category);
    acc[key] = (acc[key] || 0) + item.amount;
    return acc;
  }, {});

  const categoryMap = new Map();
  normalizedCategories.forEach((category) => {
    if (category.name) categoryMap.set(toCategoryKey(category.name), category);
  });
  currentMonthExpenses.forEach((item) => {
    const key = toCategoryKey(item.category);
    if (!categoryMap.has(key)) {
      categoryMap.set(key, normalizeCategory({ name: item.category, budget: 0 }));
    }
  });

  return Array.from(categoryMap.values()).map((category) => {
    const key = toCategoryKey(category.name);
    const spent = spentByCategory[key] || 0;
    const lastMonthSpent = previousSpentByCategory[key] || 0;
    const remaining = category.budget > 0 ? category.budget - spent : 0;
    const rolloverAmount = category.rollover && remaining > 0 ? remaining : 0;
    const usageRate = category.budget > 0 ? spent / category.budget : 0;
    const trendAmount = spent - lastMonthSpent;
    const status = getBudgetStatus(usageRate);
    const isOverspent = category.budget > 0 && spent > category.budget;

    return {
      ...category,
      limit: category.budget,
      spent,
      remaining,
      percentageUsed: Math.round(usageRate * 100),
      lastMonthSpent,
      trendAmount,
      trendDirection: trendAmount > 0 ? 'up' : trendAmount < 0 ? 'down' : 'stable',
      rolloverAmount,
      usageRate,
      status,
      statusMessage: getStatusMessage({ ...category, spent, budget: category.budget, usageRate, isOverspent }),
      isOverspent,
    };
  });
}

export function validateBudgetPlan(categories, monthlyIncome) {
  const normalized = categories.map((item) => normalizeCategory(item));
  const totalBudget = normalized.reduce((sum, item) => sum + item.budget, 0);
  const errors = [];

  const names = normalized.map((item) => item.name.toLowerCase());
  if (new Set(names).size !== names.length) {
    errors.push('Category names must be unique.');
  }

  if (normalized.some((item) => !item.name)) {
    errors.push('Category name cannot be empty.');
  }

  return {
    isValid: errors.length === 0,
    errors,
    totalBudget,
  };
}

export function detectOverspend(categoryStatus) {
  return categoryStatus
    .filter((item) => item.budget > 0 && (item.isOverspent || item.usageRate >= 0.8))
    .map((item) => {
      const isExceeded = item.isOverspent;
      return {
        id: `${item.id}-${isExceeded ? 'overspend' : 'warning'}`,
        type: isExceeded ? 'exceeded' : 'warning',
        category: item.name,
        overspendAmount: Math.max(0, item.spent - item.budget),
        budget: item.budget,
        spent: item.spent,
        percentageUsed: item.percentageUsed,
        message: isExceeded
          ? `You exceeded ${item.name} budget by ${Math.round(item.spent - item.budget)}`
          : `You've used ${item.percentageUsed}% of ${item.name} budget`,
        severity: isExceeded && item.spent > item.budget * 1.2 ? 'high' : item.usageRate >= 0.9 ? 'medium' : 'low',
      };
    })
    .sort((a, b) => b.spent / Math.max(1, b.budget) - a.spent / Math.max(1, a.budget));
}

export function calculateSavingsPrediction(transactions, referenceDate = new Date()) {
  const normalized = transactions.map((item) => normalizeTransaction(item));
  const { start, end } = getMonthWindow(referenceDate);
  const msElapsed = Math.max(1, end - start);
  const monthEnd = new Date(end.getFullYear(), end.getMonth() + 1, 1);
  const msInMonth = Math.max(1, monthEnd - start);
  const progress = Math.min(1, msElapsed / msInMonth);

  const monthItems = normalized.filter((item) => {
    const date = new Date(item.date);
    return date >= start && date <= end;
  });

  const monthTotals = calculateTotals(monthItems);
  const projectedIncome = progress > 0 ? monthTotals.totalIncome / progress : 0;
  const projectedExpense = progress > 0 ? monthTotals.totalExpense / progress : 0;

  return {
    projectedIncome,
    projectedExpense,
    projectedSavings: projectedIncome - projectedExpense,
    currentSavings: monthTotals.totalIncome - monthTotals.totalExpense,
    periodProgress: progress,
  };
}

export function simulateAffordability({
  itemCost,
  monthlyIncome,
  monthlyFixedCosts,
  monthlyVariableCosts,
  minimumBufferRate = 0.1,
}) {
  const cost = Math.max(0, Number(itemCost || 0));
  const income = Math.max(0, Number(monthlyIncome || 0));
  const fixed = Math.max(0, Number(monthlyFixedCosts || 0));
  const variable = Math.max(0, Number(monthlyVariableCosts || 0));

  const buffer = income * Math.max(0, minimumBufferRate);
  const disposable = income - fixed - variable - buffer;
  const remainingAfterPurchase = disposable - cost;

  return {
    canAfford: remainingAfterPurchase >= 0,
    disposable,
    remainingAfterPurchase,
    recommendedMaxSpend: Math.max(0, disposable),
    buffer,
  };
}

export function analyzeTrends(monthlySummary) {
  const recent = [...monthlySummary].slice(0, 6).reverse();
  if (recent.length < 2) {
    return {
      savingsTrend: 'stable',
      expenseTrend: 'stable',
      incomeTrend: 'stable',
      points: recent,
    };
  }

  const compare = (field) => {
    const first = recent[0][field] || 0;
    const last = recent[recent.length - 1][field] || 0;
    if (last > first * 1.05) return 'up';
    if (last < first * 0.95) return 'down';
    return 'stable';
  };

  return {
    savingsTrend: compare('net'),
    expenseTrend: compare('expense'),
    incomeTrend: compare('income'),
    points: recent,
  };
}

export function calculateHealthScore({ savingsRate, consistencyScore, overspendCount }) {
  const weighted =
    Math.max(0, Math.min(100, savingsRate * 100)) * 0.45 +
    Math.max(0, Math.min(100, consistencyScore)) * 0.35 +
    Math.max(0, 100 - overspendCount * 12) * 0.2;

  return Math.round(Math.max(0, Math.min(100, weighted)));
}

export function buildBudgetSuggestions(transactions, categories, referenceDate = new Date()) {
  const normalized = transactions.map((item) => normalizeTransaction(item));
  const normalizedCategories = categories.map((item) => normalizeCategory(item));
  const thirtyDaysAgo = new Date(referenceDate);
  thirtyDaysAgo.setDate(referenceDate.getDate() - 30);

  const recentExpenses = normalized.filter((item) => {
    const date = new Date(item.date);
    return item.type === 'expense' && date >= thirtyDaysAgo && date <= referenceDate;
  });

  const spentByCategory = recentExpenses.reduce((acc, item) => {
    const key = toCategoryKey(item.category);
    if (!acc[key]) acc[key] = { category: item.category, spent: 0, count: 0 };
    acc[key].spent += item.amount;
    acc[key].count += 1;
    return acc;
  }, {});

  normalizedCategories.forEach((category) => {
    const key = toCategoryKey(category.name);
    if (!spentByCategory[key]) {
      spentByCategory[key] = { category: category.name, spent: 0, count: 0 };
    }
  });

  const total = Object.values(spentByCategory).reduce((sum, item) => sum + item.spent, 0);

  return Object.values(spentByCategory)
    .map((item) => {
      const fixedCategory = ['rent', 'loan', 'emi'].some((word) => item.category.toLowerCase().includes(word));
      const suggestedBudget = fixedCategory ? item.spent : Math.ceil((item.spent * 1.1) / 100) * 100;
      return {
        category: item.category,
        spentLast30Days: item.spent,
        transactionCount: item.count,
        suggestedBudget,
        suggestedPercent: total > 0 ? Math.round((item.spent / total) * 100) : 0,
        reason: fixedCategory
          ? 'Fixed recurring category based on recent spending'
          : item.spent > 0
            ? 'Based on your last 30 days with a small buffer'
            : 'No recent spending yet',
      };
    })
    .sort((a, b) => b.spentLast30Days - a.spentLast30Days);
}

export function detectRecurringTransactions(transactions, referenceDate = new Date()) {
  const ninetyDaysAgo = new Date(referenceDate);
  ninetyDaysAgo.setDate(referenceDate.getDate() - 90);
  const normalized = transactions
    .map((item) => normalizeTransaction(item))
    .filter((item) => item.type === 'expense' && new Date(item.date) >= ninetyDaysAgo)
    .sort((a, b) => new Date(a.date) - new Date(b.date));

  const groups = normalized.reduce((acc, item) => {
    const merchant = getTransactionMerchant(item).toLowerCase();
    const amountBucket = Math.round(item.amount / 50) * 50;
    const key = `${merchant || toCategoryKey(item.category)}:${amountBucket}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  const recurringIds = new Set();
  const recurringTransactions = [];

  Object.values(groups).forEach((group) => {
    if (group.length < 2) return;
    const intervals = group.slice(1).map((item, index) => daysBetween(item.date, group[index].date));
    const monthlyLike = intervals.some((days) => days >= 25 && days <= 35);
    const weeklyLike = intervals.some((days) => days >= 6 && days <= 8);
    if (!monthlyLike && !weeklyLike) return;

    group.forEach((item) => recurringIds.add(item.id));
    recurringTransactions.push({
      id: group[group.length - 1].id,
      merchantName: getTransactionMerchant(group[group.length - 1]),
      category: group[group.length - 1].category,
      amount: group[group.length - 1].amount,
      cadence: monthlyLike ? 'monthly' : 'weekly',
      occurrences: group.length,
    });
  });

  return { recurringIds, recurringTransactions };
}

export function detectAnomalies(transactions, referenceDate = new Date()) {
  const ninetyDaysAgo = new Date(referenceDate);
  ninetyDaysAgo.setDate(referenceDate.getDate() - 90);
  const normalized = transactions
    .map((item) => normalizeTransaction(item))
    .filter((item) => item.type === 'expense' && new Date(item.date) >= ninetyDaysAgo)
    .sort((a, b) => new Date(a.date) - new Date(b.date));

  const byCategory = normalized.reduce((acc, item) => {
    const key = toCategoryKey(item.category);
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  const anomalyIds = new Set();
  const anomalies = [];

  Object.values(byCategory).forEach((group) => {
    if (group.length < 3) return;
    group.forEach((item) => {
      const previous = group.filter((candidate) => new Date(candidate.date) < new Date(item.date));
      if (previous.length < 2) return;
      const avg = previous.reduce((sum, candidate) => sum + candidate.amount, 0) / previous.length;
      const threshold = Math.max(avg * 2, avg + 1000);
      if (item.amount <= threshold) return;
      anomalyIds.add(item.id);
      anomalies.push({
        id: item.id,
        category: item.category,
        amount: item.amount,
        averageAmount: avg,
        date: item.date,
        message: `${item.category} spend is unusually high compared with your recent average`,
      });
    });
  });

  return { anomalyIds, anomalies: anomalies.slice(-5).reverse() };
}

export function buildBudgetRecommendations(categoryStatus, budgetSuggestions) {
  const suggestionMap = new Map(budgetSuggestions.map((item) => [toCategoryKey(item.category), item]));
  const recommendations = [];

  categoryStatus.forEach((category) => {
    const suggestion = suggestionMap.get(toCategoryKey(category.name));
    if (category.isOverspent) {
      const recommendedBudget = Math.max(category.budget, suggestion?.suggestedBudget || category.spent);
      recommendations.push({
        id: `${category.id}-increase`,
        category: category.name,
        type: 'increase_or_reduce',
        recommendedBudget,
        message: `Increase ${category.name} budget to about ${recommendedBudget} or reduce spending next month.`,
      });
      return;
    }

    if (category.budget > 0 && category.usageRate < 0.5 && category.remaining > 0) {
      const moveAmount = Math.round(category.remaining * 0.5);
      recommendations.push({
        id: `${category.id}-reallocate`,
        category: category.name,
        type: 'reallocate',
        moveAmount,
        message: `${category.name} is under budget. Consider moving ${moveAmount} to savings.`,
      });
      return;
    }

    if (suggestion && suggestion.suggestedBudget > category.budget * 1.2) {
      recommendations.push({
        id: `${category.id}-suggestion`,
        category: category.name,
        type: 'suggest_budget',
        recommendedBudget: suggestion.suggestedBudget,
        message: `Recent spending suggests a ${category.name} budget near ${suggestion.suggestedBudget}.`,
      });
    }
  });

  if (recommendations.length === 0) {
    recommendations.push({
      id: 'within-budget',
      category: 'Overall',
      type: 'encouragement',
      message: 'Great job staying within budget.',
    });
  }

  return recommendations.slice(0, 5);
}

export function buildSavingsOpportunity(categoryStatus) {
  return categoryStatus
    .filter((item) => item.budget > 0 && item.remaining > 0 && item.usageRate < 0.75)
    .sort((a, b) => b.remaining - a.remaining)
    .slice(0, 3)
    .map((item) => ({
      category: item.name,
      amount: Math.round(item.remaining * 0.5),
      message: `Move unused ${item.name} budget toward savings`,
    }));
}

export function simulateSmartAffordability({ itemCost, totals, savingsPrediction, categoryStatus }) {
  const fixedCosts = categoryStatus
    .filter((item) => ['rent', 'loan', 'emi'].some((word) => item.name.toLowerCase().includes(word)))
    .reduce((sum, item) => sum + item.budget, 0);
  const variableCosts = Math.max(0, savingsPrediction.projectedExpense - fixedCosts);
  const result = simulateAffordability({
    itemCost,
    monthlyIncome: Math.max(totals.totalIncome, savingsPrediction.projectedIncome),
    monthlyFixedCosts: fixedCosts,
    monthlyVariableCosts: variableCosts,
  });

  return {
    ...result,
    verdict: result.remainingAfterPurchase >= result.buffer
      ? 'Affordable'
      : result.canAfford
        ? 'Risky'
        : 'Not recommended',
  };
}

export function buildSmartGoals(goals, transactions, monthlySummary, referenceDate = new Date()) {
  const normalizedGoals = goals.map((item) => normalizeGoal(item));
  const normalizedTransactions = transactions.map((item) => normalizeTransaction(item));
  const visibleGoals = normalizedGoals.filter((goal) => goal.targetAmount > 0);
  const activeGoals = visibleGoals.filter((goal) => !goal.paused);
  const ninetyDaysAgo = new Date(referenceDate);
  ninetyDaysAgo.setDate(referenceDate.getDate() - 90);
  const contributionTotals = new Map();
  const recentContributionTotals = new Map();

  normalizedTransactions
    .filter((item) => item.source === 'goal-contribution' && item.goalId)
    .forEach((item) => {
      contributionTotals.set(item.goalId, (contributionTotals.get(item.goalId) || 0) + item.amount);

      if (new Date(item.date) >= ninetyDaysAgo) {
        recentContributionTotals.set(item.goalId, (recentContributionTotals.get(item.goalId) || 0) + item.amount);
      }
    });

  const totalWeight = activeGoals.reduce((sum, goal) => sum + getGoalWeight(goal), 0) || 1;

  const allocated = activeGoals
    .slice()
    .sort((a, b) => a.priorityRank - b.priorityRank || String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')))
    .map((goal) => {
      const share = getGoalWeight(goal) / totalWeight;
      const currentSaved = Math.max(0, contributionTotals.get(goal.id) ?? goal.currentSaved ?? goal.currentAmount ?? 0);
      const monthlyAllocation = (recentContributionTotals.get(goal.id) || 0) / 3;
      const remaining = Math.max(0, goal.targetAmount - currentSaved);
      const monthsToGoal = monthlyAllocation > 0 ? Math.ceil(remaining / monthlyAllocation) : null;
      const predictedCompletionDate = monthsToGoal === null ? null : addMonths(referenceDate, monthsToGoal);
      const monthsUntilDeadline = getMonthsUntil(goal.deadline, referenceDate);
      const requiredMonthlySavings = monthsUntilDeadline && monthsUntilDeadline > 0 ? remaining / monthsUntilDeadline : remaining;
      const feasible =
        remaining <= 0
          ? 'Achievable'
          : !goal.deadline
            ? monthlyAllocation > 0 ? 'Achievable' : 'Risky'
            : monthlyAllocation >= requiredMonthlySavings
              ? 'Achievable'
              : monthlyAllocation >= requiredMonthlySavings * 0.65
                ? 'Risky'
                : 'Not achievable';
      const progress = goal.targetAmount > 0 ? Math.min(1, currentSaved / goal.targetAmount) : 0;
      const suggestedIncrease = Math.max(0, Math.ceil(requiredMonthlySavings - monthlyAllocation));
      const extensionMonths =
        goal.deadline && monthlyAllocation > 0 && feasible !== 'Achievable'
          ? Math.max(1, Math.ceil(remaining / monthlyAllocation) - Math.max(1, monthsUntilDeadline || 1))
          : 0;

      return {
        ...goal,
        currentSaved,
        currentAmount: currentSaved,
        remaining,
        progress,
        progressPercent: Math.round(progress * 100),
        monthlyAllocation,
        allocationPercent: Math.round(share * 100),
        requiredMonthlySavings,
        monthsToGoal,
        predictedCompletionDate,
        feasibility: feasible,
        milestone:
          progress >= 1
            ? 'complete'
            : progress >= 0.5
              ? 'halfway'
              : 'active',
        recommendation:
          remaining <= 0
            ? 'Goal completed. Great job staying consistent.'
            : feasible === 'Achievable'
              ? `At this pace, you can reach this goal in ${monthsToGoal || 0} month${monthsToGoal === 1 ? '' : 's'}.`
              : suggestedIncrease > 0
                ? `Increase savings by ${Math.ceil(suggestedIncrease)} per month to stay on track.`
                : `Extend deadline by ${extensionMonths} month${extensionMonths === 1 ? '' : 's'} to reduce pressure.`,
        suggestedIncrease,
        extensionMonths,
      };
    });

  const pausedGoals = visibleGoals
    .filter((goal) => goal.paused)
    .map((goal) => ({
      ...goal,
      currentSaved: Math.max(0, contributionTotals.get(goal.id) ?? goal.currentSaved ?? goal.currentAmount ?? 0),
      currentAmount: Math.max(0, contributionTotals.get(goal.id) ?? goal.currentSaved ?? goal.currentAmount ?? 0),
      remaining: Math.max(
        0,
        goal.targetAmount - Math.max(0, contributionTotals.get(goal.id) ?? goal.currentSaved ?? goal.currentAmount ?? 0)
      ),
      progress:
        goal.targetAmount > 0
          ? Math.min(
              1,
              Math.max(0, contributionTotals.get(goal.id) ?? goal.currentSaved ?? goal.currentAmount ?? 0) / goal.targetAmount
            )
          : 0,
      progressPercent:
        goal.targetAmount > 0
          ? Math.round(
              Math.min(
                1,
                Math.max(0, contributionTotals.get(goal.id) ?? goal.currentSaved ?? goal.currentAmount ?? 0) / goal.targetAmount
              ) * 100
            )
          : 0,
      monthlyAllocation: 0,
      allocationPercent: 0,
      requiredMonthlySavings: 0,
      monthsToGoal: null,
      predictedCompletionDate: null,
      feasibility: 'Paused',
      milestone: 'paused',
      recommendation: 'Goal is paused. Resume when you want to allocate savings again.',
      suggestedIncrease: 0,
      extensionMonths: 0,
    }));

  return [...allocated, ...pausedGoals].sort(
    (a, b) => a.priorityRank - b.priorityRank || String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'))
  );
}

export function calculateConsistencyScore(transactions, referenceDate = new Date()) {
  const normalized = transactions.map((item) => normalizeTransaction(item));
  const ninetyDaysAgo = new Date(referenceDate);
  ninetyDaysAgo.setDate(referenceDate.getDate() - 90);

  const recentExpenses = normalized.filter((item) => {
    const date = new Date(item.date);
    return item.type === 'expense' && date >= ninetyDaysAgo && date <= referenceDate;
  });

  if (recentExpenses.length === 0) return 50;

  const byWeek = recentExpenses.reduce((acc, item) => {
    const date = new Date(item.date);
    const day = date.getDay();
    const monday = new Date(date);
    monday.setDate(date.getDate() - ((day + 6) % 7));
    const key = monday.toISOString().slice(0, 10);
    acc[key] = (acc[key] || 0) + item.amount;
    return acc;
  }, {});

  const weeklyTotals = Object.values(byWeek);
  const avg = weeklyTotals.reduce((sum, value) => sum + value, 0) / weeklyTotals.length;
  if (avg <= 0) return 50;

  const variance = weeklyTotals.reduce((sum, value) => sum + (value - avg) ** 2, 0) / weeklyTotals.length;
  const coefficient = Math.sqrt(variance) / avg;
  const rawScore = 100 - coefficient * 100;
  return Math.round(Math.max(0, Math.min(100, rawScore)));
}

export function hasEnoughHealthScoreData(transactions, monthlySummary, referenceDate = new Date()) {
  const currentMonth = monthlySummary?.[0] || { income: 0 };
  if ((currentMonth.income || 0) <= 0) return false;

  const normalized = transactions.map((item) => normalizeTransaction(item));
  const ninetyDaysAgo = new Date(referenceDate);
  ninetyDaysAgo.setDate(referenceDate.getDate() - 90);

  const recentExpenses = normalized.filter((item) => {
    const date = new Date(item.date);
    return item.type === 'expense' && date >= ninetyDaysAgo && date <= referenceDate;
  });

  if (recentExpenses.length < 3) return false;

  const activeWeeks = new Set(
    recentExpenses.map((item) => {
      const date = new Date(item.date);
      const day = date.getDay();
      const monday = new Date(date);
      monday.setDate(date.getDate() - ((day + 6) % 7));
      return monday.toISOString().slice(0, 10);
    })
  );

  return activeWeeks.size >= 2;
}

export function buildFinanceState({ transactions, categories, goals }) {
  const normalizedTransactions = transactions.map((item) => normalizeTransaction(item));
  const analysisTransactions = normalizedTransactions.filter((item) => item.source !== 'goal-contribution');
  const { recurringIds, recurringTransactions } = detectRecurringTransactions(analysisTransactions);
  const { anomalyIds, anomalies } = detectAnomalies(analysisTransactions);
  const smartTransactions = normalizedTransactions.map((item) => ({
    ...item,
    isRecurring: item.isRecurring || recurringIds.has(item.id),
    isAnomaly: anomalyIds.has(item.id),
  }));

  const totals = calculateTotals(smartTransactions);
  const monthlySummary = buildMonthlySummary(smartTransactions);
  const categoryStatus = calculateCategorySpending(smartTransactions, categories);
  const overspendAlerts = detectOverspend(categoryStatus);
  const savingsPrediction = calculateSavingsPrediction(smartTransactions);
  const trendAnalysis = analyzeTrends(monthlySummary);
  const budgetSuggestions = buildBudgetSuggestions(smartTransactions, categories);
  const budgetRecommendations = buildBudgetRecommendations(categoryStatus, budgetSuggestions);
  const savingsOpportunity = buildSavingsOpportunity(categoryStatus);
  const smartGoals = buildSmartGoals(goals, smartTransactions, monthlySummary);
  const affordabilitySnapshot = simulateSmartAffordability({
    itemCost: 0,
    totals,
    savingsPrediction,
    categoryStatus,
  });

  const currentMonth = monthlySummary[0] || { income: 0, expense: 0, net: 0 };
  const savingsRate = currentMonth.income > 0 ? currentMonth.net / currentMonth.income : 0;
  const consistencyScore = calculateConsistencyScore(smartTransactions);
  const hasHealthScoreData = hasEnoughHealthScoreData(smartTransactions, monthlySummary);
  const healthScore = hasHealthScoreData
    ? calculateHealthScore({
        savingsRate,
        consistencyScore,
        overspendCount: overspendAlerts.length,
      })
    : 0;

  const userFinanceProfile = normalizeUserFinanceProfile({
    savingsRate,
    consistencyScore,
    overspendCount: overspendAlerts.length,
    healthScore,
    hasHealthScoreData,
  });

  const aiContext = normalizeAIContext({
    spendingPatterns: trendAnalysis,
    budgetRecommendations,
    savingsOpportunity,
    recurringTransactions,
    anomalies,
    smartGoals,
    affordabilitySnapshot,
    monthlyAverages: {
      income: monthlySummary.length
        ? monthlySummary.reduce((sum, month) => sum + month.income, 0) / monthlySummary.length
        : 0,
      expense: monthlySummary.length
        ? monthlySummary.reduce((sum, month) => sum + month.expense, 0) / monthlySummary.length
        : 0,
    },
    goalStatus: smartGoals.reduce((acc, goal) => {
      if (!goal.id) return acc;
      acc[goal.id] = {
        progress: goal.progress,
        remaining: goal.remaining,
        deadline: goal.deadline,
        feasibility: goal.feasibility,
        recommendation: goal.recommendation,
      };
      return acc;
    }, {}),
  });

  const topCategories = categoryStatus
    .slice()
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 3);

  return {
    transactions: smartTransactions,
    totals,
    monthlySummary,
    categoryStatus,
    overspendAlerts,
    budgetSuggestions,
    budgetRecommendations,
    savingsOpportunity,
    recurringTransactions,
    anomalies,
    affordabilitySnapshot,
    savingsPrediction,
    trendAnalysis,
    userFinanceProfile,
    aiContext,
    topCategories,
    goals: smartGoals,
  };
}
