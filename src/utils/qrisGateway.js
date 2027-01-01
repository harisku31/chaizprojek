// ===================================================================
// CHAIZPAY SELF-HOSTED QRIS GATEWAY + JANSPAYMENT COMPAT ENGINE
// Mendukung QRIS Dinamis Milik Sendiri (SeaBank / GoPay Merchant) + JansPayment
// ===================================================================

import QRCode from 'qrcode';
import {
  DEFAULT_CHAIZ_STATIC_QRIS,
  DEFAULT_CHAIZ_NMID,
  calculateEmvQrisCrc16,
  buildDynamicQrisString
} from './selfGatewayCore.js';

export const JANSPAYMENT_BASE_URL = 'https://janspayment.com';
export const JANSPAYMENT_API_KEY = 'js_c2ae56533ce1a2da9470e1e5916bd8cc67c732718d7b9c43';
export const QRIS_GATEWAY_CLIENT_KEY = JANSPAYMENT_API_KEY;
export const MERCHANT_NMID = DEFAULT_CHAIZ_NMID;
export const MERCHANT_NAME = 'ChaizStore 081809730331,';
export const MERCHANT_CITY = 'CIANJUR';

// QRIS Statis Resmi Toko ChaizStore (GoPay Merchant / NMID: ID1026479345864)
export const CHAIZ_STATIC_QRIS = DEFAULT_CHAIZ_STATIC_QRIS;

function getGatewayBaseUrls() {
  if (typeof window === 'undefined') return ['http://127.0.0.1:3005'];
  const origin = window.location.origin;
  if (window.location.protocol === 'https:') {
    return [origin];
  }
  const directPort = `http://${window.location.hostname}:3005`;
  return [...new Set([origin, directPort, 'http://127.0.0.1:3005'])];
}

/**
 * Kalkulasi Checksum CRC16-CCITT standar EMVCo / Bank Indonesia QRIS
 */
export function calculateQrisCrc16(str) {
  return calculateEmvQrisCrc16(str);
}

/**
 * Generate QRIS Dinamis Resmi Toko ChaizStore dengan Nominal Persis & Terkunci
 */
export async function generateChaizDynamicQris(amount, staticQrisOverride = null) {
  const cleanAmount = Math.max(1, Math.round(Number(amount) || 1));
  const finalQrString = buildDynamicQrisString(
    staticQrisOverride || CHAIZ_STATIC_QRIS,
    cleanAmount
  );

  const qrDataUrl = await QRCode.toDataURL(finalQrString, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 440,
    color: {
      dark: '#000000',
      light: '#ffffff'
    }
  });

  return {
    success: true,
    provider: 'ChaizPay Self-QRIS',
    qrString: finalQrString,
    qrImageUrl: qrDataUrl,
    amount: cleanAmount
  };
}

/**
 * 1. Buat Tagihan QRIS Otomatis via Backend ChaizStore (/api/gateway/create-qris)
 * Secara default memakai ChaizPay Self-QRIS (langsung ke SeaBank / GoPay Merchant pemilik),
 * atau JansPayment jika diaktifkan dari Admin.
 */
export async function createJansPaymentQris({
  amount,
  orderId,
  note,
  creditAmount = null,
  customerName = '',
  customerEmail = '',
  orderType = null,
  meta = null
}) {
  const cleanAmount = Math.max(1, Math.round(Number(amount) || 1));
  const ref = orderId || `CHZ-${Date.now().toString().slice(-6)}`;
  const orderNote = note || `Pesanan #${ref} ChaizStore`;

  let data = null;
  let lastError = null;
  const baseUrls = getGatewayBaseUrls();

  for (const baseUrl of baseUrls) {
    try {
      const proxyRes = await fetch(`${baseUrl}/api/gateway/create-qris`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: cleanAmount,
          creditAmount: creditAmount != null ? Math.max(1, Math.round(Number(creditAmount))) : cleanAmount,
          orderId: ref,
          note: orderNote,
          customerName,
          customerEmail,
          orderType: orderType || (String(ref).startsWith('TOPUP-') ? 'topup' : 'order'),
          meta
        })
      });
      const parsed = await proxyRes.json().catch(() => null);
      if (proxyRes.ok && parsed?.success) {
        data = parsed;
        break;
      }
      if (parsed && parsed.error) {
        lastError = new Error(parsed.error);
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (!data?.success || !data?.data) {
    throw new Error(data?.message || data?.error || lastError?.message || 'Gagal membuat QRIS di Payment Gateway.');
  }

  const payload = data.data;
  const isSelfQris = data.mode === 'self_qris' || String(payload.payment_id || '').startsWith('CHZGW-');
  let qrDataUrl = payload.qr_image_url || payload.qr_url || '';

  if (payload.qr_string) {
    try {
      qrDataUrl = await QRCode.toDataURL(payload.qr_string, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 440,
        color: {
          dark: '#000000',
          light: '#ffffff'
        }
      });
    } catch (err) {
      console.warn('QRCode render error:', err);
    }
  }

  return {
    success: true,
    mode: isSelfQris ? 'self_qris' : 'janspayment',
    provider: data.provider || (isSelfQris ? 'ChaizPay Self-QRIS' : 'JansPayment'),
    paymentId: payload.payment_id,
    orderId: payload.order_id || ref,
    amount: payload.amount,
    requestedAmount: payload.requested_amount || cleanAmount,
    creditAmount: payload.credit_amount || cleanAmount,
    feeAmount: payload.fee_amount || 0,
    uniqueCode: payload.unique_code || 0,
    qrString: payload.qr_string,
    qrImageUrl: qrDataUrl,
    checkoutUrl: payload.checkout_url || '',
    merchantName: payload.merchant_name || 'CHAIZSTORE DIGITAL',
    merchantNmid: payload.merchant_nmid || MERCHANT_NMID,
    receiverLabel: payload.receiver_label || '',
    timeoutSeconds: Number(payload.timeout_seconds) || 360,
    expiryTime: payload.expiry_time,
    expiresAt: payload.expires_at || payload.payment?.expires_at
  };
}

