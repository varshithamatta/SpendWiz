import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTransactions } from './TransactionsProvider';
import { useAuth } from '../context/AuthContext';
import { removeTransaction } from '../services/transactions';
import { formatCurrency, formatDate } from '../utils/format';
import { colors, spacing } from '../theme/tokens';
import SwipeableTransactionCard from '../components/ui/SwipeableTransactionCard';
import ActionSnackbar from '../components/ui/ActionSnackbar';
import { useLanguage } from '../context/LanguageContext';
import { formatMonthName, formatTime } from '../utils/format';
import { getCategoryLabel } from '../utils/localization';

const SWIPE_HINT_KEY = 'hasSeenSwipeHint';

function FilterButton({ label, active, onPress }) {
  return (
    <Pressable style={[styles.filterButton, active && styles.filterButtonActive]} onPress={onPress}>
      <Text style={[styles.filterText, active && styles.filterTextActive]}>{label}</Text>
    </Pressable>
  );
}

function parseTransactionDate(dateValue) {
  if (dateValue instanceof Date) return dateValue;

  const match = String(dateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const parsed = new Date(year, month, day);

    if (
      !Number.isNaN(parsed.getTime()) &&
      parsed.getFullYear() === year &&
      parsed.getMonth() === month &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
  }

  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function shiftMonth(date, offset) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1);
}

function isSameMonth(dateValue, targetDate) {
  const parsed = parseTransactionDate(dateValue);
  if (!parsed) return false;
  return (
    parsed.getFullYear() === targetDate.getFullYear() &&
    parsed.getMonth() === targetDate.getMonth()
  );
}

