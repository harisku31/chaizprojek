import crypto from 'node:crypto';
import { normalizeIndonesianWaPhone } from '../src/utils/format.js';
import { mergeProductsWithCatalog, applyProductMutationOnList } from '../src/utils/productCatalogCore.js';
import { DEFAULT_PAYMENT_CONFIG, sanitizeWaPaymentConfig } from '../src/utils/waPaymentConfig.js';
import {
  DEFAULT_WA_AI_CONFIG,
  sanitizeWaAiConfig,
  maskGeminiApiKey,
  buildCatalogSummaryForAi,
  findMatchingProductsInText
} from '../src/utils/waAiConfig.js';
import {
  getCloudSelfGatewayConfig,
  saveCloudSelfGatewayConfig,
  listCloudSelfGatewaySessions,
  listCloudSelfGatewayWebhookLogs,
  confirmCloudSelfGatewaySession,
  processCloudSelfGatewayWebhook
} from '../src/utils/selfGatewayCloud.js';

const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const PIN_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const TOKEN_PREFIX = 'adm_vrc_';
const PIN_CHALLENGE_PREFIX = 'adm_pin_';
const DEFAULT_ADMIN_PIN = '110903';
const FIREBASE_DB_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';

function isValidAdminPinFormat(pin) {
  return /^\d{6,8}$/.test(String(pin || '').trim());
}

function sendJson(res, statusCode, data) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(data);
  }
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

function handleCorsAndPreflight(req, res) {
  res.setHeader?.('Access-Control-Allow-Credentials', 'true');
  res.setHeader?.('Access-Control-Allow-Origin', '*');
  res.setHeader?.('Access-Control-Allow-Methods', 'GET,OPTIONS,POST,PUT,PATCH,DELETE');
  res.setHeader?.(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') {
    if (typeof res.status === 'function') {
      res.status(200).end();
      return true;
    }
    res.writeHead(200);
    res.end();
    return true;
  }
  return false;
}

function parseBody(req) {
  return new Promise((resolve) => {
    if (Buffer.isBuffer(req.body)) {
      try {
        return resolve(JSON.parse(req.body.toString('utf8') || '{}'));
      } catch {
        return resolve({});
      }
    }
    if (req.body && typeof req.body === 'object') {
      return resolve(req.body);
    }
    if (typeof req.body === 'string') {
      try {
        return resolve(JSON.parse(req.body));
      } catch {
        return resolve({});
      }
    }
    if (req.readableEnded) {
      return resolve({});
    }
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

function extractToken(req, body) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  const bearer = typeof authHeader === 'string' ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
  const raw = body?.token || bearer;
  return raw ? String(raw).trim() : '';
}

function getEnvBootstrapConfig() {
  const username = String(process.env.ADMIN_USERNAME || process.env.ADMIN_INITIAL_USERNAME || '').trim();
  const password = String(process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD || '').trim();
  const passwordHash = String(process.env.ADMIN_PASSWORD_HASH || '').trim();
  const passwordSalt = String(process.env.ADMIN_PASSWORD_SALT || '').trim();
  const adminName = String(process.env.ADMIN_NAME || 'Owner ChaizStore').trim();

  if (!username || (!password && !(passwordHash && passwordSalt))) {
    return { configured: false };
  }

  const secretBase = `${username}:${passwordHash || password}`;
  const sessionSecret =
    String(process.env.ADMIN_SESSION_SECRET || '').trim() ||
    crypto.createHash('sha256').update(`${secretBase}:chaizstore-vercel-session`).digest('hex');

  const vaultKey = crypto
    .createHash('sha256')
    .update(`${sessionSecret}:${secretBase}:chaizstore-admin-vault-v1`)
    .digest();

  const vaultNode =
    'sec_adm_' +
    crypto
      .createHmac('sha256', vaultKey)
      .update('chaizstore-admin-vault-node-v1')
      .digest('hex')
      .slice(0, 24);

  const initialPin = String(process.env.ADMIN_PIN || DEFAULT_ADMIN_PIN).trim();
  const pinHash = String(process.env.ADMIN_PIN_HASH || '').trim();
  const pinSalt = String(process.env.ADMIN_PIN_SALT || '').trim();

  return {
    configured: true,
    username,
    password,
    passwordHash,
    passwordSalt,
    pin: initialPin,
    pinHash,
    pinSalt,
    adminName,
    sessionSecret,
    vaultKey,
    vaultNode,
    updatedAtMs: 0,
    source: 'env'
  };
}

function encryptVaultPayload(vaultKey, payloadObj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', vaultKey, iv);
  const plaintext = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    v: 1,
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    data: encrypted.toString('base64url'),
    updatedAt: new Date(payloadObj.updatedAtMs || Date.now()).toISOString()
  };
}

function decryptVaultPayload(vaultKey, record) {
  if (!record || !record.iv || !record.tag || !record.data) return null;
  try {
    const iv = Buffer.from(String(record.iv), 'base64url');
    const tag = Buffer.from(String(record.tag), 'base64url');
    const encrypted = Buffer.from(String(record.data), 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted);
    if (!parsed?.username || !parsed?.passwordHash || !parsed?.salt) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function loadEffectiveAdminConfig() {
  const envConfig = getEnvBootstrapConfig();
  if (!envConfig.configured) return envConfig;

  try {
    const res = await fetch(`${FIREBASE_DB_URL}/${envConfig.vaultNode}.json?ts=${Date.now()}`, {
      signal: AbortSignal.timeout(4000)
    });
    if (res.ok) {
      const record = await res.json().catch(() => null);
      const decrypted = decryptVaultPayload(envConfig.vaultKey, record);
      if (decrypted) {
        return {
          ...envConfig,
          username: String(decrypted.username).trim(),
          password: '',
          passwordHash: String(decrypted.passwordHash),
          passwordSalt: String(decrypted.salt),
          pin: decrypted.pinHash && decrypted.pinSalt ? '' : envConfig.pin,
          pinHash: String(decrypted.pinHash || envConfig.pinHash || ''),
          pinSalt: String(decrypted.pinSalt || envConfig.pinSalt || ''),
          adminName: String(decrypted.adminName || envConfig.adminName).trim(),
          updatedAtMs: Number(decrypted.updatedAtMs) || 0,
          source: 'vault'
        };
      }
    }
  } catch (_) {}

  return envConfig;
}

function derivePbkdf2Hash(secretValue, saltHex) {
  return crypto.pbkdf2Sync(String(secretValue), String(saltHex), 100000, 64, 'sha512').toString('hex');
}

async function saveVaultCredentials(
  envConfig,
  { username, newPassword = '', newPin = '', adminName }
) {
  const salt = newPassword ? crypto.randomBytes(16).toString('hex') : String(envConfig.passwordSalt || crypto.randomBytes(16).toString('hex'));
  const passwordHash = newPassword
    ? derivePbkdf2Hash(newPassword, salt)
    : (envConfig.passwordHash || derivePbkdf2Hash(envConfig.password || '', salt));

  const resolvedPinInput = newPin || (!envConfig.pinHash ? envConfig.pin || DEFAULT_ADMIN_PIN : '');
  const pinSalt = resolvedPinInput
    ? crypto.randomBytes(16).toString('hex')
    : String(envConfig.pinSalt || '');
  const pinHash = resolvedPinInput
    ? derivePbkdf2Hash(resolvedPinInput, pinSalt)
    : String(envConfig.pinHash || '');

  const updatedAtMs = Date.now();

  const envelope = encryptVaultPayload(envConfig.vaultKey, {
    username,
    passwordHash,
    salt,
    pinHash,
    pinSalt,
    adminName,
    updatedAtMs
  });

  const res = await fetch(`${FIREBASE_DB_URL}/${envConfig.vaultNode}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(envelope),
    signal: AbortSignal.timeout(5000)
  });

  if (!res.ok) {
    throw new Error(`Gagal menyimpan ke cloud vault (HTTP ${res.status})`);
  }

  return {
    ...envConfig,
    username,
    password: '',
    passwordHash,
    passwordSalt: salt,
    pin: '',
    pinHash,
    pinSalt,
    adminName,
    updatedAtMs,
    source: 'vault'
  };
}

function safeEqualUtf8(a, b) {
  const digestA = crypto.createHash('sha256').update(String(a)).digest();
  const digestB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyHashedOrPlainSecret(inputValue, hashHex, saltHex, plaintextFallback) {
  if (inputValue === undefined || inputValue === null) return false;

  if (hashHex && saltHex) {
    try {
      const derived = crypto.pbkdf2Sync(
        String(inputValue),
        String(saltHex),
        100000,
        64,
        'sha512'
      );
      const expected = Buffer.from(String(hashHex), 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  return safeEqualUtf8(String(inputValue), String(plaintextFallback || ''));
}

function verifyAdminPassword(inputPassword, config) {
  if (!config?.configured) return false;
  return verifyHashedOrPlainSecret(
    inputPassword,
    config.passwordHash,
    config.passwordSalt,
    config.password
  );
}

function verifyAdminPin(inputPin, config) {
  if (!config?.configured || !isValidAdminPinFormat(inputPin)) return false;
  return verifyHashedOrPlainSecret(
    String(inputPin).trim(),
    config.pinHash,
    config.pinSalt,
    config.pin || DEFAULT_ADMIN_PIN
  );
}

function signAdminPayloadToken(prefix, secret, payloadClaims) {
  const encodedPayload = Buffer.from(JSON.stringify(payloadClaims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${prefix}${encodedPayload}.${sig}`;
}

function verifySignedPayloadToken(token, prefix, secret) {
  if (!token || typeof token !== 'string' || !token.startsWith(prefix)) return null;
  const raw = token.slice(prefix.length);
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;

  const encodedPayload = raw.slice(0, dotIdx);
  const providedSig = raw.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const bufProvided = Buffer.from(providedSig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (bufProvided.length !== bufExpected.length || !crypto.timingSafeEqual(bufProvided, bufExpected)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function createAdminSessionToken(config, options = {}) {
  const now = Date.now();
  const iat = Math.max(now, Number(options.iat) || 0);
  return signAdminPayloadToken(TOKEN_PREFIX, config.sessionSecret, {
    sub: 'admin_root',
    u: config.username,
    n: config.adminName,
    iat,
    exp: now + SESSION_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex')
  });
}

function createPinChallengeToken(config) {
  const now = Date.now();
  return signAdminPayloadToken(PIN_CHALLENGE_PREFIX, config.sessionSecret, {
    sub: 'admin_pin_challenge',
    u: config.username,
    n: config.adminName,
    iat: now,
    exp: now + PIN_CHALLENGE_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex')
  });
}

function verifyAdminSessionToken(token, config) {
  if (!config?.configured) return null;
  const payload = verifySignedPayloadToken(token, TOKEN_PREFIX, config.sessionSecret);
  if (!payload) return null;
  if (config.updatedAtMs > 0 && Number(payload.iat || 0) < config.updatedAtMs) {
    return null;
  }
  if (
    payload.sub !== 'admin_root' &&
    String(payload.u || '').trim().toLowerCase() !== config.username.toLowerCase()
  ) {
    return null;
  }
  return {
    valid: true,
    token,
    username: config.username,
    adminName: config.adminName
  };
}

function resolveAction(req) {
  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const fromQuery = parsedUrl.searchParams.get('action');
  if (fromQuery) return String(fromQuery).trim().toLowerCase();

  const pathname = parsedUrl.pathname || '';
  if (pathname === '/api/auth') return 'users-auth';
  if (pathname === '/api/products') return 'products';
  if (pathname === '/api/users') return 'users-root';
  if (pathname.startsWith('/api/users/by-username/')) return 'users-by-username';
  if (/^\/api\/users\/[^/]+\/ban$/.test(pathname)) return 'users-ban';
  if (/^\/api\/users\/[^/]+\/verify-badge$/.test(pathname)) return 'users-verify-badge';
  if (pathname.startsWith('/api/users/')) return 'users-item';
  if (pathname === '/api/password-resets/active') return 'password-resets-active';
  if (/^\/api\/password-resets\/[^/]+\/ack$/.test(pathname)) return 'password-resets-ack';
  if (pathname === '/api/password-resets') return 'password-resets-root';
  if (pathname === '/api/admin/password-resets/execute') return 'admin-password-resets-execute';
  if (/^\/api\/admin\/password-resets\/[^/]+\/reject$/.test(pathname)) return 'admin-password-resets-reject';
  if (pathname.startsWith('/api/seller-products/gdrive-status')) return 'gdrive-status';
  if (pathname.startsWith('/api/seller-products/upload-image')) return 'seller-upload-image';
  if (pathname.startsWith('/api/media/gdrive/')) return 'media-gdrive';
  if (pathname.startsWith('/api/admin/gdrive-settings/test')) return 'gdrive-settings-test';
  if (pathname.startsWith('/api/wa-bot/')) {
    return 'wa-bot-' + pathname.slice('/api/wa-bot/'.length).split('/')[0].trim().toLowerCase();
  }

  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'api' && parts[1] === 'admin' && parts[2]) {
    return String(parts[2]).trim().toLowerCase();
  }
  return '';
}

const GDRIVE_FIREBASE_PATH = 'chaiz_gdrive_bridge';
const DEFAULT_GDRIVE_TARGET_EMAIL = 'chaizstore51@gmail.com';
const DEFAULT_GDRIVE_SECRET = 'chaizstore-gdrive-bridge-2026';

function isValidAppsScriptExecUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return false;
  return /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+\/|macros\/)s\/[A-Za-z0-9_-]+\/exec(?:\?.*)?$/i.test(clean);
}

function buildGdriveThumbUrl(fileId) {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(String(fileId).trim())}&sz=w1000`;
}

async function loadGdriveBridgeSettings() {
  let remote = {};
  try {
    const res = await fetch(`${FIREBASE_DB_URL}/${GDRIVE_FIREBASE_PATH}.json?ts=${Date.now()}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json && typeof json === 'object') remote = json;
    }
  } catch (_) {}

  const webAppUrl = String(process.env.GDRIVE_WEB_APP_URL || remote.webAppUrl || '').trim();
  const secret = String(process.env.GDRIVE_SECRET || remote.secret || DEFAULT_GDRIVE_SECRET).trim();
  const targetEmail = String(process.env.GDRIVE_TARGET_EMAIL || remote.targetEmail || DEFAULT_GDRIVE_TARGET_EMAIL)
    .toLowerCase()
    .trim();

  return {
    webAppUrl,
    secret,
    targetEmail,
    configured: Boolean(webAppUrl),
    lastTestedAt: String(remote.lastTestedAt || ''),
    lastStatus: webAppUrl ? String(remote.lastStatus || 'configured') : 'unconfigured',
    lastFolderName: String(remote.lastFolderName || ''),
    lastOwnerEmail: String(remote.lastOwnerEmail || ''),
    lastError: String(remote.lastError || '')
  };
}

