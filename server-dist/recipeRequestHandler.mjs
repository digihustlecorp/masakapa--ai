// server/services/geminiRecipeService.ts
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
var DEFAULT_PRIMARY_MODEL = "gemini-4-hydrogen";
var FALLBACK_MODELS = ["gemini-3.1-flash-lite", "gemini-2.5-flash"];
function getCandidateModels() {
  const configured = process.env.GEMINI_MODEL?.trim();
  const ordered = configured ? [configured, DEFAULT_PRIMARY_MODEL, ...FALLBACK_MODELS] : [DEFAULT_PRIMARY_MODEL, ...FALLBACK_MODELS];
  return Array.from(new Set(ordered));
}
function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      "Kunci API Gemini (GEMINI_API_KEY) belum dikonfigurasi di server. Pastikan environment variable GEMINI_API_KEY sudah diisi di Vercel / Secrets.",
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
var GeminiServiceError = class extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = "GeminiServiceError";
    this.statusCode = statusCode;
  }
};
var recipeResponseSchema = {
  type: Type.OBJECT,
  properties: {
    recipes: {
      type: Type.ARRAY,
      description: "Tepat 5 rekomendasi resep masakan yang relevan dan kekinian.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: "Nama masakan dalam bahasa Indonesia yang menarik dan jelas."
          },
          description: {
            type: Type.STRING,
            description: "Deskripsi singkat 1-2 kalimat tentang cita rasa dan karakter hidangan."
          },
          estimatedTime: {
            type: Type.STRING,
            description: 'Estimasi total waktu persiapan hingga matang, misalnya "20 menit".'
          },
          estimatedCost: {
            type: Type.STRING,
            description: 'Perkiraan biaya bahan masakan untuk jumlah porsi yang diminta dalam Rupiah Indonesia, misalnya "Rp 20.000 - Rp 30.000".'
          },
          difficulty: {
            type: Type.STRING,
            description: 'Tingkat kesulitan: harus salah satu dari "Mudah", "Sedang", atau "Sulit".'
          },
          ingredients: {
            type: Type.ARRAY,
            description: "Daftar lengkap seluruh bahan hingga bumbu dasar beserta takarannya sesuai jumlah porsi.",
            items: {
              type: Type.OBJECT,
              properties: {
                name: {
                  type: Type.STRING,
                  description: "Nama bahan atau bumbu secara spesifik."
                },
                amount: {
                  type: Type.STRING,
                  description: 'Takaran yang disesuaikan dengan jumlah porsi, misalnya "2 butir" atau "1 sdt".'
                },
                source: {
                  type: Type.STRING,
                  description: 'Status ketersediaan: "dimiliki" jika termasuk bahan input pengguna, "bumbu_dasar" jika termasuk dalam daftar bumbu dasar terkonfirmasi, atau "belum_tersedia" jika tidak disebutkan pengguna dan tidak ada di bumbu dasar.'
                }
              },
              required: ["name", "amount", "source"]
            }
          },
          missingIngredients: {
            type: Type.ARRAY,
            description: "Daftar nama bahan yang belum tersedia (tidak disebutkan pengguna dan tidak ada di asumsi bumbu dasar). Kosongkan array jika semua bahan sudah dimiliki atau termasuk bumbu dasar.",
            items: {
              type: Type.STRING
            }
          },
          steps: {
            type: Type.ARRAY,
            description: "Langkah-langkah memasak yang runtut, jelas, dan mudah diikuti.",
            items: {
              type: Type.STRING
            }
          },
          cookingTips: {
            type: Type.STRING,
            description: "Tips memasak praktis agar rasa lebih nikmat, tekstur pas, atau hemat waktu."
          }
        },
        required: [
          "name",
          "description",
          "estimatedTime",
          "estimatedCost",
          "difficulty",
          "ingredients",
          "missingIngredients",
          "steps",
          "cookingTips"
        ]
      }
    }
  },
  required: ["recipes"]
};
function sanitizeDifficulty(value) {
  const normalized = value.trim().toLowerCase();
  if (normalized.includes("sulit") || normalized.includes("susah")) return "Sulit";
  if (normalized.includes("sedang") || normalized.includes("menengah")) return "Sedang";
  return "Mudah";
}
function sanitizeSource(value) {
  const normalized = value.trim().toLowerCase();
  if (normalized === "dimiliki") return "dimiliki";
  if (normalized === "bumbu_dasar") return "bumbu_dasar";
  return "belum_tersedia";
}
function buildSlugId(name, index) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `${slug || "resep"}-${Date.now()}-${index}`;
}
function extractJsonText(raw) {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}
function isModelNotFoundError(message) {
  const lower = message.toLowerCase();
  return lower.includes("404") || lower.includes("not_found") || lower.includes("not found") || lower.includes("is not supported for generatecontent") || lower.includes("unknown model");
}
async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function buildConfigForModel(model, systemInstruction) {
  const baseConfig = {
    systemInstruction,
    responseMimeType: "application/json",
    responseSchema: recipeResponseSchema
  };
  if (model.startsWith("gemini-4")) {
    baseConfig.thinkingConfig = {
      thinkingLevel: ThinkingLevel.LOW
    };
  }
  return baseConfig;
}
async function generateRecipesWithGemini(payload) {
  const ai = createGeminiClient();
  const models = getCandidateModels();
  const pantryText = payload.basicPantry.length > 0 ? payload.basicPantry.join(", ") : "Tidak ada asumsi bumbu dasar (pengguna menyatakan bumbu dasar sedang habis/tidak tersedia)";
  const excludeSection = payload.excludeRecipeNames && payload.excludeRecipeNames.length > 0 ? `
- HINDARI mengulang resep berikut (buat 5 ide baru yang berbeda): ${payload.excludeRecipeNames.join(", ")}` : "";
  const systemInstruction = `Kamu adalah chef dan perencana menu masakan rumahan Indonesia modern yang profesional dan sangat jujur terhadap ketersediaan bahan pengguna.

ATURAN KETAT YANG WAJIB DIPATUHI:
1. Hasilkan TEPAT 5 rekomendasi resep masakan yang relevan, lezat, dan kekinian sesuai kategori dan jumlah porsi yang diminta.
2. PRIORITASKAN bahan-bahan yang sudah dimiliki pengguna sebagai bahan utama setiap resep.
3. DILARANG KERAS mengarang atau mengklaim bahwa suatu bahan tersedia ("dimiliki") jika pengguna tidak menyebutkannya di daftar bahan input.
4. Hanya anggap bahan berikut sebagai "bumbu_dasar" yang sudah ada di dapur: [${pantryText}]. Jika pengguna tidak mencentang suatu bumbu dasar (misalnya kecap atau minyak), JANGAN mengasumsikannya tersedia\u2014tandai sebagai "belum_tersedia" jika resep membutuhkannya, atau pilih teknik masak lain.
5. Setiap bahan di daftar "ingredients" harus lengkap hingga bumbu dasar (garam, gula, air, minyak, dll jika dipakai) dengan takaran yang disesuaikan untuk ${payload.servings} porsi.
6. Field "missingIngredients" HARUS mencantumkan setiap bahan di resep yang berstatus "belum_tersedia" secara konsisten. Jika semua bahan sudah dimiliki atau termasuk bumbu dasar, isi dengan array kosong [].
7. Sertakan "estimatedCost" berisi perkiraan biaya bahan dalam Rupiah Indonesia yang realistis untuk ${payload.servings} porsi (contoh: "Rp 20.000 - Rp 30.000").
8. Gunakan bahasa Indonesia yang natural, bersih, rapi, dan mudah dipraktikkan di dapur rumahan.`;
  const userPrompt = `Data Dapur Pengguna:
- Bahan yang tersedia di kulkas/dapur: ${payload.ingredients.join(", ")}
- Kategori makanan yang diinginkan: ${payload.category}
- Jumlah porsi: ${payload.servings} orang
- Asumsi bumbu dasar yang dikonfirmasi tersedia: ${pantryText}${excludeSection}

Buatlah 5 rekomendasi resep lengkap sesuai skema JSON yang diminta.`;
  let lastErrorMessage = "Terjadi kesalahan saat menghubungi layanan Gemini API.";
  for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
    const modelName = models[modelIndex];
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: userPrompt,
          config: buildConfigForModel(modelName, systemInstruction)
        });
        const rawText = response.text;
        if (!rawText || !rawText.trim()) {
          throw new GeminiServiceError(
            "Model AI mengembalikan respons kosong. Silakan coba lagi.",
            502
          );
        }
        let parsed;
        try {
          parsed = JSON.parse(extractJsonText(rawText));
        } catch {
          throw new GeminiServiceError(
            "Respons AI tidak berformat JSON yang valid. Silakan coba buat rekomendasi ulang.",
            502
          );
        }
        if (!parsed.recipes || !Array.isArray(parsed.recipes) || parsed.recipes.length === 0) {
          throw new GeminiServiceError(
            "Format rekomendasi resep dari AI tidak lengkap. Silakan coba buat rekomendasi ulang.",
            502
          );
        }
        const normalizedRecipes = parsed.recipes.slice(0, 5).map((item, idx) => {
          const name = String(item.name ?? `Resep Pilihan ${idx + 1}`).trim();
          const rawIngredients = Array.isArray(item.ingredients) ? item.ingredients : [];
          const ingredients = rawIngredients.map((ing) => {
            const obj = ing;
            return {
              name: String(obj.name ?? "").trim(),
              amount: String(obj.amount ?? "secukupnya").trim(),
              source: sanitizeSource(String(obj.source ?? "belum_tersedia"))
            };
          }).filter((ing) => ing.name.length > 0);
          const explicitMissing = Array.isArray(item.missingIngredients) ? item.missingIngredients.map((m) => String(m).trim()).filter(Boolean) : [];
          const derivedMissing = ingredients.filter((ing) => ing.source === "belum_tersedia").map((ing) => `${ing.name} (${ing.amount})`);
          const missingIngredients = derivedMissing.length > 0 ? derivedMissing : explicitMissing;
          const steps = Array.isArray(item.steps) ? item.steps.map((s) => String(s).trim()).filter(Boolean) : [];
          const rawCost = String(item.estimatedCost ?? "").trim();
          return {
            id: buildSlugId(name, idx),
            name,
            description: String(item.description ?? "").trim(),
            estimatedTime: String(item.estimatedTime ?? "25 menit").trim(),
            estimatedCost: rawCost || "Menyesuaikan bahan dapur",
            difficulty: sanitizeDifficulty(String(item.difficulty ?? "Mudah")),
            servings: payload.servings,
            ingredients,
            missingIngredients,
            steps,
            cookingTips: String(item.cookingTips ?? "").trim()
          };
        });
        return normalizedRecipes;
      } catch (error) {
        if (error instanceof GeminiServiceError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : String(error);
        lastErrorMessage = message;
        if (isModelNotFoundError(message) && modelIndex < models.length - 1) {
          console.warn(
            `[geminiRecipeService] Model "${modelName}" tidak tersedia, beralih ke model cadangan berikutnya.`
          );
          break;
        }
        const isTransient = message.includes("503") || message.includes("500") || message.includes("UNAVAILABLE") || message.includes("ECONNRESET") || message.includes("fetch failed");
        if (isTransient && attempt < maxAttempts) {
          await sleep(500);
          continue;
        }
        if (message.includes("429") || message.includes("RESOURCE_EXHAUSTED")) {
          throw new GeminiServiceError(
            "Kuota permintaan Gemini API sedang penuh atau mencapai batas. Silakan tunggu sebentar dan coba lagi.",
            429
          );
        }
        if (message.includes("403") || message.includes("PERMISSION_DENIED") || message.includes("API_KEY_INVALID") || message.toLowerCase().includes("api key not valid")) {
          throw new GeminiServiceError(
            "Kunci API Gemini (GEMINI_API_KEY) tidak valid atau belum aktif. Silakan periksa environment variable GEMINI_API_KEY di Vercel.",
            403
          );
        }
        if (message.toLowerCase().includes("timeout") || message.includes("ETIMEDOUT")) {
          throw new GeminiServiceError(
            "Koneksi ke Gemini API melebihi batas waktu. Silakan coba lagi.",
            504
          );
        }
        if (isModelNotFoundError(message)) {
          throw new GeminiServiceError(
            "Model Gemini tidak tersedia untuk kunci API saat ini. Periksa status Gemini API di Google AI Studio.",
            502
          );
        }
        throw new GeminiServiceError(
          "Gagal menghubungi layanan Gemini API. Silakan coba lagi beberapa saat lagi.",
          502
        );
      }
    }
  }
  console.error("[geminiRecipeService] Exhausted all models:", lastErrorMessage);
  throw new GeminiServiceError(
    "Gagal menghasilkan rekomendasi resep dari layanan AI. Silakan coba lagi beberapa saat lagi.",
    502
  );
}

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
async function restCreateUsageLog(config, idToken, uid, category) {
  const dbId = encodeURIComponent(config.firestoreDatabaseId || "(default)");
  const docId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const docPath = `projects/${config.projectId}/databases/${config.firestoreDatabaseId || "(default)"}/documents/ai_usage_logs/${docId}`;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${dbId}/documents:commit`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docPath,
            fields: {
              uid: { stringValue: uid },
              category: { stringValue: category.slice(0, 60) || "Semua Kategori" }
            }
          },
          currentDocument: { exists: false },
          updateTransforms: [
            {
              fieldPath: "createdAt",
              setToServerValue: "REQUEST_TIME"
            }
          ]
        }
      ]
    })
  });
  if (!res.ok) {
    console.warn("[firebaseServer] Failed to append ai_usage_logs via REST:", res.status);
  }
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
async function verifyCustomerCanUseAi(caller) {
  const customer = await getCustomerRecordForCaller(caller);
  if (!customer) {
    throw new AuthAccessError(
      "Akun Anda masih berstatus Menunggu Aktivasi (pending). Fitur Chef AI hanya tersedia setelah admin memverifikasi pembayaran dan mengaktifkan akses 90 hari.",
      403,
      "ACCOUNT_PENDING"
    );
  }
  if (customer.effectiveStatus === "suspended") {
    throw new AuthAccessError(
      "Akun Anda sedang ditangguhkan oleh admin. Hubungi admin untuk mengaktifkan kembali.",
      403,
      "ACCOUNT_SUSPENDED"
    );
  }
  if (customer.effectiveStatus === "pending") {
    throw new AuthAccessError(
      "Akun Anda masih berstatus Menunggu Aktivasi (pending). Fitur Chef AI hanya tersedia setelah admin memverifikasi pembayaran dan mengaktifkan akses 90 hari.",
      403,
      "ACCOUNT_PENDING"
    );
  }
  if (customer.effectiveStatus === "expired") {
    throw new AuthAccessError(
      "Masa aktif akses 90 hari Anda telah kedaluwarsa. Hubungi admin untuk memperpanjang langganan.",
      403,
      "ACCOUNT_EXPIRED"
    );
  }
  const used = customer.aiUsageCount;
  const limit = customer.aiQuotaLimit;
  if (used >= limit) {
    throw new AuthAccessError(
      `Kuota penggunaan Chef AI Anda sudah mencapai batas (${used}/${limit}). Hubungi admin untuk penambahan kuota.`,
      429,
      "QUOTA_EXCEEDED"
    );
  }
  return {
    customer,
    quota: {
      used,
      limit,
      remaining: Math.max(0, limit - used)
    }
  };
}
async function recordCustomerAiUsage(caller, category) {
  const { db, firestoreMod, config } = await getAdminDbAndModule();
  if (db && firestoreMod) {
    try {
      const batch = db.batch();
      const logRef = db.collection("ai_usage_logs").doc();
      batch.set(logRef, {
        uid: caller.uid,
        category: category.slice(0, 60) || "Semua Kategori",
        createdAt: firestoreMod.FieldValue.serverTimestamp()
      });
      const custRef = db.collection("customers").doc(caller.uid);
      batch.update(custRef, {
        aiUsageCount: firestoreMod.FieldValue.increment(1),
        updatedAt: firestoreMod.FieldValue.serverTimestamp()
      });
      await batch.commit();
    } catch (err) {
      throw mapAdminFirestoreError(err, "recordCustomerAiUsage");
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
    remaining: Math.max(0, limit - used)
  };
}

// server/services/recipeRequestHandler.ts
var ALLOWED_CATEGORIES = /* @__PURE__ */ new Set([
  "Semua Kategori",
  "Masakan Harian",
  "Sarapan Cepat",
  "Makan Siang & Malam",
  "Tumisan",
  "Berkuah & Sup",
  "Camilan & Gorengan",
  "Diet & Sehat",
  "Anak Kost & Hemat"
]);
function normalizeStringArray(input, maxItems, maxLen) {
  if (!Array.isArray(input)) {
    return [];
  }
  const seen = /* @__PURE__ */ new Set();
  const cleaned = [];
  for (const item of input) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= maxItems) break;
  }
  return cleaned;
}
async function handleGenerateRecipesRequest(rawBody, authorizationHeader, cookieHeader) {
  try {
    const caller = await verifyCallerToken(authorizationHeader, cookieHeader);
    await verifyCustomerCanUseAi(caller);
    const body = rawBody;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return {
        statusCode: 400,
        body: {
          error: "Permintaan tidak valid. Silakan masukkan bahan makanan terlebih dahulu."
        }
      };
    }
    const ingredients = normalizeStringArray(body.ingredients, 40, 80);
    if (ingredients.length === 0) {
      return {
        statusCode: 400,
        body: {
          error: "Masukkan minimal 1 bahan makanan yang tersedia di kulkas atau dapur Anda."
        }
      };
    }
    const rawCategory = typeof body.category === "string" ? body.category.trim() : "Semua Kategori";
    const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "Semua Kategori";
    const parsedServings = Number(body.servings);
    const servings = Number.isFinite(parsedServings) && parsedServings >= 1 && parsedServings <= 20 ? Math.round(parsedServings) : 2;
    const basicPantry = Array.isArray(body.basicPantry) ? normalizeStringArray(body.basicPantry, 25, 60) : [];
    const excludeRecipeNames = normalizeStringArray(
      body.excludeRecipeNames,
      20,
      120
    );
    const payload = {
      ingredients,
      category,
      servings,
      basicPantry,
      excludeRecipeNames
    };
    const recipes = await generateRecipesWithGemini(payload);
    const quota = await recordCustomerAiUsage(caller, category);
    const result = {
      recipes,
      usedIngredients: ingredients,
      assumedPantry: basicPantry,
      category,
      servings,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      quota
    };
    return {
      statusCode: 200,
      body: result
    };
  } catch (error) {
    if (error instanceof AuthAccessError) {
      return {
        statusCode: error.statusCode,
        body: { error: error.message, code: error.code }
      };
    }
    if (error instanceof GeminiServiceError) {
      return {
        statusCode: error.statusCode,
        body: { error: error.message }
      };
    }
    console.error("[recipes/generate] Unexpected error:", error);
    return {
      statusCode: 500,
      body: {
        error: "Terjadi gangguan pada server saat memproses resep. Silakan coba lagi."
      }
    };
  }
}
export {
  handleGenerateRecipesRequest
};
