import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { normalizeCategory } from '../domain/models/financeModels';

function sanitizeCategories(categories) {
  if (!Array.isArray(categories)) return [];

  return categories
    .map((item) => normalizeCategory(item))
    .filter((item) => item.name.length > 0);
}

export function subscribeBudgetPlan(userId, onUpdate, onError) {
  const budgetDoc = doc(db, 'budgetPlans', userId);
  return onSnapshot(
    budgetDoc,
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate({ categories: [] });
        return;
      }
      const data = snapshot.data();
      onUpdate({
        categories: sanitizeCategories(data.categories),
      });
    },
    onError
  );
}

export async function saveBudgetPlan(userId, payload) {
  const budgetDoc = doc(db, 'budgetPlans', userId);
  return setDoc(
    budgetDoc,
    {
      userId,
      categories: sanitizeCategories(payload.categories),
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function ensureBudgetCategory(userId, categoryName) {
  const name = String(categoryName || '').trim();
  if (!name) return;

  const budgetDoc = doc(db, 'budgetPlans', userId);
  const snapshot = await getDoc(budgetDoc);
  const existing = snapshot.exists() ? sanitizeCategories(snapshot.data().categories) : [];
  const exists = existing.some((item) => item.name.toLowerCase() === name.toLowerCase());
  if (exists) return;

  await setDoc(
    budgetDoc,
    {
      userId,
      categories: [...existing, { id: name.toLowerCase().replace(/\s+/g, '-'), name, budget: 0, rollover: false }],
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );
}
