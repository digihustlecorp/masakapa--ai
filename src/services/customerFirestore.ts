import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Recipe } from '../types/recipe';

export async function ensureCustomerProfile(
  user: User,
  displayNameOverride?: string
): Promise<void> {
  const customerPath = `customers/${user.uid}`;
  const customerRef = doc(db, 'customers', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(customerRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, customerPath);
  }

  if (existingSnap.exists()) {
    return;
  }

  const normalizedName = (
    displayNameOverride ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'Pelanggan'
  )
    .trim()
    .slice(0, 100);

  const normalizedEmail = (user.email || '').trim().toLowerCase();

  try {
    await setDoc(customerRef, {
      uid: user.uid,
      nama: normalizedName || 'Pelanggan',
      email: normalizedEmail,
      status: 'pending',
      activationDate: null,
      expiryDate: null,
      aiQuotaLimit: 30,
      aiUsageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, customerPath);
  }
}

export async function updateCustomerDisplayName(
  uid: string,
  newName: string
): Promise<void> {
  const cleanName = newName.trim().slice(0, 100);
  if (!cleanName) return;

  const customerPath = `customers/${uid}`;
  try {
    await updateDoc(doc(db, 'customers', uid), {
      nama: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, customerPath);
  }
}

export async function fetchCloudFavorites(uid: string): Promise<Recipe[]> {
  const favPath = `customers/${uid}/favorites`;
  try {
    const q = query(collection(db, 'customers', uid, 'favorites'), orderBy('savedAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Recipe);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, favPath);
  }
}

export async function saveCloudFavorite(uid: string, recipe: Recipe): Promise<void> {
  const safeId = recipe.id.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  const favPath = `customers/${uid}/favorites/${safeId}`;
  try {
    await setDoc(doc(db, 'customers', uid, 'favorites', safeId), {
      id: safeId,
      name: recipe.name.slice(0, 160),
      description: recipe.description.slice(0, 1000),
      estimatedTime: recipe.estimatedTime.slice(0, 60),
      ...(recipe.estimatedCost ? { estimatedCost: recipe.estimatedCost.slice(0, 80) } : {}),
      difficulty: recipe.difficulty,
      servings: Math.max(1, Math.min(20, Math.round(recipe.servings || 2))),
      ingredients: recipe.ingredients.slice(0, 50),
      missingIngredients: recipe.missingIngredients.slice(0, 50),
      steps: recipe.steps.slice(0, 40),
      cookingTips: recipe.cookingTips.slice(0, 1000),
      savedAt: recipe.savedAt || new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, favPath);
  }
}

export async function deleteCloudFavorite(uid: string, recipeId: string): Promise<void> {
  const safeId = recipeId.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  const favPath = `customers/${uid}/favorites/${safeId}`;
  try {
    await deleteDoc(doc(db, 'customers', uid, 'favorites', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, favPath);
  }
}
