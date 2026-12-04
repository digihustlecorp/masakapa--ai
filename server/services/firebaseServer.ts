import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import type {
  AdminActionType,
  CustomerAccessStatus,
  CustomerQuotaInfo,
  CustomerRecord,
} from '../types.ts';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

interface ParsedServiceAccountCredentials {
  serviceAccount: ServiceAccount & {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };
  projectId: string;
}

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  rawToken: string;
}

export class AuthAccessError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 403, code = 'ACCESS_DENIED') {
    super(message);
    this.name = 'AuthAccessError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedConfig: FirebaseAppletConfig | null = null;
let cachedAdminApp: App | null = null;
let cachedAdminDb: Firestore | null = null;
let cachedFirestoreModule: typeof import('firebase-admin/firestore') | null = null;
let hasServiceAccount = false;

/**
 * Resolve module directory safely in BOTH ESM (tsx / Node ESM) and CJS (Vercel @vercel/node / esbuild).
 * Never throws when import.meta.url is undefined in CommonJS bundles.
 */
function resolveSafeModuleDir(): string | null {
  try {
    if (typeof __dirname === 'string' && __dirname.length > 0) {
      return __dirname;
    }
  } catch {
    // Ignore ReferenceError in strict ESM
  }

  try {
    const metaUrl = import.meta?.url;
    if (typeof metaUrl === 'string' && metaUrl.startsWith('file:')) {
      return path.dirname(fileURLToPath(metaUrl));
    }
  } catch {
    // Ignore when import.meta.url is unavailable in CJS
  }

  return null;
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    // Only strip outer single quotes, or double quotes if inner content starts with { (double-wrapped)
    const inner = trimmed.slice(1, -1).trim();
    if (trimmed.startsWith("'") || inner.startsWith('{') || inner.startsWith('eyJ')) {
      return inner;
    }
  }
  return trimmed;
}

