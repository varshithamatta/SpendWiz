import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTransactions } from './TransactionsProvider';
import { formatCurrency } from '../utils/format';
import { canIAffordThis, getBudgetInsights } from '../services/aiInsights';
import { requestAiChatReply } from '../services/aiChat';
import SectionCard from '../components/ui/SectionCard';
import ProgressBar from '../components/ui/ProgressBar';
import { colors, spacing } from '../theme/tokens';
import { useLanguage } from '../context/LanguageContext';
import {
  getCategoryLabel,
} from '../utils/localization';
import { getAffordabilityLabel } from '../utils/reportHelpers';
import { screenTopPadding } from '../theme/layout';

const PERIODS = ['weekly', 'monthly', 'yearly'];

function buildWelcomeChatMessage(t) {
  return {
    id: 'assistant-welcome',
    role: 'assistant',
    text: `${t('reports.chatWelcomeBudget')}\n${t('reports.chatWelcomeGoals')}\n${t('reports.chatWelcomeWeekly')}`,
  };
}

function filterByPeriod(items, period) {
  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (period === 'weekly') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
    return items.filter((item) => {
      const d = new Date(item.date);
      return d >= start && d <= endOfToday;
    });
  }

  if (period === 'yearly') {
    const start = new Date(now.getFullYear(), 0, 1);
    return items.filter((item) => {
      const d = new Date(item.date);
      return d >= start && d <= endOfToday;
    });
  }

  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return items.filter((item) => {
    const d = new Date(item.date);
    return d >= start && d <= endOfToday;
  });
}

function toLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatCompactCurrency(value) {
  const amount = Math.abs(Number(value || 0));
  const sign = Number(value || 0) < 0 ? '-' : '';
  const formatShortNumber = (nextValue) =>
    Number(nextValue.toFixed(nextValue >= 10 ? 0 : 1)).toString();

  if (amount >= 10000000) return `${sign}Rs ${formatShortNumber(amount / 10000000)}Cr`;
  if (amount >= 100000) return `${sign}Rs ${formatShortNumber(amount / 100000)}L`;
  if (amount >= 1000) return `${sign}Rs ${formatShortNumber(amount / 1000)}K`;
  return `${sign}Rs ${Math.round(amount)}`;
}

function getBarHeight(value, maxValue) {
  const amount = Number(value || 0);
  if (amount <= 0 || maxValue <= 0) return 0;
  return `${Math.max(6, (amount / maxValue) * 100)}%`;
}

function isGoalContribution(item) {
  return item.source === 'goal-contribution';
}

function buildPeriodTrendData(items, period, referenceDate = new Date()) {
  const now = new Date(referenceDate);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const normalizedItems = items
    .map((item) => ({
      type: item.type,
      source: item.source,
      amount: Number(item.amount || 0),
      date: new Date(item.date),
    }))
    .filter((item) => !Number.isNaN(item.date.getTime()));

  if (period === 'weekly') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
    const buckets = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const key = toLocalDateKey(date);
      return {
        key,
        label: date.toLocaleDateString('en-US', { weekday: 'short' }),
        income: 0,
        expense: 0,
        net: 0,
      };
    });

    const bucketMap = new Map(buckets.map((bucket) => [bucket.key, bucket]));
    normalizedItems.forEach((item) => {
      const key = toLocalDateKey(item.date);
      const bucket = bucketMap.get(key);
      if (!bucket) return;
      if (item.type === 'income') bucket.income += item.amount;
      else if (!isGoalContribution(item)) bucket.expense += item.amount;
      bucket.net = bucket.income - bucket.expense;
    });

    return buckets;
  }

  if (period === 'yearly') {
    const currentYear = now.getFullYear();
    const bucketCount = now.getMonth() + 1;
    const buckets = Array.from({ length: bucketCount }, (_, index) => {
      const date = new Date(currentYear, index, 1);
      const key = `${currentYear}-${String(index + 1).padStart(2, '0')}`;
      return {
        key,
        label: date.toLocaleDateString('en-US', { month: 'short' }),
        income: 0,
        expense: 0,
        net: 0,
      };
    });

    const bucketMap = new Map(buckets.map((bucket) => [bucket.key, bucket]));
    normalizedItems.forEach((item) => {
      const key = `${item.date.getFullYear()}-${String(item.date.getMonth() + 1).padStart(2, '0')}`;
      const bucket = bucketMap.get(key);
      if (!bucket) return;
      if (item.type === 'income') bucket.income += item.amount;
      else if (!isGoalContribution(item)) bucket.expense += item.amount;
      bucket.net = bucket.income - bucket.expense;
    });

    return buckets;
  }

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const startOfMonth = new Date(currentYear, currentMonth, 1);
  const dayOfMonth = now.getDate();
  const bucketCount = Math.max(1, Math.ceil(dayOfMonth / 7));
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const rangeStart = new Date(currentYear, currentMonth, 1 + index * 7);
    const rangeEnd = new Date(currentYear, currentMonth, Math.min(dayOfMonth, (index + 1) * 7));
    return {
      key: `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-w${index + 1}`,
      label: `W${index + 1}`,
      income: 0,
      expense: 0,
      net: 0,
      start: rangeStart,
      end: rangeEnd,
    };
  });

  normalizedItems.forEach((item) => {
    if (item.date < startOfMonth || item.date > endOfToday) return;
    const bucketIndex = Math.min(bucketCount - 1, Math.floor((item.date.getDate() - 1) / 7));
    const bucket = buckets[bucketIndex];
    if (!bucket) return;
    if (item.type === 'income') bucket.income += item.amount;
    else if (!isGoalContribution(item)) bucket.expense += item.amount;
    bucket.net = bucket.income - bucket.expense;
  });

  return buckets.map(({ start, end, ...bucket }) => ({
    ...bucket,
    label: `${start.getDate()}-${end.getDate()}`,
  }));
}

function toMonthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function fromMonthKey(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1);
}

function addMonths(date, count) {
  return new Date(date.getFullYear(), date.getMonth() + count, 1);
}

function formatMonthLabel(monthKey) {
  return fromMonthKey(monthKey).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
}

function buildMonthComparisonRows(items, referenceDate = new Date()) {
  const currentMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  let earliestMonth = currentMonth;
  const monthMap = new Map();

  items.forEach((item) => {
    const date = new Date(item.date);
    if (Number.isNaN(date.getTime())) return;

    const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
    if (monthStart < earliestMonth) earliestMonth = monthStart;

    const key = toMonthKey(monthStart);
    const current = monthMap.get(key) || { month: key, income: 0, expense: 0, savings: 0 };
    const amount = Number(item.amount || 0);

    if (item.type === 'income') current.income += amount;
    else if (!isGoalContribution(item)) current.expense += amount;

    current.savings = current.income - current.expense;
    monthMap.set(key, current);
  });

  const rows = [];
  for (let cursor = earliestMonth; cursor <= currentMonth; cursor = addMonths(cursor, 1)) {
    const key = toMonthKey(cursor);
    rows.push(monthMap.get(key) || { month: key, income: 0, expense: 0, savings: 0 });
  }

  return rows.reverse();
}

function getAmountTone(metric, diff) {
  if (diff === 0) return colors.textMuted;
  if (metric === 'expense') return diff < 0 ? colors.success : colors.warning;
  return diff > 0 ? colors.success : colors.danger;
}

function getComparisonText(metric, diff) {
  const amount = formatCurrency(Math.abs(diff));
  if (diff === 0) return 'No change';
  if (metric === 'expense') return diff < 0 ? `Reduced by ${amount}` : `Increased by ${amount}`;
  return diff > 0 ? `Increased by ${amount}` : `Reduced by ${amount}`;
}

function getAdvisorToneColor(tone) {
  if (tone === 'success') return colors.success;
  if (tone === 'warning') return colors.warning;
  if (tone === 'danger') return colors.danger;
  return colors.primary;
}

function normalizeChatReply(text) {
  return String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8)
    .map((line) => {
      const cleaned = line.replace(/\*\*/g, '').replace(/^[-*]\s*/, '').trim();
      return /^(\d+\.|-)\s/.test(cleaned)
        ? cleaned
        : `- ${cleaned}`;
    })
    .join('\n');
}

