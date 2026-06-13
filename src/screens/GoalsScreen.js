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
  Switch,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTransactions } from './TransactionsProvider';
import { addGoalContribution, createGoal, deleteGoal, updateGoal } from '../services/goals';
import { formatCurrency, formatDate, formatMonthName } from '../utils/format';
import ProgressBar from '../components/ui/ProgressBar';
import { colors, spacing } from '../theme/tokens';
import { getFeasibilityLabel, getGoalRecommendationText, getLocaleTag } from '../utils/localization';
import { screenTopPadding } from '../theme/layout';

const emptyDraft = {
  id: '',
  name: '',
  targetAmount: '',
  deadline: '',
  priority: 'medium',
  paused: false,
};

const emptyContributionDraft = {
  goalId: '',
  goalName: '',
  amount: '',
  date: new Date().toISOString().slice(0, 10),
  note: '',
};

function getFeasibilityColor(value) {
  if (value === 'Achievable') return colors.success;
  if (value === 'Risky') return colors.warning;
  if (value === 'Paused') return colors.textMuted;
  return colors.danger;
}

function parseDateKey(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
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

  return date;
}

function formatDateKey(date) {
  const safeDate = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(safeDate.getTime())) return '';

  const year = safeDate.getFullYear();
  const month = String(safeDate.getMonth() + 1).padStart(2, '0');
  const day = String(safeDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftMonth(date, offset) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1);
}

function shiftYear(date, offset) {
  return new Date(date.getFullYear() + offset, date.getMonth(), 1);
}

function getPickerMonth(dateKey) {
  const parsed = parseDateKey(dateKey);
  return parsed ? new Date(parsed.getFullYear(), parsed.getMonth(), 1) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
}

function buildDeadlineIso(dateKey) {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0, 0).toISOString();
}

