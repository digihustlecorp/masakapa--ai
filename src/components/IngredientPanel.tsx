import { useState, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  EXAMPLE_PRESETS,
  FOOD_CATEGORIES,
  SERVING_OPTIONS,
  type BasicPantryItem,
  type ExamplePreset,
  type FoodCategory,
} from '../types/recipe';

interface IngredientPanelProps {
  ingredients: string[];
  pendingInput: string;
  category: FoodCategory;
  servings: number;
  basicPantry: BasicPantryItem[];
  isLoading: boolean;
  validationError: string | null;
  aiAccessBlockedReason?: string | null;
  onPendingInputChange: (value: string) => void;
  onAddIngredients: (items: string[]) => void;
  onRemoveIngredient: (index: number) => void;
  onClearIngredients: () => void;
  onResetAll: () => void;
  onSelectPreset: (preset: ExamplePreset) => void;
  onCategoryChange: (category: FoodCategory) => void;
  onServingsChange: (servings: number) => void;
  onTogglePantryItem: (id: string) => void;
  onResetPantryDefaults: () => void;
  onSubmit: () => void;
}

export function IngredientPanel({
  ingredients,
  pendingInput,
  category,
  servings,
  basicPantry,
  isLoading,
  validationError,
  aiAccessBlockedReason,
  onPendingInputChange,
  onAddIngredients,
  onRemoveIngredient,
  onClearIngredients,
  onResetAll,
  onSelectPreset,
  onCategoryChange,
  onServingsChange,
  onTogglePantryItem,
  onResetPantryDefaults,
  onSubmit,
}: IngredientPanelProps) {
  const [pantryExpanded, setPantryExpanded] = useState(false);

  const commitPendingInput = () => {
    const raw = pendingInput.trim();
    if (!raw) return;
    const splitItems = raw
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (splitItems.length > 0) {
      onAddIngredients(splitItems);
      onPendingInputChange('');
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (pendingInput.trim()) {
        commitPendingInput();
      } else if (ingredients.length > 0 && !isLoading) {
        onSubmit();
      }
    } else if (e.key === ',') {
      e.preventDefault();
      commitPendingInput();
    }
  };

  const enabledPantryCount = basicPantry.filter((item) => item.enabled).length;

  return (
    <section
      aria-label="Panel Input Bahan Makanan"
      className="bg-white border border-[#E4D9CE] rounded-xl p-5 sm:p-6 space-y-6"
    >
      {/* Section Header */}
      <div className="border-b border-[#E4D9CE] pb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#24160E]">
            Bahan di Kulkas & Dapur Anda
          </h2>
          <p className="mt-1 text-sm text-[#734B2D]">
            Masukkan bahan yang tersedia agar AI merekomendasikan masakan yang paling pas.
          </p>
        </div>
        {(ingredients.length > 0 || pendingInput.trim().length > 0) && (
          <button
            type="button"
            onClick={onResetAll}
            disabled={isLoading}
            className="px-2.5 py-1.5 text-xs font-semibold text-[#5C3A21] bg-[#F5F0EB] hover:bg-[#EDE4DC] border border-[#DECBB8] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            Reset Bahan
          </button>
        )}
      </div>

      {/* Ingredient Input Box */}
      <div className="space-y-3">
        <label
          htmlFor="ingredient-input"
          className="block text-sm font-semibold text-[#24160E]"
        >
          Daftar Bahan Makanan
        </label>

        <div className="flex gap-2">
          <input
            id="ingredient-input"
            type="text"
            value={pendingInput}
            onChange={(e) => onPendingInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ketik bahan, misal: telur, tahu, bawang merah"
            disabled={isLoading}
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 text-sm bg-[#FCFAF8] border border-[#CBBBA9] rounded-lg text-[#24160E] placeholder:text-[#A98467] focus:outline-none focus:ring-2 focus:ring-[#5C3A21] focus:border-[#5C3A21] transition-shadow"
          />
          <button
            type="button"
            onClick={commitPendingInput}
            disabled={isLoading || !pendingInput.trim()}
            aria-label="Tambah bahan"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg border border-[#CBBBA9] bg-[#F5F0EB] text-[#24160E] hover:bg-[#EDE4DC] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Tambah</span>
          </button>
        </div>

        <p className="text-xs text-[#8B6142]">
          Tekan <span className="font-mono font-medium text-[#5C3A21]">Enter</span> atau pisahkan dengan koma (,) untuk menambahkan beberapa bahan sekaligus.
        </p>

        {/* Active Ingredient List */}
        {ingredients.length > 0 && (
          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#5C3A21] tabular-nums">
                {ingredients.length} bahan dimasukkan
              </span>
              <button
                type="button"
                onClick={onClearIngredients}
                className="text-[#8B6142] hover:text-[#24160E] underline underline-offset-2 cursor-pointer"
              >
                Hapus semua
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ingredients.map((item, idx) => (
                <span
                  key={`${item}-${idx}`}
                  className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1.5 text-xs sm:text-sm font-medium bg-[#F5F0EB] text-[#24160E] border border-[#DECBB8] rounded-lg"
                >
                  <span>{item}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveIngredient(idx)}
                    aria-label={`Hapus ${item}`}
                    className="p-0.5 rounded hover:bg-[#DECBB8] text-[#734B2D] hover:text-[#24160E] transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Quick Example Presets */}
        <div className="pt-2 space-y-2">
          <span className="block text-xs font-semibold text-[#734B2D]">
            Contoh bahan cepat:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXAMPLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                disabled={isLoading}
                className="text-left px-3 py-2 text-xs rounded-lg border border-[#E4D9CE] bg-[#FCFAF8] hover:bg-[#F5F0EB] hover:border-[#CBBBA9] transition-colors cursor-pointer disabled:opacity-60"
              >
                <span className="block font-semibold text-[#24160E] truncate">
                  {preset.title}
                </span>
                <span className="block text-[#8B6142] truncate mt-0.5">
                  {preset.ingredients.slice(0, 3).join(', ')}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Category Selection */}
      <div className="space-y-2.5 pt-2 border-t border-[#E4D9CE]">
        <label
          htmlFor="food-category"
          className="block text-sm font-semibold text-[#24160E]"
        >
          Kategori Makanan
        </label>
        <select
          id="food-category"
          value={category}
          onChange={(e) => onCategoryChange(e.target.value as FoodCategory)}
          disabled={isLoading}
          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-[#FCFAF8] border border-[#CBBBA9] rounded-lg text-[#24160E] focus:outline-none focus:ring-2 focus:ring-[#5C3A21] focus:border-[#5C3A21] cursor-pointer"
        >
          {FOOD_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Number of People (Servings) */}
      <div className="space-y-2.5">
        <span className="block text-sm font-semibold text-[#24160E]">
          Jumlah Porsi (Orang)
        </span>
        <div
          role="radiogroup"
          aria-label="Pilih jumlah orang"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          {SERVING_OPTIONS.map((opt) => {
            const isActive = servings === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => onServingsChange(opt.value)}
                disabled={isLoading}
                className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                  isActive
                    ? 'bg-[#5C3A21] text-white border-[#5C3A21]'
                    : 'bg-[#FCFAF8] text-[#4D3120] border-[#E4D9CE] hover:bg-[#F5F0EB] hover:border-[#CBBBA9]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Basic Pantry Assumptions Notice & Interactive Customizer */}
      <div className="bg-[#F5F0EB]/80 border border-[#E4D9CE] rounded-xl p-4 space-y-3">
        <div className="flex items-start gap-2.5">
          <Info
            className="w-4.5 h-4.5 text-[#5C3A21] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1 text-xs leading-relaxed text-[#4D3120]">
            <p className="font-semibold text-[#24160E]">
              Informasi Asumsi Bumbu Dasar
            </p>
            <p>
              Aplikasi mengasumsikan dapur Anda sudah memiliki bumbu dasar
              seperti <span className="font-medium">garam, gula, minyak goreng, air, dan kecap manis</span>.
              Apakah asumsi ini tidak sesuai dengan dapur Anda?
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs font-medium text-[#734B2D] tabular-nums">
            {enabledPantryCount} dari {basicPantry.length} bumbu dasar aktif
          </span>
          <button
            type="button"
            onClick={() => setPantryExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#5C3A21] hover:text-[#24160E] underline underline-offset-2 cursor-pointer"
          >
            <span>{pantryExpanded ? 'Tutup Penyesuaian' : 'Sesuaikan Bumbu Dasar'}</span>
            {pantryExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {pantryExpanded && (
          <div className="pt-3 border-t border-[#DECBB8] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#5C3A21]">
                Hilangkan centang jika bahan sedang habis di dapur:
              </span>
              <button
                type="button"
                onClick={onResetPantryDefaults}
                className="text-xs font-medium text-[#734B2D] hover:text-[#24160E] underline cursor-pointer"
              >
                Aktifkan semua
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {basicPantry.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTogglePantryItem(item.id)}
                  aria-pressed={item.enabled}
                  className={`flex items-center gap-2 px-2.5 py-2 text-xs rounded-lg border text-left transition-colors cursor-pointer ${
                    item.enabled
                      ? 'bg-white border-[#CBBBA9] text-[#24160E]'
                      : 'bg-[#FCFAF8] border-[#E4D9CE] text-[#8B6142] line-through'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                      item.enabled
                        ? 'bg-[#5C3A21] border-[#5C3A21] text-white'
                        : 'bg-white border-[#CBBBA9]'
                    }`}
                  >
                    {item.enabled && <Check className="w-3 h-3" aria-hidden="true" />}
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Validation Error Alert */}
      {validationError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs sm:text-sm"
        >
          <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      )}

      {aiAccessBlockedReason && (
        <div
          role="status"
          className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-xs sm:text-sm"
        >
          <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{aiAccessBlockedReason}</span>
        </div>
      )}

      {/* Primary Submit CTA */}
      <button
        type="button"
        onClick={onSubmit}
        disabled={isLoading || Boolean(aiAccessBlockedReason)}
        className="w-full min-h-[48px] px-5 py-3 inline-flex items-center justify-center gap-2.5 text-sm sm:text-base font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] active:bg-[#362216] disabled:bg-[#A98467] disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4.5 h-4.5 animate-spin" aria-hidden="true" />
            <span>Sedang Meracik 5 Resep...</span>
          </>
        ) : (
          <>
            <Search className="w-4.5 h-4.5" aria-hidden="true" />
            <span>Cari Ide Resep</span>
          </>
        )}
      </button>
    </section>
  );
}
