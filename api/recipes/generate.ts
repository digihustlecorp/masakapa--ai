import type { IncomingMessage } from 'http';
import { handleGenerateRecipesRequest } from '../../server/services/recipeRequestHandler.ts';

interface VercelRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
}

interface VercelResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): void;
  json(payload: unknown): void;
  end(): void;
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({
      error: 'Metode tidak diizinkan. Gunakan permintaan POST untuk membuat rekomendasi resep.',
    });
    return;
  }

  try {
    let body: unknown;
    try {
      body = await readParsedBody(req);
    } catch {
      res.status(400).json({
        error: 'Format data permintaan JSON tidak valid.',
      });
      return;
    }

    const authHeader =
      typeof req.headers.authorization === 'string'
        ? req.headers.authorization
        : undefined;

    const result = await handleGenerateRecipesRequest(body, authHeader);
    res.status(result.statusCode).json(result.body);
  } catch (error) {
    console.error('[/api/recipes/generate] Unhandled serverless error:', error);
    res.status(500).json({
      error: 'Terjadi gangguan pada server saat memproses permintaan resep. Silakan coba lagi.',
    });
  }
}
