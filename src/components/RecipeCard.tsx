import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  Heart,
  Lightbulb,
} from 'lucide-react';
import type { Recipe } from '../types/recipe';
import { formatRecipeAsText } from '../utils/recipeFormatter';
import { downloadRecipePdf } from '../utils/pdfExporter';

interface RecipeCardProps {
  recipe: Recipe;
  index: number;
  isFavorite: boolean;
  onViewDetail: (recipe: Recipe) => void;
  onToggleFavorite: (recipe: Recipe) => void;
}

export function RecipeCard({
  recipe,
  index,
  isFavorite,
  onViewDetail,
  onToggleFavorite,
}: RecipeCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatRecipeAsText(recipe));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadPdf = () => {
    downloadRecipePdf(recipe);
  };

  const numberLabel = String(index + 1).padStart(2, '0');
  const hasMissing = recipe.missingIngredients.length > 0;

  return (
    <article className="bg-white border border-[#E4D9CE] hover:border-[#CBBBA9] rounded-xl p-5 sm:p-6 transition-colors space-y-4">
      {/* Header Row: Editorial Index + Title + Favorite Button */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <h3 className="text-lg font-bold text-[#24160E] leading-snug text-balance">
            <span className="font-mono text-sm font-semibold text-[#8B6142] mr-2 tabular-nums">
              {numberLabel}.
            </span>
            {recipe.name}
          </h3>

          {/* Zero-pill unboxed metadata */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#734B2D] tabular-nums">
            <span>Estimasi {recipe.estimatedTime}</span>
            {recipe.estimatedCost && (
              <>
                <span aria-hidden="true">·</span>
                <span>Biaya {recipe.estimatedCost}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Kesulitan {recipe.difficulty}</span>
            <span aria-hidden="true">·</span>
            <span>{recipe.servings} Porsi</span>
            <span aria-hidden="true">·</span>
            <span>{recipe.ingredients.length} Bahan</span>
            <span aria-hidden="true">·</span>
            <span>{recipe.steps.length} Langkah</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleFavorite(recipe)}
          aria-label={
            isFavorite
              ? `Hapus ${recipe.name} dari favorit`
              : `Simpan ${recipe.name} ke favorit`
          }
          aria-pressed={isFavorite}
          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
            isFavorite
              ? 'bg-[#F5F0EB] border-[#5C3A21] text-[#5C3A21]'
              : 'bg-white border-[#E4D9CE] text-[#734B2D] hover:bg-[#FCFAF8] hover:border-[#CBBBA9]'
          }`}
        >
          <Heart
            className={`w-4 h-4 ${isFavorite ? 'fill-[#5C3A21] text-[#5C3A21]' : ''}`}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">{isFavorite ? 'Tersimpan' : 'Favorit'}</span>
        </button>
      </div>

      {/* Description */}
      <p className="text-sm text-[#4D3120] leading-relaxed">
        {recipe.description}
      </p>

      {/* Ingredient Completeness & Missing Summary */}
      <div className="pt-3 border-t border-[#E4D9CE] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
        <div className="space-y-1.5">
          <p className="font-semibold text-[#24160E]">
            Bahan yang Diperlukan ({recipe.ingredients.length})
          </p>
          <ul className="space-y-1 text-xs text-[#4D3120]">
            {recipe.ingredients.slice(0, 5).map((ing, i) => (
              <li key={`${ing.name}-${i}`} className="flex items-baseline justify-between gap-2">
                <span className="truncate">{ing.name}</span>
                <span className="text-[#8B6142] shrink-0 font-mono tabular-nums">
                  {ing.amount}
                </span>
              </li>
            ))}
            {recipe.ingredients.length > 5 && (
              <li className="text-[#734B2D] font-medium pt-0.5">
                +{recipe.ingredients.length - 5} bahan & bumbu dasar lainnya
              </li>
            )}
          </ul>
        </div>

        <div className="space-y-1.5">
          <p className="font-semibold text-[#24160E]">
            Bahan yang Belum Tersedia
          </p>
          {hasMissing ? (
            <div className="flex items-start gap-2 text-xs text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-lg p-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-relaxed">
                {recipe.missingIngredients.join(', ')}
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg p-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-relaxed">
                Semua bahan utama dan bumbu dasar sudah tersedia di dapur Anda.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Cooking Tip Snippet */}
      {recipe.cookingTips && (
        <div className="flex items-start gap-2 text-xs text-[#4D3120] bg-[#FCFAF8] border border-[#E4D9CE] rounded-lg p-3">
          <Lightbulb className="w-4 h-4 text-[#5C3A21] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <span className="font-semibold text-[#24160E]">Tips Memasak: </span>
            {recipe.cookingTips}
          </p>
        </div>
      )}

      {/* Action Footer */}
      <div className="pt-3 border-t border-[#E4D9CE] flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => onViewDetail(recipe)}
          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <BookOpen className="w-4 h-4" aria-hidden="true" />
          <span>Lihat Detail Resep</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#4D3120] bg-white hover:bg-[#F5F0EB] border border-[#DECBB8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#166534]" aria-hidden="true" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Salin Resep</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#24160E] bg-[#F5F0EB] hover:bg-[#EDE4DC] border border-[#DECBB8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-[#5C3A21]" aria-hidden="true" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>
    </article>
  );
}
