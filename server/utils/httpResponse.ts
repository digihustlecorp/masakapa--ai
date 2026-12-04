export interface ServerlessResponseLike {
  statusCode?: number;
  headersSent?: boolean;
  status?: (code: number) => ServerlessResponseLike;
  setHeader?: (name: string, value: string) => void;
  json?: (payload: unknown) => void;
  end?: (chunk?: string) => void;
}

export function applyJsonHeaders(res: ServerlessResponseLike): void {
  if (typeof res.setHeader === 'function' && !res.headersSent) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
  }
}

export function sendJson(
  res: ServerlessResponseLike,
  statusCode: number,
  payload: unknown
): void {
  applyJsonHeaders(res);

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
  if (typeof res.end === 'function') {
    res.end(JSON.stringify(payload));
  }
}

export function sendEmpty(
  res: ServerlessResponseLike,
  statusCode: number
): void {
  if (typeof res.status === 'function') {
    const chain = res.status(statusCode);
    if (typeof chain?.end === 'function') {
      chain.end();
      return;
    }
  }

  res.statusCode = statusCode;
  if (typeof res.end === 'function') {
    res.end();
  }
}
