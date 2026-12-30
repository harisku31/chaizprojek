// ===================================================================
// SHARED WHATSAPP AUTO-REPLY PAYMENT CONFIGURATION & TRIGGER MATCHER
// Digunakan bersama oleh Browser Admin UI, Vercel API, dan Bot Node.js
// ===================================================================

export const DEFAULT_PAYMENT_IMAGE_URL = '/payment-qris-chaizstore.jpg';

export const DEFAULT_PAYMENT_KEYWORDS = ['pay', 'payment'];

export const DEFAULT_PAYMENT_MESSAGE = `PAYMENT CHAIZSTORE

E-WALLET 
DANA: 081809730331
GOPAY: 081809730331
Binance:081809730331

BANK
SeaBank: 9012 7501 8272


A/N: CHAIZSTORE DIGITAL
         
NOTED:
-SCREENSHOT BUKTI TF!
-JANGAN SALAH TF!`;

export const DEFAULT_PAYMENT_CONFIG = {
  enabled: true,
  scope: 'all', // 'all' | 'group' | 'private'
  replyToSelf: true,
  includeImage: true,
  keywords: [...DEFAULT_PAYMENT_KEYWORDS],
  message: DEFAULT_PAYMENT_MESSAGE,
  imageDataUrl: '', // Kosong = gunakan foto QRIS bawaan (/payment-qris-chaizstore.jpg)
  updatedAt: null
};

export function parsePaymentKeywords(rawKeywords) {
  const list = Array.isArray(rawKeywords)
    ? rawKeywords
    : String(rawKeywords || '')
        .split(/[\n,]+/)
        .map((k) => k.trim());

  const normalized = [];
  const seen = new Set();
  for (const raw of list) {
    const clean = String(raw || '')
      .trim()
      .replace(/^[/.!#]+/, '')
      .toLowerCase()
      .slice(0, 32);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    normalized.push(clean);
    if (normalized.length >= 12) break;
  }
  return normalized.length > 0 ? normalized : [...DEFAULT_PAYMENT_KEYWORDS];
}

export function sanitizeWaPaymentConfig(raw = {}, previous = {}) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const prev = previous && typeof previous === 'object' ? previous : {};

  const rawScope = String(base.scope ?? prev.scope ?? 'all').trim().toLowerCase();
  const scope = rawScope === 'group' || rawScope === 'private' ? rawScope : 'all';

  const enabled =
    base.enabled !== undefined
      ? Boolean(base.enabled)
      : prev.enabled !== undefined
      ? Boolean(prev.enabled)
      : true;

  const replyToSelf =
    base.replyToSelf !== undefined
      ? Boolean(base.replyToSelf)
      : prev.replyToSelf !== undefined
      ? Boolean(prev.replyToSelf)
      : true;

  const includeImage =
    base.includeImage !== undefined
      ? Boolean(base.includeImage)
      : prev.includeImage !== undefined
      ? Boolean(prev.includeImage)
      : true;

  const hasCustomMessage = base.message !== undefined;
  const rawMsg = hasCustomMessage ? String(base.message || '') : String(prev.message || DEFAULT_PAYMENT_MESSAGE);
  const trimmedMsg = rawMsg.trim().slice(0, 3500);
  const message = trimmedMsg || DEFAULT_PAYMENT_MESSAGE;

  const keywords =
    base.keywords !== undefined
      ? parsePaymentKeywords(base.keywords)
      : prev.keywords !== undefined
      ? parsePaymentKeywords(prev.keywords)
      : [...DEFAULT_PAYMENT_KEYWORDS];

  let imageDataUrl = '';
  const candidateImg =
    base.imageDataUrl !== undefined ? base.imageDataUrl : prev.imageDataUrl;
  if (typeof candidateImg === 'string') {
    const cleanImg = candidateImg.trim();
    if (
      cleanImg.startsWith('data:image/') &&
      cleanImg.includes(';base64,') &&
      cleanImg.length <= 1_400_000
    ) {
      imageDataUrl = cleanImg;
    }
  }

  return {
    enabled,
    scope,
    replyToSelf,
    includeImage,
    keywords,
    message,
    imageDataUrl,
    updatedAt: base.updatedAt || new Date().toISOString()
  };
}

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Guard anti-loop: mendeteksi isi template balasan payment milik bot sendiri.
 */
export function isBotOwnPaymentText(text = '') {
  const upper = String(text || '').toUpperCase();
  return (
    upper.includes('PAYMENT CHAIZSTORE') ||
    (upper.includes('SCREENSHOT BUKTI TF') && upper.includes('JANGAN SALAH TF')) ||
    upper.includes('A/N: CHAIZSTORE DIGITAL')
  );
}

/**
 * Cek apakah teks pesan WhatsApp memicu Auto-Reply Payment.
 * Menggunakan pencocokan batas kata agar kata seperti "gopay" / "paypal" tidak salah memicu "pay".
 */
export function matchesPaymentTrigger(rawText = '', config = DEFAULT_PAYMENT_CONFIG) {
  const text = String(rawText || '').trim();
  if (!text) return { matched: false, keyword: '' };
  if (isBotOwnPaymentText(text)) return { matched: false, keyword: '' };

  const keywords = parsePaymentKeywords(config?.keywords);
  const lower = text.toLowerCase();

  for (const kw of keywords) {
    const escaped = escapeRegex(kw);
    const re = new RegExp(`(?:^|[\\s/!.?,:;-])${escaped}(?=$|[\\s!?.:,;-])`, 'i');
    if (re.test(lower)) {
      return { matched: true, keyword: kw };
    }
  }

  return { matched: false, keyword: '' };
}
