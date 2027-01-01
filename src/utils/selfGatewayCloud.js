// ===================================================================
// CHAIZPAY SELF-HOSTED QRIS GATEWAY CLOUD ADAPTER (VERCEL + FIREBASE RTDB)
// Shared by api/gateway/* and api/admin.js without adding extra api/ functions
// ===================================================================

import crypto from 'node:crypto';
import {
  DEFAULT_SELF_GATEWAY_CONFIG,
  sanitizeSelfGatewayConfig,
  validateStaticQrisString,
  buildDynamicQrisString,
  pickAvailableUniquePayableAmount,
  parseNotificationPaymentInfo,
  timingSafeSecretMatch
} from './selfGatewayCore.js';

const FIREBASE_DB_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';

export function sendGatewayJson(res, statusCode, data) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(data);
  }
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

export function handleGatewayCors(req, res) {
  res.setHeader?.('Access-Control-Allow-Credentials', 'true');
  res.setHeader?.('Access-Control-Allow-Origin', '*');
  res.setHeader?.('Access-Control-Allow-Methods', 'GET,OPTIONS,POST,PUT,PATCH');
  res.setHeader?.(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, X-Webhook-Secret'
  );
  if (req.method === 'OPTIONS') {
    if (typeof res.status === 'function') {
      res.status(200).end();
      return true;
    }
    res.writeHead(200);
    res.end();
    return true;
  }
  return false;
}

export function parseGatewayBody(req) {
  return new Promise((resolve) => {
    if (Buffer.isBuffer(req.body)) {
      const raw = req.body.toString('utf8') || '';
      try {
        return resolve(JSON.parse(raw || '{}'));
      } catch {
        const sp = new URLSearchParams(raw);
        return resolve(Object.fromEntries(sp.entries()));
      }
    }
    if (req.body && typeof req.body === 'object') {
      return resolve(req.body);
    }
    if (typeof req.body === 'string') {
      try {
        return resolve(JSON.parse(req.body));
      } catch {
        const sp = new URLSearchParams(req.body);
        return resolve(Object.fromEntries(sp.entries()));
      }
    }
    if (req.readableEnded) return resolve({});
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'));
      } catch {
        try {
          const sp = new URLSearchParams(data || '');
          resolve(Object.fromEntries(sp.entries()));
        } catch {
          resolve({});
        }
      }
    });
  });
}

