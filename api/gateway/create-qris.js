import {
  sendGatewayJson,
  handleGatewayCors,
  parseGatewayBody,
  getCloudSelfGatewayConfig,
  createCloudSelfGatewaySession
} from '../../src/utils/selfGatewayCloud.js';

const JANSPAYMENT_BASE_URL = 'https://janspayment.com';
const JANSPAYMENT_API_KEY = process.env.JANSPAYMENT_API_KEY || 'js_c2ae56533ce1a2da9470e1e5916bd8cc67c732718d7b9c43';

export default async function handler(req, res) {
  if (handleGatewayCors(req, res)) return;

  try {
    const body = await parseGatewayBody(req);
    const {
      orderId,
      amount,
      creditAmount,
      customerName,
      customerEmail,
      note,
      orderType,
      meta,
      forceMode
    } = body || {};

    if (!orderId || !amount) {
      return sendGatewayJson(res, 400, { success: false, error: 'orderId and amount are required' });
    }

    const cleanAmount = Math.max(1, Math.round(Number(amount)));
    const cfg = await getCloudSelfGatewayConfig({ includeSecret: false });
    const effectiveMode = forceMode === 'janspayment' || forceMode === 'self_qris' ? forceMode : cfg.mode;

    if (effectiveMode === 'self_qris') {
      const created = await createCloudSelfGatewaySession({
        orderId,
        amount: cleanAmount,
        creditAmount: creditAmount != null ? Math.max(1, Math.round(Number(creditAmount))) : cleanAmount,
        note: note || `Pesanan #${orderId} ${customerName || 'ChaizStore'}`,
        customerName,
        customerEmail,
        orderType: orderType || (String(orderId).startsWith('TOPUP-') ? 'topup' : 'order'),
        meta
      });
      const sess = created.session;
      return sendGatewayJson(res, 200, {
        success: true,
        mode: 'self_qris',
        provider: 'ChaizPay Self-QRIS',
        data: {
          payment_id: sess.paymentId,
          order_id: sess.orderId,
          amount: sess.payableAmount,
          requested_amount: sess.requestedAmount,
          credit_amount: sess.creditAmount,
          unique_code: sess.uniqueCode,
          fee_amount: 0,
          qr_string: sess.qrString,
          merchant_name: created.config.merchantName,
          merchant_nmid: created.config.merchantNmid,
          receiver_label: created.config.receiverLabel,
          timeout_seconds: created.timeoutSeconds,
          expires_at: sess.expiresAt,
          payment: {
            expires_at: sess.expiresAt
          }
        }
      });
    }

    const jansRes = await fetch(`${JANSPAYMENT_BASE_URL}/gateaway/qris/create`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${JANSPAYMENT_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: cleanAmount,
        ref: orderId,
        note: note || `Pesanan #${orderId} ${customerName || 'ChaizStore'}`
      })
    });

    const data = await jansRes.json();
    return sendGatewayJson(res, jansRes.status, data);
  } catch (err) {
    return sendGatewayJson(res, 500, { success: false, error: err.message });
  }
}
