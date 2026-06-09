import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';
import { subscribeTransactions } from '../services/transactions';
import { subscribeBudgetPlan } from '../services/budgets';
import { subscribeGoals } from '../services/goals';
import { buildFinanceState } from '../domain/logic/financeCalculations';

const TransactionsContext = createContext({
  items: [],
  totals: { totalIncome: 0, totalExpense: 0, balance: 0 },
  monthlySummary: [],
  categoryStatus: [],
  overspendAlerts: [],
  budgetSuggestions: [],
  budgetRecommendations: [],
  savingsOpportunity: [],
  recurringTransactions: [],
  anomalies: [],
  affordabilitySnapshot: {
    canAfford: false,
    disposable: 0,
    remainingAfterPurchase: 0,
    recommendedMaxSpend: 0,
    buffer: 0,
    verdict: 'Not recommended',
  },
  savingsPrediction: {
    projectedIncome: 0,
    projectedExpense: 0,
    projectedSavings: 0,
    currentSavings: 0,
    periodProgress: 0,
  },
  trendAnalysis: {
    savingsTrend: 'stable',
    expenseTrend: 'stable',
    incomeTrend: 'stable',
    points: [],
  },
  userFinanceProfile: {
    savingsRate: 0,
    consistencyScore: 0,
    overspendCount: 0,
    healthScore: 0,
    hasHealthScoreData: false,
  },
  aiContext: { spendingPatterns: {}, monthlyAverages: {}, goalStatus: {} },
  topCategories: [],
  goals: [],
  budgetCategories: [],
});

export function TransactionsProvider({ children }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [budgetCategories, setBudgetCategories] = useState([]);
  const [goals, setGoals] = useState([]);

  useEffect(() => {
    async function hydrateCache() {
      if (!user?.uid) {
        setItems([]);
        setBudgetCategories([]);
        setGoals([]);
        return;
      }

      try {
        const cached = await AsyncStorage.getItem(`finance-cache:${user.uid}`);
        if (!cached) return;
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed.items)) setItems(parsed.items);
        if (Array.isArray(parsed.budgetCategories)) setBudgetCategories(parsed.budgetCategories);
        if (Array.isArray(parsed.goals)) setGoals(parsed.goals);
      } catch (_error) {
        // Cache hydration failures are non-fatal; live subscriptions will recover state.
      }
    }

    hydrateCache();
  }, [user?.uid]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return undefined;
    }

    const unsubscribe = subscribeTransactions(
      user.uid,
      (nextItems) => setItems(nextItems),
      (error) => Alert.alert('Error', error.message)
    );
    return unsubscribe;
  }, [user]);

  useEffect(() => {
    if (!user) {
      setBudgetCategories([]);
      return undefined;
    }

    const unsubscribe = subscribeBudgetPlan(
      user.uid,
      (nextPlan) => setBudgetCategories(nextPlan.categories || []),
      (error) => Alert.alert('Error', error.message)
    );
    return unsubscribe;
  }, [user]);

  useEffect(() => {
    if (!user) {
      setGoals([]);
      return undefined;
    }

    const unsubscribe = subscribeGoals(
      user.uid,
      (nextGoals) => setGoals(nextGoals),
      (error) => Alert.alert('Error', error.message)
    );
    return unsubscribe;
  }, [user]);

  useEffect(() => {
    async function persistCache() {
      if (!user?.uid) return;
      const payload = JSON.stringify({
        items,
        budgetCategories,
        goals,
      });
      await AsyncStorage.setItem(`finance-cache:${user.uid}`, payload);
    }

    persistCache().catch(() => {});
  }, [user?.uid, items, budgetCategories, goals]);

  const value = useMemo(() => {
    const financeState = buildFinanceState({
      transactions: items,
      categories: budgetCategories,
      goals,
    });
    return {
      items: financeState.transactions,
      budgetCategories,
      ...financeState,
    };
  }, [items, budgetCategories, goals]);

  return <TransactionsContext.Provider value={value}>{children}</TransactionsContext.Provider>;
}

export function useTransactions() {
  return useContext(TransactionsContext);
}
