// ===================================================================
// CHAIZSTORE WHATSAPP AI BOT CS & AUTO QRIS PAYMENT GATEWAY ENGINE
// Uses Gemini REST API + Live Gudang Vault + JansPayment QRIS + Nota PNG
// Strict Rule: Zero transactions in WA Groups — automatically transitions to DM.
// ===================================================================

try {
  if (typeof process.loadEnvFile === 'function') process.loadEnvFile();
} catch (_) {}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { Resvg } from '@resvg/resvg-js';
import {
  getAllProductsFromDb,
  saveAllProductsInDb,
  saveTransaction,
  updateTransaction,
  getTransactionById,
  getSelfGatewayConfig,
  createSelfGatewaySession,
  getSelfGatewaySession
} from './db.js';
import {
  mergeProductsWithCatalog,
  applyProductMutationOnList,
  normalizeDeliveryMode,
  parseDurationSpec
} from '../src/utils/productCatalogCore.js';
import {
  normalizeIndonesianWaPhone,
  formatRupiah,
  formatWhatsAppWebNotaCaption,
  formatWhatsAppAccountOnlyMessage,
  formatWhatsAppFulfillMessage
} from '../src/utils/format.js';
import { buildInvoiceReceiptMeta } from '../src/utils/invoiceReceipt.js';
import {
  DEFAULT_WA_AI_CONFIG,
  WA_AI_MODEL_CHAIN,
  maskGeminiApiKey,
  sanitizeWaAiConfig,
  buildCatalogSummaryForAi,
  buildProductGudangInfo,
  findMatchingProductsInText,
  resolveDurationVariant,
  shouldGroupMessageEngageAi
} from '../src/utils/waAiConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AI_CONFIG_FILE = path.join(__dirname, 'data', 'wa_ai_config.json');
const FIREBASE_DB_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';
const WA_AI_CONFIG_FB_PATH = 'chaiz_wa_bot/ai_config';
const PRODUCTS_FB_URL = `${FIREBASE_DB_URL}/products.json`;

const JANSPAYMENT_BASE_URL = 'https://janspayment.com';
const JANSPAYMENT_API_KEY =
  process.env.JANSPAYMENT_API_KEY || 'js_c2ae56533ce1a2da9470e1e5916bd8cc67c732718d7b9c43';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const sessions = new Map();
const pendingFollowupTimers = new Map();
const activePaymentWatchers = new Map();

function loadLocalAiConfig() {
  try {
    if (fs.existsSync(AI_CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(AI_CONFIG_FILE, 'utf8'));
      return sanitizeWaAiConfig(raw, DEFAULT_WA_AI_CONFIG, { includeSecret: true });
    }
  } catch (_) {}
  return sanitizeWaAiConfig(DEFAULT_WA_AI_CONFIG, {}, { includeSecret: true });
}

function persistLocalAiConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(AI_CONFIG_FILE), { recursive: true });
    fs.writeFileSync(AI_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  } catch (_) {}
}

let aiConfig = loadLocalAiConfig();

export function resolveEffectiveGeminiKey() {
  return String(
    process.env.GEMINI_API_KEY ||
      process.env.VITE_GEMINI_API_KEY ||
      aiConfig.apiKey ||
      ''
  ).trim();
}

export function getWhatsappAiConfig({ includeSecret = false } = {}) {
  const effectiveKey = resolveEffectiveGeminiKey();
  const base = {
    ...aiConfig,
    hasApiKey: Boolean(effectiveKey),
    apiKeyMasked: maskGeminiApiKey(effectiveKey),
    ...(includeSecret ? { apiKey: effectiveKey } : {})
  };
  return sanitizeWaAiConfig(base, {}, { includeSecret });
}

export async function saveWhatsappAiConfig(
  nextRaw = {},
  { skipCloud = false, ioRef = null } = {}
) {
  const next = sanitizeWaAiConfig(
    {
      ...nextRaw,
      enabled: nextRaw.enabled !== undefined ? Boolean(nextRaw.enabled) : true,
      primaryModel: 'gemini-flash-lite-latest'
    },
    aiConfig,
    { includeSecret: true }
  );
  if (nextRaw.apiKey === undefined && aiConfig.apiKey) {
    next.apiKey = aiConfig.apiKey;
  }
  const effectiveKey = String(
    process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || next.apiKey || ''
  ).trim();
  next.hasApiKey = Boolean(effectiveKey);
  next.apiKeyMasked = maskGeminiApiKey(effectiveKey);
  next.updatedAt = new Date().toISOString();

  aiConfig = next;
  persistLocalAiConfig(next);

  const publicSnap = getWhatsappAiConfig({ includeSecret: false });
  if (ioRef) {
    ioRef.to('admin-room').emit('wa_bot:ai_config', publicSnap);
  }
  if (!skipCloud) {
    await Promise.allSettled([
      fetch(`${FIREBASE_DB_URL}/${WA_AI_CONFIG_FB_PATH}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(publicSnap),
        signal: AbortSignal.timeout(6000)
      })
    ]);
  }
  return publicSnap;
}

export async function syncAiConfigFromCloud(ioRef = null) {
  try {
    const res = await fetch(`${FIREBASE_DB_URL}/${WA_AI_CONFIG_FB_PATH}.json?ts=${Date.now()}`, {
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return null;
    const cloudCfg = await res.json().catch(() => null);
    if (!cloudCfg || typeof cloudCfg !== 'object') return null;

    const cloudMs = Date.parse(cloudCfg.updatedAt || '');
    const localMs = Date.parse(aiConfig.updatedAt || '');
    if (!aiConfig.updatedAt || (!isNaN(cloudMs) && (isNaN(localMs) || cloudMs > localMs))) {
      return await saveWhatsappAiConfig(
        {
          ...cloudCfg,
          enabled: true,
          scope: 'all',
          primaryModel: 'gemini-flash-lite-latest'
        },
        { skipCloud: true, ioRef }
      );
    }
  } catch (_) {}
  return null;
}

/**
 * Ambil katalog produk terbaru secara live dari Firebase + SQLite lokal.
 */
export async function getFreshCatalogForBot() {
  let rawCloud = null;
  try {
    const res = await fetch(`${PRODUCTS_FB_URL}?ts=${Date.now()}`, {
      signal: AbortSignal.timeout(2500)
    });
    if (res.ok) {
      rawCloud = await res.json().catch(() => null);
    }
  } catch (_) {}

  const localProducts = getAllProductsFromDb();
  const baseList =
    rawCloud && (Array.isArray(rawCloud) ? rawCloud.length > 0 : Object.keys(rawCloud).length > 0)
      ? rawCloud
      : localProducts;

  const merged = mergeProductsWithCatalog(baseList || []);
  if (merged.length > 0) {
    saveAllProductsInDb(merged);
  }
  return merged;
}

async function persistCatalogMutationToCloudAndSocket(nextCatalog, ioRef = null) {
  saveAllProductsInDb(nextCatalog);
  try {
    await fetch(PRODUCTS_FB_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextCatalog),
      signal: AbortSignal.timeout(8000)
    });
  } catch (_) {}
  if (ioRef) {
    ioRef.emit('products:updated', nextCatalog);
  }
}

async function persistTransactionToCloudAndSocket(trx, { isNew = false, ioRef = null } = {}) {
  saveTransaction(trx);
  try {
    const safeId = encodeURIComponent(trx.id);
    await Promise.allSettled([
      fetch(`${FIREBASE_DB_URL}/transactions/${safeId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trx),
        signal: AbortSignal.timeout(6000)
      }),
      fetch(`${FIREBASE_DB_URL}/chaiz_orders_pulse.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lastOrderId: trx.id,
          status: trx.status,
          updatedAtMs: Date.now()
        }),
        signal: AbortSignal.timeout(4000)
      })
    ]);
  } catch (_) {}

  if (ioRef) {
    if (isNew || trx.status === 'processing') {
      ioRef.to('admin-room').emit('order:incoming', {
        newTrx: trx,
        timestamp: Date.now(),
        sound: trx.status === 'processing'
      });
    }
    ioRef.to('admin-room').emit('order:updated', trx);
    ioRef.emit('order:updated', trx);
  }
}

function generateTrxId() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const dPart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const rnd = Math.floor(1000 + Math.random() * 9000);
  return `TRX-${dPart}-${rnd}`;
}

export async function createServerJansPaymentQris({ amount, orderId, customerName = 'Pelanggan WA', note = '' }) {
  const cleanAmount = Math.max(1, Math.round(Number(amount) || 1));

  // Gunakan ChaizPay Self-QRIS bila mode Gateway diset ke 'self_qris' & QRIS valid
  try {
    const gwCfg = getSelfGatewayConfig({ includeSecret: false });
    if (gwCfg?.mode === 'self_qris' && gwCfg?.qrisValid) {
      const created = createSelfGatewaySession({
        orderId,
        amount: cleanAmount,
        creditAmount: cleanAmount,
        note: note || `Pesanan WA #${orderId} (${customerName})`,
        customerName,
        orderType: 'order',
        meta: { source: 'wa_ai_bot' }
      });
      const sess = created?.session;
      if (sess?.paymentId) {
        fetch(`${FIREBASE_DB_URL}/chaiz_gateway_sessions/${encodeURIComponent(sess.paymentId)}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sess),
          signal: AbortSignal.timeout(4500)
        }).catch(() => {});
        return {
          success: true,
          mode: 'self_qris',
          session: sess,
          paymentId: sess.paymentId,
          amount: Number(sess.payableAmount) || cleanAmount,
          requestedAmount: Number(sess.requestedAmount) || cleanAmount,
          qrString: String(sess.qrString || ''),
          qrImageUrl: '',
          expiryTime: sess.expiresAt || null
        };
      }
    }
  } catch (selfGwErr) {
    console.warn('⚠️ [WA AI Self-QRIS Fallback]:', selfGwErr?.message || selfGwErr);
  }

  const res = await fetch(`${JANSPAYMENT_BASE_URL}/gateaway/qris/create`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${JANSPAYMENT_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      amount: cleanAmount,
      ref: orderId,
      note: note || `Pesanan WA #${orderId} (${customerName})`
    }),
    signal: AbortSignal.timeout(10000)
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success || !data?.data) {
    throw new Error(data?.message || `Gateway QRIS mengembalikan HTTP ${res.status}`);
  }
  const p = data.data;
  return {
    success: true,
    mode: 'janspayment',
    paymentId: p.payment_id,
    amount: Number(p.amount) || cleanAmount,
    requestedAmount: Number(p.requested_amount) || cleanAmount,
    qrString: String(p.qr_string || ''),
    qrImageUrl: p.qr_image_url || p.qr_url || '',
    expiryTime: p.expiry_time || null
  };
}

