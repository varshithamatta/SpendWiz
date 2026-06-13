import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
import { CATEGORIES } from '../constants/categories';
import { createTransaction, editTransaction } from '../services/transactions';
import { useAuth } from '../context/AuthContext';
import { useTransactions } from './TransactionsProvider';
import { colors, spacing } from '../theme/tokens';
import { formatCurrency, formatDate, formatMonthName } from '../utils/format';
import { buildTransactionDate } from '../utils/transactionDates';
import { useLanguage } from '../context/LanguageContext';
import { getCategoryLabel, getLocaleTag } from '../utils/localization';
import { screenTopPadding } from '../theme/layout';

const KEYWORDS = {
  Food: ['food', 'meal', 'lunch', 'dinner', 'breakfast', 'coffee', 'swiggy', 'zomato', 'restaurant', 'grocery'],
  Transport: ['taxi', 'uber', 'ola', 'rapido', 'bus', 'train', 'metro', 'fuel', 'gas', 'petrol'],
  Rent: ['rent', 'landlord'],
  Utilities: ['electric', 'water', 'internet', 'wifi', 'broadband', 'bill', 'recharge'],
  Health: ['doctor', 'pharmacy', 'medicine', 'hospital'],
  Shopping: ['shop', 'mall', 'order', 'amazon', 'flipkart', 'myntra'],
  Salary: ['salary', 'paycheck', 'payroll'],
  Freelance: ['freelance', 'client', 'project'],
  Investments: ['dividend', 'interest', 'mutual fund', 'stock'],
};

const CUSTOM_CATEGORY_STORAGE_PREFIX = 'tx-custom-categories';

function normalizeCategoryName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function normalizeStoredCategories(value) {
  if (!Array.isArray(value)) return { income: [], expense: [] };

  return {
    income: value.filter(Boolean).map(normalizeCategoryName),
    expense: [],
  };
}

function mergeUniqueCategories(...groups) {
  const seen = new Set();
  const merged = [];

  groups.flat().forEach((item) => {
    const name = normalizeCategoryName(item);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) return;
    seen.add(key);
    merged.push(name);
  });

  return merged;
}

function predictCategoryFromText(value, available) {
  const text = String(value || '').toLowerCase();
  if (!text.trim()) return null;

  for (const [category, words] of Object.entries(KEYWORDS)) {
    if (!available.includes(category)) continue;
    if (words.some((word) => text.includes(word))) return category;
  }

  return null;
}

