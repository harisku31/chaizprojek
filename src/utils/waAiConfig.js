// ===================================================================
// SHARED WHATSAPP GEMINI AI BOT CONFIG, MASKING & GUDANG HELPER
// ===================================================================

import { normalizeDeliveryMode, parseDurationSpec } from './productCatalogCore.js';

export const WA_AI_MODEL_OPTIONS = [
  { id: 'gemini-flash-lite-latest', label: 'Gemini Flash Lite Latest (Lite — Aktif Otomatis)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Lite — Cadangan)' },
  { id: 'gemini-3.1-flash-lite-preview', label: 'Gemini 3.1 Flash Lite (Lite — Cadangan)' }
];

export const WA_AI_MODEL_CHAIN = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-flash-latest',
  'gemini-3.5-flash'
];

export const DEFAULT_WA_AI_CONFIG = {
  enabled: true,
  scope: 'all', // 'all' | 'group' | 'private'
  followupDelaySec: 10,
  qrisExpiryMinutes: 10,
  primaryModel: 'gemini-flash-lite-latest',
  allowGroupCheckStockOnly: true,
  updatedAt: null
};

export function maskGeminiApiKey(rawKey = '') {
  const k = String(rawKey || '').trim();
  if (!k) return '';
  if (k.length <= 10) return '••••' + k.slice(-2);
  return `${k.slice(0, 5)}••••${k.slice(-4)}`;
}

export function sanitizeWaAiConfig(raw = {}, previous = {}, { includeSecret = false } = {}) {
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

  const rawDelay = Number(base.followupDelaySec ?? prev.followupDelaySec ?? 10);
  const followupDelaySec = Number.isFinite(rawDelay)
    ? Math.min(60, Math.max(5, Math.round(rawDelay)))
    : 10;

  const rawExpiry = Number(base.qrisExpiryMinutes ?? prev.qrisExpiryMinutes ?? 10);
  const qrisExpiryMinutes = Number.isFinite(rawExpiry)
    ? Math.min(30, Math.max(3, Math.round(rawExpiry)))
    : 10;

  const rawModel = String(base.primaryModel ?? prev.primaryModel ?? 'gemini-flash-lite-latest').trim();
  const primaryModel = WA_AI_MODEL_CHAIN.includes(rawModel)
    ? rawModel
    : 'gemini-flash-lite-latest';

  const rawKey = base.apiKey !== undefined ? String(base.apiKey || '').trim() : String(prev.apiKey || '').trim();
  const hasApiKey = Boolean(rawKey || base.hasApiKey || prev.hasApiKey);
  const apiKeyMasked = rawKey
    ? maskGeminiApiKey(rawKey)
    : String(base.apiKeyMasked || prev.apiKeyMasked || '');

  const cleaned = {
    enabled,
    scope,
    followupDelaySec,
    qrisExpiryMinutes,
    primaryModel,
    allowGroupCheckStockOnly: true,
    hasApiKey,
    apiKeyMasked,
    updatedAt: base.updatedAt || new Date().toISOString()
  };

  if (includeSecret) {
    cleaned.apiKey = rawKey;
  }
  return cleaned;
}

const PRODUCT_ALIAS_KEYWORDS = [
  { idMatch: 'canva', words: ['canva', 'canva pro'] },
  { idMatch: 'gemini', words: ['gemini', 'gemini pro', 'google ai', 'argon', 'student pro'] },
  { idMatch: 'capcut', words: ['capcut', 'cap cut'] },
  { idMatch: 'netflix', words: ['netflix', 'nf'] },
  { idMatch: 'youtube', words: ['youtube', 'yt', 'yt prem', 'youtube premium'] },
  { idMatch: 'spotify', words: ['spotify', 'spotifi'] },
  { idMatch: 'alight', words: ['alight', 'alight motion', 'am', 'am pro'] },
  { idMatch: 'disney', words: ['disney', 'disney+'] },
  { idMatch: 'vidio', words: ['vidio'] },
  { idMatch: 'viu', words: ['viu'] },
  { idMatch: 'wibuku', words: ['wibuku'] },
  { idMatch: 'bstation', words: ['bstation', 'bilibili'] },
  { idMatch: 'wink', words: ['wink'] },
  { idMatch: 'duolingo', words: ['duolingo'] },
  { idMatch: 'grok', words: ['grok', 'supergrok'] },
  { idMatch: 'roblox', words: ['roblox', 'robux', 'usn'] },
  { idMatch: 'steam', words: ['steam', 'steam key'] },
  { idMatch: 'mlbb', words: ['mlbb', 'mobile legends', 'diamond ml', 'weekly diamond'] },
  { idMatch: 'wuwa', words: ['wuwa', 'wuthering'] },
  { idMatch: 'bloodstrike', words: ['blood strike', 'bloodstrike'] }
];