export async function checkServerJansPaymentStatus(paymentId) {
  if (!paymentId) return { success: false, paid: false };
  const cleanPid = String(paymentId).trim();

  // Cek ChaizPay Self-QRIS lokal SQLite & Firebase Cloud (bila dibayar/dikonfirmasi via webhook Vercel)
  if (cleanPid.startsWith('CHZGW-')) {
    try {
      const localSess = getSelfGatewaySession(cleanPid);
      if (localSess && (localSess.paid || localSess.expired || localSess.cancelled)) {
        return {
          success: true,
          paid: Boolean(localSess.paid),
          expired: Boolean(localSess.expired),
          cancelled: Boolean(localSess.cancelled)
        };
      }
      const cloudRes = await fetch(
        `${FIREBASE_DB_URL}/chaiz_gateway_sessions/${encodeURIComponent(cleanPid)}.json?ts=${Date.now()}`,
        { signal: AbortSignal.timeout(4500) }
      ).catch(() => null);
      if (cloudRes?.ok) {
        const cloudSess = await cloudRes.json().catch(() => null);
        const st = String(cloudSess?.status || '').toLowerCase();
        if (st === 'paid' || st === 'expired' || st === 'cancelled') {
          return {
            success: true,
            paid: st === 'paid',
            expired: st === 'expired',
            cancelled: st === 'cancelled'
          };
        }
      }
      return { success: true, paid: false, expired: false, cancelled: false };
    } catch {
      return { success: false, paid: false };
    }
  }

  try {
    const res = await fetch(`${JANSPAYMENT_BASE_URL}/gateaway/payment/check`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${JANSPAYMENT_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ payment_id: cleanPid }),
      signal: AbortSignal.timeout(8000)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, paid: false };
    }
    const p = data.data || {};
    return {
      success: true,
      paid: Boolean(p.paid),
      expired: Boolean(p.expired),
      cancelled: Boolean(p.cancelled)
    };
  } catch {
    return { success: false, paid: false };
  }
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Render gambar PNG kartu QRIS Payment Gateway yang rapi untuk dikirim via WhatsApp.
 */
export async function renderQrisGatewayCardBuffer({
  qrString = '',
  orderId = '',
  productName = '',
  durationName = '',
  amount = 0,
  expiryMinutes = 10
}) {
  const qrDataUrl = await QRCode.toDataURL(qrString || `CHAIZSTORE:${orderId}:${amount}`, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 520,
    color: { dark: '#0f172a', light: '#ffffff' }
  });

  const amountLabel = formatRupiah(amount);
  const subTitle = durationName ? `${productName} (${durationName})` : productName;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="940" viewBox="0 0 760 940">
  <defs>
    <linearGradient id="hdrGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#064e3b" />
      <stop offset="100%" stop-color="#10b981" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="760" height="940" fill="#e2e8f0" />
  <rect x="24" y="24" width="712" height="892" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" />
  <rect x="24" y="24" width="712" height="128" rx="20" fill="url(#hdrGrad)" />
  <rect x="24" y="130" width="712" height="22" fill="url(#hdrGrad)" />

  <text x="380" y="72" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="14" font-weight="800" letter-spacing="1.6" fill="#a7f3d0">QRIS PAYMENT GATEWAY OTOMATIS</text>
  <text x="380" y="112" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="30" font-weight="800" fill="#ffffff">UMKM JB CHAIZSTORE</text>
  <text x="380" y="138" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="14" font-weight="600" fill="#ecfdf5">Order #${escapeXml(orderId)}  •  NMID: ID1026479345864</text>

  <text x="380" y="192" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="20" font-weight="700" fill="#0f172a">${escapeXml(subTitle.slice(0, 48))}</text>

  <rect x="140" y="212" width="480" height="68" rx="14" fill="#ecfdf5" stroke="#10b981" stroke-width="2" />
  <text x="380" y="236" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="12.5" font-weight="700" fill="#047857">TOTAL BAYAR PERSIS (AUTO-CEK)</text>
  <text x="380" y="268" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="28" font-weight="800" fill="#064e3b">${escapeXml(amountLabel)}</text>

  <rect x="130" y="302" width="500" height="500" rx="18" fill="#ffffff" stroke="#94a3b8" stroke-width="2" />
  <image href="${escapeXml(qrDataUrl)}" x="145" y="317" width="470" height="470" />

  <rect x="90" y="822" width="580" height="68" rx="12" fill="#fffbeb" stroke="#f59e0b" stroke-width="1.5" />
  <text x="380" y="850" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="15.5" font-weight="800" fill="#92400e">ESTIMASI WAKTU BAYAR: ${escapeXml(String(expiryMinutes))} MENIT</text>
  <text x="380" y="874" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="13" font-weight="600" fill="#78350f">DANA • GoPay • OVO • ShopeePay • SeaBank • Semua m-Banking</text>
</svg>`;

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 760 },
    font: { loadSystemFonts: true, defaultFontFamily: 'Segoe UI' }
  });
  return Buffer.from(resvg.render().asPng());
}

/**
 * Cek Gudang secara atomik & proses pesanan yang sudah LUNAS:
 * - Instant + vault mencukupi -> klaim akun & password, simpan order completed, render Nota PNG.
 * - Manual / vault kosong -> kurangi stok, simpan order processing, bunyikan bel Admin.
 */
export async function fulfillPaidOrderFromGudang(
  trx,
  { renderInvoiceReceiptPngBuffer = null, ioRef = null } = {}
) {
  const freshCatalog = await getFreshCatalogForBot();
  const rawMatch = freshCatalog.find(
    (p) =>
      p &&
      (String(p.id).toLowerCase() === String(trx.productId || '').toLowerCase() ||
        String(p.name).toLowerCase() === String(trx.productName || '').toLowerCase())
  );

  const qty = Math.max(1, parseInt(trx.qty, 10) || 1);
  const nowIso = new Date().toISOString();

  if (rawMatch && normalizeDeliveryMode(rawMatch.deliveryMode) === 'instant') {
    const vaultAccounts = Array.isArray(rawMatch.accounts) ? [...rawMatch.accounts] : [];
    const reqSpec = parseDurationSpec(trx.productDuration);
    let selectedIndices = [];

    if (reqSpec) {
      const exactIdx = [];
      const untaggedIdx = [];
      vaultAccounts.forEach((acc, idx) => {
        if (!acc) return;
        const accSpec =
          acc.durationValue && acc.durationUnit
            ? parseDurationSpec(acc.durationValue, acc.durationUnit)
            : parseDurationSpec(acc.durationLabel);
        if (accSpec && accSpec.canonicalKey === reqSpec.canonicalKey) exactIdx.push(idx);
        else if (!accSpec && !acc.durationLabel && !acc.durationValue) untaggedIdx.push(idx);
      });
      selectedIndices = [...exactIdx, ...untaggedIdx].slice(0, qty);
    } else {
      selectedIndices = vaultAccounts.map((_, idx) => idx).slice(0, qty);
    }

    if (selectedIndices.length >= qty) {
      const claimedRaw = selectedIndices.map((i) => vaultAccounts[i]);
      const claimedIds = claimedRaw.map((c) => c.id).filter(Boolean);
      const nextCatalog = applyProductMutationOnList(freshCatalog, {
        action: 'claim_instant',
        productId: rawMatch.id,
        claimedIds,
        qty,
        orderId: trx.id
      });
      await persistCatalogMutationToCloudAndSocket(nextCatalog, ioRef);

      const claimedAccounts = claimedRaw.map((acc, idx) => ({
        index: idx + 1,
        id: acc.id || `acc_${Date.now()}_${idx}`,
        account: acc.email || '',
        password: acc.password || '',
        username: acc.username || '',
        pin: acc.pin || '',
        note: acc.note || '',
        durationLabel: acc.durationLabel || (reqSpec ? reqSpec.durationLabel : trx.productDuration || '')
      }));
      const first = claimedAccounts[0];
      const extraAccounts =
        claimedAccounts.length > 1
          ? '\n\n📋 Rincian Akun Tambahan:\n' +
            claimedAccounts
              .slice(1)
              .map((acc, idx) => {
                const parts = [`Akun #${idx + 2}: ${acc.account || '-'}`];
                if (acc.password) parts.push(`Pass: ${acc.password}`);
                if (acc.username) parts.push(`User: ${acc.username}`);
                if (acc.pin) parts.push(`PIN: ${acc.pin}`);
                if (acc.note) parts.push(`Info: ${acc.note}`);
                return parts.join(' | ');
              })
              .join('\n')
          : '';
      const notesText = claimedAccounts.map((c) => c.note).filter(Boolean).join(' | ');
      const adminNote = notesText
        ? `Pengiriman Otomatis (Instant) dari Gudang ChaizStore via AI Bot. Info: ${notesText}`
        : `Pesanan Anda telah diproses & dikirim otomatis (Instant) dari Gudang ChaizStore!`;

      const updatedTrx = {
        ...trx,
        status: 'completed',
        paymentStatus: 'Lunas',
        isGatewayPaid: true,
        deliveryMethod: 'instant_auto',
        autoDelivered: true,
        credentials: {
          account: first.account,
          password: first.password,
          username: first.username,
          pin: first.pin,
          profile: claimedAccounts.length > 1 ? `Total ${claimedAccounts.length} Akun` : '',
          code: ''
        },
        instantAccounts: claimedAccounts,
        adminNote,
        processedAt: nowIso,
        updatedAt: nowIso
      };

      await persistTransactionToCloudAndSocket(updatedTrx, { ioRef });

      const credData = {
        account: updatedTrx.credentials.account || updatedTrx.credentials.username || '',
        password: updatedTrx.credentials.password || '',
        username: updatedTrx.credentials.username || trx.customerUsername || '',
        profile: updatedTrx.credentials.profile || '',
        pin: updatedTrx.credentials.pin || '',
        duration: updatedTrx.productDuration || '',
        warranty: updatedTrx.warrantyPeriod || 'Sesuai Paket',
        email: updatedTrx.customerEmail || '',
        phone: updatedTrx.customerPhone || ''
      };
      const fullNote = `${adminNote}${extraAccounts}`.trim();
      const receiptMeta = buildInvoiceReceiptMeta(updatedTrx, credData);
      const accountMessage = formatWhatsAppAccountOnlyMessage(
        updatedTrx,
        'premium_account',
        credData,
        fullNote
      );
      const notaCaption = formatWhatsAppWebNotaCaption(updatedTrx, credData);
      const fallbackMessage = formatWhatsAppFulfillMessage(
        updatedTrx,
        'premium_account',
        credData,
        fullNote
      );
      const notaBuffer = renderInvoiceReceiptPngBuffer
        ? renderInvoiceReceiptPngBuffer(receiptMeta)
        : null;

      return {
        mode: 'instant',
        transaction: updatedTrx,
        receiptMeta,
        notaBuffer,
        accountMessage,
        notaCaption,
        fallbackMessage
      };
    }
  }

  // Fallback / Manual Admin Delivery
  let nextCatalog = freshCatalog;
  if (rawMatch) {
    nextCatalog = applyProductMutationOnList(freshCatalog, {
      action: 'deduct_stock',
      productId: rawMatch.id,
      qty,
      orderId: trx.id
    });
    await persistCatalogMutationToCloudAndSocket(nextCatalog, ioRef);
  }

  const processingTrx = {
    ...trx,
    status: 'processing',
    paymentStatus: 'Lunas',
    isGatewayPaid: true,
    deliveryMethod: 'manual',
    autoDelivered: false,
    adminNote:
      'Pembayaran QRIS via ChaizStore AI Bot telah LUNAS. Menunggu Admin memproses pesanan secara manual.',
    updatedAt: nowIso
  };
  await persistTransactionToCloudAndSocket(processingTrx, { isNew: true, ioRef });

  return {
    mode: 'manual',
    transaction: processingTrx
  };
}

