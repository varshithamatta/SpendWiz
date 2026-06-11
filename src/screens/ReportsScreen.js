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
  getAnomalyText,
  getBudgetRecommendationText,
  getCategoryLabel,
  getFeasibilityLabel,
  getRecurringTransactionText,
  getSavingsOpportunityText,
} from '../utils/localization';
import {
  getAffordabilityLabel,
  getGoalAdviceText,
  getHealthLabel,
  getKeyInsight,
} from '../utils/reportHelpers';

const PERIODS = ['monthly', 'weekly', 'yearly'];

function buildWelcomeChatMessage(t) {
  return {
    id: 'assistant-welcome',
    role: 'assistant',
    text: `${t('reports.chatWelcomeBudget')}\n${t('reports.chatWelcomeGoals')}\n${t('reports.chatWelcomeWeekly')}`,
  };
}

function filterByPeriod(items, period) {
  const now = new Date();

  if (period === 'weekly') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    return items.filter((item) => {
      const d = new Date(item.date);
      return d >= start && d <= now;
    });
  }

  if (period === 'yearly') {
    const start = new Date(now.getFullYear(), 0, 1);
    return items.filter((item) => {
      const d = new Date(item.date);
      return d >= start && d <= now;
    });
  }

  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return items.filter((item) => {
    const d = new Date(item.date);
    return d >= start && d <= now;
  });
}

function formatMonthLabel(monthKey) {
  if (!monthKey) return '';
  const [year, month] = String(monthKey).split('-').map(Number);
  if (!year || !month) return monthKey;
  return new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'short' });
}

function getPeriodComparisonLabel(period) {
  if (period === 'weekly') return 'day';
  if (period === 'yearly') return 'month';
  return 'week';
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

function buildPeriodTrendData(items, period, referenceDate = new Date()) {
  const now = new Date(referenceDate);
  const normalizedItems = items
    .map((item) => ({
      type: item.type,
      amount: Number(item.amount || 0),
      date: new Date(item.date),
    }))
    .filter((item) => !Number.isNaN(item.date.getTime()));

  if (period === 'weekly') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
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
      else bucket.expense += item.amount;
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
      else bucket.expense += item.amount;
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
    if (item.date < startOfMonth || item.date > now) return;
    const bucketIndex = Math.min(bucketCount - 1, Math.floor((item.date.getDate() - 1) / 7));
    const bucket = buckets[bucketIndex];
    if (!bucket) return;
    if (item.type === 'income') bucket.income += item.amount;
    else bucket.expense += item.amount;
    bucket.net = bucket.income - bucket.expense;
  });

  return buckets.map(({ start, end, ...bucket }) => ({
    ...bucket,
    label: `${start.getDate()}-${end.getDate()}`,
  }));
}

function getDeltaPercent(current, previous) {
  if (!previous) return current > 0 ? 100 : 0;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function getComparisonTone(delta) {
  if (delta > 0) return colors.success;
  if (delta < 0) return colors.danger;
  return colors.textMuted;
}

function getFeasibilityColor(value) {
  if (value === 'Achievable') return colors.success;
  if (value === 'Risky') return colors.warning;
  if (value === 'Paused') return colors.textMuted;
  return colors.danger;
}

function normalizeChatReply(text) {
  return String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((line) => {
      const cleaned = line.replace(/\*\*/g, '').replace(/^[-*]\s*/, '').trim();
      return cleaned.startsWith('1.') || cleaned.startsWith('2.') || cleaned.startsWith('3.')
        ? cleaned
        : `- ${cleaned}`;
    })
    .join('\n');
}

function InsightHighlight({ title, detail, icon, tone = colors.primary }) {
  return (
    <View style={styles.highlightCard}>
      <View style={[styles.highlightIcon, { backgroundColor: tone }]}>
        <Ionicons name={icon} size={18} color="#ffffff" />
      </View>
      <View style={styles.highlightCopy}>
        <Text style={styles.highlightTitle}>{title}</Text>
        <Text style={styles.highlightDetail}>{detail}</Text>
      </View>
    </View>
  );
}

function TrendBars({ data, t }) {
  const chartRows = data.map((item) => ({
    ...item,
    income: Number(item.income || 0),
    expense: Number(item.expense || 0),
    net: Number(item.net ?? Number(item.income || 0) - Number(item.expense || 0)),
  }));
  const maxValue = Math.max(0, ...chartRows.flatMap((item) => [item.income, item.expense]));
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
                <View style={styles.chartBarSlot}>
                  <View
                    style={[
                      styles.chartBar,
                      { height: getBarHeight(item.income, maxValue), backgroundColor: colors.primary },
                    ]}
                  />
                </View>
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
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
          <Text style={styles.legendText}>{t('common.income')}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.danger }]} />
          <Text style={styles.legendText}>{t('common.expense')}</Text>
        </View>
      </View>
    </View>
  );
}

