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

export interface CustomerQuotaInfo {
  used: number;
  limit: number;
  remaining: number;
}

export interface RecipeGenerationResult {
  recipes: GeneratedRecipe[];
  usedIngredients: string[];
  assumedPantry: string[];
  category: string;
  servings: number;
  generatedAt: string;
  quota?: CustomerQuotaInfo;
}

export type CustomerAccessStatus = 'pending' | 'active' | 'expired' | 'suspended';

export interface CustomerRecord {
  uid: string;
  nama: string;
  email: string;
  status: CustomerAccessStatus;
  effectiveStatus: CustomerAccessStatus;
  activationDate: string | null;
  expiryDate: string | null;
  aiQuotaLimit: number;
  aiUsageCount: number;
  remainingDays: number | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export type AdminActionType =
  | 'activate_90_days'
  | 'suspend'
  | 'reactivate'
  | 'update_quota';

export interface AdminManagePayload {
  uid: string;
  action: AdminActionType;
  aiQuotaLimit?: number;
}
