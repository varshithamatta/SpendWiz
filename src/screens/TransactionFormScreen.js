import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
import { ensureBudgetCategory } from '../services/budgets';
import { createTransaction, editTransaction } from '../services/transactions';
import { useAuth } from '../context/AuthContext';
import { useTransactions } from './TransactionsProvider';
import { colors, spacing } from '../theme/tokens';
import { formatCurrency } from '../utils/format';
import { buildTransactionDate } from '../utils/transactionDates';
import { useLanguage } from '../context/LanguageContext';
import { getCategoryLabel } from '../utils/localization';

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
  const { user } = useAuth();
  const { budgetCategories, categoryStatus } = useTransactions();
  const { t } = useLanguage();

  const [type, setType] = useState(editingItem?.type || prefillType || 'expense');
  const [amount, setAmount] = useState(
    editingItem?.amount != null ? String(editingItem.amount) : String(prefillAmount || '')
  );
  const [category, setCategory] = useState(editingItem?.category || prefillCategory || '');
  const [merchantName, setMerchantName] = useState(editingItem?.merchantName || '');
  const [date, setDate] = useState(editingItem?.date?.slice(0, 10) || new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState(editingItem?.note || '');
  const [saving, setSaving] = useState(false);
  const [customCategories, setCustomCategories] = useState({ income: [], expense: [] });
  const [customInputVisible, setCustomInputVisible] = useState(false);
  const [customCategoryName, setCustomCategoryName] = useState('');

  const expenseBudgetCategories = useMemo(
    () => budgetCategories.map((item) => item.name).filter(Boolean),
    [budgetCategories]
  );

  const categoryOptions = useMemo(() => {
    const base = CATEGORIES[type].filter((item) => item !== 'Other');
    const dynamic = type === 'expense' ? expenseBudgetCategories : [];
    return mergeUniqueCategories(base, dynamic, customCategories[type] || []);
  }, [type, expenseBudgetCategories, customCategories]);

  const selectedBudgetStatus = useMemo(
    () => categoryStatus.find((item) => item.name.toLowerCase() === category.toLowerCase()),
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
      if (type === 'expense' && user?.uid) {
        await ensureBudgetCategory(user.uid, name);
      }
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

      if (type === 'expense') {
        await ensureBudgetCategory(user.uid, category);
      }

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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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
          autoFocus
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
              autoFocus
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
        <TextInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" style={styles.input} />

        <Pressable style={[styles.saveButton, saving && styles.saveButtonDisabled]} onPress={submit} disabled={saving}>
          <Text style={styles.saveButtonText}>{saving ? t('common.saving') : t('common.save')}</Text>
        </Pressable>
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
});
