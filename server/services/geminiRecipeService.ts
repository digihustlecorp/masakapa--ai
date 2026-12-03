import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { GeneratedRecipe, RecipeRequestPayload } from '../types.ts';

const DEFAULT_PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODELS = ['gemini-3.1-flash-lite', 'gemini-2.5-flash'];

function getCandidateModels(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  const ordered = configured
    ? [configured, DEFAULT_PRIMARY_MODEL, ...FALLBACK_MODELS]
    : [DEFAULT_PRIMARY_MODEL, ...FALLBACK_MODELS];
  return Array.from(new Set(ordered));
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'Kunci API Gemini (GEMINI_API_KEY) belum dikonfigurasi di server. Pastikan environment variable GEMINI_API_KEY sudah diisi di Vercel / Secrets.',
      503
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export class GeminiServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
  }
}

const recipeResponseSchema = {
  type: Type.OBJECT,
  properties: {
    recipes: {
      type: Type.ARRAY,
      description: 'Tepat 5 rekomendasi resep masakan yang relevan dan kekinian.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: 'Nama masakan dalam bahasa Indonesia yang menarik dan jelas.',
          },
          description: {
            type: Type.STRING,
            description: 'Deskripsi singkat 1-2 kalimat tentang cita rasa dan karakter hidangan.',
          },
          estimatedTime: {
            type: Type.STRING,
            description: 'Estimasi total waktu persiapan hingga matang, misalnya "20 menit".',
          },
          estimatedCost: {
            type: Type.STRING,
            description:
              'Perkiraan biaya bahan masakan untuk jumlah porsi yang diminta dalam Rupiah Indonesia, misalnya "Rp 20.000 - Rp 30.000".',
          },
          difficulty: {
            type: Type.STRING,
            description: 'Tingkat kesulitan: harus salah satu dari "Mudah", "Sedang", atau "Sulit".',
          },
          ingredients: {
            type: Type.ARRAY,
            description: 'Daftar lengkap seluruh bahan hingga bumbu dasar beserta takarannya sesuai jumlah porsi.',
            items: {
              type: Type.OBJECT,
              properties: {
                name: {
                  type: Type.STRING,
                  description: 'Nama bahan atau bumbu secara spesifik.',
                },
                amount: {
                  type: Type.STRING,
                  description: 'Takaran yang disesuaikan dengan jumlah porsi, misalnya "2 butir" atau "1 sdt".',
                },
                source: {
                  type: Type.STRING,
                  description:
                    'Status ketersediaan: "dimiliki" jika termasuk bahan input pengguna, "bumbu_dasar" jika termasuk dalam daftar bumbu dasar terkonfirmasi, atau "belum_tersedia" jika tidak disebutkan pengguna dan tidak ada di bumbu dasar.',
                },
              },
              required: ['name', 'amount', 'source'],
            },
          },
          missingIngredients: {
            type: Type.ARRAY,
            description:
              'Daftar nama bahan yang belum tersedia (tidak disebutkan pengguna dan tidak ada di asumsi bumbu dasar). Kosongkan array jika semua bahan sudah dimiliki atau termasuk bumbu dasar.',
            items: {
              type: Type.STRING,
            },
          },
          steps: {
            type: Type.ARRAY,
            description: 'Langkah-langkah memasak yang runtut, jelas, dan mudah diikuti.',
            items: {
              type: Type.STRING,
            },
          },
          cookingTips: {
            type: Type.STRING,
            description: 'Tips memasak praktis agar rasa lebih nikmat, tekstur pas, atau hemat waktu.',
          },
        },
        required: [
          'name',
          'description',
          'estimatedTime',
          'estimatedCost',
          'difficulty',
          'ingredients',
          'missingIngredients',
          'steps',
          'cookingTips',
        ],
      },
    },
  },
  required: ['recipes'],
};

function sanitizeDifficulty(value: string): 'Mudah' | 'Sedang' | 'Sulit' {
  const normalized = value.trim().toLowerCase();
  if (normalized.includes('sulit') || normalized.includes('susah')) return 'Sulit';
  if (normalized.includes('sedang') || normalized.includes('menengah')) return 'Sedang';
  return 'Mudah';
}

function sanitizeSource(value: string): 'dimiliki' | 'bumbu_dasar' | 'belum_tersedia' {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'dimiliki') return 'dimiliki';
  if (normalized === 'bumbu_dasar') return 'bumbu_dasar';
  return 'belum_tersedia';
}