export const createGatewayQris = createJansPaymentQris;

/**
 * 2. Cek Status Pembayaran Real-Time ke Server Gateway (/api/gateway/check-status)
 * Mengembalikan paid: true HANYA jika pembayaran benar-benar terverifikasi oleh webhook/admin/gateway.
 */
export async function checkJansPaymentStatus({ paymentId }) {
  if (!paymentId || String(paymentId).startsWith('fallback_')) {
    return { success: true, paid: false, message: 'Menunggu pembayaran' };
  }

  let data = null;
  const baseUrls = getGatewayBaseUrls();

  for (const baseUrl of baseUrls) {
    try {
      const proxyRes = await fetch(`${baseUrl}/api/gateway/check-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payment_id: paymentId })
      });
      const parsed = await proxyRes.json().catch(() => null);
      if (proxyRes.ok && parsed?.success) {
        data = parsed;
        break;
      }
      if (proxyRes.status === 404 && parsed) {
        data = parsed;
        break;
      }
    } catch (_) {}
  }

  if (!data || !data.success) {
    return { success: false, paid: false, error: data?.message || data?.error || 'Gagal mengecek status' };
  }

  const payload = data.data || {};
  return {
    success: true,
    mode: data.mode || (String(paymentId).startsWith('CHZGW-') ? 'self_qris' : 'janspayment'),
    provider: data.provider || 'ChaizPay Self-QRIS',
    paid: Boolean(payload.paid),
    expired: Boolean(payload.expired),
    cancelled: Boolean(payload.cancelled),
    creditAmount: payload.credit_amount,
    amount: payload.amount,
    uniqueCode: payload.unique_code,
    paidSource: payload.paid_source || '',
    matchedChannel: payload.matched_channel || '',
    payment: payload.payment,
    message: data.message
  };
}

export const checkGatewayPaymentStatus = checkJansPaymentStatus;

/**
 * Helper generator Data URL QRIS Dinamis Toko ChaizStore
 */
export async function generateQrisDataUrl({ amount, orderId }) {
  try {
    const dynamicQris = await generateChaizDynamicQris(amount);
    return {
      dataUrl: dynamicQris.qrImageUrl,
      payload: dynamicQris.qrString,
      amount: dynamicQris.amount,
      jansData: dynamicQris
    };
  } catch {
    const res = await createJansPaymentQris({ amount, orderId });
    return {
      dataUrl: res.qrImageUrl || '/Qris.png',
      payload: res.qrString || '',
      jansData: res
    };
  }
}

export async function verifyGatewayPayment({ orderId, amount, paymentId }) {
  if (paymentId) {
    const status = await checkJansPaymentStatus({ paymentId });
    if (status.paid) {
      const isSelf = status.mode === 'self_qris' || String(paymentId).startsWith('CHZGW-');
      return {
        success: true,
        status: 'SETTLED',
        paymentStatus: 'Lunas',
        orderId,
        amount: Math.round(Number(amount)),
        gateway: isSelf ? 'ChaizPay Self-QRIS Gateway' : 'JansPayment Gateway (Resmi)',
        clientKey: isSelf ? paymentId : JANSPAYMENT_API_KEY,
        transactionId: paymentId,
        verifiedAt: new Date().toISOString()
      };
    }
    throw new Error(status.message || 'Pembayaran belum terdeteksi di Payment Gateway');
  }
  return {
    success: false,
    error: 'Payment ID tidak ditemukan'
  };
}
