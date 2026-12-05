import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { GeneratedRecipe, RecipeRequestPayload } from '../types.ts';

const DEFAULT_PRIMARY_MODEL = 'gemini-4-hydrogen';
const DEFAULT_FALLBACK_MODEL = 'gemini-2.5-flash';

// Batas waktu ketat agar 1 panggilan utama + maks 1 fallback tetap selesai di bawah batas 60s Vercel
const PER_CALL_TIMEOUT_MS = 25_000;
const TOTAL_GEMINI_BUDGET_MS = 50_000;
const MIN_FALLBACK_BUDGET_MS = 10_000;
const FALLBACK_BACKOFF_BASE_MS = 350;

function getCandidateModels(): string[] {
  const configuredPrimary = process.env.GEMINI_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const configuredFallback =
    process.env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;

  const candidates = [configuredPrimary];
  if (configuredFallback && configuredFallback !== configuredPrimary) {
    candidates.push(configuredFallback);
  }
  return candidates;
}

function createGeminiClient(timeoutMs: number): GoogleGenAI {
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
      timeout: timeoutMs,
      // Matikan retry otomatis berlapis dari SDK agar retry & fallback terkendali di sini
      retryOptions: {
        attempts: 1,
      },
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

const MAX_RATE_LIMIT_INLINE_WAIT_MS = 2_000;
const SUSTAINED_QUOTA_COOLDOWN_MS = 120_000;

interface ParsedQuotaViolation {
  quotaId?: string;
  quotaMetric?: string;
  quotaValue?: string | number;
  description?: string;
  modelDimension?: string;
}

interface ParsedGeminiError {
  code?: number;
  status?: string;
  innerMessage: string;
  retryDelayMs?: number;
  violations: ParsedQuotaViolation[];
  errorInfoReason?: string;
  combinedText: string;
}

type RateLimitClassification =
  | {
      kind: 'quota_exhausted';
      retryDelayMs?: number;
      reason: string;
    }
  | {
      kind: 'temporary_rate_limit';
      retryDelayMs?: number;
      isModelScoped: boolean;
      reason: string;
    };

function extractErrorStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const num = Number((error as { status: unknown }).status);
    if (Number.isFinite(num)) return num;
  }
  return undefined;
}

function parseDurationMs(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    // Retry-After angka murni umumnya dalam satuan detik
    return Math.round(value * 1000);
  }
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  const durationMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h)?$/i);
  if (durationMatch) {
    const amount = Number(durationMatch[1]);
    if (!Number.isFinite(amount) || amount < 0) return undefined;
    const unit = (durationMatch[2] || 's').toLowerCase();
    if (unit === 'ms') return Math.round(amount);
    if (unit === 'm') return Math.round(amount * 60_000);
    if (unit === 'h') return Math.round(amount * 3_600_000);
    return Math.round(amount * 1000);
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, parsedDate - Date.now());
  }

  return undefined;
}

function extractRetryAfterFromErrorObject(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const record = error as Record<string, unknown>;

  if ('retryAfter' in record) {
    const parsed = parseDurationMs(record.retryAfter);
    if (parsed !== undefined) return parsed;
  }

  const headers = record.headers;
  if (headers && typeof headers === 'object') {
    if ('get' in headers && typeof (headers as { get?: unknown }).get === 'function') {
      const headerVal = (headers as { get: (name: string) => string | null }).get('retry-after');
      const parsed = parseDurationMs(headerVal);
      if (parsed !== undefined) return parsed;
    } else {
      const headerRecord = headers as Record<string, unknown>;
      const raw = headerRecord['retry-after'] ?? headerRecord['Retry-After'];
      const parsed = parseDurationMs(raw);
      if (parsed !== undefined) return parsed;
    }
  }

  return undefined;
}

