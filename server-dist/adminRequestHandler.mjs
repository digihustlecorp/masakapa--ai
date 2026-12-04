// server/services/firebaseServer.ts
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
var NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1e3;
var AuthAccessError = class extends Error {
  constructor(message, statusCode = 403, code = "ACCESS_DENIED") {
    super(message);
    this.name = "AuthAccessError";
    this.statusCode = statusCode;
    this.code = code;
  }
};
var cachedConfig = null;
var cachedAdminApp = null;
var cachedAdminDb = null;
var cachedAppModule = null;
var cachedAuthModule = null;
var cachedFirestoreModule = null;
var hasServiceAccount = false;
async function getFirebaseAppModule() {
  if (cachedAppModule) return cachedAppModule;
  try {
    cachedAppModule = await import("firebase-admin/app");
    return cachedAppModule;
  } catch (err) {
    const errName = err instanceof Error ? err.name : "ModuleLoadError";
    console.error(`[firebaseServer] Failed to load firebase-admin/app (${errName}).`);
    throw new AuthAccessError(
      "Gagal memuat modul Firebase Admin App di server.",
      500,
      "FIREBASE_ADMIN_LOAD_FAILED"
    );
  }
}
async function getFirebaseAuthModule() {
  if (cachedAuthModule) return cachedAuthModule;
  try {
    cachedAuthModule = await import("firebase-admin/auth");
    return cachedAuthModule;
  } catch (err) {
    const errName = err instanceof Error ? err.name : "ModuleLoadError";
    console.error(`[firebaseServer] Failed to load firebase-admin/auth (${errName}).`);
    throw new AuthAccessError(
      "Gagal memuat modul Firebase Admin Auth di server.",
      500,
      "FIREBASE_AUTH_LOAD_FAILED"
    );
  }
}
function resolveSafeModuleDir() {
  try {
    if (typeof __dirname === "string" && __dirname.length > 0) {
      return __dirname;
    }
  } catch {
  }
  try {
    const metaUrl = import.meta?.url;
    if (typeof metaUrl === "string" && metaUrl.startsWith("file:")) {
      return path.dirname(fileURLToPath(metaUrl));
    }
  } catch {
  }
  return null;
}
function stripOuterQuotes(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith("'") && trimmed.endsWith("'") || trimmed.startsWith('"') && trimmed.endsWith('"')) {
    const inner = trimmed.slice(1, -1).trim();
    if (trimmed.startsWith("'") || inner.startsWith("{") || inner.startsWith("eyJ")) {
      return inner;
    }
  }
  return trimmed;
}
function tryJsonParseServiceAccount(input) {
  const candidates = [input];
  const escapedControlNewlines = input.replace(/\r?\n/g, "\\n");
  if (escapedControlNewlines !== input) {
    candidates.push(escapedControlNewlines);
  }
  for (const candidate of candidates) {
    try {
      let parsed = JSON.parse(candidate);
      if (typeof parsed === "string") {
        parsed = JSON.parse(parsed);
      }
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
    }
  }
  return null;
}
function normalizePrivateKey(rawKey) {
  return rawKey.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
}
function loadConfigFileOnly() {
  const safeDir = resolveSafeModuleDir();
  const candidatePaths = [
    path.resolve(process.cwd(), "firebase-applet-config.json"),
    ...safeDir ? [path.resolve(safeDir, "../../firebase-applet-config.json")] : [],
    ...safeDir ? [path.resolve(safeDir, "../firebase-applet-config.json")] : [],
    path.resolve(process.cwd(), "../firebase-applet-config.json")
  ];
  for (const configPath of candidatePaths) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(
          fs.readFileSync(configPath, "utf8")
        );
        if (parsed && typeof parsed === "object") {
          return parsed;
        }
      }
    } catch {
    }
  }
  return {};
}
function parseServiceAccountFromEnv() {
  const rawEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawEnv) {
    let cleaned = stripOuterQuotes(rawEnv);
    if (!cleaned.startsWith("{")) {
      try {
        const decoded = Buffer.from(cleaned, "base64").toString("utf8").trim();
        if (decoded.startsWith("{")) {
          cleaned = decoded;
        }
      } catch {
      }
    }
    const parsedObj = tryJsonParseServiceAccount(cleaned);
    if (!parsedObj) {
      console.error(
        "[firebaseServer] FIREBASE_SERVICE_ACCOUNT_JSON gagal diparsing sebagai objek JSON."
      );
      throw new AuthAccessError(
        "Konfigurasi kredensial server Firebase (FIREBASE_SERVICE_ACCOUNT_JSON) tidak valid. Pastikan berisi JSON Service Account yang utuh.",
        500,
        "INVALID_SERVICE_ACCOUNT"
      );
    }
    const projectId = String(parsedObj.project_id ?? parsedObj.projectId ?? "").trim();
    const clientEmail = String(parsedObj.client_email ?? parsedObj.clientEmail ?? "").trim();
    const rawPrivateKey = String(parsedObj.private_key ?? parsedObj.privateKey ?? "").trim();
    const privateKey = normalizePrivateKey(rawPrivateKey);
    if (!projectId || !clientEmail || !privateKey) {
      console.error(
        "[firebaseServer] FIREBASE_SERVICE_ACCOUNT_JSON missing required fields:",
        JSON.stringify({
          hasProjectId: Boolean(projectId),
          hasClientEmail: Boolean(clientEmail),
          hasPrivateKey: Boolean(privateKey)
        })
      );
      throw new AuthAccessError(
        "Kredensial server Firebase tidak lengkap (pastikan project_id, client_email, dan private_key tersedia).",
        500,
        "INVALID_SERVICE_ACCOUNT"
      );
    }
    if (!privateKey.includes("BEGIN") || !privateKey.includes("PRIVATE KEY")) {
      console.error(
        "[firebaseServer] FIREBASE_SERVICE_ACCOUNT_JSON private_key is not in valid PEM format."
      );
      throw new AuthAccessError(
        "Format private_key pada kredensial Firebase server tidak valid.",
        500,
        "INVALID_SERVICE_ACCOUNT"
      );
    }
    return {
      projectId,
      serviceAccount: {
        projectId,
        clientEmail,
        privateKey,
        project_id: projectId,
        client_email: clientEmail,
        private_key: privateKey
      }
    };
  }
  const splitProjectId = process.env.FIREBASE_PROJECT_ID?.trim() || "";
  const splitClientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() || "";
  const splitPrivateKeyRaw = process.env.FIREBASE_PRIVATE_KEY?.trim() || "";
  if (splitClientEmail && splitPrivateKeyRaw) {
    const privateKey = normalizePrivateKey(stripOuterQuotes(splitPrivateKeyRaw));
    if (!privateKey.includes("BEGIN") || !privateKey.includes("PRIVATE KEY")) {
      console.error("[firebaseServer] FIREBASE_PRIVATE_KEY is not in valid PEM format.");
      throw new AuthAccessError(
        "Format FIREBASE_PRIVATE_KEY tidak valid.",
        500,
        "INVALID_SERVICE_ACCOUNT"
      );
    }
    const projectId = splitProjectId || loadConfigFileOnly().projectId || "";
    if (!projectId) {
      throw new AuthAccessError(
        "FIREBASE_PROJECT_ID wajib diisi saat menggunakan FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY.",
        500,
        "FIREBASE_NOT_CONFIGURED"
      );
    }
    return {
      projectId,
      serviceAccount: {
        projectId,
        clientEmail: splitClientEmail,
        privateKey,
        project_id: projectId,
        client_email: splitClientEmail,
        private_key: privateKey
      }
    };
  }
  return null;
}
function loadFirebaseConfig(serviceAccountProjectId) {
  if (cachedConfig) return cachedConfig;
  const envProjectId = process.env.FIREBASE_PROJECT_ID?.trim() || process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const envDbId = process.env.FIREBASE_DATABASE_ID?.trim() || process.env.VITE_FIREBASE_DATABASE_ID?.trim();
  const fileConfig = loadConfigFileOnly();
  const projectId = envProjectId || fileConfig.projectId || serviceAccountProjectId || "";
  if (!projectId || projectId === "remixed-project-id") {
    throw new AuthAccessError(
      "Konfigurasi Firebase projectId belum tersedia di server.",
      503,
      "FIREBASE_NOT_CONFIGURED"
    );
  }
  const firestoreDatabaseId = envDbId || fileConfig.firestoreDatabaseId || "(default)";
  cachedConfig = { projectId, firestoreDatabaseId };
  return cachedConfig;
}
async function getFirebaseAdminApp() {
  const parsedCreds = parseServiceAccountFromEnv();
  const config = loadFirebaseConfig(parsedCreds?.projectId);
  const appMod = await getFirebaseAppModule();
  if (!cachedAdminApp) {
    const existingApps = appMod.getApps();
    if (existingApps.length > 0) {
      cachedAdminApp = appMod.getApp();
      hasServiceAccount = Boolean(
        cachedAdminApp.options?.credential
      );
    } else if (parsedCreds) {
      try {
        cachedAdminApp = appMod.initializeApp({
          credential: appMod.cert(parsedCreds.serviceAccount),
          projectId: config.projectId
        });
        hasServiceAccount = true;
      } catch (err) {
        const errName = err instanceof Error ? err.name : "CredentialInitError";
        console.error(
          `[firebaseServer] Gagal menginisialisasi Firebase Admin credential (${errName}).`
        );
        throw new AuthAccessError(
          "Gagal menginisialisasi kredensial server Firebase. Periksa kembali format FIREBASE_SERVICE_ACCOUNT_JSON.",
          500,
          "INVALID_SERVICE_ACCOUNT"
        );
      }
    } else {
      cachedAdminApp = appMod.initializeApp({
        projectId: config.projectId
      });
      hasServiceAccount = false;
    }
  }
  return { app: cachedAdminApp, config, hasServiceAccount };
}
async function getAdminDbAndModule() {
  const { app, config, hasServiceAccount: canUseAdminDb } = await getFirebaseAdminApp();
  if (!canUseAdminDb) {
    return { db: null, firestoreMod: null, config };
  }
  try {
    if (!cachedFirestoreModule) {
      cachedFirestoreModule = await import("firebase-admin/firestore");
    }
    if (!cachedAdminDb) {
      const dbId = config.firestoreDatabaseId;
      cachedAdminDb = dbId && dbId !== "(default)" ? cachedFirestoreModule.getFirestore(app, dbId) : cachedFirestoreModule.getFirestore(app);
    }
    return { db: cachedAdminDb, firestoreMod: cachedFirestoreModule, config };
  } catch (err) {
    const errName = err instanceof Error ? err.name : "FirestoreInitError";
    console.error(`[firebaseServer] Gagal menginisialisasi Firestore Admin SDK (${errName}).`);
    throw new AuthAccessError(
      "Gagal menginisialisasi layanan Firestore di server.",
      500,
      "FIRESTORE_INIT_FAILED"
    );
  }
}
function getAdminEmails() {
  const raw = process.env.ADMIN_EMAILS?.trim() || "digihustlecorp@gmail.com";
  return raw.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}
