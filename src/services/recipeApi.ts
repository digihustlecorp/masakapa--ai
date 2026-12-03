import type {
  RecipeGenerationRequest,
  RecipeGenerationResponse,
} from '../types/recipe';

export class RecipeApiError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = 'RecipeApiError';
    this.status = status;
  }
}

export async function generateRecipes(
  payload: RecipeGenerationRequest,
  signal?: AbortSignal
): Promise<RecipeGenerationResponse> {
  const response = await fetch('/api/recipes/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal,
  });

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    throw new RecipeApiError(
      'Server tidak memberikan respons yang valid. Silakan coba beberapa saat lagi.',
      response.status
    );
  }

  if (!response.ok) {
    const errorMessage =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : 'Gagal membuat rekomendasi resep. Silakan coba lagi.';
    throw new RecipeApiError(errorMessage, response.status);
  }

  return data as RecipeGenerationResponse;
}
