// server/utils/httpResponse.ts
function applyJsonHeaders(res) {
  if (typeof res.setHeader === "function" && !res.headersSent) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
  }
}
function sendJson(res, statusCode, payload) {
  applyJsonHeaders(res);
  if (typeof res.status === "function" && typeof res.json === "function") {
    const chain = res.status(statusCode);
    if (typeof chain?.json === "function") {
      chain.json(payload);
    } else {
      res.json(payload);
    }
    return;
  }
  res.statusCode = statusCode;
  if (typeof res.end === "function") {
    res.end(JSON.stringify(payload));
  }
}
function sendEmpty(res, statusCode) {
  if (typeof res.status === "function") {
    const chain = res.status(statusCode);
    if (typeof chain?.end === "function") {
      chain.end();
      return;
    }
  }
  res.statusCode = statusCode;
  if (typeof res.end === "function") {
    res.end();
  }
}
export {
  applyJsonHeaders,
  sendEmpty,
  sendJson
};
