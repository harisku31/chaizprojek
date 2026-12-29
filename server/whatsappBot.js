// ===================================================================
// CHAIZSTORE 24/7 WHATSAPP MULTI-DEVICE BOT ENGINE (@whiskeysockets/baileys)
// Maintains persistent WA WebSocket connection, generates real scannable QR codes,
// syncs state & outbox via Firebase Cloud Relay + Express/Socket.io Server.
// ===================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { Resvg } from '@resvg/resvg-js';
import { normalizeIndonesianWaPhone } from '../src/utils/format.js';
import { buildInvoiceReceiptMeta, buildInvoiceReceiptSvg } from '../src/utils/invoiceReceipt.js';

let cachedLogoDataUrl = null;

function getStoreLogoDataUrl() {
  if (cachedLogoDataUrl !== null) return cachedLogoDataUrl;
  const candidates = [
    path.join(__dirname, '..', 'public', 'chaizz.png'),
    path.join(__dirname, '..', 'chaizz.png'),
    path.join(__dirname, '..', 'dist', 'chaizz.png')
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const buf = fs.readFileSync(candidate);
        cachedLogoDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
        return cachedLogoDataUrl;
      }
    } catch (_) {}
  }
  cachedLogoDataUrl = '';
  return '';
}

function sanitizeReceiptMeta(rawMeta = null, fallback = {}) {
  if (!rawMeta || typeof rawMeta !== 'object') return null;
  const clip = (v, max = 240) => String(v === null || v === undefined ? '' : v).trim().slice(0, max);
  const orderId = clip(rawMeta.orderId || fallback.orderId, 80);
  if (!orderId && !rawMeta.productName) return null;
  return {
    storeName: clip(rawMeta.storeName || 'UMKM JB Chaizstore', 80) || 'UMKM JB Chaizstore',
    orderId: orderId || '-',
    customerName: clip(rawMeta.customerName || fallback.customerName || 'Pelanggan ChaizStore', 120),
    productName: clip(rawMeta.productName || 'Produk Digital', 160),
    usernameLabel: clip(rawMeta.usernameLabel || 'Username', 48),
    customerUsername: clip(rawMeta.customerUsername, 120),
    customerEmail: clip(rawMeta.customerEmail, 160),
    customerPhone: clip(rawMeta.customerPhone || fallback.phone, 40),
    duration: clip(rawMeta.duration, 80),
    warranty: clip(rawMeta.warranty, 120),
    totalFormatted: clip(rawMeta.totalFormatted, 60),
    dateFormatted: clip(rawMeta.dateFormatted, 80)
  };
}

/**
 * Merender Surat Nota Resmi UMKM JB Chaizstore menjadi Buffer PNG resolusi tinggi.
 */
export function renderInvoiceReceiptPngBuffer(receiptMeta = {}) {
  const normalizedMeta = buildInvoiceReceiptMeta(
    {
      id: receiptMeta.orderId,
      customerName: receiptMeta.customerName,
      productName: receiptMeta.productName,
      customerUsername: receiptMeta.customerUsername,
      customerEmail: receiptMeta.customerEmail,
      customerPhone: receiptMeta.customerPhone,
      productDuration: receiptMeta.duration,
      warrantyPeriod: receiptMeta.warranty
    },
    receiptMeta
  );
  const svg = buildInvoiceReceiptSvg(normalizedMeta, getStoreLogoDataUrl());
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: 'Segoe UI'
    }
  });
  return Buffer.from(resvg.render().asPng());
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AUTH_DIR = path.join(__dirname, 'data', 'wa_bot_auth');
const FIREBASE_DB_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';
const WA_STATE_PATH = 'chaiz_wa_bot/state';
const WA_COMMAND_PATH = 'chaiz_wa_bot/command';
const WA_OUTBOX_PATH = 'chaiz_wa_bot/outbox';

const SILENT_LOGGER = {
  level: 'silent',
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {},
  child() {
    return this;
  }
};

