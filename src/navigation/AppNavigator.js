import { useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import Loader from '../components/Loader';
import LoginScreen from '../screens/LoginScreen';
import OnboardingScreen, { ONBOARDING_STORAGE_KEY } from '../screens/OnboardingScreen';
import DashboardScreen from '../screens/DashboardScreen';
import CategoriesScreen from '../screens/CategoriesScreen';
import ReportsScreen from '../screens/ReportsScreen';
import ProfileScreen from '../screens/ProfileScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import SecurityScreen from '../screens/SecurityScreen';
import TransactionFormScreen from '../screens/TransactionFormScreen';
import BudgetSetupScreen from '../screens/BudgetSetupScreen';
import CategoryTransactionsScreen from '../screens/CategoryTransactionsScreen';
import TransactionsScreen from '../screens/TransactionsScreen';
import GoalsScreen from '../screens/GoalsScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import MonthlyOverviewScreen from '../screens/MonthlyOverviewScreen';
import { TransactionsProvider } from '../screens/TransactionsProvider';
import { NotificationsProvider } from '../context/NotificationsContext';
import { useLanguage } from '../context/LanguageContext';

const NAV_COLORS = {
  primary: '#0466c8',
  card: '#001845',
  border: '#33415c',
  icon: '#5c677d',
  textMuted: '#7d8597',
};

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const ProfileStack = createNativeStackNavigator();

function ProfileStackScreen() {
  return (
    <ProfileStack.Navigator screenOptions={{ headerShown: false }}>
      <ProfileStack.Screen name="ProfileMain" component={ProfileScreen} />
      <ProfileStack.Screen name="EditProfile" component={EditProfileScreen} />
      <ProfileStack.Screen name="Security" component={SecurityScreen} />
      <ProfileStack.Screen name="Goals" component={GoalsScreen} />
    </ProfileStack.Navigator>
  );
}

function MainTabs({ navigation }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState('Dashboard');

  return (
    <>
      <Tab.Navigator
        screenListeners={{
          state: (event) => {
            const nextRoute = event.data.state.routes[event.data.state.index]?.name;
            if (nextRoute) setActiveTab(nextRoute);
          },
        }}
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarShowLabel: true,
          tabBarStyle: {
            height: 70,
            backgroundColor: NAV_COLORS.card,
            borderTopWidth: 1,
            borderTopColor: NAV_COLORS.border,
            paddingBottom: 8,
            paddingTop: 6,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontFamily: 'Inter_500Medium',
            marginTop: 1,
          },
          tabBarIcon: ({ focused, color }) => {
            const iconMap = {
              Dashboard: focused ? 'home' : 'home-outline',
              Categories: focused ? 'pricetags' : 'pricetags-outline',
              Analysis: focused ? 'bar-chart' : 'bar-chart-outline',
            };
            return <Ionicons name={iconMap[route.name]} size={18} color={color} />;
          },
          tabBarActiveTintColor: NAV_COLORS.primary,
          tabBarInactiveTintColor: NAV_COLORS.icon,
          tabBarLabelPosition: 'below-icon',
        })}
      >
        <Tab.Screen name="Dashboard" component={DashboardScreen} options={{ tabBarLabel: t('tabs.home') }} />
        <Tab.Screen name="Categories" component={CategoriesScreen} options={{ tabBarLabel: t('tabs.budgets') }} />
        <Tab.Screen name="Analysis" component={ReportsScreen} options={{ tabBarLabel: t('tabs.analysis') }} />
      </Tab.Navigator>
      {activeTab === 'Dashboard' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('tabs.add')}
          onPress={() => navigation.navigate('TransactionForm')}
          style={({ pressed }) => [
            styles.fab,
            { bottom: insets.bottom + 88 },
            pressed && styles.fabPressed,
          ]}
        >
          <Ionicons name="add" size={34} color="#ffffff" />
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 22,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: NAV_COLORS.primary,
    shadowColor: NAV_COLORS.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 10,
    zIndex: 20,
  },
  fabPressed: {
    transform: [{ scale: 0.96 }],
  },
});

export default function AppNavigator() {
  const { user, loading } = useAuth();
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [onboardingLoading, setOnboardingLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)
      .then((value) => {
        if (!mounted) return;
        setOnboardingCompleted(value === 'true');
      })
      .finally(() => {
        if (mounted) {
          setOnboardingLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  if (loading || onboardingLoading) return <Loader />;

  return (
    <TransactionsProvider>
      <NotificationsProvider>
        <Stack.Navigator>
          {user ? (
            <>
              <Stack.Screen name="HomeTabs" component={MainTabs} options={{ headerShown: false }} />
              <Stack.Screen
                name="TransactionForm"
                component={TransactionFormScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen name="Transactions" component={TransactionsScreen} options={{ headerShown: false }} />
              <Stack.Screen name="BudgetSetup" component={BudgetSetupScreen} options={{ headerShown: false }} />
              <Stack.Screen
                name="CategoryTransactions"
                component={CategoryTransactionsScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen name="Goals" component={GoalsScreen} options={{ headerShown: false }} />
              <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ headerShown: false }} />
              <Stack.Screen name="MonthlyOverview" component={MonthlyOverviewScreen} options={{ headerShown: false }} />
              <Stack.Screen name="Profile" component={ProfileStackScreen} options={{ headerShown: false }} />
            </>
          ) : (
            <>
              {!onboardingCompleted ? (
                <Stack.Screen name="Onboarding" options={{ headerShown: false }}>
                  {(props) => (
                    <OnboardingScreen
                      {...props}
                      onComplete={() => {
                        setOnboardingCompleted(true);
                      }}
                    />
                  )}
                </Stack.Screen>
              ) : null}
              <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
            </>
          )}
        </Stack.Navigator>
      </NotificationsProvider>
    </TransactionsProvider>
  );
}