function tryJsonParseServiceAccount(input: string): Record<string, unknown> | null {
  const candidates: string[] = [input];

  // Handle raw literal newlines accidentally pasted inside JSON string values (e.g. private_key)
  const escapedControlNewlines = input.replace(/\r?\n/g, '\\n');
  if (escapedControlNewlines !== input) {
    candidates.push(escapedControlNewlines);
  }

  for (const candidate of candidates) {
    try {
      let parsed: unknown = JSON.parse(candidate);
      if (typeof parsed === 'string') {
        parsed = JSON.parse(parsed);
      }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }

  return null;
}

function normalizePrivateKey(rawKey: string): string {
  return rawKey
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
}

function parseServiceAccountFromEnv(): ParsedServiceAccountCredentials | null {
  const rawEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();

  if (rawEnv) {
    let cleaned = stripOuterQuotes(rawEnv);

    // Support base64-encoded service account JSON
    if (!cleaned.startsWith('{')) {
      try {
        const decoded = Buffer.from(cleaned, 'base64').toString('utf8').trim();
        if (decoded.startsWith('{')) {
          cleaned = decoded;
        }
      } catch {
        // Not valid base64; will fail JSON parsing below with a safe diagnostic error
      }
    }

    const parsedObj = tryJsonParseServiceAccount(cleaned);
    if (!parsedObj) {
      console.error(
        '[firebaseServer] FIREBASE_SERVICE_ACCOUNT_JSON gagal diparsing sebagai objek JSON.'
      );
      throw new AuthAccessError(
        'Konfigurasi kredensial server Firebase (FIREBASE_SERVICE_ACCOUNT_JSON) tidak valid. Pastikan berisi JSON Service Account yang utuh.',
        500,
        'INVALID_SERVICE_ACCOUNT'
      );
    }

    const projectId = String(parsedObj.project_id ?? parsedObj.projectId ?? '').trim();
    const clientEmail = String(parsedObj.client_email ?? parsedObj.clientEmail ?? '').trim();
    const rawPrivateKey = String(parsedObj.private_key ?? parsedObj.privateKey ?? '').trim();
    const privateKey = normalizePrivateKey(rawPrivateKey);

    if (!projectId || !clientEmail || !privateKey) {
      console.error(
        '[firebaseServer] FIREBASE_SERVICE_ACCOUNT_JSON missing required fields:',
        JSON.stringify({
          hasProjectId: Boolean(projectId),
          hasClientEmail: Boolean(clientEmail),
          hasPrivateKey: Boolean(privateKey),
        })
      );
      throw new AuthAccessError(
        'Kredensial server Firebase tidak lengkap (pastikan project_id, client_email, dan private_key tersedia).',
        500,
        'INVALID_SERVICE_ACCOUNT'
      );
    }

    if (!privateKey.includes('BEGIN') || !privateKey.includes('PRIVATE KEY')) {
      console.error(
        '[firebaseServer] FIREBASE_SERVICE_ACCOUNT_JSON private_key is not in valid PEM format.'
      );
      throw new AuthAccessError(
        'Format private_key pada kredensial Firebase server tidak valid.',
        500,
        'INVALID_SERVICE_ACCOUNT'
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
        private_key: privateKey,
      },
    };
  }

  // Optional fallback: separate server environment variables
  const splitProjectId = process.env.FIREBASE_PROJECT_ID?.trim() || '';
  const splitClientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() || '';
  const splitPrivateKeyRaw = process.env.FIREBASE_PRIVATE_KEY?.trim() || '';

  if (splitClientEmail && splitPrivateKeyRaw) {
    const privateKey = normalizePrivateKey(stripOuterQuotes(splitPrivateKeyRaw));
    if (!privateKey.includes('BEGIN') || !privateKey.includes('PRIVATE KEY')) {
      console.error('[firebaseServer] FIREBASE_PRIVATE_KEY is not in valid PEM format.');
      throw new AuthAccessError(
        'Format FIREBASE_PRIVATE_KEY tidak valid.',
        500,
        'INVALID_SERVICE_ACCOUNT'
      );
    }
    const projectId = splitProjectId || loadConfigFileOnly().projectId || '';
    if (!projectId) {
      throw new AuthAccessError(
        'FIREBASE_PROJECT_ID wajib diisi saat menggunakan FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY.',
        500,
        'FIREBASE_NOT_CONFIGURED'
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
        private_key: privateKey,
      },
    };
  }

  return null;
}

function loadConfigFileOnly(): Partial<FirebaseAppletConfig> {
  const safeDir = resolveSafeModuleDir();
  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ...(safeDir ? [path.resolve(safeDir, '../../firebase-applet-config.json')] : []),
    path.resolve(process.cwd(), '../firebase-applet-config.json'),
  ];

  for (const configPath of candidatePaths) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(
          fs.readFileSync(configPath, 'utf8')
        ) as Partial<FirebaseAppletConfig>;
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch {
      // Continue checking fallback path
    }
  }

  return {};
}

function loadFirebaseConfig(serviceAccountProjectId?: string): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;

  const envProjectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const envDbId =
    process.env.FIREBASE_DATABASE_ID?.trim() ||
    process.env.VITE_FIREBASE_DATABASE_ID?.trim();

  const fileConfig = loadConfigFileOnly();

  const projectId =
    envProjectId || fileConfig.projectId || serviceAccountProjectId || '';

  if (!projectId || projectId === 'remixed-project-id') {
    throw new AuthAccessError(
      'Konfigurasi Firebase projectId belum tersedia di server. Pastikan FIREBASE_PROJECT_ID atau firebase-applet-config.json tersedia.',
      503,
      'FIREBASE_NOT_CONFIGURED'
    );
  }

  const firestoreDatabaseId =
    envDbId || fileConfig.firestoreDatabaseId || '(default)';

  cachedConfig = { projectId, firestoreDatabaseId };
  return cachedConfig;
}