let ioRef = null;
let waSock = null;
let reconnectTimer = null;
let heartbeatTimer = null;
let isStartingSocket = false;
let isSseConnected = false;
let consecutiveQrTimeouts = 0;
let lastHandledCommandId = '';
const processedOutboxIds = new Set();

let botState = {
  status: 'offline', // 'offline' | 'connecting' | 'waiting_qr' | 'connected' | 'logged_out' | 'error'
  botName: 'ChaizStore Official Bot',
  botPhone: '',
  connectedJid: '',
  connectedNumber: '',
  qrDataUrl: '',
  qrUpdatedAt: null,
  connectedAt: null,
  lastHeartbeatAt: null,
  active24h: false,
  shouldStayActive: false,
  sentCount: 0,
  errorMessage: ''
};

let recentOutboxLogs = [];

async function fbRequest(fbPath, method = 'GET', data = undefined, query = '') {
  const [rawPath, inlineQuery] = String(fbPath || '').split('?');
  const clean = rawPath.replace(/^\/+|\/+$/g, '');
  const qs = String(query || inlineQuery || '').replace(/^\?+/, '').trim();
  const targetUrl = qs
    ? `${FIREBASE_DB_URL}/${clean}.json?${qs}`
    : `${FIREBASE_DB_URL}/${clean}.json`;
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000)
  };
  if (data !== undefined && method !== 'GET') {
    opts.body = JSON.stringify(data);
  }
  const res = await fetch(targetUrl, opts);
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

function sanitizeOutboxForState(list) {
  return (Array.isArray(list) ? list : [])
    .filter(Boolean)
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
    .slice(0, 25)
    .map((item) => ({
      id: item.id,
      orderId: item.orderId || '',
      customerName: item.customerName || 'Pelanggan',
      phone: item.phone || '',
      cleanPhone: item.cleanPhone || '',
      message: item.message || '',
      triggerSource: item.triggerSource || 'web_fulfill',
      status: item.status || 'queued',
      hasReceiptImage: Boolean(item.hasReceiptImage || item.receiptMeta),
      createdAt: item.createdAt || '',
      sentAt: item.sentAt || null,
      error: item.error || ''
    }));
}

async function syncStateToCloudAndSocket() {
  botState.lastHeartbeatAt = new Date().toISOString();
  const snapshot = {
    ...botState,
    isWorkerOnline: true
  };
  if (ioRef) {
    ioRef.to('admin-room').emit('wa_bot:status', {
      state: snapshot,
      outbox: recentOutboxLogs
    });
  }
  try {
    await fbRequest(WA_STATE_PATH, 'PUT', snapshot);
  } catch (_) {}
}

function clearAuthDirectory() {
  try {
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    fs.mkdirSync(AUTH_DIR, { recursive: true });
  } catch (_) {}
}

function hasSavedCredentials() {
  try {
    return fs.existsSync(path.join(AUTH_DIR, 'creds.json'));
  } catch {
    return false;
  }
}

