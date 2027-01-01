import {
  sendGatewayJson,
  handleGatewayCors,
  parseGatewayBody,
  createCloudSelfGatewaySession
} from '../../src/utils/selfGatewayCloud.js';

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
      meta
    } = body || {};

    if (!orderId || !amount) {
      return sendGatewayJson(res, 400, { success: false, error: 'orderId and amount are required' });
    }

    const cleanAmount = Math.max(1, Math.round(Number(amount)));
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
  } catch (err) {
    return sendGatewayJson(res, 500, { success: false, error: err.message });
  }
}