function getFirebaseAdminApp(): {
  app: App;
  config: FirebaseAppletConfig;
  hasServiceAccount: boolean;
} {
  const parsedCreds = parseServiceAccountFromEnv();
  const config = loadFirebaseConfig(parsedCreds?.projectId);

  if (!cachedAdminApp) {
    if (getApps().length > 0) {
      cachedAdminApp = getApp();
      hasServiceAccount = Boolean(
        (cachedAdminApp.options as { credential?: unknown })?.credential
      );
    } else if (parsedCreds) {
      try {
        cachedAdminApp = initializeApp({
          credential: cert(parsedCreds.serviceAccount),
          projectId: config.projectId,
        });
        hasServiceAccount = true;
      } catch (err) {
        const errName = err instanceof Error ? err.name : 'CredentialInitError';
        console.error(
          `[firebaseServer] Gagal menginisialisasi Firebase Admin credential (${errName}).`
        );
        throw new AuthAccessError(
          'Gagal menginisialisasi kredensial server Firebase. Periksa kembali format FIREBASE_SERVICE_ACCOUNT_JSON.',
          500,
          'INVALID_SERVICE_ACCOUNT'
        );
      }
    } else {
      cachedAdminApp = initializeApp({
        projectId: config.projectId,
      });
      hasServiceAccount = false;
    }
  }

  return { app: cachedAdminApp, config, hasServiceAccount };
}

async function getAdminDbAndModule(): Promise<{
  db: Firestore | null;
  firestoreMod: typeof import('firebase-admin/firestore') | null;
  config: FirebaseAppletConfig;
}> {
  const { app, config, hasServiceAccount: canUseAdminDb } = getFirebaseAdminApp();

  if (!canUseAdminDb) {
    return { db: null, firestoreMod: null, config };
  }

  try {
    if (!cachedFirestoreModule) {
      cachedFirestoreModule = await import('firebase-admin/firestore');
    }
    if (!cachedAdminDb) {
      const dbId = config.firestoreDatabaseId;
      cachedAdminDb =
        dbId && dbId !== '(default)'
          ? cachedFirestoreModule.getFirestore(app, dbId)
          : cachedFirestoreModule.getFirestore(app);
    }
    return { db: cachedAdminDb, firestoreMod: cachedFirestoreModule, config };
  } catch (err) {
    const errName = err instanceof Error ? err.name : 'FirestoreInitError';
    console.error(`[firebaseServer] Gagal menginisialisasi Firestore Admin SDK (${errName}).`);
    throw new AuthAccessError(
      'Gagal menginisialisasi layanan Firestore di server.',
      500,
      'FIRESTORE_INIT_FAILED'
    );
  }
}

export function getServerFirebaseHealthFlags(): {
  firebaseProjectConfigured: boolean;
  firebaseAdminCredentialConfigured: boolean;
  adminEmailsConfigured: boolean;
} {
  let firebaseProjectConfigured = false;
  let firebaseAdminCredentialConfigured = false;

  try {
    const parsed = parseServiceAccountFromEnv();
    firebaseAdminCredentialConfigured = Boolean(parsed);
    const cfg = loadFirebaseConfig(parsed?.projectId);
    firebaseProjectConfigured = Boolean(cfg.projectId);
  } catch {
    const fileCfg = loadConfigFileOnly();
    firebaseProjectConfigured = Boolean(
      process.env.FIREBASE_PROJECT_ID?.trim() || fileCfg.projectId
    );
  }

  return {
    firebaseProjectConfigured,
    firebaseAdminCredentialConfigured,
    adminEmailsConfigured: getAdminEmails().length > 0,
  };
}

export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS?.trim() || 'digihustlecorp@gmail.com';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isServerAdmin(caller: VerifiedCaller): boolean {
  if (!caller.email || !caller.emailVerified) {
    return false;
  }
  const admins = getAdminEmails();
  return admins.includes(caller.email.toLowerCase());
}

