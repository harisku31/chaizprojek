import {
  sendGatewayJson,
  handleGatewayCors,
  parseGatewayBody,
  getCloudSelfGatewayConfig,
  getCloudSelfGatewaySession,
  processCloudSelfGatewayWebhook
} from '../../src/utils/selfGatewayCloud.js';

const JANSPAYMENT_BASE_URL = 'https://janspayment.com';
const JANSPAYMENT_API_KEY = process.env.JANSPAYMENT_API_KEY || 'js_c2ae56533ce1a2da9470e1e5916bd8cc67c732718d7b9c43';

export default async function handler(req, res) {
  if (handleGatewayCors(req, res)) return;

  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const action = String(req.query?.action || url.searchParams.get('action') || '').trim().toLowerCase();
    const pathParts = url.pathname.split('/').filter(Boolean);

    // 1. Public Gateway Config (tanpa webhookSecret)
    if (action === 'public-config' || pathParts[2] === 'public-config') {
      const cfg = await getCloudSelfGatewayConfig({ includeSecret: false });
      return sendGatewayJson(res, 200, { success: true, data: cfg });
    }

    // 2. Webhook Notifikasi Android (MacroDroid / Tasker / SeaBank / GoPay Merchant)
    if (action === 'webhook' || pathParts[2] === 'webhook') {
      if (req.method !== 'POST') {
        return sendGatewayJson(res, 405, { success: false, error: 'Method Not Allowed (use POST)' });
      }
      const body = await parseGatewayBody(req);
      const authHeader = String(req.headers?.authorization || req.headers?.Authorization || '')
        .replace(/^Bearer\s+/i, '')
        .trim();
      const secret =
        req.headers?.['x-webhook-secret'] ||
        url.searchParams.get('secret') ||
        body.secret ||
        body.token ||
        authHeader ||
        '';
      const sourceIp = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();

      const result = await processCloudSelfGatewayWebhook({
        secret,
        amount: body.amount ?? body.nominal ?? url.searchParams.get('amount') ?? null,
        text: body.text || body.notif || body.notification || url.searchParams.get('text') || '',
        message: body.message || body.msg || '',
        title: body.title || '',
        body: body.body || body.content || '',
        appName: body.appName || body.app || body.bank || '',
        packageName: body.packageName || body.package || '',
        paymentId: body.paymentId || body.payment_id || '',
        ref: body.ref || body.orderId || '',
        sourceIp,
        dryRun: false
      });

      return sendGatewayJson(res, result.statusCode || 200, result);
    }

    // 3. Cek Status Pembayaran (ChaizPay Self-QRIS atau JansPayment)
    let paymentId = null;
    if (req.method === 'POST') {
      const body = await parseGatewayBody(req);
      paymentId = body.payment_id || body.paymentId;
    } else {
      paymentId =
        req.query?.paymentId ||
        req.query?.payment_id ||
        url.searchParams.get('payment_id') ||
        url.searchParams.get('paymentId') ||
        (pathParts[2] === 'check-status' && pathParts[3] ? pathParts[3] : null);
    }

    if (!paymentId) {
      return sendGatewayJson(res, 400, { success: false, error: 'payment_id is required' });
    }

    const cleanId = String(paymentId).trim();
    const cloudSess = await getCloudSelfGatewaySession(cleanId);
    if (cloudSess) {
      return sendGatewayJson(res, 200, {
        success: true,
        mode: 'self_qris',
        provider: cloudSess.provider || 'ChaizPay Self-QRIS',
        data: {
          payment_id: cloudSess.paymentId,
          order_id: cloudSess.orderId,
          amount: cloudSess.payableAmount,
          requested_amount: cloudSess.requestedAmount,
          credit_amount: cloudSess.creditAmount,
          unique_code: cloudSess.uniqueCode,
          paid: Boolean(cloudSess.paid),
          expired: Boolean(cloudSess.expired),
          cancelled: Boolean(cloudSess.cancelled),
          paid_source: cloudSess.paidSource || '',
          matched_channel: cloudSess.matchedChannel || '',
          payment: {
            payment_id: cloudSess.paymentId,
            status: cloudSess.status,
            paid_at: cloudSess.paidAt || null,
            expires_at: cloudSess.expiresAt || null
          }
        },
        message: cloudSess.paid
          ? 'Pembayaran lunas terverifikasi ChaizPay Gateway'
          : cloudSess.expired
          ? 'Sesi QRIS telah kedaluwarsa'
          : 'Menunggu pembayaran masuk'
      });
    }

    if (cleanId.startsWith('CHZGW-')) {
      return sendGatewayJson(res, 404, { success: false, error: 'Sesi pembayaran QRIS tidak ditemukan.' });
    }

    const jansRes = await fetch(`${JANSPAYMENT_BASE_URL}/gateaway/payment/check`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${JANSPAYMENT_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ payment_id: cleanId })
    });

    const data = await jansRes.json();
    return sendGatewayJson(res, jansRes.status, data);
  } catch (err) {
    return sendGatewayJson(res, 500, { success: false, error: err.message });
  }
}
