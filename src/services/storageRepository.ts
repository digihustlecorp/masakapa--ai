import {
  DEFAULT_BASIC_PANTRY,
  type BasicPantryItem,
  type Recipe,
} from '../types/recipe';

const FAVORITES_STORAGE_KEY = 'masak_apa_favorites_v1';
const PANTRY_STORAGE_KEY = 'masak_apa_basic_pantry_v1';

/**
 * Repository interface designed for seamless migration from localStorage
 * to Cloud Firestore per-user collections in future releases.
 */
export interface IRecipeRepository {
  getFavorites(): Recipe[];
  saveFavorite(recipe: Recipe): Recipe[];
  removeFavorite(recipeId: string): Recipe[];
  isFavorite(recipeName: string): boolean;
  getBasicPantry(): BasicPantryItem[];
  saveBasicPantry(items: BasicPantryItem[]): void;
}

class LocalRecipeRepository implements IRecipeRepository {
  getFavorites(): Recipe[] {
    try {
      const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as Recipe[]) : [];
    } catch {
      return [];
    }
  }

  saveFavorite(recipe: Recipe): Recipe[] {
    const existing = this.getFavorites();
    const alreadyExists = existing.some(
      (item) =>
        item.id === recipe.id ||
        item.name.toLowerCase() === recipe.name.toLowerCase()
    );

    if (alreadyExists) {
      return existing;
    }

    const updated: Recipe[] = [
      { ...recipe, savedAt: new Date().toISOString() },
      ...existing,
    ];
    this.persistFavorites(updated);
    return updated;
  }

  removeFavorite(recipeIdOrName: string): Recipe[] {
    const existing = this.getFavorites();
    const normalized = recipeIdOrName.toLowerCase();
    const updated = existing.filter(
      (item) =>
        item.id !== recipeIdOrName &&
        item.name.toLowerCase() !== normalized
    );
    this.persistFavorites(updated);
    return updated;
  }

  isFavorite(recipeName: string): boolean {
    const normalized = recipeName.toLowerCase();
    return this.getFavorites().some(
      (item) => item.name.toLowerCase() === normalized
    );
  }

  getBasicPantry(): BasicPantryItem[] {
    try {
      const raw = window.localStorage.getItem(PANTRY_STORAGE_KEY);
      if (!raw) return DEFAULT_BASIC_PANTRY;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return DEFAULT_BASIC_PANTRY;
      }
      return parsed as BasicPantryItem[];
    } catch {
      return DEFAULT_BASIC_PANTRY;
    }
  }

  saveBasicPantry(items: BasicPantryItem[]): void {
    try {
      window.localStorage.setItem(PANTRY_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota issues silently
    }
  }

  private persistFavorites(items: Recipe[]): void {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota issues silently
    }
  }
}

export const recipeRepository: IRecipeRepository = new LocalRecipeRepository();
