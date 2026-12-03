import type { Recipe } from '../types/recipe';

export function formatRecipeAsText(recipe: Recipe): string {
  const sourceLabel = (source: string) => {
    if (source === 'dimiliki') return '[Tersedia]';
    if (source === 'bumbu_dasar') return '[Bumbu Dasar]';
    return '[Belum Tersedia]';
  };

  const ingredientsLines = recipe.ingredients
    .map((ing) => `- ${ing.name} (${ing.amount}) ${sourceLabel(ing.source)}`)
    .join('\n');

  const missingLines =
    recipe.missingIngredients.length > 0
      ? recipe.missingIngredients.map((item) => `- ${item}`).join('\n')
      : 'Semua bahan utama dan bumbu dasar sudah tersedia.';

  const stepsLines = recipe.steps
    .map((step, index) => `${index + 1}. ${step}`)
    .join('\n');

  return [
    `${recipe.name}`,
    `Masak apa? by digihustlecorp`,
    ``,
    `${recipe.description}`,
    ``,
    `Estimasi Waktu: ${recipe.estimatedTime}`,
    ...(recipe.estimatedCost ? [`Estimasi Biaya: ${recipe.estimatedCost}`] : []),
    `Tingkat Kesulitan: ${recipe.difficulty}`,
    `Porsi: ${recipe.servings} orang`,
    ``,
    `BAHAN LENGKAP:`,
    ingredientsLines,
    ``,
    `BAHAN YANG BELUM TERSEDIA:`,
    missingLines,
    ``,
    `LANGKAH MEMASAK:`,
    stepsLines,
    ``,
    `TIPS MEMASAK:`,
    recipe.cookingTips,
  ].join('\n');
}
