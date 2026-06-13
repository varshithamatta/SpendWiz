import { useMemo } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTransactions } from './TransactionsProvider';
import { formatCurrency } from '../utils/format';
import { colors, spacing } from '../theme/tokens';
import { screenTopPadding } from '../theme/layout';

function parseTransactionDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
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

function getMonthLabel(monthKey) {
  return fromMonthKey(monthKey).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

function getPrefillDate(monthKey) {
  return `${monthKey}-01`;
}

function buildMonthlyRows(items) {
  const now = new Date();
  const currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  let earliestMonth = currentMonth;
  const monthMap = new Map();

  items.forEach((item) => {
    const date = parseTransactionDate(item.date);
    if (!date) return;

    const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
    if (monthStart < earliestMonth) earliestMonth = monthStart;

    const key = toMonthKey(monthStart);
    const current = monthMap.get(key) || {
      month: key,
      income: 0,
      expense: 0,
      goalSavings: 0,
      transactions: 0,
    };

    const amount = Number(item.amount || 0);
    if (item.type === 'income') {
      current.income += amount;
    } else if (item.source === 'goal-contribution') {
      current.goalSavings += amount;
    } else {
      current.expense += amount;
    }
    current.transactions += 1;
    monthMap.set(key, current);
  });

  const rows = [];
  for (let cursor = earliestMonth; cursor <= currentMonth; cursor = addMonths(cursor, 1)) {
    const key = toMonthKey(cursor);
    const row = monthMap.get(key) || {
      month: key,
      income: 0,
      expense: 0,
      goalSavings: 0,
      transactions: 0,
    };
    rows.push({
      ...row,
      savings: row.income - row.expense - row.goalSavings,
    });
  }

  return rows.reverse();
}

export default function MonthlyOverviewScreen({ navigation }) {
  const { items, totals } = useTransactions();
  const monthlyRows = useMemo(() => buildMonthlyRows(items), [items]);

  const addForMonth = (monthKey, type) => {
    navigation.navigate('TransactionForm', {
      prefillType: type,
      prefillDate: getPrefillDate(monthKey),
      prefillCategory: type === 'income' ? 'Salary' : undefined,
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={20} color={colors.icon} />
        </Pressable>
        <Text style={styles.headerTitle}>Monthly Balance</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Total Balance</Text>
          <Text style={styles.summaryValue}>{formatCurrency(totals.balance)}</Text>
          <Text style={styles.summaryHint}>Income, expenses, and savings grouped by transaction month.</Text>
        </View>

        {monthlyRows.map((item) => {
          const hasNoEntries = item.transactions === 0;
          return (
            <View key={item.month} style={styles.monthCard}>
              <View style={styles.monthHeader}>
                <View>
                  <Text style={styles.monthTitle}>{getMonthLabel(item.month)}</Text>
                  <Text style={styles.monthSubtitle}>
                    {hasNoEntries ? 'No entries added for this month' : `${item.transactions} transaction${item.transactions === 1 ? '' : 's'}`}
                  </Text>
                </View>
                <View style={[styles.statusPill, item.savings < 0 && styles.statusPillDanger]}>
                  <Text style={[styles.statusPillText, item.savings < 0 && styles.statusPillTextDanger]}>
                    {item.savings >= 0 ? 'Saved' : 'Deficit'}
                  </Text>
                </View>
              </View>

              <View style={styles.metricGrid}>
                <View style={styles.metricBox}>
                  <View style={styles.metricLabelRow}>
                    <Ionicons name="trending-up-outline" size={13} color={colors.success} />
                    <Text style={styles.metricLabel}>Income</Text>
                  </View>
                  <Text style={styles.incomeValue}>{formatCurrency(item.income)}</Text>
                </View>
                <View style={styles.metricBox}>
                  <View style={styles.metricLabelRow}>
                    <Ionicons name="receipt-outline" size={13} color={colors.danger} />
                    <Text style={styles.metricLabel}>Expense</Text>
                  </View>
                  <Text style={styles.expenseValue}>{formatCurrency(item.expense)}</Text>
                </View>
              </View>

              <View style={styles.metricGrid}>
                <View style={styles.metricBox}>
                  <View style={styles.metricLabelRow}>
                    <Ionicons name="wallet-outline" size={13} color={colors.textPrimary} />
                    <Text style={styles.metricLabel}>Savings</Text>
                  </View>
                  <Text style={[styles.metricValue, item.savings < 0 && styles.expenseValue]}>
                    {formatCurrency(item.savings)}
                  </Text>
                </View>
                <View style={styles.metricBox}>
                  <View style={styles.metricLabelRow}>
                    <Ionicons name="flag-outline" size={13} color={colors.primary} />
                    <Text style={styles.metricLabel}>Goals</Text>
                  </View>
                  <Text style={styles.goalValue}>{formatCurrency(item.goalSavings)}</Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <Pressable
                  style={({ pressed }) => [styles.actionButton, pressed && styles.actionButtonPressed]}
                  onPress={() => addForMonth(item.month, 'income')}
                >
                  <Ionicons name="add-circle-outline" size={16} color="#ffffff" />
                  <Text style={styles.actionButtonText}>Add income</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.secondaryActionButton, pressed && styles.actionButtonPressed]}
                  onPress={() => addForMonth(item.month, 'expense')}
                >
                  <Ionicons name="receipt-outline" size={16} color={colors.text} />
                  <Text style={styles.secondaryActionText}>Add expense</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  headerSpacer: {
    width: 40,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  summaryCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.card,
    padding: spacing.md,
    gap: spacing.xs,
  },
  summaryLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  summaryValue: {
    color: colors.textPrimary,
    fontSize: 32,
    fontFamily: 'Inter_700Bold',
  },
  summaryHint: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  monthCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.card,
    padding: spacing.md,
    gap: spacing.md,
  },
  monthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  monthTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontFamily: 'Inter_700Bold',
  },
  monthSubtitle: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  statusPill: {
    borderRadius: 999,
    backgroundColor: 'rgba(34, 197, 94, 0.16)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  statusPillDanger: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
  },
  statusPillText: {
    color: colors.success,
    fontSize: 11,
    fontFamily: 'Inter_700Bold',
  },
  statusPillTextDanger: {
    color: colors.danger,
  },
  metricGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricBox: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  metricLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  metricValue: {
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  incomeValue: {
    color: colors.success,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  expenseValue: {
    color: colors.danger,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  goalValue: {
    color: colors.primary,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  actionButtonPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.99 }],
  },
  actionButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  secondaryActionButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  secondaryActionText: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
});
