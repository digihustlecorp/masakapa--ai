import type { IncomingMessage } from 'http';
import { handleGetAccountMeRequest } from '../../server-dist/accountRequestHandler.mjs';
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

  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Metode tidak diizinkan. Gunakan GET.' });
    return;
  }

  try {
    const authHeader =
      typeof req.headers?.authorization === 'string'
        ? req.headers.authorization
        : undefined;
    const cookieHeader =
      typeof req.headers?.cookie === 'string' ? req.headers.cookie : undefined;
    const result = await handleGetAccountMeRequest(authHeader, cookieHeader);
    sendJson(res, result.statusCode, result.body);
  } catch (error) {
    const errName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`[/api/account/me] Unhandled error (${errName}).`);
    sendJson(res, 500, {
      error: 'Gagal memuat status akun dari server.',
      code: 'INTERNAL_SERVER_ERROR',
    });
  }
}