export async function verifyCallerToken(
  authorizationHeader: string | undefined
): Promise<VerifiedCaller> {
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
    throw new AuthAccessError(
      'Silakan masuk ke akun Anda terlebih dahulu untuk menggunakan fitur ini.',
      401,
      'UNAUTHENTICATED'
    );
  }

  const token = authorizationHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new AuthAccessError(
      'Token autentikasi tidak ditemukan. Silakan login ulang.',
      401,
      'UNAUTHENTICATED'
    );
  }

  const { app } = getFirebaseAdminApp();
  try {
    const decoded = await getAuth(app).verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: (decoded.email ?? '').toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      rawToken: token,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('expired')) {
      throw new AuthAccessError(
        'Sesi login Anda telah berakhir. Silakan masuk kembali.',
        401,
        'TOKEN_EXPIRED'
      );
    }
    throw new AuthAccessError(
      'Sesi autentikasi tidak valid. Silakan keluar dan masuk kembali.',
      401,
      'INVALID_TOKEN'
    );
  }
}

function toIsoStringOrNull(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString();
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const fn = (val as { toDate: () => Date }).toDate;
    if (typeof fn === 'function') {
      const d = fn.call(val);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
  }
  return null;
}

function computeEffectiveStatus(
  rawStatus: string,
  expiryIso: string | null,
  nowMs: number
): {
  status: CustomerAccessStatus;
  effectiveStatus: CustomerAccessStatus;
  remainingDays: number | null;
} {
  const normalized: CustomerAccessStatus =
    rawStatus === 'active' ||
    rawStatus === 'expired' ||
    rawStatus === 'suspended'
      ? rawStatus
      : 'pending';

  if (normalized === 'suspended') {
    return { status: normalized, effectiveStatus: 'suspended', remainingDays: 0 };
  }

  if (normalized === 'pending') {
    return { status: normalized, effectiveStatus: 'pending', remainingDays: null };
  }

  if (normalized === 'expired') {
    return { status: normalized, effectiveStatus: 'expired', remainingDays: 0 };
  }

  if (!expiryIso) {
    return { status: normalized, effectiveStatus: 'expired', remainingDays: 0 };
  }

  const expiryMs = new Date(expiryIso).getTime();
  if (Number.isNaN(expiryMs) || expiryMs <= nowMs) {
    return { status: normalized, effectiveStatus: 'expired', remainingDays: 0 };
  }

  const remainingDays = Math.ceil((expiryMs - nowMs) / (24 * 60 * 60 * 1000));
  return { status: normalized, effectiveStatus: 'active', remainingDays };
}

// --- Firestore REST helpers (for environments without IAM service account JSON) ---

type FirestoreRestValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null };

interface FirestoreRestDoc {
  name: string;
  fields?: Record<string, FirestoreRestValue>;
}

function decodeRestValue(v: FirestoreRestValue | undefined): unknown {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  return null;
}

function mapRawFieldsToCustomer(
  uid: string,
  raw: Record<string, unknown>,
  usageLogsCount: number,
  nowMs: number
): CustomerRecord {
  const activationDate = toIsoStringOrNull(raw.activationDate);
  const expiryDate = toIsoStringOrNull(raw.expiryDate);
  const createdAt = toIsoStringOrNull(raw.createdAt);
  const updatedAt = toIsoStringOrNull(raw.updatedAt);

  const { status, effectiveStatus, remainingDays } = computeEffectiveStatus(
    String(raw.status ?? 'pending'),
    expiryDate,
    nowMs
  );

  const aiQuotaLimit =
    typeof raw.aiQuotaLimit === 'number' && Number.isFinite(raw.aiQuotaLimit)
      ? raw.aiQuotaLimit
      : 30;
  const storedUsage =
    typeof raw.aiUsageCount === 'number' && Number.isFinite(raw.aiUsageCount)
      ? raw.aiUsageCount
      : 0;

  return {
    uid: String(raw.uid ?? uid),
    nama: String(raw.nama ?? 'Pelanggan'),
    email: String(raw.email ?? ''),
    status,
    effectiveStatus,
    activationDate,
    expiryDate,
    aiQuotaLimit,
    aiUsageCount: Math.max(storedUsage, usageLogsCount),
    remainingDays,
    createdAt,
    updatedAt,
  };
}

