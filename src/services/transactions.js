import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  addDoc,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { normalizeTransaction } from '../domain/models/financeModels';

const transactionsRef = collection(db, 'transactions');
const goalsRef = collection(db, 'goals');

function getLinkedGoalContributionAmount(goalSnapshot) {
  const goalData = goalSnapshot.data() || {};
  return Math.max(0, Number(goalData.currentSaved ?? goalData.currentAmount ?? 0));
}

async function getAvailableBalance(userId) {
  const snapshot = await getDocs(query(transactionsRef, where('userId', '==', userId)));

  return snapshot.docs.reduce((balance, transactionDoc) => {
    const item = transactionDoc.data() || {};
    const amount = Math.max(0, Number(item.amount || 0));
    return item.type === 'income' ? balance + amount : balance - amount;
  }, 0);
}

export function subscribeTransactions(userId, onUpdate, onError) {
  const transactionsQuery = query(transactionsRef, where('userId', '==', userId));
  return onSnapshot(
    transactionsQuery,
    (snapshot) => {
      const items = snapshot.docs
        .map((item) => normalizeTransaction({ id: item.id, ...item.data() }))
        .sort((a, b) => new Date(b.date) - new Date(a.date));
      onUpdate(items);
    },
    onError
  );
}

export async function createTransaction(userId, payload) {
  return addDoc(transactionsRef, {
    ...payload,
    userId,
    amount: Number(payload.amount),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function editTransaction(userId, transactionId, payload) {
  const transactionDoc = doc(db, 'transactions', transactionId);
  const snapshot = await getDoc(transactionDoc);
  if (!snapshot.exists()) {
    throw new Error('Transaction not found.');
  }
  if (snapshot.data().userId !== userId) {
    throw new Error('You can only edit your own transactions.');
  }

  const currentTransaction = snapshot.data();
  if (currentTransaction.source === 'goal-contribution' && currentTransaction.goalId) {
    const nextAmount = Number(payload.amount);
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      throw new Error('Enter a valid amount.');
    }

    const availableBalance = await getAvailableBalance(userId);
    const maxContributionAmount = availableBalance + Math.max(0, Number(currentTransaction.amount || 0));
    if (nextAmount > maxContributionAmount) {
      throw new Error('Not enough available balance to add this money to the goal.');
    }

    return runTransaction(db, async (firestoreTransaction) => {
      const freshTransactionSnapshot = await firestoreTransaction.get(transactionDoc);
      if (!freshTransactionSnapshot.exists()) {
        throw new Error('Transaction not found.');
      }

      const freshTransaction = freshTransactionSnapshot.data();
      if (freshTransaction.userId !== userId) {
        throw new Error('You can only edit your own transactions.');
      }

      const goalDoc = doc(goalsRef, freshTransaction.goalId);
      const goalSnapshot = await firestoreTransaction.get(goalDoc);
      if (!goalSnapshot.exists()) {
        throw new Error('Linked goal not found.');
      }
      if (goalSnapshot.data().userId !== userId) {
        throw new Error('You can only edit your own goal contributions.');
      }

      const goalBalance = getLinkedGoalContributionAmount(goalSnapshot);
      const nextGoalBalance = Math.max(0, goalBalance - Number(freshTransaction.amount || 0) + nextAmount);
      const goalTitle = String(goalSnapshot.data().title || goalSnapshot.data().name || freshTransaction.merchantName || '').trim();

      firestoreTransaction.update(transactionDoc, {
        amount: nextAmount,
        date: payload.date,
        note: String(payload.note || '').trim(),
        merchantName: goalTitle,
        category: 'Savings',
        type: 'expense',
        goalId: freshTransaction.goalId,
        source: 'goal-contribution',
        updatedAt: serverTimestamp(),
      });

      firestoreTransaction.update(goalDoc, {
        currentSaved: nextGoalBalance,
        currentAmount: nextGoalBalance,
        updatedAt: serverTimestamp(),
      });
    });
  }

  return updateDoc(transactionDoc, {
    ...payload,
    amount: Number(payload.amount),
    updatedAt: serverTimestamp(),
  });
}

export async function removeTransaction(userId, transactionId) {
  const transactionDoc = doc(db, 'transactions', transactionId);
  const snapshot = await getDoc(transactionDoc);
  if (!snapshot.exists()) {
    throw new Error('Transaction not found.');
  }
  if (snapshot.data().userId !== userId) {
    throw new Error('You can only delete your own transactions.');
  }

  const currentTransaction = snapshot.data();
  if (currentTransaction.source === 'goal-contribution' && currentTransaction.goalId) {
    return runTransaction(db, async (firestoreTransaction) => {
      const freshTransactionSnapshot = await firestoreTransaction.get(transactionDoc);
      if (!freshTransactionSnapshot.exists()) {
        throw new Error('Transaction not found.');
      }

      const freshTransaction = freshTransactionSnapshot.data();
      if (freshTransaction.userId !== userId) {
        throw new Error('You can only delete your own transactions.');
      }

      const goalDoc = doc(goalsRef, freshTransaction.goalId);
      const goalSnapshot = await firestoreTransaction.get(goalDoc);

      if (goalSnapshot.exists() && goalSnapshot.data().userId === userId) {
        const goalBalance = getLinkedGoalContributionAmount(goalSnapshot);
        const nextGoalBalance = Math.max(0, goalBalance - Number(freshTransaction.amount || 0));

        firestoreTransaction.update(goalDoc, {
          currentSaved: nextGoalBalance,
          currentAmount: nextGoalBalance,
          updatedAt: serverTimestamp(),
        });
      }

      firestoreTransaction.delete(transactionDoc);
    });
  }

  return deleteDoc(transactionDoc);
}