async function startBaileysConnection({ resetAuth = false } = {}) {
  if (isStartingSocket) return;
  isStartingSocket = true;

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  try {
    if (waSock) {
      try {
        waSock.ev.removeAllListeners?.('connection.update');
        waSock.ev.removeAllListeners?.('creds.update');
        waSock.end?.(undefined);
      } catch (_) {}
      waSock = null;
    }

    if (resetAuth) {
      clearAuthDirectory();
    } else {
      fs.mkdirSync(AUTH_DIR, { recursive: true });
    }

    botState = {
      ...botState,
      status: 'connecting',
      errorMessage: '',
      active24h: false
    };
    await syncStateToCloudAndSocket();

    const baileys = await import('@whiskeysockets/baileys');
    const makeWASocket = baileys.default || baileys.makeWASocket;
    const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = baileys;

    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let version;
    try {
      const latest = await Promise.race([
        fetchLatestBaileysVersion(),
        new Promise((resolve) => setTimeout(() => resolve(null), 2500))
      ]);
      version = latest?.version;
    } catch (_) {}

    const sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      browser: Browsers.ubuntu('ChaizStoreBot'),
      printQRInTerminal: false,
      logger: SILENT_LOGGER,
      syncFullHistory: false,
      markOnlineOnConnect: true
    });

    waSock = sock;

    sock.ev.on('creds.update', async () => {
      try {
        await saveCreds();
      } catch (_) {}
    });

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update || {};

      if (qr) {
        try {
          const qrDataUrl = await QRCode.toDataURL(qr, {
            width: 320,
            margin: 2,
            color: { dark: '#0f172a', light: '#ffffff' }
          });
          botState = {
            ...botState,
            status: 'waiting_qr',
            qrDataUrl,
            qrUpdatedAt: new Date().toISOString(),
            active24h: false,
            errorMessage: ''
          };
          console.log(`📲 [WA Bot]: QR Code baru siap discan (${botState.botPhone || botState.botName})`);
          await syncStateToCloudAndSocket();
        } catch (qrErr) {
          botState = {
            ...botState,
            status: 'error',
            errorMessage: qrErr?.message || 'Gagal merender QR Code WhatsApp.'
          };
          await syncStateToCloudAndSocket();
        }
      }

      if (connection === 'open') {
        consecutiveQrTimeouts = 0;
        const rawJid = String(sock.user?.id || '');
        const cleanDigits = rawJid.split(':')[0].split('@')[0].replace(/\D/g, '');
        const norm = normalizeIndonesianWaPhone(cleanDigits);
        botState = {
          ...botState,
          status: 'connected',
          connectedJid: rawJid,
          connectedNumber: norm.isValid ? norm.display08 : cleanDigits || botState.botPhone,
          botPhone: botState.botPhone || (norm.isValid ? norm.display08 : cleanDigits),
          qrDataUrl: '',
          qrUpdatedAt: null,
          connectedAt: new Date().toISOString(),
          active24h: true,
          shouldStayActive: true,
          errorMessage: ''
        };
        console.log(`✅ [WA Bot 24 Jam]: Terhubung sebagai ${botState.connectedNumber || rawJid}`);
        await syncStateToCloudAndSocket();
        flushPendingOutboxJobs().catch(() => {});
      }

      if (connection === 'close') {
        const statusCode =
          lastDisconnect?.error?.output?.statusCode ??
          lastDisconnect?.error?.statusCode ??
          0;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;

        waSock = null;
        if (isLoggedOut) {
          consecutiveQrTimeouts = 0;
          clearAuthDirectory();
          botState = {
            ...botState,
            status: 'logged_out',
            active24h: false,
            shouldStayActive: false,
            qrDataUrl: '',
            connectedJid: '',
            connectedNumber: '',
            errorMessage: 'Sesi WhatsApp telah logout dari perangkat HP. Klik Aktifkan lagi untuk scan ulang QR.'
          };
          await syncStateToCloudAndSocket();
          return;
        }

        const isRestartRequired = statusCode === DisconnectReason.restartRequired || statusCode === 515;
        const isNotPairedYet = !hasSavedCredentials() || (!botState.connectedAt && botState.status === 'waiting_qr');

        if (!isRestartRequired && isNotPairedYet) {
          consecutiveQrTimeouts += 1;
          if (consecutiveQrTimeouts >= 8) {
            botState = {
              ...botState,
              status: 'offline',
              active24h: false,
              shouldStayActive: false,
              qrDataUrl: '',
              errorMessage: 'Waktu tunggu scan QR habis. Klik Aktifkan lagi untuk memunculkan QR baru.'
            };
            await syncStateToCloudAndSocket();
            return;
          }
        }

        botState = {
          ...botState,
          status: 'connecting',
          active24h: false
        };
        await syncStateToCloudAndSocket();

        if (botState.shouldStayActive) {
          reconnectTimer = setTimeout(() => {
            startBaileysConnection({ resetAuth: false }).catch(() => {});
          }, isRestartRequired ? 500 : 3500);
        }
      }
    });
  } catch (err) {
    botState = {
      ...botState,
      status: 'error',
      active24h: false,
      errorMessage: err?.message || 'Gagal memulai koneksi Bot WhatsApp.'
    };
    await syncStateToCloudAndSocket();
  } finally {
    isStartingSocket = false;
  }
}