function restDocToMap(doc: FirestoreRestDoc): { id: string; data: Record<string, unknown> } {
  const id = doc.name.split('/').pop() ?? '';
  const data: Record<string, unknown> = {};
  if (doc.fields) {
    for (const [k, v] of Object.entries(doc.fields)) {
      data[k] = decodeRestValue(v);
    }
  }
  return { id, data };
}

function getRestBaseUrl(config: FirebaseAppletConfig): string {
  const dbId = encodeURIComponent(config.firestoreDatabaseId || '(default)');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${dbId}/documents`;
}

async function restGetDocument(
  config: FirebaseAppletConfig,
  idToken: string,
  docPath: string
): Promise<FirestoreRestDoc | null> {
  const url = `${getRestBaseUrl(config)}/${docPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new AuthAccessError(
      `Gagal membaca data akun dari Firestore (${res.status}). ${errText.includes('PERMISSION_DENIED') ? 'Pastikan aturan akses Firestore aktif.' : ''}`,
      res.status === 403 ? 403 : 502,
      'FIRESTORE_READ_ERROR'
    );
  }
  return (await res.json()) as FirestoreRestDoc;
}

async function restQueryUsageCountByUid(
  config: FirebaseAppletConfig,
  idToken: string,
  uid: string
): Promise<number> {
  const dbId = encodeURIComponent(config.firestoreDatabaseId || '(default)');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${dbId}/documents:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'ai_usage_logs' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'uid' },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        select: { fields: [{ fieldPath: 'uid' }] },
      },
    }),
  });
  if (!res.ok) return 0;
  const rows = (await res.json()) as Array<{ document?: FirestoreRestDoc }>;
  return rows.filter((row) => Boolean(row.document)).length;
}

