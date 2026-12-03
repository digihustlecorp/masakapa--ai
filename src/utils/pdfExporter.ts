import { jsPDF } from 'jspdf';
import type { Recipe } from '../types/recipe';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

export function downloadRecipePdf(recipe: Recipe): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const contentWidth = pageWidth - marginX * 2;
  let y = 20;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 18) {
      doc.addPage();
      y = 20;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(139, 97, 66);
      doc.text('Masak apa? by digihustlecorp', marginX, 12);
      doc.setDrawColor(228, 217, 206);
      doc.line(marginX, 14.5, pageWidth - marginX, 14.5);
    }
  };

  // Top brand header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(92, 58, 33);
  doc.text('MASAK APA? BY DIGIHUSTLECORP', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(139, 97, 66);
  doc.text('Membuat hari lebih tenang, karena sudah tau mau masak apa hari ini', pageWidth - marginX, y, {
    align: 'right',
  });

  y += 4;
  doc.setDrawColor(222, 203, 184);
  doc.setLineWidth(0.4);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 10;

  // Recipe title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(36, 22, 14);
  const titleLines = doc.splitTextToSize(recipe.name, contentWidth);
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 8 + 2;

  // Metadata row
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(115, 75, 45);
  const metaParts = [
    `Waktu: ${recipe.estimatedTime}`,
    ...(recipe.estimatedCost ? [`Biaya: ${recipe.estimatedCost}`] : []),
    `Kesulitan: ${recipe.difficulty}`,
    `Porsi: ${recipe.servings} Orang`,
  ];
  const metaLines = doc.splitTextToSize(metaParts.join('   |   '), contentWidth);
  doc.text(metaLines, marginX, y);
  y += metaLines.length * 4.8 + 4;

  // Description
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(54, 34, 22);
  const descLines = doc.splitTextToSize(recipe.description, contentWidth);
  doc.text(descLines, marginX, y);
  y += descLines.length * 5.2 + 6;

  // Missing ingredients notice
  ensureSpace(18);
  doc.setFillColor(245, 240, 235);
  const missingList =
    recipe.missingIngredients.length > 0
      ? recipe.missingIngredients.join(', ')
      : 'Tidak ada — semua bahan utama dan bumbu dasar tersedia.';
  const missingWrapped = doc.splitTextToSize(
    `Bahan yang Belum Tersedia: ${missingList}`,
    contentWidth - 8
  );
  const boxHeight = missingWrapped.length * 4.8 + 8;
  doc.roundedRect(marginX, y, contentWidth, boxHeight, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(92, 58, 33);
  doc.text(missingWrapped, marginX + 4, y + 6);
  y += boxHeight + 8;

  // Ingredients Section
  ensureSpace(14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(36, 22, 14);
  doc.text('Bahan yang Diperlukan (Hingga Bumbu Dasar)', marginX, y);
  y += 3;
  doc.setDrawColor(228, 217, 206);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  for (const ing of recipe.ingredients) {
    const statusLabel =
      ing.source === 'dimiliki'
        ? 'Dimiliki'
        : ing.source === 'bumbu_dasar'
          ? 'Bumbu Dasar'
          : 'Belum Tersedia';
    const lineText = `• ${ing.name} — ${ing.amount} (${statusLabel})`;
    const wrapped = doc.splitTextToSize(lineText, contentWidth);
    ensureSpace(wrapped.length * 5 + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    if (ing.source === 'belum_tersedia') {
      doc.setTextColor(146, 64, 14);
    } else {
      doc.setTextColor(54, 34, 22);
    }
    doc.text(wrapped, marginX, y);
    y += wrapped.length * 5 + 1.2;
  }

  y += 6;

  // Steps Section
  ensureSpace(14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(36, 22, 14);
  doc.text('Langkah Memasak', marginX, y);
  y += 3;
  doc.setDrawColor(228, 217, 206);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  recipe.steps.forEach((step, idx) => {
    const stepText = `${idx + 1}. ${step}`;
    const wrapped = doc.splitTextToSize(stepText, contentWidth);
    ensureSpace(wrapped.length * 5 + 3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(36, 22, 14);
    doc.text(wrapped, marginX, y);
    y += wrapped.length * 5 + 2.5;
  });

  y += 5;

  // Cooking Tips
  if (recipe.cookingTips) {
    const tipWrapped = doc.splitTextToSize(recipe.cookingTips, contentWidth - 8);
    const tipHeight = tipWrapped.length * 5 + 12;
    ensureSpace(tipHeight);
    doc.setDrawColor(203, 187, 169);
    doc.setFillColor(252, 250, 248);
    doc.roundedRect(marginX, y, contentWidth, tipHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(92, 58, 33);
    doc.text('Tips Memasak', marginX + 4, y + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.8);
    doc.setTextColor(54, 34, 22);
    doc.text(tipWrapped, marginX + 4, y + 11.5);
  }

  const filename = `resep-${slugify(recipe.name) || 'masak-apa'}.pdf`;
  doc.save(filename);
}
