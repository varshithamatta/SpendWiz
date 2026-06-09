import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  LayoutAnimation,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { subscribeBudgetPlan, saveBudgetPlan } from '../services/budgets';
import { useTransactions } from './TransactionsProvider';
import { formatCurrency } from '../utils/format';
import { validateBudgetPlan } from '../domain/logic/financeCalculations';
import { colors, spacing } from '../theme/tokens';
import ProgressBar from '../components/ui/ProgressBar';
import { useLanguage } from '../context/LanguageContext';
import { getBudgetRecommendationText, getCategoryLabel } from '../utils/localization';

const DEFAULTS = ['Food', 'Transport', 'Rent', 'Utilities', 'Health', 'Shopping'];
const QUICK_ADD_AMOUNTS = [500, 1000, 2000];
const QUICK_RATIO_AMOUNTS = [0.1, 0.25];
const STEP_AMOUNT = 500;
const CUSTOM_CATEGORY_RATIO = 0.05;
const CATEGORY_SUGGESTIONS = {
  Food: 0.3,
  Rent: 0.4,
  Transport: 0.1,
  Utilities: 0.08,
  Health: 0.06,
  Shopping: 0.06,
};

function getBaselineRatio(name) {
  const key = String(name || '').trim().toLowerCase();
  const match = Object.entries(CATEGORY_SUGGESTIONS).find(([label]) => label.toLowerCase() === key);
  return match?.[1] || 0;
}

function roundBudget(value) {
  return Math.max(0, Math.round(Number(value || 0)));
}

function parseBudgetInput(value) {
  const digitsOnly = String(value || '').replace(/[^\d]/g, '');
  return {
    raw: digitsOnly,
    amount: digitsOnly ? roundBudget(digitsOnly) : 0,
  };
}

function getSuggestionWeight(name, smartSuggestion) {
  if (smartSuggestion?.suggestedPercent > 0) {
    return smartSuggestion.suggestedPercent / 100;
  }

  const fallbackRatio = getBaselineRatio(name);
  if (fallbackRatio) {
    return fallbackRatio;
  }

  return CUSTOM_CATEGORY_RATIO;
}

