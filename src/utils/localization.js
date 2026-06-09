import i18n from '../i18n';
import { formatCurrency } from './format';

const LOCALE_BY_LANGUAGE = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
};

const CATEGORY_KEY_MAP = {
  salary: 'salary',
  freelance: 'freelance',
  investments: 'investments',
  other: 'other',
  food: 'food',
  transport: 'transport',
  rent: 'rent',
  utilities: 'utilities',
  shopping: 'shopping',
  health: 'health',
  savings: 'savings',
};

const PRIORITY_KEY_MAP = {
  high: 'high',
  medium: 'medium',
  low: 'low',
};

const FEASIBILITY_KEY_MAP = {
  Achievable: 'achievable',
  Risky: 'risky',
  Paused: 'paused',
  'Not achievable': 'notAchievable',
};

export function getLocaleTag(language = i18n.language) {
  return LOCALE_BY_LANGUAGE[language] || LOCALE_BY_LANGUAGE.en;
}

export function getCategoryLabel(category, t) {
  const key = CATEGORY_KEY_MAP[String(category || '').trim().toLowerCase()];
  return key ? t(`labels.categories.${key}`) : String(category || '').trim();
}

export function getPriorityLabel(priority, t) {
  const key = PRIORITY_KEY_MAP[String(priority || '').trim().toLowerCase()] || 'medium';
  return t(`labels.priorities.${key}`);
}

export function getFeasibilityLabel(value, t) {
  const key = FEASIBILITY_KEY_MAP[String(value || '').trim()] || 'notAchievable';
  return t(`labels.feasibility.${key}`);
}

export function getBudgetStatusLabel(status, t) {
  if (status === 'danger') return t('labels.status.danger');
  if (status === 'warning') return t('labels.status.warning');
  return t('labels.status.safe');
}

export function getBudgetStatusMessage(category, t) {
  if (Number(category?.budget || 0) <= 0) return t('generated.budget.noBudget');
  if (category?.isOverspent) {
    return t('generated.budget.exceededBy', {
      amount: formatCurrency(Math.max(0, Number(category.spent || 0) - Number(category.budget || 0))),
    });
  }
  if (Number(category?.usageRate || 0) >= 0.8) {
    return t('generated.budget.usedPercent', {
      percent: Math.round(Number(category.usageRate || 0) * 100),
    });
  }
  return t('generated.budget.withinBudget');
}

export function getOverspendAlertText(alert, t) {
  if (alert?.type === 'exceeded') {
    return t('generated.budget.alertExceeded', {
      category: getCategoryLabel(alert.category, t),
      amount: formatCurrency(alert.overspendAmount),
    });
  }

  return t('generated.budget.alertWarning', {
    category: getCategoryLabel(alert.category, t),
    percent: alert.percentageUsed || 0,
  });
}

export function getBudgetRecommendationText(item, t) {
  if (item?.type === 'increase_or_reduce') {
    return t('generated.recommendations.increaseBudget', {
      category: getCategoryLabel(item.category, t),
      amount: formatCurrency(item.recommendedBudget || 0),
    });
  }

  if (item?.type === 'reallocate') {
    return t('generated.recommendations.reallocateToSavings', {
      category: getCategoryLabel(item.category, t),
      amount: formatCurrency(item.moveAmount || 0),
    });
  }

  if (item?.type === 'suggest_budget') {
    return t('generated.recommendations.suggestBudget', {
      category: getCategoryLabel(item.category, t),
      amount: formatCurrency(item.recommendedBudget || 0),
    });
  }

  return t('generated.recommendations.encouragement');
}

export function getSavingsOpportunityText(item, t) {
  return t('generated.recommendations.moveUnusedBudget', {
    category: getCategoryLabel(item.category, t),
    amount: formatCurrency(item.amount || 0),
  });
}

export function getRecurringTransactionText(item, t) {
  return t('generated.reports.recurringDetected', {
    cadence: t(`labels.periods.${item?.cadence === 'weekly' ? 'weekly' : 'monthly'}`),
    merchant: item?.merchantName || getCategoryLabel(item?.category, t),
    amount: formatCurrency(item?.amount || 0),
  });
}

export function getAnomalyText(item, t) {
  return t('generated.reports.anomalyDetected', {
    category: getCategoryLabel(item?.category, t),
    amount: formatCurrency(item?.amount || 0),
  });
}

export function getGoalRecommendationText(goal, t) {
  if ((goal?.remaining || 0) <= 0) {
    return t('generated.goals.completed');
  }

  if (goal?.feasibility === 'Achievable') {
    return t('generated.goals.achievablePace', {
      months: goal?.monthsToGoal || 0,
      suffix: goal?.monthsToGoal === 1 ? '' : 's',
    });
  }

  if (goal?.suggestedIncrease > 0) {
    return t('generated.goals.increaseSavings', {
      amount: formatCurrency(Math.ceil(goal.suggestedIncrease)),
    });
  }

  return t('generated.goals.extendDeadline', {
    months: goal?.extensionMonths || 0,
    suffix: goal?.extensionMonths === 1 ? '' : 's',
  });
}