function buildSlugId(name: string, index: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${slug || 'resep'}-${Date.now()}-${index}`;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

function isModelNotFoundError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('is not supported for generatecontent') ||
    lower.includes('unknown model')
  );
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildConfigForModel(model: string, systemInstruction: string) {
  const baseConfig: Record<string, unknown> = {
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema: recipeResponseSchema,
  };

  if (model.startsWith('gemini-4')) {
    baseConfig.thinkingConfig = {
      thinkingLevel: ThinkingLevel.LOW,
    };
  }

  return baseConfig;
}

export async function generateRecipesWithGemini(
  payload: RecipeRequestPayload
): Promise<GeneratedRecipe[]> {
  const ai = createGeminiClient();
  const models = getCandidateModels();

  const pantryText =
    payload.basicPantry.length > 0
      ? payload.basicPantry.join(', ')
      : 'Tidak ada asumsi bumbu dasar (pengguna menyatakan bumbu dasar sedang habis/tidak tersedia)';

  const excludeSection =
    payload.excludeRecipeNames && payload.excludeRecipeNames.length > 0
      ? `\n- HINDARI mengulang resep berikut (buat 5 ide baru yang berbeda): ${payload.excludeRecipeNames.join(', ')}`
      : '';

  const systemInstruction = `Kamu adalah chef dan perencana menu masakan rumahan Indonesia modern yang profesional dan sangat jujur terhadap ketersediaan bahan pengguna.

ATURAN KETAT YANG WAJIB DIPATUHI:
1. Hasilkan TEPAT 5 rekomendasi resep masakan yang relevan, lezat, dan kekinian sesuai kategori dan jumlah porsi yang diminta.
2. PRIORITASKAN bahan-bahan yang sudah dimiliki pengguna sebagai bahan utama setiap resep.
3. DILARANG KERAS mengarang atau mengklaim bahwa suatu bahan tersedia ("dimiliki") jika pengguna tidak menyebutkannya di daftar bahan input.
4. Hanya anggap bahan berikut sebagai "bumbu_dasar" yang sudah ada di dapur: [${pantryText}]. Jika pengguna tidak mencentang suatu bumbu dasar (misalnya kecap atau minyak), JANGAN mengasumsikannya tersedia—tandai sebagai "belum_tersedia" jika resep membutuhkannya, atau pilih teknik masak lain.
5. Setiap bahan di daftar "ingredients" harus lengkap hingga bumbu dasar (garam, gula, air, minyak, dll jika dipakai) dengan takaran yang disesuaikan untuk ${payload.servings} porsi.
6. Field "missingIngredients" HARUS mencantumkan setiap bahan di resep yang berstatus "belum_tersedia" secara konsisten. Jika semua bahan sudah dimiliki atau termasuk bumbu dasar, isi dengan array kosong [].
7. Sertakan "estimatedCost" berisi perkiraan biaya bahan dalam Rupiah Indonesia yang realistis untuk ${payload.servings} porsi (contoh: "Rp 20.000 - Rp 30.000").
8. Gunakan bahasa Indonesia yang natural, bersih, rapi, dan mudah dipraktikkan di dapur rumahan.`;

  const userPrompt = `Data Dapur Pengguna:
- Bahan yang tersedia di kulkas/dapur: ${payload.ingredients.join(', ')}
- Kategori makanan yang diinginkan: ${payload.category}
- Jumlah porsi: ${payload.servings} orang
- Asumsi bumbu dasar yang dikonfirmasi tersedia: ${pantryText}${excludeSection}

Buatlah 5 rekomendasi resep lengkap sesuai skema JSON yang diminta.`;

  let lastErrorMessage = 'Terjadi kesalahan saat menghubungi layanan Gemini API.';

  for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
    const modelName = models[modelIndex];
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: userPrompt,
          config: buildConfigForModel(modelName, systemInstruction),
        });

        const rawText = response.text;
        if (!rawText || !rawText.trim()) {
          throw new GeminiServiceError(
            'Model AI mengembalikan respons kosong. Silakan coba lagi.',
            502
          );
        }

        let parsed: { recipes?: Array<Record<string, unknown>> };
        try {
          parsed = JSON.parse(extractJsonText(rawText)) as {
            recipes?: Array<Record<string, unknown>>;
          };
        } catch {
          throw new GeminiServiceError(
            'Respons AI tidak berformat JSON yang valid. Silakan coba buat rekomendasi ulang.',
            502
          );
        }

        if (!parsed.recipes || !Array.isArray(parsed.recipes) || parsed.recipes.length === 0) {
          throw new GeminiServiceError(
            'Format rekomendasi resep dari AI tidak lengkap. Silakan coba buat rekomendasi ulang.',
            502
          );
        }

        const normalizedRecipes: GeneratedRecipe[] = parsed.recipes
          .slice(0, 5)
          .map((item, idx) => {
            const name = String(item.name ?? `Resep Pilihan ${idx + 1}`).trim();
            const rawIngredients = Array.isArray(item.ingredients) ? item.ingredients : [];
            const ingredients = rawIngredients
              .map((ing) => {
                const obj = ing as Record<string, unknown>;
                return {
                  name: String(obj.name ?? '').trim(),
                  amount: String(obj.amount ?? 'secukupnya').trim(),
                  source: sanitizeSource(String(obj.source ?? 'belum_tersedia')),
                };
              })
              .filter((ing) => ing.name.length > 0);

            const explicitMissing = Array.isArray(item.missingIngredients)
              ? item.missingIngredients.map((m) => String(m).trim()).filter(Boolean)
              : [];

            const derivedMissing = ingredients
              .filter((ing) => ing.source === 'belum_tersedia')
              .map((ing) => `${ing.name} (${ing.amount})`);

            const missingIngredients =
              derivedMissing.length > 0 ? derivedMissing : explicitMissing;

            const steps = Array.isArray(item.steps)
              ? item.steps.map((s) => String(s).trim()).filter(Boolean)
              : [];

            const rawCost = String(item.estimatedCost ?? '').trim();

            return {
              id: buildSlugId(name, idx),
              name,
              description: String(item.description ?? '').trim(),
              estimatedTime: String(item.estimatedTime ?? '25 menit').trim(),
              estimatedCost: rawCost || 'Menyesuaikan bahan dapur',
              difficulty: sanitizeDifficulty(String(item.difficulty ?? 'Mudah')),
              servings: payload.servings,
              ingredients,
              missingIngredients,
              steps,
              cookingTips: String(item.cookingTips ?? '').trim(),
            };
          });

        return normalizedRecipes;
      } catch (error) {
        if (error instanceof GeminiServiceError) {
          throw error;
        }

        const message = error instanceof Error ? error.message : String(error);
        lastErrorMessage = message;

        // If model alias isn't available on this API key / endpoint, immediately try next fallback model
        if (isModelNotFoundError(message) && modelIndex < models.length - 1) {
          console.warn(
            `[geminiRecipeService] Model "${modelName}" tidak tersedia, beralih ke model cadangan berikutnya.`
          );
          break;
        }

        const isTransient =
          message.includes('503') ||
          message.includes('500') ||
          message.includes('UNAVAILABLE') ||
          message.includes('ECONNRESET') ||
          message.includes('fetch failed');

        if (isTransient && attempt < maxAttempts) {
          await sleep(500);
          continue;
        }

        if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
          throw new GeminiServiceError(
            'Kuota permintaan Gemini API sedang penuh atau mencapai batas. Silakan tunggu sebentar dan coba lagi.',
            429
          );
        }

        if (
          message.includes('403') ||
          message.includes('PERMISSION_DENIED') ||
          message.includes('API_KEY_INVALID') ||
          message.toLowerCase().includes('api key not valid')
        ) {
          throw new GeminiServiceError(
            'Kunci API Gemini (GEMINI_API_KEY) tidak valid atau belum aktif. Silakan periksa environment variable GEMINI_API_KEY di Vercel.',
            403
          );
        }

        if (message.toLowerCase().includes('timeout') || message.includes('ETIMEDOUT')) {
          throw new GeminiServiceError(
            'Koneksi ke Gemini API melebihi batas waktu. Silakan coba lagi.',
            504
          );
        }

        if (isModelNotFoundError(message)) {
          throw new GeminiServiceError(
            'Model Gemini tidak tersedia untuk kunci API saat ini. Periksa status Gemini API di Google AI Studio.',
            502
          );
        }

        throw new GeminiServiceError(
          'Gagal menghubungi layanan Gemini API. Silakan coba lagi beberapa saat lagi.',
          502
        );
      }
    }
  }

  console.error('[geminiRecipeService] Exhausted all models:', lastErrorMessage);
  throw new GeminiServiceError(
    'Gagal menghasilkan rekomendasi resep dari layanan AI. Silakan coba lagi beberapa saat lagi.',
    502
  );
}
