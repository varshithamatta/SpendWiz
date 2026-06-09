import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { useTransactions } from '../screens/TransactionsProvider';
import { buildNotificationDigest, buildNotificationEntries } from '../utils/notifications';

const NotificationsContext = createContext({
  hasUnread: false,
  markAllAsRead: async () => {},
  notificationCount: 0,
  notificationDigest: '[]',
});

function getReadStorageKey(userId) {
  return `notifications-read:${userId}`;
}

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const { overspendAlerts, savingsPrediction, monthlySummary, topCategories, userFinanceProfile, goals } =
    useTransactions();
  const [lastReadDigest, setLastReadDigest] = useState('');
  const [isHydrated, setIsHydrated] = useState(false);

  const notificationInput = useMemo(
    () => ({
      overspendAlerts,
      savingsPrediction,
      monthlySummary,
      topCategories,
      userFinanceProfile,
      goals,
    }),
    [overspendAlerts, savingsPrediction, monthlySummary, topCategories, userFinanceProfile, goals]
  );

  const notificationDigest = useMemo(
    () => buildNotificationDigest(notificationInput),
    [notificationInput]
  );

  const notificationCount = useMemo(
    () => buildNotificationEntries(notificationInput).length,
    [notificationInput]
  );

  useEffect(() => {
    let mounted = true;

    async function hydrateReadState() {
      if (!user?.uid) {
        if (!mounted) return;
        setLastReadDigest('');
        setIsHydrated(true);
        return;
      }

      setIsHydrated(false);

      try {
        const storedDigest = await AsyncStorage.getItem(getReadStorageKey(user.uid));
        if (!mounted) return;
        setLastReadDigest(storedDigest || '');
      } catch (_error) {
        if (!mounted) return;
        setLastReadDigest('');
      } finally {
        if (mounted) {
          setIsHydrated(true);
        }
      }
    }

    hydrateReadState();

    return () => {
      mounted = false;
    };
  }, [user?.uid]);

  const markAllAsRead = useCallback(async () => {
    if (!user?.uid) return;

    const nextDigest = notificationDigest;
    setLastReadDigest(nextDigest);

    try {
      await AsyncStorage.setItem(getReadStorageKey(user.uid), nextDigest);
    } catch (_error) {
      // Persisting read state is best-effort; local state still clears the badge.
    }
  }, [notificationDigest, user?.uid]);

  const hasUnread = isHydrated && notificationCount > 0 && notificationDigest !== lastReadDigest;

  const value = useMemo(
    () => ({
      hasUnread,
      isHydrated,
      markAllAsRead,
      notificationCount,
      notificationDigest,
    }),
    [hasUnread, isHydrated, markAllAsRead, notificationCount, notificationDigest]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
