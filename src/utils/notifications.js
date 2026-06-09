import { formatCurrency } from './format';

function normalizeAmount(value) {
  return Number(Number(value || 0).toFixed(2));
}

function getDeadlineLabel(deadline, t) {
  if (!deadline) return t('notifications.noDeadlineSet');

  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return t('notifications.noDeadlineSet');

  return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
}

function getDaysUntil(deadline) {
  if (!deadline) return null;

  const now = new Date();
  const target = new Date(deadline);
  if (Number.isNaN(target.getTime())) return null;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  return Math.ceil((startOfTarget.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));
}

function buildBudgetNotificationEntries(overspendAlerts = []) {
  return overspendAlerts.map((alert, index) => {
    const category = String(alert.category || '').trim();
    const alertId = alert.id || `${category || 'budget'}-${index}`;

    return {
      id: `budget-${alertId}`,
      titleKey: 'notifications.budgetExceeded',
      titleParams: { category },
      messageKey: 'notifications.budgetExceededMessage',
      messageParams: {
        amount: formatCurrency(alert.overspendAmount),
        category,
      },
      metaKey: 'notifications.spentOfBudget',
      metaParams: {
        spent: formatCurrency(alert.spent),
        budget: formatCurrency(alert.budget),
      },
      icon: 'warning-outline',
      accent: '#b91c1c',
      priority: alert.severity === 'high' ? 1 : 2,
      sortKey: `budget:${category}:${alertId}`,
      fingerprint: {
        type: 'budget',
        id: alertId,
        category,
        severity: alert.severity || '',
        overspendAmount: normalizeAmount(alert.overspendAmount),
        spent: normalizeAmount(alert.spent),
        budget: normalizeAmount(alert.budget),
      },
    };
  });
}

function buildSavingsNotificationEntries({
  savingsPrediction = {},
  monthlySummary = [],
  topCategories = [],
  userFinanceProfile = {},
}) {
  const currentMonth = monthlySummary[0] || { income: 0, expense: 0, net: 0 };
  const projectedSavings = Number(savingsPrediction.projectedSavings || 0);
  const topCategory = String(topCategories[0]?.name || '').trim();

  if (projectedSavings < 0) {
    return [
      {
        id: 'savings-deficit',
        titleKey: 'notifications.savingsTip',
        titleParams: {},
        messageKey: 'notifications.deficitMessage',
        messageParams: {
          amount: formatCurrency(Math.abs(projectedSavings)),
          focusCategory: topCategory,
        },
        metaKey: 'notifications.currentMonthNet',
        metaParams: { amount: formatCurrency(currentMonth.net) },
        icon: 'trending-down-outline',
        accent: '#f59e0b',
        priority: 2,
        sortKey: 'savings:deficit',
        fingerprint: {
          type: 'savings',
          state: 'deficit',
          projectedSavings: normalizeAmount(projectedSavings),
          currentNet: normalizeAmount(currentMonth.net),
          topCategory,
        },
      },
    ];
  }

  if (projectedSavings > 0) {
    return [
      {
        id: 'savings-positive',
        titleKey: 'notifications.savingsTip',
        titleParams: {},
        messageKey: 'notifications.onTrackSave',
        messageParams: {
          amount: formatCurrency(projectedSavings),
        },
        metaKey: 'notifications.savingsRateMeta',
        metaParams: {
          rate: Math.max(0, Math.round((userFinanceProfile.savingsRate || 0) * 100)),
        },
        icon: 'wallet-outline',
        accent: '#15803d',
        priority: 3,
        sortKey: 'savings:positive',
        fingerprint: {
          type: 'savings',
          state: 'positive',
          projectedSavings: normalizeAmount(projectedSavings),
          savingsRate: Number(userFinanceProfile.savingsRate || 0),
        },
      },
    ];
  }

  return [
    {
      id: 'savings-neutral',
      titleKey: 'notifications.savingsTip',
      titleParams: {},
      messageKey: 'notifications.breakEven',
      messageParams: {},
      metaKey: 'notifications.currentMonthNet',
      metaParams: { amount: formatCurrency(currentMonth.net) },
      icon: 'sparkles-outline',
      accent: '#0466c8',
      priority: 4,
      sortKey: 'savings:neutral',
      fingerprint: {
        type: 'savings',
        state: 'neutral',
        currentNet: normalizeAmount(currentMonth.net),
      },
    },
  ];
}

