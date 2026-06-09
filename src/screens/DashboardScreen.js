import { useMemo } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useNotifications } from '../context/NotificationsContext';
import { useTransactions } from './TransactionsProvider';
import { formatCurrency } from '../utils/format';
import ProgressBar from '../components/ui/ProgressBar';
import { spacing } from '../theme/tokens';
import {
  getAnomalyText,
  getBudgetRecommendationText,
  getCategoryLabel,
  getSavingsOpportunityText,
} from '../utils/localization';

const COLORS = {
  primary: '#0466c8',
  primaryDark: '#0353a4',
  accent: '#023e7d',
  background: '#001233',
  surface: '#002855',
  card: '#001845',
  textPrimary: '#ffffff',
  textSecondary: '#979dac',
  textMuted: '#7d8597',
  border: '#33415c',
  icon: '#5c677d',
  shadow: '#000000',
  success: '#22c55e',
  successDark: '#15803d',
  danger: '#ef4444',
  dangerDark: '#dc2626',
  warmBg: '#3b2a14',
  warmIcon: '#fb923c',
  violetBg: '#2d1f4f',
  violetIcon: '#a78bfa',
  blueBg: '#112f57',
  blueIcon: '#60a5fa',
  neutralBg: '#21304d',
};

export default function DashboardScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const { t } = useLanguage();
  const { hasUnread } = useNotifications();
  const {
    totals,
    monthlySummary,
    userFinanceProfile,
    goals,
    overspendAlerts,
    budgetRecommendations,
    savingsOpportunity,
    anomalies,
    savingsPrediction,
    items,
  } = useTransactions();

  const currentMonth = monthlySummary[0] || { income: 0, expense: 0, net: 0 };
  const activeGoal = goals[0] || null;
  const recentTransactions = items.slice(0, 4);
  const firstName = (user?.displayName || t('common.user')).split(' ')[0];
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? t('dashboard.goodMorning') : hour < 18 ? t('dashboard.goodAfternoon') : t('dashboard.goodEvening');
  const savingsRatePercent = Math.max(0, Math.round((userFinanceProfile.savingsRate || 0) * 100));
  const hasHealthScoreData = Boolean(userFinanceProfile.hasHealthScoreData);

  const smartInsight = useMemo(() => {
    if (anomalies.length) {
      return getAnomalyText(anomalies[0], t);
    }

    if (overspendAlerts.length) {
      const top = overspendAlerts[0];
      return t('dashboard.overspendingAlert', {
        category: getCategoryLabel(top.category, t),
        amount: formatCurrency(top.overspendAmount),
      });
    }

    if (savingsOpportunity.length) {
      return getSavingsOpportunityText(savingsOpportunity[0], t);
    }

    if (budgetRecommendations.length) {
      return getBudgetRecommendationText(budgetRecommendations[0], t);
    }

    if (savingsPrediction.projectedSavings < 0) {
      return t('dashboard.deficitForecast');
    }

    if (currentMonth.net > 0) {
      return t('dashboard.projectedSavings', {
        amount: formatCurrency(savingsPrediction.projectedSavings),
      });
    }

    return t('dashboard.addMoreTransactions');
  }, [anomalies, overspendAlerts, savingsOpportunity, budgetRecommendations, savingsPrediction.projectedSavings, currentMonth.net, t]);

  const activeGoalProgress = activeGoal
    ? activeGoal.progress ?? (activeGoal.targetAmount > 0 ? activeGoal.currentAmount / activeGoal.targetAmount : 0)
    : 0;
  const activeGoalPercent = Math.max(0, Math.round(activeGoalProgress * 100));
  const remainingGoalAmount = activeGoal?.remaining ?? Math.max(0, (activeGoal?.targetAmount || 0) - (activeGoal?.currentAmount || 0));

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topHeader}>
          <View style={styles.headerCopy}>
            <Text style={styles.greetingText}>{greeting}</Text>
            <Text style={styles.nameText}>{firstName}</Text>
          </View>
          <Pressable onPress={() => navigation.navigate('Notifications')} style={styles.headerIconWrap}>
            <Ionicons name="notifications-outline" size={22} color={COLORS.icon} />
            {hasUnread ? <View style={styles.notificationBadge} /> : null}
          </Pressable>
        </View>

        <View style={styles.mainCard}>
          <Text style={styles.balanceLabel}>{t('dashboard.totalBalance')}</Text>
          <Text style={styles.balanceValue}>{formatCurrency(totals.balance)}</Text>
          <View style={styles.metricRow}>
            <View style={styles.metricCol}>
              <View style={styles.metricLabelRow}>
                <View style={[styles.dot, styles.incomeDot]} />
                <Text style={styles.metricLabel}>{t('dashboard.incomeThisMonth')}</Text>
              </View>
              <Text style={styles.metricValue}>{formatCurrency(currentMonth.income)}</Text>
            </View>
            <View style={styles.metricCol}>
              <View style={styles.metricLabelRow}>
                <View style={[styles.dot, styles.expenseDot]} />
                <Text style={styles.metricLabel}>{t('dashboard.expenseThisMonth')}</Text>
              </View>
              <Text style={styles.metricValue}>{formatCurrency(currentMonth.expense)}</Text>
            </View>
          </View>
          <View style={styles.cardDivider} />
          <View style={styles.savingsRow}>
            <Text style={styles.savingsLabel}>{t('dashboard.savingsRate')}</Text>
            <View style={styles.savingsRight}>
              <Ionicons name="trending-up-outline" size={14} color={COLORS.primary} />
              <Text style={[styles.savingsRateText, savingsRatePercent > 0 ? styles.positiveValue : styles.neutralValue]}>
                {savingsRatePercent}%
              </Text>
            </View>
          </View>
          <View style={styles.savingsRow}>
            <Text style={styles.savingsLabel}>{t('reports.healthScoreTitle')}</Text>
            <View style={styles.savingsRight}>
              <Ionicons name="pulse-outline" size={14} color={COLORS.primary} />
              <Text style={[styles.savingsRateText, hasHealthScoreData ? styles.positiveValue : styles.neutralValue]}>
                {hasHealthScoreData ? `${userFinanceProfile.healthScore}/100` : t('common.noDataYet')}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('dashboard.activeGoal')}</Text>
          <Pressable onPress={() => navigation.navigate('Goals')}>
            <Text style={styles.viewAllText}>{t('dashboard.viewAll')}</Text>
          </Pressable>
        </View>

        <View style={styles.goalCard}>
          {activeGoal ? (
            <>
              <View style={styles.goalHeader}>
                <View style={styles.goalTitleWrap}>
                  <Ionicons name="compass-outline" size={14} color={COLORS.primary} />
                  <Text style={styles.goalName}>{activeGoal.title || activeGoal.name}</Text>
                </View>
                <Text style={styles.goalPercent}>{activeGoalPercent}%</Text>
              </View>
              <Text style={styles.goalTargetText}>{t('dashboard.target', { amount: formatCurrency(activeGoal.targetAmount) })}</Text>
              <ProgressBar progress={activeGoalProgress} color={COLORS.primary} height={7} />
              <View style={styles.goalStatsRow}>
                <Text style={styles.goalStatText}>{t('dashboard.saved', { amount: formatCurrency(activeGoal.currentSaved ?? activeGoal.currentAmount) })}</Text>
                <Text style={styles.goalStatText}>{t('dashboard.toGo', { amount: formatCurrency(remainingGoalAmount) })}</Text>
              </View>
            </>
          ) : (
            <Pressable
              style={({ pressed }) => [styles.goalButton, pressed && styles.primaryButtonPressed]}
              onPress={() => navigation.navigate('Goals')}
            >
              <Text style={styles.goalButtonText}>{t('dashboard.createFirstGoal')}</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.insightCard}>
          <Text style={styles.insightTitle}>{t('dashboard.monthlyInsight')}</Text>
          <Text style={styles.insightText}>{smartInsight}</Text>
          <Pressable onPress={() => navigation.navigate('Analysis')}>
            <Text style={styles.insightLink}>{t('dashboard.viewDetails')}</Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('dashboard.recentTransactions')}</Text>
          <Pressable onPress={() => navigation.navigate('Transactions')}>
            <Text style={styles.viewAllText}>{t('dashboard.viewAll')}</Text>
          </Pressable>
        </View>

        <View style={styles.transactionsWrap}>
          {recentTransactions.length ? (
            recentTransactions.map((item) => {
              const isIncome = item.type === 'income';
              const visual = getTransactionVisual(item.category, isIncome, t);
              return (
                <View key={item.id} style={styles.transactionCard}>
                  <View style={styles.transactionLeft}>
                    <View style={[styles.transactionIcon, { backgroundColor: visual.bg }]}>
                      <Ionicons name={visual.icon} size={16} color={visual.iconColor} />
                    </View>
                    <View>
                      <Text style={styles.transactionTitle}>{item.merchantName || getCategoryLabel(item.category, t)}</Text>
                      <Text style={styles.transactionSubtitle}>
                        {getCategoryLabel(item.category, t)}
                        {item.isRecurring ? ` | ${t('transactions.recurring')}` : ''}
                        {item.isAnomaly ? ` | ${t('transactions.unusual')}` : ''}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.transactionRight}>
                    <Text style={[styles.transactionAmount, isIncome && styles.incomeAmount]}>
                      {isIncome ? '+' : '-'}
                      {formatCurrency(item.amount)}
                    </Text>
                    <Text style={styles.transactionTime}>{getRelativeDateLabel(item.date, t)}</Text>
                  </View>
                </View>
              );
            })
          ) : (
            <Pressable
              style={({ pressed }) => [styles.goalButton, pressed && styles.primaryButtonPressed]}
              onPress={() => navigation.navigate('TransactionForm')}
            >
              <Text style={styles.goalButtonText}>{t('dashboard.addFirstTransaction')}</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function getRelativeDateLabel(dateValue, t) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffMs = startOfToday.getTime() - startOfDate.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return `${t('common.today')}, ${date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
  }
  if (diffDays === 1) return t('common.yesterday');
  if (diffDays > 1 && diffDays < 7) return t('dashboard.daysAgo', { count: diffDays });

  return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
}

function getTransactionVisual(category, isIncome, t) {
  const safeCategory = String(category || '').toLowerCase();
  if (isIncome) {
    return {
      icon: 'trending-up-outline',
      bg: COLORS.neutralBg,
      iconColor: COLORS.success,
      fallbackSubtext: t('dashboard.income'),
    };
  }
  if (safeCategory.includes('food')) {
    return { icon: 'cafe-outline', bg: COLORS.warmBg, iconColor: COLORS.warmIcon, fallbackSubtext: t('dashboard.foodDining') };
  }
  if (safeCategory.includes('rent') || safeCategory.includes('house')) {
    return { icon: 'home-outline', bg: COLORS.violetBg, iconColor: COLORS.violetIcon, fallbackSubtext: t('dashboard.housing') };
  }
  if (safeCategory.includes('shop') || safeCategory.includes('elect')) {
    return { icon: 'cart-outline', bg: COLORS.blueBg, iconColor: COLORS.blueIcon, fallbackSubtext: t('dashboard.shopping') };
  }
  return { icon: 'wallet-outline', bg: COLORS.neutralBg, iconColor: COLORS.icon, fallbackSubtext: t('dashboard.expense') };
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: 5,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl + spacing.sm,
    gap: 16,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  headerCopy: {
    gap: 4,
  },
  headerIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notificationBadge: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.danger,
  },
  greetingText: {
    color: COLORS.textSecondary,
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
  },
  nameText: {
    color: COLORS.textPrimary,
    fontSize: 32,
    lineHeight: 38,
    fontFamily: 'Inter_700Bold',
  },
  mainCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: spacing.md,
    gap: 14,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 8,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  metricCol: {
    flex: 1,
    gap: 6,
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  incomeDot: {
    backgroundColor: COLORS.success,
  },
  expenseDot: {
    backgroundColor: COLORS.danger,
  },
  metricLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  metricValue: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontFamily: 'Inter_400Regular',
  },
  cardDivider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  savingsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  savingsLabel: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
  },
  savingsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  savingsRateText: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  positiveValue: {
    color: COLORS.success,
  },
  neutralValue: {
    color: COLORS.textPrimary,
  },
  sectionHeader: {
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontFamily: 'Inter_600SemiBold',
  },
  viewAllText: {
    color: COLORS.primary,
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  goalCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: spacing.md,
    gap: 12,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 6,
  },
  goalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  goalTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  goalName: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
  },
  goalPercent: {
    color: COLORS.primary,
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
  },
  goalTargetText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
  },
  goalStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  goalStatText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  goalButton: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: 14,
  },
  goalButtonText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  primaryButtonPressed: {
    backgroundColor: COLORS.primaryDark,
    transform: [{ scale: 0.98 }],
  },
  insightCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 8,
  },
  insightTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
  },
  insightText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: 'Inter_400Regular',
  },
  insightLink: {
    color: COLORS.primary,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  transactionsWrap: {
    gap: 10,
    paddingBottom: spacing.lg,
  },
  transactionCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    paddingHorizontal: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  transactionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  transactionIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  transactionTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  transactionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  transactionRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  transactionAmount: {
    color: COLORS.danger,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  incomeAmount: {
    color: COLORS.success,
  },
  transactionTime: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  balanceLabel: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
  },
  balanceValue: {
    color: COLORS.textPrimary,
    fontSize: 35,
    fontFamily: 'Inter_400Regular',
  },
});
