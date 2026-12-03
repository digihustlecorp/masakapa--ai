interface ApiRequest {
  method?: string;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string): void;
  json(payload: unknown): void;
}

export default function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Metode tidak diizinkan. Gunakan GET.' });
    return;
  }

  res.status(200).json({
    status: 'ok',
    service: 'masak-apa-api',
    runtime: 'vercel',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
}