function StepperButton({ direction, onStep, disabled }) {
  const holdDelayRef = useRef(null);
  const repeatTimerRef = useRef(null);
  const hasRepeatedRef = useRef(false);

  const clearTimers = () => {
    if (holdDelayRef.current) {
      clearTimeout(holdDelayRef.current);
      holdDelayRef.current = null;
    }
    if (repeatTimerRef.current) {
      clearTimeout(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
  };

  useEffect(() => clearTimers, []);

  const startStepping = () => {
    if (disabled) return;

    hasRepeatedRef.current = false;
    let currentStep = STEP_AMOUNT;
    let currentDelay = 240;

    const runStep = () => {
      hasRepeatedRef.current = true;
      onStep(currentStep);
      currentDelay = Math.max(80, currentDelay - 25);
      currentStep = Math.min(2500, currentStep + 250);
      repeatTimerRef.current = setTimeout(runStep, currentDelay);
    };

    holdDelayRef.current = setTimeout(runStep, 280);
  };

  const stopStepping = () => {
    const shouldTriggerSingleStep = !disabled && !hasRepeatedRef.current;
    clearTimers();
    if (shouldTriggerSingleStep) {
      onStep(STEP_AMOUNT);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPressIn={startStepping}
      onPressOut={stopStepping}
      style={({ pressed }) => [
        styles.stepperButton,
        pressed && !disabled && styles.stepperButtonPressed,
        disabled && styles.stepperButtonDisabled,
      ]}
    >
      <Text style={styles.stepperButtonText}>
        {direction === 'decrement' ? '- ' : '+ '}
        {formatCurrency(STEP_AMOUNT)}
      </Text>
    </Pressable>
  );
}

export default function BudgetSetupScreen({ navigation }) {
  const { user } = useAuth();
  const { monthlySummary, budgetSuggestions, budgetRecommendations } = useTransactions();
  const { t } = useLanguage();
  const [categories, setCategories] = useState(DEFAULTS.map((name) => ({ name, budget: 0, rollover: false })));
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingBudgetKey, setEditingBudgetKey] = useState(null);
  const [editingBudgetValue, setEditingBudgetValue] = useState('');

  useEffect(() => {
    if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  useEffect(() => {
    if (!user?.uid) return undefined;

    const unsubscribe = subscribeBudgetPlan(
      user.uid,
      (plan) => {
        const existing = plan.categories || [];
        const merged = [...existing];
        const lower = new Set(existing.map((item) => String(item.name || '').toLowerCase()));

        DEFAULTS.forEach((name) => {
          if (!lower.has(name.toLowerCase())) {
            merged.push({ name, budget: 0, rollover: false });
          }
        });

        setCategories(
          merged.map((item) => ({
            id: item.id,
            name: item.name,
            budget: roundBudget(item.budget),
            rollover: Boolean(item.rollover),
          }))
        );
      },
      (error) => Alert.alert(t('budgetSetup.loadFailed'), error.message)
    );

    return unsubscribe;
  }, [user?.uid]);

  useEffect(() => {
    const activeSuggestions = (budgetSuggestions || []).filter((item) => item.spentLast30Days > 0);
    if (!activeSuggestions.length) return;

    setCategories((prev) => {
      const lower = new Set(prev.map((item) => String(item.name || '').toLowerCase()));
      const additions = activeSuggestions
        .filter((item) => !lower.has(String(item.category || '').toLowerCase()))
        .map((item) => ({
          name: item.category,
          budget: item.suggestedBudget,
          rollover: false,
        }));

      return additions.length ? [...prev, ...additions] : prev;
    });
  }, [budgetSuggestions]);

  const monthlyIncome = monthlySummary[0]?.income || 0;
  const parsed = categories.map((item) => ({
    id: item.id,
    name: item.name.trim(),
    budget: roundBudget(item.budget),
    rollover: item.rollover,
  }));

  const validation = useMemo(() => validateBudgetPlan(parsed, monthlyIncome), [parsed, monthlyIncome]);
  const allocatedAmount = validation.totalBudget;
  const hasCreatedBudgets = parsed.some((item) => item.budget > 0);
  const remainingAmount = monthlyIncome - allocatedAmount;
  const isOverBudget = remainingAmount < 0;
  const allocationProgress = monthlyIncome > 0 ? Math.min(1, allocatedAmount / monthlyIncome) : 0;
  const suggestionByCategory = useMemo(
    () => new Map((budgetSuggestions || []).map((item) => [String(item.category || '').toLowerCase(), item])),
    [budgetSuggestions]
  );
  const allocationSuggestionByCategory = useMemo(() => {
    const weightedRows = categories.map((row) => {
      const key = String(row.name || '').toLowerCase();
      const smartSuggestion = suggestionByCategory.get(key);
      return {
        key,
        smartSuggestion,
        hasBaselineRatio: getBaselineRatio(row.name) > 0,
        weight: getSuggestionWeight(row.name, smartSuggestion),
      };
    });

    const totalWeight = weightedRows.reduce((sum, row) => sum + row.weight, 0);

    return new Map(
      weightedRows.map((row) => {
        if (monthlyIncome <= 0) {
          return [
            row.key,
            {
              amount: row.smartSuggestion?.suggestedBudget || 0,
              percent: row.smartSuggestion?.suggestedPercent || 0,
              source: row.smartSuggestion ? 'smart' : 'none',
            },
          ];
        }

        const percent = totalWeight > 0 ? Math.round((row.weight / totalWeight) * 100) : 0;
        return [
          row.key,
          {
            amount: roundBudget(monthlyIncome * (totalWeight > 0 ? row.weight / totalWeight : 0)),
            percent,
            source: row.smartSuggestion
              ? 'smart'
              : row.hasBaselineRatio
                ? 'baseline'
                : 'balanced',
          },
        ];
      })
    );
  }, [categories, monthlyIncome, suggestionByCategory]);

  const updateCategory = (index, updater) => {
    setCategories((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...updater(item) } : item)));
  };

  const updateBudgetAmount = (index, nextBudgetOrUpdater) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCategories((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const nextBudget =
          typeof nextBudgetOrUpdater === 'function' ? nextBudgetOrUpdater(item) : nextBudgetOrUpdater;
        return { ...item, budget: roundBudget(nextBudget) };
      })
    );
  };

  const onSave = async () => {
    if (!user?.uid) return;

    if (!validation.isValid) {
      Alert.alert(t('common.validation'), validation.errors.join('\n'));
      return;
    }

    setSaving(true);
    try {
      await saveBudgetPlan(user.uid, { categories: parsed });
      navigation.goBack();
    } catch (error) {
      Alert.alert(t('common.saveFailed'), error.message);
    } finally {
      setSaving(false);
    }
  };

  const addCategory = () => {
    const name = newName.trim();
    if (!name) return;
    if (categories.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      Alert.alert(t('common.validation'), t('transactionForm.categoryExists'));
      return;
    }

    setCategories((prev) => [...prev, { name, budget: 0, rollover: false }]);
    setNewName('');
  };

  const removeCategory = (index) => {
    setCategories((prev) => prev.filter((_, idx) => idx !== index));
  };

  const applyQuickAdd = (index, amount) => {
    updateBudgetAmount(index, (item) => roundBudget(item.budget) + amount);
  };

  const applyRatioBudget = (index, ratio) => {
    updateBudgetAmount(index, roundBudget(monthlyIncome * ratio));
  };

  const applyStepChange = (index, delta) => {
    updateBudgetAmount(index, (item) => Math.max(0, roundBudget(item.budget) + delta));
  };

  const beginBudgetEditing = (rowKey, budget) => {
    setEditingBudgetKey(rowKey);
    setEditingBudgetValue(String(roundBudget(budget)));
  };

  const updateBudgetFromInput = (index, value) => {
    const parsedInput = parseBudgetInput(value);
    setEditingBudgetValue(parsedInput.raw);
    updateBudgetAmount(index, parsedInput.amount);
  };

  const finishBudgetEditing = () => {
    setEditingBudgetKey(null);
    setEditingBudgetValue('');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{t('budgetSetup.title')}</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.summaryCard}>
          <View style={styles.summaryTopRow}>
            <View>
              <Text style={styles.summaryEyebrow}>{t('budgetSetup.summaryEyebrow')}</Text>
              <Text style={styles.summaryTitle}>{t('budgetSetup.summaryTitle')}</Text>
            </View>
            <View style={styles.summaryBadge}>
              <Ionicons name="pie-chart-outline" size={18} color={colors.textPrimary} />
            </View>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>{t('budgetSetup.totalIncome')}</Text>
              <Text style={styles.metricValue}>{formatCurrency(monthlyIncome)}</Text>
            </View>
            {hasCreatedBudgets ? (
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>{t('budgetSetup.allocated')}</Text>
                <Text style={styles.metricValue}>{formatCurrency(allocatedAmount)}</Text>
              </View>
            ) : null}
          </View>

          {hasCreatedBudgets ? (
            <View style={styles.remainingCard}>
              <View style={styles.remainingHeader}>
                <Text style={styles.remainingLabel}>{t('budgetSetup.remainingBudget')}</Text>
                <Text style={[styles.remainingValue, isOverBudget && styles.remainingValueDanger]}>
                  {isOverBudget
                    ? t('budgetSetup.exceededBy', { amount: formatCurrency(Math.abs(remainingAmount)) })
                    : formatCurrency(remainingAmount)}
                </Text>
              </View>
              <ProgressBar
                progress={allocationProgress}
                color={isOverBudget ? colors.danger : colors.primary}
                height={10}
              />
              <Text style={[styles.remainingHint, isOverBudget && styles.warning]}>
                {isOverBudget
                  ? t('budgetSetup.overIncomeHint', { amount: formatCurrency(Math.abs(remainingAmount)) })
                  : t('budgetSetup.tapHint')}
              </Text>
              {!validation.isValid ? <Text style={styles.warning}>{validation.errors[0]}</Text> : null}
            </View>
          ) : null}
        </View>

        <View style={styles.categorySection}>
          <Text style={styles.sectionTitle}>{t('budgetSetup.categoryAllocation')}</Text>
          <Text style={styles.sectionText}>{t('budgetSetup.categoryAllocationHint')}</Text>
        </View>

        {categories.map((row, index) => {
          const rowKey = row.id || `${row.name}-${index}`;
          const isEditingAmount = editingBudgetKey === rowKey;
          const suggestion = allocationSuggestionByCategory.get(String(row.name || '').toLowerCase());
          const suggestionAmount = suggestion?.amount || 0;
          const suggestionLabel =
            suggestion?.source === 'smart'
              ? t('budgetSetup.aiAdjustedShare', { percent: suggestion.percent })
              : suggestion?.source === 'baseline'
                ? t('budgetSetup.baselineShare', { percent: suggestion.percent })
                : suggestion?.source === 'balanced'
                  ? t('budgetSetup.balancedShare', { percent: suggestion.percent })
                  : '';

          return (
            <View key={rowKey} style={styles.rowCard}>
              <View style={styles.rowHeader}>
                <View>
                  <Text style={styles.rowTitle}>{getCategoryLabel(row.name, t)}</Text>
                  <Text style={styles.rowSubtitle}>{t('budgetSetup.tapAmountHint')}</Text>
                </View>
                <Pressable
                  onPress={() => beginBudgetEditing(rowKey, row.budget)}
                  style={({ pressed }) => [styles.amountEditorWrap, pressed && styles.amountEditorWrapPressed]}
                >
                  {isEditingAmount ? (
                    <View style={styles.amountInputRow}>
                      <Text style={styles.amountInputPrefix}>Rs</Text>
                      <TextInput
                        autoFocus
                        keyboardType={Platform.OS === 'ios' ? 'number-pad' : 'numeric'}
                        inputMode="numeric"
                        value={editingBudgetValue}
                        onChangeText={(value) => updateBudgetFromInput(index, value)}
                        onBlur={finishBudgetEditing}
                        onSubmitEditing={finishBudgetEditing}
                        returnKeyType="done"
                        selectionColor={colors.primary}
                        style={styles.amountInput}
                      />
                    </View>
                  ) : (
                    <Text style={styles.rowAmount}>{formatCurrency(row.budget)}</Text>
                  )}
                </Pressable>
              </View>

              <View style={styles.stepperRow}>
                <StepperButton
                  direction="decrement"
                  disabled={row.budget <= 0}
                  onStep={(stepAmount) => applyStepChange(index, -stepAmount)}
                />
                <View style={styles.stepperAmountCard}>
                  <Text style={styles.stepperAmountLabel}>{t('budgetSetup.currentAllocation')}</Text>
                  <Text style={styles.stepperAmountValue}>{formatCurrency(row.budget)}</Text>
                </View>
                <StepperButton direction="increment" onStep={(stepAmount) => applyStepChange(index, stepAmount)} />
              </View>

              <View style={styles.chipsRow}>
                {QUICK_ADD_AMOUNTS.map((amount) => (
                  <Pressable
                    key={`${row.name}-${amount}`}
                    style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                    onPress={() => applyQuickAdd(index, amount)}
                  >
                    <Text style={styles.chipText}>+{amount}</Text>
                  </Pressable>
                ))}
                {QUICK_RATIO_AMOUNTS.map((ratio) => (
                  <Pressable
                    key={`${row.name}-${ratio}`}
                    style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                    onPress={() => applyRatioBudget(index, ratio)}
                  >
                    <Text style={styles.chipText}>{Math.round(ratio * 100)}%</Text>
                  </Pressable>
                ))}
              </View>

              {suggestionAmount > 0 ? (
                <Pressable
                  style={({ pressed }) => [styles.suggestionCard, pressed && styles.suggestionCardPressed]}
                  onPress={() => updateBudgetAmount(index, suggestionAmount)}
                >
                  <View style={styles.suggestionContent}>
                    <View style={styles.suggestionCopy}>
                      <Ionicons name="sparkles-outline" size={16} color={colors.primary} />
                      <Text style={styles.suggestionText}>
                        {t('budgetSetup.suggestedAmount', { amount: formatCurrency(suggestionAmount) })} {suggestionLabel ? `(${suggestionLabel})` : ''}
                      </Text>
                    </View>
                    <View style={styles.suggestionActionRow}>
                      <Text style={styles.suggestionAction}>{t('common.apply')}</Text>
                    </View>
                  </View>
                </Pressable>
              ) : null}

              <View style={styles.rowFooter}>
                <View style={styles.rolloverBlock}>
                  <Text style={styles.rolloverLabel}>{t('budgetSetup.rollover')}</Text>
                  <Text style={styles.rolloverHint}>{t('budgetSetup.rolloverHint')}</Text>
                </View>
                <View style={styles.rowActions}>
                  <Switch
                    value={row.rollover}
                    onValueChange={(value) => updateCategory(index, () => ({ rollover: value }))}
                    trackColor={{ false: colors.border, true: colors.primaryDark }}
                    thumbColor={row.rollover ? colors.primary : colors.icon}
                  />
                  <Pressable style={styles.deleteButton} onPress={() => removeCategory(index)}>
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}

        {budgetRecommendations.length ? (
          <View style={styles.recommendationCard}>
            <Text style={styles.addTitle}>{t('budgetSetup.smartRecommendations')}</Text>
            {budgetRecommendations.slice(0, 3).map((item) => (
              <Text key={item.id} style={styles.recommendationText}>
                {getBudgetRecommendationText(item, t)}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={styles.addCard}>
          <Text style={styles.addTitle}>{t('budgetSetup.addCategory')}</Text>
          <Text style={styles.addText}>{t('budgetSetup.addCategoryHint')}</Text>
          <View style={styles.addRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder={t('budgetSetup.newCategoryPlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={styles.addInput}
            />
            <Pressable style={({ pressed }) => [styles.addButton, pressed && styles.addButtonPressed]} onPress={addCategory}>
              <Ionicons name="add" size={20} color="#ffffff" />
            </Pressable>
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomBar}>
        <View>
          <Text style={styles.bottomLabel}>{t('budgetSetup.readyToSave')}</Text>
          <Text style={styles.bottomText}>
            {validation.isValid
              ? isOverBudget
                ? t('budgetSetup.adjustBeforeSaving', { amount: formatCurrency(Math.abs(remainingAmount)) })
                : t('budgetSetup.allocationSummary', {
                    allocated: formatCurrency(allocatedAmount),
                    remaining: formatCurrency(remainingAmount),
                  })
              : validation.errors[0]}
          </Text>
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.saveButton,
            (!validation.isValid || saving) && styles.saveButtonDisabled,
            pressed && validation.isValid && !saving && styles.saveButtonPressed,
          ]}
          onPress={onSave}
          disabled={!validation.isValid || saving}
        >
          <Text style={styles.saveButtonText}>{saving ? t('common.saving') : t('budgetSetup.saveBudgets')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: 5,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  placeholder: {
    width: 40,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingBottom: 140,
    gap: spacing.md,
  },
  summaryCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    backgroundColor: colors.card,
    padding: spacing.md,
    gap: spacing.md,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  summaryEyebrow: {
    color: colors.primary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  summaryTitle: {
    marginTop: spacing.xs,
    color: colors.textPrimary,
    fontSize: 15,
    lineHeight: 28,
    fontFamily: 'Inter_700Bold',
  },
  summaryBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.xs,
  },
  metricLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  metricValue: {
    color: colors.textPrimary,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  remainingCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  remainingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  remainingLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  remainingValue: {
    color: colors.textPrimary,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
    flexShrink: 1,
    textAlign: 'right',
  },
  remainingValueDanger: {
    color: colors.danger,
  },
  remainingHint: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  warning: {
    color: colors.danger,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  categorySection: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontFamily: 'Inter_700Bold',
  },
  sectionText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: 'Inter_400Regular',
  },
  rowCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: spacing.md,
    gap: spacing.md,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  rowTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontFamily: 'Inter_700Bold',
  },
  rowSubtitle: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  rowAmount: {
    color: colors.textPrimary,
    fontSize: 16,
    fontFamily: 'Inter_700Bold',
  },
  amountEditorWrap: {
    minWidth: 128,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.card,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  amountEditorWrapPressed: {
    borderColor: colors.primary,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    minWidth: 96,
  },
  amountInputPrefix: {
    color: colors.textPrimary,
    fontSize: 16,
    fontFamily: 'Inter_700Bold',
    marginRight: 4,
  },
  amountInput: {
    minWidth: 64,
    color: colors.textPrimary,
    fontSize: 16,
    textAlign: 'right',
    paddingVertical: 0,
    fontFamily: 'Inter_700Bold',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  stepperButton: {
    flex: 1,
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  stepperButtonPressed: {
    transform: [{ scale: 0.98 }],
    borderColor: colors.primary,
  },
  stepperButtonDisabled: {
    opacity: 0.55,
  },
  stepperButtonText: {
    color: colors.textPrimary,
    fontSize: 13,
    textAlign: 'center',
    fontFamily: 'Inter_700Bold',
  },
  stepperAmountCard: {
    flex: 1.15,
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  stepperAmountLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  stepperAmountValue: {
    marginTop: 3,
    color: colors.textPrimary,
    fontSize: 17,
    fontFamily: 'Inter_700Bold',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipPressed: {
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  suggestionCard: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  suggestionCardPressed: {
    borderColor: colors.primary,
  },
  suggestionContent: {
    gap: spacing.sm,
  },
  suggestionCopy: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    minWidth: 0,
  },
  suggestionText: {
    flex: 1,
    flexShrink: 1,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_500Medium',
  },
  suggestionActionRow: {
    alignItems: 'flex-end',
  },
  suggestionAction: {
    color: colors.primary,
    fontSize: 12,
    fontFamily: 'Inter_700Bold',
  },
  rowFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  rolloverBlock: {
    flex: 1,
  },
  rolloverLabel: {
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  rolloverHint: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  deleteButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  addCard: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: spacing.md,
    gap: spacing.sm,
  },
  addTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontFamily: 'Inter_700Bold',
  },
  addText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: 'Inter_400Regular',
  },
  addRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  addInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.textPrimary,
    fontFamily: 'Inter_500Medium',
    backgroundColor: colors.surface,
  },
  addButton: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  recommendationCard: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 18,
    padding: spacing.md,
    gap: spacing.sm,
  },
  recommendationText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: 'Inter_500Medium',
  },
  bottomBar: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
    gap: spacing.sm,
  },
  bottomLabel: {
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  bottomText: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  saveButton: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    alignItems: 'center',
    paddingVertical: 14,
  },
  saveButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  saveButtonDisabled: {
    backgroundColor: colors.border,
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontFamily: 'Inter_700Bold',
  },
});