async function restCreateUsageLog(
  config: FirebaseAppletConfig,
  idToken: string,
  uid: string,
  category: string
): Promise<void> {
  const dbId = encodeURIComponent(config.firestoreDatabaseId || '(default)');
  const docId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const docPath = `projects/${config.projectId}/databases/${config.firestoreDatabaseId || '(default)'}/documents/ai_usage_logs/${docId}`;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${dbId}/documents:commit`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docPath,
            fields: {
              uid: { stringValue: uid },
              category: { stringValue: category.slice(0, 60) || 'Semua Kategori' },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            {
              fieldPath: 'createdAt',
              setToServerValue: 'REQUEST_TIME',
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    console.warn('[firebaseServer] Failed to append ai_usage_logs via REST:', res.status);
  }
}

function mapAdminFirestoreError(err: unknown, context: string): AuthAccessError {
  if (err instanceof AuthAccessError) return err;
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : 'UNKNOWN';
  console.error(`[firebaseServer] Admin Firestore error during ${context} (code: ${code}).`);
  return new AuthAccessError(
    `Gagal mengakses database Firestore di server (kode: ${code}). Pastikan FIREBASE_SERVICE_ACCOUNT_JSON memiliki izin akses Firestore pada project yang benar.`,
    502,
    'FIRESTORE_ADMIN_ERROR'
  );
}

// --- Public Server API Functions ---

export async function getCustomerRecordForCaller(
  caller: VerifiedCaller
): Promise<CustomerRecord | null> {
  const { db, config } = await getAdminDbAndModule();
  const nowMs = Date.now();

  if (db) {
    try {
      const snap = await db.collection('customers').doc(caller.uid).get();
      if (!snap.exists) return null;
      const raw = snap.data() as Record<string, unknown>;
      const logsSnap = await db
        .collection('ai_usage_logs')
        .where('uid', '==', caller.uid)
        .select('uid')
        .get();
      return mapRawFieldsToCustomer(caller.uid, raw, logsSnap.size, nowMs);
    } catch (err) {
      throw mapAdminFirestoreError(err, 'getCustomerRecordForCaller');
    }
  }

  const restDoc = await restGetDocument(config, caller.rawToken, `customers/${caller.uid}`);
  if (!restDoc) return null;
  const { data } = restDocToMap(restDoc);
  const usageCount = await restQueryUsageCountByUid(config, caller.rawToken, caller.uid);
  return mapRawFieldsToCustomer(caller.uid, data, usageCount, nowMs);
}

export async function verifyCustomerCanUseAi(
  caller: VerifiedCaller
): Promise<{ customer: CustomerRecord; quota: CustomerQuotaInfo }> {
  const customer = await getCustomerRecordForCaller(caller);

  if (!customer) {
    throw new AuthAccessError(
      'Profil pelanggan tidak ditemukan. Silakan keluar dan daftar/masuk kembali.',
      403,
      'PROFILE_NOT_FOUND'
    );
  }

  if (customer.effectiveStatus === 'suspended') {
    throw new AuthAccessError(
      'Akun Anda sedang ditangguhkan oleh admin. Hubungi admin untuk mengaktifkan kembali.',
      403,
      'ACCOUNT_SUSPENDED'
    );
  }

  if (customer.effectiveStatus === 'pending') {
    throw new AuthAccessError(
      'Akun Anda masih berstatus Menunggu Aktivasi (pending). Fitur Chef AI hanya tersedia setelah admin memverifikasi pembayaran dan mengaktifkan akses 90 hari.',
      403,
      'ACCOUNT_PENDING'
    );
  }

  if (customer.effectiveStatus === 'expired') {
    throw new AuthAccessError(
      'Masa aktif akses 90 hari Anda telah kedaluwarsa. Hubungi admin untuk memperpanjang langganan.',
      403,
      'ACCOUNT_EXPIRED'
    );
  }

  const used = customer.aiUsageCount;
  const limit = customer.aiQuotaLimit;

  if (used >= limit) {
    throw new AuthAccessError(
      `Kuota penggunaan Chef AI Anda sudah mencapai batas (${used}/${limit}). Hubungi admin untuk penambahan kuota.`,
      429,
      'QUOTA_EXCEEDED'
    );
  }

  return {
    customer,
    quota: {
      used,
      limit,
      remaining: Math.max(0, limit - used),
    },
  };
}

export async function recordCustomerAiUsage(
  caller: VerifiedCaller,
  category: string
): Promise<CustomerQuotaInfo> {
  const { db, firestoreMod, config } = await getAdminDbAndModule();

  if (db && firestoreMod) {
    try {
      const batch = db.batch();
      const logRef = db.collection('ai_usage_logs').doc();
      batch.set(logRef, {
        uid: caller.uid,
        category: category.slice(0, 60) || 'Semua Kategori',
        createdAt: firestoreMod.FieldValue.serverTimestamp(),
      });
      const custRef = db.collection('customers').doc(caller.uid);
      batch.update(custRef, {
        aiUsageCount: firestoreMod.FieldValue.increment(1),
        updatedAt: firestoreMod.FieldValue.serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      throw mapAdminFirestoreError(err, 'recordCustomerAiUsage');
    }
  } else {
    await restCreateUsageLog(config, caller.rawToken, caller.uid, category);
  }

  const updated = await getCustomerRecordForCaller(caller);
  const limit = updated?.aiQuotaLimit ?? 30;
  const used = updated?.aiUsageCount ?? 1;
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
  };
}

export async function adminListCustomers(
  caller: VerifiedCaller,
  searchQuery?: string
): Promise<CustomerRecord[]> {
  if (!isServerAdmin(caller)) {
    throw new AuthAccessError(
      'Akses ditolak. Hanya akun admin terverifikasi yang dapat membuka data pelanggan.',
      403,
      'ADMIN_ONLY'
    );
  }

  const { db, config } = await getAdminDbAndModule();
  const nowMs = Date.now();
  const usageMap = new Map<string, number>();
  const customers: CustomerRecord[] = [];

  if (db) {
    try {
      const [custSnap, logsSnap] = await Promise.all([
        db.collection('customers').get(),
        db.collection('ai_usage_logs').select('uid').get(),
      ]);

      logsSnap.forEach((doc) => {
        const uid = String(doc.get('uid') ?? '');
        if (uid) usageMap.set(uid, (usageMap.get(uid) ?? 0) + 1);
      });

      custSnap.forEach((doc) => {
        const raw = doc.data() as Record<string, unknown>;
        customers.push(
          mapRawFieldsToCustomer(doc.id, raw, usageMap.get(doc.id) ?? 0, nowMs)
        );
      });
    } catch (err) {
      throw mapAdminFirestoreError(err, 'adminListCustomers');
    }
  } else {
    const baseUrl = getRestBaseUrl(config);
    const [custRes, logsRes] = await Promise.all([
      fetch(`${baseUrl}/customers?pageSize=200`, {
        headers: { Authorization: `Bearer ${caller.rawToken}` },
      }),
      fetch(`${baseUrl}/ai_usage_logs?pageSize=500`, {
        headers: { Authorization: `Bearer ${caller.rawToken}` },
      }),
    ]);

    if (!custRes.ok) {
      throw new AuthAccessError(
        'Gagal memuat daftar pelanggan dari Firestore. Pastikan akun admin sudah terverifikasi.',
        custRes.status === 403 ? 403 : 502,
        'ADMIN_LIST_FAILED'
      );
    }

    if (logsRes.ok) {
      const logsJson = (await logsRes.json()) as { documents?: FirestoreRestDoc[] };
      for (const doc of logsJson.documents ?? []) {
        const { data } = restDocToMap(doc);
        const uid = String(data.uid ?? '');
        if (uid) usageMap.set(uid, (usageMap.get(uid) ?? 0) + 1);
      }
    }

    const custJson = (await custRes.json()) as { documents?: FirestoreRestDoc[] };
    for (const doc of custJson.documents ?? []) {
      const { id, data } = restDocToMap(doc);
      customers.push(mapRawFieldsToCustomer(id, data, usageMap.get(id) ?? 0, nowMs));
    }
  }

  const normalizedSearch = searchQuery?.trim().toLowerCase() ?? '';
  const filtered = normalizedSearch
    ? customers.filter(
        (c) =>
          c.email.toLowerCase().includes(normalizedSearch) ||
          c.nama.toLowerCase().includes(normalizedSearch)
      )
    : customers;

  filtered.sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tB - tA;
  });

  return filtered;
}

export async function adminManageCustomer(
  caller: VerifiedCaller,
  targetUid: string,
  action: AdminActionType,
  aiQuotaLimit?: number
): Promise<CustomerRecord> {
  if (!isServerAdmin(caller)) {
    throw new AuthAccessError(
      'Akses ditolak. Hanya akun admin yang dapat mengubah status atau kuota pelanggan.',
      403,
      'ADMIN_ONLY'
    );
  }

  const cleanUid = targetUid.trim();
  if (!cleanUid || !/^[a-zA-Z0-9_\-]+$/.test(cleanUid)) {
    throw new AuthAccessError('ID pelanggan tidak valid.', 400, 'INVALID_CUSTOMER_ID');
  }

  const { db, firestoreMod, config } = await getAdminDbAndModule();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiryIso = new Date(nowMs + NINETY_DAYS_MS).toISOString();

  // Read current customer record first
  let existingData: Record<string, unknown> | null = null;
  if (db) {
    try {
      const snap = await db.collection('customers').doc(cleanUid).get();
      if (snap.exists) existingData = snap.data() as Record<string, unknown>;
    } catch (err) {
      throw mapAdminFirestoreError(err, 'adminManageCustomer:read');
    }
  } else {
    const restDoc = await restGetDocument(config, caller.rawToken, `customers/${cleanUid}`);
    if (restDoc) existingData = restDocToMap(restDoc).data;
  }

  if (!existingData) {
    throw new AuthAccessError('Pelanggan tidak ditemukan.', 404, 'CUSTOMER_NOT_FOUND');
  }

  const existingCustomer = mapRawFieldsToCustomer(cleanUid, existingData, 0, nowMs);

  let nextStatus: CustomerAccessStatus = existingCustomer.status;
  let nextActivationIso: string | null = existingCustomer.activationDate;
  let nextExpiryIso: string | null = existingCustomer.expiryDate;
  let nextQuotaLimit = existingCustomer.aiQuotaLimit;

  if (action === 'activate_90_days') {
    nextStatus = 'active';
    nextActivationIso = nowIso;
    nextExpiryIso = expiryIso;
  } else if (action === 'suspend') {
    nextStatus = 'suspended';
  } else if (action === 'reactivate') {
    const currentExpiryMs = existingCustomer.expiryDate
      ? new Date(existingCustomer.expiryDate).getTime()
      : 0;
    if (currentExpiryMs > nowMs) {
      nextStatus = 'active';
    } else {
      nextStatus = 'active';
      nextActivationIso = nowIso;
      nextExpiryIso = expiryIso;
    }
  } else if (action === 'update_quota') {
    const parsedQuota = Number(aiQuotaLimit);
    if (!Number.isInteger(parsedQuota) || parsedQuota < 0 || parsedQuota > 10000) {
      throw new AuthAccessError(
        'Kuota AI harus berupa bilangan bulat antara 0 hingga 10.000.',
        400,
        'INVALID_QUOTA'
      );
    }
    nextQuotaLimit = parsedQuota;
  } else {
    throw new AuthAccessError('Tindakan admin tidak dikenali.', 400, 'INVALID_ACTION');
  }

  if (db && firestoreMod) {
    try {
      await db
        .collection('customers')
        .doc(cleanUid)
        .update({
          status: nextStatus,
          activationDate: nextActivationIso
            ? firestoreMod.Timestamp.fromDate(new Date(nextActivationIso))
            : null,
          expiryDate: nextExpiryIso
            ? firestoreMod.Timestamp.fromDate(new Date(nextExpiryIso))
            : null,
          aiQuotaLimit: nextQuotaLimit,
          updatedAt: firestoreMod.FieldValue.serverTimestamp(),
        });
    } catch (err) {
      throw mapAdminFirestoreError(err, 'adminManageCustomer:update');
    }
  } else {
    const dbIdRaw = config.firestoreDatabaseId || '(default)';
    const dbId = encodeURIComponent(dbIdRaw);
    const fullDocName = `projects/${config.projectId}/databases/${dbIdRaw}/documents/customers/${cleanUid}`;
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${dbId}/documents:commit`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${caller.rawToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: fullDocName,
              fields: {
                status: { stringValue: nextStatus },
                activationDate: nextActivationIso
                  ? { timestampValue: nextActivationIso }
                  : { nullValue: null },
                expiryDate: nextExpiryIso
                  ? { timestampValue: nextExpiryIso }
                  : { nullValue: null },
                aiQuotaLimit: { integerValue: String(nextQuotaLimit) },
              },
            },
            updateMask: {
              fieldPaths: ['status', 'activationDate', 'expiryDate', 'aiQuotaLimit'],
            },
            currentDocument: { exists: true },
            updateTransforms: [
              {
                fieldPath: 'updatedAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      console.error('[firebaseServer] adminManageCustomer REST failed with status:', res.status);
      throw new AuthAccessError(
        'Gagal memperbarui data pelanggan di Firestore.',
        res.status === 403 ? 403 : 502,
        'ADMIN_UPDATE_FAILED'
      );
    }
  }

  const refreshed = await getCustomerRecordForCaller({
    ...caller,
    uid: cleanUid,
  });

  if (!refreshed) {
    throw new AuthAccessError('Gagal memuat ulang profil pelanggan.', 500, 'REFRESH_FAILED');
  }

  return refreshed;
}
