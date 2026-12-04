import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AlertCircle, Loader2 } from 'lucide-react';
import { auth } from './firebase';
import { Header, type ActiveView } from './components/Header';
import { IngredientPanel } from './components/IngredientPanel';
import { RecipeResultsPanel } from './components/RecipeResultsPanel';
import { RecipeDetailModal } from './components/RecipeDetailModal';
import { FavoritesPanel } from './components/FavoritesPanel';
import { PantryAssumptionsModal } from './components/PantryAssumptionsModal';
import { AuthPanel } from './components/AuthPanel';
import { SubscriptionStatusBanner } from './components/SubscriptionStatusBanner';
import { AdminDashboard } from './components/AdminDashboard';
import { Footer } from './components/Footer';
import { fetchAccountMe } from './services/accountApi';
import {
  deleteCloudFavorite,
  ensureCustomerProfile,
  fetchCloudFavorites,
  saveCloudFavorite,
} from './services/customerFirestore';
import { generateRecipes, RecipeApiError } from './services/recipeApi';
import { recipeRepository } from './services/storageRepository';
import type { AccountMeResponse } from './types/account';
import {
  DEFAULT_BASIC_PANTRY,
  EXAMPLE_PRESETS,
  type BasicPantryItem,
  type ExamplePreset,
  type FoodCategory,
  type Recipe,
} from './types/recipe';