/**
 * Menghitung ringkasan akurat stok Gudang termasuk rincian stok per durasi & mode kirim (Instant vs Manual).
 */
export function buildProductGudangInfo(product) {
  if (!product) return null;
  const accounts = Array.isArray(product.accounts) ? product.accounts.filter(Boolean) : [];
  const totalStock = Math.max(0, Number(product.stock) || 0);
  const deliveryMode = normalizeDeliveryMode(product.deliveryMode);
  const rawDurations = Array.isArray(product.durations) ? product.durations : [];

  const durationBreakdown = rawDurations.map((dur) => {
    const durSpec = parseDurationSpec(dur.name || dur.warranty || dur.id);
    let vaultCountForDuration = 0;
    let untaggedCount = 0;

    accounts.forEach((acc) => {
      const accSpec =
        acc.durationValue && acc.durationUnit
          ? parseDurationSpec(acc.durationValue, acc.durationUnit)
          : parseDurationSpec(acc.durationLabel);
      if (accSpec && durSpec && accSpec.canonicalKey === durSpec.canonicalKey) {
        vaultCountForDuration += 1;
      } else if (!accSpec && !acc.durationLabel && !acc.durationValue) {
        untaggedCount += 1;
      }
    });

    const effectiveStock = dur.outOfStock
      ? 0
      : deliveryMode === 'instant'
      ? (vaultCountForDuration + untaggedCount > 0
          ? vaultCountForDuration + untaggedCount
          : Math.min(totalStock, accounts.length))
      : totalStock;

    return {
      id: dur.id || dur.name,
      name: dur.name || 'Reguler',
      price: Math.max(0, Number(dur.price ?? product.currentPrice) || 0),
      warranty: dur.warranty || product.warranty || 'Garansi Penuh',
      outOfStock: Boolean(dur.outOfStock) || effectiveStock <= 0,
      vaultCount: vaultCountForDuration,
      untaggedCount,
      availableStock: Math.max(0, effectiveStock)
    };
  });

  if (durationBreakdown.length === 0) {
    durationBreakdown.push({
      id: 'default',
      name: product.warranty || '1 Bulan',
      price: Math.max(0, Number(product.currentPrice) || 0),
      warranty: product.warranty || 'Garansi Penuh',
      outOfStock: Boolean(product.outOfStock) || totalStock <= 0,
      vaultCount: accounts.length,
      untaggedCount: accounts.length,
      availableStock: totalStock
    });
  }

  return {
    id: product.id,
    name: product.name,
    category: product.category || 'digital',
    deliveryMode,
    isInstantReady: deliveryMode === 'instant' && accounts.length > 0 && totalStock > 0,
    totalStock,
    vaultCount: accounts.length,
    outOfStock: Boolean(product.outOfStock) || totalStock <= 0,
    currentPrice: Math.max(0, Number(product.currentPrice) || 0),
    warranty: product.warranty || 'Sesuai Paket',
    durations: durationBreakdown
  };
}

export function buildCatalogSummaryForAi(products = []) {
  const safeList = (Array.isArray(products) ? products : []).filter(Boolean);
  return safeList.map(buildProductGudangInfo).filter(Boolean);
}