function parseGeminiErrorPayload(error: unknown, message: string): ParsedGeminiError {
  const result: ParsedGeminiError = {
    innerMessage: message,
    violations: [],
    combinedText: message,
  };

  result.retryDelayMs = extractRetryAfterFromErrorObject(error);

  const jsonStart = message.indexOf('{');
  const jsonEnd = message.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    const candidateJson = message.slice(jsonStart, jsonEnd + 1);
    try {
      const parsed = JSON.parse(candidateJson) as Record<string, unknown>;
      const topError =
        parsed.error && typeof parsed.error === 'object'
          ? (parsed.error as Record<string, unknown>)
          : parsed;

      if (typeof topError.code === 'number' && Number.isFinite(topError.code)) {
        result.code = topError.code;
      }
      if (typeof topError.status === 'string') {
        result.status = topError.status;
      }
      if (typeof topError.message === 'string' && topError.message.trim()) {
        result.innerMessage = topError.message;
      }

      const details = Array.isArray(topError.details) ? topError.details : [];
      for (const detail of details) {
        if (!detail || typeof detail !== 'object') continue;
        const item = detail as Record<string, unknown>;
        const typeStr = typeof item['@type'] === 'string' ? item['@type'] : '';

        if ((typeStr.includes('RetryInfo') || 'retryDelay' in item) && result.retryDelayMs === undefined) {
          const parsedDelay = parseDurationMs(item.retryDelay);
          if (parsedDelay !== undefined) {
            result.retryDelayMs = parsedDelay;
          }
        }

        if (typeStr.includes('QuotaFailure') || Array.isArray(item.violations)) {
          const violations = Array.isArray(item.violations) ? item.violations : [];
          for (const v of violations) {
            if (!v || typeof v !== 'object') continue;
            const vio = v as Record<string, unknown>;
            const dimensions =
              vio.quotaDimensions && typeof vio.quotaDimensions === 'object'
                ? (vio.quotaDimensions as Record<string, unknown>)
                : undefined;

            result.violations.push({
              quotaId: typeof vio.quotaId === 'string' ? vio.quotaId : undefined,
              quotaMetric: typeof vio.quotaMetric === 'string' ? vio.quotaMetric : undefined,
              quotaValue:
                typeof vio.quotaValue === 'string' || typeof vio.quotaValue === 'number'
                  ? vio.quotaValue
                  : undefined,
              description: typeof vio.description === 'string' ? vio.description : undefined,
              modelDimension:
                dimensions && typeof dimensions.model === 'string' ? dimensions.model : undefined,
            });
          }
        }

        if (typeStr.includes('ErrorInfo') && typeof item.reason === 'string') {
          result.errorInfoReason = item.reason;
        }
      }
    } catch {
      // Abaikan kegagalan parsing JSON dan lanjutkan dengan teks asli
    }
  }

  if (result.retryDelayMs === undefined) {
    const textDelayMatch = result.innerMessage.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(ms|s|m|h)\b/i);
    if (textDelayMatch) {
      result.retryDelayMs = parseDurationMs(`${textDelayMatch[1]}${textDelayMatch[2]}`);
    }
  }

  const violationParts = result.violations.flatMap((v) => [
    v.quotaId ?? '',
    v.quotaMetric ?? '',
    v.quotaValue !== undefined ? String(v.quotaValue) : '',
    v.description ?? '',
  ]);

  result.combinedText = [
    result.status ?? '',
    result.errorInfoReason ?? '',
    result.innerMessage,
    ...violationParts,
  ]
    .filter(Boolean)
    .join(' ');

  return result;
}

function isRateLimitOrQuotaError(error: unknown, message: string, parsed?: ParsedGeminiError): boolean {
  const status = extractErrorStatus(error);
  const info = parsed ?? parseGeminiErrorPayload(error, message);
  const upperStatus = (info.status ?? '').toUpperCase();

  if (status === 429 || info.code === 429 || upperStatus === 'RESOURCE_EXHAUSTED') {
    return true;
  }

  const lower = info.combinedText.toLowerCase();
  return (
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit_exceeded') ||
    /\b429\b/.test(lower)
  );
}