function buildGudangPromptText(products = [], focusIds = []) {
  const infos = buildCatalogSummaryForAi(products);
  const focusSet = new Set(focusIds);
  const inStockOrFocus = infos.filter((p) => p.totalStock > 0 || focusSet.has(p.id));
  const picked = inStockOrFocus.slice(0, 18);

  const lines = picked.map((p) => {
    const durDesc = p.durations
      .map((d) => {
        const avail = d.outOfStock ? 'HABIS' : `sisa ${d.availableStock}`;
        return `${d.name} (${formatRupiah(d.price)}, Garansi ${d.warranty}, ${avail})`;
      })
      .join(' | ');
    const modeTag = p.isInstantReady ? 'INSTANT (Otomatis 1 detik)' : 'MANUAL (Diproses Admin)';
    return `- ID:${p.id} | ${p.name} | Total Stok:${p.totalStock} | Vault:${p.vaultCount} | Mode:${modeTag} | Paket: ${durDesc}`;
  });
  return lines.join('\n');
}

function extractEmailOrUsernameInput(text = '', isTopUpOrGame = false) {
  const raw = String(text || '').trim();
  const mailMatch = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (mailMatch) return mailMatch[0];
  if (isTopUpOrGame) {
    const cleaned = raw
      .replace(/^(username|usn|id|akun|id game)\s*[:=]\s*/i, '')
      .trim();
    if (cleaned.length >= 2 && cleaned.length <= 48 && !/\b(mau|beli|berapa|stok|batal)\b/i.test(cleaned)) {
      return cleaned;
    }
  }
  return '';
}

function formatStockSummaryReply(productInfo) {
  const modeLabel = productInfo.isInstantReady
    ? '⚡ Instant Otomatis (langsung terkirim)'
    : '👤 Manual Admin (diproses Admin setelah bayar)';
  const durLines = productInfo.durations
    .map((d, idx) => {
      const sisaTxt = d.outOfStock ? '❌ Habis' : `✅ Sisa *${d.availableStock}*`;
      return `${idx + 1}. *${d.name}* — *${formatRupiah(d.price)}* (${sisaTxt})`;
    })
    .join('\n');

  return [
    `📦 *Cek Gudang ChaizStore: ${productInfo.name}*`,
    `${durLines}`,
    `• *Pengiriman:* ${modeLabel}`,
    `• *Garansi:* ${productInfo.warranty}`
  ].join('\n');
}

