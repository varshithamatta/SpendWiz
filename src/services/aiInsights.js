import { simulateAffordability } from '../domain/logic/financeCalculations';

function roundCurrency(value) {
  return Math.round(Number(value || 0));
}

function fallbackTranslator(_key, params = {}) {
  return params.defaultValue || '';
}

export async function getBudgetInsights({
  totals,
  monthlySummary,
  overspendAlerts,
  topCategories,
  budgetRecommendations = [],
  savingsOpportunity = [],
  anomalies = [],
  recurringTransactions = [],
  goals = [],
  t = fallbackTranslator,
}) {
  const currentMonth = monthlySummary?.[0];
  if (!currentMonth) {
    return [t('generated.aiInsights.addTransactions', { defaultValue: 'Add transactions to generate personalized financial guidance.' })];
  }

  const insights = [];
  const net = currentMonth.income - currentMonth.expense;
  if (net < 0) {
    insights.push(t('generated.aiInsights.monthlyDeficit', { defaultValue: 'You are in a monthly deficit. Reduce variable spending this week.' }));
  } else if (net === 0) {
    insights.push(t('generated.aiInsights.breakEven', { defaultValue: 'You are currently break-even. Aim for a small weekly surplus.' }));
  } else {
    insights.push(
      t('generated.aiInsights.monthlySurplus', {
        amount: roundCurrency(net),
        defaultValue: `You are on track with an estimated surplus of ${roundCurrency(net)} this month.`,
      })
    );
  }

  if (overspendAlerts?.length) {
    insights.push(
      t('generated.aiInsights.overspendingDetected', {
        count: overspendAlerts.length,
        defaultValue: `Overspending detected in ${overspendAlerts.length} category(ies). Rebalance your budgets.`,
      })
    );
  }

  if (topCategories?.[0]?.name) {
    insights.push(
      t('generated.aiInsights.highestSpendCategory', {
        category: topCategories[0].name,
        defaultValue: `Highest spend category this month: ${topCategories[0].name}.`,
      })
    );
  }

  if (budgetRecommendations?.[0]?.message) {
    insights.push(budgetRecommendations[0].message);
  }

  if (savingsOpportunity?.[0]?.amount > 0) {
    insights.push(
      t('generated.aiInsights.savingsOpportunity', {
        amount: roundCurrency(savingsOpportunity[0].amount),
        category: savingsOpportunity[0].category,
        defaultValue: `Savings opportunity: reallocate about ${roundCurrency(savingsOpportunity[0].amount)} from ${savingsOpportunity[0].category}.`,
      })
    );
  }

  if (anomalies?.length) {
    insights.push(
      t('generated.aiInsights.unusualTransactions', {
        count: anomalies.length,
        defaultValue: `${anomalies.length} unusual transaction(s) detected. Review recent spending spikes.`,
      })
    );
  }

  if (recurringTransactions?.length) {
    insights.push(
      t('generated.aiInsights.recurringPayments', {
        count: recurringTransactions.length,
        defaultValue: `${recurringTransactions.length} recurring payment(s) detected. Check subscriptions monthly.`,
      })
    );
  }

  const riskyGoal = goals.find((goal) => goal.feasibility && goal.feasibility !== 'Achievable');
  if (riskyGoal) {
    insights.push(
      t('generated.aiInsights.riskyGoal', {
        name: riskyGoal.title || riskyGoal.name,
        feasibility: riskyGoal.feasibility.toLowerCase(),
        recommendation: riskyGoal.recommendation,
        defaultValue: `${riskyGoal.title || riskyGoal.name} is ${riskyGoal.feasibility.toLowerCase()}. ${riskyGoal.recommendation}`,
      })
    );
  }

  if (totals.totalIncome > 0 && totals.totalExpense > totals.totalIncome * 0.8) {
    insights.push(
      t('generated.aiInsights.expensesHigh', {
        defaultValue: 'Expenses exceed 80% of income. Delay non-essential purchases.',
      })
    );
  }

  return insights;
}

export async function canIAffordThis({ itemCost, monthlyIncome, fixedCosts, variableCosts }) {
  return simulateAffordability({
    itemCost,
    monthlyIncome,
    monthlyFixedCosts: fixedCosts,
    monthlyVariableCosts: variableCosts,
  });
}
