import { useState } from 'react';
import {
  AlertCircle,
  ChefHat,
  RefreshCw,
  UtensilsCrossed,
} from 'lucide-react';
import type { Recipe } from '../types/recipe';
import { RecipeCard } from './RecipeCard';

interface RecipeResultsPanelProps {
  recipes: Recipe[];
  usedIngredients: string[];
  activeCategory: string;
  activeServings: number;
  isLoading: boolean;
  errorMessage: string | null;
  favoriteNames: Set<string>;
  onRegenerate: () => void;
  onRetry: () => void;
  onQuickStart: () => void;
  onViewDetail: (recipe: Recipe) => void;
  onToggleFavorite: (recipe: Recipe) => void;
}

export function RecipeResultsPanel({
  recipes,
  usedIngredients,
  activeCategory,
  activeServings,
  isLoading,
  errorMessage,
  favoriteNames,
  onRegenerate,
  onRetry,
  onQuickStart,
  onViewDetail,
  onToggleFavorite,
}: RecipeResultsPanelProps) {
  const [imageFailed, setImageFailed] = useState(false);

  if (isLoading) {
    return (
      <section
        aria-label="Memproses Rekomendasi Resep"
        aria-busy="true"
        className="space-y-4"
      >
        <div className="bg-white border border-[#E4D9CE] rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#24160E]">
              AI Sedang Menganalisis Bahan Dapur Anda...
            </p>
            <p className="text-xs text-[#734B2D]">
              Menyusun 5 ide resep kekinian, takaran porsi, dan daftar bahan yang belum tersedia.
            </p>
          </div>
          <RefreshCw
            className="w-5 h-5 text-[#5C3A21] animate-spin shrink-0"
            aria-hidden="true"
          />
        </div>

        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="bg-white border border-[#E4D9CE] rounded-xl p-6 space-y-4 animate-pulse"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="h-5 bg-[#EDE4DC] rounded w-2/3" />
                <div className="h-3.5 bg-[#F5F0EB] rounded w-1/2" />
              </div>
              <div className="h-8 w-20 bg-[#F5F0EB] rounded-lg" />
            </div>
            <div className="space-y-2">
              <div className="h-3.5 bg-[#F5F0EB] rounded w-full" />
              <div className="h-3.5 bg-[#F5F0EB] rounded w-5/6" />
            </div>
            <div className="pt-3 border-t border-[#F3ECE5] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="h-20 bg-[#FCFAF8] rounded-lg border border-[#F3ECE5]" />
              <div className="h-20 bg-[#FCFAF8] rounded-lg border border-[#F3ECE5]" />
            </div>
          </div>
        ))}
      </section>
    );
  }

  if (errorMessage) {
    return (
      <section
        aria-label="Terjadi Kesalahan"
        className="bg-white border border-[#FECACA] rounded-xl p-6 sm:p-8 space-y-4"
      >
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#FEF2F2] text-[#991B1B] shrink-0">
            <AlertCircle className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-[#24160E]">
              Gagal Memuat Rekomendasi Resep
            </h3>
            <p className="text-sm text-[#7F1D1D] leading-relaxed">
              {errorMessage}
            </p>
          </div>
        </div>
        <div className="pt-2">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        </div>
      </section>
    );
  }

  if (recipes.length === 0) {
    return (
      <section
        aria-label="Panduan Mulai"
        className="bg-white border border-[#E4D9CE] rounded-xl overflow-hidden"
      >
        {/* Editorial Culinary Image Banner */}
        <div className="relative h-52 sm:h-64 w-full bg-[#F5F0EB] overflow-hidden">
          {!imageFailed ? (
            <img
              src="/src/assets/images/kitchen_pantry_minimalist_1796269549741.jpg"
              alt="Persiapan bahan dapur segar di atas talenan kayu kenari dan linen putih"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[#F5F0EB] text-[#734B2D]">
              <UtensilsCrossed className="w-8 h-8 text-[#5C3A21]" aria-hidden="true" />
              <span className="text-sm font-semibold">Masak apa? by digihustlecorp</span>
            </div>
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#24160E]/65 via-[#24160E]/15 to-transparent"
          />
          <div className="absolute bottom-4 left-5 right-5 text-white">
            <p className="text-xs font-medium text-[#F3ECE5]">
              Siap Masak dari Bahan yang Ada
            </p>
            <h2 className="text-lg sm:text-xl font-bold leading-snug text-balance">
              Temukan 5 ide masakan lezat dalam hitungan detik
            </h2>
          </div>
        </div>

        {/* How it works */}
        <div className="p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <span className="font-mono text-xs font-semibold text-[#8B6142]">
                01. Input Bahan
              </span>
              <h3 className="text-sm font-bold text-[#24160E]">
                Tulis Isi Kulkas
              </h3>
              <p className="text-xs text-[#734B2D] leading-relaxed">
                Masukkan bahan seadanya seperti telur, tahu, ayam, atau sayuran sisa kemarin.
              </p>
            </div>
            <div className="space-y-1.5">
              <span className="font-mono text-xs font-semibold text-[#8B6142]">
                02. Analisis Jujur
              </span>
              <h3 className="text-sm font-bold text-[#24160E]">
                Prioritas Bahan Anda
              </h3>
              <p className="text-xs text-[#734B2D] leading-relaxed">
                AI memisahkan bahan yang Anda miliki, bumbu dasar, dan bahan yang belum tersedia.
              </p>
            </div>
            <div className="space-y-1.5">
              <span className="font-mono text-xs font-semibold text-[#8B6142]">
                03. Siap Eksekusi
              </span>
              <h3 className="text-sm font-bold text-[#24160E]">
                Simpan atau Unduh PDF
              </h3>
              <p className="text-xs text-[#734B2D] leading-relaxed">
                Ikuti langkah memasak interaktif, salin resep, favoritkan, atau unduh PDF.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E4D9CE] flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#734B2D]">
              Belum tahu mau coba dari mana? Gunakan contoh bahan populer untuk mencoba sekarang.
            </p>
            <button
              type="button"
              onClick={onQuickStart}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#5C3A21] bg-[#F5F0EB] hover:bg-[#EDE4DC] border border-[#DECBB8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <ChefHat className="w-4 h-4" aria-hidden="true" />
              <span>Coba Contoh Bahan</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Hasil Rekomendasi Resep" className="space-y-4">
      {/* Results Toolbar */}
      <div className="bg-white border border-[#E4D9CE] rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-[#24160E] tabular-nums">
            {recipes.length} Rekomendasi Resep Pilihan
          </h2>
          <p className="text-xs text-[#734B2D] truncate">
            {activeCategory} · {activeServings} Orang · Bahan: {usedIngredients.join(', ')}
          </p>
        </div>

        <button
          type="button"
          onClick={onRegenerate}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-[#5C3A21] bg-[#F5F0EB] hover:bg-[#EDE4DC] border border-[#DECBB8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>Buat Rekomendasi Ulang</span>
        </button>
      </div>

      {/* Recipe Cards List */}
      <div className="space-y-4">
        {recipes.map((recipe, idx) => (
          <RecipeCard
            key={recipe.id}
            recipe={recipe}
            index={idx}
            isFavorite={favoriteNames.has(recipe.name.toLowerCase())}
            onViewDetail={onViewDetail}
            onToggleFavorite={onToggleFavorite}
          />
        ))}
      </div>
    </section>
  );
}
