import { useMemo, useState } from 'react';
import { ArrowLeft, Heart, Search } from 'lucide-react';
import type { Recipe } from '../types/recipe';
import { RecipeCard } from './RecipeCard';

interface FavoritesPanelProps {
  favorites: Recipe[];
  onViewDetail: (recipe: Recipe) => void;
  onToggleFavorite: (recipe: Recipe) => void;
  onBackToGenerator: () => void;
}

export function FavoritesPanel({
  favorites,
  onViewDetail,
  onToggleFavorite,
  onBackToGenerator,
}: FavoritesPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredFavorites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return favorites;
    return favorites.filter(
      (recipe) =>
        recipe.name.toLowerCase().includes(q) ||
        recipe.description.toLowerCase().includes(q) ||
        recipe.ingredients.some((ing) => ing.name.toLowerCase().includes(q))
    );
  }, [favorites, searchQuery]);

  const favoriteNames = useMemo(
    () => new Set(favorites.map((item) => item.name.toLowerCase())),
    [favorites]
  );

  return (
    <section aria-label="Daftar Resep Favorit" className="space-y-6">
      <div className="bg-white border border-[#E4D9CE] rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-bold text-[#24160E] tabular-nums">
            Resep Favorit Tersimpan ({favorites.length})
          </h2>
          <p className="text-sm text-[#734B2D]">
            Kumpulan resep pilihan Anda yang siap dimasak kapan saja atau diunduh ke PDF.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {favorites.length > 0 && (
            <div className="relative flex-1 sm:w-64">
              <Search
                className="w-4 h-4 text-[#8B6142] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari resep atau bahan..."
                aria-label="Cari resep favorit"
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-[#FCFAF8] border border-[#CBBBA9] rounded-lg text-[#24160E] placeholder:text-[#A98467] focus:outline-none focus:ring-2 focus:ring-[#5C3A21]"
              />
            </div>
          )}
          <button
            type="button"
            onClick={onBackToGenerator}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-[#5C3A21] bg-[#F5F0EB] hover:bg-[#EDE4DC] border border-[#DECBB8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Kembali</span>
          </button>
        </div>
      </div>

      {favorites.length === 0 ? (
        <div className="bg-white border border-[#E4D9CE] rounded-xl p-8 sm:p-12 text-center space-y-4">
          <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#F5F0EB] text-[#5C3A21] mx-auto">
            <Heart className="w-6 h-6" aria-hidden="true" />
          </span>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-base font-bold text-[#24160E]">
              Belum Ada Resep Favorit
            </h3>
            <p className="text-sm text-[#734B2D] leading-relaxed">
              Tekan tombol Favorit pada hasil rekomendasi resep untuk menyimpannya di sini.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToGenerator}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] rounded-lg transition-colors cursor-pointer"
          >
            <span>Cari Ide Resep Sekarang</span>
          </button>
        </div>
      ) : filteredFavorites.length === 0 ? (
        <div className="bg-white border border-[#E4D9CE] rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-[#24160E]">
            Tidak ditemukan resep yang cocok dengan "{searchQuery}"
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-xs font-semibold text-[#5C3A21] underline cursor-pointer"
          >
            Tampilkan semua favorit
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredFavorites.map((recipe, idx) => (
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
      )}
    </section>
  );
}
