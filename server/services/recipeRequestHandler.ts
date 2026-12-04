import {
  GeminiServiceError,
  generateRecipesWithGemini,
} from './geminiRecipeService.ts';
import {
  AuthAccessError,
  recordCustomerAiUsage,
  verifyCallerToken,
  verifyCustomerCanUseAi,
} from './firebaseServer.ts';
import type { RecipeGenerationResult, RecipeRequestPayload } from '../types.ts';

const ALLOWED_CATEGORIES = new Set([
  'Semua Kategori',
  'Masakan Harian',
  'Sarapan Cepat',
  'Makan Siang & Malam',
  'Tumisan',
  'Berkuah & Sup',
  'Camilan & Gorengan',
  'Diet & Sehat',
  'Anak Kost & Hemat',
]);

function normalizeStringArray(input: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(input)) {
    return [];
  }
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of input) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= maxItems) break;
  }

  return cleaned;
}

export interface HandlerResponse {
  statusCode: number;
  body: RecipeGenerationResult | { error: string; code?: string };
}

export async function handleGenerateRecipesRequest(
  rawBody: unknown,
  authorizationHeader?: string,
  cookieHeader?: string
): Promise<HandlerResponse> {
  try {
    // 1. Server-side Firebase Authentication verification
    const caller = await verifyCallerToken(authorizationHeader, cookieHeader);

    // 2. Server-side 90-day active status, expiryDate, and AI usage quota verification
    await verifyCustomerCanUseAi(caller);

    // 3. Validate request body
    const body = rawBody as Partial<RecipeRequestPayload> | undefined;

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return {
        statusCode: 400,
        body: {
          error: 'Permintaan tidak valid. Silakan masukkan bahan makanan terlebih dahulu.',
        },
      };
    }

    const ingredients = normalizeStringArray(body.ingredients, 40, 80);
    if (ingredients.length === 0) {
      return {
        statusCode: 400,
        body: {
          error: 'Masukkan minimal 1 bahan makanan yang tersedia di kulkas atau dapur Anda.',
        },
      };
    }

    const rawCategory =
      typeof body.category === 'string' ? body.category.trim() : 'Semua Kategori';
    const category = ALLOWED_CATEGORIES.has(rawCategory)
      ? rawCategory
      : 'Semua Kategori';

    const parsedServings = Number(body.servings);
    const servings =
      Number.isFinite(parsedServings) && parsedServings >= 1 && parsedServings <= 20
        ? Math.round(parsedServings)
        : 2;

    const basicPantry = Array.isArray(body.basicPantry)
      ? normalizeStringArray(body.basicPantry, 25, 60)
      : [];

    const excludeRecipeNames = normalizeStringArray(
      body.excludeRecipeNames,
      20,
      120
    );

    const payload: RecipeRequestPayload = {
      ingredients,
      category,
      servings,
      basicPantry,
      excludeRecipeNames,
    };

    // 4. Call Gemini API securely from server
    const recipes = await generateRecipesWithGemini(payload);

    // 5. Record usage after successful generation
    const quota = await recordCustomerAiUsage(caller, category);

    const result: RecipeGenerationResult = {
      recipes,
      usedIngredients: ingredients,
      assumedPantry: basicPantry,
      category,
      servings,
      generatedAt: new Date().toISOString(),
      quota,
    };

    return {
      statusCode: 200,
      body: result,
    };
  } catch (error) {
    if (error instanceof AuthAccessError) {
      return {
        statusCode: error.statusCode,
        body: { error: error.message, code: error.code },
      };
    }

    if (error instanceof GeminiServiceError) {
      return {
        statusCode: error.statusCode,
        body: { error: error.message },
      };
    }

    console.error('[recipes/generate] Unexpected error:', error);
    return {
      statusCode: 500,
      body: {
        error: 'Terjadi gangguan pada server saat memproses resep. Silakan coba lagi.',
      },
    };
  }
}
