export type IngredientSource = 'dimiliki' | 'bumbu_dasar' | 'belum_tersedia';

export type RecipeDifficulty = 'Mudah' | 'Sedang' | 'Sulit';

export interface RecipeIngredient {
  name: string;
  amount: string;
  source: IngredientSource;
}

export interface Recipe {
  id: string;
  name: string;
  description: string;
  estimatedTime: string;
  estimatedCost?: string;
  difficulty: RecipeDifficulty;
  servings: number;
  ingredients: RecipeIngredient[];
  missingIngredients: string[];
  steps: string[];
  cookingTips: string;
  savedAt?: string;
}

export type FoodCategory =
  | 'Semua Kategori'
  | 'Masakan Harian'
  | 'Sarapan Cepat'
  | 'Makan Siang & Malam'
  | 'Tumisan'
  | 'Berkuah & Sup'
  | 'Camilan & Gorengan'
  | 'Diet & Sehat'
  | 'Anak Kost & Hemat';

export const FOOD_CATEGORIES: FoodCategory[] = [
  'Semua Kategori',
  'Masakan Harian',
  'Sarapan Cepat',
  'Makan Siang & Malam',
  'Tumisan',
  'Berkuah & Sup',
  'Camilan & Gorengan',
  'Diet & Sehat',
  'Anak Kost & Hemat',
];

export interface ServingOption {
  label: string;
  value: number;
}

export const SERVING_OPTIONS: ServingOption[] = [
  { label: '1 Orang', value: 1 },
  { label: '2 Orang', value: 2 },
  { label: '3–4 Orang', value: 4 },
  { label: '5+ Orang', value: 6 },
];

export interface BasicPantryItem {
  id: string;
  label: string;
  enabled: boolean;
}

export const DEFAULT_BASIC_PANTRY: BasicPantryItem[] = [
  { id: 'garam', label: 'Garam', enabled: true },
  { id: 'gula', label: 'Gula pasir', enabled: true },
  { id: 'minyak', label: 'Minyak goreng', enabled: true },
  { id: 'air', label: 'Air', enabled: true },
  { id: 'kecap', label: 'Kecap manis', enabled: true },
  { id: 'lada', label: 'Merica / lada bubuk', enabled: true },
  { id: 'kaldu', label: 'Kaldu bubuk', enabled: true },
];

export interface ExamplePreset {
  id: string;
  title: string;
  ingredients: string[];
  category: FoodCategory;
}

export const EXAMPLE_PRESETS: ExamplePreset[] = [
  {
    id: 'harian-telur',
    title: 'Telur, Tahu & Bawang',
    ingredients: ['Telur ayam', 'Tahu putih', 'Bawang merah', 'Bawang putih', 'Daun bawang'],
    category: 'Masakan Harian',
  },
  {
    id: 'ayam-tumis',
    title: 'Ayam Fillet & Sayuran',
    ingredients: ['Ayam fillet', 'Wortel', 'Buncis', 'Bawang putih', 'Saus tiram'],
    category: 'Tumisan',
  },
  {
    id: 'kost-hemat',
    title: 'Tempe, Kangkung & Cabai',
    ingredients: ['Tempe', 'Kangkung', 'Cabai rawit', 'Bawang merah', 'Tomat'],
    category: 'Anak Kost & Hemat',
  },
  {
    id: 'sarapan-praktis',
    title: 'Nasi, Sosis & Jagung',
    ingredients: ['Nasi putih', 'Sosis sapi', 'Telur ayam', 'Jagung manis', 'Mentega'],
    category: 'Sarapan Cepat',
  },
];

export interface RecipeGenerationRequest {
  ingredients: string[];
  category: FoodCategory;
  servings: number;
  basicPantry: string[];
  excludeRecipeNames?: string[];
}

export interface RecipeGenerationResponse {
  recipes: Recipe[];
  usedIngredients: string[];
  assumedPantry: string[];
  category: string;
  servings: number;
  generatedAt: string;
  quota?: {
    used: number;
    limit: number;
    remaining: number;
  };
}