function Sparkline({ data }) {
  const [chartWidth, setChartWidth] = useState(0);
  const values = data.map((item) => item.value);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const range = Math.max(1, max - min);
  const chartHeight = 74;
  const step = data.length > 1 ? chartWidth / (data.length - 1) : 0;
  const points = data.map((item, index) => {
    const normalized = (item.value - min) / range;
    return {
      x: step * index,
      y: chartHeight - normalized * (chartHeight - 14) - 7,
      positive: item.value >= 0,
      key: item.label,
    };
  });

  return (
    <View style={styles.sparklineWrap} onLayout={(event) => setChartWidth(event.nativeEvent.layout.width)}>
      <View style={styles.sparklineGrid} />
      {points.map((point, index) => {
        const nextPoint = points[index + 1];
        if (!nextPoint) return null;

        const dx = nextPoint.x - point.x;
        const dy = nextPoint.y - point.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        const angle = `${Math.atan2(dy, dx)}rad`;

        return (
          <View
            key={`segment-${point.key}`}
            style={[
              styles.sparklineSegment,
              {
                width: length,
                left: (point.x + nextPoint.x) / 2 - length / 2,
                top: (point.y + nextPoint.y) / 2,
                transform: [{ rotate: angle }],
                backgroundColor: nextPoint.positive ? colors.primary : colors.danger,
              },
            ]}
          />
        );
      })}

      {points.map((point) => (
        <View
          key={`point-${point.key}`}
          style={[
            styles.sparklinePoint,
            {
              left: point.x - 4,
              top: point.y - 4,
              backgroundColor: point.positive ? colors.primary : colors.danger,
            },
          ]}
        />
      ))}

      <View style={styles.sparklineLabels}>
        {data.map((item) => (
          <Text key={`label-${item.key || item.label}`} style={styles.sparklineLabelText}>
            {item.displayLabel || formatMonthLabel(item.label)}
          </Text>
        ))}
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
    userFinanceProfile,
  } = useTransactions();

  const advisorPresets = [
    { label: t('reports.tripPreset'), value: '25000' },
    { label: t('reports.laptopPreset'), value: '60000' },
  ];
  const chatPrompts = [
    t('reports.chatPromptCutSpending'),
    t('reports.chatPromptSafeSavings'),
    t('reports.chatPromptWeeklyBudget'),
  ];
  const [period, setPeriod] = useState('monthly');
  const [advisorInsights, setAdvisorInsights] = useState([]);
  const [costInput, setCostInput] = useState('');
  const [affordability, setAffordability] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatMessages, setChatMessages] = useState(() => [buildWelcomeChatMessage(t)]);

  const rangeItems = useMemo(() => filterByPeriod(items, period), [items, period]);

  const periodSummary = useMemo(
    () =>
      rangeItems.reduce(
        (acc, item) => {
          if (item.type === 'income') acc.income += Number(item.amount || 0);
          else acc.expense += Number(item.amount || 0);
          return acc;
        },
        { income: 0, expense: 0 }
      ),
    [rangeItems]
  );

  const trendChartData = useMemo(
    () => buildPeriodTrendData(rangeItems, period),
    [rangeItems, period]
  );

  const savingsSeries = useMemo(
    () =>
      trendChartData.map((row) => ({
        key: row.key,
        label: row.label,
        displayLabel: row.label,
        value: row.net,
      })),
    [trendChartData]
  );

  const currentMonth = monthlySummary[0] || { income: 0, expense: 0, net: 0 };
  const previousMonth = monthlySummary[1] || { income: 0, expense: 0, net: 0 };
  const totalSpend = Math.max(1, currentMonth.expense || periodSummary.expense || 0);
  const forecastDelta = savingsPrediction.projectedSavings - savingsPrediction.currentSavings;
  const latestSavingsValue = savingsSeries[savingsSeries.length - 1]?.value || 0;
  const previousSavingsValue = savingsSeries[savingsSeries.length - 2]?.value || 0;
  const savingsDeltaPercent = Math.round(getDeltaPercent(latestSavingsValue, previousSavingsValue));
  const incomeDeltaPercent = Math.round(getDeltaPercent(currentMonth.income, previousMonth.income));
  const expenseDeltaPercent = Math.round(getDeltaPercent(currentMonth.expense, previousMonth.expense));
  const hasHealthScoreData = Boolean(userFinanceProfile?.hasHealthScoreData);
  const spendingScore = userFinanceProfile?.healthScore || 0;
  const spendingLabel = hasHealthScoreData ? getHealthLabel(spendingScore, t) : t('common.noDataYet');
  const savingsProjectionProgress =
    savingsPrediction.projectedSavings > 0
      ? Math.max(0, Math.min(1, savingsPrediction.currentSavings / savingsPrediction.projectedSavings))
      : 0;
  const overspendingLikely = savingsPrediction.projectedSavings < 0 || overspendAlerts.length > 0;

  const keyInsight = useMemo(
    () => getKeyInsight({ topCategories, currentMonth, previousMonth, t }),
    [topCategories, currentMonth, previousMonth, t]
  );

  useEffect(() => {
    getBudgetInsights({
      totals,
      monthlySummary,
      overspendAlerts,
      topCategories,
      budgetRecommendations,
      savingsOpportunity,
      anomalies,
      recurringTransactions,
      goals,
      t,
    })
      .then((nextInsights) => setAdvisorInsights(nextInsights.slice(0, 3)))
      .catch(() => setAdvisorInsights([t('reports.advisorUnavailable')]));
  }, [totals, monthlySummary, overspendAlerts, topCategories, budgetRecommendations, savingsOpportunity, anomalies, recurringTransactions, goals, t]);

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

    const result = await canIAffordThis({
      itemCost,
      monthlyIncome,
      fixedCosts,
      variableCosts,
    });
    setAffordability(result);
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
          topCategories,
          overspendAlerts,
          trendAnalysis,
          savingsPrediction,
          budgetRecommendations,
          savingsOpportunity,
          recurringTransactions,
          anomalies,
          goals,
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
          <Text style={styles.subtitle}>{t('reports.subtitle')}</Text>
        </View>

        <InsightHighlight title={keyInsight.title} detail={keyInsight.detail} icon={keyInsight.icon} />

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

        <SectionCard title={t('reports.incomeVsExpenseTitle')} subtitle={t('reports.incomeVsExpenseSubtitle', { period: t(`labels.periods.${period}`) })}>
          <TrendBars
            t={t}
            data={
              trendChartData.length
                ? trendChartData
                : [{ label: t('reports.now'), income: periodSummary.income, expense: periodSummary.expense }]
            }
          />
        </SectionCard>

        <SectionCard title={t('reports.topCategoriesTitle')} subtitle={t('reports.topCategoriesSubtitle')}>
          {topCategories.length === 0 ? (
            <Text style={styles.empty}>{t('reports.noCategoryData')}</Text>
          ) : (
            topCategories.map((item, index) => {
              const percent = Math.round((item.spent / totalSpend) * 100);
              return (
                <Pressable
                  key={`${item.id || item.name}-${index}`}
                  style={({ pressed }) => [styles.categoryCard, pressed && styles.cardPressed]}
                  onPress={() => navigation.navigate('CategoryTransactions', { category: item.name })}
                >
                  <View style={styles.categoryTopRow}>
                    <Text style={styles.categoryName}>{getCategoryLabel(item.name, t)}</Text>
                    <Text style={styles.categoryAmount}>{formatCurrency(item.spent)}</Text>
                  </View>
                  <View style={styles.categoryMetaRow}>
                    <Text style={styles.categoryPercent}>{t('reports.percentOfSpend', { percent })}</Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.icon} />
                  </View>
                  <ProgressBar progress={Math.min(1, percent / 100)} color={colors.primary} height={8} />
                </Pressable>
              );
            })
          )}
        </SectionCard>

        <SectionCard
          title={t('reports.savingsTrendTitle')}
          subtitle={
            savingsSeries.length > 1
              ? savingsDeltaPercent >= 0
                ? t('reports.savingsUpSubtitle', {
                    percent: Math.abs(savingsDeltaPercent),
                    period: t(`labels.comparisonPeriods.${getPeriodComparisonLabel(period)}`),
                  })
                : t('reports.savingsDownSubtitle', {
                    percent: Math.abs(savingsDeltaPercent),
                    period: t(`labels.comparisonPeriods.${getPeriodComparisonLabel(period)}`),
                  })
              : t('reports.savingsNetSubtitle', { period: t(`labels.periods.${period}`) })
          }
        >
          {savingsSeries.length === 0 ? (
            <Text style={styles.empty}>{t('reports.notEnoughData')}</Text>
          ) : (
            <>
              <Sparkline data={savingsSeries} />
              <View style={styles.savingsSummaryRow}>
                <Text style={styles.metricHeadline}>{formatCurrency(latestSavingsValue)}</Text>
                <Text style={[styles.deltaText, { color: getComparisonTone(savingsDeltaPercent) }]}>
                  {savingsDeltaPercent >= 0 ? t('reports.uptrend') : t('reports.downtrend')}
                </Text>
              </View>
            </>
          )}
        </SectionCard>

        <SectionCard title={t('reports.forecastingTitle')} subtitle={t('reports.forecastingSubtitle')}>
          <View style={styles.forecastRow}>
            <View style={styles.forecastMetric}>
              <Text style={styles.forecastLabel}>{t('common.current')}</Text>
              <Text style={styles.forecastValue}>{formatCurrency(savingsPrediction.currentSavings)}</Text>
            </View>
            <View style={styles.forecastMetric}>
              <Text style={styles.forecastLabel}>{t('common.projected')}</Text>
              <Text style={styles.forecastValue}>{formatCurrency(savingsPrediction.projectedSavings)}</Text>
            </View>
          </View>
          <ProgressBar
            progress={savingsProjectionProgress}
            color={overspendingLikely ? colors.warning : colors.primary}
            height={10}
          />
          <Text style={[styles.forecastHint, overspendingLikely && styles.warningText]}>
            {overspendingLikely
              ? t('reports.overrunTarget')
              : t('reports.pacingTarget', { amount: formatCurrency(forecastDelta) })}
          </Text>
        </SectionCard>

        <SectionCard title={t('reports.smartBudgetActionsTitle')} subtitle={t('reports.smartBudgetActionsSubtitle')}>
          {budgetRecommendations.slice(0, 3).map((item) => (
            <View key={item.id} style={styles.adviceRow}>
              <Ionicons name="bulb-outline" size={14} color={colors.primary} />
              <Text style={styles.adviceLine}>{getBudgetRecommendationText(item, t)}</Text>
            </View>
          ))}
          {savingsOpportunity.slice(0, 2).map((item) => (
            <View key={`${item.category}-saving`} style={styles.adviceRow}>
              <Ionicons name="leaf-outline" size={14} color={colors.success} />
              <Text style={styles.adviceLine}>{getSavingsOpportunityText(item, t)}</Text>
            </View>
          ))}
          {recurringTransactions.slice(0, 2).map((item) => (
            <View key={`${item.id}-recurring`} style={styles.adviceRow}>
              <Ionicons name="repeat-outline" size={14} color={colors.warning} />
              <Text style={styles.adviceLine}>{getRecurringTransactionText(item, t)}</Text>
            </View>
          ))}
          {anomalies.slice(0, 2).map((item) => (
            <View key={`${item.id}-anomaly`} style={styles.adviceRow}>
              <Ionicons name="warning-outline" size={14} color={colors.danger} />
              <Text style={styles.adviceLine}>{getAnomalyText(item, t)}</Text>
            </View>
          ))}
          {goals.slice(0, 2).map((goal) => (
            <View key={`${goal.id}-goal-advice`} style={styles.adviceRow}>
              <Ionicons name="flag-outline" size={14} color={getFeasibilityColor(goal.feasibility)} />
              <Text style={styles.adviceLine}>{getGoalAdviceText(goal, t)}</Text>
            </View>
          ))}
        </SectionCard>

        <View style={styles.comparisonRow}>
          <View style={styles.comparisonCardWrap}>
            <SectionCard title={t('reports.healthScoreTitle')} subtitle={spendingLabel}>
              <View style={styles.scoreWrap}>
                <Text style={[styles.scoreValue, !hasHealthScoreData && styles.scoreValueEmpty]}>
                  {hasHealthScoreData ? spendingScore : t('common.noDataYet')}
                </Text>
                <Text style={styles.scoreLabel}>
                  {hasHealthScoreData ? spendingLabel : t('reports.addMoreForHealth')}
                </Text>
              </View>
            </SectionCard>
          </View>

          <View style={styles.comparisonCardWrap}>
            <SectionCard title={t('reports.monthComparisonTitle')} subtitle={t('reports.monthComparisonSubtitle')}>
              <View style={styles.compareMetric}>
                <Text style={styles.compareLabel}>{t('common.income')}</Text>
                <Text style={[styles.compareValue, { color: getComparisonTone(incomeDeltaPercent) }]}>
                  {incomeDeltaPercent >= 0 ? t('reports.up') : t('reports.down')} {Math.abs(incomeDeltaPercent)}%
                </Text>
              </View>
              <View style={styles.compareMetric}>
                <Text style={styles.compareLabel}>{t('common.expense')}</Text>
                <Text
                  style={[
                    styles.compareValue,
                    { color: expenseDeltaPercent <= 0 ? colors.success : colors.warning },
                  ]}
                >
                  {expenseDeltaPercent >= 0 ? t('reports.up') : t('reports.down')} {Math.abs(expenseDeltaPercent)}%
                </Text>
              </View>
              <View style={styles.compareMetric}>
                <Text style={styles.compareLabel}>{t('reports.savings')}</Text>
                <Text style={[styles.compareValue, { color: getComparisonTone(savingsDeltaPercent) }]}>
                  {savingsDeltaPercent >= 0 ? t('reports.up') : t('reports.down')} {Math.abs(savingsDeltaPercent)}%
                </Text>
              </View>
            </SectionCard>
          </View>
        </View>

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
              <Text style={styles.affordabilityText}>{t('reports.disposable', { amount: formatCurrency(affordability.disposable) })}</Text>
              <Text style={styles.affordabilityText}>
                {t('reports.remainingAfterPurchase', { amount: formatCurrency(affordability.remainingAfterPurchase) })}
              </Text>
            </View>
          ) : null}

          {advisorInsights.map((line, index) => (
            <View key={`advice-${index}`} style={styles.adviceRow}>
              <Ionicons name="flash-outline" size={14} color={colors.primary} />
              <Text style={styles.adviceLine}>{line}</Text>
            </View>
          ))}
        </SectionCard>

        <SectionCard title={t('reports.aiChatTitle')} subtitle={t('reports.aiChatSubtitle')}>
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
    paddingTop: 5,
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
  subtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
  },
  highlightCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  highlightIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  highlightTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: 22,
    fontFamily: 'Inter_700Bold',
  },
  highlightDetail: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'Inter_400Regular',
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
  legendRow: {
    flexDirection: 'row',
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
  sparklineWrap: {
    height: 96,
    position: 'relative',
    marginBottom: spacing.xs,
  },
  sparklineGrid: {
    position: 'absolute',
    top: 36,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.border,
    opacity: 0.6,
  },
  sparklineSegment: {
    position: 'absolute',
    height: 3,
    borderRadius: 999,
  },
  sparklinePoint: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.card,
  },
  sparklineLabels: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sparklineLabelText: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'Inter_500Medium',
  },
  savingsSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metricHeadline: {
    color: colors.textPrimary,
    fontSize: 24,
    fontFamily: 'Inter_700Bold',
  },
  deltaText: {
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  forecastRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  forecastMetric: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  forecastLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  forecastValue: {
    color: colors.textPrimary,
    fontSize: 15,
    fontFamily: 'Inter_700Bold',
  },
  forecastHint: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  warningText: {
    color: colors.warning,
  },
  comparisonRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  comparisonCardWrap: {
    flex: 1,
  },
  scoreWrap: {
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  scoreValue: {
    color: colors.textPrimary,
    fontSize: 30,
    fontFamily: 'Inter_700Bold',
  },
  scoreValueEmpty: {
    fontSize: 18,
  },
  scoreLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  compareMetric: {
    gap: spacing.xs,
  },
  compareLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  compareValue: {
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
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
