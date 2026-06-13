import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTransactions } from './TransactionsProvider';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { saveBudgetPlan, subscribeBudgetPlan } from '../services/budgets';
import { removeTransaction } from '../services/transactions';
import { formatCurrency } from '../utils/format';
import { colors, spacing } from '../theme/tokens';
import SwipeableTransactionCard from '../components/ui/SwipeableTransactionCard';
import ActionSnackbar from '../components/ui/ActionSnackbar';
import { useLanguage } from '../context/LanguageContext';
import { formatDate, formatMonthName, formatTime } from '../utils/format';
import { getCategoryLabel } from '../utils/localization';
import { screenTopPadding } from '../theme/layout';

const FILTERS = ['All', 'Today', 'Week', 'Month'];
const SORT_OPTIONS = [
  { key: 'date', label: 'Latest' },
  { key: 'amount', label: 'Highest' },
];
const SWIPE_HINT_KEY = 'hasSeenSwipeHint';

function monthLabel(dateValue) {
  const parsed = parseTransactionDate(dateValue);
  return parsed ? formatMonthName(parsed, { month: 'long', year: 'numeric' }) : '';
}

function parseTransactionDate(dateValue) {
  if (dateValue instanceof Date) {
    return Number.isNaN(dateValue.getTime()) ? null : dateValue;
  }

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

function getDateKey(dateValue) {
  const parsed = parseTransactionDate(dateValue);
  if (!parsed) return '';

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateInput(value) {
  const digits = String(value || '').replace(/[^\d]/g, '').slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function parseDateInput(value, boundary = 'start') {
  if (!value) return null;

  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);

  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }

  if (boundary === 'end') {
    date.setHours(23, 59, 59, 999);
  } else {
    date.setHours(0, 0, 0, 0);
  }

  return date;
}

function isWithinRange(dateValue, filter) {
  const date = parseTransactionDate(dateValue);
  if (!date) return false;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (filter === 'All') return true;

  if (filter === 'Today') return date >= startOfToday && date <= endOfToday;

  if (filter === 'Week') {
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfToday.getDate() - 6);
    return date >= startOfWeek && date <= endOfToday;
  }

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  return date >= startOfMonth && date <= endOfToday;
}

function getProgressTone(ratio) {
  if (ratio >= 1) return colors.danger;
  if (ratio >= 0.8) return colors.warning;
  return colors.primary;
}

function getRemainingTone(remaining) {
  return remaining >= 0 ? colors.success : colors.danger;
}

function getCategoryIcon(category) {
  const lookup = {
    food: 'restaurant-outline',
    transport: 'car-outline',
    rent: 'home-outline',
    utilities: 'flash-outline',
    health: 'medkit-outline',
    shopping: 'bag-handle-outline',
  };

  return lookup[String(category || '').toLowerCase()] || 'wallet-outline';
}

function getTransactionTitle(item, category) {
  if (item.source === 'goal-contribution') {
    return item.merchantName || item.note || category;
  }

  return item.note || category;
}