export default function GoalsScreen({ navigation }) {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { goals } = useTransactions();
  const priorities = [
    { value: 'high', label: t('labels.priorities.high'), weight: '60%' },
    { value: 'medium', label: t('labels.priorities.medium'), weight: '30%' },
    { value: 'low', label: t('labels.priorities.low'), weight: '10%' },
  ];
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [contributionOpen, setContributionOpen] = useState(false);
  const [contributionDraft, setContributionDraft] = useState(emptyContributionDraft);
  const [contributing, setContributing] = useState(false);
  const [deadlinePickerOpen, setDeadlinePickerOpen] = useState(false);
  const [deadlinePickerMonth, setDeadlinePickerMonth] = useState(() => getPickerMonth(''));

  const activeGoals = useMemo(() => goals.filter((goal) => goal.targetAmount > 0), [goals]);
  const localeTag = getLocaleTag(language);
  const selectedDeadlineDate = parseDateKey(draft.deadline);
  const todayDateKey = formatDateKey(new Date());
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
    const year = deadlinePickerMonth.getFullYear();
    const month = deadlinePickerMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const leadingSlots = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = Array.from({ length: leadingSlots }, (_, index) => ({
      key: `empty-${index}`,
      empty: true,
    }));

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day);
      cells.push({
        key: formatDateKey(date),
        date,
        label: String(day),
        empty: false,
      });
    }

    return cells;
  }, [deadlinePickerMonth]);

  const openCreate = () => {
    setDraft(emptyDraft);
    setOpen(true);
  };

  const openEdit = (goal) => {
    setDraft({
      id: goal.id,
      name: goal.title || goal.name,
      targetAmount: String(goal.targetAmount || ''),
      deadline: goal.deadline ? goal.deadline.slice(0, 10) : '',
      priority: goal.priority || 'medium',
      paused: Boolean(goal.paused),
    });
    setOpen(true);
  };

  const openDeadlinePicker = () => {
    setDeadlinePickerMonth(getPickerMonth(draft.deadline));
    setDeadlinePickerOpen(true);
  };

  const applyDeadline = (date) => {
    setDraft((prev) => ({ ...prev, deadline: formatDateKey(date) }));
    setDeadlinePickerOpen(false);
  };

  const clearDeadline = () => {
    setDraft((prev) => ({ ...prev, deadline: '' }));
    setDeadlinePickerOpen(false);
  };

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

  const onSave = async () => {
    if (!user?.uid) return;
    const name = draft.name.trim();
    const targetAmount = Number(draft.targetAmount || 0);
    const priority = priorities.some((item) => item.value === draft.priority) ? draft.priority : 'medium';

    if (!name) {
      Alert.alert(t('goals.validationTitle'), t('goals.nameRequired'));
      return;
    }

    if (targetAmount <= 0) {
      Alert.alert(t('goals.validationTitle'), t('goals.targetRequired'));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: name,
        targetAmount,
        deadline: draft.deadline ? buildDeadlineIso(draft.deadline) : null,
        priority,
        paused: Boolean(draft.paused),
      };

      if (draft.id) await updateGoal(user.uid, draft.id, payload);
      else await createGoal(user.uid, payload);

      setOpen(false);
      setDraft(emptyDraft);
    } catch (error) {
      Alert.alert(t('goals.saveFailed'), error.message);
    } finally {
      setSaving(false);
    }
  };

  const onDelete = (goal) => {
    if (!user?.uid) return;
    Alert.alert(t('goals.deleteGoal'), t('goals.removeGoal', { name: goal.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteGoal(user.uid, goal.id);
          } catch (error) {
            Alert.alert(t('goals.deleteFailed'), error.message);
          }
        },
      },
    ]);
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
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{t('goals.title')}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {activeGoals.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{t('goals.noActiveGoals')}</Text>
            <Text style={styles.emptyText}>{t('goals.emptyText')}</Text>
            <Pressable style={styles.primaryButton} onPress={openCreate}>
              <Text style={styles.primaryButtonText}>{t('goals.createGoal')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {activeGoals.map((goal, index) => {
              const progress = goal.progress ?? (goal.targetAmount > 0 ? Math.min(1, goal.currentSaved / goal.targetAmount) : 0);
              const safeKey = goal.id || `${goal.name || 'goal'}-${goal.deadline || 'no-deadline'}-${goal.targetAmount || 0}-${index}`;
              return (
                <Pressable key={safeKey} style={styles.goalCard} onPress={() => openEdit(goal)}>
                  <View style={styles.goalHeader}>
                    <View style={styles.goalTitleWrap}>
                      <Text style={styles.goalName}>{goal.title || goal.name}</Text>
                      <Text style={[styles.feasibilityText, { color: getFeasibilityColor(goal.feasibility) }]}>
                        {getFeasibilityLabel(goal.feasibility, t)}
                      </Text>
                    </View>
                    <Text style={styles.goalPercent}>{goal.progressPercent || Math.round(progress * 100)}%</Text>
                  </View>
                  <ProgressBar progress={progress} color={getFeasibilityColor(goal.feasibility)} height={10} />
                  <View style={styles.goalAmountRow}>
                    <Text style={styles.goalAmount}>{t('goals.savedLabel', { amount: formatCurrency(goal.currentSaved) })}</Text>
                    <Text style={styles.goalAmount}>{t('goals.remainingLabel', { amount: formatCurrency(goal.remaining) })}</Text>
                  </View>
                  <View style={styles.goalMetaRight}>
                    <Text style={styles.goalMetaText}>
                      {goal.deadline ? t('goals.deadline', { date: formatDate(goal.deadline) }) : t('goals.noDeadline')}
                    </Text>
                  </View>
                  <View style={styles.goalMetaRight}>
                    <Text style={styles.goalMetaText}>
                      {goal.monthsToGoal
                        ? t('goals.etaMonths', { count: goal.monthsToGoal, suffix: goal.monthsToGoal === 1 ? '' : 's' })
                        : t('goals.etaKeepAdding')}
                    </Text>
                  </View>
                  <Text style={styles.recommendationText}>{getGoalRecommendationText(goal, t)}</Text>
                  <View style={styles.goalActions}>
                    <Pressable
                      style={styles.secondaryButton}
                      onPress={(event) => {
                        event.stopPropagation();
                        openContribution(goal);
                      }}
                    >
                      <Text style={styles.secondaryButtonText}>{t('goals.addMoney')}</Text>
                    </Pressable>
                    <Pressable
                      style={styles.deleteButton}
                      onPress={(event) => {
                        event.stopPropagation();
                        onDelete(goal);
                      }}
                    >
                      <Text style={styles.deleteButtonText}>{t('goals.deleteGoal')}</Text>
                    </Pressable>
                  </View>
                  {goal.milestone === 'halfway' ? (
                    <Text style={styles.celebrationText}>{t('goals.milestoneHalfway')}</Text>
                  ) : null}
                  {goal.milestone === 'complete' ? (
                    <Text style={styles.celebrationText}>{t('goals.milestoneComplete')}</Text>
                  ) : null}
                </Pressable>
              );
            })}
            <Pressable style={styles.createGoalFooterButton} onPress={openCreate}>
              <Ionicons name="add-outline" size={18} color="#ffffff" />
              <Text style={styles.primaryButtonText}>{t('goals.createGoal')}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <Modal
        transparent
        visible={open}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setOpen(false)}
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
              <Text style={styles.modalTitle}>{draft.id ? t('goals.editGoal') : t('goals.newGoal')}</Text>

            <TextInput
              value={draft.name}
              onChangeText={(value) => setDraft((prev) => ({ ...prev, name: value }))}
              style={styles.input}
              placeholder={t('goals.goalName')}
              placeholderTextColor={colors.textMuted}
            />
            <TextInput
              value={draft.targetAmount}
              onChangeText={(value) => setDraft((prev) => ({ ...prev, targetAmount: value.replace(/[^0-9.]/g, '') }))}
              style={styles.input}
              placeholder={t('goals.targetAmount')}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
            />
            <Text style={styles.helperText}>{t('goals.helperText')}</Text>
            <Pressable
              style={({ pressed }) => [styles.dateInputButton, pressed && styles.dateInputButtonPressed]}
              onPress={openDeadlinePicker}
            >
              <Text style={draft.deadline ? styles.dateInputValue : styles.dateInputPlaceholder}>
                {selectedDeadlineDate ? formatDate(selectedDeadlineDate) : t('goals.deadlinePlaceholder')}
              </Text>
              <Ionicons name="calendar-outline" size={18} color={colors.icon} />
            </Pressable>

            <Text style={styles.fieldLabel}>{t('goals.priority')}</Text>
            <View style={styles.priorityRow}>
              {priorities.map((item) => {
                const active = draft.priority === item.value;
                return (
                  <Pressable
                    key={item.value}
                    style={[styles.priorityButton, active && styles.priorityButtonActive]}
                    onPress={() => setDraft((prev) => ({ ...prev, priority: item.value }))}
                  >
                    <Text style={[styles.priorityLabel, active && styles.priorityLabelActive]}>{item.label}</Text>
                    <Text style={styles.priorityWeight}>{item.weight}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.pauseRow}>
              <View style={styles.pauseCopy}>
                <Text style={styles.pauseTitle}>{t('goals.pauseGoal')}</Text>
                <Text style={styles.pauseText}>{t('goals.pauseGoalHint')}</Text>
              </View>
              <Switch
                value={draft.paused}
                onValueChange={(value) => setDraft((prev) => ({ ...prev, paused: value }))}
                trackColor={{ false: colors.border, true: colors.primaryDark }}
                thumbColor={draft.paused ? colors.primary : colors.icon}
              />
            </View>

            <View style={styles.modalActions}>
              <Pressable style={styles.secondaryButton} onPress={() => setOpen(false)}>
                <Text style={styles.secondaryButtonText}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable style={styles.primaryButton} onPress={onSave} disabled={saving}>
                <Text style={styles.primaryButtonText}>{saving ? t('goals.saving') : t('goals.saveGoal')}</Text>
              </Pressable>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        transparent
        visible={deadlinePickerOpen}
        animationType="fade"
        onRequestClose={() => setDeadlinePickerOpen(false)}
      >
        <Pressable style={styles.calendarBackdrop} onPress={() => setDeadlinePickerOpen(false)}>
          <Pressable style={styles.calendarCard} onPress={() => {}}>
            <View style={styles.calendarHeader}>
              <Pressable
                style={({ pressed }) => [styles.calendarNavButton, pressed && styles.calendarNavButtonPressed]}
                onPress={() => setDeadlinePickerMonth((prev) => shiftYear(prev, -1))}
              >
                <Ionicons name="chevron-back" size={18} color={colors.text} />
              </Pressable>
              <Text style={styles.calendarMonthTitle}>
                {deadlinePickerMonth.getFullYear()}
              </Text>
              <Pressable
                style={({ pressed }) => [styles.calendarNavButton, pressed && styles.calendarNavButtonPressed]}
                onPress={() => setDeadlinePickerMonth((prev) => shiftYear(prev, 1))}
              >
                <Ionicons name="chevron-forward" size={18} color={colors.text} />
              </Pressable>
            </View>

            <View style={styles.calendarMonthGrid}>
              {monthLabels.map((label, index) => {
                const active = index === deadlinePickerMonth.getMonth();
                return (
                  <Pressable
                    key={`${label}-${index}`}
                    style={({ pressed }) => [
                      styles.calendarMonthButton,
                      active && styles.calendarMonthButtonActive,
                      pressed && styles.calendarDayButtonPressed,
                    ]}
                    onPress={() => setDeadlinePickerMonth((prev) => new Date(prev.getFullYear(), index, 1))}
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
                if (item.empty) {
                  return <View key={item.key} style={styles.calendarEmptyCell} />;
                }

                const isSelected = item.key === draft.deadline;
                const isToday = item.key === todayDateKey;

                return (
                  <Pressable
                    key={item.key}
                    style={({ pressed }) => [
                      styles.calendarDayButton,
                      isSelected && styles.calendarDayButtonActive,
                      isToday && styles.calendarDayButtonToday,
                      pressed && styles.calendarDayButtonPressed,
                    ]}
                    onPress={() => applyDeadline(item.date)}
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
              <Pressable style={styles.secondaryButton} onPress={clearDeadline}>
                <Text style={styles.secondaryButtonText}>{t('common.clear')}</Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={() => setDeadlinePickerOpen(false)}>
                <Text style={styles.secondaryButtonText}>{t('common.cancel')}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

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
              <Text style={styles.helperText}>{contributionDraft.goalName}</Text>

            <TextInput
              value={contributionDraft.amount}
              onChangeText={(value) => setContributionDraft((prev) => ({ ...prev, amount: value.replace(/[^0-9.]/g, '') }))}
              style={styles.input}
              placeholder={t('goals.contributionAmount')}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
            />
            <TextInput
              value={contributionDraft.date}
              onChangeText={(value) => setContributionDraft((prev) => ({ ...prev, date: value }))}
              style={styles.input}
              placeholder={t('goals.contributionDate')}
              placeholderTextColor={colors.textMuted}
            />
            <TextInput
              value={contributionDraft.note}
              onChangeText={(value) => setContributionDraft((prev) => ({ ...prev, note: value }))}
              style={styles.input}
              placeholder={t('goals.contributionNote')}
              placeholderTextColor={colors.textMuted}
            />

            <View style={styles.modalActions}>
              <Pressable style={styles.secondaryButton} onPress={() => setContributionOpen(false)}>
                <Text style={styles.secondaryButtonText}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable style={styles.primaryButton} onPress={onSaveContribution} disabled={contributing}>
                <Text style={styles.primaryButtonText}>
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
  headerTitle: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  headerSpacer: {
    width: 20,
    height: 20,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
  },
  emptyText: {
    color: colors.subtext,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
  },
  goalCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  goalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  goalTitleWrap: {
    flex: 1,
    gap: spacing.xs,
  },
  goalName: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  feasibilityText: {
    fontSize: 12,
    fontFamily: 'Inter_700Bold',
  },
  goalPercent: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  goalAmount: {
    color: colors.subtext,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  goalAmountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  goalMetaRight: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  goalMetaText: {
    color: colors.subtext,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  recommendationText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_500Medium',
  },
  goalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  deleteButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  deleteButtonText: {
    color: colors.danger,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  celebrationText: {
    color: colors.success,
    fontSize: 12,
    fontFamily: 'Inter_700Bold',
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
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: spacing.md,
    gap: spacing.sm,
    maxHeight: '88%',
  },
  modalScrollContent: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 17,
    fontFamily: 'Inter_700Bold',
    marginBottom: spacing.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontFamily: 'Inter_500Medium',
    backgroundColor: colors.surface,
  },
  dateInputButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.surface,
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
  fieldLabel: {
    color: colors.subtext,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  priorityButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    paddingVertical: 10,
    alignItems: 'center',
    gap: spacing.xs,
  },
  priorityButtonActive: {
    borderColor: colors.primary,
    backgroundColor: colors.background,
  },
  priorityLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_700Bold',
  },
  priorityLabelActive: {
    color: colors.primary,
  },
  priorityWeight: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  pauseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  pauseCopy: {
    flex: 1,
  },
  pauseTitle: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'Inter_700Bold',
  },
  pauseText: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: 'Inter_400Regular',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  helperText: {
    color: colors.subtext,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'Inter_400Regular',
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  createGoalFooterButton: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  secondaryButton: {
    backgroundColor: colors.surface,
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