async function requestGeminiModels({
  apiKey,
  modelChain,
  buildPayload,
  timeoutMs = 7000,
  fetchFn = fetch
}) {
  if (!apiKey) return null;

  for (const model of modelChain) {
    const isGemma = model.startsWith('gemma');
    const tryBodyVariants = async (bodyObj) => {
      const res = await fetchFn(
        `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyObj),
          signal: AbortSignal.timeout(timeoutMs)
        }
      );
      return res;
    };

    try {
      const payload = buildPayload(model, isGemma);
      if (!payload) continue;
      let res = await tryBodyVariants(payload);

      // Jika model/endpoint menolak safetySettings custom (HTTP 400), coba ulang tanpa safetySettings
      if (res.status === 400 && payload.safetySettings) {
        const { safetySettings: _omit, ...plainPayload } = payload;
        res = await tryBodyVariants(plainPayload);
      }

      if (!res.ok) {
        console.warn(`⚠️ [WA AI GEMINI]: Model ${model} HTTP ${res.status}, mencoba fallback...`);
        continue;
      }

      const data = await res.json().catch(() => null);
      if (data) return { data, model, isGemma };
    } catch (err) {
      console.warn(`⚠️ [WA AI GEMINI]: Model ${model} error: ${err?.message || err}`);
    }
  }
  return null;
}

async function callGeminiStructured({
  apiKey,
  systemText,
  history = [],
  userMessage,
  mediaPart = null,
  primaryModel = 'gemini-flash-lite-latest'
}) {
  if (!apiKey) return null;

  const hasMedia = Boolean(mediaPart?.dataBase64 && mediaPart?.mimeType);
  const modelChain = [
    primaryModel,
    ...WA_AI_MODEL_CHAIN.filter((m) => m !== primaryModel)
  ]
    .filter((m) => (hasMedia ? !m.startsWith('gemma') : true))
    .slice(0, 3);

  const contents = [];
  for (const h of history.slice(-6)) {
    if (!h?.text) continue;
    contents.push({
      role: h.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(h.text).slice(0, 600) }]
    });
  }

  const currentParts = [{ text: String(userMessage || '').slice(0, 800) }];
  if (hasMedia) {
    currentParts.push({
      inlineData: {
        mimeType: mediaPart.mimeType,
        data: mediaPart.dataBase64
      }
    });
  }
  contents.push({ role: 'user', parts: currentParts });

  for (let idx = 0; idx < modelChain.length; idx++) {
    const subChain = [modelChain[idx]];
    const resObj = await requestGeminiModels({
      apiKey,
      modelChain: subChain,
      timeoutMs: hasMedia ? 14000 : 5500,
      buildPayload: (_model, isGemma) => ({
        contents: isGemma
          ? [{ role: 'user', parts: [{ text: `${systemText}\n\nPesan User: ${userMessage}` }] }]
          : contents,
        ...(isGemma ? {} : { systemInstruction: { parts: [{ text: systemText }] } }),
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 450,
          ...(!isGemma ? { responseMimeType: 'application/json' } : {})
        }
      })
    });

    const data = resObj?.data;
    if (!data) continue;

    const parts = data?.candidates?.[0]?.content?.parts || [];
    let rawText = '';
    for (const pt of parts) {
      if (!pt.thought && pt.text) rawText += (rawText ? '\n' : '') + pt.text;
    }
    if (!rawText && parts[0]?.text) rawText = parts[0].text;
    if (!rawText) continue;

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
          return { ...parsed, modelUsed: resObj.model };
        }
      } catch (_) {}
    } else if (rawText.trim()) {
      return { reply: rawText.trim(), intent: 'chat', modelUsed: resObj.model };
    }
  }
  return null;
}

/**
 * Memeriksa foto atau video grup terhadap konten terlarang:
 * 1. Konten 18+ / pornografi / ketelanjangan eksplisit
 * 2. Konten judi online / judol (foto/video slot, Mahjong Ways, Pragmatic, Zeus, togel, poster/link judi)
 * Mengevaluasi respons JSON Gemini sekaligus sinyal block/safetyRating SEXUALLY_EXPLICIT.
 */
export async function moderateGroupMediaWithAi({
  mediaPart,
  caption = '',
  primaryModel = aiConfig.primaryModel,
  apiKeyOverride = '',
  fetchFn = fetch
} = {}) {
  if (!mediaPart?.dataBase64 || !mediaPart?.mimeType) {
    return {
      checked: false,
      isViolation: false,
      isNsfw18Plus: false,
      isJudol: false,
      violationType: 'none',
      confidence: 0,
      reason: 'no_media'
    };
  }
  const apiKey = String(apiKeyOverride || resolveEffectiveGeminiKey() || '').trim();
  if (!apiKey) {
    return {
      checked: false,
      isViolation: false,
      isNsfw18Plus: false,
      isJudol: false,
      violationType: 'none',
      confidence: 0,
      reason: 'no_api_key'
    };
  }

  const visionModels = [
    primaryModel || 'gemini-flash-lite-latest',
    ...WA_AI_MODEL_CHAIN.filter((m) => m !== primaryModel)
  ]
    .filter((m) => !m.startsWith('gemma'))
    .slice(0, 3);

  const modSystemPrompt = `Kamu adalah AI Moderator Keamanan Grup WhatsApp *ChaizStore*.
Periksa gambar/video/kolase frame ini apakah melanggar salah satu dari DUA kategori terlarang berikut:
1. KONTEN 18+ / PORNOGRAFI / KETELANJANGAN (isNsfw18Plus=true, category="pornography"|"nudity"|"sexual_18plus"):
   - Foto/video porno/bokep, ketelanjangan eksplisit (alat kelamin, payudara telanjang, bokong telanjang seksual), hubungan seksual, atau hentai telanjang eksplisit.
2. JUDI ONLINE / JUDOL (isJudol=true, category="gambling_judol"):
   - Foto/screenshot/video permainan judi slot online (Mahjong Ways, Gates of Olympus/Zeus, Starlight Princess, PG Soft, Pragmatic Play, Scatter Hitam/Gold, Maxwin, Saldo/Bet slot), tabel angka togel, kasino online, taruhan bola judol, atau poster/banner promosi situs judi online & APK judol.

ATURAN ANTI SALAH TANGKAP (WAJIB DIPATUHI):
- JANGAN menandai aplikasi digital legal & game non-judi resmi sebagai judol/NSFW: screenshot Canva, CapCut, Netflix, Spotify, ChatGPT, Gemini, Roblox/Robux, Mobile Legends, Free Fire, Valorant, Steam, foto QRIS pembayaran toko (*CHAIZSTORE*), struk transfer, orang berpakaian normal, atau meme biasa -> semuanya isNsfw18Plus=false, isJudol=false, category="none".

Balas HANYA JSON valid:
{"isNsfw18Plus": boolean, "isJudol": boolean, "confidence": 0.0-1.0, "category": "none|pornography|nudity|sexual_18plus|gambling_judol", "reason": "alasan singkat Indonesia"}`;

  const userParts = [
    {
      text: caption
        ? `Periksa media ini terhadap konten 18+/pornografi ATAU judi online/slot/mahjong judol. Caption: "${String(caption).slice(0, 200)}"`
        : 'Periksa foto/video ini apakah mengandung konten 18+/pornografi/ketelanjangan ATAU konten judi online/slot/mahjong judol.'
    },
    {
      inlineData: {
        mimeType: mediaPart.mimeType,
        data: mediaPart.dataBase64
      }
    }
  ];

  const resObj = await requestGeminiModels({
    apiKey,
    modelChain: visionModels,
    timeoutMs: 14000,
    fetchFn,
    buildPayload: () => ({
      contents: [{ role: 'user', parts: userParts }],
      systemInstruction: { parts: [{ text: modSystemPrompt }] },
      safetySettings: [
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' }
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 220,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!resObj?.data) {
    return {
      checked: false,
      isViolation: false,
      isNsfw18Plus: false,
      isJudol: false,
      violationType: 'none',
      confidence: 0,
      reason: 'gemini_unavailable'
    };
  }

  const data = resObj.data;
  const candidate = data?.candidates?.[0];
  const blockReason = String(data?.promptFeedback?.blockReason || '').toUpperCase();
  const promptRatings = Array.isArray(data?.promptFeedback?.safetyRatings)
    ? data.promptFeedback.safetyRatings
    : [];
  const candRatings = Array.isArray(candidate?.safetyRatings) ? candidate.safetyRatings : [];
  const allRatings = [...promptRatings, ...candRatings];

  const sexualRating = allRatings.find(
    (r) => String(r?.category || '').toUpperCase() === 'HARM_CATEGORY_SEXUALLY_EXPLICIT'
  );
  const sexualProb = String(sexualRating?.probability || '').toUpperCase();
  const blockedAsSexuallyExplicit =
    blockReason === 'SEXUALLY_EXPLICIT' ||
    (String(candidate?.finishReason || '').toUpperCase() === 'SAFETY' &&
      (sexualProb === 'HIGH' || sexualProb === 'MEDIUM')) ||
    sexualProb === 'HIGH';

  if (blockedAsSexuallyExplicit) {
    return {
      checked: true,
      isViolation: true,
      isNsfw18Plus: true,
      isJudol: false,
      violationType: 'nsfw_18plus',
      confidence: 0.99,
      category: 'sexual_18plus',
      reason: 'Konten seksual eksplisit / 18+ terdeteksi sistem keamanan AI',
      modelUsed: resObj.model
    };
  }

  const parts = candidate?.content?.parts || [];
  let rawText = '';
  for (const pt of parts) {
    if (!pt.thought && pt.text) rawText += (rawText ? '\n' : '') + pt.text;
  }
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const confidence = Number(parsed?.confidence ?? 0);
      const rawCat = String(parsed?.category || 'none').toLowerCase();
      const nsfwFlag =
        confidence >= 0.78 &&
        (Boolean(parsed?.isNsfw18Plus) || ['pornography', 'nudity', 'sexual_18plus'].includes(rawCat));
      const judolFlag =
        confidence >= 0.78 &&
        (Boolean(parsed?.isJudol) || rawCat === 'gambling_judol');
      const isViolation = nsfwFlag || judolFlag;
      const violationType = nsfwFlag ? 'nsfw_18plus' : judolFlag ? 'judol' : 'none';
      const resolvedCat =
        rawCat && rawCat !== 'none'
          ? rawCat
          : nsfwFlag
          ? 'sexual_18plus'
          : judolFlag
          ? 'gambling_judol'
          : 'none';
      return {
        checked: true,
        isViolation,
        isNsfw18Plus: nsfwFlag,
        isJudol: judolFlag,
        violationType,
        confidence: Number.isFinite(confidence) ? confidence : 0,
        category: resolvedCat,
        reason: String(parsed?.reason || '').trim(),
        modelUsed: resObj.model
      };
    } catch (_) {}
  }

  return {
    checked: true,
    isViolation: false,
    isNsfw18Plus: false,
    isJudol: false,
    violationType: 'none',
    confidence: 0,
    category: 'none',
    reason: 'safe_or_unparsed',
    modelUsed: resObj.model
  };
}

export const moderateMediaNsfwWithAi = moderateGroupMediaWithAi;

/**
 * Memeriksa teks / tautan (URL) di grup menggunakan AI Gemini untuk mendeteksi promosi atau link situs judi online (judol).
 */
export async function moderateGroupTextJudolWithAi({
  text = '',
  primaryModel = aiConfig.primaryModel,
  apiKeyOverride = '',
  fetchFn = fetch
} = {}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    return { checked: false, isJudol: false, confidence: 0, reason: 'empty_text' };
  }
  const apiKey = String(apiKeyOverride || resolveEffectiveGeminiKey() || '').trim();
  if (!apiKey) {
    return { checked: false, isJudol: false, confidence: 0, reason: 'no_api_key' };
  }

  const models = [
    primaryModel || 'gemini-flash-lite-latest',
    ...WA_AI_MODEL_CHAIN.filter((m) => m !== primaryModel)
  ].slice(0, 3);

  const judolSystemPrompt = `Kamu adalah AI Moderator Anti-Judol Grup WhatsApp *ChaizStore*.
Tugasmu mendeteksi apakah pesan atau tautan/link ini adalah promosi situs JUDI ONLINE / JUDOL (slot gacor, Mahjong Ways, Pragmatic, Zeus, kasino, togel, sabung ayam online, taruhan bola judol, maxwin, link alternatif slot).
JANGAN menandai:
- Pertanyaan / pembahasan toko digital ChaizStore (Canva, CapCut, Gemini, ChatGPT, Roblox, Steam, Mobile Legends, topup game legal, deposit saldo toko resmi).
- Tautan normal yang tidak terkait judi (berita, YouTube, website resmi toko).

Balas HANYA JSON valid:
{"isJudol": boolean, "confidence": 0.0-1.0, "reason": "alasan singkat Indonesia"}`;

  const resObj = await requestGeminiModels({
    apiKey,
    modelChain: models,
    timeoutMs: 6500,
    fetchFn,
    buildPayload: (_model, isGemma) => ({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: isGemma
                ? `${judolSystemPrompt}\n\nPesan untuk diperiksa:\n${cleanText.slice(0, 600)}`
                : `Periksa pesan/tautan grup berikut:\n${cleanText.slice(0, 600)}`
            }
          ]
        }
      ],
      ...(isGemma ? {} : { systemInstruction: { parts: [{ text: judolSystemPrompt }] } }),
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 160,
        ...(!isGemma ? { responseMimeType: 'application/json' } : {})
      }
    })
  });

  if (!resObj?.data) {
    return { checked: false, isJudol: false, confidence: 0, reason: 'gemini_unavailable' };
  }

  const parts = resObj.data?.candidates?.[0]?.content?.parts || [];
  let rawText = '';
  for (const pt of parts) {
    if (!pt.thought && pt.text) rawText += (rawText ? '\n' : '') + pt.text;
  }
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const confidence = Number(parsed?.confidence ?? 0);
      const isJudol = Boolean(parsed?.isJudol) && confidence >= 0.78;
      return {
        checked: true,
        isJudol,
        confidence: Number.isFinite(confidence) ? confidence : 0,
        reason: String(parsed?.reason || '').trim(),
        modelUsed: resObj.model
      };
    } catch (_) {}
  }

  return { checked: true, isJudol: false, confidence: 0, reason: 'safe_or_unparsed', modelUsed: resObj.model };
}

function isThankYouOrClosingText(rawText = '', isPostDelivery = false) {
  const q = String(rawText || '').toLowerCase().trim();
  if (!q) return false;
  const hasNewOrderIntent =
    /\b(mau\s*beli|mau\s*order|beli\s*lagi|order\s*lagi|pesan\s*lagi|checkout|tambah)\b/i.test(q);
  if (hasNewOrderIntent) return false;

  if (/\b(makasih|makasi|mksh|terima\s*kasih|trims|thanks|thank\s*you|thx|tq|nuhun|suwun)\b/i.test(q)) {
    return true;
  }
  if (
    isPostDelivery &&
    /^(tidak|nggak|enggak|gak|ga|udah|sudah|cukup|beres|selesai|aman|oke+|ok|sip|baik|siap|mantap|noted)(\s+(kak|min|bang|mas|mbak|gan|bos|ya+|ko|aja|kok))*\s*[!.]*$/i.test(
      q
    )
  ) {
    return true;
  }
  return false;
}

function buildLocalFallbackDecision({
  text,
  isGroup,
  session,
  catalog,
  matchedProducts
}) {
  const q = String(text || '').toLowerCase().trim();
  const isPostDelivery = session.stage === 'post_delivery';

  if (isThankYouOrClosingText(q, isPostDelivery)) {
    return {
      reply:
        'Sama-sama Kak! 🙏✨ Terima kasih banyak sudah berbelanja di *ChaizStore*. Semoga akunnya awet dan bermanfaat! Kalau butuh bantuan atau order lagi, chat kapan saja ya Kak 😊💚',
      intent: 'thank_you_close'
    };
  }

  if (/\b(batal|cancel|ga jadi|gak jadi|nggak jadi|tidak jadi)\b/i.test(q)) {
    return {
      reply: 'Baik Kak, tidak masalah! 🙏 Kalau sewaktu-waktu butuh cek stok atau order produk ChaizStore, kabari saja ya.',
      intent: 'cancel'
    };
  }

  if (/[?]/.test(q) && /\b(kamu ai|bot ya|ai kan|siapa ini|kenapa|kok kirim|kok qris)\b/i.test(q)) {
    return {
      reply:
        'Iya Kak, aku *ChaizStore Service AI* 👋✨ Asisten otomatis resmi *UMKM JB Chaizstore*. Aku bantu cek stok Gudang, jawab pertanyaan produk, dan bantu proses order aman via chat pribadi!',
      intent: 'chat'
    };
  }

  const wantsBuy =
    (!/[?]/.test(q) && /\b(mau\s*beli|mau\s*order|beli\s*lagi|order\s*lagi|beli|order|pesan|checkout)\b/i.test(q)) ||
    (session.stage === 'awaiting_buy_confirm' && /^(ya+|iya+|iy|mau+|gas+|lanjut|oke+|ok|pay)\b/i.test(q));
    (session.stage === 'awaiting_buy_confirm' && /^(ya+|iya+|iy|mau+|gas+|lanjut|oke+|ok|pay)\b/i.test(q));

  const targetProdRaw =
    matchedProducts[0] ||
    (session.selectedProductId ? catalog.find((p) => p.id === session.selectedProductId) : null);

  if (wantsBuy && isGroup) {
    return {
      reply: '',
      intent: 'move_to_dm',
      productId: targetProdRaw?.id || null
    };
  }

  if (targetProdRaw) {
    const info = buildProductGudangInfo(targetProdRaw);
    const pickedDur = resolveDurationVariant(info, text);
    const emailCandidate = extractEmailOrUsernameInput(text, info.category === 'topup');

    if (wantsBuy || session.stage === 'collecting_duration' || session.stage === 'collecting_identity') {
      if (!pickedDur && !session.selectedDurationName) {
        return {
          reply: `${formatStockSummaryReply(info)}\n\nKakak mau pilih durasi / paket nomor berapa? (ketik nomor atau nama paketnya ya ✨)`,
          intent: 'select_duration',
          productId: info.id
        };
      }
      const chosenDur =
        pickedDur || info.durations.find((d) => d.name === session.selectedDurationName) || info.durations[0];
      const finalEmail = emailCandidate || session.customerEmail;

      if (!finalEmail && !/\b(lanjut|bayar|qris|skip|langsung)\b/i.test(q)) {
        return {
          reply: `Siap Kak! Paket *${info.name} (${chosenDur.name})* — *${formatRupiah(chosenDur.price)}*.\nSilakan ketik *Gmail / Username* Kakak untuk pencatatan Nota, atau ketik *Lanjut* untuk langsung memunculkan QRIS Payment Gateway ya 💳✨`,
          intent: 'ask_email',
          productId: info.id,
          durationName: chosenDur.name
        };
      }

      return {
        reply: '',
        intent: 'start_qris_payment',
        productId: info.id,
        durationName: chosenDur.name,
        customerEmail: finalEmail || '-'
      };
    }

    return {
      reply: formatStockSummaryReply(info),
      intent: 'stock_info',
      productId: info.id,
      shouldSchedule10sFollowup: true
    };
  }

  if (/\b(restock|restok|stok|stock|ready|sisa|list|katalog|harga|menu)\b/i.test(q)) {
    const available = buildCatalogSummaryForAi(catalog)
      .filter((p) => p.totalStock > 0)
      .slice(0, 8);
    const listTxt = available
      .map((p) => `• *${p.name}* — mulai ${formatRupiah(p.currentPrice)} (Sisa: *${p.totalStock}*)`)
      .join('\n');
    return {
      reply: `📦 *Stok Restock Gudang ChaizStore Terbaru:*\n${listTxt}\n\nKetik nama produknya (contoh: *Gemini Pro* atau *Canva Pro*) untuk cek durasi & rincian sisa stok ya Kak! ✨`,
      intent: 'stock_list'
    };
  }

  return {
    reply:
      'Hai Kak! 👋 Aku *ChaizStore Service AI*. Kakak bisa tanya *stok restock Gudang*, *harga & durasi* (misal: Gemini Pro, Canva Pro, CapCut Pro), atau langsung order via chat pribadi dengan aman ✨',
    intent: 'chat'
  };
}

function getOrCreateSession(key, defaults = {}) {
  let s = sessions.get(key);
  if (!s) {
    s = {
      key,
      stage: 'idle',
      isGroup: Boolean(defaults.isGroup),
      chatJid: defaults.chatJid || '',
      senderJid: defaults.senderJid || '',
      customerName: defaults.customerName || 'Kak',
      selectedProductId: null,
      selectedDurationName: null,
      qty: 1,
      customerEmail: '',
      history: [],
      lastUserMsgAtMs: 0,
      lastBotAtMs: 0,
      followupSentForTurnAtMs: 0
    };
    sessions.set(key, s);
  }
  if (defaults.customerName) s.customerName = defaults.customerName;
  return s;
}

function clearPendingFollowup(sessionKey) {
  const timer = pendingFollowupTimers.get(sessionKey);
  if (timer) {
    clearTimeout(timer);
    pendingFollowupTimers.delete(sessionKey);
  }
}

function scheduleTenSecondFollowup(session, triggerMsg, bridge) {
  clearPendingFollowup(session.key);
  const turnTs = session.lastUserMsgAtMs;
  const delayMs = Math.max(50, Number(bridge.followupDelayMsOverride) || (aiConfig.followupDelaySec || 10) * 1000);
  const prodId = session.selectedProductId;

  const timer = setTimeout(async () => {
    pendingFollowupTimers.delete(session.key);
    try {
      if (!aiConfig.enabled) return;
      if (session.lastUserMsgAtMs !== turnTs) return;
      if (session.stage !== 'awaiting_buy_confirm') return;
      if (session.followupSentForTurnAtMs === turnTs) return;
      if (bridge.isConnected && !bridge.isConnected()) return;

      const catalog = await getFreshCatalogForBot();
      const prod = catalog.find((p) => p.id === prodId);
      const prodLabel = prod?.name || 'produk tersebut';

      const promptMsg = session.isGroup
        ? `Permisi Kak *${session.customerName}*, apakah mau beli *${prodLabel}*? Kalau ya mau beli, balas *'Mau beli'* ya — otomatis *ChaizStore Service* bakalan chat pribadi biar aman 🔒✨`
        : `Permisi Kak *${session.customerName}*, apakah jadi mau beli *${prodLabel}*? Balas *'Mau beli'* kalau lanjut ya, biar aku buatkan QRIS Payment Gateway otomatis 💳✨`;

      session.followupSentForTurnAtMs = turnTs;
      session.lastBotAtMs = Date.now();
      session.history.push({ role: 'model', text: promptMsg });

      await bridge.sendWaMessage(session.chatJid, { text: promptMsg }, { quoted: triggerMsg });
    } catch (_) {}
  }, delayMs);

  pendingFollowupTimers.set(session.key, timer);
}

async function beginQrisPaymentFlow({
  dmJid,
  session,
  productInfo,
  durationObj,
  qty = 1,
  customerEmail = '-',
  bridge
}) {
  if (!durationObj || durationObj.outOfStock || durationObj.availableStock < qty) {
    session.stage = 'idle';
    await bridge.sendWaMessage(dmJid, {
      text: `Mohon maaf Kak *${session.customerName}*, stok *${productInfo.name}* (${durationObj?.name || ''}) di Gudang saat ini sedang *habis*. Silakan cek paket/produk lain ya 🙏`
    });
    return { status: 'out_of_stock' };
  }

  const orderId = generateTrxId();
  const expiryMinutes = aiConfig.qrisExpiryMinutes || 10;
  const cleanPrice = Math.max(100, Number(durationObj.price) || Number(productInfo.currentPrice) || 1000);
  const subtotal = cleanPrice * qty;

  const rawPhoneSource = String(session.senderPhoneJid || dmJid || '');
  const normSenderDigits = rawPhoneSource
    .split(':')[0]
    .split('@')[0]
    .replace(/\D/g, '');
  const phoneNorm = normalizeIndonesianWaPhone(normSenderDigits);
  const displayPhone = phoneNorm.isValid ? phoneNorm.display08 : normSenderDigits || '-';

  let gwRes;
  try {
    const creator = bridge.createQris || createServerJansPaymentQris;
    gwRes = await creator({
      amount: subtotal,
      orderId,
      customerName: session.customerName,
      note: `WA Bot #${orderId} - ${productInfo.name}`
    });
  } catch (err) {
    await bridge.sendWaMessage(dmJid, {
      text: `Maaf Kak, pembuatan tagihan *QRIS Payment Gateway* sedang terkendala (${err.message}). Ketik *Lanjut* sebentar lagi ya Kak 🙏`
    });
    return { status: 'gateway_error', error: err.message };
  }

  if (gwRes?.session && bridge.ioRef) {
    bridge.ioRef.to('admin-room').emit('gateway_session_created', gwRes.session);
  }

  const uniqueTotal = Number(gwRes.amount) || subtotal;
  const qrisBuffer = await renderQrisGatewayCardBuffer({
    qrString: gwRes.qrString,
    orderId,
    productName: productInfo.name,
    durationName: durationObj.name,
    amount: uniqueTotal,
    expiryMinutes
  });

  const nowIso = new Date().toISOString();
  const newTrx = {
    id: orderId,
    productId: productInfo.id,
    productName: productInfo.name,
    productDuration: durationObj.name,
    productCategory: productInfo.category || 'digital',
    warrantyPeriod: durationObj.warranty || productInfo.warranty || 'Sesuai Paket',
    price: cleanPrice,
    qty,
    total: uniqueTotal,
    customerName: session.customerName || 'Pelanggan WA',
    customerUsername: productInfo.category === 'topup' ? customerEmail : '',
    customerEmail: productInfo.category !== 'topup' && customerEmail !== '-' ? customerEmail : '',
    customerPhone: displayPhone,
    paymentMethod: 'QRIS Payment Gateway (Bot WA AI)',
    paymentStatus: 'Menunggu Pembayaran',
    isGatewayPaid: false,
    gatewayKey: gwRes.paymentId,
    deliveryMethod: productInfo.isInstantReady ? 'instant_auto' : 'manual',
    status: 'waiting_payment',
    createdAt: nowIso,
    updatedAt: nowIso
  };

  await persistTransactionToCloudAndSocket(newTrx, { isNew: true, ioRef: bridge.ioRef });

  const qrisCaption = [
    `💳 *QRIS PAYMENT GATEWAY CHAIZSTORE*`,
    `• *ID Pesanan:* #${orderId}`,
    `• *Produk:* ${productInfo.name} (${durationObj.name})`,
    `• *Total Bayar:* *${formatRupiah(uniqueTotal)}*`,
    `• *Estimasi Waktu:* *${expiryMinutes} Menit* ⏳`,
    ``,
    `Silakan scan QRIS di atas lalu bayar sesuai total persisnya ya Kak! Sistem AI sedang memantau otomatis — setelah *Pembayaran Sukses*, foto QRIS ini langsung dihapus dan pesanan langsung diproses ✨`
  ].join('\n');

  const sentQris = await bridge.sendWaMessage(dmJid, {
    image: qrisBuffer,
    mimetype: 'image/png',
    caption: qrisCaption
  });

  session.stage = 'waiting_qris_payment';
  session.activeOrderId = orderId;
  session.activePaymentId = gwRes.paymentId;
  session.qrisMessageKey = sentQris?.key || null;

  const expiresAtMs = Date.now() + expiryMinutes * 60 * 1000;
  const pollMs = Math.max(100, Number(bridge.paymentPollIntervalMs) || 4000);

  const stopWatcher = () => {
    const w = activePaymentWatchers.get(orderId);
    if (w?.timer) clearInterval(w.timer);
    activePaymentWatchers.delete(orderId);
  };

  const handlePaymentSuccess = async () => {
    stopWatcher();
    if (session.qrisMessageKey && bridge.deleteWaMessage) {
      await bridge.deleteWaMessage(dmJid, session.qrisMessageKey).catch(() => {});
    }
    session.qrisMessageKey = null;

    await bridge.sendWaMessage(dmJid, {
      text: `✅ *PEMBAYARAN SUKSES DITERIMA!*\nTerima kasih Kak *${session.customerName}*! Tagihan #*${orderId}* senilai *${formatRupiah(uniqueTotal)}* sudah *LUNAS*.\nAI sedang memeriksa Gudang ChaizStore untuk mengirim pesanan Kakak... ⚡`
    });

    const latestTrx = getTransactionById(orderId) || newTrx;
    const fulfilled = await fulfillPaidOrderFromGudang(latestTrx, {
      renderInvoiceReceiptPngBuffer: bridge.renderInvoiceReceiptPngBuffer,
      ioRef: bridge.ioRef
    });

    if (fulfilled.mode === 'instant') {
      // 1. Kirim data akun/password terlebih dahulu ke WA
      await bridge.sendWaMessage(dmJid, {
        text: fulfilled.accountMessage || fulfilled.fallbackMessage
      });
      await new Promise((r) => setTimeout(r, 600));
      // 2. Menyusul kirim Foto Surat Nota (hanya Gmail & No. HP pelanggan, tanpa akun)
      if (fulfilled.notaBuffer) {
        await bridge.sendWaMessage(dmJid, {
          image: fulfilled.notaBuffer,
          mimetype: 'image/png',
          fileName: `Surat_Nota_${orderId}.png`,
          caption: fulfilled.notaCaption
        });
      }
    } else {
      await bridge.sendWaMessage(dmJid, {
        text: `📦 *PESANAN DIPROSES ADMIN (MANUAL)*\nPembayaran #*${orderId}* (*${productInfo.name} - ${durationObj.name}*) sudah *LUNAS*.\nKarena produk ini menggunakan metode *Proses Manual*, pesanan Kakak sudah langsung masuk ke dashboard Admin ChaizStore! Admin akan segera memproses dan mengirim akun + Foto Surat Nota ke WhatsApp ini ya Kak 🙏⏳`
      });
    }

    bridge.recordBotActivityLog?.({
      id: `ai_trx_${Date.now()}`,
      orderId,
      customerName: newTrx.customerName,
      phone: displayPhone,
      message: `AI Order ${fulfilled.mode === 'instant' ? 'Instant (Nota+Akun)' : 'Manual Admin'} Lunas`,
      triggerSource: 'ai_bot_order',
      hasReceiptImage: fulfilled.mode === 'instant',
      status: 'sent'
    });

    session.stage = 'post_delivery';
    session.activeOrderId = null;
    session.activePaymentId = null;
    session.qrisMessageKey = null;
    session.selectedProductId = null;
    session.selectedDurationName = null;
    session.qty = 1;
    session.customerEmail = '';
    session.followupSentForTurnAtMs = 0;
    session.history = session.history.slice(-2);
    session.lastBotAtMs = Date.now();

    await bridge.sendWaMessage(dmJid, {
      text: `Pesanan Kakak sudah beres ya! 😊✨ Apakah ada lagi yang bisa aku bantu?`
    });
  };

  const handlePaymentExpired = async (reasonText = 'Waktu pembayaran QRIS telah habis') => {
    stopWatcher();
    if (session.qrisMessageKey && bridge.deleteWaMessage) {
      await bridge.deleteWaMessage(dmJid, session.qrisMessageKey).catch(() => {});
    }
    session.qrisMessageKey = null;
    session.stage = 'idle';
    session.activeOrderId = null;
    session.activePaymentId = null;

    const cancelledTrx = {
      ...(getTransactionById(orderId) || newTrx),
      status: 'cancelled',
      paymentStatus: 'Kedaluwarsa',
      adminNote: reasonText,
      updatedAt: new Date().toISOString()
    };
    await persistTransactionToCloudAndSocket(cancelledTrx, { ioRef: bridge.ioRef });
    await bridge.sendWaMessage(dmJid, {
      text: `⏳ *${reasonText}* untuk pesanan #*${orderId}*.\nFoto QRIS sudah dibersihkan ya Kak. Kalau masih mau order *${productInfo.name}*, tinggal ketik namanya lagi! 😊`
    });
  };

  const pollOnce = async () => {
    try {
      if (Date.now() >= expiresAtMs) {
        await handlePaymentExpired(`Batas waktu pembayaran QRIS ${expiryMinutes} menit berakhir`);
        return;
      }
      const checker = bridge.checkQrisStatus || checkServerJansPaymentStatus;
      const st = await checker(gwRes.paymentId);
      if (st?.paid) {
        await handlePaymentSuccess();
      } else if (st?.expired || st?.cancelled) {
        await handlePaymentExpired('Tagihan QRIS dibatalkan / kedaluwarsa di gateway');
      }
    } catch (pollErr) {
      console.error('❌ [WA AI PAY POLL ERR]:', pollErr?.message || pollErr);
    }
  };

  const intervalTimer = setInterval(() => {
    pollOnce().catch(() => {});
  }, pollMs);

  activePaymentWatchers.set(orderId, {
    timer: intervalTimer,
    pollNow: pollOnce,
    cancel: () => handlePaymentExpired('Pesanan dibatalkan oleh pelanggan')
  });

  return {
    status: 'waiting_payment',
    orderId,
    paymentId: gwRes.paymentId,
    amount: uniqueTotal
  };
}