function TrendBars({ data, period, t }) {
  const expenseOnly = period === 'weekly';
  const chartRows = data.map((item) => ({
    ...item,
    income: Number(item.income || 0),
    expense: Number(item.expense || 0),
    net: Number(item.net ?? Number(item.income || 0) - Number(item.expense || 0)),
  }));
  const maxValue = Math.max(
    0,
    ...chartRows.flatMap((item) => (expenseOnly ? [item.expense] : [item.income, item.expense]))
  );
  const totals = chartRows.reduce(
    (acc, item) => ({
      income: acc.income + item.income,
      expense: acc.expense + item.expense,
      net: acc.net + item.net,
    }),
    { income: 0, expense: 0, net: 0 }
  );

  return (
    <View style={styles.chartBlock}>
      {!expenseOnly ? (
        <View style={styles.chartSummaryRow}>
          <View style={styles.chartSummaryItem}>
            <Text style={styles.chartSummaryLabel}>{t('common.income')}</Text>
            <Text style={styles.chartSummaryValue}>{formatCurrency(totals.income)}</Text>
          </View>
          <View style={styles.chartSummaryItem}>
            <Text style={styles.chartSummaryLabel}>{t('common.expense')}</Text>
            <Text style={[styles.chartSummaryValue, styles.chartExpenseValue]}>{formatCurrency(totals.expense)}</Text>
          </View>
          <View style={styles.chartSummaryItem}>
            <Text style={styles.chartSummaryLabel}>{t('reports.savings')}</Text>
            <Text style={[styles.chartSummaryValue, totals.net < 0 && styles.chartExpenseValue]}>{formatCurrency(totals.net)}</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.chartPlotRow}>
        <View style={styles.chartAxis}>
          <Text style={styles.chartAxisLabel}>{formatCompactCurrency(maxValue)}</Text>
          <Text style={styles.chartAxisLabel}>{formatCompactCurrency(maxValue / 2)}</Text>
          <Text style={styles.chartAxisLabel}>Rs 0</Text>
        </View>

        <View style={styles.chartWrap}>
          {chartRows.map((item) => (
            <View key={item.key || item.label} style={styles.chartColumn}>
              <View style={styles.chartBars}>
                {!expenseOnly ? (
                  <View style={styles.chartBarSlot}>
                    <View
                      style={[
                        styles.chartBar,
                        { height: getBarHeight(item.income, maxValue), backgroundColor: colors.primary },
                      ]}
                    />
                  </View>
                ) : null}
                <View style={styles.chartBarSlot}>
                  <View
                    style={[
                      styles.chartBar,
                      { height: getBarHeight(item.expense, maxValue), backgroundColor: colors.danger },
                    ]}
                  />
                </View>
              </View>
              <Text style={styles.chartLabel}>{item.displayLabel || item.label}</Text>
              <Text style={styles.chartColumnExpense}>{formatCompactCurrency(item.expense)}</Text>
            </View>
          ))}
          <View style={[styles.chartGridLine, styles.chartGridLineTop]} />
          <View style={[styles.chartGridLine, styles.chartGridLineMiddle]} />
          <View style={[styles.chartGridLine, styles.chartGridLineBottom]} />
        </View>
      </View>

      <View style={styles.chartHintRow}>
        {!expenseOnly ? (
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
            <Text style={styles.legendText}>{t('common.income')}</Text>
          </View>
        ) : null}
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.danger }]} />
          <Text style={styles.legendText}>{t('common.expense')}</Text>
        </View>
      </View>
    </View>
  );
}