async function saveGdriveBridgeSettings(updates = {}) {
  const current = await loadGdriveBridgeSettings();
  const merged = {
    webAppUrl: updates.webAppUrl !== undefined ? String(updates.webAppUrl || '').trim() : current.webAppUrl,
    secret: updates.secret !== undefined ? String(updates.secret || '').trim() : current.secret,
    targetEmail:
      updates.targetEmail !== undefined
        ? String(updates.targetEmail || DEFAULT_GDRIVE_TARGET_EMAIL).toLowerCase().trim()
        : current.targetEmail,
    lastTestedAt: updates.lastTestedAt !== undefined ? String(updates.lastTestedAt || '') : current.lastTestedAt,
    lastStatus: updates.lastStatus !== undefined ? String(updates.lastStatus || '') : current.lastStatus,
    lastFolderName: updates.lastFolderName !== undefined ? String(updates.lastFolderName || '') : current.lastFolderName,
    lastOwnerEmail: updates.lastOwnerEmail !== undefined ? String(updates.lastOwnerEmail || '') : current.lastOwnerEmail,
    lastError: updates.lastError !== undefined ? String(updates.lastError || '') : current.lastError,
    updatedAt: new Date().toISOString()
  };

  await fetch(`${FIREBASE_DB_URL}/${GDRIVE_FIREBASE_PATH}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(merged),
    signal: AbortSignal.timeout(5000)
  });

  return {
    ...merged,
    configured: Boolean(merged.webAppUrl)
  };
}

async function callGdriveAppsScript({ webAppUrl, secret, payload, timeoutMs = 24000 }) {
  const cleanUrl = String(webAppUrl || '').trim();
  if (!isValidAppsScriptExecUrl(cleanUrl)) {
    throw new Error('URL Google Apps Script harus berformat https://script.google.com/macros/s/.../exec');
  }

  const res = await fetch(cleanUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, secret: String(secret || '') }),
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs)
  });

  const text = await res.text();
  const trimmed = String(text || '').trim();
  if (!trimmed) {
    throw new Error(`Google Apps Script mengembalikan respons kosong (HTTP ${res.status}).`);
  }
  if (trimmed.startsWith('<') || trimmed.toLowerCase().includes('<!doctype html')) {
    throw new Error(
      'Google Apps Script membalas halaman HTML/Login. Pastikan Deploy Web App sudah diset ke Execute as: Me dan Who has access: Anyone.'
    );
  }

  let parsed = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`Respons Google Apps Script bukan JSON valid: ${trimmed.slice(0, 120)}`);
  }

  if (!parsed || parsed.success !== true) {
    throw new Error(parsed?.error || `Upload Google Drive gagal (HTTP ${res.status}).`);
  }
  return parsed;
}

function fbSafeKey(raw) {
  return String(raw || '').trim().replace(/[.#$\[\]\/]/g, '_') || '_';
}

function resolveWorkerOnlineFromState(stateObj) {
  if (!stateObj || typeof stateObj !== 'object') return false;
  const hbMs = Date.parse(stateObj.lastHeartbeatAt || '');
  return !isNaN(hbMs) && Date.now() - hbMs <= 120000;
}

function decryptAiKeyVault(vaultKey, record) {
  if (!vaultKey || !record || !record.iv || !record.tag || !record.data) return '';
  try {
    const iv = Buffer.from(String(record.iv), 'base64url');
    const tag = Buffer.from(String(record.tag), 'base64url');
    const encrypted = Buffer.from(String(record.data), 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted);
    return String(parsed?.apiKey || '').trim();
  } catch {
    return '';
  }
}

function normalizeWaBotSnapshot(
  rawState,
  rawOutboxMap,
  rawPaymentConfig = null,
  rawAiConfig = null,
  resolvedAdminAiKey = ''
) {
  const base = rawState && typeof rawState === 'object' ? rawState : {};
  const isWorkerOnline = resolveWorkerOnlineFromState(base);
  const effectiveStatus = isWorkerOnline ? (base.status || 'offline') : 'offline';
  const state = {
    status: effectiveStatus,
    botName: base.botName || 'ChaizStore Official Bot',
    botPhone: base.botPhone || '',
    connectedJid: isWorkerOnline ? (base.connectedJid || '') : '',
    connectedNumber: isWorkerOnline ? (base.connectedNumber || '') : '',
    qrDataUrl: isWorkerOnline && effectiveStatus === 'waiting_qr' ? (base.qrDataUrl || '') : '',
    qrUpdatedAt: base.qrUpdatedAt || null,
    connectedAt: base.connectedAt || null,
    lastHeartbeatAt: base.lastHeartbeatAt || null,
    active24h: isWorkerOnline && effectiveStatus === 'connected' && Boolean(base.active24h),
    shouldStayActive: Boolean(base.shouldStayActive),
    sentCount: Number(base.sentCount) || 0,
    errorMessage: base.errorMessage || '',
    isWorkerOnline
  };
  const outbox = Object.values(rawOutboxMap || {})
    .filter(Boolean)
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
    .slice(0, 25);
  const paymentConfig = sanitizeWaPaymentConfig(
    rawPaymentConfig && typeof rawPaymentConfig === 'object' ? rawPaymentConfig : DEFAULT_PAYMENT_CONFIG,
    DEFAULT_PAYMENT_CONFIG
  );
  const effectiveKey = String(
    process.env.GEMINI_API_KEY ||
      process.env.VITE_GEMINI_API_KEY ||
      resolvedAdminAiKey ||
      ''
  ).trim();
  const aiConfig = sanitizeWaAiConfig(
    {
      ...(rawAiConfig && typeof rawAiConfig === 'object' ? rawAiConfig : DEFAULT_WA_AI_CONFIG),
      enabled: true,
      scope: 'all',
      primaryModel: 'gemini-flash-lite-latest',
      hasApiKey: Boolean(effectiveKey || rawAiConfig?.hasApiKey),
      apiKeyMasked: effectiveKey
        ? maskGeminiApiKey(effectiveKey)
        : rawAiConfig?.apiKeyMasked || ''
    },
    DEFAULT_WA_AI_CONFIG,
    { includeSecret: false }
  );
  return { state, outbox, paymentConfig, aiConfig };
}

async function fbGetJson(path, query = '') {
  try {
    const cleanQuery = String(query || '').replace(/^\?+/, '').trim();
    const qs = cleanQuery ? `${cleanQuery}&ts=${Date.now()}` : `ts=${Date.now()}`;
    const res = await fetch(`${FIREBASE_DB_URL}/${path}.json?${qs}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

async function fbWriteJson(path, method, payload) {
  const res = await fetch(`${FIREBASE_DB_URL}/${path}.json`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(6000)
  });
  return res.ok;
}

async function fbDeleteJson(path) {
  const res = await fetch(`${FIREBASE_DB_URL}/${path}.json`, {
    method: 'DELETE',
    signal: AbortSignal.timeout(5000)
  });
  return res.ok;
}

function hashUserPasswordSha256(plainPassword, salt = crypto.randomBytes(16).toString('hex')) {
  const passwordHash = crypto
    .createHash('sha256')
    .update(`${salt}:${String(plainPassword)}`, 'utf8')
    .digest('hex');
  return { passwordSalt: salt, passwordHash };
}

export default async function handler(req, res) {
  if (handleCorsAndPreflight(req, res)) return;

  const action = resolveAction(req);
  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const pathParts = parsedUrl.pathname.split('/').filter(Boolean);

  // =========================================================================
  // PUBLIC / CUSTOMER AUTHENTICATION, USERS & FORGOT PASSWORD ROUTES (VERCEL)
  // =========================================================================
  if (action === 'users-by-username' && req.method === 'GET') {
    try {
      const rawUsername = String(
        parsedUrl.searchParams.get('username') || req.query?.username || pathParts[3] || ''
      )
        .trim()
        .replace(/^@+/, '')
        .toLowerCase();
      if (!rawUsername) {
        return sendJson(res, 404, { success: false, error: 'Username belum terdaftar.' });
      }
      const [usersMap, credsMap] = await Promise.all([
        fbGetJson('registered_users'),
        fbGetJson('user_credentials')
      ]);
      const credEntry = credsMap?.[fbSafeKey(rawUsername)] || null;
      const userHit =
        Object.values(usersMap || {}).find(
          (u) =>
            u &&
            String(u.usernameLower || u.username || '')
              .trim()
              .replace(/^@+/, '')
              .toLowerCase() === rawUsername &&
            Boolean(u.passwordHash && u.passwordSalt)
        ) || null;

      let resolved = null;
      if (userHit && credEntry?.passwordHash && credEntry?.passwordSalt) {
        const uTs = Math.max(Date.parse(userHit.passwordResetAt || '') || 0, Date.parse(userHit.passwordUpdatedAt || '') || 0);
        const cTs = Math.max(
          Date.parse(credEntry.passwordResetAt || '') || 0,
          Date.parse(credEntry.passwordUpdatedAt || '') || 0,
          Date.parse(credEntry.updatedAt || '') || 0
        );
        resolved = cTs > uTs ? { ...userHit, ...credEntry, id: userHit.id || credEntry.userId } : userHit;
      } else {
        resolved = userHit || (credEntry?.passwordHash && credEntry?.passwordSalt ? { ...credEntry, id: credEntry.userId || credEntry.id } : null);
      }
      if (!resolved) {
        return sendJson(res, 404, { success: false, error: 'Username belum terdaftar.' });
      }
      return sendJson(res, 200, { success: true, data: resolved });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal memeriksa username.' });
    }
  }

  if ((action === 'users-root' || action === 'users-auth') && (req.method === 'GET' || req.method === 'POST')) {
    try {
      if (req.method === 'GET') {
        const usersMap = (await fbGetJson('registered_users')) || {};
        const users = Object.values(usersMap)
          .filter(Boolean)
          .sort((a, b) => (Number(b.lastHeartbeat) || 0) - (Number(a.lastHeartbeat) || 0));
        return sendJson(res, 200, { success: true, count: users.length, data: users });
      }

      const body = await parseBody(req);
      if (!body || typeof body !== 'object') {
        return sendJson(res, 400, { success: false, error: 'User data is required' });
      }
      const id =
        body.id ||
        body.userId ||
        body.userKey ||
        (body.email ? `usr_${String(body.email).replace(/[^a-zA-Z0-9]/g, '_')}` : `usr_${Date.now()}`);
      const safeId = fbSafeKey(id);
      const existing = (await fbGetJson(`registered_users/${safeId}`)) || {};
      const nowIso = new Date().toISOString();
      const merged = {
        ...existing,
        ...body,
        id,
        email: body.email || existing.email || null,
        username: body.username || existing.username || null,
        usernameLower: body.usernameLower || (body.username ? String(body.username).toLowerCase() : existing.usernameLower || null),
        usernameVerified: Boolean(body.usernameVerified || existing.usernameVerified),
        passwordSalt: body.passwordSalt || existing.passwordSalt || null,
        passwordHash: body.passwordHash || existing.passwordHash || null,
        passwordUpdatedAt: body.passwordUpdatedAt || existing.passwordUpdatedAt || null,
        chaizMoney:
          body.chaizMoney != null
            ? Number(body.chaizMoney) || 0
            : existing.chaizMoney != null
            ? Number(existing.chaizMoney) || 0
            : 0,
        isOfficialVerified:
          body.isOfficialVerified !== undefined
            ? Boolean(body.isOfficialVerified)
            : Boolean(existing.isOfficialVerified || existing.verifiedBadge === 'blue'),
        verifiedBadge:
          body.isOfficialVerified !== undefined
            ? Boolean(body.isOfficialVerified) || String(body.verifiedBadge || '').toLowerCase() === 'blue'
              ? 'blue'
              : 'green'
            : existing.verifiedBadge || 'green',
        banStatus: body.banStatus !== undefined ? body.banStatus : existing.banStatus || null,
        createdAt: existing.createdAt || nowIso,
        updatedAt: nowIso
      };
      await fbWriteJson(`registered_users/${safeId}`, 'PUT', merged);
      return sendJson(res, 200, { success: true, data: merged, user: merged });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal menyinkronkan akun pengguna.' });
    }
  }

  if (action === 'users-ban' && req.method === 'PUT') {
    try {
      const id = String(parsedUrl.searchParams.get('id') || req.query?.id || pathParts[2] || '').trim();
      const body = await parseBody(req);
      const safeId = fbSafeKey(id);
      const existing = (await fbGetJson(`registered_users/${safeId}`)) || { id };
      const updated = { ...existing, id, banStatus: body, updatedAt: new Date().toISOString() };
      await fbWriteJson(`registered_users/${safeId}`, 'PATCH', { banStatus: body, updatedAt: updated.updatedAt });
      return sendJson(res, 200, { success: true, data: updated });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal memperbarui status ban.' });
    }
  }

  if (action === 'users-verify-badge' && req.method === 'PUT') {
    try {
      const id = String(parsedUrl.searchParams.get('id') || req.query?.id || pathParts[2] || '').trim();
      const body = await parseBody(req);
      const isBlue = Boolean(body?.isOfficialVerified) || String(body?.verifiedBadge || '').toLowerCase() === 'blue';
      const safeId = fbSafeKey(id);
      const patch = {
        isOfficialVerified: isBlue,
        verifiedBadge: isBlue ? 'blue' : 'green',
        updatedAt: new Date().toISOString()
      };
      const existing = (await fbGetJson(`registered_users/${safeId}`)) || { id };
      await fbWriteJson(`registered_users/${safeId}`, 'PATCH', patch);
      return sendJson(res, 200, { success: true, data: { ...existing, ...patch } });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal memperbarui badge verifikasi.' });
    }
  }

  if (action === 'users-item' && req.method === 'DELETE') {
    try {
      const id = String(parsedUrl.searchParams.get('id') || req.query?.id || pathParts[2] || '').trim();
      if (id) await fbDeleteJson(`registered_users/${fbSafeKey(id)}`);
      return sendJson(res, 200, { success: true });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal menghapus akun.' });
    }
  }

  if (action === 'password-resets-active' && req.method === 'GET') {
    try {
      const uid = String(parsedUrl.searchParams.get('userId') || req.query?.userId || '').trim();
      const email = String(parsedUrl.searchParams.get('email') || req.query?.email || '').toLowerCase().trim();
      const uname = String(parsedUrl.searchParams.get('username') || req.query?.username || '')
        .trim()
        .replace(/^@+/, '')
        .toLowerCase();
      const map = (await fbGetJson('password_resets')) || {};
      const active =
        Object.values(map)
          .filter((r) => r && r.status === 'reset_done' && !r.noticeSeen)
          .sort((a, b) => Date.parse(b.resetAt || b.updatedAt || '') - Date.parse(a.resetAt || a.updatedAt || ''))
          .find((r) => {
            if (uid && r.userId === uid) return true;
            if (email && String(r.userEmail || '').toLowerCase().trim() === email) return true;
            if (uname && String(r.usernameLower || r.username || '').toLowerCase() === uname) return true;
            return false;
          }) || null;
      return sendJson(res, 200, { success: true, data: active });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal memuat status reset.' });
    }
  }

  if (action === 'password-resets-root' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const cleanUsername = String(body?.username || '').trim().replace(/^@+/, '');
      if (!cleanUsername || cleanUsername.length < 3) {
        return sendJson(res, 400, { success: false, error: 'Username minimal 3 karakter.' });
      }
      const reqId = body.id || `pwr_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const now = new Date().toISOString();
      const record = {
        id: reqId,
        userId: body.userId || null,
        userEmail: body.userEmail || null,
        accountName: String(body.accountName || cleanUsername).trim(),
        username: cleanUsername,
        usernameLower: cleanUsername.toLowerCase(),
        lastRememberedPassword: String(body.lastRememberedPassword || '').trim(),
        storeId: body.storeId || null,
        storeName: body.storeName || null,
        status: 'pending',
        tempPassword: null,
        resetBy: null,
        resetAt: null,
        noticeSeen: false,
        createdAt: now,
        updatedAt: now
      };
      await fbWriteJson(`password_resets/${fbSafeKey(reqId)}`, 'PUT', record);
      return sendJson(res, 201, { success: true, data: record });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal menyimpan permintaan reset.' });
    }
  }

  if (action === 'password-resets-ack' && req.method === 'POST') {
    try {
      const reqId = String(parsedUrl.searchParams.get('id') || req.query?.id || pathParts[2] || '').trim();
      const body = await parseBody(req);
      if (reqId) {
        const patch = {
          noticeSeen: true,
          ...(body?.markCompleted ? { status: 'completed', completedAt: new Date().toISOString() } : {}),
          updatedAt: new Date().toISOString()
        };
        await fbWriteJson(`password_resets/${fbSafeKey(reqId)}`, 'PATCH', patch);
      }
      return sendJson(res, 200, { success: true });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal konfirmasi reset.' });
    }
  }

  // Public Google Drive Bridge status, upload, & image proxy routes
  if (req.method === 'GET' && action === 'gdrive-status') {
    try {
      const s = await loadGdriveBridgeSettings();
      return sendJson(res, 200, {
        success: true,
        configured: s.configured,
        targetEmail: s.targetEmail,
        lastStatus: s.lastStatus,
        lastFolderName: s.lastFolderName
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err?.message || 'Gagal membaca status Drive.' });
    }
  }

  if (req.method === 'GET' && action === 'media-gdrive') {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathParts = parsedUrl.pathname.split('/').filter(Boolean);
    const fileId = String(parsedUrl.searchParams.get('fileId') || pathParts[pathParts.length - 1] || '').trim();
    if (!fileId || !/^[A-Za-z0-9_-]{8,120}$/.test(fileId)) {
      return sendJson(res, 400, { success: false, error: 'Invalid fileId' });
    }
    const candidates = [
      buildGdriveThumbUrl(fileId),
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1000`,
      `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
      `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`
    ];
    for (const targetUrl of candidates) {
      try {
        const upstream = await fetch(targetUrl, {
          redirect: 'follow',
          signal: AbortSignal.timeout(15000)
        });
        const contentType = upstream.headers.get('content-type') || '';
        const lowerCt = contentType.toLowerCase();
        if (upstream.ok && (lowerCt.startsWith('image/') || lowerCt.startsWith('video/'))) {
          const buffer = Buffer.from(await upstream.arrayBuffer());
          res.setHeader?.('Content-Type', contentType);
          res.setHeader?.('Cache-Control', 'public, max-age=86400');
          if (typeof res.status === 'function' && typeof res.send === 'function') {
            return res.status(200).send(buffer);
          }
          res.writeHead?.(200, { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=86400' });
          return res.end(buffer);
        }
      } catch (_) {}
    }
    return sendJson(res, 404, { success: false, error: 'Media unavailable from Google Drive' });
  }

  if (req.method === 'POST' && action === 'seller-upload-image') {
    try {
      const body = await parseBody(req);
      const { dataUrl, fileName, sellerId, sellerStoreName, productName } = body || {};
      const rawDataUrl = String(dataUrl || '').trim();
      const match = rawDataUrl.match(/^data:((?:image\/(?:jpeg|jpg|png|webp|gif))|(?:video\/(?:mp4|webm|quicktime|ogg)));base64,([A-Za-z0-9+/=\r\n]+)$/i);
      if (!match) {
        return sendJson(res, 400, {
          success: false,
          error: 'Format media tidak valid. Gunakan foto (JPG, PNG, WEBP, GIF) atau video (MP4, WEBM).'
        });
      }

      const rawMime = match[1].toLowerCase();
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const isVideo = mimeType.startsWith('video/');
      const base64Data = match[2].replace(/\s+/g, '');
      const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
      const maxUploadBytes = isVideo ? 3.2 * 1024 * 1024 : 4 * 1024 * 1024;
      if (estimatedBytes > maxUploadBytes) {
        return sendJson(res, 400, {
          success: false,
          error: isVideo
            ? 'Ukuran video melebihi 3 MB. Untuk video besar, upload ke Google Drive lalu tempel link Google Drive-nya.'
            : 'Ukuran foto setelah kompresi masih melebihi 4 MB.'
        });
      }

      const settings = await loadGdriveBridgeSettings();
      if (!settings.webAppUrl) {
        return sendJson(res, 400, {
          success: false,
          code: 'GDRIVE_NOT_CONFIGURED',
          error: 'Penyimpanan Google Drive belum disetel Admin. Buka Admin Studio -> Seller Toko -> Google Drive Storage untuk menempel URL Web App Apps Script.'
        });
      }

      const subType = mimeType.split('/')[1] || (isVideo ? 'mp4' : 'jpg');
      const ext =
        subType === 'png'
          ? 'png'
          : subType === 'webp'
          ? 'webp'
          : subType === 'gif'
          ? 'gif'
          : subType === 'webm'
          ? 'webm'
          : subType === 'quicktime'
          ? 'mov'
          : isVideo
          ? 'mp4'
          : 'jpg';
      const slugBase =
        String(sellerStoreName || productName || fileName || sellerId || 'produk')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 32) || 'produk';
      const finalFileName = `chaiz_${slugBase}_${Date.now()}.${ext}`;

      const driveRes = await callGdriveAppsScript({
        webAppUrl: settings.webAppUrl,
        secret: settings.secret,
        timeoutMs: isVideo ? 40000 : 24000,
        payload: {
          action: 'upload',
          fileName: finalFileName,
          mimeType,
          base64Data,
          expectedOwnerEmail: settings.targetEmail || DEFAULT_GDRIVE_TARGET_EMAIL,
          sellerId: String(sellerId || ''),
          storeName: String(sellerStoreName || '')
        }
      });

      const fileId = String(driveRes.fileId || '').trim();
      if (!fileId) {
        return sendJson(res, 502, { success: false, error: 'Google Drive tidak mengembalikan fileId.' });
      }

      return sendJson(res, 201, {
        success: true,
        data: {
          fileId,
          mediaType: isVideo ? 'video' : 'image',
          fileName: driveRes.fileName || finalFileName,
          folderName: driveRes.folderName || settings.lastFolderName || 'ChaizStore_Produk',
          imageUrl: isVideo ? '' : (driveRes.thumbnailUrl || buildGdriveThumbUrl(fileId)),
          videoUrl: isVideo ? `/api/media/gdrive/${encodeURIComponent(fileId)}` : '',
          proxyUrl: `/api/media/gdrive/${encodeURIComponent(fileId)}`,
          viewUrl: driveRes.viewUrl || `https://drive.google.com/file/d/${fileId}/view`,
          sizeBytes: driveRes.sizeBytes || estimatedBytes
        }
      });
    } catch (err) {
      return sendJson(res, 502, {
        success: false,
        error: err?.message || 'Gagal mengunggah media ke Google Drive.'
      });
    }
  }

  if (
    req.method !== 'POST' &&
    !(
      req.method === 'GET' &&
      (action === 'gdrive-settings' ||
        action === 'password-resets-root' ||
        action === 'wa-bot-status' ||
        action === 'products' ||
        action === 'gateway-config' ||
        action === 'gateway-sessions')
    ) &&
    !(req.method === 'PATCH' && action === 'admin-password-resets-reject')
  ) {
    return sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
  }

  if (action === 'logout') {
    return sendJson(res, 200, { success: true });
  }

  try {
    const config = await loadEffectiveAdminConfig();
    if (!config.configured) {
      return sendJson(res, 503, {
        success: false,
        error:
          'Kredensial admin belum diatur di server Vercel. Tambahkan ADMIN_USERNAME dan ADMIN_PASSWORD di Vercel -> Settings -> Environment Variables, lalu Redeploy.'
      });
    }

    const body = req.method === 'POST' ? await parseBody(req) : {};

    if (action === 'products') {
      if (req.method === 'GET') {
        const rawCloud = await fbGetJson('products');
        const merged = rawCloud ? mergeProductsWithCatalog(rawCloud) : [];
        return sendJson(res, 200, { success: true, data: merged });
      }

      const mutAction = String(body?.action || '').trim();
      if (!mutAction) {
        return sendJson(res, 400, { success: false, error: 'Aksi mutasi produk wajib diisi.' });
      }
      const token = extractToken(req, body);
      const session = token ? verifyAdminSessionToken(token, config) : null;
      const isOrderDeduction = mutAction === 'deduct_stock' || mutAction === 'claim_instant';

      if (!session) {
        if (!isOrderDeduction || !body?.orderId) {
          return sendJson(res, 401, {
            success: false,
            error: 'Sesi admin diperlukan untuk mengubah stok & data Gudang produk.'
          });
        }
        const trx = await fbGetJson(`transactions/${fbSafeKey(body.orderId)}`);
        if (!trx || !trx.id) {
          return sendJson(res, 401, {
            success: false,
            error: 'Transaksi orderId tidak terverifikasi untuk pengurangan stok.'
          });
        }
      }

      const rawCloud = await fbGetJson('products');
      const nextCatalog = applyProductMutationOnList(rawCloud, body);
      const ok = await fbWriteJson('products', 'PUT', nextCatalog);
      if (!ok) {
        return sendJson(res, 502, {
          success: false,
          error: 'Gagal menyimpan pembaruan Gudang ke Firebase Cloud.'
        });
      }
      return sendJson(res, 200, { success: true, data: nextCatalog });
    }

    if (action === 'wa-bot-status' && req.method === 'GET') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const [rawState, rawOutbox, rawPaymentCfg, rawAiCfg, rawAiKeyVault] = await Promise.all([
        fbGetJson('chaiz_wa_bot/state'),
        fbGetJson('chaiz_wa_bot/outbox', 'orderBy="$key"&limitToLast=25'),
        fbGetJson('chaiz_wa_bot/payment_config'),
        fbGetJson('chaiz_wa_bot/ai_config'),
        fbGetJson('sec_adm_ai_vault_v1')
      ]);
      const envKey = String(
        process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || ''
      ).trim();
      const vaultAiKey = envKey ? '' : decryptAiKeyVault(config.vaultKey, rawAiKeyVault);
      const resolvedKey = envKey || vaultAiKey;
      return sendJson(res, 200, {
        success: true,
        data: normalizeWaBotSnapshot(rawState, rawOutbox, rawPaymentCfg, rawAiCfg, resolvedKey)
      });
    }

    if (action === 'wa-bot-ai-config' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const [existingAi, rawAiKeyVault] = await Promise.all([
        fbGetJson('chaiz_wa_bot/ai_config'),
        fbGetJson('sec_adm_ai_vault_v1')
      ]);
      const incoming = body?.aiConfig && typeof body.aiConfig === 'object' ? body.aiConfig : body;
      const incomingKey = typeof incoming?.apiKey === 'string' ? incoming.apiKey.trim() : '';
      const envKey = String(
        process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || ''
      ).trim();
      const existingVaultKey = envKey ? '' : decryptAiKeyVault(config.vaultKey, rawAiKeyVault);
      const effectiveKey = incomingKey || envKey || existingVaultKey;

      if (incomingKey && config.vaultKey) {
        const enc = encryptVaultPayload(config.vaultKey, { apiKey: incomingKey, updatedAtMs: Date.now() });
        await fbWriteJson('sec_adm_ai_vault_v1', 'PUT', enc);
      }

      const nextPublicAi = sanitizeWaAiConfig(
        {
          ...incoming,
          hasApiKey: Boolean(effectiveKey || existingAi?.hasApiKey),
          apiKeyMasked: effectiveKey
            ? maskGeminiApiKey(effectiveKey)
            : existingAi?.apiKeyMasked || ''
        },
        existingAi || DEFAULT_WA_AI_CONFIG,
        { includeSecret: false }
      );
      nextPublicAi.updatedAt = new Date().toISOString();
      await fbWriteJson('chaiz_wa_bot/ai_config', 'PUT', nextPublicAi);
      return sendJson(res, 200, {
        success: true,
        data: { aiConfig: { ...nextPublicAi, ...(effectiveKey ? { apiKey: effectiveKey } : {}) } }
      });
    }

    if (action === 'wa-bot-ai-test' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const testQ = String(body?.message || 'cek stok gemini pro').trim();
      const [rawProducts, rawAiKeyVault, rawAiCfg] = await Promise.all([
        fbGetJson('products'),
        fbGetJson('sec_adm_ai_vault_v1'),
        fbGetJson('chaiz_wa_bot/ai_config')
      ]);
      const catalog = mergeProductsWithCatalog(rawProducts || []);
      const matches = findMatchingProductsInText(testQ, catalog);
      const summary = buildCatalogSummaryForAi(matches.length > 0 ? matches : catalog.slice(0, 5));
      const replyLines = summary
        .map((p) => {
          const durs = p.durations.map((d) => `${d.name}: Rp ${d.price.toLocaleString('id-ID')} (Sisa ${d.availableStock})`).join(', ');
          return `• ${p.name} [${p.isInstantReady ? 'Instant' : 'Manual'}]: ${durs}`;
        })
        .join('\n');

      const envKey = String(
        process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || ''
      ).trim();
      const resolvedKey = envKey || decryptAiKeyVault(config.vaultKey, rawAiKeyVault);
      if (resolvedKey) {
        const chosenModel = rawAiCfg?.primaryModel || 'gemini-flash-lite-latest';
        for (const m of [chosenModel, 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-flash-latest']) {
          try {
            const gRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(resolvedKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  systemInstruction: {
                    parts: [{ text: `Kamu ChaizStore Service AI. Jawab singkat dari data Gudang live:\n${replyLines}` }]
                  },
                  contents: [{ role: 'user', parts: [{ text: testQ }] }],
                  generationConfig: { temperature: 0.3, maxOutputTokens: 320 }
                }),
                signal: AbortSignal.timeout(8000)
              }
            );
            if (gRes.ok) {
              const gJson = await gRes.json().catch(() => null);
              const txt = gJson?.candidates?.[0]?.content?.parts?.find((p) => !p.thought && p.text)?.text;
              if (txt) {
                return sendJson(res, 200, {
                  success: true,
                  data: { reply: txt.trim(), modelUsed: m, usedGemini: true }
                });
              }
            }
          } catch (_) {}
        }
      }

      return sendJson(res, 200, {
        success: true,
        data: {
          reply: `Cek Gudang Live:\n${replyLines || 'Belum ada stok tersedia.'}`,
          modelUsed: 'cloud-gudang-preview',
          usedGemini: false
        }
      });
    }

    if (action === 'wa-bot-payment-config' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const existingCfg = (await fbGetJson('chaiz_wa_bot/payment_config')) || DEFAULT_PAYMENT_CONFIG;
      const incoming = body?.paymentConfig && typeof body.paymentConfig === 'object' ? body.paymentConfig : body;
      const nextCfg = sanitizeWaPaymentConfig(incoming, existingCfg);
      if (incoming?.imageDataUrl === '') {
        nextCfg.imageDataUrl = '';
      }
      nextCfg.updatedAt = new Date().toISOString();
      await fbWriteJson('chaiz_wa_bot/payment_config', 'PUT', nextCfg);
      return sendJson(res, 200, {
        success: true,
        data: { paymentConfig: nextCfg }
      });
    }

    if (action === 'wa-bot-payment-test' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const norm = normalizeIndonesianWaPhone(body?.phone || '');
      if (!norm.isValid) {
        return sendJson(res, 400, {
          success: false,
          error: 'Nomor WhatsApp tujuan tes harus valid (awalan 08xx).'
        });
      }
      const rawCfg = (await fbGetJson('chaiz_wa_bot/payment_config')) || DEFAULT_PAYMENT_CONFIG;
      const cfg = sanitizeWaPaymentConfig(rawCfg, DEFAULT_PAYMENT_CONFIG);
      const jobId = `wa_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const job = {
        id: jobId,
        orderId: `PAYTEST-${Date.now().toString().slice(-4)}`,
        customerName: session.adminName || 'Tes Payment Admin',
        phone: norm.display08,
        cleanPhone: norm.intl62,
        message: cfg.message,
        sendPaymentImage: Boolean(cfg.includeImage),
        hasReceiptImage: Boolean(cfg.includeImage),
        triggerSource: 'payment_test',
        status: 'queued',
        createdAt: new Date().toISOString(),
        sentAt: null,
        error: ''
      };
      await fbWriteJson(`chaiz_wa_bot/outbox/${fbSafeKey(jobId)}`, 'PUT', job);
      return sendJson(res, 200, {
        success: true,
        data: job
      });
    }

    if (action === 'wa-bot-activate' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const botName = String(body?.botName || '').trim() || 'ChaizStore Official Bot';
      const norm = normalizeIndonesianWaPhone(body?.botPhone || '');
      if (!norm.isValid) {
        return sendJson(res, 400, {
          success: false,
          error: 'Nomor telepon WhatsApp harus diawali 08 dan terdiri dari 10–15 digit angka (contoh: 081234567890).'
        });
      }

      const nowIso = new Date().toISOString();
      const command = {
        id: `cmd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        action: 'activate',
        botName,
        botPhone: norm.display08,
        requestedAt: nowIso,
        requestedBy: session.username || 'Admin ChaizStore'
      };
      const existingRawState = (await fbGetJson('chaiz_wa_bot/state')) || {};
      const workerOnline = resolveWorkerOnlineFromState(existingRawState);
      const sameNumberAlreadyConnected =
        workerOnline && existingRawState.status === 'connected' && existingRawState.botPhone === norm.display08;
      const statePatch = {
        ...existingRawState,
        botName,
        botPhone: norm.display08,
        shouldStayActive: true,
        status: workerOnline ? (sameNumberAlreadyConnected ? 'connected' : 'connecting') : 'offline',
        active24h: sameNumberAlreadyConnected ? Boolean(existingRawState.active24h) : false,
        qrDataUrl: sameNumberAlreadyConnected ? '' : (existingRawState.qrDataUrl && existingRawState.botPhone === norm.display08 && workerOnline ? existingRawState.qrDataUrl : ''),
        errorMessage: workerOnline
          ? ''
          : 'Bot Worker 24 Jam (Node.js) belum aktif. Jalankan server bot di komputer/VPS agar QR Code muncul otomatis.'
      };
      // Update state dulu lalu kirim command agar QR baru dari worker tidak tertimpa race condition
      await fbWriteJson('chaiz_wa_bot/state', 'PATCH', {
        botName: statePatch.botName,
        botPhone: statePatch.botPhone,
        shouldStayActive: statePatch.shouldStayActive,
        status: statePatch.status,
        active24h: statePatch.active24h,
        errorMessage: statePatch.errorMessage
      });
      await fbWriteJson('chaiz_wa_bot/command', 'PUT', command);
      const snap = normalizeWaBotSnapshot(statePatch, null);
      return sendJson(res, 200, {
        success: true,
        data: {
          command,
          state: snap.state,
          workerOnline
        }
      });
    }

    if (action === 'wa-bot-disconnect' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const command = {
        id: `cmd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        action: 'disconnect',
        requestedAt: new Date().toISOString(),
        requestedBy: session.username || 'Admin ChaizStore'
      };
      const existingRawState = (await fbGetJson('chaiz_wa_bot/state')) || {};
      const statePatch = {
        ...existingRawState,
        status: 'offline',
        connectedJid: '',
        connectedNumber: '',
        qrDataUrl: '',
        qrUpdatedAt: null,
        active24h: false,
        shouldStayActive: false,
        errorMessage: ''
      };
      await Promise.all([
        fbWriteJson('chaiz_wa_bot/command', 'PUT', command),
        fbWriteJson('chaiz_wa_bot/state', 'PUT', statePatch)
      ]);
      const snap = normalizeWaBotSnapshot(statePatch, null);
      return sendJson(res, 200, {
        success: true,
        data: { state: snap.state }
      });
    }

    if (action === 'wa-bot-send' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = token ? verifyAdminSessionToken(token, config) : null;
      const orderId = String(body?.orderId || '').trim();
      const triggerSource = String(body?.triggerSource || (session ? 'web_fulfill' : 'instant_auto')).trim();
      let authorizedPhone = body?.phone || '';
      let customerName = String(body?.customerName || 'Pelanggan').trim();

      if (!session) {
        if (!orderId) {
          return sendJson(res, 401, { success: false, error: 'Akses ditolak. Token admin atau Order Instant sah diperlukan.' });
        }
        const trx = await fbGetJson(`transactions/${fbSafeKey(orderId)}`);
        const isVerifiedInstant =
          trx &&
          String(trx.status || '').toLowerCase() === 'completed' &&
          (trx.autoDelivered === true || trx.deliveryMethod === 'instant_auto');
        if (!isVerifiedInstant) {
          return sendJson(res, 401, {
            success: false,
            error: 'Pesanan Instant terverifikasi tidak ditemukan atau belum berstatus selesai.'
          });
        }
        authorizedPhone = trx.customerPhone || authorizedPhone;
        customerName = trx.customerName || customerName;
      }

      const norm = normalizeIndonesianWaPhone(authorizedPhone);
      if (!norm.isValid) {
        return sendJson(res, 400, {
          success: false,
          error: 'Nomor WhatsApp pelanggan tidak valid (harus 08xx / 628xx).'
        });
      }
      const cleanMessage = String(body?.message || '').trim().slice(0, 4096);
      if (!cleanMessage) {
        return sendJson(res, 400, { success: false, error: 'Isi struk pesan WhatsApp tidak boleh kosong.' });
      }
      const rawMeta = body?.receiptMeta && typeof body.receiptMeta === 'object' ? body.receiptMeta : null;
      const clipMeta = (v, max = 240) => String(v === null || v === undefined ? '' : v).trim().slice(0, max);
      const cleanMeta = rawMeta
        ? {
            storeName: clipMeta(rawMeta.storeName || 'UMKM JB Chaizstore', 80) || 'UMKM JB Chaizstore',
            orderId: clipMeta(rawMeta.orderId || orderId, 80) || '-',
            customerName: clipMeta(rawMeta.customerName || customerName, 120),
            productName: clipMeta(rawMeta.productName || 'Produk Digital', 160),
            usernameLabel: clipMeta(rawMeta.usernameLabel || 'Username', 48),
            customerUsername: clipMeta(rawMeta.customerUsername, 120),
            customerEmail: clipMeta(rawMeta.customerEmail, 160),
            customerPhone: clipMeta(rawMeta.customerPhone || norm.display08, 40),
            duration: clipMeta(rawMeta.duration, 80),
            warranty: clipMeta(rawMeta.warranty, 120),
            totalFormatted: clipMeta(rawMeta.totalFormatted, 60),
            dateFormatted: clipMeta(rawMeta.dateFormatted, 80)
          }
        : null;
      const cleanFallback = String(body?.fallbackMessage || '').trim().slice(0, 4096);

      const jobId = `wa_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const job = {
        id: jobId,
        orderId,
        customerName,
        phone: norm.display08,
        cleanPhone: norm.intl62,
        message: cleanMessage,
        ...(cleanMeta ? { receiptMeta: cleanMeta, hasReceiptImage: true } : {}),
        ...(cleanFallback ? { fallbackMessage: cleanFallback } : {}),
        triggerSource,
        status: 'queued',
        createdAt: new Date().toISOString(),
        sentAt: null,
        error: ''
      };
      await fbWriteJson(`chaiz_wa_bot/outbox/${fbSafeKey(jobId)}`, 'PUT', job);
      return sendJson(res, 200, {
        success: true,
        data: job
      });
    }

    if (action === 'password-resets-root' && req.method === 'GET') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const map = (await fbGetJson('password_resets')) || {};
      const list = Object.values(map)
        .filter(Boolean)
        .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
      return sendJson(res, 200, { success: true, count: list.length, data: list });
    }

    if (action === 'admin-password-resets-execute' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const {
        requestId = '',
        userId = '',
        username = '',
        userEmail = '',
        accountName = '',
        tempPassword = '123456'
      } = body || {};
      const cleanTemp = String(tempPassword || '123456').trim() || '123456';
      const existingReq = requestId ? await fbGetJson(`password_resets/${fbSafeKey(requestId)}`) : null;
      const cleanHandle = String(username || existingReq?.username || '').trim().replace(/^@+/, '');
      const cleanHandleLower = cleanHandle.toLowerCase();
      const targetUserId = userId || existingReq?.userId || (cleanHandleLower ? `usr_${cleanHandleLower}` : `usr_${Date.now()}`);
      const safeUid = fbSafeKey(targetUserId);
      const existingUser = (await fbGetJson(`registered_users/${safeUid}`)) || {};
      const { passwordSalt, passwordHash } = hashUserPasswordSha256(cleanTemp);
      const now = new Date().toISOString();

      const updatedUser = {
        ...existingUser,
        id: targetUserId,
        name: existingUser.name || accountName || existingReq?.accountName || cleanHandle,
        email: existingUser.email || userEmail || existingReq?.userEmail || `${cleanHandleLower}@chaizstore.id`,
        username: cleanHandle || existingUser.username || cleanHandleLower,
        usernameLower: cleanHandleLower || existingUser.usernameLower,
        usernameVerified: true,
        passwordSalt,
        passwordHash,
        passwordUpdatedAt: now,
        mustChangePassword: true,
        passwordResetAt: now,
        updatedAt: now
      };
      const updatedReq = {
        ...(existingReq || { id: requestId || `pwr_${Date.now()}` }),
        userId: targetUserId,
        userEmail: updatedUser.email,
        username: updatedUser.username,
        usernameLower: updatedUser.usernameLower,
        status: 'reset_done',
        tempPassword: cleanTemp,
        resetBy: session.username || 'Admin ChaizStore',
        resetAt: now,
        noticeSeen: false,
        updatedAt: now
      };
      const ops = [
        fbWriteJson(`registered_users/${safeUid}`, 'PUT', updatedUser),
        fbWriteJson(`password_resets/${fbSafeKey(updatedReq.id)}`, 'PUT', updatedReq)
      ];
      if (updatedUser.usernameLower) {
        ops.push(
          fbWriteJson(`user_credentials/${fbSafeKey(updatedUser.usernameLower)}`, 'PUT', {
            userId: targetUserId,
            email: updatedUser.email,
            name: updatedUser.name,
            username: updatedUser.username,
            usernameLower: updatedUser.usernameLower,
            passwordSalt,
            passwordHash,
            mustChangePassword: true,
            passwordUpdatedAt: now,
            passwordResetAt: now,
            updatedAt: now
          })
        );
      }
      await Promise.allSettled(ops);
      return sendJson(res, 200, {
        success: true,
        data: { success: true, user: updatedUser, request: updatedReq, tempPassword: cleanTemp }
      });
    }

    if (action === 'admin-password-resets-reject' && req.method === 'PATCH') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const reqId = String(parsedUrl.searchParams.get('id') || req.query?.id || pathParts[3] || '').trim();
      const existing = reqId ? await fbGetJson(`password_resets/${fbSafeKey(reqId)}`) : null;
      if (!existing) {
        return sendJson(res, 404, { success: false, error: 'Permintaan tidak ditemukan.' });
      }
      const updated = {
        ...existing,
        status: 'rejected',
        note: body?.reason || 'Data tidak cocok atau pengajuan ditolak.',
        resetBy: session.username || 'Admin ChaizStore',
        updatedAt: new Date().toISOString()
      };
      await fbWriteJson(`password_resets/${fbSafeKey(reqId)}`, 'PUT', updated);
      return sendJson(res, 200, { success: true, data: updated });
    }

    if (action === 'gateway-config') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      if (req.method === 'GET') {
        const gwCfg = await getCloudSelfGatewayConfig({ includeSecret: true });
        return sendJson(res, 200, { success: true, data: gwCfg });
      }
      const incoming = body?.config && typeof body.config === 'object' ? body.config : (body || {});
      const saved = await saveCloudSelfGatewayConfig(incoming);
      if (!saved.success) {
        return sendJson(res, 400, { success: false, error: saved.error });
      }
      return sendJson(res, 200, { success: true, data: saved.config });
    }

    if (action === 'gateway-sessions' && req.method === 'GET') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const limit = Number(parsedUrl.searchParams.get('limit') || 50);
      const [gwCfg, sessions, logs] = await Promise.all([
        getCloudSelfGatewayConfig({ includeSecret: true }),
        listCloudSelfGatewaySessions(limit),
        listCloudSelfGatewayWebhookLogs(40)
      ]);
      return sendJson(res, 200, {
        success: true,
        data: { config: gwCfg, sessions, logs }
      });
    }

    if (action === 'gateway-confirm' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const confirmed = await confirmCloudSelfGatewaySession({
        paymentId: body?.paymentId,
        paidSource: 'admin_manual',
        matchedNotificationText: body?.note || `Dikonfirmasi lunas manual oleh ${session.adminName || 'Admin ChaizStore'}`,
        matchedChannel: 'Admin Manual'
      });
      if (!confirmed.success) {
        return sendJson(res, 404, confirmed);
      }
      return sendJson(res, 200, { success: true, data: confirmed.payment, alreadyPaid: Boolean(confirmed.alreadyPaid) });
    }

    if (action === 'gateway-test-webhook' && req.method === 'POST') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const result = await processCloudSelfGatewayWebhook({
        text: body?.text || '',
        amount: body?.amount ?? null,
        appName: 'Simulasi Admin',
        sourceIp: 'admin-panel',
        dryRun: !body?.applyMatch
      });
      return sendJson(res, result.statusCode || 200, result);
    }

    if (action === 'gdrive-settings') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      if (req.method === 'GET') {
        const s = await loadGdriveBridgeSettings();
        return sendJson(res, 200, { success: true, data: s });
      }
      const { webAppUrl = '', secret, targetEmail } = body || {};
      const cleanUrl = String(webAppUrl || '').trim();
      if (cleanUrl && !isValidAppsScriptExecUrl(cleanUrl)) {
        return sendJson(res, 400, {
          success: false,
          error: 'URL harus berbentuk https://script.google.com/macros/s/.../exec'
        });
      }
      const updated = await saveGdriveBridgeSettings({
        webAppUrl: cleanUrl,
        ...(secret !== undefined ? { secret: String(secret).trim() } : {}),
        ...(targetEmail !== undefined ? { targetEmail: String(targetEmail).toLowerCase().trim() } : {}),
        lastStatus: cleanUrl ? 'configured' : 'unconfigured',
        lastError: ''
      });
      return sendJson(res, 200, { success: true, data: updated });
    }

    if (action === 'gdrive-settings-test') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Token sesi admin tidak valid atau kedaluwarsa.' });
      }
      const current = await loadGdriveBridgeSettings();
      const targetUrl = String(body?.webAppUrl ?? current.webAppUrl ?? '').trim();
      const targetSecret = String(body?.secret ?? current.secret ?? DEFAULT_GDRIVE_SECRET).trim();
      const expectedOwnerEmail = String(body?.targetEmail ?? current.targetEmail ?? DEFAULT_GDRIVE_TARGET_EMAIL)
        .toLowerCase()
        .trim();

      if (!targetUrl) {
        return sendJson(res, 400, { success: false, error: 'Masukkan Web App URL Google Apps Script terlebih dahulu.' });
      }
      if (!isValidAppsScriptExecUrl(targetUrl)) {
        return sendJson(res, 400, {
          success: false,
          error: 'Format URL tidak valid. Gunakan link /exec hasil Deploy Web App dari script.google.com.'
        });
      }

      try {
        const pingRes = await callGdriveAppsScript({
          webAppUrl: targetUrl,
          secret: targetSecret,
          payload: { action: 'ping', expectedOwnerEmail },
          timeoutMs: 20000
        });

        const detectedEmail = String(pingRes.ownerEmail || '').toLowerCase().trim();
        if (expectedOwnerEmail && detectedEmail.includes('@') && detectedEmail !== expectedOwnerEmail) {
          throw new Error(
            `Akun Google Drive yang terhubung adalah "${detectedEmail}", bukan "${expectedOwnerEmail}". Harap Deploy Apps Script dari akun ${expectedOwnerEmail}.`
          );
        }

        const saved = await saveGdriveBridgeSettings({
          webAppUrl: targetUrl,
          secret: targetSecret,
          targetEmail: expectedOwnerEmail,
          lastTestedAt: new Date().toISOString(),
          lastStatus: 'connected',
          lastFolderName: pingRes.folderName || 'ChaizStore_Produk',
          lastOwnerEmail: pingRes.ownerEmail || expectedOwnerEmail,
          lastError: ''
        });
        return sendJson(res, 200, { success: true, data: saved, ping: pingRes });
      } catch (err) {
        await saveGdriveBridgeSettings({
          lastTestedAt: new Date().toISOString(),
          lastStatus: 'error',
          lastError: err?.message || 'Gagal terhubung ke Google Apps Script'
        }).catch(() => {});
        return sendJson(res, 400, { success: false, error: err?.message || 'Gagal menguji koneksi Google Drive.' });
      }
    }

    if (action === 'login') {
      const username = String(body?.username || '').trim();
      const password = String(body?.password || '');
      const pin = body?.pin !== undefined && body?.pin !== null ? String(body.pin).trim() : '';

      if (!username || !password) {
        return sendJson(res, 400, {
          success: false,
          error: 'Username dan password admin wajib diisi!'
        });
      }

      const isUserMatch = username.toLowerCase() === config.username.toLowerCase();
      const isPassMatch = verifyAdminPassword(password, config);

      if (!isUserMatch || !isPassMatch) {
        return sendJson(res, 401, {
          success: false,
          error: 'Username atau password admin salah! Periksa kembali huruf besar/kecil.'
        });
      }

      // Tahap 1 sukses -> wajib verifikasi PIN Keamanan (6-8 digit angka)
      if (!pin) {
        const challengeToken = createPinChallengeToken(config);
        return sendJson(res, 200, {
          success: true,
          requiresPin: true,
          challengeToken,
          admin: {
            username: config.username,
            adminName: config.adminName
          }
        });
      }

      if (!isValidAdminPinFormat(pin)) {
        return sendJson(res, 400, {
          success: false,
          error: 'PIN Admin wajib terdiri dari 6 sampai 8 digit angka!'
        });
      }

      if (!verifyAdminPin(pin, config)) {
        return sendJson(res, 401, {
          success: false,
          error: 'PIN Keamanan salah!'
        });
      }

      const token = createAdminSessionToken(config);
      return sendJson(res, 200, {
        success: true,
        requiresPin: false,
        token,
        admin: {
          username: config.username,
          adminName: config.adminName
        }
      });
    }

    if (action === 'verify-pin') {
      const challengeToken = String(body?.challengeToken || '').trim();
      const pin = String(body?.pin || '').trim();

      const challengePayload = verifySignedPayloadToken(
        challengeToken,
        PIN_CHALLENGE_PREFIX,
        config.sessionSecret
      );
      if (
        !challengePayload ||
        challengePayload.sub !== 'admin_pin_challenge' ||
        String(challengePayload.u || '').toLowerCase() !== config.username.toLowerCase()
      ) {
        return sendJson(res, 401, {
          success: false,
          error: 'Sesi verifikasi PIN telah kedaluwarsa. Silakan masukkan username & password kembali.'
        });
      }

      if (!isValidAdminPinFormat(pin)) {
        return sendJson(res, 400, {
          success: false,
          error: 'PIN Keamanan wajib minimal 6 digit dan maksimal 8 digit angka!'
        });
      }

      if (!verifyAdminPin(pin, config)) {
        return sendJson(res, 401, {
          success: false,
          error: 'PIN Keamanan tidak sesuai! Periksa kembali 6–8 digit PIN Anda.'
        });
      }

      const token = createAdminSessionToken(config);
      return sendJson(res, 200, {
        success: true,
        token,
        admin: {
          username: config.username,
          adminName: config.adminName
        }
      });
    }

    if (action === 'verify') {
      const token = extractToken(req, body);
      if (!token) {
        return sendJson(res, 401, { success: false, error: 'Token sesi tidak ditemukan' });
      }
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, { success: false, error: 'Sesi kedaluwarsa atau tidak valid' });
      }
      return sendJson(res, 200, { success: true, admin: session });
    }

    if (action === 'change-password') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, {
          success: false,
          error: 'Sesi admin tidak valid atau sudah kedaluwarsa. Silakan login kembali.'
        });
      }

      if (!verifyAdminPassword(body?.oldPassword, config)) {
        return sendJson(res, 400, {
          success: false,
          error: 'Password lama tidak sesuai!'
        });
      }

      const newPassword = String(body?.newPassword || '');
      if (newPassword.length < 6) {
        return sendJson(res, 400, {
          success: false,
          error: 'Password baru minimal harus 6 karakter!'
        });
      }

      const finalUsername = String(body?.newUsername || config.username).trim() || config.username;
      const savedConfig = await saveVaultCredentials(config, {
        username: finalUsername,
        newPassword,
        adminName: config.adminName
      });

      const freshToken = createAdminSessionToken(savedConfig, { iat: savedConfig.updatedAtMs });
      return sendJson(res, 200, {
        success: true,
        token: freshToken,
        admin: {
          username: savedConfig.username,
          adminName: savedConfig.adminName
        }
      });
    }

    if (action === 'change-pin') {
      const token = extractToken(req, body);
      const session = verifyAdminSessionToken(token, config);
      if (!session) {
        return sendJson(res, 401, {
          success: false,
          error: 'Sesi admin tidak valid atau sudah kedaluwarsa. Silakan login kembali.'
        });
      }

      const oldPin = String(body?.oldPin || '').trim();
      const newPin = String(body?.newPin || '').trim();

      if (!verifyAdminPin(oldPin, config)) {
        return sendJson(res, 400, {
          success: false,
          error: 'PIN saat ini tidak sesuai!'
        });
      }

      if (!isValidAdminPinFormat(newPin)) {
        return sendJson(res, 400, {
          success: false,
          error: 'PIN baru wajib minimal 6 digit dan maksimal 8 digit angka!'
        });
      }

      const savedConfig = await saveVaultCredentials(config, {
        username: config.username,
        newPin,
        adminName: config.adminName
      });

      const freshToken = createAdminSessionToken(savedConfig, { iat: savedConfig.updatedAtMs });
      return sendJson(res, 200, {
        success: true,
        token: freshToken,
        admin: {
          username: savedConfig.username,
          adminName: savedConfig.adminName
        }
      });
    }

    return sendJson(res, 404, { success: false, error: 'Endpoint admin tidak ditemukan' });
  } catch (err) {
    return sendJson(res, 500, {
      success: false,
      error: err?.message || 'Terjadi kesalahan pada server autentikasi admin.'
    });
  }
}