function parseDateKey(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

function formatDateKey(dateValue) {
  const parsed = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '';

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftMonth(dateValue, offset) {
  return new Date(dateValue.getFullYear(), dateValue.getMonth() + offset, 1);
}

function shiftYear(dateValue, offset) {
  return new Date(dateValue.getFullYear() + offset, dateValue.getMonth(), 1);
}

function getPickerMonth(dateKey) {
  const parsed = parseDateKey(dateKey);
  const today = new Date();
  return parsed ? new Date(parsed.getFullYear(), parsed.getMonth(), 1) : new Date(today.getFullYear(), today.getMonth(), 1);
}

function isFutureDateKey(dateKey) {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return false;

  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return parsed > startOfToday;
}

function isFutureMonth(dateValue) {
  const today = new Date();
  return dateValue.getFullYear() > today.getFullYear()
    || (dateValue.getFullYear() === today.getFullYear() && dateValue.getMonth() > today.getMonth());
}

function TypeButton({ value, active, onPress }) {
  return (
    <Pressable style={[styles.typeButton, active && styles.typeButtonActive]} onPress={onPress}>
      <Text style={[styles.typeButtonText, active && styles.typeButtonTextActive]}>{value}</Text>
    </Pressable>
  );
}

export default function TransactionFormScreen({ navigation, route }) {
  const editingItem = route.params?.transaction;
  const prefillType = route.params?.prefillType;
  const prefillCategory = route.params?.prefillCategory;
  const prefillAmount = route.params?.prefillAmount;
  const prefillDate = route.params?.prefillDate;
  const { user } = useAuth();
  const { budgetCategories, categoryStatus } = useTransactions();
  const { t, language } = useLanguage();

  const [type, setType] = useState(editingItem?.type || prefillType || 'expense');
  const [amount, setAmount] = useState(
    editingItem?.amount != null ? String(editingItem.amount) : String(prefillAmount || '')
  );
  const [category, setCategory] = useState(editingItem?.category || prefillCategory || '');
  const [merchantName, setMerchantName] = useState(editingItem?.merchantName || '');
  const [date, setDate] = useState(editingItem?.date?.slice(0, 10) || prefillDate || new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState(editingItem?.note || '');
  const [saving, setSaving] = useState(false);
  const [customCategories, setCustomCategories] = useState({ income: [], expense: [] });
  const [customInputVisible, setCustomInputVisible] = useState(false);
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [datePickerMonth, setDatePickerMonth] = useState(() => getPickerMonth(date));

  const expenseBudgetCategories = useMemo(
    () => budgetCategories.map((item) => item.name).filter(Boolean),
    [budgetCategories]
  );

  const categoryOptions = useMemo(() => {
    const base = CATEGORIES[type].filter((item) => item !== 'Other');
    const dynamic = type === 'expense' ? expenseBudgetCategories : [];
    return mergeUniqueCategories(base, dynamic, customCategories[type] || []);
  }, [type, expenseBudgetCategories, customCategories]);
  const localeTag = getLocaleTag(language);
  const selectedDate = parseDateKey(date);
  const todayDateKey = formatDateKey(new Date());
  const nextPickerYear = shiftYear(datePickerMonth, 1);
  const canGoNextYear = !isFutureMonth(nextPickerYear);
  const weekdayLabels = useMemo(() => {
    const baseSunday = new Date(2024, 0, 7);
    return Array.from({ length: 7 }, (_, index) =>
      new Date(baseSunday.getFullYear(), baseSunday.getMonth(), baseSunday.getDate() + index).toLocaleDateString(
        localeTag,
        { weekday: 'short' }
      )
    );
  }, [localeTag]);
  const monthLabels = useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) =>
        new Date(2024, index, 1).toLocaleDateString(localeTag, { month: 'short' })
      ),
    [localeTag]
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

  const selectedBudgetStatus = useMemo(
    () => categoryStatus.find((item) => item.budget > 0 && item.name.toLowerCase() === category.toLowerCase()),
    [categoryStatus, category]
  );

  const projectedBudget = useMemo(() => {
    if (type !== 'expense' || !selectedBudgetStatus) return null;
    const parsedAmount = Number(amount || 0);
    const safeAmount = Number.isFinite(parsedAmount) ? Math.max(0, parsedAmount) : 0;
    const currentSpent = Math.max(0, selectedBudgetStatus.spent - (editingItem?.amount || 0));
    const spent = currentSpent + safeAmount;
    const remaining = selectedBudgetStatus.budget - spent;
    const usageRate = selectedBudgetStatus.budget > 0 ? spent / selectedBudgetStatus.budget : 0;
    return {
      spent,
      remaining,
      usageRate,
      percentageUsed: Math.round(usageRate * 100),
      status: usageRate > 0.9 ? 'danger' : usageRate >= 0.7 ? 'warning' : 'safe',
    };
  }, [amount, editingItem?.amount, selectedBudgetStatus, type]);

  useEffect(() => {
    setCustomInputVisible(false);
    setCustomCategoryName('');
  }, [type]);

  useEffect(() => {
    if (!user?.uid) return;

    async function hydrateCustomCategories() {
      try {
        const raw = await AsyncStorage.getItem(`${CUSTOM_CATEGORY_STORAGE_PREFIX}:${user.uid}`);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setCustomCategories(normalizeStoredCategories(parsed));
          return;
        }

        setCustomCategories({
          income: mergeUniqueCategories(parsed?.income || []),
          expense: mergeUniqueCategories(parsed?.expense || []),
        });
      } catch (_error) {
        // Custom categories are a convenience; the form should still work if storage is unavailable.
      }
    }

    hydrateCustomCategories();
  }, [user?.uid]);

  useEffect(() => {
    if (editingItem?.id || !user?.uid) return;

    async function hydrateDefaults() {
      try {
        const raw = await AsyncStorage.getItem(`tx-default:${user.uid}`);
        if (!raw) return;
        const defaults = JSON.parse(raw);
        const fallbackType = prefillType || defaults.type || 'expense';
        setType(fallbackType);
        setCategory(prefillCategory || defaults[fallbackType]?.category || '');
      } catch (_error) {
        // Defaults are best-effort and should never block form usage.
      }
    }

    hydrateDefaults();
  }, [editingItem?.id, user?.uid, prefillType, prefillCategory]);

  useEffect(() => {
    if (category && categoryOptions.includes(category)) return;
    setCategory(categoryOptions[0] || '');
  }, [categoryOptions, category]);

  const applyPredictedCategory = (value) => {
    if (editingItem?.id) return;

    const predicted = predictCategoryFromText(value, categoryOptions);
    if (predicted) setCategory(predicted);
  };

  const onMerchantChange = (value) => {
    setMerchantName(value);
    applyPredictedCategory(`${value} ${note}`);
  };

  const onNoteChange = (value) => {
    setNote(value);
    applyPredictedCategory(`${merchantName} ${value}`);
  };

  const openDatePicker = () => {
    const pickerMonth = getPickerMonth(date);
    setDatePickerMonth(isFutureMonth(pickerMonth) ? getPickerMonth(todayDateKey) : pickerMonth);
    setDatePickerOpen(true);
  };

  const applyDate = (nextDate) => {
    const nextDateKey = formatDateKey(nextDate);
    if (isFutureDateKey(nextDateKey)) return;
    setDate(nextDateKey);
    setDatePickerOpen(false);
  };

  const persistCustomCategories = async (nextCategories) => {
    if (!user?.uid) return;
    await AsyncStorage.setItem(
      `${CUSTOM_CATEGORY_STORAGE_PREFIX}:${user.uid}`,
      JSON.stringify(nextCategories)
    );
  };

  const addCustomCategory = async () => {
    const name = normalizeCategoryName(customCategoryName);
    if (!name) {
      Alert.alert(t('common.validation'), t('transactionForm.enterCategoryName'));
      return;
    }

    if (categoryOptions.some((item) => item.toLowerCase() === name.toLowerCase())) {
      Alert.alert(t('common.validation'), t('transactionForm.categoryExists'));
      return;
    }

    const nextCategories = {
      ...customCategories,
      [type]: mergeUniqueCategories(customCategories[type] || [], [name]),
    };

    setCustomCategories(nextCategories);
    setCategory(name);
    setCustomCategoryName('');
    setCustomInputVisible(false);

    try {
      await persistCustomCategories(nextCategories);
    } catch (error) {
      Alert.alert(t('common.saveFailed'), error.message);
    }
  };

  const submit = async () => {
    if (!user?.uid) return;
    const parsedAmount = Number(amount);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      Alert.alert(t('common.validation'), t('transactionForm.enterValidAmount'));
      return;
    }

    if (!category) {
      Alert.alert(t('common.validation'), t('transactionForm.selectCategory'));
      return;
    }

    if (!selectedDate || isFutureDateKey(date)) {
      Alert.alert(t('common.validation'), 'Future dates are disabled for income and expenses.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type,
        amount: parsedAmount,
        category,
        merchantName: merchantName.trim(),
        note: note.trim(),
        isRecurring: Boolean(editingItem?.isRecurring),
        date: buildTransactionDate(date, editingItem?.date),
      };

      if (editingItem?.id) await editTransaction(user.uid, editingItem.id, payload);
      else await createTransaction(user.uid, payload);

      const existingDefaults = JSON.parse((await AsyncStorage.getItem(`tx-default:${user.uid}`)) || '{}');
      await AsyncStorage.setItem(
        `tx-default:${user.uid}`,
        JSON.stringify({
          ...existingDefaults,
          type,
          [type]: { category },
        })
      );

      navigation.goBack();
    } catch (error) {
      Alert.alert(t('common.saveFailed'), error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color={colors.icon} />
          </Pressable>
          <View style={styles.headerSpacer} />
        </View>

        <Text style={styles.title}>{editingItem ? t('transactionForm.editTitle') : t('transactionForm.addTitle')}</Text>
        <Text style={styles.subtitle}>{t('transactionForm.subtitle')}</Text>

        <Text style={styles.label}>{t('transactionForm.type')}</Text>
        <View style={styles.row}>
          <TypeButton value={t('common.income')} active={type === 'income'} onPress={() => setType('income')} />
          <TypeButton value={t('common.expense')} active={type === 'expense'} onPress={() => setType('expense')} />
        </View>

        <Text style={styles.label}>{t('transactionForm.amount')}</Text>
        <TextInput
          value={amount}
          onChangeText={(value) => setAmount(value.replace(/[^0-9.]/g, ''))}
          keyboardType="decimal-pad"
          placeholder={t('transactionForm.amountPlaceholder')}
          style={styles.input}
        />

        <Text style={styles.label}>{t('transactionForm.merchant')}</Text>
        <TextInput
          value={merchantName}
          onChangeText={onMerchantChange}
          placeholder={t('transactionForm.merchantPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />

        <Text style={styles.label}>{t('transactionForm.category')}</Text>
        <View style={styles.chips}>
          {categoryOptions.map((item) => (
            <Pressable
              key={item}
              style={[styles.chip, category === item && styles.chipActive]}
              onPress={() => setCategory(item)}
            >
              <Text style={[styles.chipText, category === item && styles.chipTextActive]}>{getCategoryLabel(item, t)}</Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('transactionForm.addCategory')}
            style={[styles.addCategoryChip, customInputVisible && styles.chipActive]}
            onPress={() => setCustomInputVisible(true)}
          >
            <Ionicons
              name="add"
              size={17}
              color={customInputVisible ? colors.primary : colors.subtext}
            />
          </Pressable>
        </View>
        {customInputVisible ? (
          <View style={styles.customCategoryRow}>
            <TextInput
              value={customCategoryName}
              onChangeText={setCustomCategoryName}
              placeholder={t('transactionForm.newCategory')}
              placeholderTextColor={colors.textMuted}
              style={styles.customCategoryInput}
              returnKeyType="done"
              onSubmitEditing={addCustomCategory}
            />
            <Pressable style={styles.customCategoryAction} onPress={addCustomCategory}>
              <Ionicons name="checkmark" size={18} color="#ffffff" />
            </Pressable>
            <Pressable
              style={[styles.customCategoryAction, styles.customCategoryCancel]}
              onPress={() => {
                setCustomInputVisible(false);
                setCustomCategoryName('');
              }}
            >
              <Ionicons name="close" size={18} color={colors.subtext} />
            </Pressable>
          </View>
        ) : null}

        {projectedBudget ? (
          <View style={[styles.impactCard, styles[`impact${projectedBudget.status}`]]}>
            <View style={styles.impactTopRow}>
              <Text style={styles.impactTitle}>{t('transactionForm.budgetImpact')}</Text>
              <Text style={styles.impactPercent}>{t('transactionForm.percentUsed', { percent: projectedBudget.percentageUsed })}</Text>
            </View>
            <Text style={styles.impactText}>
              {projectedBudget.remaining >= 0
                ? t('transactionForm.remainingInCategory', {
                    amount: formatCurrency(projectedBudget.remaining),
                    category: getCategoryLabel(category, t),
                  })
                : t('transactionForm.overCategoryBudget', {
                    amount: formatCurrency(Math.abs(projectedBudget.remaining)),
                    category: getCategoryLabel(category, t),
                  })}
            </Text>
          </View>
        ) : null}

        <Text style={styles.label}>{t('transactionForm.note')}</Text>
        <TextInput
          value={note}
          onChangeText={onNoteChange}
          placeholder={t('transactionForm.notePlaceholder')}
          style={styles.input}
        />

        <Text style={styles.label}>{t('transactionForm.date')}</Text>
        <Pressable
          style={({ pressed }) => [styles.dateInputButton, pressed && styles.dateInputButtonPressed]}
          onPress={openDatePicker}
        >
          <Text style={selectedDate ? styles.dateInputValue : styles.dateInputPlaceholder}>
            {selectedDate ? formatDate(selectedDate) : 'YYYY-MM-DD'}
          </Text>
          <Ionicons name="calendar-outline" size={18} color={colors.icon} />
        </Pressable>

        <Pressable style={[styles.saveButton, saving && styles.saveButtonDisabled]} onPress={submit} disabled={saving}>
          <Text style={styles.saveButtonText}>{saving ? t('common.saving') : t('common.save')}</Text>
        </Pressable>
      </ScrollView>

      <Modal transparent visible={datePickerOpen} animationType="fade" onRequestClose={() => setDatePickerOpen(false)}>
        <Pressable style={styles.calendarBackdrop} onPress={() => setDatePickerOpen(false)}>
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
                disabled={!canGoNextYear}
                style={({ pressed }) => [
                  styles.calendarNavButton,
                  !canGoNextYear && styles.calendarDisabledButton,
                  pressed && canGoNextYear && styles.calendarNavButtonPressed,
                ]}
                onPress={() => setDatePickerMonth((prev) => shiftYear(prev, 1))}
              >
                <Ionicons name="chevron-forward" size={18} color={canGoNextYear ? colors.text : colors.textMuted} />
              </Pressable>
            </View>

            <View style={styles.calendarMonthGrid}>
              {monthLabels.map((label, index) => {
                const active = index === datePickerMonth.getMonth();
                const monthDisabled = isFutureMonth(new Date(datePickerMonth.getFullYear(), index, 1));
                return (
                  <Pressable
                    key={`${label}-${index}`}
                    disabled={monthDisabled}
                    style={({ pressed }) => [
                      styles.calendarMonthButton,
                      active && styles.calendarMonthButtonActive,
                      monthDisabled && styles.calendarDisabledButton,
                      pressed && !monthDisabled && styles.calendarDayButtonPressed,
                    ]}
                    onPress={() => setDatePickerMonth((prev) => new Date(prev.getFullYear(), index, 1))}
                  >
                    <Text
                      style={[
                        styles.calendarMonthText,
                        active && styles.calendarMonthTextActive,
                        monthDisabled && styles.calendarDisabledText,
                      ]}
                    >
                      {label}
                    </Text>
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
                if (item.empty) {
                  return <View key={item.key} style={styles.calendarEmptyCell} />;
                }

                const isSelected = item.key === date;
                const isToday = item.key === todayDateKey;
                const isFuture = isFutureDateKey(item.key);

                return (
                  <Pressable
                    key={item.key}
                    disabled={isFuture}
                    style={({ pressed }) => [
                      styles.calendarDayButton,
                      isSelected && styles.calendarDayButtonActive,
                      isToday && styles.calendarDayButtonToday,
                      isFuture && styles.calendarDisabledButton,
                      pressed && !isFuture && styles.calendarDayButtonPressed,
                    ]}
                    onPress={() => applyDate(item.date)}
                  >
                    <Text
                      style={[
                        styles.calendarDayText,
                        isSelected && styles.calendarDayTextActive,
                        isToday && !isSelected && styles.calendarDayTextToday,
                        isFuture && styles.calendarDisabledText,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.calendarActions}>
              <Pressable style={styles.secondaryButton} onPress={() => applyDate(new Date())}>
                <Text style={styles.secondaryButtonText}>{t('common.today')}</Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={() => setDatePickerOpen(false)}>
                <Text style={styles.secondaryButtonText}>{t('common.cancel')}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: screenTopPadding,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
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
  headerSpacer: {
    width: 40,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontFamily: 'Inter_700Bold',
  },
  subtitle: {
    marginTop: spacing.xs,
    color: colors.subtext,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
  },
  label: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    color: colors.subtext,
    fontSize: 12,
    textTransform: 'uppercase',
    fontFamily: 'Inter_600SemiBold',
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  typeButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    alignItems: 'center',
    paddingVertical: 11,
    backgroundColor: colors.card,
  },
  typeButtonActive: {
    borderColor: colors.primary,
    backgroundColor: '#ecfeff',
  },
  typeButtonText: {
    color: colors.subtext,
    fontSize: 13,
    textTransform: 'capitalize',
    fontFamily: 'Inter_600SemiBold',
  },
  typeButtonTextActive: {
    color: colors.primary,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    backgroundColor: colors.card,
    color: colors.text,
    fontFamily: 'Inter_500Medium',
  },
  dateInputButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dateInputButtonPressed: {
    borderColor: colors.primary,
  },
  dateInputValue: {
    color: colors.text,
    fontFamily: 'Inter_500Medium',
    flex: 1,
  },
  dateInputPlaceholder: {
    color: colors.textMuted,
    fontFamily: 'Inter_500Medium',
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.card,
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: '#ecfeff',
  },
  chipText: {
    color: colors.subtext,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  chipTextActive: {
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },
  addCategoryChip: {
    width: 38,
    height: 38,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  customCategoryRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  customCategoryInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    backgroundColor: colors.card,
    color: colors.text,
    fontFamily: 'Inter_500Medium',
  },
  customCategoryAction: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  customCategoryCancel: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  impactCard: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.md,
    gap: spacing.xs,
    backgroundColor: colors.card,
  },
  impactsafe: {
    borderColor: colors.success,
  },
  impactwarning: {
    borderColor: colors.warning,
  },
  impactdanger: {
    borderColor: colors.danger,
  },
  impactTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  impactTitle: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  impactPercent: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  impactText: {
    color: colors.subtext,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  saveButton: {
    marginTop: spacing.lg,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 13,
  },
  saveButtonDisabled: {
    backgroundColor: '#94a3b8',
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontFamily: 'Inter_700Bold',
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
  calendarBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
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
  calendarDisabledButton: {
    opacity: 0.42,
  },
  calendarDisabledText: {
    color: colors.textMuted,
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
});