export default function CategoryTransactionsScreen({ navigation, route }) {
  const { t } = useLanguage();
  const category = String(route.params?.category || '').trim();
  const { user } = useAuth();
  const { hasUnread } = useNotifications();
  const { items } = useTransactions();
  const [budgetPlan, setBudgetPlan] = useState({ categories: [] });
  const [activeFilter, setActiveFilter] = useState('All');
  const [sortBy, setSortBy] = useState('date');
  const [showSwipeHint, setShowSwipeHint] = useState(false);
  const [hiddenIds, setHiddenIds] = useState([]);
  const [snackbarVisible, setSnackbarVisible] = useState(false);
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [startDateInput, setStartDateInput] = useState('');
  const [endDateInput, setEndDateInput] = useState('');
  const [appliedDateRange, setAppliedDateRange] = useState({ start: '', end: '' });
  const progressAnim = useRef(new Animated.Value(0)).current;
  const listAnim = useRef(new Animated.Value(0)).current;
  const hintLoaded = useRef(false);
  const pendingDeleteRef = useRef(null);
  const deleteTimerRef = useRef(null);

  useEffect(() => {
    if (!user) {
      setBudgetPlan({ categories: [] });
      return undefined;
    }
    const unsubscribe = subscribeBudgetPlan(
      user.uid,
      (nextPlan) => setBudgetPlan(nextPlan),
      (error) => Alert.alert(t('common.error'), error.message)
    );
    return unsubscribe;
  }, [user]);

  const categoryItems = useMemo(() => {
    return items.filter(
      (item) => item.type === 'expense' && String(item.category || '').toLowerCase() === category.toLowerCase()
    );
  }, [items, category]);

  const filteredItems = useMemo(() => {
    let nextItems = categoryItems.filter((item) => isWithinRange(item.date, activeFilter));

    if (appliedDateRange.start || appliedDateRange.end) {
      const startDate = parseDateInput(appliedDateRange.start, 'start');
      const endDate = parseDateInput(appliedDateRange.end, 'end');

      nextItems = nextItems.filter((item) => {
        const itemDate = parseTransactionDate(item.date);
        if (!itemDate) return false;
        if (startDate && itemDate < startDate) return false;
        if (endDate && itemDate > endDate) return false;
        return true;
      });
    }

    return nextItems.sort((a, b) => {
      if (sortBy === 'amount') return Number(b.amount || 0) - Number(a.amount || 0);
      return (parseTransactionDate(b.date)?.getTime() || 0) - (parseTransactionDate(a.date)?.getTime() || 0);
    });
  }, [categoryItems, activeFilter, sortBy, appliedDateRange]);

  const visibleItems = useMemo(
    () => filteredItems.filter((item) => !hiddenIds.includes(item.id)),
    [filteredItems, hiddenIds]
  );

  const groupedEntries = useMemo(() => {
    const grouped = visibleItems.reduce((acc, item) => {
      const key = monthLabel(item.date);
      if (!acc[key]) acc[key] = [];
      acc[key].push(item);
      return acc;
    }, {});
    return Object.entries(grouped);
  }, [visibleItems]);

  const categorySpent = useMemo(
    () => visibleItems.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [visibleItems]
  );

  const categoryBudget = useMemo(() => {
    const match = (budgetPlan.categories || []).find(
      (item) => String(item.name || '').toLowerCase() === category.toLowerCase()
    );
    return Number(match?.budget || 0);
  }, [budgetPlan, category]);

  const expenseRatio = categoryBudget > 0 ? categorySpent / categoryBudget : 0;
  const safeProgress = Math.max(0, Math.min(1, expenseRatio));
  const progressPercent = categoryBudget > 0 ? Math.round(expenseRatio * 100) : 0;
  const remainingBudget = categoryBudget - categorySpent;
  const progressColor = getProgressTone(expenseRatio);
  const remainingTone = getRemainingTone(remainingBudget);
  const highestExpense = visibleItems[0]
    ? [...visibleItems].sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))[0]
    : null;

  const availableDateOptions = useMemo(() => {
    const dateMap = new Map();

    categoryItems.forEach((item) => {
      const dateKey = getDateKey(item.date);
      const parsedDate = parseTransactionDate(item.date);
      if (!dateKey || !parsedDate || dateMap.has(dateKey)) return;
      dateMap.set(dateKey, parsedDate);
    });

    return [...dateMap.entries()]
      .sort((left, right) => right[1].getTime() - left[1].getTime())
      .map(([key, value]) => ({
        key,
        label: formatDate(value),
        month: monthLabel(value),
      }));
  }, [categoryItems]);

  const avgDailySpend = useMemo(() => {
    if (!visibleItems.length) return 0;

    const uniqueDays = new Set(visibleItems.map((item) => getDateKey(item.date)).filter(Boolean)).size;

    return uniqueDays ? categorySpent / uniqueDays : 0;
  }, [visibleItems, categorySpent]);

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: safeProgress,
      duration: 450,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [progressAnim, safeProgress]);

  useEffect(() => {
    listAnim.setValue(0);
    Animated.timing(listAnim, {
      toValue: 1,
      duration: 350,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [listAnim, activeFilter, sortBy, visibleItems.length]);

  useEffect(() => {
    if (hintLoaded.current || !visibleItems.length) return;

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
  }, [visibleItems.length]);

  useEffect(
    () => () => {
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    },
    []
  );

  const animatedWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const finalizePendingDelete = async () => {
    const item = pendingDeleteRef.current;
    if (!item || !user?.uid) return;

    pendingDeleteRef.current = null;
    setSnackbarVisible(false);

    try {
      await removeTransaction(user.uid, item.id);
    } catch (error) {
      setHiddenIds((prev) => prev.filter((id) => id !== item.id));
      Alert.alert(t('transactions.deleteFailed'), error.message);
    }
  };

  const handleDelete = (item) => {
    if (!user?.uid) return;

    if (deleteTimerRef.current) {
      clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }

    const previousPending = pendingDeleteRef.current;
    if (previousPending?.id && previousPending.id !== item.id) {
      removeTransaction(user.uid, previousPending.id).catch((error) => {
        setHiddenIds((prev) => prev.filter((id) => id !== previousPending.id));
        Alert.alert(t('transactions.deleteFailed'), error.message);
      });
    }

    pendingDeleteRef.current = item;
    setHiddenIds((prev) => [...new Set([...prev, item.id])]);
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
    const item = pendingDeleteRef.current;
    pendingDeleteRef.current = null;
    setSnackbarVisible(false);
    if (item) {
      setHiddenIds((prev) => prev.filter((id) => id !== item.id));
    }
  };

  const hasDateFilter = Boolean(appliedDateRange.start || appliedDateRange.end);
  const selectedSingleDateKey =
    appliedDateRange.start && appliedDateRange.start === appliedDateRange.end ? appliedDateRange.start : '';
  const dateFilterLabel = hasDateFilter
    ? `${appliedDateRange.start || t('common.any')} ${t('common.to')} ${appliedDateRange.end || t('common.any')}`
    : t('common.allDates');

  const openDatePicker = () => {
    setShowDateFilter(false);
    setDatePickerVisible(true);
  };

  const applySingleDateFilter = (dateKey) => {
    setStartDateInput(dateKey);
    setEndDateInput(dateKey);
    setAppliedDateRange({ start: dateKey, end: dateKey });
    setActiveFilter('All');
    setShowDateFilter(false);
    setDatePickerVisible(false);
  };

  const applyDateFilter = () => {
    const nextStart = startDateInput.trim();
    const nextEnd = endDateInput.trim();
    const startDate = nextStart ? parseDateInput(nextStart, 'start') : null;
    const endDate = nextEnd ? parseDateInput(nextEnd, 'end') : null;

    if (nextStart && !startDate) {
      Alert.alert(t('categoryTransactions.invalidDate'), t('categoryTransactions.invalidStartDate'));
      return;
    }

    if (nextEnd && !endDate) {
      Alert.alert(t('categoryTransactions.invalidDate'), t('categoryTransactions.invalidEndDate'));
      return;
    }

    if (startDate && endDate && startDate > endDate) {
      Alert.alert(t('categoryTransactions.invalidRange'), t('categoryTransactions.invalidRangeMessage'));
      return;
    }

    setAppliedDateRange({ start: nextStart, end: nextEnd });
    setShowDateFilter(false);
  };

  const clearDateFilter = () => {
    setStartDateInput('');
    setEndDateInput('');
    setAppliedDateRange({ start: '', end: '' });
    setShowDateFilter(false);
    setDatePickerVisible(false);
  };

  const deleteBudget = () => {
    if (!user?.uid) return;
    Alert.alert('Delete budget', `Delete ${getCategoryLabel(category, t)} budget?`, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await saveBudgetPlan(user.uid, {
              categories: (budgetPlan.categories || []).filter(
                (item) => String(item.name || '').toLowerCase() !== category.toLowerCase()
              ),
            });
            navigation.goBack();
          } catch (error) {
            Alert.alert(t('common.error'), error.message);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topArea}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color={colors.icon} />
          </Pressable>
          <Text style={styles.header} numberOfLines={1}>
            {category ? getCategoryLabel(category, t) : t('transactionForm.category')}
          </Text>
          <Pressable style={styles.notifyCircle} onPress={() => navigation.navigate('Notifications')}>
            <Ionicons name="notifications-outline" size={18} color={colors.primary} />
            {hasUnread ? <View style={styles.notificationBadge} /> : null}
          </Pressable>
        </View>

        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>{t('categoryTransactions.totalBudget')}</Text>
              <Text style={styles.summaryValue}>{formatCurrency(categoryBudget)}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>{t('categoryTransactions.totalSpent')}</Text>
              <Text style={styles.summaryExpense}>-{formatCurrency(categorySpent)}</Text>
            </View>
          </View>

          <View style={styles.feedbackRow}>
            <Text style={styles.feedbackText}>{t('categoryTransactions.usedBudget', { percent: progressPercent })}</Text>
            {expenseRatio >= 0.8 ? (
              <Text style={[styles.alertText, expenseRatio >= 1 ? styles.alertDanger : styles.alertWarning]}>
                {expenseRatio >= 1 ? t('categoryTransactions.budgetExceeded') : t('categoryTransactions.approachingLimit')}
              </Text>
            ) : null}
          </View>

          <View style={styles.progressTrack}>
            <Animated.View
              style={[
                styles.progressFill,
                safeProgress === 0 && styles.progressFillZero,
                { width: animatedWidth, backgroundColor: progressColor },
              ]}
            >
              <Text style={styles.progressText}>{progressPercent}%</Text>
            </Animated.View>
          </View>

          <View style={styles.remainingRow}>
            <Text style={styles.remainingLabel}>{t('categoryTransactions.remainingBudget')}</Text>
            <Text style={[styles.remainingValue, { color: remainingTone }]}>
              {remainingBudget >= 0
                ? t('categoryTransactions.amountLeft', { amount: formatCurrency(remainingBudget) })
                : t('categoryTransactions.amountOver', { amount: formatCurrency(Math.abs(remainingBudget)) })}
            </Text>
          </View>

          <Pressable style={({ pressed }) => [styles.deleteBudgetButton, pressed && styles.deleteBudgetButtonPressed]} onPress={deleteBudget}>
            <Ionicons name="trash-outline" size={16} color={colors.danger} />
            <Text style={styles.deleteBudgetText}>Delete budget</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.sheet}>
        <View style={styles.controlsRow}>
          <View style={styles.controlsTopRow}>
            <View style={styles.filterRow}>
              {FILTERS.map((filter) => (
                <Pressable
                  key={filter}
                  style={({ pressed }) => [
                    styles.filterChip,
                    activeFilter === filter && styles.filterChipActive,
                    pressed && styles.filterChipPressed,
                  ]}
                  onPress={() => setActiveFilter(filter)}
                >
                  <Text style={[styles.filterChipText, activeFilter === filter && styles.filterChipTextActive]}>
                    {filter}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.calendarFilterButton,
                (showDateFilter || datePickerVisible) && styles.calendarFilterButtonActive,
                hasDateFilter && styles.calendarFilterButtonActive,
                pressed && styles.filterChipPressed,
              ]}
              onPress={openDatePicker}
              onLongPress={() => {
                setDatePickerVisible(false);
                setShowDateFilter((prev) => {
                  const next = !prev;
                  if (!prev) {
                    setStartDateInput(appliedDateRange.start);
                    setEndDateInput(appliedDateRange.end);
                  }
                  return next;
                });
              }}
            >
              <Ionicons
                name="calendar-outline"
                size={16}
                color={showDateFilter || datePickerVisible || hasDateFilter ? '#ffffff' : colors.icon}
              />
                <Text
                  style={[
                    styles.calendarFilterText,
                    (showDateFilter || datePickerVisible || hasDateFilter) && styles.calendarFilterTextActive,
                  ]}
                >
                  {t('common.date')}
                </Text>
              </Pressable>
          </View>

          <View style={styles.sortWrap}>
            {SORT_OPTIONS.map((option) => (
              <Pressable
                key={option.key}
                style={({ pressed }) => [
                  styles.sortChip,
                  sortBy === option.key && styles.sortChipActive,
                  pressed && styles.filterChipPressed,
                ]}
                onPress={() => setSortBy(option.key)}
              >
                <Text style={[styles.sortChipText, sortBy === option.key && styles.sortChipTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {showDateFilter ? (
          <View style={styles.dateFilterCard}>
            <Text style={styles.dateFilterTitle}>{t('categoryTransactions.selectDateRange')}</Text>
            <Text style={styles.dateFilterHint}>{t('categoryTransactions.dateFilterHint')}</Text>
            <View style={styles.dateInputRow}>
              <View style={styles.dateInputBlock}>
                <Text style={styles.dateInputLabel}>{t('common.from')}</Text>
                <TextInput
                  value={startDateInput}
                  onChangeText={(value) => setStartDateInput(formatDateInput(value))}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  style={styles.dateInput}
                />
              </View>
              <View style={styles.dateInputBlock}>
                <Text style={styles.dateInputLabel}>{t('common.to')}</Text>
                <TextInput
                  value={endDateInput}
                  onChangeText={(value) => setEndDateInput(formatDateInput(value))}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  style={styles.dateInput}
                />
              </View>
            </View>
            <View style={styles.dateActionRow}>
              <Pressable style={({ pressed }) => [styles.dateSecondaryButton, pressed && styles.filterChipPressed]} onPress={clearDateFilter}>
                <Text style={styles.dateSecondaryButtonText}>{t('common.clear')}</Text>
              </Pressable>
              <Pressable style={({ pressed }) => [styles.datePrimaryButton, pressed && styles.datePrimaryButtonPressed]} onPress={applyDateFilter}>
                <Text style={styles.datePrimaryButtonText}>{t('common.apply')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {hasDateFilter ? (
          <View style={styles.dateStatusCard}>
            <Ionicons name="calendar-clear-outline" size={14} color={colors.primary} />
            <Text style={styles.dateStatusText}>{dateFilterLabel}</Text>
          </View>
        ) : null}

        <View style={styles.insightsCard}>
          <Text style={styles.insightsTitle}>{t('categoryTransactions.insights')}</Text>
          <Text style={styles.insightText}>
            {t('categoryTransactions.highestExpense', {
              value: highestExpense ? highestExpense.note || getCategoryLabel(category, t) : t('categoryTransactions.noExpensesYet'),
            })}
          </Text>
          <Text style={styles.insightText}>{t('categoryTransactions.avgDailySpend', { amount: formatCurrency(avgDailySpend) })}</Text>
        </View>

        {showSwipeHint ? <Text style={styles.swipeHint}>{t('transactions.swipeHint')}</Text> : null}

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
          {groupedEntries.length === 0 ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Ionicons name="receipt-outline" size={34} color={colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>{t('categoryTransactions.emptyTitle')}</Text>
              <Text style={styles.emptyText}>
                {t('categoryTransactions.emptyText', {
                  category: category ? getCategoryLabel(category, t) : t('transactionForm.category').toLowerCase(),
                })}
              </Text>
            </View>
          ) : (
            groupedEntries.map(([month, monthItems]) => (
              <View key={month} style={styles.monthGroup}>
                <View style={styles.monthHeaderRow}>
                  <Text style={styles.monthHeader}>{month}</Text>
                  <Pressable
                    style={({ pressed }) => [styles.calendarCircle, pressed && styles.calendarCirclePressed]}
                    onPress={openDatePicker}
                  >
                    <Ionicons name="calendar-outline" size={15} color={colors.icon} />
                  </Pressable>
                </View>
                {monthItems.map((item, index) => (
                  <Animated.View
                    key={item.id}
                    style={[
                      styles.rowItemWrap,
                      {
                        opacity: listAnim,
                        transform: [
                          {
                            translateY: listAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [10 + index * 2, 0],
                            }),
                          },
                        ],
                      },
                    ]}
                  >
                    <SwipeableTransactionCard
                      title={getTransactionTitle(item, category)}
                      subtitle={`${formatTime(item.date)} | ${formatDate(item.date)}`}
                      amount={`-${formatCurrency(item.amount)}`}
                      amountColor={colors.danger}
                      iconName={getCategoryIcon(category)}
                      onPress={() => navigation.navigate('TransactionForm', { transaction: item })}
                      onDelete={() => handleDelete(item)}
                      showHint={showSwipeHint && index === 0 && month === groupedEntries[0]?.[0]}
                    />
                  </Animated.View>
                ))}
              </View>
            ))
          )}
        </ScrollView>

        <Pressable
          style={({ pressed }) => [styles.addExpenseButton, pressed && styles.addExpenseButtonPressed]}
          onPress={() =>
            navigation.navigate('TransactionForm', {
              prefillType: 'expense',
              prefillCategory: category,
            })
          }
        >
          <Ionicons name="add" size={18} color="#ffffff" />
          <Text style={styles.addExpenseText}>{t('categoryTransactions.addExpense')}</Text>
        </Pressable>
      </View>

      <Modal
        transparent
        visible={datePickerVisible}
        animationType="fade"
        onRequestClose={() => setDatePickerVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setDatePickerVisible(false)}>
          <Pressable style={styles.datePickerCard} onPress={() => {}}>
            <View style={styles.datePickerHeader}>
              <Text style={styles.datePickerTitle}>{t('common.date')}</Text>
              <Pressable onPress={() => setDatePickerVisible(false)} style={styles.datePickerCloseButton}>
                <Ionicons name="close" size={18} color={colors.icon} />
              </Pressable>
            </View>

            <View style={styles.datePickerActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.datePickerActionChip,
                  !hasDateFilter && styles.datePickerActionChipActive,
                  pressed && styles.filterChipPressed,
                ]}
                onPress={clearDateFilter}
              >
                <Text
                  style={[
                    styles.datePickerActionText,
                    !hasDateFilter && styles.datePickerActionTextActive,
                  ]}
                >
                  {t('common.allDates')}
                </Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.datePickerActionChip, pressed && styles.filterChipPressed]}
                onPress={() => {
                  setDatePickerVisible(false);
                  setStartDateInput(appliedDateRange.start);
                  setEndDateInput(appliedDateRange.end);
                  setShowDateFilter(true);
                }}
              >
                <Text style={styles.datePickerActionText}>{t('categoryTransactions.selectDateRange')}</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.datePickerList}>
              {availableDateOptions.length ? (
                availableDateOptions.map((option) => {
                  const isActive = selectedSingleDateKey === option.key;

                  return (
                    <Pressable
                      key={option.key}
                      style={({ pressed }) => [
                        styles.dateOption,
                        isActive && styles.dateOptionActive,
                        pressed && styles.filterChipPressed,
                      ]}
                      onPress={() => applySingleDateFilter(option.key)}
                    >
                      <View style={styles.dateOptionCopy}>
                        <Text style={[styles.dateOptionText, isActive && styles.dateOptionTextActive]}>
                          {option.label}
                        </Text>
                        <Text style={styles.dateOptionMeta}>{option.month}</Text>
                      </View>
                      {isActive ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} /> : null}
                    </Pressable>
                  );
                })
              ) : (
                <View style={styles.dateOptionEmpty}>
                  <Text style={styles.dateOptionEmptyText}>{t('categoryTransactions.noExpensesYet')}</Text>
                </View>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <ActionSnackbar
        visible={snackbarVisible}
        message={t('transactions.deleted')}
        actionLabel={t('common.undo')}
        onAction={undoDelete}
        bottomOffset={92}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: screenTopPadding,
  },
  topArea: {
    paddingTop: 24,
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flex: 1,
    textAlign: 'center',
    fontSize: 22,
    color: colors.textPrimary,
    fontFamily: 'Inter_700Bold',
  },
  notifyCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notificationBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger,
  },
  summaryCard: {
    marginTop: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: spacing.md,
    gap: spacing.md,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryCol: {
    flex: 1,
  },
  divider: {
    width: 1,
    height: 42,
    backgroundColor: colors.border,
    marginHorizontal: 15,
  },
  summaryLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  summaryValue: {
    marginTop: 7,
    color: colors.textPrimary,
    fontSize: 24,
    lineHeight: 30,
    fontFamily: 'Inter_700Bold',
  },
  summaryExpense: {
    marginTop: 4,
    color: colors.danger,
    fontSize: 24,
    lineHeight: 30,
    fontFamily: 'Inter_700Bold',
    textAlign: 'left',
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  feedbackText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  alertText: {
    fontSize: 11,
    fontFamily: 'Inter_700Bold',
  },
  alertWarning: {
    color: colors.warning,
  },
  alertDanger: {
    color: colors.danger,
  },
  progressTrack: {
    height: 28,
    borderRadius: 999,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  progressFill: {
    minWidth: 52,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 999,
  },
  progressFillZero: {
    minWidth: 0,
  },
  progressText: {
    color: '#ffffff',
    fontSize: 12,
    fontFamily: 'Inter_700Bold',
  },
  remainingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  remainingLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  remainingValue: {
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  deleteBudgetButton: {
    minHeight: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  deleteBudgetButtonPressed: {
    opacity: 0.82,
  },
  deleteBudgetText: {
    color: colors.danger,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 18,
    paddingHorizontal: 16,
  },
  controlsRow: {
    gap: spacing.sm,
  },
  controlsTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    flex: 1,
  },
  filterChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipPressed: {
    opacity: 0.9,
  },
  filterChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  filterChipTextActive: {
    color: '#ffffff',
  },
  calendarFilterButton: {
    minWidth: 76,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  calendarFilterButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  calendarFilterText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  calendarFilterTextActive: {
    color: '#ffffff',
  },
  sortWrap: {
    flexDirection: 'row',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  sortChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sortChipActive: {
    borderColor: colors.primary,
  },
  sortChipText: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  sortChipTextActive: {
    color: colors.textPrimary,
  },
  dateFilterCard: {
    marginTop: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  dateFilterTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  dateFilterHint: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  dateInputRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  dateInputBlock: {
    flex: 1,
    gap: 6,
  },
  dateInputLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  dateInput: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  dateActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  dateSecondaryButton: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  dateSecondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  datePrimaryButton: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  datePrimaryButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  datePrimaryButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontFamily: 'Inter_700Bold',
  },
  dateStatusCard: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dateStatusText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  insightsCard: {
    marginTop: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: spacing.md,
    gap: spacing.xs,
  },
  insightsTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
  insightText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_500Medium',
  },
  swipeHint: {
    marginTop: 12,
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  listContent: {
    paddingTop: 14,
    paddingBottom: 110,
    gap: spacing.md,
  },
  emptyCard: {
    marginTop: 26,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    textAlign: 'center',
    fontFamily: 'Inter_700Bold',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    fontFamily: 'Inter_400Regular',
  },
  monthGroup: {
    gap: spacing.sm,
  },
  monthHeaderRow: {
    marginBottom: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthHeader: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  calendarCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarCirclePressed: {
    borderColor: colors.primary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 18, 51, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  datePickerCard: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '72%',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: spacing.md,
    gap: spacing.md,
  },
  datePickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  datePickerTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontFamily: 'Inter_700Bold',
  },
  datePickerCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  datePickerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  datePickerActionChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  datePickerActionChipActive: {
    borderColor: colors.primary,
    backgroundColor: '#ecfeff',
  },
  datePickerActionText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  datePickerActionTextActive: {
    color: colors.primary,
  },
  datePickerList: {
    gap: spacing.sm,
  },
  dateOption: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dateOptionActive: {
    borderColor: colors.primary,
    backgroundColor: '#ecfeff',
  },
  dateOptionCopy: {
    flex: 1,
    gap: 2,
  },
  dateOptionText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  dateOptionTextActive: {
    color: colors.primary,
  },
  dateOptionMeta: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
  },
  dateOptionEmpty: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  dateOptionEmptyText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    fontFamily: 'Inter_500Medium',
  },
  rowItemWrap: {
    gap: spacing.xs,
  },
  addExpenseButton: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 18,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 8,
  },
  addExpenseButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  addExpenseText: {
    color: '#ffffff',
    fontSize: 15,
    fontFamily: 'Inter_700Bold',
  },
});