export function findMatchingProductsInText(rawText = '', products = []) {
  const q = String(rawText || '').toLowerCase().trim();
  if (!q) return [];
  const safeList = (Array.isArray(products) ? products : []).filter(Boolean);
  const matched = [];
  const seen = new Set();

  for (const prod of safeList) {
    const pid = String(prod.id || '').toLowerCase();
    const pname = String(prod.name || '').toLowerCase();
    const tokens = pname.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    let hit = q.includes(pid) || q.includes(pname);
    if (!hit) {
      for (const tok of tokens) {
        if (tok === 'pro' || tok === 'dan' || tok === 'key' || tok === 'tier' || tok === 'plus') continue;
        if (new RegExp(`\\b${tok}\\b`, 'i').test(q)) {
          hit = true;
          break;
        }
      }
    }
    if (!hit) {
      for (const group of PRODUCT_ALIAS_KEYWORDS) {
        if (pid.includes(group.idMatch) || pname.includes(group.idMatch)) {
          if (group.words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(q))) {
            hit = true;
            break;
          }
        }
      }
    }
    if (hit && !seen.has(prod.id)) {
      seen.add(prod.id);
      matched.push(prod);
    }
  }
  return matched;
}

export function resolveDurationVariant(productInfo, rawText = '') {
  if (!productInfo || !Array.isArray(productInfo.durations) || productInfo.durations.length === 0) {
    return null;
  }
  if (productInfo.durations.length === 1) {
    return productInfo.durations[0];
  }
  const q = String(rawText || '').toLowerCase().trim();
  if (!q) return null;

  // 1. Direct match by duration ID or exact label
  const exact = productInfo.durations.find(
    (d) =>
      q === String(d.id || '').toLowerCase() ||
      q.includes(String(d.name || '').toLowerCase())
  );
  if (exact) return exact;

  // 2. Numeric index selection ("1", "2", "paket 1")
  const numPick = q.match(/^(?:paket|nomor|no|pilihan)?\s*#?(\d)\s*$/);
  if (numPick) {
    const idx = parseInt(numPick[1], 10) - 1;
    if (idx >= 0 && idx < productInfo.durations.length) {
      return productInfo.durations[idx];
    }
  }

  // 3. Duration unit + variant keyword matching (mis. "1 bulan argon", "1 tahun", "7 hari")
  const reqSpec = parseDurationSpec(q);
  const scored = productInfo.durations.map((d) => {
    let score = 0;
    const dLower = String(d.name || '').toLowerCase();
    const dSpec = parseDurationSpec(dLower);
    if (reqSpec && dSpec && reqSpec.canonicalKey === dSpec.canonicalKey) score += 5;
    for (const kw of ['student', 'argon', 'privat', 'sharing', 'head', 'fam', 'epic', 'original', 'nsfw']) {
      if (q.includes(kw) && dLower.includes(kw)) score += 4;
    }
    return { dur: d, score };
  });
  scored.sort((a, b) => b.score - a.score);
  if (scored[0]?.score > 0) {
    const topScore = scored[0].score;
    const ties = scored.filter((s) => s.score === topScore);
    if (ties.length === 1) return ties[0].dur;
  }

  return null;
}

/**
 * Filter pintar untuk Grup WA agar AI tidak ikut nimbrung obrolan non-toko.
 */
export function shouldGroupMessageEngageAi(
  rawText = '',
  session = null,
  products = [],
  { isReplyToBot = false, isMentioningBot = false } = {}
) {
  const q = String(rawText || '').toLowerCase().trim();
  if (!q) return false;
  if (isReplyToBot || isMentioningBot) return true;

  if (findMatchingProductsInText(q, products).length > 0) return true;

  if (
    /\b(restock|restok|stok|stock|ready|sisa|harga|katalog|daftar|produk|jual|beli|order|pesan|checkout|qris|garansi|chaizstore|chaiz|admin|cs|bot|ai|min|mimin|permisi|info|promo|paket|durasi)\b/i.test(
      q
    ) ||
    /\b(makasih|makasi|mksh|terima\s*kasih|trims|thanks|thx)\b/i.test(q)
  ) {
    return true;
  }

  if (session && session.lastBotAtMs && Date.now() - session.lastBotAtMs < 150_000) {
    if (
      /^(ya+|iya+|iy|mau+|mau\s*beli|gas+|lanjut|oke+|ok|sip|tidak|nggak|gak|ga|batal|cancel|makasih|terima\s*kasih|tq|thanks|thx|udah|cukup|\d+)$/i.test(
        q
      ) ||
      /\b(beli|mau|iya|tidak|batal|makasih|terima kasih)\b/i.test(q)
    ) {
      return true;
    }
  }

  return false;
}