export async function activateWhatsappBot({ botName = '', botPhone = '' } = {}) {
  const cleanName = String(botName || '').trim() || botState.botName || 'ChaizStore Official Bot';
  const norm = normalizeIndonesianWaPhone(botPhone);
  if (!norm.isValid) {
    return {
      success: false,
      error: 'Nomor telepon WhatsApp harus diawali 08 dan terdiri dari 10–15 digit angka (contoh: 081234567890).'
    };
  }

  consecutiveQrTimeouts = 0;
  const sameNumber = botState.botPhone === norm.display08;
  botState = {
    ...botState,
    botName: cleanName,
    botPhone: norm.display08,
    shouldStayActive: true,
    errorMessage: ''
  };

  if (botState.status === 'connected' && sameNumber && waSock) {
    await syncStateToCloudAndSocket();
    return { success: true, state: { ...botState, isWorkerOnline: true } };
  }

  await startBaileysConnection({ resetAuth: !sameNumber || !hasSavedCredentials() });
  return { success: true, state: { ...botState, isWorkerOnline: true } };
}

export async function disconnectWhatsappBot() {
  botState.shouldStayActive = false;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (waSock) {
    try {
      await waSock.logout();
    } catch (_) {
      try { waSock.end?.(undefined); } catch (_2) {}
    }
    waSock = null;
  }
  clearAuthDirectory();
  botState = {
    ...botState,
    status: 'offline',
    connectedJid: '',
    connectedNumber: '',
    qrDataUrl: '',
    qrUpdatedAt: null,
    active24h: false,
    shouldStayActive: false,
    errorMessage: ''
  };
  await syncStateToCloudAndSocket();
  return { success: true, state: { ...botState, isWorkerOnline: true } };
}

async function deliverSingleOutboxJob(job) {
  if (!job || !job.id) return { success: false, error: 'Job tidak valid.' };
  const norm = normalizeIndonesianWaPhone(job.phone || job.cleanPhone || '');
  if (!norm.isValid) {
    const failedJob = { ...job, status: 'failed', error: 'Nomor WhatsApp pelanggan tidak valid.' };
    await fbRequest(`${WA_OUTBOX_PATH}/${job.id}`, 'PUT', failedJob).catch(() => {});
    return failedJob;
  }

  if (!waSock || botState.status !== 'connected') {
    const queuedJob = {
      ...job,
      phone: norm.display08,
      cleanPhone: norm.intl62,
      status: 'queued',
      error: 'Menunggu Bot WhatsApp tersambung (Aktif 24 Jam).'
    };
    await fbRequest(`${WA_OUTBOX_PATH}/${job.id}`, 'PUT', queuedJob).catch(() => {});
    return queuedJob;
  }

  try {
    processedOutboxIds.add(job.id);
    const candidateJid = `${norm.intl62}@s.whatsapp.net`;
    let targetJid = candidateJid;
    try {
      const checkRes = await waSock.onWhatsApp(candidateJid);
      if (Array.isArray(checkRes) && checkRes[0]?.jid) {
        targetJid = checkRes[0].jid;
      }
    } catch (_) {}

    const captionText = String(job.message || '').trim();
    const safeMeta = sanitizeReceiptMeta(job.receiptMeta, job);
    let sentAsImage = false;

    if (safeMeta) {
      try {
        const pngBuffer = renderInvoiceReceiptPngBuffer(safeMeta);
        const safeFileId = String(job.orderId || job.id || 'nota').replace(/[^a-zA-Z0-9_-]/g, '');
        await waSock.sendMessage(targetJid, {
          image: pngBuffer,
          mimetype: 'image/png',
          fileName: `Surat_Nota_${safeFileId || 'ChaizStore'}.png`,
          caption: captionText
        });
        sentAsImage = true;
      } catch (imgErr) {
        console.warn('[WA BOT] Gagal kirim foto Surat Nota, mencoba fallback teks:', imgErr?.message || imgErr);
      }
    }

    if (!sentAsImage) {
      const textBody = String(job.fallbackMessage || captionText).trim();
      await waSock.sendMessage(targetJid, { text: textBody });
    }

    botState.sentCount = (Number(botState.sentCount) || 0) + 1;
    const sentJob = {
      ...job,
      phone: norm.display08,
      cleanPhone: norm.intl62,
      hasReceiptImage: sentAsImage,
      status: 'sent',
      sentAt: new Date().toISOString(),
      error: ''
    };
    recentOutboxLogs = sanitizeOutboxForState([
      sentJob,
      ...recentOutboxLogs.filter((x) => x && x.id !== job.id)
    ]);
    await fbRequest(`${WA_OUTBOX_PATH}/${job.id}`, 'PUT', sentJob).catch(() => {});
    await syncStateToCloudAndSocket();
    return sentJob;
  } catch (err) {
    processedOutboxIds.delete(job.id);
    const failedJob = {
      ...job,
      phone: norm.display08,
      cleanPhone: norm.intl62,
      status: 'failed',
      error: err?.message || 'Gagal mengirim pesan WhatsApp via Bot.'
    };
    recentOutboxLogs = sanitizeOutboxForState([
      failedJob,
      ...recentOutboxLogs.filter((x) => x && x.id !== job.id)
    ]);
    await fbRequest(`${WA_OUTBOX_PATH}/${job.id}`, 'PUT', failedJob).catch(() => {});
    await syncStateToCloudAndSocket();
    return failedJob;
  }
}