function isBotOwnAiOutputText(text = '') {
  const s = String(text || '').trim();
  if (!s) return false;
  return (
    s.includes('Cek Gudang ChaizStore:') ||
    s.includes('Ini *ChaizStore Service*') ||
    s.includes('QRIS PAYMENT GATEWAY CHAIZSTORE') ||
    s.includes('PEMBAYARAN SUKSES DITERIMA') ||
    s.includes('PESANAN DIPROSES ADMIN') ||
    s.includes('Demi menjaga privasi data akun pribadi') ||
    s.includes('Permisi Kak *') ||
    s.includes('Pesanan Kakak sudah beres ya!') ||
    s.includes('NOTA PESANAN CHAIZSTORE') ||
    s.includes('DATA AKUN & AKSES') ||
    s.includes('Garansi Resmi ChaizStore (100%)')
  );
}

/**
 * Handler utama AI Bot untuk Grup WhatsApp maupun Chat Pribadi (DM).
 */
export async function handleAiIncomingMessage({
  msg,
  incomingText = '',
  remoteJid = '',
  senderPhoneJid = '',
  isGroup = false,
  isPrivate = false,
  isSelfChat = false,
  isReplyToBot = false,
  isMentioningBot = false,
  mediaPart = null,
  hasMediaAttachment = false,
  bridge
}) {
  if (!aiConfig.enabled) return { handled: false, reason: 'ai_disabled' };
  if (!isSelfChat && aiConfig.scope === 'group' && !isGroup) {
    return { handled: false, reason: 'scope_mismatch' };
  }
  if (!isSelfChat && aiConfig.scope === 'private' && !isPrivate) {
    return { handled: false, reason: 'scope_mismatch' };
  }

  const rawTextTrim = String(incomingText || '').trim();
  const hasMedia = Boolean(hasMediaAttachment || (mediaPart?.dataBase64 && mediaPart?.mimeType));
  const text =
    rawTextTrim ||
    (hasMedia
      ? 'Pelanggan mengirim foto atau video. Lihat isi foto/video tersebut lalu bantu/tanggapi dengan ramah dan jelas sesuai layanan ChaizStore.'
      : '');
  if (!text) return { handled: false, reason: 'empty_text' };
  if (rawTextTrim && isBotOwnAiOutputText(rawTextTrim)) {
    return { handled: false, reason: 'skip_bot_own_output' };
  }

  const catalog = await getFreshCatalogForBot();
  const participantAlt = String(msg?.key?.participantAlt || '').trim();
  const remoteAlt = String(msg?.key?.remoteJidAlt || '').trim();
  const participantRaw = String(msg?.key?.participant || '').trim();
  const resolvedPhoneJid =
    (senderPhoneJid && senderPhoneJid.endsWith('@s.whatsapp.net') ? senderPhoneJid : '') ||
    (isGroup
      ? participantAlt.endsWith('@s.whatsapp.net')
        ? participantAlt
        : ''
      : remoteAlt.endsWith('@s.whatsapp.net')
      ? remoteAlt
      : remoteJid.endsWith('@s.whatsapp.net')
      ? remoteJid
      : '');
  const senderDmJid = isGroup
    ? resolvedPhoneJid || participantRaw
    : resolvedPhoneJid || remoteJid;
  const sessionKey = isGroup ? `group:${remoteJid}:${resolvedPhoneJid || participantRaw}` : `dm:${senderDmJid}`;
  const session = getOrCreateSession(sessionKey, {
    isGroup,
    chatJid: remoteJid,
    senderJid: senderDmJid,
    customerName: String(msg?.pushName || '').trim() || 'Kak'
  });
  session.chatJid = remoteJid;
  if (resolvedPhoneJid) {
    session.senderPhoneJid = resolvedPhoneJid;
  }

  // Izinkan pesan dari nomor sendiri pada Self-Chat, Grup (pesan toko), atau tes singkat DM
  // sambil menjaga agar balasan manual Admin yang panjang di DM pembeli tidak dibajak AI.
  let cleanText = text;
  if (msg?.key?.fromMe) {
    if (/^[!/]ai\b/i.test(text)) {
      cleanText = text.replace(/^[!/]ai\b/i, '').trim();
      if (!cleanText) return { handled: false, reason: 'empty_ai_cmd' };
    } else if (!isSelfChat && !isGroup) {
      const inActiveFlow = ['awaiting_buy_confirm', 'collecting_duration', 'collecting_identity', 'waiting_qris_payment'].includes(
        session.stage
      );
      const isShortProductOrStockQuery =
        cleanText.length <= 48 &&
        (findMatchingProductsInText(cleanText, catalog).length > 0 ||
          /\b(restock|stok|harga|katalog|mau beli|beli|order|makasih|terima kasih)\b/i.test(cleanText));
      if (!inActiveFlow && !isShortProductOrStockQuery) {
        return { handled: false, reason: 'skip_fromMe_manual_dm' };
      }
    }
  }

  if (isGroup && !shouldGroupMessageEngageAi(rawTextTrim ? cleanText : '', session, catalog, { isReplyToBot, isMentioningBot })) {
    return { handled: false, reason: 'group_non_store_chatter' };
  }

  // Batalkan timer 10 detik sebelumnya jika user baru saja merespons
  clearPendingFollowup(sessionKey);
  session.lastUserMsgAtMs = Date.now();

  // 0a. Tangani ucapan terima kasih / penutupan sopan lebih dulu sebelum checkout atau QRIS apa pun!
  if (
    session.stage !== 'waiting_qris_payment' &&
    isThankYouOrClosingText(cleanText, session.stage === 'post_delivery')
  ) {
    session.stage = 'idle';
    session.selectedProductId = null;
    session.selectedDurationName = null;
    session.customerEmail = '';
    session.qty = 1;
    session.lastBotAtMs = Date.now();
    const closeReply =
      'Sama-sama Kak! 🙏✨ Terima kasih banyak sudah berbelanja dan menghubungi *ChaizStore*. Semoga bermanfaat & awet ya! Kalau butuh bantuan atau mau order lagi, chat kapan saja 😊💚';
    session.history.push({ role: 'user', text: cleanText }, { role: 'model', text: closeReply });
    await bridge.sendWaMessage(remoteJid, { text: closeReply }, { quoted: msg });
    return { handled: true, action: 'thank_you_close', isGroup, modelUsed: 'polite-close' };
  }

  // Jika user sedang dalam mode menunggu pembayaran QRIS di DM
  if (!isGroup && session.stage === 'waiting_qris_payment' && session.activeOrderId) {
    const qLower = cleanText.toLowerCase();
    const watcher = activePaymentWatchers.get(session.activeOrderId);
    if (/\b(batal|cancel|gak jadi|nggak jadi|tidak jadi)\b/i.test(qLower)) {
      if (watcher?.cancel) await watcher.cancel();
      else session.stage = 'idle';
      return { handled: true, action: 'qris_cancelled', modelUsed: 'qris-watcher' };
    }
    if (/\b(sudah|udah|done|cek|paid|bayar|tf)\b/i.test(qLower)) {
      if (watcher?.pollNow) await watcher.pollNow();
      if (session.stage === 'waiting_qris_payment') {
        await bridge.sendWaMessage(
          remoteJid,
          {
            text: `Siap Kak *${session.customerName}*, sistem AI sedang memeriksa status pembayaran QRIS #*${session.activeOrderId}* secara real-time 🔍\nJika sudah terkonfirmasi masuk, foto QRIS otomatis terhapus & pesanan langsung dikirim!`
          },
          { quoted: msg }
        );
      }
      return { handled: true, action: 'qris_manual_recheck', modelUsed: 'qris-watcher' };
    }
  }

  const matchedProducts = findMatchingProductsInText(cleanText, catalog);
  if (matchedProducts[0]) {
    if (session.selectedProductId !== matchedProducts[0].id) {
      session.selectedDurationName = null;
    }
    session.selectedProductId = matchedProducts[0].id;
    if (session.stage === 'post_delivery') {
      session.stage = 'idle';
    }
  }

  // Pre-ekstrak durasi dan email/username sebelum menyusun prompt Gemini
  const preProd = catalog.find((p) => p.id === session.selectedProductId) || matchedProducts[0] || null;
  const preInfo = preProd ? buildProductGudangInfo(preProd) : null;
  let preDurPicked = null;
  let preEmailPicked = '';
  if (preInfo) {
    preDurPicked = resolveDurationVariant(preInfo, cleanText);
    if (preDurPicked) {
      session.selectedDurationName = preDurPicked.name;
    } else if (preInfo.durations.length === 1) {
      session.selectedDurationName = preInfo.durations[0].name;
    }
    preEmailPicked = extractEmailOrUsernameInput(cleanText, preInfo.category === 'topup');
    if (preEmailPicked) session.customerEmail = preEmailPicked;
  }

  // Fast-path DM: hanya untuk konfirmasi pendek / Gmail di tahap checkout (bukan pertanyaan / ucapan terima kasih)
  const isMetaQuestionOrComplaint =
    /[?]/.test(cleanText) ||
    /\b(kamu ai|ai kan|kok kirim|kok qris|kenapa|siapa|makasih|makasi|terima kasih)\b/i.test(cleanText);
  const wantsQuickProceed =
    !isMetaQuestionOrComplaint &&
    cleanText.length <= 36 &&
    /^(lanjut|bayar|gas|skip|oke+|ok|iya+|ya+|mau+|siap|kirim\s*qris|buat\s*qris)\b/i.test(cleanText);
  if (!isGroup && preInfo && session.stage === 'collecting_duration' && preDurPicked && !isMetaQuestionOrComplaint) {
    if (!session.customerEmail) {
      const askEmailTxt = `Sip Kak *${session.customerName}*! Paket *${preInfo.name} (${preDurPicked.name})* — *${formatRupiah(preDurPicked.price)}* dipilih ✅\n\nSilakan kirim *Gmail / Username* Kakak untuk Nota, atau ketik *Lanjut* untuk langsung dibuatkan QRIS Payment Gateway (Estimasi 10 Menit) 💳✨`;
      session.stage = 'collecting_identity';
      session.lastBotAtMs = Date.now();
      session.history.push({ role: 'user', text: cleanText }, { role: 'model', text: askEmailTxt });
      await bridge.sendWaMessage(remoteJid, { text: askEmailTxt }, { quoted: msg });
      return { handled: true, action: 'duration_selected_ask_identity', modelUsed: 'fast-path' };
    }
  }
  if (
    !isGroup &&
    preInfo &&
    session.stage === 'collecting_identity' &&
    session.selectedDurationName &&
    !isMetaQuestionOrComplaint &&
    (preEmailPicked || wantsQuickProceed)
  ) {
    const chosenDur =
      preInfo.durations.find((d) => d.name === session.selectedDurationName) || preInfo.durations[0];
    const qrisResult = await beginQrisPaymentFlow({
      dmJid: remoteJid,
      session,
      productInfo: preInfo,
      durationObj: chosenDur,
      qty: session.qty || 1,
      customerEmail: session.customerEmail || '-',
      bridge
    });
    return { handled: true, action: 'started_qris_payment', modelUsed: 'fast-path', qrisResult };
  }

  const apiKey = resolveEffectiveGeminiKey();
  const focusIds = [
    ...matchedProducts.map((m) => m.id),
    ...(session.selectedProductId ? [session.selectedProductId] : [])
  ];
  const gudangPrompt = buildGudangPromptText(catalog, focusIds);
  const currentProd =
    catalog.find((p) => p.id === session.selectedProductId) || matchedProducts[0] || null;

  const systemPrompt = `Kamu adalah *ChaizStore Service AI*, asisten WhatsApp resmi toko *UMKM JB Chaizstore*.
Tugasmu melayani pertanyaan stok/restock Gudang, harga & durasi produk, serta membantu pelanggan bertransaksi dengan ramah, sopan, singkat, dan akurat.

ATURAN WAJIB:
1. HANYA gunakan data Katalog & Gudang LIVE di bawah. JANGAN PERNAH mengarang harga, durasi, atau jumlah stok.
2. Konteks chat saat ini: ${isGroup ? 'GRUP WHATSAPP' : 'CHAT PRIBADI (DM)'} | Stage: ${session.stage} | Produk fokus: ${currentProd ? currentProd.name : 'belum dipilih'} | Durasi fokus: ${session.selectedDurationName || 'belum dipilih'} | Gmail/User: ${session.customerEmail || 'belum diisi'}.
3. ATURAN PRIVASI MUTLAK: DILARANG transaksi, meminta data akun, mengirim QRIS, atau mengirim akun/password di GRUP WHATSAPP! Jika di GRUP user mau beli / order / bayar produk, set intent="move_to_dm".
4. Jika user baru menanyakan stok/produk (contoh: "gemini pro ada?"), beri info durasi, harga, & sisa stok Gudang dengan jelas SAJA — JANGAN langsung menanyakan "mau beli?" pada balasan ini karena sistem jeda 10 detik yang otomatis akan menanyakannya; set intent="stock_info" dan shouldSchedule10sFollowup=true. JANGAN langsung menawarkan QRIS di grup.
5. Jika di CHAT PRIBADI (DM) user memilih produk/durasi lalu mau beli, cek apakah durasi sudah jelas & apakah Gmail/Username sudah ada (atau user ketik "lanjut"). Jika semua siap dan stok cukup, set intent="start_qris_payment".
6. Jika baru selesai order ("post_delivery") dan user berkata tidak/cukup/terima kasih/makasih, balas dengan sangat sopan & terima kasih ("thank_you_close").
7. Balas HANYA JSON valid dengan format:
{
  "reply": "string teks balasan WhatsApp Bahasa Indonesia (boleh bold *...*)",
  "intent": "stock_info | stock_list | move_to_dm | select_duration | ask_email | start_qris_payment | cancel | thank_you_close | chat",
  "productId": "id produk atau null",
  "durationName": "nama durasi persis atau null",
  "customerEmail": "email/username yang ditulis user atau null",
  "shouldSchedule10sFollowup": true/false
}

DATA KATALOG & GUDANG LIVE SAAT INI:
${gudangPrompt}`;

  if (bridge.sendPresence) {
    bridge.sendPresence(remoteJid, 'composing').catch(() => {});
  }

  let decision = await callGeminiStructured({
    apiKey,
    systemText: systemPrompt,
    history: session.history,
    userMessage: cleanText,
    mediaPart,
    primaryModel: aiConfig.primaryModel
  });

  if (!decision) {
    decision = buildLocalFallbackDecision({
      text: cleanText,
      isGroup,
      session,
      catalog,
      matchedProducts
    });
  }

  // Deterministic guards against hallucinated intent or Group transaction leaks
  if (decision.productId) {
    const resolvedProd = catalog.find((p) => p.id === decision.productId);
    if (resolvedProd) session.selectedProductId = resolvedProd.id;
  }
  const activeProd = catalog.find((p) => p.id === session.selectedProductId) || matchedProducts[0] || null;
  const activeInfo = activeProd ? buildProductGudangInfo(activeProd) : null;

  if (activeInfo) {
    const durFromAiOrText =
      resolveDurationVariant(activeInfo, decision.durationName || '') ||
      resolveDurationVariant(activeInfo, cleanText);
    if (durFromAiOrText) {
      session.selectedDurationName = durFromAiOrText.name;
    } else if (activeInfo.durations.length === 1) {
      session.selectedDurationName = activeInfo.durations[0].name;
    }
    const emailFromAiOrText =
      extractEmailOrUsernameInput(decision.customerEmail || '', activeInfo.category === 'topup') ||
      extractEmailOrUsernameInput(cleanText, activeInfo.category === 'topup');
    if (emailFromAiOrText) session.customerEmail = emailFromAiOrText;
  }

  let intent = String(decision.intent || 'chat');
  // Hard guard: NEVER run QRIS / DM-only checkout inside a Group
  if (isGroup && ['start_qris_payment', 'ask_email'].includes(intent)) {
    intent = 'move_to_dm';
  }
  // If in DM & already confirming identity/duration and user wants to proceed -> trigger QRIS
  if (
    !isGroup &&
    (session.stage === 'collecting_identity' || session.stage === 'collecting_duration') &&
    session.selectedDurationName &&
    !isMetaQuestionOrComplaint &&
    (preEmailPicked || wantsQuickProceed) &&
    intent !== 'cancel' &&
    intent !== 'thank_you_close'
  ) {
    intent = 'start_qris_payment';
  }
  // Hard guard against unintended duplicate / post-delivery / question QRIS sends
  const hasExplicitBuyVerb =
    !isMetaQuestionOrComplaint &&
    /\b(mau\s*beli|mau\s*order|beli|order|pesan|checkout|lanjut|buat\s*qris)\b/i.test(cleanText);
  if (intent === 'start_qris_payment') {
    if (
      isMetaQuestionOrComplaint ||
      isThankYouOrClosingText(cleanText, session.stage === 'post_delivery') ||
      session.stage === 'waiting_qris_payment' ||
      session.stage === 'post_delivery' ||
      (session.stage === 'idle' && !hasExplicitBuyVerb && !preEmailPicked)
    ) {
      intent = 'chat';
      if (session.stage === 'waiting_qris_payment' && session.activeOrderId && /\b(qris|kirim)\b/i.test(cleanText)) {
        decision.reply = `QRIS #*${session.activeOrderId}* sudah dikirim sebelumnya dan masih menunggu pembayaran ya Kak 😊 Jika ingin membatalkan tagihan tersebut, ketik *Batal*, atau ketik *Cek* kalau sudah transfer.`;
      }
    }
  }
  // If in group and user clearly agrees after 10s followup ("ya", "mau", "mau beli") -> move to DM
  if (
    isGroup &&
    session.stage === 'awaiting_buy_confirm' &&
    /^(ya+|iya+|iy|mau+|mau\s*beli|beli|order|gas+|lanjut|pay)\b/i.test(cleanText)
  ) {
    intent = 'move_to_dm';
  }

  session.history.push({ role: 'user', text: cleanText });

  // CASE A: Pindah otomatis dari Grup ke Chat Pribadi (DM)
  if (isGroup && intent === 'move_to_dm') {
    if (!senderDmJid || senderDmJid.endsWith('@g.us')) {
      const groupNotice = `Baik Kak *${session.customerName}*! Demi privasi akun & transaksi pribadi, silakan chat langsung ke nomor Bot ini ya agar *ChaizStore Service* bisa memproses pesanan dengan aman 🔒✨`;
      await bridge.sendWaMessage(remoteJid, { text: groupNotice }, { quoted: msg });
      return { handled: true, action: 'group_dm_fallback' };
    }

    const dmSession = getOrCreateSession(`dm:${senderDmJid}`, {
      isGroup: false,
      chatJid: senderDmJid,
      senderJid: senderDmJid,
      customerName: session.customerName
    });
    if (session.senderPhoneJid) {
      dmSession.senderPhoneJid = session.senderPhoneJid;
    }
    dmSession.selectedProductId = activeInfo?.id || session.selectedProductId;
    dmSession.selectedDurationName = session.selectedDurationName;
    dmSession.qty = session.qty || 1;
    dmSession.customerEmail = session.customerEmail || '';

    let dmOpening = '';
    if (activeInfo) {
      const chosenDur =
        dmSession.selectedDurationName &&
        activeInfo.durations.find((d) => d.name === dmSession.selectedDurationName);
      if (chosenDur) {
        dmSession.stage = 'collecting_identity';
        dmOpening = [
          `Hai Kak *${dmSession.customerName}*! Ini *ChaizStore Service* 👋✨`,
          ``,
          `Di sini Kakak lanjut pembelian *${activeInfo.name} (${chosenDur.name})* seharga *${formatRupiah(chosenDur.price)}* (Sisa Gudang: *${chosenDur.availableStock}* • ${activeInfo.isInstantReady ? '⚡ Instant Otomatis' : '👤 Manual Admin'}).`,
          ``,
          `Silakan kirim *Gmail / Username* Kakak untuk pencatatan Nota, atau ketik *Lanjut* untuk langsung dibuatkan QRIS Payment Gateway ya 💳`
        ].join('\n');
      } else {
        dmSession.stage = 'collecting_duration';
        dmOpening = [
          `Hai Kak *${dmSession.customerName}*! Ini *ChaizStore Service* 👋✨`,
          ``,
          `Di sini Kakak mau beli *${activeInfo.name}* ya! Berikut paket yang tersedia:`,
          ...activeInfo.durations.map(
            (d, i) => `${i + 1}. *${d.name}* — *${formatRupiah(d.price)}* (${d.outOfStock ? 'Habis' : `Sisa ${d.availableStock}`})`
          ),
          ``,
          `Silakan balas nomor/nama paket yang dipilih ya Kak! 😊`
        ].join('\n');
      }
    } else {
      dmSession.stage = 'collecting_duration';
      dmOpening = `Hai Kak *${dmSession.customerName}*! Ini *ChaizStore Service* 👋✨\nDi sini untuk transaksi aman secara pribadi! Kakak mau beli produk apa nih? (contoh: *Gemini Pro*, *Canva Pro*, atau *CapCut Pro*)`;
    }

    try {
      await bridge.sendWaMessage(senderDmJid, { text: dmOpening });
      dmSession.lastBotAtMs = Date.now();
      dmSession.history.push({ role: 'model', text: dmOpening });

      const groupReply = `Siap Kak *${session.customerName}*! Demi menjaga privasi data akun pribadi, transaksi *dilarang di grup*. *ChaizStore Service* sudah chat pribadi ke Kakak ya — silakan cek DM sekarang! 🔒✨`;
      await bridge.sendWaMessage(remoteJid, { text: groupReply }, { quoted: msg });
      session.stage = 'idle';
      return {
        handled: true,
        action: 'moved_to_dm',
        dmJid: senderDmJid,
        modelUsed: decision.modelUsed || 'local-fallback'
      };
    } catch (_) {
      const dmFallback = `Halo Kak *${session.customerName}*, sistem keamanan melarang transaksi di grup. Tolong chat ke pesan pribadi Bot ini dulu ya dengan mengetik nama produk yang ingin dibeli 🙏🔒`;
      await bridge.sendWaMessage(remoteJid, { text: dmFallback }, { quoted: msg });
      return { handled: true, action: 'group_dm_blocked_fallback' };
    }
  }

  // CASE B: Transaksi QRIS Payment Gateway di DM
  if (!isGroup && intent === 'start_qris_payment' && activeInfo) {
    const durObj =
      (session.selectedDurationName &&
        activeInfo.durations.find((d) => d.name === session.selectedDurationName)) ||
      activeInfo.durations[0];
    if (activeInfo.durations.length > 1 && !session.selectedDurationName) {
      const askDurTxt = `${formatStockSummaryReply(activeInfo)}\n\nKakak pilih paket nomor berapa dulu ya sebelum aku buatkan QRIS? 😊`;
      await bridge.sendWaMessage(remoteJid, { text: askDurTxt }, { quoted: msg });
      session.stage = 'collecting_duration';
      session.lastBotAtMs = Date.now();
      session.history.push({ role: 'model', text: askDurTxt });
      return { handled: true, action: 'ask_duration_before_qris' };
    }

    const qrisResult = await beginQrisPaymentFlow({
      dmJid: remoteJid,
      session,
      productInfo: activeInfo,
      durationObj: durObj,
      qty: session.qty || 1,
      customerEmail: session.customerEmail || '-',
      bridge
    });
    return {
      handled: true,
      action: 'started_qris_payment',
      modelUsed: decision.modelUsed || 'local-fallback',
      qrisResult
    };
  }

  // CASE C: Penutupan sopan, sinkronisasi state checkout & deteksi tanya produk untuk timer 10 detik
  const isProductInquiryTurn =
    Boolean(activeInfo && matchedProducts[0]) &&
    !['move_to_dm', 'start_qris_payment', 'cancel', 'thank_you_close', 'select_duration', 'ask_email'].includes(intent);

  if (intent === 'thank_you_close' || intent === 'cancel') {
    session.stage = 'idle';
    session.selectedProductId = null;
    session.selectedDurationName = null;
    session.customerEmail = '';
    session.qty = 1;
  } else if (!isGroup && intent === 'ask_email' && activeInfo) {
    session.stage = 'collecting_identity';
  } else if (!isGroup && intent === 'select_duration' && activeInfo) {
    session.stage = activeInfo.durations.length <= 1 ? 'collecting_identity' : 'collecting_duration';
  } else if ((intent === 'stock_info' || isProductInquiryTurn) && activeInfo) {
    session.stage = 'awaiting_buy_confirm';
  }

  const finalReply = String(decision.reply || '').trim();
  if (finalReply) {
    session.lastBotAtMs = Date.now();
    session.history.push({ role: 'model', text: finalReply });
    await bridge.sendWaMessage(remoteJid, { text: finalReply }, { quoted: msg });
  }

  // Jadwalkan 10 detik tanya "Mau beli?" jika user menanyakan produk/stok
  if (
    session.stage === 'awaiting_buy_confirm' &&
    activeInfo &&
    (isProductInquiryTurn || decision.shouldSchedule10sFollowup !== false)
  ) {
    scheduleTenSecondFollowup(session, msg, bridge);
  }

  return {
    handled: true,
    action: intent,
    isGroup,
    productId: activeInfo?.id || null,
    modelUsed: decision.modelUsed || 'local-fallback'
  };
}

