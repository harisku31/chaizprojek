import {
  sendJson,
  handleCorsAndPreflight,
  parseBody,
  extractToken,
  getAdminConfig,
  verifyAdminSessionToken
} from './_auth.js';

export default async function handler(req, res) {
  if (handleCorsAndPreflight(req, res)) return;

  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
  }

  try {
    const config = getAdminConfig();
    if (!config.configured) {
      return sendJson(res, 503, {
        success: false,
        error: 'Kredensial admin belum dikonfigurasi di server Vercel.'
      });
    }

    const body = await parseBody(req);
    const token = extractToken(req, body);
    if (!token) {
      return sendJson(res, 401, { success: false, error: 'Token sesi tidak ditemukan' });
    }

    const session = verifyAdminSessionToken(token, config);
    if (!session) {
      return sendJson(res, 401, { success: false, error: 'Sesi kedaluwarsa atau tidak valid' });
    }

    return sendJson(res, 200, { success: true, admin: session });
  } catch {
    return sendJson(res, 500, { success: false, error: 'Gagal memverifikasi sesi admin' });
  }
}
