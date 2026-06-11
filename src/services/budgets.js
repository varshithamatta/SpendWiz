import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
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
