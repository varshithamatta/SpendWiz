import { useEffect, useMemo } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../context/LanguageContext';
import { useNotifications } from '../context/NotificationsContext';
import { useTransactions } from './TransactionsProvider';
import { buildNotifications } from '../utils/notifications';
import { screenTopPadding } from '../theme/layout';

const COLORS = {
  primary: '#0466c8',
  primaryDark: '#0353a4',
  accent: '#023e7d',
  background: '#001233',
  surface: '#002855',
  card: '#001845',
  textPrimary: '#ffffff',
  textSecondary: '#979dac',
  textMuted: '#7d8597',
  border: '#33415c',
  icon: '#5c677d',
  success: '#22c55e',
  successDark: '#15803d',
  danger: '#ef4444',
  dangerDark: '#b91c1c',
  warning: '#f59e0b',
  shadow: '#000000',
};

export default function NotificationsScreen({ navigation }) {
  const isFocused = useIsFocused();
  const { t } = useLanguage();
  const { hasUnread, markAllAsRead } = useNotifications();
  const { overspendAlerts, savingsPrediction, monthlySummary, topCategories, userFinanceProfile, goals } =
    useTransactions();

  const notifications = useMemo(
    () =>
      buildNotifications({
        overspendAlerts,
        savingsPrediction,
        monthlySummary,
        topCategories,
        userFinanceProfile,
        goals,
        t,
      }),
    [overspendAlerts, savingsPrediction, monthlySummary, topCategories, userFinanceProfile, goals, t]
  );

  useEffect(() => {
    if (!isFocused) return;
    markAllAsRead();
  }, [isFocused, markAllAsRead]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topArea}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color={COLORS.icon} />
          </Pressable>
          <Text style={styles.header}>{t('notifications.title')}</Text>
          <View style={styles.notifyCircle}>
            
          </View>
        </View>
      </View>

      <View style={styles.sheet}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
          <Text style={styles.sectionTitle}>{t('notifications.updates')}</Text>
          {notifications.length === 0 ? (
            <Text style={styles.empty}>{t('notifications.empty')}</Text>
          ) : (
            notifications.map((item) => (
              <Pressable
                key={item.id}
                style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
              >
                <View style={styles.itemTopRow}>
                  <View style={[styles.iconWrap, { borderColor: item.accent }]}>
                    <Ionicons name={item.icon} size={16} color={item.accent} />
                  </View>
                  <View style={styles.itemBody}>
                    <View style={styles.itemTitleRow}>
                      <Text style={styles.itemTitle}>{item.title}</Text>
                      {hasUnread ? <View style={styles.unreadDot} /> : null}
                    </View>
                    <Text style={styles.itemMessage}>{item.message}</Text>
                    <Text style={styles.itemMeta}>{item.meta}</Text>
                  </View>
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: screenTopPadding,
  },
  topArea: {
    paddingTop: 25,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    fontSize: 22,
    color: COLORS.textPrimary,
    fontFamily: 'Inter_700Bold',
  },
  notifyCircle: {
    width: 20,
  },
  sheet: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 18,
    paddingHorizontal: 16,
    marginBottom: 0,
    marginTop: 10,
  },
  listContent: {
    paddingBottom: 24,
  },
  sectionTitle: {
    marginTop: 8,
    color: COLORS.textSecondary,
    fontSize: 12,
    marginBottom: 15,
    fontFamily: 'Inter_600SemiBold',
  },
  item: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 5,
  },
  itemPressed: {
    transform: [{ scale: 0.99 }],
  },
  itemTopRow: {
    flexDirection: 'row',
    columnGap: 12,
  },
  itemDivider: {
    height: 1,
    marginTop: 12,
    backgroundColor: COLORS.border,
    opacity: 0.45,
  },
  iconWrap: {
    marginTop: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    flexShrink: 0,
  },
  itemTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    flex: 1,
  },
  itemMessage: {
    marginTop: 4,
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 19,
    fontFamily: 'Inter_400Regular',
  },
  itemMeta: {
    marginTop: 8,
    color: COLORS.primary,
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  empty: {
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 16,
    fontFamily: 'Inter_400Regular',
  },
});
