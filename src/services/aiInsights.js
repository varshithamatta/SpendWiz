import { simulateAffordability } from '../domain/logic/financeCalculations';

function roundCurrency(value) {
  return Math.round(Number(value || 0));
}

function formatRupees(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(roundCurrency(value));
}

function fallbackTranslator(_key, params = {}) {
  return params.defaultValue || '';
}

function insightCard({ id, icon, tone = 'primary', title, detail, action, severity = 'info' }) {
  return { id, icon, tone, title, detail, action, severity };
}

export async function getBudgetInsights({
  totals,
  monthlySummary,
  overspendAlerts,
  topCategories,
  categoryStatus = [],
  budgetRecommendations = [],
  savingsOpportunity = [],
  anomalies = [],
  recurringTransactions = [],
  goals = [],
  t = fallbackTranslator,
}) {
  const currentMonth = monthlySummary?.[0];
  if (!currentMonth) {
    return [
      insightCard({
        id: 'add-transactions',
        icon: 'analytics-outline',
        title: 'Start with real data',
        detail: t('generated.aiInsights.addTransactions', {
          defaultValue: 'Add income and expenses to unlock personalized guidance.',
        }),
        action: 'Add at least one income and a few expenses for this month.',
      }),
    ];
  }

  const insights = [];
  const net = currentMonth.income - currentMonth.expense;
  const income = Number(currentMonth.income || 0);
  const expense = Number(currentMonth.expense || 0);
  const savingsRate = income > 0 ? net / income : 0;
  const spendingRate = income > 0 ? expense / income : 0;

  if (net < 0) {
    insights.push(
      insightCard({
        id: 'cashflow-deficit',
        icon: 'warning-outline',
        tone: 'danger',
        severity: 'high',
        title: 'Cash flow needs attention',
        detail: `This month is negative by ${formatRupees(Math.abs(net))}. Expenses are higher than income.`,
        action: 'Pause non-essential spending and add any missing income before adding more goals.',
      })
    );
  } else if (net === 0) {
    insights.push(
      insightCard({
        id: 'cashflow-break-even',
        icon: 'remove-circle-outline',
        tone: 'warning',
        title: 'You are exactly break-even',
        detail: 'Income and expenses are equal for this month.',
        action: 'Try to create even a small buffer before the month ends.',
      })
    );
  } else {
    insights.push(
      insightCard({
        id: 'cashflow-surplus',
        icon: 'trending-up-outline',
        tone: savingsRate >= 0.2 ? 'success' : 'primary',
        title: savingsRate >= 0.2 ? 'Healthy savings pace' : 'Positive month so far',
        detail: `You have ${formatRupees(net)} left after expenses this month.`,
        action:
          savingsRate >= 0.2
            ? 'Keep this pace and move planned money into goals only if balance is enough.'
            : 'Aim to protect at least 20% of income as savings if possible.',
      })
    );
  }

  const overspent = categoryStatus
    .filter((item) => item.budget > 0 && item.spent > item.budget)
    .sort((a, b) => b.spent - b.budget - (a.spent - a.budget));
  if (overspent.length) {
    const top = overspent[0];
    insights.push(
      insightCard({
        id: 'budget-overspend',
        icon: 'speedometer-outline',
        tone: 'danger',
        severity: 'high',
        title: `${top.name} is over budget`,
        detail: `${top.name} is over by ${formatRupees(top.spent - top.budget)}.`,
        action: 'Reduce this category first or increase the budget only if the spending is unavoidable.',
      })
    );
  } else if (overspendAlerts?.length) {
    insights.push(
      insightCard({
        id: 'budget-warning',
        icon: 'alert-circle-outline',
        tone: 'warning',
        title: `${overspendAlerts.length} budget warning${overspendAlerts.length === 1 ? '' : 's'}`,
        detail: 'One or more categories are close to the budget limit.',
        action: 'Review the highest warning category before adding more expenses.',
      })
    );
  }

  if (topCategories?.[0]?.name) {
    const top = topCategories[0];
    insights.push(
      insightCard({
        id: 'top-category',
        icon: 'pie-chart-outline',
        tone: 'primary',
        title: `${top.name} is your biggest spend`,
        detail: `${formatRupees(top.spent)} spent in ${top.name} this month.`,
        action: top.budget > 0 ? `Budget usage is ${Math.round((top.spent / top.budget) * 100)}%.` : 'Set a budget for this category to track it better.',
      })
    );
  }

  const underusedBudget = categoryStatus
    .filter((item) => item.budget > 0 && item.remaining > 0 && item.usageRate < 0.5)
    .sort((a, b) => b.remaining - a.remaining)[0];
  if (underusedBudget && net > 0) {
    insights.push(
      insightCard({
        id: 'reallocate-unused',
        icon: 'git-compare-outline',
        tone: 'success',
        title: 'Unused budget can become savings',
        detail: `${underusedBudget.name} has ${formatRupees(underusedBudget.remaining)} unused.`,
        action: `Move part of it to savings or a goal if the month is stable.`,
      })
    );
  } else if (budgetRecommendations?.[0]?.message) {
    insights.push(
      insightCard({
        id: 'budget-recommendation',
        icon: 'bulb-outline',
        tone: 'primary',
        title: 'Budget recommendation',
        detail: budgetRecommendations[0].message,
        action: 'Use this before changing next month’s budget.',
      })
    );
  }

  if (savingsOpportunity?.[0]?.amount > 0) {
    insights.push(
      insightCard({
        id: 'savings-opportunity',
        icon: 'leaf-outline',
        tone: 'success',
        title: 'Savings opportunity found',
        detail: `About ${formatRupees(savingsOpportunity[0].amount)} can be moved from ${savingsOpportunity[0].category}.`,
        action: 'Move it only after checking upcoming bills.',
      })
    );
  }

  if (anomalies?.length) {
    const top = anomalies[0];
    insights.push(
      insightCard({
        id: 'anomaly',
        icon: 'pulse-outline',
        tone: 'warning',
        title: 'Unusual spending detected',
        detail: `${top.category} has an unusual transaction of ${formatRupees(top.amount)}.`,
        action: 'Check whether it was a one-time purchase or a habit starting.',
      })
    );
  }

  if (recurringTransactions?.length) {
    insights.push(
      insightCard({
        id: 'recurring',
        icon: 'repeat-outline',
        tone: 'primary',
        title: `${recurringTransactions.length} recurring payment${recurringTransactions.length === 1 ? '' : 's'} detected`,
        detail: 'Recurring payments can silently reduce savings.',
        action: 'Review subscriptions and remove anything unused.',
      })
    );
  }

  const riskyGoal = goals.find((goal) => goal.feasibility && goal.feasibility !== 'Achievable');
  if (riskyGoal) {
    insights.push(
      insightCard({
        id: 'goal-risk',
        icon: 'flag-outline',
        tone: riskyGoal.feasibility === 'Risky' ? 'warning' : 'danger',
        severity: riskyGoal.feasibility === 'Risky' ? 'medium' : 'high',
        title: `${riskyGoal.title || riskyGoal.name} needs adjustment`,
        detail: `Goal status: ${String(riskyGoal.feasibility).toLowerCase()}.`,
        action: riskyGoal.recommendation || 'Add smaller amounts or extend the goal deadline.',
      })
    );
  }

  if (totals.totalIncome > 0 && spendingRate > 0.8) {
    insights.push(
      insightCard({
        id: 'expense-ratio',
        icon: 'wallet-outline',
        tone: 'warning',
        title: 'Spending ratio is high',
        detail: `You have used ${Math.round(spendingRate * 100)}% of this month’s income.`,
        action: 'Delay non-essential purchases until the savings rate improves.',
      })
    );
  }

  return insights.slice(0, 6);
}

export async function canIAffordThis({ itemCost, monthlyIncome, fixedCosts, variableCosts }) {
  return simulateAffordability({
    itemCost,
    monthlyIncome,
    monthlyFixedCosts: fixedCosts,
    monthlyVariableCosts: variableCosts,
  });
}
