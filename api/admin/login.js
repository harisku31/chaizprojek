import {
  sendJson,
  handleCorsAndPreflight,
  parseBody,
  getAdminConfig,
  verifyAdminPassword,
  createAdminSessionToken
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
        error:
          'Kredensial admin belum diatur di server Vercel. Tambahkan ADMIN_USERNAME dan ADMIN_PASSWORD di Vercel -> Settings -> Environment Variables, lalu Redeploy.'
      });
    }

    const body = await parseBody(req);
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
  } catch (err) {
    return sendJson(res, 500, {
      success: false,
      error: 'Terjadi kesalahan pada server autentikasi admin.'
    });
  }
}
