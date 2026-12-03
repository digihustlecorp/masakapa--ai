import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  Heart,
  Lightbulb,
  X,
} from 'lucide-react';
import type { Recipe } from '../types/recipe';
import { formatRecipeAsText } from '../utils/recipeFormatter';
import { downloadRecipePdf } from '../utils/pdfExporter';

interface RecipeDetailModalProps {
  recipe: Recipe | null;
  isFavorite: boolean;
  onClose: () => void;
  onToggleFavorite: (recipe: Recipe) => void;
}

export function RecipeDetailModal({
  recipe,
  isFavorite,
  onClose,
  onToggleFavorite,
}: RecipeDetailModalProps) {
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCheckedIngredients({});
    setCheckedSteps({});
    setCopied(false);
  }, [recipe?.id]);

  useEffect(() => {
    if (!recipe) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [recipe, onClose]);

  if (!recipe) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatRecipeAsText(recipe));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked fallback
    }
  };

  const toggleIngredient = (idx: number) => {
    setCheckedIngredients((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const toggleStep = (idx: number) => {
    setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const sourceLabel = (source: string) => {
    if (source === 'dimiliki') return 'Bahan Anda';
    if (source === 'bumbu_dasar') return 'Bumbu Dasar';
    return 'Belum Tersedia';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recipe-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#24160E]/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-white border border-[#DECBB8] rounded-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 sm:px-7 py-5 border-b border-[#E4D9CE] flex items-start justify-between gap-4 bg-[#FCFAF8]">
          <div className="space-y-1.5 min-w-0">
            <h2
              id="recipe-detail-title"
              className="text-xl sm:text-2xl font-bold text-[#24160E] leading-snug text-balance"
            >
              {recipe.name}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm font-medium text-[#734B2D] tabular-nums">
              <span>Estimasi Waktu: {recipe.estimatedTime}</span>
              {recipe.estimatedCost && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Estimasi Biaya: {recipe.estimatedCost}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Tingkat Kesulitan: {recipe.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span>Porsi: {recipe.servings} Orang</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail resep"
            className="p-2 rounded-lg text-[#734B2D] hover:text-[#24160E] hover:bg-[#EDE4DC] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="px-5 sm:px-7 py-3 border-b border-[#E4D9CE] bg-white flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#8B6142]">
            Centang bahan dan langkah memasak saat Anda sedang memasak.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleFavorite(recipe)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                isFavorite
                  ? 'bg-[#F5F0EB] border-[#5C3A21] text-[#5C3A21]'
                  : 'bg-white border-[#DECBB8] text-[#4D3120] hover:bg-[#F5F0EB]'
              }`}
            >
              <Heart
                className={`w-3.5 h-3.5 ${isFavorite ? 'fill-[#5C3A21] text-[#5C3A21]' : ''}`}
                aria-hidden="true"
              />
              <span>{isFavorite ? 'Tersimpan di Favorit' : 'Simpan Favorit'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DECBB8] bg-white text-[#4D3120] hover:bg-[#F5F0EB] transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#166534]" aria-hidden="true" />
                  <span>Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salin Resep</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => downloadRecipePdf(recipe)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#5C3A21] hover:bg-[#4D3120] text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download PDF</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-7 overflow-y-auto space-y-6">
          {/* Description */}
          <p className="text-sm sm:text-[15px] text-[#362216] leading-relaxed">
            {recipe.description}
          </p>

          {/* Missing Ingredients Callout */}
          {recipe.missingIngredients.length > 0 ? (
            <div className="flex items-start gap-3 p-4 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412]">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 text-sm">
                <p className="font-semibold">Bahan yang Belum Tersedia</p>
                <p className="text-xs sm:text-sm leading-relaxed">
                  {recipe.missingIngredients.join(', ')}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 p-4 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534]">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold">Semua Bahan Tersedia</p>
                <p className="text-xs sm:text-sm">
                  Seluruh bahan utama dan bumbu dasar untuk resep ini sudah sesuai dengan kondisi dapur Anda.
                </p>
              </div>
            </div>
          )}

          {/* Two-Column Ingredients + Steps */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
            {/* Complete Ingredients */}
            <div className="lg:col-span-5 space-y-3">
              <h3 className="text-base font-bold text-[#24160E] pb-2 border-b border-[#E4D9CE]">
                Bahan Lengkap (Hingga Bumbu Dasar)
              </h3>
              <ul className="divide-y divide-[#F3ECE5]">
                {recipe.ingredients.map((ing, idx) => {
                  const isChecked = Boolean(checkedIngredients[idx]);
                  return (
                    <li key={`${ing.name}-${idx}`} className="py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleIngredient(idx)}
                        className="w-full flex items-start gap-2.5 text-left group cursor-pointer"
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-[#5C3A21] border-[#5C3A21] text-white'
                              : 'border-[#CBBBA9] bg-white group-hover:border-[#5C3A21]'
                          }`}
                        >
                          {isChecked && <Check className="w-3 h-3" aria-hidden="true" />}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`text-sm font-medium ${
                                isChecked
                                  ? 'line-through text-[#A98467]'
                                  : 'text-[#24160E]'
                              }`}
                            >
                              {ing.name}
                            </span>
                            <span className="text-xs font-mono text-[#734B2D] shrink-0 tabular-nums">
                              {ing.amount}
                            </span>
                          </div>
                          <span
                            className={`text-[11px] font-medium ${
                              ing.source === 'belum_tersedia'
                                ? 'text-[#9A3412]'
                                : ing.source === 'dimiliki'
                                  ? 'text-[#166534]'
                                  : 'text-[#8B6142]'
                            }`}
                          >
                            {sourceLabel(ing.source)}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Steps + Cooking Tips */}
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-3">
                <h3 className="text-base font-bold text-[#24160E] pb-2 border-b border-[#E4D9CE]">
                  Langkah Memasak
                </h3>
                <ol className="space-y-3">
                  {recipe.steps.map((step, idx) => {
                    const isDone = Boolean(checkedSteps[idx]);
                    return (
                      <li key={idx}>
                        <button
                          type="button"
                          onClick={() => toggleStep(idx)}
                          className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                            isDone
                              ? 'bg-[#FCFAF8] border-[#E4D9CE] text-[#8B6142]'
                              : 'bg-white border-[#E4D9CE] hover:border-[#CBBBA9] text-[#24160E]'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-md font-mono text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums ${
                              isDone
                                ? 'bg-[#5C3A21] text-white'
                                : 'bg-[#F5F0EB] text-[#5C3A21]'
                            }`}
                          >
                            {isDone ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : idx + 1}
                          </span>
                          <span
                            className={`text-sm leading-relaxed ${
                              isDone ? 'line-through' : ''
                            }`}
                          >
                            {step}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>

              {/* Cooking Tips */}
              {recipe.cookingTips && (
                <div className="p-4 rounded-xl bg-[#F5F0EB] border border-[#DECBB8] space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#24160E]">
                    <Lightbulb className="w-4 h-4 text-[#5C3A21]" aria-hidden="true" />
                    <span>Tips Memasak</span>
                  </div>
                  <p className="text-sm text-[#4D3120] leading-relaxed">
                    {recipe.cookingTips}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
