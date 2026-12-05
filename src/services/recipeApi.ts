import type {
  RecipeGenerationRequest,
  RecipeGenerationResponse,
} from '../types/recipe';

const REQUEST_TIMEOUT_MS = 70000;

export class RecipeApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 500, code?: string) {
    super(message);
    this.name = 'RecipeApiError';
    this.status = status;
    this.code = code;
  }
}

export async function generateRecipes(
  payload: RecipeGenerationRequest,
  idToken: string,
  signal?: AbortSignal
): Promise<RecipeGenerationResponse> {
  if (!idToken) {
    throw new RecipeApiError(
      'Silakan masuk ke akun Anda terlebih dahulu untuk menggunakan Chef AI.',
      401,
      'UNAUTHENTICATED'
    );
  }

  const controller = new AbortController();
  let didTimeout = false;

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = window.setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch('/api/recipes/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let data: unknown = null;

    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        if (response.status === 404) {
          throw new RecipeApiError(
            'Endpoint API resep (/api/recipes/generate) tidak ditemukan (404). Pastikan fungsi serverless Vercel sudah terdeploy.',
            404
          );
        }
        if (response.status === 504 || response.status === 502) {
          throw new RecipeApiError(
            `Layanan AI membutuhkan waktu terlalu lama atau sedang sibuk (HTTP ${response.status}). Silakan coba lagi.`,
            response.status
          );
        }
        throw new RecipeApiError(
          `Server tidak memberikan respons JSON yang valid (HTTP ${response.status}). Pastikan endpoint backend dan konfigurasi AI di server sudah aktif.`,
          response.status || 502
        );
      }
    }

    if (!response.ok) {
      const errorObj =
        typeof data === 'object' && data !== null
          ? (data as { message?: unknown; error?: unknown; code?: unknown })
          : null;
      const errorMessage =
        errorObj && typeof errorObj.message === 'string' && errorObj.message
          ? errorObj.message
          : errorObj && typeof errorObj.error === 'string' && errorObj.error
            ? errorObj.error
            : `Gagal membuat rekomendasi resep (HTTP ${response.status}). Silakan coba lagi.`;
      const errorCode =
        errorObj && typeof errorObj.code === 'string' ? errorObj.code : undefined;
      throw new RecipeApiError(errorMessage, response.status, errorCode);
    }

    if (
      typeof data !== 'object' ||
      data === null ||
      !('recipes' in data) ||
      !Array.isArray((data as { recipes: unknown }).recipes) ||
      (data as { recipes: unknown[] }).recipes.length === 0
    ) {
      throw new RecipeApiError(
        'Data rekomendasi resep dari server tidak lengkap. Silakan coba lagi.',
        502
      );
    }

    return data as RecipeGenerationResponse;
  } catch (err) {
    if (err instanceof RecipeApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (didTimeout) {
        throw new RecipeApiError(
          'Permintaan ke server AI melebihi batas waktu. Silakan coba lagi beberapa saat lagi.',
          504
        );
      }
      throw err;
    }
    throw new RecipeApiError(
      'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.',
      503
    );
  } finally {
    window.clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