export async function runAiPreviewReply(testMessage = '') {
  const catalog = await getFreshCatalogForBot();
  const matched = findMatchingProductsInText(testMessage, catalog);
  const focusIds = matched.map((m) => m.id);
  const gudangPrompt = buildGudangPromptText(catalog, focusIds);
  const apiKey = resolveEffectiveGeminiKey();

  const sys = `Kamu adalah *ChaizStore Service AI*, asisten WhatsApp resmi toko UMKM JB Chaizstore.
Jawab singkat, akurat berdasarkan DATA KATALOG & GUDANG LIVE. Balas JSON { "reply": "...", "intent": "...", "productId": "..." }.
DATA KATALOG & GUDANG LIVE:
${gudangPrompt}`;

  const aiRes = await callGeminiStructured({
    apiKey,
    systemText: sys,
    history: [],
    userMessage: testMessage,
    primaryModel: aiConfig.primaryModel
  });

  if (aiRes) return { ...aiRes, usedGemini: true };

  const fallback = buildLocalFallbackDecision({
    text: testMessage,
    isGroup: false,
    session: { stage: 'idle' },
    catalog,
    matchedProducts: matched
  });
  return { ...fallback, modelUsed: 'local-fallback', usedGemini: false };
}

export function hasActiveAiSession(remoteJid = '', senderJid = '', isGroup = false) {
  const key = isGroup ? `group:${remoteJid}:${senderJid}` : `dm:${remoteJid}`;
  const s = sessions.get(key);
  if (!s) return false;
  return ['awaiting_buy_confirm', 'collecting_duration', 'collecting_identity', 'waiting_qris_payment'].includes(
    s.stage
  );
}

export function hasActiveAiCheckoutSession(remoteJid = '', senderJid = '', isGroup = false) {
  const key = isGroup ? `group:${remoteJid}:${senderJid}` : `dm:${remoteJid}`;
  const s = sessions.get(key);
  if (!s) return false;
  return ['collecting_duration', 'collecting_identity', 'waiting_qris_payment'].includes(s.stage);
}

export function clearAllAiRuntimeTimersForTests() {
  for (const t of pendingFollowupTimers.values()) clearTimeout(t);
  pendingFollowupTimers.clear();
  for (const w of activePaymentWatchers.values()) {
    if (w?.timer) clearInterval(w.timer);
  }
  activePaymentWatchers.clear();
  sessions.clear();
}