function isServerAdmin(caller) {
  if (!caller.email || !caller.emailVerified) {
    return false;
  }
  const admins = getAdminEmails();
  return admins.includes(caller.email.toLowerCase());
}
function extractTokenFromCookie(cookieHeader) {
  if (!cookieHeader) return null;
  const targetCookieNames = /* @__PURE__ */ new Set([
    "firebase_id_token",
    "__session",
    "idToken",
    "auth_token"
  ]);
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    if (!targetCookieNames.has(key)) continue;
    const rawVal = pair.slice(eqIndex + 1).trim();
    if (!rawVal) continue;
    try {
      const decoded = decodeURIComponent(rawVal).trim();
      if (decoded) return decoded;
    } catch {
      return rawVal;
    }
  }
  return null;
}
function extractAuthToken(authorizationHeader, cookieHeader) {
  if (typeof authorizationHeader === "string") {
    const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
    if (match && match[1]) {
      const token = match[1].trim();
      if (token) return token;
    }
  }
  return extractTokenFromCookie(cookieHeader);
}
async function verifyCallerToken(authorizationHeader, cookieHeader) {
  const token = extractAuthToken(authorizationHeader, cookieHeader);
  if (!token) {
    throw new AuthAccessError(
      "Silakan masuk ke akun Anda terlebih dahulu untuk menggunakan fitur ini.",
      401,
      "UNAUTHENTICATED"
    );
  }
  const { app } = await getFirebaseAdminApp();
  const authMod = await getFirebaseAuthModule();
  try {
    const decoded = await authMod.getAuth(app).verifyIdToken(token);
    const email = (decoded.email ?? "").toLowerCase();
    const displayName = typeof decoded.name === "string" && decoded.name.trim() ? decoded.name.trim() : email.split("@")[0] || "Pelanggan";
    return {
      uid: decoded.uid,
      email,
      name: displayName.slice(0, 100),
      emailVerified: Boolean(decoded.email_verified),
      rawToken: token
    };
  } catch (err) {
    if (err instanceof AuthAccessError) {
      throw err;
    }
    const errCode = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
    const msg = err instanceof Error ? err.message : String(err);
    if (errCode === "auth/id-token-expired" || errCode === "auth/session-cookie-expired" || msg.toLowerCase().includes("expired")) {
      throw new AuthAccessError(
        "Sesi login Anda telah berakhir. Silakan masuk kembali.",
        401,
        "TOKEN_EXPIRED"
      );
    }
    if (errCode === "auth/argument-error" || errCode === "auth/invalid-id-token" || errCode === "auth/id-token-revoked") {
      throw new AuthAccessError(
        "Sesi autentikasi tidak valid. Silakan keluar dan masuk kembali.",
        401,
        "INVALID_TOKEN"
      );
    }
    console.error(`[firebaseServer] Token verification failed (${errCode || "UNKNOWN"}).`);
    throw new AuthAccessError(
      "Sesi autentikasi tidak valid. Silakan keluar dan masuk kembali.",
      401,
      "INVALID_TOKEN"
    );
  }
}
function toIsoStringOrNull(val) {
  if (!val) return null;
  if (typeof val === "string") {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString();
  }
  if (typeof val === "object" && val !== null && "toDate" in val) {
    const fn = val.toDate;
    if (typeof fn === "function") {
      const d = fn.call(val);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
  }
  return null;
}
function computeEffectiveStatus(rawStatus, expiryIso, nowMs) {
  const normalized = rawStatus === "active" || rawStatus === "expired" || rawStatus === "suspended" ? rawStatus : "pending";
  if (normalized === "suspended") {
    return { status: normalized, effectiveStatus: "suspended", remainingDays: 0 };
  }
  if (normalized === "pending") {
    return { status: normalized, effectiveStatus: "pending", remainingDays: null };
  }
  if (normalized === "expired") {
    return { status: normalized, effectiveStatus: "expired", remainingDays: 0 };
  }
  if (!expiryIso) {
    return { status: normalized, effectiveStatus: "expired", remainingDays: 0 };
  }
  const expiryMs = new Date(expiryIso).getTime();
  if (Number.isNaN(expiryMs) || expiryMs <= nowMs) {
    return { status: normalized, effectiveStatus: "expired", remainingDays: 0 };
  }
  const remainingDays = Math.ceil((expiryMs - nowMs) / (24 * 60 * 60 * 1e3));
  return { status: normalized, effectiveStatus: "active", remainingDays };
}
function decodeRestValue(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  return null;
}
function mapRawFieldsToCustomer(uid, raw, usageLogsCount, nowMs) {
  const activationDate = toIsoStringOrNull(raw.activationDate);
  const expiryDate = toIsoStringOrNull(raw.expiryDate);
  const createdAt = toIsoStringOrNull(raw.createdAt);
  const updatedAt = toIsoStringOrNull(raw.updatedAt);
  const { status, effectiveStatus, remainingDays } = computeEffectiveStatus(
    String(raw.status ?? "pending"),
    expiryDate,
    nowMs
  );
  const aiQuotaLimit = typeof raw.aiQuotaLimit === "number" && Number.isFinite(raw.aiQuotaLimit) ? raw.aiQuotaLimit : 30;
  const storedUsage = typeof raw.aiUsageCount === "number" && Number.isFinite(raw.aiUsageCount) ? raw.aiUsageCount : 0;
  return {
    uid: String(raw.uid ?? uid),
    nama: String(raw.nama ?? "Pelanggan"),
    email: String(raw.email ?? ""),
    status,
    effectiveStatus,
    activationDate,
    expiryDate,
    aiQuotaLimit,
    aiUsageCount: Math.max(storedUsage, usageLogsCount),
    remainingDays,
    createdAt,
    updatedAt
  };
}
function restDocToMap(doc) {
  const id = doc.name.split("/").pop() ?? "";
  const data = {};
  if (doc.fields) {
    for (const [k, v] of Object.entries(doc.fields)) {
      data[k] = decodeRestValue(v);
    }
  }
  return { id, data };
}
function getRestBaseUrl(config) {
  const dbId = encodeURIComponent(config.firestoreDatabaseId || "(default)");
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${dbId}/documents`;
}
async function restGetDocument(config, idToken, docPath) {
  const url = `${getRestBaseUrl(config)}/${docPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` }
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new AuthAccessError(
      `Gagal membaca data akun dari Firestore (${res.status}). ${errText.includes("PERMISSION_DENIED") ? "Pastikan aturan akses Firestore aktif." : ""}`,
      res.status === 403 ? 403 : 502,
      "FIRESTORE_READ_ERROR"
    );
  }
  return await res.json();
}
async function restQueryUsageCountByUid(config, idToken, uid) {
  const dbId = encodeURIComponent(config.firestoreDatabaseId || "(default)");
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${dbId}/documents:runQuery`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "ai_usage_logs" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "uid" },
            op: "EQUAL",
            value: { stringValue: uid }
          }
        },
        select: { fields: [{ fieldPath: "uid" }] }
      }
    })
  });
  if (!res.ok) return 0;
  const rows = await res.json();
  return rows.filter((row) => Boolean(row.document)).length;
}
function mapAdminFirestoreError(err, context) {
  if (err instanceof AuthAccessError) return err;
  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "UNKNOWN";
  console.error(`[firebaseServer] Admin Firestore error during ${context} (code: ${code}).`);
  return new AuthAccessError(
    `Gagal mengakses database Firestore di server (kode: ${code}). Pastikan FIREBASE_SERVICE_ACCOUNT_JSON memiliki izin akses Firestore pada project yang benar.`,
    502,
    "FIRESTORE_ADMIN_ERROR"
  );
}
async function getCustomerRecordForCaller(caller) {
  const { db, config } = await getAdminDbAndModule();
  const nowMs = Date.now();
  if (db) {
    try {
      const snap = await db.collection("customers").doc(caller.uid).get();
      if (!snap.exists) return null;
      const raw = snap.data();
      const logsSnap = await db.collection("ai_usage_logs").where("uid", "==", caller.uid).select("uid").get();
      return mapRawFieldsToCustomer(caller.uid, raw, logsSnap.size, nowMs);
    } catch (err) {
      throw mapAdminFirestoreError(err, "getCustomerRecordForCaller");
    }
  }
  const restDoc = await restGetDocument(config, caller.rawToken, `customers/${caller.uid}`);
  if (!restDoc) return null;
  const { data } = restDocToMap(restDoc);
  const usageCount = await restQueryUsageCountByUid(config, caller.rawToken, caller.uid);
  return mapRawFieldsToCustomer(caller.uid, data, usageCount, nowMs);
}
async function adminListCustomers(caller, searchQuery) {
  if (!isServerAdmin(caller)) {
    throw new AuthAccessError(
      "Akses ditolak. Hanya akun admin terverifikasi yang dapat membuka data pelanggan.",
      403,
      "ADMIN_ONLY"
    );
  }
  const { db, config } = await getAdminDbAndModule();
  const nowMs = Date.now();
  const usageMap = /* @__PURE__ */ new Map();
  const customers = [];
  if (db) {
    try {
      const [custSnap, logsSnap] = await Promise.all([
        db.collection("customers").get(),
        db.collection("ai_usage_logs").select("uid").get()
      ]);
      logsSnap.forEach((doc) => {
        const uid = String(doc.get("uid") ?? "");
        if (uid) usageMap.set(uid, (usageMap.get(uid) ?? 0) + 1);
      });
      custSnap.forEach((doc) => {
        const raw = doc.data();
        customers.push(
          mapRawFieldsToCustomer(doc.id, raw, usageMap.get(doc.id) ?? 0, nowMs)
        );
      });
    } catch (err) {
      throw mapAdminFirestoreError(err, "adminListCustomers");
    }
  } else {
    const baseUrl = getRestBaseUrl(config);
    const [custRes, logsRes] = await Promise.all([
      fetch(`${baseUrl}/customers?pageSize=200`, {
        headers: { Authorization: `Bearer ${caller.rawToken}` }
      }),
      fetch(`${baseUrl}/ai_usage_logs?pageSize=500`, {
        headers: { Authorization: `Bearer ${caller.rawToken}` }
      })
    ]);
    if (!custRes.ok) {
      throw new AuthAccessError(
        "Gagal memuat daftar pelanggan dari Firestore. Pastikan akun admin sudah terverifikasi.",
        custRes.status === 403 ? 403 : 502,
        "ADMIN_LIST_FAILED"
      );
    }
    if (logsRes.ok) {
      const logsJson = await logsRes.json();
      for (const doc of logsJson.documents ?? []) {
        const { data } = restDocToMap(doc);
        const uid = String(data.uid ?? "");
        if (uid) usageMap.set(uid, (usageMap.get(uid) ?? 0) + 1);
      }
    }
    const custJson = await custRes.json();
    for (const doc of custJson.documents ?? []) {
      const { id, data } = restDocToMap(doc);
      customers.push(mapRawFieldsToCustomer(id, data, usageMap.get(id) ?? 0, nowMs));
    }
  }
  const normalizedSearch = searchQuery?.trim().toLowerCase() ?? "";
  const filtered = normalizedSearch ? customers.filter(
    (c) => c.email.toLowerCase().includes(normalizedSearch) || c.nama.toLowerCase().includes(normalizedSearch)
  ) : customers;
  filtered.sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tB - tA;
  });
  return filtered;
}
async function adminManageCustomer(caller, targetUid, action, aiQuotaLimit) {
  if (!isServerAdmin(caller)) {
    throw new AuthAccessError(
      "Akses ditolak. Hanya akun admin yang dapat mengubah status atau kuota pelanggan.",
      403,
      "ADMIN_ONLY"
    );
  }
  const cleanUid = targetUid.trim();
  if (!cleanUid || !/^[a-zA-Z0-9_\-]+$/.test(cleanUid)) {
    throw new AuthAccessError("ID pelanggan tidak valid.", 400, "INVALID_CUSTOMER_ID");
  }
  const { db, firestoreMod, config } = await getAdminDbAndModule();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiryIso = new Date(nowMs + NINETY_DAYS_MS).toISOString();
  let existingData = null;
  if (db) {
    try {
      const snap = await db.collection("customers").doc(cleanUid).get();
      if (snap.exists) existingData = snap.data();
    } catch (err) {
      throw mapAdminFirestoreError(err, "adminManageCustomer:read");
    }
  } else {
    const restDoc = await restGetDocument(config, caller.rawToken, `customers/${cleanUid}`);
    if (restDoc) existingData = restDocToMap(restDoc).data;
  }
  if (!existingData) {
    throw new AuthAccessError("Pelanggan tidak ditemukan.", 404, "CUSTOMER_NOT_FOUND");
  }
  const existingCustomer = mapRawFieldsToCustomer(cleanUid, existingData, 0, nowMs);
  let nextStatus = existingCustomer.status;
  let nextActivationIso = existingCustomer.activationDate;
  let nextExpiryIso = existingCustomer.expiryDate;
  let nextQuotaLimit = existingCustomer.aiQuotaLimit;
  if (action === "activate_90_days") {
    nextStatus = "active";
    nextActivationIso = nowIso;
    nextExpiryIso = expiryIso;
  } else if (action === "suspend") {
    nextStatus = "suspended";
  } else if (action === "reactivate") {
    const currentExpiryMs = existingCustomer.expiryDate ? new Date(existingCustomer.expiryDate).getTime() : 0;
    if (currentExpiryMs > nowMs) {
      nextStatus = "active";
    } else {
      nextStatus = "active";
      nextActivationIso = nowIso;
      nextExpiryIso = expiryIso;
    }
  } else if (action === "update_quota") {
    const parsedQuota = Number(aiQuotaLimit);
    if (!Number.isInteger(parsedQuota) || parsedQuota < 0 || parsedQuota > 1e4) {
      throw new AuthAccessError(
        "Kuota AI harus berupa bilangan bulat antara 0 hingga 10.000.",
        400,
        "INVALID_QUOTA"
      );
    }
    nextQuotaLimit = parsedQuota;
  } else {
    throw new AuthAccessError("Tindakan admin tidak dikenali.", 400, "INVALID_ACTION");
  }
  if (db && firestoreMod) {
    try {
      await db.collection("customers").doc(cleanUid).update({
        status: nextStatus,
        activationDate: nextActivationIso ? firestoreMod.Timestamp.fromDate(new Date(nextActivationIso)) : null,
        expiryDate: nextExpiryIso ? firestoreMod.Timestamp.fromDate(new Date(nextExpiryIso)) : null,
        aiQuotaLimit: nextQuotaLimit,
        updatedAt: firestoreMod.FieldValue.serverTimestamp()
      });
    } catch (err) {
      throw mapAdminFirestoreError(err, "adminManageCustomer:update");
    }
  } else {
    const dbIdRaw = config.firestoreDatabaseId || "(default)";
    const dbId = encodeURIComponent(dbIdRaw);
    const fullDocName = `projects/${config.projectId}/databases/${dbIdRaw}/documents/customers/${cleanUid}`;
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${dbId}/documents:commit`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${caller.rawToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: fullDocName,
              fields: {
                status: { stringValue: nextStatus },
                activationDate: nextActivationIso ? { timestampValue: nextActivationIso } : { nullValue: null },
                expiryDate: nextExpiryIso ? { timestampValue: nextExpiryIso } : { nullValue: null },
                aiQuotaLimit: { integerValue: String(nextQuotaLimit) }
              }
            },
            updateMask: {
              fieldPaths: ["status", "activationDate", "expiryDate", "aiQuotaLimit"]
            },
            currentDocument: { exists: true },
            updateTransforms: [
              {
                fieldPath: "updatedAt",
                setToServerValue: "REQUEST_TIME"
              }
            ]
          }
        ]
      })
    });
    if (!res.ok) {
      console.error("[firebaseServer] adminManageCustomer REST failed with status:", res.status);
      throw new AuthAccessError(
        "Gagal memperbarui data pelanggan di Firestore.",
        res.status === 403 ? 403 : 502,
        "ADMIN_UPDATE_FAILED"
      );
    }
  }
  const refreshed = await getCustomerRecordForCaller({
    ...caller,
    uid: cleanUid
  });
  if (!refreshed) {
    throw new AuthAccessError("Gagal memuat ulang profil pelanggan.", 500, "REFRESH_FAILED");
  }
  return refreshed;
}

// server/services/adminRequestHandler.ts
function buildAuthAccessErrorResponse(err) {
  if (err.statusCode === 401) {
    return {
      statusCode: 401,
      body: {
        error: err.code || "UNAUTHENTICATED",
        code: err.code || "UNAUTHENTICATED",
        message: err.message
      }
    };
  }
  return {
    statusCode: err.statusCode,
    body: {
      error: err.message,
      code: err.code,
      message: err.message
    }
  };
}
async function handleAdminListCustomersRequest(authorizationHeader, searchEmail, cookieHeader) {
  try {
    const caller = await verifyCallerToken(authorizationHeader, cookieHeader);
    const customers = await adminListCustomers(caller, searchEmail);
    return {
      statusCode: 200,
      body: {
        customers,
        serverTime: (/* @__PURE__ */ new Date()).toISOString()
      }
    };
  } catch (error) {
    if (error instanceof AuthAccessError) {
      return buildAuthAccessErrorResponse(error);
    }
    const errName = error instanceof Error ? error.name : "UnexpectedError";
    console.error(`[admin/customers GET] Unexpected error (${errName}).`);
    return {
      statusCode: 500,
      body: { error: "Gagal mengambil daftar pelanggan dari server." }
    };
  }
}
async function handleAdminManageCustomerRequest(rawBody, authorizationHeader, cookieHeader) {
  try {
    const caller = await verifyCallerToken(authorizationHeader, cookieHeader);
    const body = rawBody;
    if (!body || typeof body !== "object") {
      return {
        statusCode: 400,
        body: { error: "Permintaan admin tidak valid." }
      };
    }
    const uid = typeof body.uid === "string" ? body.uid.trim() : "";
    const action = body.action;
    if (!uid || action !== "activate_90_days" && action !== "suspend" && action !== "reactivate" && action !== "update_quota") {
      return {
        statusCode: 400,
        body: { error: "Parameter uid atau action admin tidak valid." }
      };
    }
    const updated = await adminManageCustomer(
      caller,
      uid,
      action,
      body.aiQuotaLimit
    );
    return {
      statusCode: 200,
      body: {
        customer: updated,
        serverTime: (/* @__PURE__ */ new Date()).toISOString()
      }
    };
  } catch (error) {
    if (error instanceof AuthAccessError) {
      return buildAuthAccessErrorResponse(error);
    }
    const errName = error instanceof Error ? error.name : "UnexpectedError";
    console.error(`[admin/customers POST] Unexpected error (${errName}).`);
    return {
      statusCode: 500,
      body: { error: "Gagal memperbarui data pelanggan di server." }
    };
  }
}
export {
  handleAdminListCustomersRequest,
  handleAdminManageCustomerRequest
};
