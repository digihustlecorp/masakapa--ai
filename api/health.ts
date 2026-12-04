import fs from 'fs';
import path from 'path';

interface ApiRequest {
  method?: string;
}

interface ApiResponse {
  statusCode?: number;
  headersSent?: boolean;
  status?: (code: number) => ApiResponse;
  setHeader?: (name: string, value: string) => void;
  json?: (payload: unknown) => void;
  end?: (chunk?: string) => void;
}

function writeJson(res: ApiResponse, statusCode: number, payload: unknown): void {
  if (typeof res.setHeader === 'function' && !res.headersSent) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
  }
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const chain = res.status(statusCode);
    if (typeof chain?.json === 'function') {
      chain.json(payload);
    } else {
      res.json(payload);
    }
    return;
  }
  res.statusCode = statusCode;
  res.end?.(JSON.stringify(payload));
}

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    writeJson(res, 405, { error: 'Metode tidak diizinkan. Gunakan GET.' });
    return;
  }

  const hasAppletConfigFile = fs.existsSync(
    path.resolve(process.cwd(), 'firebase-applet-config.json')
  );

  writeJson(res, 200, {
    status: 'ok',
    service: 'masak-apa-api',
    runtime: 'vercel',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    firebaseProjectConfigured: Boolean(
      process.env.FIREBASE_PROJECT_ID?.trim() ||
        process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
        hasAppletConfigFile
    ),
    firebaseServiceAccountConfigured: Boolean(
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
        (process.env.FIREBASE_CLIENT_EMAIL?.trim() &&
          process.env.FIREBASE_PRIVATE_KEY?.trim())
    ),
    adminEmailsConfigured: Boolean(
      process.env.ADMIN_EMAILS?.trim() || 'digihustlecorp@gmail.com'
    ),
  });
}
