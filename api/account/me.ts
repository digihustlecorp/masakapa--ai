import type { IncomingMessage } from 'http';
import { handleGetAccountMeRequest } from '../../server/services/accountRequestHandler.ts';

interface VercelRequest extends IncomingMessage {
  method?: string;
}

interface VercelResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): void;
  json(payload: unknown): void;
  end(): void;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Metode tidak diizinkan. Gunakan GET.' });
    return;
  }

  try {
    const authHeader =
      typeof req.headers.authorization === 'string'
        ? req.headers.authorization
        : undefined;
    const result = await handleGetAccountMeRequest(authHeader);
    res.status(result.statusCode).json(result.body);
  } catch (error) {
    console.error('[/api/account/me] Unhandled error:', error);
    res.status(500).json({ error: 'Gagal memuat status akun.' });
  }
}
