import type { IncomingMessage } from 'http';
import { handleGetAccountMeRequest } from '../../server/services/accountRequestHandler.ts';
import {
  applyJsonHeaders,
  sendEmpty,
  sendJson,
  type ServerlessResponseLike,
} from '../../server/utils/httpResponse.ts';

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
    const result = await handleGetAccountMeRequest(authHeader);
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
