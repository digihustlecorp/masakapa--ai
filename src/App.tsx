import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header, type ActiveView } from './components/Header';
import { IngredientPanel } from './components/IngredientPanel';
import { RecipeResultsPanel } from './components/RecipeResultsPanel';
import { RecipeDetailModal } from './components/RecipeDetailModal';
import { FavoritesPanel } from './components/FavoritesPanel';
import { PantryAssumptionsModal } from './components/PantryAssumptionsModal';
import { Footer } from './components/Footer';
import { generateRecipes, RecipeApiError } from './services/recipeApi';
import { recipeRepository } from './services/storageRepository';
import {
  DEFAULT_BASIC_PANTRY,
  EXAMPLE_PRESETS,
  type BasicPantryItem,
  type ExamplePreset,
  type FoodCategory,
  type Recipe,
} from './types/recipe';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('generator');
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [pendingInput, setPendingInput] = useState('');
  const [category, setCategory] = useState<FoodCategory>('Semua Kategori');
  const [servings, setServings] = useState<number>(2);
  const [basicPantry, setBasicPantry] = useState<BasicPantryItem[]>(() =>
    recipeRepository.getBasicPantry()
  );

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [usedIngredients, setUsedIngredients] = useState<string[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('Semua Kategori');
  const [activeServings, setActiveServings] = useState<number>(2);
  const [isLoading, setIsLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<Recipe[]>(() =>
    recipeRepository.getFavorites()
  );
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [pantryModalOpen, setPantryModalOpen] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const favoriteNames = useMemo(
    () => new Set(favorites.map((item) => item.name.toLowerCase())),
    [favorites]
  );

  const addIngredients = useCallback((newItems: string[]) => {
    setValidationError(null);
    setIngredients((prev) => {
      const existingLower = new Set(prev.map((item) => item.toLowerCase()));
      const additions: string[] = [];
      for (const raw of newItems) {
        const clean = raw.trim();
        if (!clean) continue;
        const lower = clean.toLowerCase();
        if (!existingLower.has(lower)) {
          existingLower.add(lower);
          additions.push(clean);
        }
      }
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
  }, []);

  const removeIngredient = useCallback((index: number) => {
    setIngredients((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const clearAll = useCallback(() => {
    abortControllerRef.current?.abort();
    setIngredients([]);
    setPendingInput('');
    setRecipes([]);
    setUsedIngredients([]);
    setValidationError(null);
    setApiError(null);
    setIsLoading(false);
  }, []);

  const handleTogglePantryItem = useCallback((id: string) => {
    setBasicPantry((prev) => {
      const updated = prev.map((item) =>
        item.id === id ? { ...item, enabled: !item.enabled } : item
      );
      recipeRepository.saveBasicPantry(updated);
      return updated;
    });
  }, []);

  const handleResetPantryDefaults = useCallback(() => {
    const reset = DEFAULT_BASIC_PANTRY.map((item) => ({ ...item, enabled: true }));
    setBasicPantry(reset);
    recipeRepository.saveBasicPantry(reset);
  }, []);

  const executeGeneration = useCallback(
    async (
      targetIngredients: string[],
      targetCategory: FoodCategory,
      targetServings: number,
      excludeRecipeNames: string[] = []
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setValidationError(null);
      setApiError(null);
      setIsLoading(true);
      setActiveView('generator');

      const enabledPantry = basicPantry
        .filter((item) => item.enabled)
        .map((item) => item.label);

      try {
        const result = await generateRecipes(
          {
            ingredients: targetIngredients,
            category: targetCategory,
            servings: targetServings,
            basicPantry: enabledPantry,
            excludeRecipeNames,
          },
          controller.signal
        );

        setRecipes(result.recipes);
        setUsedIngredients(result.usedIngredients);
        setActiveCategory(result.category);
        setActiveServings(result.servings);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof RecipeApiError
            ? err.message
            : 'Terjadi gangguan jaringan saat menghubungi server. Silakan coba lagi.';
        setApiError(message);
      } finally {
        setIsLoading(false);
      }
    },
    [basicPantry]
  );

  const handleSearchRecipes = useCallback(() => {
    const pendingSplit = pendingInput
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const existingLower = new Set(ingredients.map((item) => item.toLowerCase()));
    const mergedIngredients = [...ingredients];
    for (const item of pendingSplit) {
      if (!existingLower.has(item.toLowerCase())) {
        existingLower.add(item.toLowerCase());
        mergedIngredients.push(item);
      }
    }

    if (pendingSplit.length > 0) {
      setIngredients(mergedIngredients);
      setPendingInput('');
    }

    if (mergedIngredients.length === 0) {
      setValidationError(
        'Masukkan minimal 1 bahan makanan yang tersedia di kulkas atau dapur Anda sebelum mencari resep.'
      );
      return;
    }

    void executeGeneration(mergedIngredients, category, servings);
  }, [pendingInput, ingredients, category, servings, executeGeneration]);

  const handleSelectPreset = useCallback(
    (preset: ExamplePreset) => {
      setValidationError(null);
      setPendingInput('');
      setIngredients(preset.ingredients);
      setCategory(preset.category);
    },
    []
  );

  const handleQuickStart = useCallback(() => {
    const starter = EXAMPLE_PRESETS[0];
    setIngredients(starter.ingredients);
    setCategory(starter.category);
    setPendingInput('');
    void executeGeneration(starter.ingredients, starter.category, servings);
  }, [servings, executeGeneration]);

  const handleRegenerate = useCallback(() => {
    const targetIngredients =
      usedIngredients.length > 0 ? usedIngredients : ingredients;
    if (targetIngredients.length === 0) return;

    const excludeNames = recipes.map((r) => r.name);
    void executeGeneration(targetIngredients, category, servings, excludeNames);
  }, [usedIngredients, ingredients, recipes, category, servings, executeGeneration]);

  const handleToggleFavorite = useCallback((recipe: Recipe) => {
    setFavorites((prev) => {
      const exists = prev.some(
        (item) => item.name.toLowerCase() === recipe.name.toLowerCase()
      );
      if (exists) {
        return recipeRepository.removeFavorite(recipe.name);
      }
      return recipeRepository.saveFavorite(recipe);
    });
  }, []);

  const hasInputsOrResults =
    ingredients.length > 0 || pendingInput.trim().length > 0 || recipes.length > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#FCFAF8] text-[#24160E]">
      <Header
        activeView={activeView}
        favoritesCount={favorites.length}
        onNavigate={setActiveView}
        onOpenPantryModal={() => setPantryModalOpen(true)}
        onPrimaryAction={clearAll}
        hasInputsOrResults={hasInputsOrResults}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Workspace Identity & Tagline Banner */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-5 border-b border-[#E4D9CE]">
          <div className="space-y-1">
            <p className="text-xs font-semibold tracking-wide text-[#8B6142]">
              Masak apa? by digihustlecorp
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#24160E] text-balance">
              Membuat hari lebih tenang, karena sudah tau mau masak apa hari ini
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#734B2D] max-w-md">
            Ubah bahan yang tersisa di kulkas menjadi 5 inspirasi hidangan praktis lengkap dengan takaran, langkah, dan PDF siap cetak.
          </p>
        </div>

        {activeView === 'generator' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <div className="lg:col-span-5">
              <IngredientPanel
                ingredients={ingredients}
                pendingInput={pendingInput}
                category={category}
                servings={servings}
                basicPantry={basicPantry}
                isLoading={isLoading}
                validationError={validationError}
                onPendingInputChange={(val) => {
                  setPendingInput(val);
                  if (validationError) setValidationError(null);
                }}
                onAddIngredients={addIngredients}
                onRemoveIngredient={removeIngredient}
                onClearIngredients={() => setIngredients([])}
                onSelectPreset={handleSelectPreset}
                onCategoryChange={setCategory}
                onServingsChange={setServings}
                onTogglePantryItem={handleTogglePantryItem}
                onResetPantryDefaults={handleResetPantryDefaults}
                onSubmit={handleSearchRecipes}
              />
            </div>

            <div className="lg:col-span-7">
              <RecipeResultsPanel
                recipes={recipes}
                usedIngredients={usedIngredients}
                activeCategory={activeCategory}
                activeServings={activeServings}
                isLoading={isLoading}
                errorMessage={apiError}
                favoriteNames={favoriteNames}
                onRegenerate={handleRegenerate}
                onRetry={handleSearchRecipes}
                onQuickStart={handleQuickStart}
                onViewDetail={setSelectedRecipe}
                onToggleFavorite={handleToggleFavorite}
              />
            </div>
          </div>
        ) : (
          <FavoritesPanel
            favorites={favorites}
            onViewDetail={setSelectedRecipe}
            onToggleFavorite={handleToggleFavorite}
            onBackToGenerator={() => setActiveView('generator')}
          />
        )}
      </main>

      <Footer />

      <RecipeDetailModal
        recipe={selectedRecipe}
        isFavorite={
          selectedRecipe
            ? favoriteNames.has(selectedRecipe.name.toLowerCase())
            : false
        }
        onClose={() => setSelectedRecipe(null)}
        onToggleFavorite={handleToggleFavorite}
      />

      <PantryAssumptionsModal
        isOpen={pantryModalOpen}
        basicPantry={basicPantry}
        onClose={() => setPantryModalOpen(false)}
        onToggleItem={handleTogglePantryItem}
        onResetDefaults={handleResetPantryDefaults}
      />
    </div>
  );
}
