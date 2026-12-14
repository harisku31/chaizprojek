import { sendJson, handleCorsAndPreflight } from './_auth.js';

export default async function handler(req, res) {
  if (handleCorsAndPreflight(req, res)) return;

  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
  }

  return sendJson(res, 200, { success: true });
}
