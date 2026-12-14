import crypto from 'node:crypto';

const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const TOKEN_PREFIX = 'adm_vrc_';
const FIREBASE_DB_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';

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
  res.setHeader?.('Access-Control-Allow-Methods', 'GET,OPTIONS,POST');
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

  return {
    configured: true,
    username,
    password,
    passwordHash,
    passwordSalt,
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
          adminName: String(decrypted.adminName || envConfig.adminName).trim(),
          updatedAtMs: Number(decrypted.updatedAtMs) || 0,
          source: 'vault'
        };
      }
    }
  } catch (_) {}

  return envConfig;
}

async function saveVaultCredentials(envConfig, { username, newPassword, adminName }) {
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.pbkdf2Sync(String(newPassword), salt, 100000, 64, 'sha512').toString('hex');
  const updatedAtMs = Date.now();

  const envelope = encryptVaultPayload(envConfig.vaultKey, {
    username,
    passwordHash,
    salt,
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

function verifyAdminPassword(inputPassword, config) {
  if (!config?.configured || inputPassword === undefined || inputPassword === null) {
    return false;
  }

  if (config.passwordHash && config.passwordSalt) {
    try {
      const derived = crypto.pbkdf2Sync(
        String(inputPassword),
        config.passwordSalt,
        100000,
        64,
        'sha512'
      );
      const expected = Buffer.from(config.passwordHash, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  return safeEqualUtf8(String(inputPassword), config.password);
}

function createAdminSessionToken(config, options = {}) {
  const now = Date.now();
  const iat = Math.max(now, Number(options.iat) || 0);
  const payload = {
    sub: 'admin_root',
    u: config.username,
    n: config.adminName,
    iat,
    exp: now + SESSION_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex')
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(encodedPayload)
    .digest('base64url');
  return `${TOKEN_PREFIX}${encodedPayload}.${sig}`;
}

function verifyAdminSessionToken(token, config) {
  if (!config?.configured || !token || typeof token !== 'string') return null;
  if (!token.startsWith(TOKEN_PREFIX)) return null;

  const raw = token.slice(TOKEN_PREFIX.length);
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;

  const encodedPayload = raw.slice(0, dotIdx);
  const providedSig = raw.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', config.sessionSecret)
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
  } catch {
    return null;
  }
}

function resolveAction(req) {
  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const fromQuery = parsedUrl.searchParams.get('action');
  if (fromQuery) return String(fromQuery).trim().toLowerCase();

  const parts = parsedUrl.pathname.split('/').filter(Boolean);
  if (parts[0] === 'api' && parts[1] === 'admin' && parts[2]) {
    return String(parts[2]).trim().toLowerCase();
  }
  return '';
}

export default async function handler(req, res) {
  if (handleCorsAndPreflight(req, res)) return;

  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
  }

  const action = resolveAction(req);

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

    const body = await parseBody(req);

    if (action === 'login') {
      const username = String(body?.username || '').trim();
      const password = String(body?.password || '');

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

    return sendJson(res, 404, { success: false, error: 'Endpoint admin tidak ditemukan' });
  } catch (err) {
    return sendJson(res, 500, {
      success: false,
      error: err?.message || 'Terjadi kesalahan pada server autentikasi admin.'
    });
  }
}
