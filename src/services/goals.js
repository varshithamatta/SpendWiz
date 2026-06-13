import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { normalizeGoal } from '../domain/models/financeModels';
import { buildTransactionDate } from '../utils/transactionDates';

const goalsRef = collection(db, 'goals');
const transactionsRef = collection(db, 'transactions');

async function findGoalContributionTransactions(userId, goalId) {
  const snapshot = await getDocs(
    query(
      transactionsRef,
      where('userId', '==', userId),
      where('goalId', '==', goalId),
      where('source', '==', 'goal-contribution')
    )
  );

  return snapshot.docs.sort((a, b) => {
    const aUpdated = new Date(a.data().updatedAt?.toDate?.() || a.data().date || 0).getTime();
    const bUpdated = new Date(b.data().updatedAt?.toDate?.() || b.data().date || 0).getTime();
    return bUpdated - aUpdated;
  });
}

async function getAvailableBalance(userId) {
  const snapshot = await getDocs(query(transactionsRef, where('userId', '==', userId)));

  return snapshot.docs.reduce((balance, transactionDoc) => {
    const item = transactionDoc.data() || {};
    const amount = Math.max(0, Number(item.amount || 0));
    return item.type === 'income' ? balance + amount : balance - amount;
  }, 0);
}

export function subscribeGoals(userId, onUpdate, onError) {
  const goalsQuery = query(goalsRef, where('userId', '==', userId));
  return onSnapshot(
    goalsQuery,
    (snapshot) => {
      const goals = snapshot.docs
        .map((item) => normalizeGoal({ id: item.id, ...item.data() }))
        .sort((a, b) => a.priorityRank - b.priorityRank || String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')));
      onUpdate(goals);
    },
    onError
  );
}

export async function createGoal(userId, payload) {
  const goal = normalizeGoal(payload);
  const goalDoc = doc(goalsRef);

  await setDoc(goalDoc, {
    title: goal.title,
    name: goal.title,
    targetAmount: goal.targetAmount,
    currentSaved: 0,
    currentAmount: 0,
    deadline: goal.deadline,
    priority: goal.priority,
    paused: goal.paused,
    userId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return goalDoc;
}

export async function updateGoal(userId, goalId, payload) {
  const goalDoc = doc(db, 'goals', goalId);
  const snapshot = await getDoc(goalDoc);
  if (!snapshot.exists()) {
    throw new Error('Goal not found.');
  }
  if (snapshot.data().userId !== userId) {
    throw new Error('You can only edit your own goals.');
  }

  const normalized = normalizeGoal({ id: goalId, ...payload });
  return updateDoc(goalDoc, {
    title: normalized.title,
    name: normalized.title,
    targetAmount: normalized.targetAmount,
    deadline: normalized.deadline,
    priority: normalized.priority,
    paused: normalized.paused,
    updatedAt: serverTimestamp(),
  });
}

export async function editGoal(userId, goalId, payload) {
  return updateGoal(userId, goalId, payload);
}

export async function addGoalContribution(userId, goalId, payload) {
  const goalDoc = doc(db, 'goals', goalId);
  const snapshot = await getDoc(goalDoc);
  if (!snapshot.exists()) {
    throw new Error('Goal not found.');
  }

  const goalData = snapshot.data();
  if (goalData.userId !== userId) {
    throw new Error('You can only contribute to your own goals.');
  }

  const amount = Number(payload?.amount || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Contribution amount must be greater than zero.');
  }

  const availableBalance = await getAvailableBalance(userId);
  if (amount > availableBalance) {
    throw new Error('Not enough available balance to add this money to the goal.');
  }

  const goal = normalizeGoal({ id: goalId, ...goalData });
  const nextSavedAmount = Math.max(0, Number(goal.currentSaved || 0)) + amount;
  const note = String(payload?.note || '').trim();
  const contributionDoc = doc(transactionsRef);
  const batch = writeBatch(db);

  batch.set(contributionDoc, {
    userId,
    type: 'expense',
    amount,
    category: 'Savings',
    merchantName: goal.title || goal.name,
    note: note || `Contribution to ${goal.title || goal.name || 'goal'}`,
    date: buildTransactionDate(payload?.date),
    goalId,
    source: 'goal-contribution',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(goalDoc, {
    currentSaved: nextSavedAmount,
    currentAmount: nextSavedAmount,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return contributionDoc;
}

export async function deleteGoal(userId, goalId) {
  const goalDoc = doc(db, 'goals', goalId);
  const snapshot = await getDoc(goalDoc);
  if (!snapshot.exists()) {
    throw new Error('Goal not found.');
  }
  if (snapshot.data().userId !== userId) {
    throw new Error('You can only delete your own goals.');
  }

  const batch = writeBatch(db);
  batch.delete(goalDoc);

  const contributionDocs = await findGoalContributionTransactions(userId, goalId);
  contributionDocs.forEach((contributionDoc) => {
    batch.delete(contributionDoc.ref);
  });

  return batch.commit();
}

export async function mergeGoalContributionTransactions(_userId, _goals) {
  return { mergedGoals: 0, deletedTransactions: 0 };
}
