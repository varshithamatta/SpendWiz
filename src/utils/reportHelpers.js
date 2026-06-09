import { formatCurrency } from './format';
import { getCategoryLabel, getFeasibilityLabel, getGoalRecommendationText } from './localization';

export function getHealthLabel(score, t) {
  if (score >= 75) return t('reports.healthGood');
  if (score >= 50) return t('reports.healthAverage');
  return t('reports.healthNeedsImprovement');
}

export function getAffordabilityLabel(result, t) {
  if (!result) return '';
  if (result.canAfford && result.remainingAfterPurchase >= result.buffer) return t('reports.affordable');
  if (result.canAfford) return t('reports.risky');
  return t('reports.notRecommended');
}

export function getKeyInsight({ topCategories, currentMonth, previousMonth, t }) {
  if (topCategories[0]?.name && currentMonth.expense > 0) {
    const topSpendShare = Math.round((topCategories[0].spent / Math.max(1, currentMonth.expense)) * 100);
    return {
      title: t('reports.keyInsightTopCategory', {
        percent: topSpendShare,
        category: getCategoryLabel(topCategories[0].name, t),
      }),
      detail: t('reports.keyInsightTopCategoryDetail'),
      icon: 'trending-up-outline',
    };
  }

  const savingsGain = currentMonth.net - previousMonth.net;
  return {
    title:
      savingsGain >= 0
        ? t('reports.keyInsightSavingsUp', { amount: formatCurrency(Math.abs(savingsGain)) })
        : t('reports.keyInsightSavingsDown', { amount: formatCurrency(Math.abs(savingsGain)) }),
    detail: t('reports.keyInsightSavingsDetail'),
    icon: savingsGain >= 0 ? 'sparkles-outline' : 'warning-outline',
  };
}

export function getGoalAdviceText(goal, t) {
  return t('reports.goalAdvice', {
    name: goal?.title || goal?.name,
    feasibility: getFeasibilityLabel(goal?.feasibility, t),
    recommendation: getGoalRecommendationText(goal, t),
  });
}