function buildGoalNotificationEntries(goals = []) {
  return goals
    .filter((goal) => Number(goal.targetAmount || 0) > 0)
    .map((goal) => {
      const targetAmount = Number(goal.targetAmount || 0);
      const currentAmount = Number(goal.currentAmount || 0);
      const progress = targetAmount > 0 ? currentAmount / targetAmount : 0;
      const progressPercent = Math.max(0, Math.round(Math.min(1, progress) * 100));
      const remaining = Math.max(0, targetAmount - currentAmount);
      const daysUntil = getDaysUntil(goal.deadline);

      let titleKey = 'notifications.goalReminder';
      let messageKey = 'notifications.goalRemaining';
      let messageParams = {
        amount: formatCurrency(remaining),
        name: goal.name,
      };
      let priority = 5;
      let state = 'in-progress';

      if (progress >= 1) {
        titleKey = 'notifications.goalCompleted';
        messageKey = 'notifications.goalCompletedMessage';
        messageParams = {
          name: goal.name,
          amount: formatCurrency(targetAmount),
        };
        priority = 6;
        state = 'completed';
      } else if (daysUntil !== null && daysUntil < 0) {
        titleKey = 'notifications.goalOverdue';
        messageKey = 'notifications.goalOverdueMessage';
        messageParams = {
          name: goal.name,
          amount: formatCurrency(remaining),
        };
        priority = 2;
        state = 'overdue';
      } else if (daysUntil !== null && daysUntil <= 7) {
        titleKey = 'notifications.goalDeadlineSoon';
        messageKey = 'notifications.goalDueSoonMessage';
        messageParams = {
          name: goal.name,
          days: daysUntil,
          suffix: daysUntil === 1 ? '' : 's',
          amount: formatCurrency(remaining),
        };
        priority = 3;
        state = 'due-soon';
      }

      const goalId = goal.id || goal.name || `${targetAmount}-${goal.deadline || ''}`;

      return {
        id: `goal-${goalId}`,
        titleKey,
        titleParams: {},
        messageKey,
        messageParams,
        metaKey: 'notifications.goalMeta',
        metaParams: {
          percent: progressPercent,
          deadline: goal.deadline,
        },
        icon: progress >= 1 ? 'checkmark-circle-outline' : 'flag-outline',
        accent: progress >= 1 ? '#15803d' : '#0466c8',
        priority,
        sortKey: `goal:${goalId}`,
        fingerprint: {
          type: 'goal',
          id: goalId,
          name: String(goal.name || '').trim(),
          state,
          targetAmount: normalizeAmount(targetAmount),
          currentAmount: normalizeAmount(currentAmount),
          deadline: goal.deadline || '',
        },
      };
    });
}

export function buildNotificationEntries(input) {
  const entries = [
    ...buildBudgetNotificationEntries(input.overspendAlerts),
    ...buildSavingsNotificationEntries(input),
    ...buildGoalNotificationEntries(input.goals),
  ];

  return entries.sort((a, b) => a.priority - b.priority || a.sortKey.localeCompare(b.sortKey));
}

export function buildNotifications(input) {
  const { t } = input;

  return buildNotificationEntries(input).map((entry) => ({
    id: entry.id,
    title: t(entry.titleKey, entry.titleParams),
    message:
      entry.messageKey === 'notifications.deficitMessage'
        ? t(entry.messageKey, {
            ...entry.messageParams,
            focus: entry.messageParams.focusCategory
              ? t('notifications.focusCategory', { category: entry.messageParams.focusCategory })
              : '',
          })
        : t(entry.messageKey, entry.messageParams),
    meta:
      entry.metaKey === 'notifications.goalMeta'
        ? t(entry.metaKey, {
            ...entry.metaParams,
            deadline: getDeadlineLabel(entry.metaParams.deadline, t),
          })
        : t(entry.metaKey, entry.metaParams),
    icon: entry.icon,
    accent: entry.accent,
    priority: entry.priority,
  }));
}

export function buildNotificationDigest(input) {
  const digestSource = buildNotificationEntries(input).map((entry) => ({
    id: entry.id,
    priority: entry.priority,
    fingerprint: entry.fingerprint,
  }));

  return JSON.stringify(digestSource);
}
