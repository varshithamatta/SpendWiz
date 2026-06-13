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
import { screenTopPadding } from '../theme/layout';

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

function shiftYear(date, offset) {
  return new Date(date.getFullYear() + offset, date.getMonth(), 1);
}

function formatDateKey(dateValue) {
  const parsed = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '';

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDateBoundary(dateKey, boundary = 'start') {
  const parsed = parseTransactionDate(dateKey);
  if (!parsed) return null;
  parsed.setHours(boundary === 'end' ? 23 : 0, boundary === 'end' ? 59 : 0, boundary === 'end' ? 59 : 0, boundary === 'end' ? 999 : 0);
  return parsed;
}

function isSameMonth(dateValue, targetDate) {
  const parsed = parseTransactionDate(dateValue);
  if (!parsed) return false;
  return (
    parsed.getFullYear() === targetDate.getFullYear() &&
    parsed.getMonth() === targetDate.getMonth()
  );
}

function getPickerMonth(dateKey) {
  const parsed = parseTransactionDate(dateKey);
  const today = new Date();
  return parsed ? new Date(parsed.getFullYear(), parsed.getMonth(), 1) : new Date(today.getFullYear(), today.getMonth(), 1);
}

export default function TransactionsScreen({ navigation }) {
  const { items } = useTransactions();
  const { user } = useAuth();
  const { t } = useLanguage();
  const todayKey = useMemo(() => formatDateKey(new Date()), []);
  const currentMonthStartKey = useMemo(() => {
    const now = new Date();
    return formatDateKey(new Date(now.getFullYear(), now.getMonth(), 1));
  }, []);
  const [filter, setFilter] = useState('all');
  const [dateScope, setDateScope] = useState('month');
  const [selectedMonthDate, setSelectedMonthDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [rangeStart, setRangeStart] = useState(currentMonthStartKey);
  const [rangeEnd, setRangeEnd] = useState(todayKey);
  const [datePickerTarget, setDatePickerTarget] = useState(null);
  const [datePickerMonth, setDatePickerMonth] = useState(() => getPickerMonth(todayKey));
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

  const periodItems = useMemo(
    () => {
      const endOfToday = getDateBoundary(todayKey, 'end');
      let scopedItems = visibleItems;

      if (dateScope === 'month') {
        scopedItems = visibleItems.filter((item) => isSameMonth(item.date, selectedMonthDate));
      } else if (dateScope === 'range') {
        let startDate = getDateBoundary(rangeStart, 'start');
        let endDate = getDateBoundary(rangeEnd, 'end');

        if (startDate && endDate && startDate > endDate) {
          [startDate, endDate] = [getDateBoundary(rangeEnd, 'start'), getDateBoundary(rangeStart, 'end')];
        }

        scopedItems = visibleItems.filter((item) => {
          const itemDate = parseTransactionDate(item.date);
          if (!itemDate) return false;
          if (startDate && itemDate < startDate) return false;
          if (endDate && itemDate > endDate) return false;
          return true;
        });
      } else {
        scopedItems = visibleItems.filter((item) => {
          const itemDate = parseTransactionDate(item.date);
          return itemDate && (!endOfToday || itemDate <= endOfToday);
        });
      }

      return scopedItems.sort((left, right) => {
        const leftTime = parseTransactionDate(left.date)?.getTime() || 0;
        const rightTime = parseTransactionDate(right.date)?.getTime() || 0;
        return rightTime - leftTime;
      });
    },
    [dateScope, rangeEnd, rangeStart, selectedMonthDate, todayKey, visibleItems]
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
  const selectedDateKey = datePickerTarget === 'start' ? rangeStart : rangeEnd;
  const periodDescription = useMemo(() => {
    if (dateScope === 'all') return 'all transactions up to today';
    if (dateScope === 'range') {
      const startLabel = rangeStart ? formatDate(rangeStart) : 'Start date';
      const endLabel = rangeEnd ? formatDate(rangeEnd) : 'Today';
      return `${startLabel} to ${endLabel}`;
    }

    return selectedMonthYearLabel;
  }, [dateScope, rangeEnd, rangeStart, selectedMonthYearLabel]);
  const weekdayLabels = useMemo(() => {
    const baseSunday = new Date(2024, 0, 7);
    return Array.from({ length: 7 }, (_, index) =>
      new Date(baseSunday.getFullYear(), baseSunday.getMonth(), baseSunday.getDate() + index).toLocaleDateString(
        'en-IN',
        { weekday: 'short' }
      )
    );
  }, []);
  const monthLabels = useMemo(
    () => Array.from({ length: 12 }, (_, index) => new Date(2024, index, 1).toLocaleDateString('en-IN', { month: 'short' })),
    []
  );
  const calendarDays = useMemo(() => {
    const year = datePickerMonth.getFullYear();
    const month = datePickerMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const leadingSlots = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = Array.from({ length: leadingSlots }, (_, index) => ({
      key: `empty-${index}`,
      empty: true,
    }));

    for (let day = 1; day <= daysInMonth; day += 1) {
      const cellDate = new Date(year, month, day);
      cells.push({
        key: formatDateKey(cellDate),
        date: cellDate,
        label: String(day),
        empty: false,
      });
    }

    return cells;
  }, [datePickerMonth]);

  useEffect(() => {
    if (hintLoaded.current || !periodItems.length) return;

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
  }, [periodItems.length]);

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
      ? t('transactions.emptyMessageAll', { month: periodDescription })
      : t('transactions.emptyMessageFiltered', {
          filter: t(`labels.transactionTypes.${filter}`),
          month: periodDescription,
        });

  const openRangeDatePicker = (target) => {
    const nextDate = target === 'start' ? rangeStart : rangeEnd;
    setDatePickerTarget(target);
    setDatePickerMonth(getPickerMonth(nextDate));
  };

  const applyRangeDate = (nextDate) => {
    const nextKey = formatDateKey(nextDate);
    if (datePickerTarget === 'start') {
      setRangeStart(nextKey);
    } else {
      setRangeEnd(nextKey);
    }
    setDatePickerTarget(null);
  };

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

      <View style={styles.scopeRow}>
        <FilterButton label="Month" active={dateScope === 'month'} onPress={() => setDateScope('month')} />
        <FilterButton label="Range" active={dateScope === 'range'} onPress={() => setDateScope('range')} />
        <FilterButton label="All" active={dateScope === 'all'} onPress={() => setDateScope('all')} />
      </View>

      {dateScope === 'month' ? (
        <View style={styles.monthSelectorRow}>
          <Pressable
            style={({ pressed }) => [styles.monthArrowButton, pressed && styles.monthArrowButtonPressed]}
            onPress={() => setSelectedMonthDate((prev) => shiftMonth(prev, -1))}
          >
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </Pressable>

          <View style={styles.monthSelectorCenter}>
            <Text style={styles.monthSelectorLabel}>{selectedMonthLabel}</Text>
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
      ) : null}

      {dateScope === 'range' ? (
        <View style={styles.rangeCard}>
          <Pressable
            style={({ pressed }) => [styles.dateRangeButton, pressed && styles.dateRangeButtonPressed]}
            onPress={() => openRangeDatePicker('start')}
          >
            <Text style={styles.dateRangeLabel}>From</Text>
            <Text style={styles.dateRangeValue}>{rangeStart ? formatDate(rangeStart) : 'Select date'}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.dateRangeButton, pressed && styles.dateRangeButtonPressed]}
            onPress={() => openRangeDatePicker('end')}
          >
            <Text style={styles.dateRangeLabel}>To</Text>
            <Text style={styles.dateRangeValue}>{rangeEnd ? formatDate(rangeEnd) : 'Today'}</Text>
          </Pressable>
        </View>
      ) : null}

      {dateScope === 'all' ? (
        <View style={styles.allScopeCard}>
          <Ionicons name="calendar-clear-outline" size={18} color={colors.primary} />
          <Text style={styles.allScopeText}>Showing all transactions up to today</Text>
        </View>
      ) : null}

      {showSwipeHint ? <Text style={styles.swipeHint}>{t('transactions.swipeHint')}</Text> : null}

      <FlatList
        data={periodItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.listContent, !periodItems.length && styles.listContentEmpty]}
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

      <Modal
        transparent
        visible={Boolean(datePickerTarget)}
        animationType="fade"
        onRequestClose={() => setDatePickerTarget(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setDatePickerTarget(null)}>
          <Pressable style={styles.calendarCard} onPress={() => {}}>
            <View style={styles.calendarHeader}>
              <Pressable
                style={({ pressed }) => [styles.calendarNavButton, pressed && styles.calendarNavButtonPressed]}
                onPress={() => setDatePickerMonth((prev) => shiftYear(prev, -1))}
              >
                <Ionicons name="chevron-back" size={18} color={colors.text} />
              </Pressable>
              <Text style={styles.calendarMonthTitle}>
                {datePickerMonth.getFullYear()}
              </Text>
              <Pressable
                style={({ pressed }) => [styles.calendarNavButton, pressed && styles.calendarNavButtonPressed]}
                onPress={() => setDatePickerMonth((prev) => shiftYear(prev, 1))}
              >
                <Ionicons name="chevron-forward" size={18} color={colors.text} />
              </Pressable>
            </View>

            <View style={styles.calendarMonthGrid}>
              {monthLabels.map((label, index) => {
                const active = index === datePickerMonth.getMonth();
                return (
                  <Pressable
                    key={`${label}-${index}`}
                    style={({ pressed }) => [
                      styles.calendarMonthButton,
                      active && styles.calendarMonthButtonActive,
                      pressed && styles.calendarDayButtonPressed,
                    ]}
                    onPress={() => setDatePickerMonth((prev) => new Date(prev.getFullYear(), index, 1))}
                  >
                    <Text style={[styles.calendarMonthText, active && styles.calendarMonthTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.calendarWeekRow}>
              {weekdayLabels.map((label) => (
                <Text key={label} style={styles.calendarWeekday}>
                  {label}
                </Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {calendarDays.map((item) => {
                if (item.empty) return <View key={item.key} style={styles.calendarEmptyCell} />;

                const isSelected = item.key === selectedDateKey;
                const isToday = item.key === todayKey;

                return (
                  <Pressable
                    key={item.key}
                    style={({ pressed }) => [
                      styles.calendarDayButton,
                      isSelected && styles.calendarDayButtonActive,
                      isToday && styles.calendarDayButtonToday,
                      pressed && styles.calendarDayButtonPressed,
                    ]}
                    onPress={() => applyRangeDate(item.date)}
                  >
                    <Text
                      style={[
                        styles.calendarDayText,
                        isSelected && styles.calendarDayTextActive,
                        isToday && !isSelected && styles.calendarDayTextToday,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.calendarActions}>
              <Pressable style={styles.secondaryButton} onPress={() => applyRangeDate(new Date())}>
                <Text style={styles.secondaryButtonText}>{t('common.today')}</Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={() => setDatePickerTarget(null)}>
                <Text style={styles.secondaryButtonText}>{t('common.cancel')}</Text>
              </Pressable>
            </View>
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
    paddingTop: screenTopPadding,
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
  scopeRow: {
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
  rangeCard: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  dateRangeButton: {
    flex: 1,
    minHeight: 58,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    gap: 3,
  },
  dateRangeButtonPressed: {
    borderColor: colors.primary,
  },
  dateRangeLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    textTransform: 'uppercase',
  },
  dateRangeValue: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  allScopeCard: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  allScopeText: {
    flex: 1,
    color: colors.subtext,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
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
  calendarCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: spacing.md,
    gap: spacing.md,
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  calendarNavButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarNavButtonPressed: {
    borderColor: colors.primary,
  },
  calendarMonthTitle: {
    flex: 1,
    color: colors.text,
    textAlign: 'center',
    fontSize: 16,
    fontFamily: 'Inter_700Bold',
  },
  calendarYearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  calendarYearButton: {
    minHeight: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  calendarYearButtonText: {
    color: colors.text,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  calendarYearText: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'Inter_700Bold',
  },
  calendarMonthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  calendarMonthButton: {
    width: '23.5%',
    minHeight: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  calendarMonthButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  calendarMonthText: {
    color: colors.text,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  calendarMonthTextActive: {
    color: '#ffffff',
  },
  calendarWeekRow: {
    flexDirection: 'row',
  },
  calendarWeekday: {
    flex: 1,
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  calendarEmptyCell: {
    width: '13.2%',
    aspectRatio: 1,
  },
  calendarDayButton: {
    width: '13.2%',
    aspectRatio: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  calendarDayButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  calendarDayButtonToday: {
    borderColor: colors.primary,
  },
  calendarDayButtonPressed: {
    opacity: 0.88,
  },
  calendarDayText: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  calendarDayTextActive: {
    color: '#ffffff',
  },
  calendarDayTextToday: {
    color: colors.primary,
  },
  calendarActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  secondaryButton: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
});