async function fbGet(path) {
  try {
    const res = await fetch(`${FIREBASE_DB_URL}/${path}.json?ts=${Date.now()}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

async function fbPut(path, method, payload) {
  const res = await fetch(`${FIREBASE_DB_URL}/${path}.json`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5500)
  });
  return res.ok;
}

export async function getCloudSelfGatewayConfig({ includeSecret = true } = {}) {
  const stored = await fbGet('chaiz_gateway_config');
  const envSecret = String(process.env.SELF_GATEWAY_WEBHOOK_SECRET || '').trim();
  const merged = {
    ...DEFAULT_SELF_GATEWAY_CONFIG,
    ...(stored && typeof stored === 'object' ? stored : {}),
    ...(envSecret ? { webhookSecret: envSecret } : {})
  };
  return sanitizeSelfGatewayConfig(merged, DEFAULT_SELF_GATEWAY_CONFIG, { includeSecret });
}

export async function saveCloudSelfGatewayConfig(updates = {}) {
  const current = await getCloudSelfGatewayConfig({ includeSecret: true });
  const incoming = updates && typeof updates === 'object' ? { ...updates } : {};

  if (incoming.staticQris !== undefined && String(incoming.staticQris || '').trim()) {
    const check = validateStaticQrisString(incoming.staticQris);
    if (!check.valid) {
      return { success: false, error: check.error || 'Format QRIS tidak valid.' };
    }
  }

  if (incoming.regenerateSecret) {
    incoming.webhookSecret = `chz_gw_${crypto.randomBytes(14).toString('hex')}`;
    delete incoming.regenerateSecret;
  }

  const next = sanitizeSelfGatewayConfig(
    { ...incoming, updatedAt: new Date().toISOString() },
    current,
    { includeSecret: true }
  );

  const ok = await fbPut('chaiz_gateway_config', 'PUT', next);
  if (!ok) {
    return { success: false, error: 'Gagal menyimpan konfigurasi Gateway ke Firebase Cloud.' };
  }
  return { success: true, config: next };
}

function normalizeCloudSession(row) {
  if (!row || typeof row !== 'object') return null;
  const nowMs = Date.now();
  const expiresAtMs = Number(row.expiresAtMs) || Date.parse(row.expiresAt || '') || 0;
  const isExpiredStatus =
    row.status === 'expired' ||
    (row.status === 'pending' && expiresAtMs > 0 && expiresAtMs <= nowMs);
  const status = row.status === 'paid' ? 'paid' : isExpiredStatus ? 'expired' : (row.status || 'pending');
  return {
    ...row,
    payableAmount: Number(row.payableAmount ?? row.amount) || 0,
    amount: Number(row.payableAmount ?? row.amount) || 0,
    requestedAmount: Number(row.requestedAmount) || 0,
    creditAmount: Number(row.creditAmount) || 0,
    uniqueCode: Number(row.uniqueCode) || 0,
    expiresAtMs,
    status,
    paid: status === 'paid',
    expired: status === 'expired',
    cancelled: status === 'cancelled'
  };
}

export async function listCloudSelfGatewaySessions(limit = 50) {
  const raw = await fbGet('gateway_payments');
  const list = raw ? Object.values(raw).filter(Boolean).map(normalizeCloudSession) : [];
  list.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
  return list.slice(0, Math.max(1, Math.min(200, Number(limit) || 50)));
}

export async function listCloudSelfGatewayWebhookLogs(limit = 40) {
  const raw = await fbGet('gateway_webhook_logs');
  const list = raw ? Object.values(raw).filter(Boolean) : [];
  list.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
  return list.slice(0, Math.max(1, Math.min(100, Number(limit) || 40)));
}

export async function createCloudSelfGatewaySession({
  orderId,
  amount,
  creditAmount = null,
  note = '',
  customerName = '',
  customerEmail = '',
  orderType = 'order',
  meta = null
} = {}) {
  const cfg = await getCloudSelfGatewayConfig({ includeSecret: true });
  const cleanRequested = Math.max(1, Math.round(Number(amount) || 1));
  const cleanCredit = Math.max(1, Math.round(Number(creditAmount ?? cleanRequested) || cleanRequested));

  const nowMs = Date.now();
  const timeoutMinutes = Math.max(3, Math.min(60, Number(cfg.sessionTimeoutMinutes) || 6));
  const timeoutMs = timeoutMinutes * 60 * 1000;
  const expiresAtMs = nowMs + timeoutMs;
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(expiresAtMs).toISOString();

  const existing = await listCloudSelfGatewaySessions(150);
  const activeAmounts = existing
    .filter((s) => s.status === 'pending' && s.expiresAtMs > nowMs)
    .map((s) => s.payableAmount);

  const minCode = orderType === 'topup' ? Math.max(101, Number(cfg.uniqueCodeMin) || 1) : (Number(cfg.uniqueCodeMin) || 1);
  const maxCode = Math.max(minCode + 50, Number(cfg.uniqueCodeMax) || 299);

  const { uniqueCode, payableAmount } = pickAvailableUniquePayableAmount({
    baseAmount: cleanRequested,
    activePendingAmounts: activeAmounts,
    minCode,
    maxCode
  });

  const qrString = buildDynamicQrisString(cfg.staticQris, payableAmount);
  const paymentId = `CHZGW-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const session = {
    paymentId,
    orderId: String(orderId || paymentId),
    provider: 'ChaizPay Self-QRIS',
    mode: 'self_qris',
    requestedAmount: cleanRequested,
    creditAmount: cleanCredit,
    uniqueCode,
    payableAmount,
    amount: payableAmount,
    status: 'pending',
    paid: false,
    expired: false,
    cancelled: false,
    qrString,
    note: String(note || ''),
    customerName: String(customerName || ''),
    customerEmail: String(customerEmail || ''),
    orderType: String(orderType || 'order'),
    meta: meta || null,
    paidSource: '',
    matchedNotificationText: '',
    matchedChannel: '',
    expiresAt,
    expiresAtMs,
    paidAt: '',
    createdAt: nowIso,
    updatedAt: nowIso
  };

  await fbPut(`gateway_payments/${encodeURIComponent(paymentId)}`, 'PUT', session);
  return {
    session,
    config: sanitizeSelfGatewayConfig(cfg, cfg, { includeSecret: false }),
    timeoutSeconds: Math.round(timeoutMs / 1000)
  };
}

export async function getCloudSelfGatewaySession(paymentId) {
  const cleanId = String(paymentId || '').trim();
  if (!cleanId) return null;
  const row = await fbGet(`gateway_payments/${encodeURIComponent(cleanId)}`);
  return normalizeCloudSession(row);
}

export async function confirmCloudSelfGatewaySession({
  paymentId,
  paidSource = 'admin_manual',
  matchedNotificationText = '',
  matchedChannel = 'Admin Manual'
} = {}) {
  const cleanId = String(paymentId || '').trim();
  if (!cleanId) return { success: false, error: 'paymentId wajib diisi.' };
  const existing = await getCloudSelfGatewaySession(cleanId);
  if (!existing) return { success: false, error: 'Sesi QRIS tidak ditemukan.' };
  if (existing.status === 'paid') {
    return { success: true, alreadyPaid: true, payment: existing };
  }

  const nowIso = new Date().toISOString();
  const patch = {
    status: 'paid',
    paid: true,
    expired: false,
    paidAt: nowIso,
    updatedAt: nowIso,
    paidSource: String(paidSource || 'admin_manual'),
    matchedNotificationText: String(matchedNotificationText || ''),
    matchedChannel: String(matchedChannel || 'Admin Manual')
  };
  await fbPut(`gateway_payments/${encodeURIComponent(cleanId)}`, 'PATCH', patch);
  return { success: true, alreadyPaid: false, payment: { ...existing, ...patch } };
}

async function recordCloudWebhookLog(log) {
  const id = `GWLOG-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const payload = {
    id,
    channel: String(log.channel || '').slice(0, 64),
    parsedAmount: Math.round(Number(log.parsedAmount) || 0),
    rawText: String(log.rawText || '').slice(0, 600),
    matchedPaymentId: String(log.matchedPaymentId || ''),
    matchedOrderId: String(log.matchedOrderId || ''),
    outcome: String(log.outcome || ''),
    sourceIp: String(log.sourceIp || '').slice(0, 64),
    createdAt: new Date().toISOString()
  };
  await fbPut(`gateway_webhook_logs/${encodeURIComponent(id)}`, 'PUT', payload).catch(() => {});
  return id;
}

export async function processCloudSelfGatewayWebhook({
  secret = '',
  amount = null,
  text = '',
  message = '',
  title = '',
  body = '',
  appName = '',
  packageName = '',
  paymentId = '',
  ref = '',
  sourceIp = '',
  dryRun = false
} = {}) {
  const cfg = await getCloudSelfGatewayConfig({ includeSecret: true });
  if (!dryRun && !timingSafeSecretMatch(secret, cfg.webhookSecret)) {
    await recordCloudWebhookLog({
      channel: appName || 'Unknown',
      parsedAmount: Number(amount) || 0,
      rawText: [title, body, text, message].filter(Boolean).join(' '),
      outcome: 'unauthorized',
      sourceIp
    });
    return { success: false, statusCode: 401, error: 'Webhook secret tidak valid.' };
  }

  const parsed = parseNotificationPaymentInfo({ amount, text, message, title, body, appName, packageName });
  if (parsed.isOutgoing) {
    if (!dryRun) {
      await recordCloudWebhookLog({
        channel: parsed.channel,
        parsedAmount: 0,
        rawText: parsed.rawText,
        outcome: 'outgoing_ignored',
        sourceIp
      });
    }
    return { success: true, statusCode: 200, matched: false, ignored: true, parsed, message: 'Notifikasi transfer keluar diabaikan.' };
  }

  const allSessions = await listCloudSelfGatewaySessions(150);
  const nowMs = Date.now();
  const graceWindowMs = 30 * 60 * 1000;
  let candidate = null;

  const cleanPid = String(paymentId || '').trim();
  const cleanRef = String(ref || '').trim();
  if (cleanPid) {
    candidate = allSessions.find((s) => s.paymentId === cleanPid && (s.status === 'pending' || s.status === 'expired')) || null;
  } else if (cleanRef) {
    candidate = allSessions.find((s) => s.orderId === cleanRef && (s.status === 'pending' || s.status === 'expired')) || null;
  }

  if (!candidate && parsed.amounts.length > 0) {
    const amtSet = new Set(parsed.amounts);
    candidate =
      allSessions.find((s) => amtSet.has(s.payableAmount) && s.status === 'pending' && s.expiresAtMs > nowMs) ||
      allSessions.find(
        (s) => amtSet.has(s.payableAmount) && (s.status === 'pending' || s.status === 'expired') && s.expiresAtMs > nowMs - graceWindowMs
      ) ||
      null;
  }

  if (dryRun) {
    return {
      success: true,
      statusCode: 200,
      dryRun: true,
      matched: Boolean(candidate),
      parsed,
      payment: candidate,
      message: candidate
        ? `Cocok dengan sesi ${candidate.paymentId} (Rp ${candidate.payableAmount.toLocaleString('id-ID')})`
        : parsed.amount > 0
        ? `Nominal Rp ${parsed.amount.toLocaleString('id-ID')} terbaca dari teks (${parsed.channel}), namun belum ada tagihan pending dengan nominal tersebut.`
        : 'Nominal Rupiah tidak ditemukan pada teks notifikasi.'
    };
  }

  if (!candidate) {
    await recordCloudWebhookLog({
      channel: parsed.channel,
      parsedAmount: parsed.amount,
      rawText: parsed.rawText,
      outcome: parsed.amount > 0 ? 'no_pending_match' : 'bad_payload',
      sourceIp
    });
    return {
      success: true,
      statusCode: 200,
      matched: false,
      parsed,
      message: parsed.amount > 0
        ? `Nominal Rp ${parsed.amount.toLocaleString('id-ID')} tercatat di log, tidak ada sesi pending yang cocok.`
        : 'Teks tidak mengandung nominal rupiah yang valid.'
    };
  }

  const confirmed = await confirmCloudSelfGatewaySession({
    paymentId: candidate.paymentId,
    paidSource: 'android_webhook',
    matchedNotificationText: parsed.rawText,
    matchedChannel: parsed.channel
  });

  await recordCloudWebhookLog({
    channel: parsed.channel,
    parsedAmount: candidate.payableAmount,
    rawText: parsed.rawText,
    matchedPaymentId: candidate.paymentId,
    matchedOrderId: candidate.orderId,
    outcome: 'matched',
    sourceIp
  });

  return {
    success: true,
    statusCode: 200,
    matched: true,
    payment: confirmed.payment,
    parsed
  };
}