export async function enqueueOrSendWhatsappReceipt({
  orderId = '',
  customerName = 'Pelanggan',
  phone = '',
  message = '',
  receiptMeta = null,
  fallbackMessage = '',
  triggerSource = 'web_fulfill'
} = {}) {
  const norm = normalizeIndonesianWaPhone(phone);
  if (!norm.isValid) {
    return {
      success: false,
      error: 'Nomor WhatsApp penerima tidak valid (harus 08xx / 628xx).'
    };
  }
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) {
    return { success: false, error: 'Isi pesan struk tidak boleh kosong.' };
  }

  const cleanMeta = sanitizeReceiptMeta(receiptMeta, {
    orderId,
    customerName,
    phone: norm.display08
  });
  const cleanFallback = String(fallbackMessage || '').trim().slice(0, 4096);

  const jobId = `wa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const job = {
    id: jobId,
    orderId: String(orderId || '').trim(),
    customerName: String(customerName || 'Pelanggan').trim(),
    phone: norm.display08,
    cleanPhone: norm.intl62,
    message: cleanMsg,
    ...(cleanMeta ? { receiptMeta: cleanMeta, hasReceiptImage: true } : {}),
    ...(cleanFallback ? { fallbackMessage: cleanFallback } : {}),
    triggerSource,
    status: 'queued',
    createdAt: new Date().toISOString(),
    sentAt: null,
    error: ''
  };

  recentOutboxLogs = sanitizeOutboxForState([job, ...recentOutboxLogs]);
  const result = await deliverSingleOutboxJob(job);
  return {
    success: result.status === 'sent' || result.status === 'queued',
    data: result
  };
}

async function flushPendingOutboxJobs() {
  try {
    const outboxMap = await fbRequest(`${WA_OUTBOX_PATH}?orderBy="$key"&limitToLast=25`, 'GET');
    if (!outboxMap || typeof outboxMap !== 'object') return;
    const jobs = Object.values(outboxMap).filter(Boolean);
    recentOutboxLogs = sanitizeOutboxForState(jobs);

    if (!waSock || botState.status !== 'connected') return;
    const pending = jobs.filter(
      (j) => j && j.id && j.status === 'queued' && !processedOutboxIds.has(j.id)
    );
    for (const j of pending) {
      await deliverSingleOutboxJob(j);
    }
  } catch (_) {}
}

async function pollCloudCommandAndOutbox() {
  try {
    const cmd = await fbRequest(WA_COMMAND_PATH, 'GET');
    if (cmd && cmd.id && cmd.id !== lastHandledCommandId) {
      lastHandledCommandId = cmd.id;
      const requestedAtMs = Date.parse(cmd.requestedAt || '');
      const isFreshCmd = !isNaN(requestedAtMs) && Date.now() - requestedAtMs < 5 * 60 * 1000;
      if (isFreshCmd) {
        if (cmd.action === 'activate') {
          await activateWhatsappBot({ botName: cmd.botName, botPhone: cmd.botPhone });
        } else if (cmd.action === 'disconnect') {
          await disconnectWhatsappBot();
        }
      }
    }
    await flushPendingOutboxJobs();
  } catch (_) {}
}

function startFirebaseSseBridge() {
  const sseUrl = `${FIREBASE_DB_URL}/chaiz_wa_bot.json`;
  const connectStream = async () => {
    try {
      const res = await fetch(sseUrl, {
        headers: { Accept: 'text/event-stream' }
      });
      if (!res.ok || !res.body) {
        isSseConnected = false;
        return;
      }
      isSseConnected = true;
      await pollCloudCommandAndOutbox();

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const events = buf.split(/\r?\n\r?\n/);
        buf = events.pop() || '';
        for (const chunk of events) {
          const dataLines = chunk
            .split(/\r?\n/)
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim())
            .join('\n');
          if (!dataLines || dataLines === 'null') continue;
          try {
            const parsed = JSON.parse(dataLines);
            if (parsed && (parsed.path?.includes('command') || parsed.path?.includes('outbox') || parsed.path === '/')) {
              await pollCloudCommandAndOutbox();
            }
          } catch (_) {}
        }
      }
    } catch (_) {
    } finally {
      isSseConnected = false;
    }
    setTimeout(connectStream, 6000);
  };
  connectStream().catch(() => {});
}

export function getWhatsappBotStatusSnapshot() {
  return {
    state: {
      ...botState,
      isWorkerOnline: true
    },
    outbox: recentOutboxLogs
  };
}

export async function initWhatsappBotWorker(io = null) {
  ioRef = io;
  try {
    const cloudState = await fbRequest(WA_STATE_PATH, 'GET');
    if (cloudState && typeof cloudState === 'object') {
      botState = {
        ...botState,
        botName: cloudState.botName || botState.botName,
        botPhone: cloudState.botPhone || botState.botPhone,
        sentCount: Number(cloudState.sentCount) || 0,
        shouldStayActive: Boolean(cloudState.shouldStayActive)
      };
    }
    let activatedFromFreshCmd = false;
    const existingCmd = await fbRequest(WA_COMMAND_PATH, 'GET');
    if (existingCmd?.id) {
      lastHandledCommandId = existingCmd.id;
      const reqMs = Date.parse(existingCmd.requestedAt || '');
      const isFresh = !isNaN(reqMs) && Date.now() - reqMs < 3 * 60 * 1000;
      if (isFresh && existingCmd.action === 'activate' && existingCmd.botPhone) {
        activatedFromFreshCmd = true;
        await activateWhatsappBot({ botName: existingCmd.botName, botPhone: existingCmd.botPhone });
      }
    }

    if (!activatedFromFreshCmd) {
      await syncStateToCloudAndSocket();
      if (hasSavedCredentials() || botState.shouldStayActive) {
        startBaileysConnection({ resetAuth: false }).catch(() => {});
      }
    }
  } catch (_) {
    await syncStateToCloudAndSocket();
  }

  startFirebaseSseBridge();

  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(() => {
    syncStateToCloudAndSocket().catch(() => {});
  }, 45000);

  setInterval(() => {
    if (!isSseConnected) {
      pollCloudCommandAndOutbox().catch(() => {});
    }
  }, 6000);
}