function classifyRateLimitError(error: unknown, message: string): RateLimitClassification {
  const info = parseGeminiErrorPayload(error, message);
  const text = info.combinedText;
  const reasonUpper = (info.errorInfoReason ?? '').toUpperCase();

  const hasZeroQuotaViolation = info.violations.some(
    (v) => v.quotaValue !== undefined && String(v.quotaValue).trim() === '0'
  );
  const hasZeroLimitText = /\blimit:\s*0\b/i.test(text);

  const hasDailyQuotaMarker = info.violations.some((v) =>
    /(?:per_?day|perday|daily|\brpd\b|\btpd\b|requests_per_day|tokens_per_day)/i.test(
      `${v.quotaId ?? ''} ${v.quotaMetric ?? ''} ${v.description ?? ''}`
    )
  ) || /(?:per_?day|perday|requests_per_day|tokens_per_day|daily quota|daily limit)/i.test(text);

  const hasBillingOrPlanBlock =
    /(?:spending[_\s-]?cap|billing[_\s-]?(?:disabled|inactive|not[_\s-]?enabled|suspended)|insufficient[_\s-]?credits?|credit[_\s-]?exhausted|free[_\s-]?tier[_\s-]?(?:is\s+)?not[_\s-]?available)/i.test(
      text
    ) ||
    reasonUpper === 'BILLING_DISABLED' ||
    reasonUpper === 'QUOTA_EXHAUSTED' ||
    reasonUpper === 'SPENDING_CAP_EXCEEDED' ||
    reasonUpper === 'ACCOUNT_SUSPENDED';

  if (hasZeroQuotaViolation || hasZeroLimitText) {
    return {
      kind: 'quota_exhausted',
      retryDelayMs: info.retryDelayMs,
      reason: 'limit kuota nol (limit: 0)',
    };
  }

  if (hasDailyQuotaMarker) {
    return {
      kind: 'quota_exhausted',
      retryDelayMs: info.retryDelayMs,
      reason: 'batas kuota harian tercapai',
    };
  }

  if (hasBillingOrPlanBlock) {
    return {
      kind: 'quota_exhausted',
      retryDelayMs: info.retryDelayMs,
      reason: 'billing atau batas akun API habis',
    };
  }

  if (info.retryDelayMs !== undefined && info.retryDelayMs >= SUSTAINED_QUOTA_COOLDOWN_MS) {
    return {
      kind: 'quota_exhausted',
      retryDelayMs: info.retryDelayMs,
      reason: 'jeda pemulihan kuota terlalu lama',
    };
  }

  const isModelScoped = info.violations.some(
    (v) =>
      Boolean(v.modelDimension) ||
      /(?:per_?model|permodel|per_?minute|perminute|\brpm\b|\btpm\b|concurrency)/i.test(
        `${v.quotaId ?? ''} ${v.quotaMetric ?? ''}`
      )
  );

  return {
    kind: 'temporary_rate_limit',
    retryDelayMs: info.retryDelayMs,
    isModelScoped,
    reason: isModelScoped ? 'rate limit model sementara' : 'rate limit sementara',
  };
}

function isPermanentClientError(error: unknown, message: string): boolean {
  const status = extractErrorStatus(error);
  const lower = message.toLowerCase();

  if (status === 400 || status === 401 || status === 403) {
    return true;
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('invalid_argument') ||
    /\b401\b/.test(lower) ||
    /\b403\b/.test(lower)
  ) {
    return true;
  }

  if (isRateLimitOrQuotaError(error, message)) {
    return classifyRateLimitError(error, message).kind === 'quota_exhausted';
  }

  return false;
}

function isModelNotFoundError(error: unknown, message: string): boolean {
  const status = extractErrorStatus(error);
  const lower = message.toLowerCase();
  return (
    status === 404 ||
    /\b404\b/.test(lower) ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('is not supported for generatecontent') ||
    lower.includes('unknown model')
  );
}

function isTimeoutError(error: unknown, message: string): boolean {
  const status = extractErrorStatus(error);
  const lower = message.toLowerCase();
  return (
    status === 408 ||
    status === 504 ||
    (error instanceof Error && error.name === 'AbortError') ||
    lower.includes('aborted') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout')
  );
}

function isTransientOrFallbackEligible(error: unknown, message: string): boolean {
  if (isModelNotFoundError(error, message) || isTimeoutError(error, message)) {
    return true;
  }

  if (isRateLimitOrQuotaError(error, message)) {
    return classifyRateLimitError(error, message).kind === 'temporary_rate_limit';
  }

  const status = extractErrorStatus(error);
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const lower = message.toLowerCase();
  return (
    /\b503\b/.test(lower) ||
    /\b502\b/.test(lower) ||
    /\b500\b/.test(lower) ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  );
}

