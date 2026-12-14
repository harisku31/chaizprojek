import crypto from 'node:crypto';

const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const TOKEN_PREFIX = 'adm_vrc_';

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

function getAdminConfig() {
  const username = String(process.env.ADMIN_USERNAME || process.env.ADMIN_INITIAL_USERNAME || '').trim();
  const password = String(process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD || '').trim();
  const passwordHash = String(process.env.ADMIN_PASSWORD_HASH || '').trim();
  const passwordSalt = String(process.env.ADMIN_PASSWORD_SALT || '').trim();
  const adminName = String(process.env.ADMIN_NAME || 'Owner ChaizStore').trim();

  if (!username || (!password && !(passwordHash && passwordSalt))) {
    return { configured: false };
  }

  const sessionSecret =
    String(process.env.ADMIN_SESSION_SECRET || '').trim() ||
    crypto
      .createHash('sha256')
      .update(`${username}:${passwordHash || password}:chaizstore-vercel-session`)
      .digest('hex');

  return {
    configured: true,
    username,
    password,
    passwordHash,
    passwordSalt,
    adminName,
    sessionSecret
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

function createAdminSessionToken(config) {
  const payload = {
    u: config.username,
    n: config.adminName,
    exp: Date.now() + SESSION_TTL_MS,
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
    if (String(payload.u || '').trim().toLowerCase() !== config.username.toLowerCase()) {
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
    const config = getAdminConfig();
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
      return sendJson(res, 400, {
        success: false,
        error:
          'Pada deployment Vercel, ubah ADMIN_USERNAME & ADMIN_PASSWORD melalui Vercel Dashboard -> Settings -> Environment Variables lalu Redeploy.'
      });
    }

    return sendJson(res, 404, { success: false, error: 'Endpoint admin tidak ditemukan' });
  } catch {
    return sendJson(res, 500, {
      success: false,
      error: 'Terjadi kesalahan pada server autentikasi admin.'
    });
  }
}