function getInitialViewFromLocation(): ActiveView {
  if (typeof window !== 'undefined' && window.location.pathname === '/admin') {
    return 'admin';
  }
  return 'generator';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accountMe, setAccountMe] = useState<AccountMeResponse | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>(getInitialViewFromLocation);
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

  const syncAccountAndFavorites = useCallback(async (user: User) => {
    setAccountLoading(true);
    setAccountError(null);
    try {
      await ensureCustomerProfile(user);
      const token = await user.getIdToken(true);
      const me = await fetchAccountMe(token);
      setAccountMe(me);

      try {
        const cloudFavs = await fetchCloudFavorites(user.uid);
        if (cloudFavs.length > 0) {
          setFavorites(cloudFavs);
        }
      } catch {
        // Fallback to local favorites if cloud read unavailable
      }
    } catch (err) {
      setAccountError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat status langganan akun Anda.'
      );
    } finally {
      setAccountLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void syncAccountAndFavorites(user);
      } else {
        setAccountMe(null);
        setAccountError(null);
        setRecipes([]);
      }
    });
    return () => {
      unsubscribe();
      abortControllerRef.current?.abort();
    };
  }, [syncAccountAndFavorites]);

  const navigateTo = useCallback((view: ActiveView) => {
    setActiveView(view);
    if (typeof window !== 'undefined') {
      const targetPath = view === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveView(getInitialViewFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSignOut = useCallback(async () => {
    abortControllerRef.current?.abort();
    await signOut(auth);
    setAccountMe(null);
    setRecipes([]);
    setApiError(null);
    navigateTo('generator');
  }, [navigateTo]);

  const favoriteNames = useMemo(
    () => new Set(favorites.map((item) => item.name.toLowerCase())),
    [favorites]
  );

  const aiAccessBlockedReason = useMemo(() => {
    if (!firebaseUser) {
      return 'Silakan masuk ke akun Anda terlebih dahulu.';
    }
    if (accountLoading && !accountMe) {
      return 'Sedang memeriksa status langganan akun Anda...';
    }
    const cust = accountMe?.customer;
    if (!cust) {
      return 'Profil akun belum siap. Klik "Perbarui Status" di atas.';
    }
    if (cust.effectiveStatus === 'pending') {
      return 'Akun berstatus Pending. Hubungi admin setelah pembayaran diverifikasi untuk mengaktifkan akses 90 hari.';
    }
    if (cust.effectiveStatus === 'expired') {
      return 'Masa aktif 90 hari Anda telah berakhir (Expired). Hubungi admin untuk memperpanjang.';
    }
    if (cust.effectiveStatus === 'suspended') {
      return 'Akun Anda sedang ditangguhkan (Suspended) oleh admin.';
    }
    if (cust.aiUsageCount >= cust.aiQuotaLimit) {
      return `Kuota penggunaan Chef AI Anda sudah habis (${cust.aiUsageCount}/${cust.aiQuotaLimit}). Hubungi admin untuk penambahan kuota.`;
    }
    return null;
  }, [firebaseUser, accountLoading, accountMe]);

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
      if (!firebaseUser) {
        setApiError('Silakan masuk ke akun Anda terlebih dahulu.');
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setValidationError(null);
      setApiError(null);
      setIsLoading(true);
      navigateTo('generator');

      const enabledPantry = basicPantry
        .filter((item) => item.enabled)
        .map((item) => item.label);

      try {
        const idToken = await firebaseUser.getIdToken();
        const result = await generateRecipes(
          {
            ingredients: targetIngredients,
            category: targetCategory,
            servings: targetServings,
            basicPantry: enabledPantry,
            excludeRecipeNames,
          },
          idToken,
          controller.signal
        );

        setRecipes(result.recipes);
        setUsedIngredients(result.usedIngredients);
        setActiveCategory(result.category);
        setActiveServings(result.servings);

        if (result.quota) {
          setAccountMe((prev) =>
            prev && prev.customer
              ? {
                  ...prev,
                  customer: {
                    ...prev.customer,
                    aiUsageCount: result.quota!.used,
                    aiQuotaLimit: result.quota!.limit,
                  },
                }
              : prev
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof RecipeApiError
            ? err.message
            : 'Terjadi gangguan jaringan saat menghubungi server. Silakan coba lagi.';
        setApiError(message);

        if (
          err instanceof RecipeApiError &&
          (err.status === 401 || err.status === 403 || err.status === 429)
        ) {
          void syncAccountAndFavorites(firebaseUser);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [firebaseUser, basicPantry, navigateTo, syncAccountAndFavorites]
  );

  const handleSearchRecipes = useCallback(() => {
    if (aiAccessBlockedReason) {
      setValidationError(aiAccessBlockedReason);
      return;
    }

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
  }, [
    aiAccessBlockedReason,
    pendingInput,
    ingredients,
    category,
    servings,
    executeGeneration,
  ]);

  const handleSelectPreset = useCallback((preset: ExamplePreset) => {
    setValidationError(null);
    setPendingInput('');
    setIngredients(preset.ingredients);
    setCategory(preset.category);
  }, []);

  const handleQuickStart = useCallback(() => {
    if (aiAccessBlockedReason) {
      setApiError(aiAccessBlockedReason);
      return;
    }
    const starter = EXAMPLE_PRESETS[0];
    setIngredients(starter.ingredients);
    setCategory(starter.category);
    setPendingInput('');
    void executeGeneration(starter.ingredients, starter.category, servings);
  }, [aiAccessBlockedReason, servings, executeGeneration]);

  const handleRegenerate = useCallback(() => {
    const targetIngredients =
      usedIngredients.length > 0 ? usedIngredients : ingredients;
    if (targetIngredients.length === 0) return;

    const excludeNames = recipes.map((r) => r.name);
    void executeGeneration(targetIngredients, category, servings, excludeNames);
  }, [usedIngredients, ingredients, recipes, category, servings, executeGeneration]);

  const handleToggleFavorite = useCallback(
    (recipe: Recipe) => {
      const exists = favorites.some(
        (item) => item.name.toLowerCase() === recipe.name.toLowerCase()
      );
      const matchingItem = favorites.find(
        (item) => item.name.toLowerCase() === recipe.name.toLowerCase()
      );

      if (exists) {
        const updated = recipeRepository.removeFavorite(recipe.name);
        setFavorites(updated);
        if (firebaseUser && matchingItem) {
          void deleteCloudFavorite(firebaseUser.uid, matchingItem.id).catch(() => {});
        }
      } else {
        const withSavedAt = { ...recipe, savedAt: new Date().toISOString() };
        const updated = recipeRepository.saveFavorite(withSavedAt);
        setFavorites(updated);
        if (firebaseUser) {
          void saveCloudFavorite(firebaseUser.uid, withSavedAt).catch(() => {});
        }
      }
    },
    [favorites, firebaseUser]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FCFAF8] text-[#24160E]">
      <Header
        activeView={activeView}
        favoritesCount={favorites.length}
        isAuthenticated={Boolean(firebaseUser)}
        isAdmin={Boolean(accountMe?.isAdmin)}
        onNavigate={navigateTo}
        onOpenPantryModal={() => setPantryModalOpen(true)}
        onSignOut={() => void handleSignOut()}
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

        {!authReady ? (
          <div className="bg-white border border-[#E4D9CE] rounded-xl p-12 flex items-center justify-center gap-3 text-sm text-[#734B2D]">
            <Loader2 className="w-5 h-5 animate-spin text-[#5C3A21]" aria-hidden="true" />
            <span>Menyiapkan sesi akun Anda...</span>
          </div>
        ) : !firebaseUser ? (
          <AuthPanel
            onAuthSuccess={() => {
              if (auth.currentUser) {
                void syncAccountAndFavorites(auth.currentUser);
              }
            }}
          />
        ) : (
          <>
            {accountError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-3 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{accountError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void syncAccountAndFavorites(firebaseUser)}
                  className="text-xs font-semibold underline shrink-0 cursor-pointer"
                >
                  Coba Muat Ulang
                </button>
              </div>
            )}

            {accountMe && (
              <SubscriptionStatusBanner
                accountMe={accountMe}
                isRefreshing={accountLoading}
                onRefreshStatus={() => void syncAccountAndFavorites(firebaseUser)}
                onOpenAdmin={() => navigateTo('admin')}
              />
            )}

            {activeView === 'admin' ? (
              accountMe?.isAdmin ? (
                <AdminDashboard
                  onBackToGenerator={() => navigateTo('generator')}
                  onCustomerUpdated={() => void syncAccountAndFavorites(firebaseUser)}
                />
              ) : (
                <div className="bg-white border border-[#FECACA] rounded-xl p-8 text-center space-y-3">
                  <h2 className="text-base font-bold text-[#24160E]">
                    Akses Halaman Admin Ditolak
                  </h2>
                  <p className="text-sm text-[#734B2D]">
                    Hanya akun admin terverifikasi yang dikonfigurasi di server yang dapat membuka halaman ini.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateTo('generator')}
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] rounded-lg cursor-pointer"
                  >
                    Kembali ke Generator Resep
                  </button>
                </div>
              )
            ) : activeView === 'generator' ? (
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
                    aiAccessBlockedReason={aiAccessBlockedReason}
                    onPendingInputChange={(val) => {
                      setPendingInput(val);
                      if (validationError) setValidationError(null);
                    }}
                    onAddIngredients={addIngredients}
                    onRemoveIngredient={removeIngredient}
                    onClearIngredients={() => setIngredients([])}
                    onResetAll={clearAll}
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
                onBackToGenerator={() => navigateTo('generator')}
              />
            )}
          </>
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
