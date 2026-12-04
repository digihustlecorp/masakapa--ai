import type { IncomingMessage } from 'http';
import {
  handleAdminListCustomersRequest,
  handleAdminManageCustomerRequest,
} from '../../server/services/adminRequestHandler.ts';

interface VercelRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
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

  const authHeader =
    typeof req.headers.authorization === 'string'
      ? req.headers.authorization
      : undefined;

  try {
    if (req.method === 'GET') {
      let searchEmail: string | undefined;
      if (req.query && typeof req.query.q === 'string') {
        searchEmail = req.query.q;
      } else if (req.url) {
        const parsedUrl = new URL(req.url, 'http://localhost');
        searchEmail = parsedUrl.searchParams.get('q') ?? undefined;
      }
      const result = await handleAdminListCustomersRequest(authHeader, searchEmail);
      res.status(result.statusCode).json(result.body);
      return;
    }

    if (req.method === 'POST') {
      let body: unknown;
      try {
        body = await readParsedBody(req);
      } catch {
        res.status(400).json({ error: 'Format data permintaan JSON tidak valid.' });
        return;
      }
      const result = await handleAdminManageCustomerRequest(body, authHeader);
      res.status(result.statusCode).json(result.body);
      return;
    }

    res.status(405).json({ error: 'Metode tidak diizinkan.' });
  } catch (error) {
    console.error('[/api/admin/customers] Unhandled error:', error);
    res.status(500).json({ error: 'Terjadi gangguan pada endpoint admin.' });
  }
}
