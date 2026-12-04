import type { IncomingMessage } from 'http';
import { handleGenerateRecipesRequest } from '../../server-dist/recipeRequestHandler.mjs';
import {
  applyJsonHeaders,
  sendEmpty,
  sendJson,
} from '../../server-dist/httpResponse.mjs';

interface ServerlessResponseLike {
  statusCode?: number;
  headersSent?: boolean;
  status?: (code: number) => ServerlessResponseLike;
  setHeader?: (name: string, value: string) => void;
  json?: (payload: unknown) => void;
  end?: (chunk?: string) => void;
}

interface VercelRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
}

async function readParsedBody(req: VercelRequest): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      const trimmed = req.body.trim();
      if (!trimmed) return undefined;
      return JSON.parse(trimmed);
    }
    return req.body;
  }

  const chunks: Uint8Array[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return undefined;
  return JSON.parse(raw);
}

export default async function handler(
  req: VercelRequest,
  res: ServerlessResponseLike
) {
  applyJsonHeaders(res);

  if (req.method === 'OPTIONS') {
    sendEmpty(res, 204);
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, {
      error:
        'Metode tidak diizinkan. Gunakan permintaan POST untuk membuat rekomendasi resep.',
    });
    return;
  }

  try {
    let body: unknown;
    try {
      body = await readParsedBody(req);
    } catch {
      sendJson(res, 400, {
        error: 'Format data permintaan JSON tidak valid.',
      });
      return;
    }

    const authHeader =
      typeof req.headers?.authorization === 'string'
        ? req.headers.authorization
        : undefined;
    const cookieHeader =
      typeof req.headers?.cookie === 'string' ? req.headers.cookie : undefined;

    const result = await handleGenerateRecipesRequest(
      body,
      authHeader,
      cookieHeader
    );
    sendJson(res, result.statusCode, result.body);
  } catch (error) {
    const errName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`[/api/recipes/generate] Unhandled serverless error (${errName}).`);
    sendJson(res, 500, {
      error:
        'Terjadi gangguan pada server saat memproses permintaan resep. Silakan coba lagi.',
      code: 'INTERNAL_SERVER_ERROR',
    });
  }
}