export default function TransactionsScreen({ navigation }) {
  const { items } = useTransactions();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [filter, setFilter] = useState('all');
  const [selectedMonthDate, setSelectedMonthDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [yearPickerVisible, setYearPickerVisible] = useState(false);
  const [showSwipeHint, setShowSwipeHint] = useState(false);
  const [hiddenIds, setHiddenIds] = useState([]);
  const [snackbarVisible, setSnackbarVisible] = useState(false);
  const hintLoaded = useRef(false);
  const pendingDeleteRef = useRef(null);
  const deleteTimerRef = useRef(null);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((item) => item.type === filter);
  }, [items, filter]);

  const visibleItems = useMemo(
    () => filteredItems.filter((item) => !hiddenIds.includes(item.id)),
    [filteredItems, hiddenIds]
  );

  const monthItems = useMemo(
    () =>
      visibleItems
        .filter((item) => isSameMonth(item.date, selectedMonthDate))
        .sort((left, right) => {
          const leftTime = parseTransactionDate(left.date)?.getTime() || 0;
          const rightTime = parseTransactionDate(right.date)?.getTime() || 0;
          return rightTime - leftTime;
        }),
    [selectedMonthDate, visibleItems]
  );

  const availableYears = useMemo(() => {
    const years = items
      .map((item) => parseTransactionDate(item.date)?.getFullYear())
      .filter((year) => Number.isFinite(year));
    const selectedYear = selectedMonthDate.getFullYear();
    const currentYear = new Date().getFullYear();
    const floor = Math.min(currentYear, selectedYear, ...(years.length ? years : [currentYear]));
    const ceiling = Math.max(currentYear, selectedYear, ...(years.length ? years : [currentYear]));

    return Array.from({ length: ceiling - floor + 1 }, (_, index) => ceiling - index);
  }, [items, selectedMonthDate]);

  const selectedMonthLabel = useMemo(
    () => formatMonthName(selectedMonthDate, { month: 'long' }),
    [selectedMonthDate]
  );
  const selectedMonthYearLabel = useMemo(
    () => `${selectedMonthLabel} ${selectedMonthDate.getFullYear()}`,
    [selectedMonthDate, selectedMonthLabel]
  );

  useEffect(() => {
    if (hintLoaded.current || !monthItems.length) return;

    let mounted = true;
    AsyncStorage.getItem(SWIPE_HINT_KEY).then((value) => {
      if (!mounted) return;
      hintLoaded.current = true;
      if (value === 'true') return;
      setShowSwipeHint(true);
      AsyncStorage.setItem(SWIPE_HINT_KEY, 'true').catch(() => {});
      setTimeout(() => {
        if (mounted) setShowSwipeHint(false);
      }, 2600);
    });

    return () => {
      mounted = false;
    };
  }, [monthItems.length]);

  useEffect(
    () => () => {
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    },
    []
  );

  const finalizePendingDelete = async () => {
    const transaction = pendingDeleteRef.current;
    if (!transaction || !user?.uid) return;

    pendingDeleteRef.current = null;
    setSnackbarVisible(false);

    try {
      await removeTransaction(user.uid, transaction.id);
    } catch (error) {
      setHiddenIds((prev) => prev.filter((id) => id !== transaction.id));
      Alert.alert(t('transactions.deleteFailed'), error.message);
    }
  };

  const queueDelete = (transaction) => {
    if (!user?.uid) return;

    if (deleteTimerRef.current) {
      clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }

    const previousPending = pendingDeleteRef.current;
    if (previousPending?.id && previousPending.id !== transaction.id) {
      removeTransaction(user.uid, previousPending.id).catch((error) => {
        setHiddenIds((prev) => prev.filter((id) => id !== previousPending.id));
        Alert.alert(t('transactions.deleteFailed'), error.message);
      });
    }

    pendingDeleteRef.current = transaction;
    setHiddenIds((prev) => [...new Set([...prev, transaction.id])]);
    setSnackbarVisible(true);
    deleteTimerRef.current = setTimeout(() => {
      deleteTimerRef.current = null;
      finalizePendingDelete();
    }, 5000);
  };

  const undoDelete = () => {
    if (deleteTimerRef.current) {
      clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    const transaction = pendingDeleteRef.current;
    pendingDeleteRef.current = null;
    setSnackbarVisible(false);
    if (transaction) {
      setHiddenIds((prev) => prev.filter((id) => id !== transaction.id));
    }
  };

  const emptyTitle =
    filter === 'all'
      ? t('transactions.emptyTitleAll')
      : t('transactions.emptyTitleFiltered', { filter: t(`labels.transactionTypes.${filter}`) });
  const emptyMessage =
    filter === 'all'
      ? t('transactions.emptyMessageAll', { month: selectedMonthYearLabel })
      : t('transactions.emptyMessageFiltered', {
          filter: t(`labels.transactionTypes.${filter}`),
          month: selectedMonthYearLabel,
        });

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>{t('transactions.title')}</Text>
        <Pressable onPress={() => navigation.navigate('TransactionForm')}>
          <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
        </Pressable>
      </View>

      <View style={styles.filterRow}>
        <FilterButton label={t('common.all')} active={filter === 'all'} onPress={() => setFilter('all')} />
        <FilterButton label={t('common.income')} active={filter === 'income'} onPress={() => setFilter('income')} />
        <FilterButton label={t('common.expense')} active={filter === 'expense'} onPress={() => setFilter('expense')} />
      </View>

      <View style={styles.monthSelectorRow}>
        <Pressable
          style={({ pressed }) => [styles.monthArrowButton, pressed && styles.monthArrowButtonPressed]}
          onPress={() => setSelectedMonthDate((prev) => shiftMonth(prev, -1))}
        >
          <Ionicons name="chevron-back" size={18} color={colors.text} />
        </Pressable>

        <View style={styles.monthSelectorCenter}>
          <Text style={styles.monthSelectorLabel}>{selectedMonthLabel},</Text>
          <Pressable
            style={({ pressed }) => [styles.yearPill, pressed && styles.yearPillPressed]}
            onPress={() => setYearPickerVisible(true)}
          >
            <Text style={styles.yearPillText}>{selectedMonthDate.getFullYear()}</Text>
            <Ionicons name="chevron-down" size={14} color={colors.primary} />
          </Pressable>
        </View>

        <Pressable
          style={({ pressed }) => [styles.monthArrowButton, pressed && styles.monthArrowButtonPressed]}
          onPress={() => setSelectedMonthDate((prev) => shiftMonth(prev, 1))}
        >
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </Pressable>
      </View>

      {showSwipeHint ? <Text style={styles.swipeHint}>{t('transactions.swipeHint')}</Text> : null}

      <FlatList
        data={monthItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.listContent, !monthItems.length && styles.listContentEmpty]}
        initialNumToRender={12}
        maxToRenderPerBatch={16}
        windowSize={7}
        removeClippedSubviews
        renderItem={({ item, index }) => (
          <SwipeableTransactionCard
            title={getCategoryLabel(item.category, t)}
            subtitle={`${formatDate(item.date)} | ${item.merchantName || item.note || t('dashboard.noNote')}${item.isRecurring ? ` | ${t('transactions.recurring')}` : ''}${item.isAnomaly ? ` | ${t('transactions.unusual')}` : ''}`}
            amount={`${item.type === 'expense' ? '-' : '+'}${formatCurrency(item.amount)}`}
            amountColor={item.type === 'expense' ? colors.danger : colors.success}
            iconName={item.type === 'expense' ? 'arrow-down-outline' : 'arrow-up-outline'}
            onPress={() => navigation.navigate('TransactionForm', { transaction: item })}
            onDelete={() => queueDelete(item)}
            showHint={showSwipeHint && index === 0}
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyStateCard}>
            <View style={styles.emptyStateIcon}>
              <Ionicons name="calendar-clear-outline" size={30} color={colors.primary} />
            </View>
            <Text style={styles.emptyStateTitle}>{emptyTitle}</Text>
            <Text style={styles.emptyStateText}>{emptyMessage}</Text>
          </View>
        }
      />

      <Modal
        transparent
        visible={yearPickerVisible}
        animationType="fade"
        onRequestClose={() => setYearPickerVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setYearPickerVisible(false)}>
          <Pressable style={styles.yearModalCard} onPress={() => {}}>
            <Text style={styles.yearModalTitle}>{t('common.selectYear')}</Text>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.yearList}>
              {availableYears.map((year) => {
                const active = year === selectedMonthDate.getFullYear();
                return (
                  <Pressable
                    key={year}
                    style={({ pressed }) => [
                      styles.yearOption,
                      active && styles.yearOptionActive,
                      pressed && styles.yearOptionPressed,
                    ]}
                    onPress={() => {
                      setSelectedMonthDate((prev) => new Date(year, prev.getMonth(), 1));
                      setYearPickerVisible(false);
                    }}
                  >
                    <Text style={[styles.yearOptionText, active && styles.yearOptionTextActive]}>{year}</Text>
                    {active ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <ActionSnackbar
        visible={snackbarVisible}
        message={t('transactions.deleted')}
        actionLabel={t('common.undo')}
        onAction={undoDelete}
      />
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  swipeHint: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  filterButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    alignItems: 'center',
    paddingVertical: 9,
    backgroundColor: colors.card,
  },
  filterButtonActive: {
    borderColor: colors.primary,
    backgroundColor: '#ecfeff',
  },
  filterText: {
    color: colors.subtext,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  filterTextActive: {
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },
  monthSelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  monthArrowButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  monthArrowButtonPressed: {
    opacity: 0.82,
  },
  monthSelectorCenter: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  monthSelectorLabel: {
    color: colors.text,
    fontSize: 20,
    fontFamily: 'Inter_700Bold',
  },
  yearPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: '#ecfeff',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  yearPillPressed: {
    opacity: 0.86,
  },
  yearPillText: {
    color: colors.primary,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  listContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
    paddingTop: spacing.xs,
    gap: spacing.sm,
  },
  listContentEmpty: {
    justifyContent: 'center',
  },
  emptyStateCard: {
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  emptyStateIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#dbeafe',
  },
  emptyStateTitle: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
    textAlign: 'center',
  },
  emptyStateText: {
    textAlign: 'center',
    color: colors.subtext,
    lineHeight: 20,
    fontFamily: 'Inter_400Regular',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 18, 51, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  yearModalCard: {
    width: '100%',
    maxWidth: 320,
    maxHeight: '70%',
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  yearModalTitle: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  yearList: {
    gap: spacing.xs,
  },
  yearOption: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  yearOptionActive: {
    borderColor: colors.primary,
    backgroundColor: '#dbeafe',
  },
  yearOptionPressed: {
    opacity: 0.9,
  },
  yearOptionText: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  yearOptionTextActive: {
    color: colors.primary,
  },
});
