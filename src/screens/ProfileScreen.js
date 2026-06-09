import { Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTransactions } from './TransactionsProvider';
import { colors, spacing } from '../theme/tokens';
import { exportFinanceData, runEncryptedBackup } from '../services/dataProtection';
import { useLanguage } from '../context/LanguageContext';

const LANGUAGE_OPTIONS = ['en', 'hi', 'te', 'ta', 'kn'];

export default function ProfileScreen({ navigation }) {
  const { user, logout } = useAuth();
  const { userFinanceProfile, items, budgetCategories, goals } = useTransactions();
  const { t, setLanguage } = useLanguage();
  const hasHealthScoreData = Boolean(userFinanceProfile.hasHealthScoreData);
  const healthMeta = hasHealthScoreData
    ? t('profile.healthScore', { score: userFinanceProfile.healthScore })
    : t('profile.healthScoreNoData');

  const actions = [
    { id: 'goals', label: t('profile.goalsManagement'), icon: 'flag-outline' },
    { id: 'security', label: t('profile.security'), icon: 'shield-checkmark-outline' },
    { id: 'backup', label: t('profile.secureBackup'), icon: 'cloud-upload-outline' },
    { id: 'export', label: t('profile.exportData'), icon: 'download-outline' },
    { id: 'privacy', label: t('profile.privacy'), icon: 'lock-closed-outline' },
    { id: 'settings', label: t('profile.language'), icon: 'language-outline' },
    { id: 'logout', label: t('profile.logOut'), icon: 'log-out-outline' },
  ];

  const onAction = async (id) => {
    if (id === 'goals') {
      navigation.navigate('Goals');
      return;
    }

    if (id === 'security') {
      navigation.navigate('Security');
      return;
    }

    if (id === 'backup') {
      const result = await runEncryptedBackup({ userId: user?.uid, items, budgetCategories, goals });
      Alert.alert(
        t('profile.backup'),
        result.ok ? t('profile.backupSaved') : t('profile.authFailed')
      );
      return;
    }

    if (id === 'export') {
      const result = await exportFinanceData({ userId: user?.uid, items, budgetCategories, goals });
      Alert.alert(
        t('profile.export'),
        result.ok ? t('profile.exportSaved', { filename: result.filename }) : t('profile.authFailed')
      );
      return;
    }

    if (id === 'privacy') {
      Alert.alert(t('profile.privacyTitle'), t('profile.privacyMessage'));
      return;
    }

    if (id === 'settings') {
      Alert.alert(
        t('profile.languageTitle'),
        t('profile.languagePrompt'),
        [
          ...LANGUAGE_OPTIONS.map((languageCode) => ({
            text: t(`profile.languageNames.${languageCode}`),
            onPress: async () => {
              await setLanguage(languageCode);
              Alert.alert(t('profile.languageUpdated'), t(`profile.languageNames.${languageCode}`));
            },
          })),
          { text: t('common.cancel'), style: 'cancel' },
        ]
      );
      return;
    }

    if (id === 'logout') {
      try {
        await logout();
      } catch (error) {
        Alert.alert(t('profile.logoutFailed'), error.message);
      }
      return;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>{t('profile.title')}</Text>
          <Text style={styles.subtitle}>{user?.displayName || t('common.user')}</Text>
          <Text style={styles.meta}>{healthMeta}</Text>
        </View>

        <View style={styles.scoreCard}>
          <Text style={styles.scoreLabel}>{t('profile.savingsRate')}</Text>
          <Text style={styles.scoreValue}>{Math.round((userFinanceProfile.savingsRate || 0) * 100)}%</Text>
          <Text style={styles.scoreMeta}>
            {t('profile.consistencyScore', { score: userFinanceProfile.consistencyScore })}
          </Text>
          <Text style={styles.scoreMeta}>{t('profile.overspendCount', { count: userFinanceProfile.overspendCount })}</Text>
        </View>

        <View style={styles.actions}>
          {actions.map((item) => (
            <Pressable key={item.id} style={styles.actionRow} onPress={() => onAction(item.id)}>
              <View style={styles.actionLeft}>
                <Ionicons name={item.icon} size={18} color={colors.primary} />
                <Text style={styles.actionText}>{item.label}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.subtext} />
            </Pressable>
          ))}
        </View>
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
    gap: spacing.md,
  },
  header: {
    gap: spacing.xs,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontFamily: 'Inter_700Bold',
  },
  subtitle: {
    color: colors.subtext,
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
  },
  meta: {
    color: colors.primary,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  scoreCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.card,
    padding: spacing.md,
    gap: spacing.xs,
  },
  scoreLabel: {
    color: colors.subtext,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  scoreValue: {
    color: colors.text,
    fontSize: 26,
    fontFamily: 'Inter_700Bold',
  },
  scoreMeta: {
    color: colors.subtext,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  actions: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionText: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
  },
});