function mapPermanentOrFinalError(error: unknown, message: string): GeminiServiceError {
  const status = extractErrorStatus(error);
  const lower = message.toLowerCase();

  if (isRateLimitOrQuotaError(error, message)) {
    const classification = classifyRateLimitError(error, message);
    if (classification.kind === 'quota_exhausted') {
      return new GeminiServiceError(
        'Kuota penggunaan Gemini API telah habis atau mencapai batas akun/harian. Silakan periksa kuota atau billing Gemini API Anda.',
        429
      );
    }

    const waitHint =
      classification.retryDelayMs && classification.retryDelayMs >= 1000
        ? ` sekitar ${Math.min(60, Math.ceil(classification.retryDelayMs / 1000))} detik`
        : ' beberapa saat';
    return new GeminiServiceError(
      `Layanan Gemini API sedang mengalami pembatasan laju permintaan sementara (rate limit). Silakan tunggu${waitHint} dan coba lagi.`,
      429
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    /\b403\b/.test(message) ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('API_KEY_INVALID') ||
    lower.includes('api key not valid')
  ) {
    return new GeminiServiceError(
      'Kunci API Gemini (GEMINI_API_KEY) tidak valid atau belum aktif. Silakan periksa environment variable GEMINI_API_KEY di Vercel.',
      403
    );
  }

  if (status === 400 || lower.includes('invalid_argument')) {
    return new GeminiServiceError(
      'Permintaan ke layanan AI tidak valid. Periksa kembali daftar bahan yang dimasukkan.',
      400
    );
  }

  if (isTimeoutError(error, message)) {
    return new GeminiServiceError(
      'Koneksi ke Gemini API melebihi batas waktu. Silakan coba lagi.',
      504
    );
  }

  if (isModelNotFoundError(error, message)) {
    return new GeminiServiceError(
      'Model Gemini tidak tersedia untuk kunci API saat ini. Periksa status Gemini API di Google AI Studio.',
      502
    );
  }

  return new GeminiServiceError(
    'Gagal menghubungi layanan Gemini API. Silakan coba lagi beberapa saat lagi.',
    502
  );
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildConfigForModel(
  model: string,
  systemInstruction: string,
  abortSignal: AbortSignal
) {
  const baseConfig: Record<string, unknown> = {
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema: recipeResponseSchema,
    abortSignal,
  };

  if (model.startsWith('gemini-4')) {
    baseConfig.thinkingConfig = {
      thinkingLevel: ThinkingLevel.LOW,
    };
  } else if (model.startsWith('gemini-3')) {
    baseConfig.thinkingConfig = {
      thinkingLevel: ThinkingLevel.MINIMAL,
    };
  } else if (model.startsWith('gemini-2.5')) {
    // Nonaktifkan thinking berlebih pada fallback 2.5-flash agar respons cepat
    baseConfig.thinkingConfig = {
      thinkingBudget: 0,
    };
  }

  return baseConfig;
}

function parseAndNormalizeRecipes(
  rawText: string | undefined,
  servings: number
): GeneratedRecipe[] {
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

  return parsed.recipes.slice(0, 5).map((item, idx) => {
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
      servings,
      ingredients,
      missingIngredients,
      steps,
      cookingTips: String(item.cookingTips ?? '').trim(),
    };
  });
}

async function invokeModelOnce(
  modelName: string,
  userPrompt: string,
  systemInstruction: string,
  servings: number,
  timeoutMs: number
): Promise<GeneratedRecipe[]> {
  const ai = createGeminiClient(timeoutMs);
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await ai.models.generateContent({
      model: modelName,
      contents: userPrompt,
      config: buildConfigForModel(modelName, systemInstruction, controller.signal),
    });

    return parseAndNormalizeRecipes(response.text, servings);
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function generateRecipesWithGemini(
  payload: RecipeRequestPayload
): Promise<GeneratedRecipe[]> {
  const models = getCandidateModels();
  const startedAt = Date.now();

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
1. Hasilkan TEPAT 5 rekomendasi resep masakan yang relevan, variatif, lezat, dan kekinian sesuai kategori dan jumlah porsi yang diminta.
2. PRIORITASKAN bahan-bahan yang sudah dimiliki pengguna sebagai bahan utama setiap resep.
3. DILARANG KERAS mengarang atau mengklaim bahwa suatu bahan tersedia ("dimiliki") jika pengguna tidak menyebutkannya di daftar bahan input.
4. Hanya anggap bahan berikut sebagai "bumbu_dasar" yang sudah ada di dapur: [${pantryText}]. Jika pengguna tidak mencentang suatu bumbu dasar (misalnya kecap atau minyak), JANGAN mengasumsikannya tersedia—tandai sebagai "belum_tersedia" jika resep membutuhkannya, atau pilih teknik masak lain.
5. Setiap bahan di daftar "ingredients" harus lengkap hingga bumbu dasar (garam, gula, air, minyak, dll jika dipakai) dengan takaran tepat untuk ${payload.servings} porsi.
6. Field "missingIngredients" HARUS mencantumkan setiap bahan yang berstatus "belum_tersedia" secara konsisten. Kosongkan [] jika semua bahan tersedia atau termasuk bumbu dasar.
7. Sertakan "estimatedCost" dalam Rupiah Indonesia realistis untuk ${payload.servings} porsi (contoh: "Rp 20.000 - Rp 30.000").
8. Jaga penulisan tetap padat, jelas, dan langsung ke inti agar cepat dibaca: "description" 1-2 kalimat ringkas, "steps" 4-6 langkah runtut yang praktis, dan "cookingTips" 1-2 kalimat aplikatif dalam bahasa Indonesia.`;

  const userPrompt = `Data Dapur Pengguna:
- Bahan yang tersedia di kulkas/dapur: ${payload.ingredients.join(', ')}
- Kategori makanan yang diinginkan: ${payload.category}
- Jumlah porsi: ${payload.servings} orang
- Asumsi bumbu dasar yang dikonfirmasi tersedia: ${pantryText}${excludeSection}

Buatlah 5 rekomendasi resep lengkap sesuai skema JSON yang diminta.`;

  let lastError: unknown = null;
  let lastErrorMessage = 'Terjadi kesalahan saat menghubungi layanan Gemini API.';

  // Maksimal 1 panggilan model utama + maksimal 1 panggilan model fallback
  for (let i = 0; i < models.length; i++) {
    const modelName = models[i];
    const elapsedMs = Date.now() - startedAt;
    const remainingBudgetMs = TOTAL_GEMINI_BUDGET_MS - elapsedMs;

    if (i > 0 && remainingBudgetMs < MIN_FALLBACK_BUDGET_MS) {
      break;
    }

    const callTimeoutMs = Math.min(PER_CALL_TIMEOUT_MS, Math.max(MIN_FALLBACK_BUDGET_MS, remainingBudgetMs));

    try {
      return await invokeModelOnce(
        modelName,
        userPrompt,
        systemInstruction,
        payload.servings,
        callTimeoutMs
      );
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      lastErrorMessage = message;

      const isRateLimit = isRateLimitOrQuotaError(error, message);
      const rateLimitInfo = isRateLimit ? classifyRateLimitError(error, message) : null;

      // Jangan fallback/retry untuk error permanen (API key salah, auth gagal, bad request, kuota API benar-benar habis)
      if (!(error instanceof GeminiServiceError) && isPermanentClientError(error, message)) {
        throw mapPermanentOrFinalError(error, message);
      }

      const hasFallback = i < models.length - 1;
      const canFallback =
        hasFallback &&
        (error instanceof GeminiServiceError ||
          isTransientOrFallbackEligible(error, message));

      if (!canFallback) {
        if (error instanceof GeminiServiceError) {
          throw error;
        }
        throw mapPermanentOrFinalError(error, message);
      }

      const reason = isModelNotFoundError(error, message)
        ? 'model tidak tersedia'
        : isTimeoutError(error, message)
          ? 'melebihi batas waktu'
          : rateLimitInfo
            ? rateLimitInfo.reason
            : 'gangguan sementara';

      console.warn(
        `[geminiRecipeService] Model utama "${modelName}" gagal (${reason}), beralih ke 1 model fallback "${models[i + 1]}".`
      );

      // Jeda singkat terukur hanya untuk gangguan sementara non-timeout & non-404 (tetap menjaga sisa budget fallback)
      if (!isModelNotFoundError(error, message) && !isTimeoutError(error, message)) {
        const defaultBackoffMs = FALLBACK_BACKOFF_BASE_MS * Math.pow(2, i);
        const backoffMs =
          rateLimitInfo?.retryDelayMs !== undefined &&
          rateLimitInfo.retryDelayMs > 0 &&
          rateLimitInfo.retryDelayMs <= MAX_RATE_LIMIT_INLINE_WAIT_MS
            ? rateLimitInfo.retryDelayMs
            : defaultBackoffMs;

        if (TOTAL_GEMINI_BUDGET_MS - (Date.now() - startedAt) > MIN_FALLBACK_BUDGET_MS + backoffMs) {
          await sleep(backoffMs);
        }
      }
    }
  }

  console.error('[geminiRecipeService] Gagal setelah mencoba model utama dan fallback:', lastErrorMessage);
  if (lastError instanceof GeminiServiceError) {
    throw lastError;
  }
  throw mapPermanentOrFinalError(lastError, lastErrorMessage);
}
