import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTransactions } from './TransactionsProvider';
import { formatCurrency } from '../utils/format';
import ProgressBar from '../components/ui/ProgressBar';
import { colors, spacing } from '../theme/tokens';
import { useLanguage } from '../context/LanguageContext';
import {
  getBudgetStatusLabel,
  getBudgetStatusMessage,
  getCategoryLabel,
  getOverspendAlertText,
} from '../utils/localization';

function getStatusColor(status) {
  if (status === 'danger') return colors.danger;
  if (status === 'warning') return colors.warning;
  return colors.success;
}

export default function CategoriesScreen({ navigation }) {
  const { t } = useLanguage();
  const { categoryStatus, overspendAlerts, monthlySummary, savingsOpportunity, savingsPrediction } = useTransactions();
  const benefits = [
    t('categories.benefitTrack'),
    t('categories.benefitAvoid'),
    t('categories.benefitPlan'),
  ];

  const activeRows = categoryStatus.filter((item) => item.budget > 0 || item.spent > 0);
  const hasBudgets = activeRows.length > 0;
  const currentMonth = monthlySummary[0] || { income: 0, expense: 0, net: 0 };
  const hasIncomeTransactions = currentMonth.income > 0;
  const previewSavings =
    savingsOpportunity[0]?.amount > 0
      ? savingsOpportunity[0].amount
      : Math.max(0, savingsPrediction?.projectedSavings || currentMonth.net || 0);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>{t('categories.title')}</Text>
          <Text style={styles.subtitle}>{t('categories.subtitle')}</Text>
        </View>
        {hasBudgets ? (
          <Pressable
            style={({ pressed }) => [styles.manageButton, pressed && styles.manageButtonPressed]}
            onPress={() => navigation.navigate('BudgetSetup')}
          >
            <Text style={styles.manageButtonText}>{t('common.manage')}</Text>
          </Pressable>
        ) : (
          <View style={styles.managePlaceholder} />
        )}
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, !hasBudgets && styles.contentCentered]}
        showsVerticalScrollIndicator={false}
      >
        {overspendAlerts.length > 0 ? (
          <View style={styles.alertCard}>
            <Text style={styles.alertTitle}>{t('categories.alertTitle')}</Text>
            {overspendAlerts.slice(0, 3).map((alert) => (
              <Text key={alert.id} style={styles.alertText}>{getOverspendAlertText(alert, t)}</Text>
            ))}
          </View>
        ) : null}

        {!hasBudgets ? (
          <View style={styles.emptyCard}>
            <View style={styles.illustrationWrap}>
              <View style={styles.illustrationCircle}>
                <Ionicons name="pie-chart-outline" size={36} color={colors.primary} />
              </View>
              <View style={styles.illustrationBadge}>
                <Ionicons name="wallet-outline" size={16} color={colors.textPrimary} />
              </View>
            </View>

            <Text style={styles.emptyTitle}>{t('categories.emptyTitle')}</Text>
            <Text style={styles.emptyText}>{t('categories.emptyText')}</Text>

            <View style={styles.benefitsList}>
              {benefits.map((benefit) => (
                <View key={benefit} style={styles.benefitRow}>
                  <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
                  <Text style={styles.benefitText}>{benefit}</Text>
                </View>
              ))}
            </View>

            {hasIncomeTransactions ? (
              <View style={styles.statsCard}>
                <View style={styles.statRow}>
                  <View style={styles.statLabelWrap}>
                    <Ionicons name="trending-up-outline" size={16} color={colors.icon} />
                    <Text style={styles.statLabel}>{t('categories.monthlyIncome')}</Text>
                  </View>
                  <Text style={styles.statValue}>{formatCurrency(currentMonth.income)}</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statRow}>
                  <View style={styles.statLabelWrap}>
                    <Ionicons name="sparkles-outline" size={16} color={colors.icon} />
                    <Text style={styles.statLabel}>{t('categories.savingsPotential')}</Text>
                  </View>
                  <Text style={styles.statValue}>{formatCurrency(previewSavings)}</Text>
                </View>
              </View>
            ) : null}

            <Pressable
              style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed]}
              onPress={() => navigation.navigate('BudgetSetup')}
            >
              <Text style={styles.primaryButtonText}>{t('categories.createFirstBudget')}</Text>
            </Pressable>
          </View>
        ) : (
          activeRows.map((row) => (
            <Pressable
              key={row.id || row.name}
              style={styles.rowCard}
              onPress={() => navigation.navigate('CategoryTransactions', { category: row.name })}
            >
              <View style={styles.rowHead}>
                <Text style={styles.rowTitle}>{getCategoryLabel(row.name, t)}</Text>
                <Text style={[styles.rowState, { color: getStatusColor(row.status) }]}>
                  {getBudgetStatusLabel(row.status, t)}
                </Text>
              </View>

              <View style={styles.rowMetricLine}>
                <Text style={styles.rowAmounts}>{formatCurrency(row.spent)} / {formatCurrency(row.budget)}</Text>
                <Text style={styles.rowPercent}>{t('categories.percentUsed', { percent: row.percentageUsed })}</Text>
              </View>
              <ProgressBar
                progress={row.budget > 0 ? row.spent / row.budget : 0}
                color={getStatusColor(row.status)}
              />

              <View style={styles.rowMeta}>
                <Text style={styles.rowMetaText}>{t('categories.remaining', { amount: formatCurrency(Math.max(0, row.remaining)) })}</Text>
                <Text style={styles.rowMetaText}>{t('categories.lastMonth', { amount: formatCurrency(row.lastMonthSpent) })}</Text>
              </View>
              <View style={styles.rowMeta}>
                <Text style={styles.rowMetaText}>
                  {t('categories.trend', {
                    symbol: row.trendDirection === 'up' ? '+' : row.trendDirection === 'down' ? '-' : '',
                    amount: formatCurrency(Math.abs(row.trendAmount)),
                  })}
                </Text>
                <Text style={styles.rowMetaText}>
                  {t('categories.rollover', {
                    amount: row.rollover ? formatCurrency(Math.max(0, row.rolloverAmount)) : t('common.off'),
                  })}
                </Text>
              </View>
              <Text style={styles.statusMessage}>{getBudgetStatusMessage(row, t)}</Text>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: 5,
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    marginTop: 10,
    fontFamily: 'Inter_700Bold',
  },
  subtitle: {
    marginTop: 7,
    color: colors.subtext,
    fontSize: 13,
    marginBottom: 10,
    fontFamily: 'Inter_400Regular',
  },
  manageButton: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginTop: 10,
    marginRight: spacing.xs,
  },
  manageButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  manageButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  managePlaceholder: {
    width: 76,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  contentCentered: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  alertCard: {
    backgroundColor: colors.card,
    borderColor: colors.dangerDark,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.xs,
  },
  alertTitle: {
    color: colors.danger,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  alertText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.md,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 24,
    lineHeight: 30,
    textAlign: 'center',
    fontFamily: 'Inter_700Bold',
  },
  emptyText: {
    color: colors.subtext,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    fontFamily: 'Inter_400Regular',
  },
  illustrationWrap: {
    alignSelf: 'center',
    width: 108,
    height: 108,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  illustrationCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationBadge: {
    position: 'absolute',
    right: 8,
    bottom: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitsList: {
    gap: spacing.sm,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  benefitText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  statsCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  statLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  statValue: {
    color: colors.textPrimary,
    fontSize: 15,
    fontFamily: 'Inter_700Bold',
  },
  statDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  primaryButton: {
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  rowCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  rowHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowTitle: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  rowState: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  overText: {
    color: colors.danger,
  },
  goodText: {
    color: colors.success,
  },
  rowAmounts: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
  },
  rowMetricLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rowPercent: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  rowMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rowMetaText: {
    color: colors.subtext,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  statusMessage: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_500Medium',
  },
});
