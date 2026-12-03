export type IngredientSource = 'dimiliki' | 'bumbu_dasar' | 'belum_tersedia';

export type RecipeDifficulty = 'Mudah' | 'Sedang' | 'Sulit';

export interface RecipeIngredientItem {
  name: string;
  amount: string;
  source: IngredientSource;
}

export interface GeneratedRecipe {
  id: string;
  name: string;
  description: string;
  estimatedTime: string;
  estimatedCost?: string;
  difficulty: RecipeDifficulty;
  servings: number;
  ingredients: RecipeIngredientItem[];
  missingIngredients: string[];
  steps: string[];
  cookingTips: string;
}

export interface RecipeRequestPayload {
  ingredients: string[];
  category: string;
  servings: number;
  basicPantry: string[];
  excludeRecipeNames?: string[];
}

export interface RecipeGenerationResult {
  recipes: GeneratedRecipe[];
  usedIngredients: string[];
  assumedPantry: string[];
  category: string;
  servings: number;
  generatedAt: string;
}
