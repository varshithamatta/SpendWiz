import { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useNotifications } from '../context/NotificationsContext';
import { useTransactions } from './TransactionsProvider';
import { formatCurrency } from '../utils/format';
import ProgressBar from '../components/ui/ProgressBar';
import { spacing } from '../theme/tokens';
import { screenTopPadding } from '../theme/layout';
import { addGoalContribution } from '../services/goals';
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

const emptyContributionDraft = {
  goalId: '',
  goalName: '',
  amount: '',
  date: new Date().toISOString().slice(0, 10),
  note: '',
};

export default function DashboardScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const { t } = useLanguage();
  const { hasUnread } = useNotifications();
  const {
    totals,
    monthlySummary,
    goals,
    overspendAlerts,
    budgetRecommendations,
    savingsOpportunity,
    anomalies,
    savingsPrediction,
    items,
  } = useTransactions();
  const [contributionOpen, setContributionOpen] = useState(false);
  const [contributionDraft, setContributionDraft] = useState(emptyContributionDraft);
  const [contributing, setContributing] = useState(false);

  const currentMonth = monthlySummary[0] || { income: 0, expense: 0, net: 0 };
  const activeGoal = goals[0] || null;
  const recentTransactions = items.slice(0, 4);
  const firstName = (user?.displayName || t('common.user')).split(' ')[0];
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? t('dashboard.goodMorning') : hour < 18 ? t('dashboard.goodAfternoon') : t('dashboard.goodEvening');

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

  const openContribution = (goal) => {
    setContributionDraft({
      goalId: goal.id,
      goalName: goal.title || goal.name,
      amount: '',
      date: new Date().toISOString().slice(0, 10),
      note: '',
    });
    setContributionOpen(true);
  };

  const onSaveContribution = async () => {
    if (!user?.uid) return;

    const amount = Number(contributionDraft.amount || 0);
    if (amount <= 0) {
      Alert.alert(t('goals.validationTitle'), t('goals.contributionRequired'));
      return;
    }

    setContributing(true);
    try {
      await addGoalContribution(user.uid, contributionDraft.goalId, {
        amount,
        date: contributionDraft.date,
        note: contributionDraft.note,
      });
      setContributionOpen(false);
      setContributionDraft(emptyContributionDraft);
      Alert.alert(t('goals.contributionSaved'), t('goals.contributionSavedMessage', { name: contributionDraft.goalName }));
    } catch (error) {
      Alert.alert(t('goals.contributionFailed'), error.message);
    } finally {
      setContributing(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topHeader}>
          <View style={styles.profileHeaderGroup}>
            <Pressable
              style={({ pressed }) => [styles.profileBox, pressed && styles.profileBoxPressed]}
              onPress={() => navigation.navigate('Profile')}
            >
              <Ionicons name="person-outline" size={22} color={COLORS.primary} />
            </Pressable>
            <View style={styles.headerCopy}>
              <Text style={styles.greetingText}>{greeting}</Text>
              <Text style={styles.nameText}>{firstName}</Text>
            </View>
          </View>
          <Pressable onPress={() => navigation.navigate('Notifications')} style={styles.headerIconWrap}>
            <Ionicons name="notifications-outline" size={22} color={COLORS.icon} />
            {hasUnread ? <View style={styles.notificationBadge} /> : null}
          </Pressable>
        </View>

        <Pressable
          style={({ pressed }) => [styles.mainCard, pressed && styles.mainCardPressed]}
          onPress={() => navigation.navigate('MonthlyOverview')}
        >
          <Text style={styles.balanceLabel}>{t('dashboard.totalBalance')}</Text>
          <View style={styles.balanceTitleRow}>
            <Text style={styles.balanceValue}>{formatCurrency(totals.balance)}</Text>
            <Ionicons name="chevron-forward" size={20} color={COLORS.icon} />
          </View>
          <View style={styles.metricRow}>
            <View style={styles.metricCol}>
              <View style={styles.metricLabelRow}>
                <View style={[styles.metricIconBox, styles.incomeIconBox]}>
                  <Ionicons name="trending-up-outline" size={13} color={COLORS.success} />
                </View>
                <Text style={styles.metricLabel}>{t('dashboard.income')}</Text>
              </View>
              <Text style={styles.metricValue}>{formatCurrency(totals.totalIncome)}</Text>
            </View>
            <View style={styles.metricCol}>
              <View style={styles.metricLabelRow}>
                <View style={[styles.metricIconBox, styles.expenseIconBox]}>
                  <Ionicons name="receipt-outline" size={13} color={COLORS.danger} />
                </View>
                <Text style={styles.metricLabel}>{t('dashboard.expense')}</Text>
              </View>
              <Text style={styles.metricValue}>{formatCurrency(totals.totalExpense)}</Text>
            </View>
          </View>
        </Pressable>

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
              <View style={styles.goalActions}>
                <Pressable
                  style={({ pressed }) => [styles.goalAddMoneyButton, pressed && styles.primaryButtonPressed]}
                  onPress={() => openContribution(activeGoal)}
                >
                  <Ionicons name="add-outline" size={16} color={COLORS.textPrimary} />
                  <Text style={styles.goalAddMoneyText}>{t('goals.addMoney')}</Text>
                </Pressable>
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
              const isGoalContribution = item.source === 'goal-contribution';
              const visual = getTransactionVisual(item.category, isIncome, t);
              return (
                <View key={item.id} style={styles.transactionCard}>
                  <View style={styles.transactionLeft}>
                    <View style={[styles.transactionIcon, { backgroundColor: visual.bg }]}>
                      <Ionicons name={visual.icon} size={16} color={visual.iconColor} />
                    </View>
                    <View>
                      <Text style={styles.transactionTitle}>
                        {isGoalContribution ? formatCurrency(item.amount) : item.merchantName || getCategoryLabel(item.category, t)}
                      </Text>
                      <Text style={styles.transactionSubtitle}>
                        {isGoalContribution
                          ? t('dashboard.addedToGoal', { name: item.merchantName || item.note || t('goals.title') })
                          : `${getCategoryLabel(item.category, t)}${item.isRecurring ? ` | ${t('transactions.recurring')}` : ''}${item.isAnomaly ? ` | ${t('transactions.unusual')}` : ''}`}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.transactionRight}>
                    <Text style={[styles.transactionAmount, isIncome && styles.incomeAmount, isGoalContribution && styles.goalContributionAmount]}>
                      {isIncome ? '+' : isGoalContribution ? '' : '-'}
                      {isGoalContribution ? t('reports.savings') : formatCurrency(item.amount)}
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

      <Modal
        transparent
        visible={contributionOpen}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setContributionOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.keyboardAvoidingView}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalBackdrop}>
            <ScrollView
              style={styles.modalCard}
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
            <Text style={styles.modalTitle}>{t('goals.addMoney')}</Text>
            <Text style={styles.modalSubtitle}>{contributionDraft.goalName}</Text>

            <TextInput
              value={contributionDraft.amount}
              onChangeText={(value) => setContributionDraft((prev) => ({ ...prev, amount: value.replace(/[^0-9.]/g, '') }))}
              style={styles.input}
              placeholder={t('goals.contributionAmount')}
              placeholderTextColor={COLORS.textMuted}
              keyboardType="decimal-pad"
            />
            <TextInput
              value={contributionDraft.date}
              onChangeText={(value) => setContributionDraft((prev) => ({ ...prev, date: value }))}
              style={styles.input}
              placeholder={t('goals.contributionDate')}
              placeholderTextColor={COLORS.textMuted}
            />
            <TextInput
              value={contributionDraft.note}
              onChangeText={(value) => setContributionDraft((prev) => ({ ...prev, note: value }))}
              style={styles.input}
              placeholder={t('goals.contributionNote')}
              placeholderTextColor={COLORS.textMuted}
            />

            <View style={styles.modalActions}>
              <Pressable style={styles.secondaryModalButton} onPress={() => setContributionOpen(false)}>
                <Text style={styles.secondaryModalButtonText}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable style={styles.primaryModalButton} onPress={onSaveContribution} disabled={contributing}>
                <Text style={styles.primaryModalButtonText}>
                  {contributing ? t('goals.saving') : t('goals.saveContribution')}
                </Text>
              </Pressable>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    paddingTop: screenTopPadding,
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
    flex: 1,
  },
  profileHeaderGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  profileBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBoxPressed: {
    opacity: 0.86,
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
  mainCardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.995 }],
  },
  balanceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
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
  metricIconBox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  incomeIconBox: {
    backgroundColor: 'rgba(34, 197, 94, 0.14)',
  },
  expenseIconBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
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
  goalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  goalAddMoneyButton: {
    minHeight: 40,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  goalAddMoneyText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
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
  goalContributionAmount: {
    color: COLORS.primary,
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
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 35,
    fontFamily: 'Inter_400Regular',
  },
  keyboardAvoidingView: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: spacing.md,
    gap: spacing.sm,
    maxHeight: '88%',
  },
  modalScrollContent: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  modalTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  modalSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: COLORS.textPrimary,
    fontFamily: 'Inter_500Medium',
    backgroundColor: COLORS.surface,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  primaryModalButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  primaryModalButtonText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  secondaryModalButton: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  secondaryModalButtonText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
});