export default function ReportsScreen({ navigation }) {
  const { t, language } = useLanguage();
  const chatScrollRef = useRef(null);
  const {
    items,
    monthlySummary,
    categoryStatus,
    savingsPrediction,
    topCategories,
    trendAnalysis,
    totals,
    overspendAlerts,
    budgetRecommendations,
    savingsOpportunity,
    recurringTransactions,
    anomalies,
    goals,
  } = useTransactions();

  const advisorPresets = [
    { label: t('reports.tripPreset'), value: '25000' },
    { label: t('reports.laptopPreset'), value: '60000' },
  ];
  const chatPrompts = [
    'Find my biggest money risks and give exact fixes.',
    'How much can I safely save without hurting balance?',
    'Make a 7-day spending plan from my real data.',
    'Compare this month with previous months and explain what changed.',
  ];
  const [period, setPeriod] = useState('weekly');
  const [advisorInsights, setAdvisorInsights] = useState([]);
  const [costInput, setCostInput] = useState('');
  const [affordability, setAffordability] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatMessages, setChatMessages] = useState(() => [buildWelcomeChatMessage(t)]);
  const [comparisonMonthKey, setComparisonMonthKey] = useState(null);

  const rangeItems = useMemo(() => filterByPeriod(items, period), [items, period]);

  const periodSummary = useMemo(
    () =>
      rangeItems.reduce(
        (acc, item) => {
          if (item.type === 'income') acc.income += Number(item.amount || 0);
          else if (!isGoalContribution(item)) acc.expense += Number(item.amount || 0);
          acc.net = acc.income - acc.expense;
          return acc;
        },
        { income: 0, expense: 0, net: 0 }
      ),
    [rangeItems]
  );

  const trendChartData = useMemo(
    () => buildPeriodTrendData(rangeItems, period),
    [rangeItems, period]
  );
  const comparisonMonths = useMemo(() => buildMonthComparisonRows(items), [items]);
  const currentComparisonMonth = comparisonMonths[0] || { income: 0, expense: 0, savings: 0 };
  const comparisonOptions = useMemo(() => comparisonMonths.slice(1), [comparisonMonths]);
  const selectedComparisonMonth =
    comparisonOptions.find((item) => item.month === comparisonMonthKey) || comparisonOptions[0] || null;
  const comparisonMetrics = selectedComparisonMonth
    ? [
        {
          key: 'income',
          label: t('common.income'),
          current: currentComparisonMonth.income,
          compared: selectedComparisonMonth.income,
          diff: currentComparisonMonth.income - selectedComparisonMonth.income,
        },
        {
          key: 'expense',
          label: t('common.expense'),
          current: currentComparisonMonth.expense,
          compared: selectedComparisonMonth.expense,
          diff: currentComparisonMonth.expense - selectedComparisonMonth.expense,
        },
        {
          key: 'savings',
          label: t('reports.savings'),
          current: currentComparisonMonth.savings,
          compared: selectedComparisonMonth.savings,
          diff: currentComparisonMonth.savings - selectedComparisonMonth.savings,
        },
      ]
    : [];

  useEffect(() => {
    if (!comparisonOptions.length) {
      setComparisonMonthKey(null);
      return;
    }

    if (!comparisonOptions.some((item) => item.month === comparisonMonthKey)) {
      setComparisonMonthKey(comparisonOptions[0].month);
    }
  }, [comparisonMonthKey, comparisonOptions]);

  useEffect(() => {
    getBudgetInsights({
      totals,
      monthlySummary,
      overspendAlerts,
      topCategories,
      categoryStatus,
      budgetRecommendations,
      savingsOpportunity,
      anomalies,
      recurringTransactions,
      goals,
      t,
    })
      .then((nextInsights) => setAdvisorInsights(nextInsights.slice(0, 6)))
      .catch(() =>
        setAdvisorInsights([
          {
            id: 'advisor-unavailable',
            icon: 'alert-circle-outline',
            tone: 'warning',
            title: t('reports.advisorUnavailable'),
            detail: 'The advisor could not prepare insights right now.',
            action: 'Try again after data refreshes.',
          },
        ])
      );
  }, [totals, monthlySummary, overspendAlerts, topCategories, categoryStatus, budgetRecommendations, savingsOpportunity, anomalies, recurringTransactions, goals, t]);

  useEffect(() => {
    setChatMessages((previous) =>
      previous.length === 1 && previous[0]?.id === 'assistant-welcome'
        ? [buildWelcomeChatMessage(t)]
        : previous
    );
  }, [t]);

  const runAffordability = async (presetValue) => {
    const itemCost = Number(presetValue || costInput || 0);
    const monthlyIncome = monthlySummary[0]?.income || totals.totalIncome || 0;
    const fixedCosts = (topCategories[0]?.spent || 0) + (topCategories[1]?.spent || 0);
    const variableCosts = Math.max(0, (monthlySummary[0]?.expense || 0) - fixedCosts);

    if (!itemCost) return;

    if (presetValue) setCostInput(String(presetValue));

    const buffer = Math.max(0, (monthlyIncome || 0) * 0.1);
    const result = await canIAffordThis({
      itemCost,
      monthlyIncome,
      fixedCosts,
      variableCosts,
    });
    setAffordability({
      ...result,
      itemCost,
      monthlyIncome,
      fixedCosts,
      variableCosts,
      buffer,
    });
  };

  const canSendChat = chatInput.trim().length > 0 && !chatBusy;

  const sendChatMessage = async (presetPrompt) => {
    const content = (presetPrompt || chatInput).trim();
    if (!content || chatBusy) return;

    const userMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: content,
    };

    const nextMessages = [...chatMessages, userMessage];
    setChatMessages(nextMessages);
    setChatError('');
    setChatInput('');
    setChatBusy(true);

    try {
      const responseText = await requestAiChatReply({
        messages: nextMessages.slice(-10).map((message) => ({
          role: message.role,
          content: message.text,
        })),
        financeContext: {
          totals,
          monthlySummary,
          categoryStatus,
          topCategories,
          overspendAlerts,
          trendAnalysis,
          savingsPrediction,
          budgetRecommendations,
          savingsOpportunity,
          recurringTransactions,
          anomalies,
          goals,
          recentTransactions: items,
          languageCode: language,
          languageName: t(`profile.languageNames.${language}`),
        },
      });

      setChatMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: normalizeChatReply(responseText),
        },
      ]);
    } catch (error) {
      setChatError(error.message || t('reports.aiUnavailable'));
    } finally {
      setChatBusy(false);
      requestAnimationFrame(() => chatScrollRef.current?.scrollToEnd({ animated: true }));
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>{t('reports.title')}</Text>
        </View>

        <View style={styles.segmentRow}>
          {PERIODS.map((item) => (
            <Pressable
              key={item}
              style={[styles.segmentButton, period === item && styles.segmentButtonActive]}
              onPress={() => setPeriod(item)}
            >
              <Text style={[styles.segmentText, period === item && styles.segmentTextActive]}>{t(`labels.periods.${item}`)}</Text>
            </Pressable>
          ))}
        </View>

        <SectionCard
          title={period === 'weekly' ? `${t('common.expense')} Trend` : t('reports.incomeVsExpenseTitle')}
          subtitle={t('reports.incomeVsExpenseSubtitle', { period: t(`labels.periods.${period}`) })}
        >
          <TrendBars
            t={t}
            period={period}
            data={
              trendChartData.length
                ? trendChartData
                : [{ label: t('reports.now'), income: periodSummary.income, expense: periodSummary.expense, net: periodSummary.net }]
            }
          />
        </SectionCard>

        <SectionCard title={t('reports.topCategoriesTitle')} subtitle={t('reports.topCategoriesSubtitle')}>
          {topCategories.length === 0 ? (
            <Text style={styles.empty}>{t('reports.noCategoryData')}</Text>
          ) : (
            topCategories.map((item, index) => {
              const categoryLabel = getCategoryLabel(item.name, t);
              const hasBudget = Number(item.budget || 0) > 0;
              const percent = hasBudget ? Math.round((Number(item.spent || 0) / Number(item.budget || 0)) * 100) : 0;
              return (
                <Pressable
                  key={`${item.id || item.name}-${index}`}
                  style={({ pressed }) => [styles.categoryCard, pressed && styles.cardPressed]}
                  onPress={() => navigation.navigate('CategoryTransactions', { category: item.name })}
                >
                  <View style={styles.categoryTopRow}>
                    <Text style={styles.categoryName}>{categoryLabel}</Text>
                    <Text style={styles.categoryAmount}>{formatCurrency(item.spent)}</Text>
                  </View>
                  <View style={styles.categoryMetaRow}>
                    <Text style={styles.categoryPercent}>
                      {hasBudget ? t('reports.percentOfSpend', { percent, category: categoryLabel }) : t('generated.budget.noBudget')}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.icon} />
                  </View>
                  <ProgressBar progress={Math.min(1, percent / 100)} color={colors.primary} height={8} />
                </Pressable>
              );
            })
          )}
        </SectionCard>

        <SectionCard title={t('reports.monthComparisonTitle')} subtitle={t('reports.monthComparisonSubtitle')}>
          {selectedComparisonMonth ? (
            <>
              <View style={styles.compareHeaderRow}>
                <View>
                  <Text style={styles.compareEyebrow}>This month</Text>
                  <Text style={styles.compareMonthName}>{formatMonthLabel(currentComparisonMonth.month)}</Text>
                </View>
                <Ionicons name="swap-horizontal-outline" size={18} color={colors.icon} />
                <View style={styles.compareHeaderRight}>
                  <Text style={styles.compareEyebrow}>Compared with</Text>
                  <Text style={styles.compareMonthName}>{formatMonthLabel(selectedComparisonMonth.month)}</Text>
                </View>
              </View>

              <View style={styles.comparePickerBlock}>
                <Text style={styles.compareLabel}>Quick compare</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.compareChipRow}>
                  {comparisonOptions.map((item) => {
                    const active = item.month === selectedComparisonMonth.month;
                    return (
                      <Pressable
                        key={item.month}
                        style={[styles.compareChip, active && styles.compareChipActive]}
                        onPress={() => setComparisonMonthKey(item.month)}
                      >
                        <Text style={[styles.compareChipText, active && styles.compareChipTextActive]}>
                          {formatMonthLabel(item.month)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              {comparisonMetrics.map((item) => (
                <View key={item.key} style={styles.compareMetricCard}>
                  <View style={styles.compareMetricTop}>
                    <Text style={styles.compareMetricLabel}>{item.label}</Text>
                    <Text style={[styles.compareDifference, { color: getAmountTone(item.key, item.diff) }]}>
                      {getComparisonText(item.key, item.diff)}
                    </Text>
                  </View>
                  <View style={styles.compareAmountRow}>
                    <View style={styles.compareAmountBox}>
                      <Text style={styles.compareAmountLabel}>Current</Text>
                      <Text style={styles.compareAmountValue}>{formatCurrency(item.current)}</Text>
                    </View>
                    <View style={styles.compareAmountBox}>
                      <Text style={styles.compareAmountLabel}>Selected</Text>
                      <Text style={styles.compareAmountValue}>{formatCurrency(item.compared)}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </>
          ) : (
            <View style={styles.compareEmptyCard}>
              <Ionicons name="calendar-outline" size={18} color={colors.icon} />
              <Text style={styles.compareEmptyTitle}>No previous month data available</Text>
              <Text style={styles.compareEmptyText}>
                Add transactions for an earlier month to compare income, expenses, and savings.
              </Text>
            </View>
          )}
        </SectionCard>

        <SectionCard title={t('reports.aiAdvisorTitle')} subtitle={t('reports.aiAdvisorSubtitle')}>
          <View style={styles.quickPromptRow}>
            {advisorPresets.map((preset) => (
              <Pressable
                key={preset.label}
                style={({ pressed }) => [styles.quickPrompt, pressed && styles.quickPromptPressed]}
                onPress={() => runAffordability(preset.value)}
              >
                <Text style={styles.quickPromptText}>{preset.label}</Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={costInput}
            onChangeText={(value) => setCostInput(value.replace(/[^0-9.]/g, ''))}
            placeholder={t('reports.enterItemCost')}
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            style={styles.input}
          />
          <Pressable style={styles.primaryButton} onPress={() => runAffordability()}>
            <Text style={styles.primaryButtonText}>{t('reports.runAffordabilityCheck')}</Text>
          </Pressable>

          {affordability ? (
            <View style={styles.affordabilityBox}>
              <Text style={styles.affordabilityLabel}>{getAffordabilityLabel(affordability, t)}</Text>
              <Text style={styles.affordabilityText}>{t('common.income')}: {formatCurrency(affordability.monthlyIncome)}</Text>
              <Text style={styles.affordabilityText}>
                Expense this month: {formatCurrency(affordability.fixedCosts + affordability.variableCosts)}
              </Text>
              <Text style={styles.affordabilityText}>Remaining amount: {formatCurrency(affordability.disposable)}</Text>
              <Text style={styles.affordabilityText}>
                Remaining after purchase: {formatCurrency(affordability.remainingAfterPurchase)}
              </Text>
              <Text style={styles.affordabilityAction}>
                {affordability.remainingAfterPurchase >= affordability.buffer
                  ? `Looks safer: you still keep about ${formatCurrency(affordability.remainingAfterPurchase)} after purchase.`
                  : affordability.canAfford
                    ? `Risky: it leaves less than a 10% income buffer of ${formatCurrency(affordability.buffer)}.`
                    : `Not recommended: this would create a shortfall of ${formatCurrency(Math.abs(affordability.remainingAfterPurchase))}.`}
              </Text>
            </View>
          ) : null}

          {advisorInsights.map((item, index) => {
            const card = typeof item === 'string'
              ? { id: `advice-${index}`, icon: 'flash-outline', tone: 'primary', title: 'Advisor note', detail: item }
              : item;
            const toneColor = getAdvisorToneColor(card.tone);
            return (
              <View key={card.id || `advice-${index}`} style={styles.advisorCard}>
                <View style={[styles.advisorIconWrap, { backgroundColor: `${toneColor}22` }]}>
                  <Ionicons name={card.icon || 'flash-outline'} size={17} color={toneColor} />
                </View>
                <View style={styles.advisorCopy}>
                  <View style={styles.advisorTitleRow}>
                    <Text style={styles.advisorTitle}>{card.title}</Text>
                    {card.severity && card.severity !== 'info' ? (
                      <Text style={[styles.advisorSeverity, { color: toneColor }]}>{card.severity}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.advisorDetail}>{card.detail}</Text>
                  {card.action ? <Text style={styles.advisorAction}>{card.action}</Text> : null}
                </View>
              </View>
            );
          })}
          <View style={styles.advisorFooter}>
            <Ionicons name="shield-checkmark-outline" size={14} color={colors.icon} />
            <Text style={styles.advisorFooterText}>
              Advisor uses your stored income, expenses, budgets, goals, recurring payments, and unusual spending signals.
            </Text>
          </View>
        </SectionCard>

        <SectionCard title={t('reports.aiChatTitle')} subtitle={t('reports.aiChatSubtitle')}>
          <View style={styles.chatContextStrip}>
            <View style={styles.chatContextItem}>
              <Text style={styles.chatContextLabel}>Context</Text>
              <Text style={styles.chatContextValue}>{monthlySummary.length} months</Text>
            </View>
            <View style={styles.chatContextItem}>
              <Text style={styles.chatContextLabel}>Budgets</Text>
              <Text style={styles.chatContextValue}>{categoryStatus.length}</Text>
            </View>
            <View style={styles.chatContextItem}>
              <Text style={styles.chatContextLabel}>Goals</Text>
              <Text style={styles.chatContextValue}>{goals.length}</Text>
            </View>
          </View>
          <View style={styles.quickPromptRow}>
            {chatPrompts.map((prompt) => (
              <Pressable
                key={prompt}
                style={({ pressed }) => [styles.quickPrompt, pressed && styles.quickPromptPressed]}
                onPress={() => sendChatMessage(prompt)}
              >
                <Text style={styles.quickPromptText}>{prompt}</Text>
              </Pressable>
            ))}
          </View>

          <ScrollView
            ref={chatScrollRef}
            style={styles.chatContainer}
            contentContainerStyle={styles.chatContent}
            showsVerticalScrollIndicator={false}
          >
            {chatMessages.map((message) => (
              <View
                key={message.id}
                style={[
                  styles.chatBubble,
                  message.role === 'user' ? styles.chatBubbleUser : styles.chatBubbleAssistant,
                ]}
              >
                <Text style={message.role === 'user' ? styles.chatTextUser : styles.chatTextAssistant}>
                  {message.text}
                </Text>
              </View>
            ))}
            {chatBusy ? <Text style={styles.chatThinking}>{t('reports.aiThinking')}</Text> : null}
          </ScrollView>

          {chatError ? <Text style={styles.chatError}>{chatError}</Text> : null}

          <View style={styles.chatInputRow}>
            <TextInput
              value={chatInput}
              onChangeText={setChatInput}
              placeholder={t('reports.askFinanceQuestion')}
              placeholderTextColor={colors.textMuted}
              style={styles.chatInput}
              multiline
            />
            <Pressable
              onPress={() => sendChatMessage()}
              style={[styles.sendButton, !canSendChat && styles.sendButtonDisabled]}
              disabled={!canSendChat}
            >
              <Text style={styles.sendButtonText}>{chatBusy ? '...' : t('common.send')}</Text>
            </Pressable>
          </View>
        </SectionCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: screenTopPadding,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  header: {
    gap: spacing.xs,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 24,
    fontFamily: 'Inter_700Bold',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  segmentButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    alignItems: 'center',
    paddingVertical: 10,
    backgroundColor: colors.card,
  },
  segmentButtonActive: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  segmentText: {
    color: colors.textSecondary,
    textTransform: 'capitalize',
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  segmentTextActive: {
    color: colors.textPrimary,
    fontFamily: 'Inter_600SemiBold',
  },
  chartBlock: {
    gap: spacing.md,
  },
  chartSummaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  chartSummaryItem: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  chartSummaryLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  chartSummaryValue: {
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  chartExpenseValue: {
    color: colors.danger,
  },
  chartPlotRow: {
    minHeight: 188,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  chartAxis: {
    width: 48,
    height: 152,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 4,
  },
  chartAxisLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'Inter_500Medium',
  },
  chartWrap: {
    flex: 1,
    height: 188,
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingTop: spacing.xs,
  },
  chartColumn: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xs,
    zIndex: 1,
  },
  chartBars: {
    width: '100%',
    height: 152,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 5,
  },
  chartBarSlot: {
    width: 28,
    maxWidth: '48%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  chartBar: {
    width: 15,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
  },
  chartGridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.border,
    opacity: 0.45,
    zIndex: 0,
  },
  chartGridLineTop: {
    top: 20,
  },
  chartGridLineMiddle: {
    top: 94,
  },
  chartGridLineBottom: {
    top: 168,
  },
  chartLabel: {
    color: colors.textMuted,
    fontSize: 10,
    textAlign: 'center',
    fontFamily: 'Inter_500Medium',
  },
  chartColumnExpense: {
    color: colors.danger,
    fontSize: 9,
    textAlign: 'center',
    fontFamily: 'Inter_600SemiBold',
  },
  chartHintRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  empty: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
  },
  categoryCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardPressed: {
    transform: [{ scale: 0.99 }],
  },
  categoryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  categoryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  categoryAmount: {
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  categoryPercent: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  compareHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  compareHeaderRight: {
    alignItems: 'flex-end',
    flex: 1,
  },
  compareEyebrow: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  compareMonthName: {
    marginTop: 2,
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  comparePickerBlock: {
    gap: spacing.xs,
  },
  compareLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  compareChipRow: {
    gap: spacing.xs,
    paddingRight: spacing.md,
  },
  compareChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
  },
  compareChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  compareChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  compareChipTextActive: {
    color: '#ffffff',
  },
  compareMetricCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.sm,
  },
  compareMetricTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  compareMetricLabel: {
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  compareDifference: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  compareAmountRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  compareAmountBox: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.card,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  compareAmountLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  compareAmountValue: {
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  compareEmptyCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.xs,
    alignItems: 'flex-start',
  },
  compareEmptyTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  compareEmptyText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    fontFamily: 'Inter_500Medium',
  },
  primaryButton: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  affordabilityBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.xs,
  },
  affordabilityLabel: {
    color: colors.textPrimary,
    fontSize: 16,
    fontFamily: 'Inter_700Bold',
  },
  affordabilityText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
  },
  affordabilityAction: {
    marginTop: spacing.xs,
    color: colors.textPrimary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_600SemiBold',
  },
  advisorCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  advisorIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  advisorCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  advisorTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  advisorTitle: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  advisorSeverity: {
    fontSize: 10,
    textTransform: 'uppercase',
    fontFamily: 'Inter_700Bold',
  },
  advisorDetail: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  advisorAction: {
    color: colors.textPrimary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_600SemiBold',
  },
  advisorFooter: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.card,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  advisorFooterText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: 'Inter_400Regular',
  },
  adviceRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  adviceLine: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  quickPromptRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  quickPrompt: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    backgroundColor: colors.surface,
  },
  quickPromptPressed: {
    borderColor: colors.primary,
  },
  quickPromptText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  chatContextStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  chatContextItem: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  chatContextLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'Inter_500Medium',
  },
  chatContextValue: {
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  chatContainer: {
    maxHeight: 260,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  chatContent: {
    padding: spacing.sm,
    gap: spacing.sm,
  },
  chatBubble: {
    borderRadius: 12,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    maxWidth: '92%',
  },
  chatBubbleUser: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
  },
  chatBubbleAssistant: {
    alignSelf: 'flex-start',
    backgroundColor: colors.card,
  },
  chatTextUser: {
    color: '#ffffff',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'Inter_500Medium',
  },
  chatTextAssistant: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'Inter_400Regular',
  },
  chatThinking: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  chatError: {
    color: colors.danger,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  chatInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  chatInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
  },
  sendButton: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
  },
  sendButtonDisabled: {
    opacity: 0.6,
  },
  sendButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
});
