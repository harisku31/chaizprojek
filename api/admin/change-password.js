import {
  sendJson,
  handleCorsAndPreflight,
  parseBody,
  extractToken,
  getAdminConfig,
  verifyAdminSessionToken,
  verifyAdminPassword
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
  } catch {
    return sendJson(res, 500, {
      success: false,
      error: 'Gagal memproses permintaan ubah kredensial admin.'
    });
  }
}
