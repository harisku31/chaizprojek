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
import {
  DEFAULT_PAYMENT_CONFIG,
  DEFAULT_PAYMENT_MESSAGE,
  sanitizeWaPaymentConfig,
  matchesPaymentTrigger
} from '../src/utils/waPaymentConfig.js';
import {
  getWhatsappAiConfig,
  saveWhatsappAiConfig,
  syncAiConfigFromCloud,
  handleAiIncomingMessage,
  moderateGroupMediaWithAi,
  moderateGroupTextJudolWithAi,
  hasActiveAiSession,
  hasActiveAiCheckoutSession,
  runAiPreviewReply,
  resolveEffectiveGeminiKey
} from './waAiAssistant.js';
import {
  resolveGroupMemberWelcomeData,
  renderGroupWelcomeBannerPngBuffer,
  generateGroupWelcomeAiMessage,
  buildGroupWelcomeCaption
} from './waGroupWelcome.js';
import {
  unwrapBaileysMessageContent,
  isGroupStatusPostMessage,
  isAllowedBotGroup,
  extractIncomingContextInfo,
  extractMessageUrlText,
  containsWhatsappGroupInviteLink,
  containsObviousJudolSpam,
  shouldInspectTextForJudolAi,
  parseGroupModerationCommand,
  inspectGroupModerationPermissions,
  buildQuotedDeleteKey,
  resolveKickTargets,
  buildIdentitySet
} from './waGroupModeration.js';
import {
  extractIncomingMediaMeta,
  rememberRecentVideoMessage,
  resolveVideoAudioTarget,
  downloadAndConvertWaVideoToMp3,
  prepareWaMediaForGemini
} from './waMediaConverter.js';
import { findMatchingProductsInText } from '../src/utils/waAiConfig.js';
import { getAllProductsFromDb } from './db.js';
import { mergeProductsWithCatalog } from '../src/utils/productCatalogCore.js';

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
const WA_PAYMENT_CONFIG_PATH = 'chaiz_wa_bot/payment_config';
const PAYMENT_CONFIG_FILE = path.join(__dirname, 'data', 'wa_payment_config.json');
const RUNTIME_LOG_FILE = path.join(__dirname, 'data', 'wa_bot_runtime.log');

function logBotRuntime(level, msg) {
  const line = `[${new Date().toISOString()}] [${level}] ${msg}`;
  if (level === 'ERR') console.error(msg);
  else if (level === 'WARN') console.warn(msg);
  else console.log(msg);
  try {
    fs.mkdirSync(path.dirname(RUNTIME_LOG_FILE), { recursive: true });
    if (fs.existsSync(RUNTIME_LOG_FILE) && fs.statSync(RUNTIME_LOG_FILE).size > 320 * 1024) {
      fs.renameSync(RUNTIME_LOG_FILE, `${RUNTIME_LOG_FILE}.old`);
    }
    fs.appendFileSync(RUNTIME_LOG_FILE, line + '\n', 'utf8');
  } catch (_) {}
}

function formatBaileysLog(args = []) {
  return args
    .map((a) => {
      if (typeof a === 'string') return a;
      if (a && typeof a === 'object') {
        return a.err?.message || a.error?.message || a.msg || a.message || '';
      }
      return String(a || '');
    })
    .filter(Boolean)
    .join(' | ')
    .trim();
}

const WA_LOGGER = {
  level: 'warn',
  trace() {},
  debug() {},
  info() {},
  warn(...args) {
    const txt = formatBaileysLog(args);
    if (txt && !txt.includes('prekey') && !txt.includes('tctoken') && !txt.includes('failed to obtain extra info')) {
      logBotRuntime('WARN', `⚠️ [WA BAILEYS WARN]: ${txt.slice(0, 220)}`);
    }
  },
  error(...args) {
    const txt = formatBaileysLog(args);
    if (txt) {
      logBotRuntime('ERR', `❌ [WA BAILEYS ERR]: ${txt.slice(0, 260)}`);
    }
  },
  fatal(...args) {
    const txt = formatBaileysLog(args);
    if (txt) logBotRuntime('ERR', `🛑 [WA BAILEYS FATAL]: ${txt.slice(0, 260)}`);
  },
  child() {
    return this;
  }
};

function createBoundedRetryCache(limit = 2000) {
  const store = new Map();
  return {
    get(key) {
      return store.get(key);
    },
    set(key, val) {
      if (store.size >= limit && !store.has(key)) {
        const firstKey = store.keys().next().value;
        if (firstKey !== undefined) store.delete(firstKey);
      }
      store.set(key, val);
      return true;
    },
    del(key) {
      store.delete(key);
    },
    flushAll() {
      store.clear();
    }
  };
}

const msgRetryCounterCache = createBoundedRetryCache(2000);
const recentMessagesByKey = new Map();
const contactProfileCache = new Map();
const recentWelcomedMembers = new Map();
const groupMetadataCache = new Map();
const recentSenderDropAlerts = new Map();

async function notifyOwnerIfGroupRestrictedDrop({ sock, remoteJid, stubType, stubParams = [] }) {
  if (Number(stubType) !== 2) return false;
  const params = Array.isArray(stubParams) ? stubParams.map((p) => String(p || '')) : [];
  if (!params.includes('sender_drop')) return false;

  const groupName = String(groupMetadataCache.get(remoteJid)?.subject || remoteJid).trim();
  const nowMs = Date.now();
  const lastAlertAt = recentSenderDropAlerts.get(remoteJid) || 0;
  logBotRuntime(
    'WARN',
    `🚨 [WA SENDER_DROP]: Grup "${groupName}" memblokir pengiriman pesan ke Bot/Linked Device (Privasi Chat Lanjutan / ACP aktif di grup).`
  );
  if (nowMs - lastAlertAt < 30 * 60 * 1000) return false;
  recentSenderDropAlerts.set(remoteJid, nowMs);

  const ownerPhoneDigits = String(process.env.WA_OWNER_PHONE || '6281809730331')
    .replace(/\D/g, '')
    .replace(/^0/, '62');
  const ownerJid = ownerPhoneDigits ? `${ownerPhoneDigits}@s.whatsapp.net` : '';
  if (!ownerJid || typeof sock?.sendMessage !== 'function') return false;

  try {
    const alertText = [
      `🚨 *Peringatan Bot ChaizStore*`,
      ``,
      `Bot menerima pesan dari grup *${groupName}* (${remoteJid}), tetapi WhatsApp memblokir isi pesannya (*Message absent from node / sender_drop*).`,
      ``,
      `📌 *Penyebab:* Fitur *Privasi Chat Lanjutan (Advanced Chat Privacy)* di grup WhatsApp tersebut sedang *AKTIF*, sehingga WhatsApp melarang Linked Device / Bot membaca isi chat maupun perintah (.del / kick / AI).`,
      ``,
      `✅ *Cara Mengatasi:*`,
      `1. Buka Info Grup *${groupName}* di WhatsApp HP Admin.`,
      `2. Ketuk menu *Privasi chat lanjutan*.`,
      `3. *Matikan* fitur tersebut.`,
      `Setelah dimatikan, Bot & AI akan langsung berfungsi normal di grup tersebut.`
    ].join('\n');
    const sentRes = await sock.sendMessage(ownerJid, { text: alertText });
    if (sentRes?.key?.id) {
      rememberBoundedId(botSentMessageIds, sentRes.key.id);
      rememberMessageForRetry(sentRes.key, sentRes.message);
    }
    return true;
  } catch (_) {
    return false;
  }
}

function rememberGroupMetadata(meta) {
  const jid = String(meta?.id || '').trim();
  if (!jid.endsWith('@g.us')) return null;
  const prev = groupMetadataCache.get(jid) || {};
  const merged = { ...prev, ...meta, id: jid };
  groupMetadataCache.set(jid, merged);
  return merged;
}

async function refreshParticipatingGroups(targetSock = waSock) {
  if (!targetSock || typeof targetSock.groupFetchAllParticipating !== 'function') return [];
  try {
    const groupsObj = await Promise.race([
      targetSock.groupFetchAllParticipating(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000))
    ]);
    const list = Object.values(groupsObj || {});
    for (const meta of list) {
      rememberGroupMetadata(meta);
    }
    const botLidUser = String(targetSock?.user?.lid || targetSock?.authState?.creds?.me?.lid || '')
      .split(':')[0]
      .split('@')[0];
    const botDigits = String(targetSock?.user?.id || targetSock?.authState?.creds?.me?.id || '')
      .split(':')[0]
      .split('@')[0]
      .replace(/\D/g, '');
    const botSet = buildIdentitySet([botDigits, botLidUser]);
    const summary = list.map((g) => {
      const parts = Array.isArray(g.participants) ? g.participants : [];
      const me = parts.find((p) => {
        const pSet = buildIdentitySet([p?.id, p?.phoneNumber, p?.lid]);
        for (const v of botSet) if (pSet.has(v)) return true;
        return false;
      });
      return `${g.id} => "${g.subject || '-'}" (members=${parts.length}, botAdmin=${me?.admin || 'no'}, announce=${Boolean(g.announce)}, restrict=${Boolean(g.restrict)}, isComm=${Boolean(g.isCommunity)}, isCommAnn=${Boolean(g.isCommunityAnnounce)})`;
    });
    logBotRuntime('INFO', `📋 [WA GROUPS (${list.length})]:\n  - ${summary.join('\n  - ')}`);
    return list;
  } catch (err) {
    logBotRuntime('WARN', `⚠️ [WA GROUPS FETCH ERR]: ${err?.message || err}`);
    return [];
  }
}

function rememberContactProfile(contact = {}) {
  if (!contact || typeof contact !== 'object') return;
  const keys = [contact.id, contact.lid, contact.phoneNumber]
    .map((k) => String(k || '').split(':')[0].trim())
    .filter(Boolean);
  if (keys.length === 0) return;
  const cleanName = String(contact.notify || contact.name || contact.verifiedName || '').trim();
  if (!cleanName) return;

  for (const k of keys) {
    if (contactProfileCache.size >= 2500 && !contactProfileCache.has(k)) {
      const firstKey = contactProfileCache.keys().next().value;
      if (firstKey !== undefined) contactProfileCache.delete(firstKey);
    }
    const prev = contactProfileCache.get(k) || {};
    contactProfileCache.set(k, {
      ...prev,
      id: contact.id || prev.id || k,
      notify: contact.notify || prev.notify || '',
      name: contact.name || prev.name || '',
      verifiedName: contact.verifiedName || prev.verifiedName || ''
    });
  }
}

function rememberMessageForRetry(key, messageObj) {
  if (!key?.remoteJid || !key?.id || !messageObj) return;
  const mapKey = `${key.remoteJid}:${key.id}`;
  if (recentMessagesByKey.size >= 600 && !recentMessagesByKey.has(mapKey)) {
    const firstKey = recentMessagesByKey.keys().next().value;
    if (firstKey !== undefined) recentMessagesByKey.delete(firstKey);
  }
  recentMessagesByKey.set(mapKey, messageObj);
}

let ioRef = null;
let waSock = null;
let reconnectTimer = null;
let heartbeatTimer = null;
let isStartingSocket = false;
let isSseConnected = false;
let consecutiveQrTimeouts = 0;
let lastHandledCommandId = '';
const processedOutboxIds = new Set();
const processedIncomingMsgIds = new Set();
const botSentMessageIds = new Set();
const lastPaymentReplyByChat = new Map();
let cachedDefaultPaymentImgBuf = null;

function rememberBoundedId(setRef, id, limit = 600) {
  if (!id) return;
  if (setRef.size >= limit) {
    const first = setRef.values().next().value;
    if (first !== undefined) setRef.delete(first);
  }
  setRef.add(id);
}

function loadLocalPaymentConfig() {
  try {
    if (fs.existsSync(PAYMENT_CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(PAYMENT_CONFIG_FILE, 'utf8'));
      return sanitizeWaPaymentConfig(raw);
    }
  } catch (_) {}
  return sanitizeWaPaymentConfig(DEFAULT_PAYMENT_CONFIG);
}

function persistLocalPaymentConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(PAYMENT_CONFIG_FILE), { recursive: true });
    fs.writeFileSync(PAYMENT_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  } catch (_) {}
}

let paymentConfig = loadLocalPaymentConfig();

function getPaymentImageMedia(cfg = paymentConfig) {
  if (!cfg || !cfg.includeImage) return null;
  const customUrl = String(cfg.imageDataUrl || '').trim();
  if (customUrl) {
    const m = customUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (m) {
      try {
        return { buffer: Buffer.from(m[2], 'base64'), mimetype: m[1].toLowerCase() };
      } catch (_) {}
    }
  }

  if (!cachedDefaultPaymentImgBuf) {
    const candidates = [
      path.join(__dirname, '..', 'public', 'payment-qris-chaizstore.jpg'),
      path.join(__dirname, '..', 'dist', 'payment-qris-chaizstore.jpg'),
      path.join(__dirname, '..', 'public', 'Qris.png')
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          cachedDefaultPaymentImgBuf = {
            buffer: fs.readFileSync(candidate),
            mimetype: candidate.endsWith('.png') ? 'image/png' : 'image/jpeg'
          };
          break;
        }
      } catch (_) {}
    }
  }
  return cachedDefaultPaymentImgBuf || null;
}

function extractIncomingMessageText(msg) {
  const inner = unwrapBaileysMessageContent(msg?.message);
  if (!inner || typeof inner !== 'object') return '';

  const candidate =
    inner.conversation ||
    inner.extendedTextMessage?.text ||
    inner.imageMessage?.caption ||
    inner.videoMessage?.caption ||
    inner.documentMessage?.caption ||
    inner.buttonsResponseMessage?.selectedDisplayText ||
    inner.templateButtonReplyMessage?.selectedDisplayText ||
    inner.listResponseMessage?.title ||
    '';
  return String(candidate || '').trim();
}

export function getWhatsappPaymentConfig() {
  return { ...paymentConfig, keywords: [...(paymentConfig.keywords || [])] };
}

export async function saveWhatsappPaymentConfig(nextRaw = {}, { skipCloud = false } = {}) {
  const prevImg = paymentConfig.imageDataUrl;
  const next = sanitizeWaPaymentConfig(nextRaw, paymentConfig);
  if (nextRaw.imageDataUrl === '') {
    next.imageDataUrl = '';
  } else if (nextRaw.imageDataUrl === undefined && prevImg) {
    next.imageDataUrl = prevImg;
  }
  next.updatedAt = new Date().toISOString();
  paymentConfig = next;
  persistLocalPaymentConfig(next);

  if (ioRef) {
    ioRef.to('admin-room').emit('wa_bot:payment_config', next);
  }
  if (!skipCloud) {
    await fbRequest(WA_PAYMENT_CONFIG_PATH, 'PUT', next).catch(() => {});
  }
  return getWhatsappPaymentConfig();
}

function buildAiRuntimeBridge(targetSock = waSock) {
  return {
    ioRef,
    isConnected: () => Boolean(targetSock || (waSock && botState.status === 'connected')),
    renderInvoiceReceiptPngBuffer,
    sendPresence: async (jid, state = 'composing') => {
      try {
        const sock = targetSock || waSock;
        await sock?.sendPresenceUpdate?.(state, jid);
      } catch (_) {}
    },
    sendWaMessage: async (jid, payload, options = undefined) => {
      const sock = targetSock || waSock;
      if (!sock) throw new Error('Bot WhatsApp belum tersambung.');
      const res = await sock.sendMessage(jid, payload, options);
      if (res?.key?.id) rememberBoundedId(botSentMessageIds, res.key.id);
      if (res?.key && res?.message) rememberMessageForRetry(res.key, res.message);
      return res;
    },
    deleteWaMessage: async (jid, msgKey) => {
      const sock = targetSock || waSock;
      if (!sock || !msgKey) return;
      await sock.sendMessage(jid, { delete: msgKey });
    },
    recordBotActivityLog: (entry) => {
      if (!entry) return;
      const logItem = {
        ...entry,
        createdAt: entry.createdAt || new Date().toISOString(),
        sentAt: entry.sentAt || new Date().toISOString(),
        error: ''
      };
      botState.sentCount = (Number(botState.sentCount) || 0) + 1;
      recentOutboxLogs = sanitizeOutboxForState([logItem, ...recentOutboxLogs]);
      fbRequest(`${WA_OUTBOX_PATH}/${logItem.id}`, 'PUT', logItem).catch(() => {});
      syncStateToCloudAndSocket().catch(() => {});
    }
  };
}

export async function handleIncomingWaMessages(upsert = {}, sockOverride = null, hooks = {}) {
  const targetSock = sockOverride || waSock;
  if (!targetSock) return [];
  const downloadMediaFn = typeof hooks?.downloadMediaFn === 'function' ? hooks.downloadMediaFn : undefined;
  const nsfwModeratorFn =
    typeof hooks?.nsfwModeratorFn === 'function' ? hooks.nsfwModeratorFn : moderateGroupMediaWithAi;
  const textJudolModeratorFn =
    typeof hooks?.textJudolModeratorFn === 'function' ? hooks.textJudolModeratorFn : moderateGroupTextJudolWithAi;
  const upsertType = String(upsert?.type || 'notify');
  // Izinkan 'notify' (real-time) dan 'append' (pesan terbaru yang tertunda saat reconnect/sleep)
  if (upsertType !== 'notify' && upsertType !== 'append') return [];

  const list = Array.isArray(upsert?.messages) ? upsert.messages : [];
  const replies = [];
  const nowSec = Math.floor(Date.now() / 1000);
  const aiCfg = getWhatsappAiConfig();

  for (const msg of list) {
    try {
      const remoteJid = String(msg?.key?.remoteJid || '').trim();
      if (
        !remoteJid ||
        remoteJid === 'status@broadcast' ||
        remoteJid.endsWith('@broadcast') ||
        remoteJid.endsWith('@newsletter')
      ) {
        continue;
      }

      const isGroup = remoteJid.endsWith('@g.us');
      const isPrivate =
        !isGroup &&
        (remoteJid.endsWith('@s.whatsapp.net') ||
          remoteJid.endsWith('@lid') ||
          remoteJid.endsWith('@hosted') ||
          remoteJid.endsWith('@hosted.lid'));
      if (!isGroup && !isPrivate) {
        console.log(`⏭️ [WA SKIP JID]: ${remoteJid}`);
        continue;
      }

      if (isGroup && hooks?.skipGroupAllowlist !== true) {
        const groupAllowed = await isAllowedBotGroup({
          sock: targetSock,
          groupJid: remoteJid,
          metadataCache: groupMetadataCache
        });
        if (!groupAllowed) {
          continue;
        }
      }

      const msgId = String(msg?.key?.id || '').trim();
      if (msgId && (botSentMessageIds.has(msgId) || processedIncomingMsgIds.has(msgId))) {
        continue;
      }

      const rawTs = msg?.messageTimestamp;
      const msgTs =
        typeof rawTs === 'object' && rawTs !== null
          ? Number(rawTs.low ?? rawTs.toNumber?.() ?? 0)
          : Number(rawTs || 0);
      if (upsertType === 'append' && (!msgTs || nowSec - msgTs > 600)) {
        continue;
      }
      if (msgTs > 0 && nowSec - msgTs > 1200) {
        logBotRuntime('INFO', `⏭️ [WA SKIP STALE]: ${remoteJid} age=${nowSec - msgTs}s type=${upsertType}`);
        continue;
      }

      if (msg?.message && !msg?.messageStubType) {
        rememberRecentVideoMessage({
          remoteJid,
          senderCandidates: [
            msg?.key?.participant,
            msg?.key?.participantAlt,
            msg?.key?.remoteJidAlt,
            remoteJid
          ],
          msg
        });
      }

      const incomingMediaMeta =
        msg?.message && !msg?.messageStubType ? extractIncomingMediaMeta(msg.message) : null;
      const incomingText = extractIncomingMessageText(msg);
      if (!incomingText && !incomingMediaMeta) {
        if (msg?.messageStubType) {
          logBotRuntime(
            'INFO',
            `🔒 [WA STUB MSG]: ${remoteJid.slice(0, 26)} stub=${msg.messageStubType} params=${JSON.stringify(msg.messageStubParameters || [])}`
          );
          if (isGroup) {
            await notifyOwnerIfGroupRestrictedDrop({
              sock: targetSock,
              remoteJid,
              stubType: msg.messageStubType,
              stubParams: msg.messageStubParameters
            });
          }
        }
        continue;
      }

      let cachedGeminiMediaPromise = null;
      const getPreparedGeminiMedia = () => {
        if (!incomingMediaMeta) return Promise.resolve(null);
        if (!cachedGeminiMediaPromise) {
          cachedGeminiMediaPromise = prepareWaMediaForGemini({
            sock: targetSock,
            targetMsg: msg,
            meta: incomingMediaMeta,
            logger: WA_LOGGER,
            ...(downloadMediaFn ? { downloadMediaFn } : {})
          }).catch((err) => {
            console.warn('⚠️ [WA MEDIA PREPARE]:', err?.message || err);
            return null;
          });
        }
        return cachedGeminiMediaPromise;
      };

      const sockPhoneDigits = String(
        targetSock?.user?.id || targetSock?.authState?.creds?.me?.id || ''
      )
        .split(':')[0]
        .split('@')[0]
        .replace(/\D/g, '');
      const botDigits =
        String(botState.connectedNumber || botState.botPhone || '')
          .replace(/\D/g, '')
          .replace(/^0/, '62') || sockPhoneDigits;
      const botLidUser = String(
        targetSock?.user?.lid || targetSock?.authState?.creds?.me?.lid || ''
      )
        .split(':')[0]
        .split('@')[0];
      const remotePrefix = remoteJid.split(':')[0].split('@')[0];
      const remoteAlt = String(msg?.key?.remoteJidAlt || '').trim();
      const participantAlt = String(msg?.key?.participantAlt || '').trim();
      const participantRaw = String(msg?.key?.participant || '').trim();
      const isSelfChat = Boolean(
        !isGroup &&
          ((botDigits && (remotePrefix === botDigits || remoteAlt.includes(botDigits))) ||
            (botLidUser && remotePrefix === botLidUser))
      );

      let resolvedPhoneJid = isGroup
        ? participantAlt.endsWith('@s.whatsapp.net')
          ? participantAlt
          : participantRaw.endsWith('@s.whatsapp.net')
          ? participantRaw
          : ''
        : remoteAlt.endsWith('@s.whatsapp.net')
        ? remoteAlt
        : remoteJid.endsWith('@s.whatsapp.net')
        ? remoteJid
        : '';

      if (!resolvedPhoneJid && targetSock?.signalRepository?.lidMapping?.getPNForLID) {
        const lidCandidate = isGroup ? participantRaw : remoteJid;
        if (lidCandidate.endsWith('@lid')) {
          try {
            const pn = await targetSock.signalRepository.lidMapping.getPNForLID(lidCandidate);
            if (pn && String(pn).includes('@')) {
              const pnUser = String(pn).split(':')[0].split('@')[0];
              if (pnUser) resolvedPhoneJid = `${pnUser}@s.whatsapp.net`;
            }
          } catch (_) {}
        }
      }

      const isGroupStatus = isGroup && isGroupStatusPostMessage(msg);
      logBotRuntime(
        'INFO',
        `💬 [WA BOT IN]: [${upsertType}] ${isGroupStatus ? 'STATUS-GRUP' : isGroup ? 'GRUP' : isSelfChat ? 'SELF' : 'DM'} | fromMe=${Boolean(msg?.key?.fromMe)} | ${remoteJid.slice(0, 26)} | "${(incomingText || (incomingMediaMeta ? `[${incomingMediaMeta.kind}]` : '')).slice(0, 60)}"`
      );

      if (msg?.pushName) {
        rememberContactProfile({
          id: isGroup ? participantRaw : remoteJid,
          lid: isGroup && participantRaw.endsWith('@lid') ? participantRaw : '',
          phoneNumber: resolvedPhoneJid,
          notify: msg.pushName
        });
      }

      const senderDmJid = isGroup ? resolvedPhoneJid || participantRaw : resolvedPhoneJid || remoteJid;

      // 0. Moderasi Grup WA (Link Grup WA, Auto-Kick Konten 18+ / Judi Online Foto/Video/Link, & Kick/Hapus Admin)
      if (isGroup) {
        const modResult = await handleGroupModerationMessage({
          sock: targetSock,
          msg,
          msgId,
          remoteJid,
          incomingText,
          incomingMediaMeta,
          getPreparedGeminiMedia,
          nsfwModeratorFn,
          textJudolModeratorFn,
          hasCustomNsfwHook: typeof hooks?.nsfwModeratorFn === 'function',
          hasCustomTextJudolHook: typeof hooks?.textJudolModeratorFn === 'function',
          primaryAiModel: aiCfg?.primaryModel,
          participantRaw,
          participantAlt,
          resolvedPhoneJid,
          botDigits,
          botLidUser
        });
        if (modResult?.handled) {
          replies.push(modResult);
          continue;
        }
      }

      // 0c. Konversi Video -> Audio MP3 320kbps (.audio via caption, reply, atau pesan lanjutan)
      const videoAudioReq = resolveVideoAudioTarget({
        msg,
        remoteJid,
        senderCandidates: [participantRaw, participantAlt, resolvedPhoneJid, remoteAlt, remoteJid],
        incomingText
      });
      if (videoAudioReq) {
        const vaResult = await handleVideoToAudioMessage({
          sock: targetSock,
          msg,
          msgId,
          remoteJid,
          isGroup,
          resolvedPhoneJid,
          videoAudioReq,
          downloadMediaFn
        });
        if (vaResult?.handled) {
          replies.push(vaResult);
          continue;
        }
      }

      const inActiveAiCheckout = hasActiveAiCheckoutSession(
        isGroup ? remoteJid : senderDmJid,
        senderDmJid,
        isGroup
      );
      const isPaymentTrigger = paymentConfig?.enabled
        ? matchesPaymentTrigger(incomingText, paymentConfig)
        : { matched: false };
      const catalogSnapshot = mergeProductsWithCatalog(getAllProductsFromDb());
      const namesProduct = findMatchingProductsInText(incomingText, catalogSnapshot).length > 0;
      const scopeOkForPayment =
        paymentConfig?.enabled &&
        !(paymentConfig.scope === 'group' && !isGroup) &&
        !(paymentConfig.scope === 'private' && !isPrivate) &&
        !(msg?.key?.fromMe && !paymentConfig.replyToSelf);

      // 1. Static Auto-Payment ("pay" / "payment") bila tidak sedang di tengah checkout QRIS AI
      if (isPaymentTrigger.matched && scopeOkForPayment && !inActiveAiCheckout && !namesProduct) {
        const nowMs = Date.now();
        const lastChatAt = lastPaymentReplyByChat.get(remoteJid) || 0;
        if (nowMs - lastChatAt >= 2500) {
          if (msgId) rememberBoundedId(processedIncomingMsgIds, msgId);
          lastPaymentReplyByChat.set(remoteJid, nowMs);

          const captionText = String(paymentConfig.message || DEFAULT_PAYMENT_MESSAGE).trim();
          const media = getPaymentImageMedia(paymentConfig);
          const payload = media
            ? { image: media.buffer, mimetype: media.mimetype, caption: captionText }
            : { text: captionText };

          const sentRes = await targetSock.sendMessage(remoteJid, payload, { quoted: msg });
          if (sentRes?.key?.id) {
            rememberBoundedId(botSentMessageIds, sentRes.key.id);
            rememberMessageForRetry(sentRes.key, sentRes.message);
          }

          const rawSenderDigits = (resolvedPhoneJid || (!isGroup ? remoteJid : msg?.key?.participant || ''))
            .split(':')[0]
            .split('@')[0]
            .replace(/\D/g, '');
          const senderNorm = normalizeIndonesianWaPhone(rawSenderDigits);
          const displayTarget = isGroup
            ? `Grup (${remoteJid.split('@')[0].slice(-6)})`
            : senderNorm.isValid
            ? senderNorm.display08
            : rawSenderDigits || remoteJid.split('@')[0];

          const logEntry = {
            id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            orderId: `KW-${isPaymentTrigger.keyword.toUpperCase()}`,
            customerName:
              String(msg?.pushName || '').trim() || (isGroup ? 'Grup WhatsApp' : 'Chat Pribadi WA'),
            phone: displayTarget,
            cleanPhone: senderNorm.isValid ? senderNorm.intl62 : rawSenderDigits,
            message: `Auto-Reply Payment ("${isPaymentTrigger.keyword}")`,
            triggerSource: isGroup ? 'auto_payment_group' : 'auto_payment_private',
            hasReceiptImage: Boolean(media),
            status: 'sent',
            createdAt: new Date().toISOString(),
            sentAt: new Date().toISOString(),
            error: ''
          };

          botState.sentCount = (Number(botState.sentCount) || 0) + 1;
          recentOutboxLogs = sanitizeOutboxForState([logEntry, ...recentOutboxLogs]);
          fbRequest(`${WA_OUTBOX_PATH}/${logEntry.id}`, 'PUT', logEntry).catch(() => {});
          syncStateToCloudAndSocket().catch(() => {});

          replies.push({
            remoteJid,
            keyword: isPaymentTrigger.keyword,
            isGroup,
            hasImage: Boolean(media),
            logId: logEntry.id
          });
          continue;
        }
        if (msgId) rememberBoundedId(processedIncomingMsgIds, msgId);
        continue;
      }

      // 2. Gemini AI Service Bot (Selalu Aktif Model Lite + Token Konfigurasi + Multimodal Vision)
      if (aiCfg.enabled) {
        if (msgId) rememberBoundedId(processedIncomingMsgIds, msgId);
        const ctxInfo = extractIncomingContextInfo(msg);
        const isReplyToBot = Boolean(ctxInfo?.stanzaId && botSentMessageIds.has(ctxInfo.stanzaId));
        const isMentioningBot = Boolean(
          botDigits &&
            Array.isArray(ctxInfo?.mentionedJid) &&
            ctxInfo.mentionedJid.some((j) => String(j || '').includes(botDigits))
        );

        let aiMediaPart = null;
        if (incomingMediaMeta && (!isGroup || incomingText || isReplyToBot || isMentioningBot)) {
          aiMediaPart = await getPreparedGeminiMedia();
        }

        const aiResult = await handleAiIncomingMessage({
          msg,
          incomingText,
          remoteJid,
          senderPhoneJid: resolvedPhoneJid,
          isGroup,
          isPrivate,
          isSelfChat,
          isReplyToBot,
          isMentioningBot,
          mediaPart: aiMediaPart,
          hasMediaAttachment: Boolean(incomingMediaMeta),
          bridge: buildAiRuntimeBridge(targetSock)
        });
        logBotRuntime(
          'INFO',
          `🤖 [WA AI RESULT]: handled=${Boolean(aiResult?.handled)} action=${aiResult?.action || aiResult?.reason || '-'} model=${aiResult?.modelUsed || '-'}`
        );
        if (aiResult?.handled) {
          replies.push({ remoteJid, isGroup, aiAction: aiResult.action, modelUsed: aiResult.modelUsed });
        }
      }
    } catch (err) {
      console.warn('[WA BOT] Gagal memproses pesan masuk:', err?.message || err);
    }
  }
  return replies;
}

async function sendModerationGroupReply(targetSock, remoteJid, payload, options = {}) {
  const sentRes = await targetSock.sendMessage(remoteJid, payload, options);
  if (sentRes?.key?.id) {
    rememberBoundedId(botSentMessageIds, sentRes.key.id);
    rememberMessageForRetry(sentRes.key, sentRes.message);
  }
  return sentRes;
}

function recordGroupModerationOutbox({ triggerSource, remoteJid, senderName = 'Admin Grup', summary = '' }) {
  const nowIso = new Date().toISOString();
  const groupShort = String(remoteJid || '').split('@')[0].slice(-6);
  const orderCode =
    triggerSource === 'group_antilink'
      ? 'MOD-LINK'
      : triggerSource === 'group_mod_kick'
      ? 'MOD-KICK'
      : triggerSource === 'group_mod_nsfw'
      ? 'MOD-NSFW'
      : triggerSource === 'group_mod_judol'
      ? 'MOD-JUDOL'
      : 'MOD-DEL';
  const logEntry = {
    id: `mod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    orderId: orderCode,
    customerName: String(senderName || 'Grup WhatsApp').trim(),
    phone: `Grup (${groupShort})`,
    cleanPhone: '',
    message: String(summary || triggerSource).trim(),
    triggerSource,
    hasReceiptImage: false,
    status: 'sent',
    createdAt: nowIso,
    sentAt: nowIso,
    error: ''
  };
  botState.sentCount = (Number(botState.sentCount) || 0) + 1;
  recentOutboxLogs = sanitizeOutboxForState([logEntry, ...recentOutboxLogs]);
  fbRequest(`${WA_OUTBOX_PATH}/${logEntry.id}`, 'PUT', logEntry).catch(() => {});
  syncStateToCloudAndSocket().catch(() => {});
  return logEntry.id;
}

async function executeGroupRemoveParticipants({ sock, remoteJid, targets = [] }) {
  if (!targets.length || typeof sock?.groupParticipantsUpdate !== 'function') {
    return { ok: false, kickedJids: [], failedItems: [], isPermErr: false };
  }
  const kickRes = await sock.groupParticipantsUpdate(remoteJid, targets, 'remove');
  const resultList = Array.isArray(kickRes) ? kickRes : [];
  const failedItems = resultList.filter((item) => item?.status && String(item.status) !== '200');
  const succeededItems = resultList.filter((item) => !item?.status || String(item.status) === '200');

  if (resultList.length > 0 && succeededItems.length === 0) {
    const isPermErr = failedItems.some((item) => {
      const code = String(item?.status || '');
      return code === '401' || code === '403';
    });
    return { ok: false, kickedJids: [], failedItems, isPermErr };
  }

  const kickedJids = (
    succeededItems.length > 0
      ? succeededItems.map((item) => String(item?.jid || '').trim()).filter(Boolean)
      : targets
  );
  return {
    ok: true,
    kickedJids: kickedJids.length > 0 ? kickedJids : targets,
    failedItems,
    isPermErr: false
  };
}

async function enforceGroupDeleteAndKick({
  sock,
  msg,
  msgId,
  remoteJid,
  senderCandidates,
  botCandidates,
  ownerCandidates,
  participantRaw,
  resolvedPhoneJid,
  actionName = 'group_mod_nsfw',
  triggerSource = 'group_mod_nsfw',
  category = 'sexual_18plus',
  violationLabel = 'konten 18+ / pornografi',
  reasonDetail = ''
}) {
  if (msgId) rememberBoundedId(processedIncomingMsgIds, msgId);
  const isFromConnectedAccount = Boolean(msg?.key?.fromMe);
  const offenderMentionJid = participantRaw || resolvedPhoneJid || '';
  const offenderUser = offenderMentionJid.split(':')[0].split('@')[0];
  const offendDeleteKey = {
    remoteJid,
    fromMe: isFromConnectedAccount,
    id: msgId || msg?.key?.id,
    ...(!isFromConnectedAccount && (participantRaw || resolvedPhoneJid)
      ? { participant: participantRaw || resolvedPhoneJid }
      : {})
  };

  const perms = await inspectGroupModerationPermissions({
    sock,
    groupJid: remoteJid,
    senderCandidates,
    fromMe: isFromConnectedAccount,
    botCandidates,
    ownerCandidates
  });

  let mediaDeleted = false;
  const kickOutcome = { attempted: false, kickedJids: [], protectedReason: '' };

  if (isFromConnectedAccount || !perms.botFoundInGroup || perms.isBotGroupAdmin) {
    try {
      await sock.sendMessage(remoteJid, { delete: offendDeleteKey });
      mediaDeleted = true;
    } catch (delErr) {
      logBotRuntime('WARN', `🛡️ [WA MOD DELETE ERR]: ${delErr?.message || delErr}`);
    }
  }

  if (!isFromConnectedAccount && senderCandidates.length > 0) {
    const senderSet = buildIdentitySet(senderCandidates);
    const botSet = buildIdentitySet(botCandidates);
    const matchedOffender = perms.participants.find((p) => {
      const pSet = buildIdentitySet([p?.id, p?.jid, p?.phoneNumber, p?.lid]);
      for (const val of senderSet) {
        if (pSet.has(val) && !botSet.has(val)) return true;
      }
      return false;
    });

    const rawKickCandidate = String(matchedOffender?.id || offenderMentionJid || '').trim();
    const candSet = buildIdentitySet([rawKickCandidate]);
    let isBotTarget = false;
    for (const val of candSet) {
      if (botSet.has(val)) isBotTarget = true;
    }

    if (matchedOffender?.admin === 'superadmin') {
      kickOutcome.protectedReason = 'superadmin';
    } else if (rawKickCandidate && !isBotTarget && (!perms.botFoundInGroup || perms.isBotGroupAdmin)) {
      kickOutcome.attempted = true;
      try {
        const execKick = await executeGroupRemoveParticipants({
          sock,
          remoteJid,
          targets: [rawKickCandidate]
        });
        if (execKick.ok) {
          kickOutcome.kickedJids = execKick.kickedJids;
        }
      } catch (kickErr) {
        logBotRuntime('WARN', `🛡️ [WA MOD AUTO-KICK ERR]: ${kickErr?.message || kickErr}`);
      }
    }
  }

  const mentionTarget = kickOutcome.kickedJids[0] || offenderMentionJid;
  const mentionTag = mentionTarget ? `@${String(mentionTarget).split(':')[0].split('@')[0]}` : 'Member';
  const detailSuffix = reasonDetail ? ` (${reasonDetail})` : '';
  let noticeText = '';
  if (mediaDeleted && kickOutcome.kickedJids.length > 0) {
    noticeText = `🚫 ${mentionTag} Terdeteksi mengirim ${violationLabel}${detailSuffix}. Pesan/Media telah dihapus & pengirim langsung di-kick dari grup.`;
  } else if (mediaDeleted && kickOutcome.protectedReason === 'superadmin') {
    noticeText = `🚫 ${mentionTag} Terdeteksi ${violationLabel}. Pesan/Media telah dihapus (Pembuat/Superadmin grup tidak dapat di-kick).`;
  } else if (!perms.isBotGroupAdmin && perms.botFoundInGroup) {
    noticeText = `⚠️ ${mentionTag} Terdeteksi ${violationLabel}, tetapi Bot belum dijadikan Admin Grup untuk menghapus pesan & meng-kick pengirim.`;
  } else if (mediaDeleted) {
    noticeText = `🚫 ${mentionTag} Terdeteksi ${violationLabel} dan pesan/media telah dihapus otomatis.`;
  } else {
    noticeText = `🚫 ${mentionTag} Terdeteksi ${violationLabel} (gagal menghapus, pastikan Bot adalah Admin Grup).`;
  }

  await sendModerationGroupReply(sock, remoteJid, {
    text: noticeText,
    ...(mentionTarget ? { mentions: [mentionTarget] } : {})
  });
  const logId = recordGroupModerationOutbox({
    triggerSource,
    remoteJid,
    senderName: msg?.pushName || offenderUser || 'Member Grup',
    summary: `${violationLabel} (${category}) - Hapus: ${mediaDeleted}, Kick: ${kickOutcome.kickedJids.length > 0}`
  });
  logBotRuntime(
    'WARN',
    `🛡️ [${actionName.toUpperCase()}]: ${mentionTag} | deleted=${mediaDeleted} | kicked=${kickOutcome.kickedJids.join(',') || 'no'} | ${reasonDetail || '-'}`
  );
  return {
    handled: true,
    remoteJid,
    isGroup: true,
    action: actionName,
    mediaDeleted,
    kickedJids: kickOutcome.kickedJids,
    deletedMessageId: offendDeleteKey.id,
    category,
    logId
  };
}

async function handleGroupModerationMessage({
  sock,
  msg,
  msgId,
  remoteJid,
  incomingText,
  incomingMediaMeta,
  getPreparedGeminiMedia,
  nsfwModeratorFn,
  textJudolModeratorFn,
  hasCustomNsfwHook = false,
  hasCustomTextJudolHook = false,
  primaryAiModel,
  participantRaw,
  participantAlt,
  resolvedPhoneJid,
  botDigits,
  botLidUser
}) {
  const ctxInfo = extractIncomingContextInfo(msg);
  const urlCheckText = extractMessageUrlText(msg, incomingText);
  const senderCandidates = [participantRaw, participantAlt, resolvedPhoneJid].filter(Boolean);
  const botCandidates = [
    botDigits,
    botLidUser,
    sock?.user?.id,
    sock?.user?.lid,
    sock?.authState?.creds?.me?.id,
    sock?.authState?.creds?.me?.lid
  ].filter(Boolean);
  const ownerCandidates = [
    '6281809730331',
    '081809730331',
    '176317249105980',
    process.env.WA_OWNER_PHONE,
    botDigits
  ].filter(Boolean);

  const modDone = (action, extra = {}) => ({ handled: true, remoteJid, isGroup: true, action, ...extra });

  // 0a. Auto-Delete pesan link grup/channel WhatsApp (hapus untuk semua orang)
  if (containsWhatsappGroupInviteLink(urlCheckText)) {
    if (msgId) rememberBoundedId(processedIncomingMsgIds, msgId);
    const isFromConnectedAccount = Boolean(msg?.key?.fromMe);
    const offenderMentionJid = participantRaw || resolvedPhoneJid || '';
    const offenderUser = offenderMentionJid.split(':')[0].split('@')[0];
    const offendDeleteKey = {
      remoteJid,
      fromMe: isFromConnectedAccount,
      id: msgId || msg?.key?.id,
      ...(!isFromConnectedAccount && (participantRaw || resolvedPhoneJid)
        ? { participant: participantRaw || resolvedPhoneJid }
        : {})
    };

    const perms = await inspectGroupModerationPermissions({
      sock,
      groupJid: remoteJid,
      senderCandidates,
      fromMe: isFromConnectedAccount,
      botCandidates,
      ownerCandidates
    });

    if (!isFromConnectedAccount && perms.botFoundInGroup && !perms.isBotGroupAdmin) {
      await sendModerationGroupReply(sock, remoteJid, {
        text: offenderUser
          ? `⚠️ @${offenderUser} Link grup WhatsApp dilarang, tetapi Bot belum dijadikan Admin Grup untuk menghapus pesan ini.`
          : '⚠️ Link grup WhatsApp dilarang, tetapi Bot belum dijadikan Admin Grup untuk menghapus pesan ini.',
        ...(offenderMentionJid ? { mentions: [offenderMentionJid] } : {})
      });
      logBotRuntime('WARN', `🚫 [WA MOD ANTILINK]: Bot bukan admin di ${remoteJid.slice(0, 20)}, gagal hapus link`);
      return modDone('group_antilink_no_admin');
    }

    try {
      await sock.sendMessage(remoteJid, { delete: offendDeleteKey });
      await sendModerationGroupReply(sock, remoteJid, {
        text: offenderUser
          ? `🚫 @${offenderUser} Link grup WhatsApp tidak diizinkan. Pesan telah dihapus otomatis untuk semua orang.`
          : '🚫 Link grup WhatsApp tidak diizinkan. Pesan telah dihapus otomatis untuk semua orang.',
        ...(offenderMentionJid ? { mentions: [offenderMentionJid] } : {})
      });
      const logId = recordGroupModerationOutbox({
        triggerSource: 'group_antilink',
        remoteJid,
        senderName: msg?.pushName || offenderUser || 'Member Grup',
        summary: `Auto-Hapus Link Grup WA oleh @${offenderUser || 'member'}`
      });
      logBotRuntime('INFO', `🛡️ [WA MOD ANTILINK]: Dihapus link WA dari @${offenderUser || '?'} di ${remoteJid.slice(0, 20)}`);
      return modDone('group_antilink', { logId });
    } catch (err) {
      logBotRuntime('WARN', `🚫 [WA MOD ANTILINK ERROR]: ${err?.message || err}`);
      await sendModerationGroupReply(sock, remoteJid, {
        text: '⚠️ Gagal menghapus pesan link grup WhatsApp. Pastikan Bot sudah menjadi Admin Grup.'
      }).catch(() => {});
      return modDone('group_antilink_error');
    }
  }

  // 0b. Auto-Moderasi AI Vision: Foto/Video 18+ Pornografi ATAU Foto/Video Judi Online (Mahjong/Slot/Judol) -> Hapus + Kick
  if (
    incomingMediaMeta &&
    typeof getPreparedGeminiMedia === 'function' &&
    typeof nsfwModeratorFn === 'function' &&
    (hasCustomNsfwHook || resolveEffectiveGeminiKey())
  ) {
    const mediaPart = await getPreparedGeminiMedia();
    if (mediaPart) {
      const modRes = await nsfwModeratorFn({
        mediaPart,
        caption: incomingText,
        primaryModel: primaryAiModel
      }).catch(() => null);

      const isJudolViolation = Boolean(modRes?.isJudol || modRes?.category === 'gambling_judol');
      const isNsfwViolation = Boolean(modRes?.isNsfw18Plus);
      if (modRes?.isViolation || isJudolViolation || isNsfwViolation) {
        return enforceGroupDeleteAndKick({
          sock,
          msg,
          msgId,
          remoteJid,
          senderCandidates,
          botCandidates,
          ownerCandidates,
          participantRaw,
          resolvedPhoneJid,
          actionName: isJudolViolation ? 'group_mod_judol' : 'group_mod_nsfw',
          triggerSource: isJudolViolation ? 'group_mod_judol' : 'group_mod_nsfw',
          category: modRes?.category || (isJudolViolation ? 'gambling_judol' : 'sexual_18plus'),
          violationLabel: isJudolViolation ? 'media Judi Online / Slot (Judol)' : 'media 18+ / pornografi',
          reasonDetail: modRes?.reason || ''
        });
      }
    }
  }

  // 0c. Auto-Moderasi Situs / Link / Promosi Judi Online (Judol) dalam Teks & URL -> Hapus + Kick
  if (urlCheckText) {
    let judolTextFlag = false;
    let judolTextReason = '';
    if (containsObviousJudolSpam(urlCheckText)) {
      judolTextFlag = true;
      judolTextReason = 'Tautan / promosi situs judi online (Judol)';
    } else if (
      shouldInspectTextForJudolAi(urlCheckText) &&
      typeof textJudolModeratorFn === 'function' &&
      (hasCustomTextJudolHook || resolveEffectiveGeminiKey())
    ) {
      const judolAi = await textJudolModeratorFn({
        text: urlCheckText,
        primaryModel: primaryAiModel
      }).catch(() => null);
      if (judolAi?.isJudol) {
        judolTextFlag = true;
        judolTextReason = judolAi.reason || 'Tautan / promosi situs judi online (AI)';
      }
    }

    if (judolTextFlag) {
      return enforceGroupDeleteAndKick({
        sock,
        msg,
        msgId,
        remoteJid,
        senderCandidates,
        botCandidates,
        ownerCandidates,
        participantRaw,
        resolvedPhoneJid,
        actionName: 'group_mod_judol',
        triggerSource: 'group_mod_judol',
        category: 'gambling_judol',
        violationLabel: 'link / promosi Judi Online (Judol)',
        reasonDetail: judolTextReason
      });
    }
  }

  // 0c. Perintah Admin: "hapus"/".del" (reply pesan) atau "kick" (tag @member / reply pesan)
  const modCmd = parseGroupModerationCommand(incomingText, ctxInfo);
  if (!modCmd) return null;

  if (msgId) rememberBoundedId(processedIncomingMsgIds, msgId);
  const perms = await inspectGroupModerationPermissions({
    sock,
    groupJid: remoteJid,
    senderCandidates,
    fromMe: Boolean(msg?.key?.fromMe),
    botCandidates,
    ownerCandidates
  });

  if (!perms.authorized) {
    await sendModerationGroupReply(
      sock,
      remoteJid,
      { text: '❌ Perintah moderasi grup hanya bisa digunakan oleh Admin.' },
      { quoted: msg }
    );
    logBotRuntime('INFO', `🔒 [WA MOD DENIED]: ${modCmd.type} ditolak (bukan admin) di ${remoteJid.slice(0, 20)}`);
    return modDone('group_mod_denied');
  }

  if (modCmd.type === 'delete') {
    const quotedDeleteKey = buildQuotedDeleteKey({
      groupJid: remoteJid,
      ctxInfo,
      botCandidates,
      botSentMessageIds
    });
    if (!quotedDeleteKey) return null;

    if (!quotedDeleteKey.fromMe && perms.botFoundInGroup && !perms.isBotGroupAdmin) {
      await sendModerationGroupReply(
        sock,
        remoteJid,
        { text: '⚠️ Gagal menghapus pesan member: Bot belum dijadikan Admin Grup.' },
        { quoted: msg }
      );
      return modDone('group_delete_no_admin');
    }

    try {
      await sock.sendMessage(remoteJid, { delete: quotedDeleteKey });
      const logId = recordGroupModerationOutbox({
        triggerSource: 'group_mod_delete',
        remoteJid,
        senderName: msg?.pushName || 'Admin Grup',
        summary: `Pesan dihapus oleh Admin (${quotedDeleteKey.id})`
      });
      logBotRuntime('INFO', `🗑️ [WA MOD DELETE]: Pesan ${quotedDeleteKey.id} dihapus oleh Admin di ${remoteJid.slice(0, 20)}`);
      return modDone('group_mod_delete', { deletedMessageId: quotedDeleteKey.id, logId });
    } catch (err) {
      logBotRuntime('WARN', `🗑️ [WA MOD DELETE ERROR]: ${err?.message || err}`);
      await sendModerationGroupReply(
        sock,
        remoteJid,
        { text: '⚠️ Gagal menghapus pesan. Pastikan Bot adalah Admin Grup.' },
        { quoted: msg }
      ).catch(() => {});
      return modDone('group_delete_error');
    }
  }

  if (modCmd.type === 'kick') {
    const { targets, skippedProtected } = resolveKickTargets({
      ctxInfo,
      participants: perms.participants,
      botCandidates,
      senderCandidates
    });

    if (targets.length === 0) {
      const replyMsg = skippedProtected.some((s) => s.reason === 'superadmin')
        ? '⚠️ Pembuat (Superadmin) grup tidak dapat di-kick.'
        : skippedProtected.some((s) => s.reason === 'bot_self')
        ? '⚠️ Bot tidak bisa meng-kick dirinya sendiri.'
        : skippedProtected.some((s) => s.reason === 'sender_self')
        ? '⚠️ Anda tidak bisa meng-kick diri sendiri.'
        : '⚠️ Tag @member atau reply pesan member yang ingin di-kick.';
      await sendModerationGroupReply(sock, remoteJid, { text: replyMsg }, { quoted: msg });
      return modDone('group_kick_no_target');
    }

    if (perms.botFoundInGroup && !perms.isBotGroupAdmin) {
      await sendModerationGroupReply(
        sock,
        remoteJid,
        { text: '⚠️ Gagal kick member: Bot belum dijadikan Admin Grup.' },
        { quoted: msg }
      );
      return modDone('group_kick_no_admin');
    }

    try {
      const execKick = await executeGroupRemoveParticipants({ sock, remoteJid, targets });
      if (!execKick.ok) {
        await sendModerationGroupReply(
          sock,
          remoteJid,
          {
            text: execKick.isPermErr
              ? '⚠️ Gagal kick member: Bot harus menjadi Admin Grup.'
              : `⚠️ Gagal kick member (${execKick.failedItems.map((i) => i.status).join(', ')}).`
          },
          { quoted: msg }
        );
        return modDone('group_kick_failed');
      }

      const effectiveKicked = execKick.kickedJids;
      const mentionTags = effectiveKicked
        .map((j) => `@${String(j).split(':')[0].split('@')[0]}`)
        .join(', ');

      await sendModerationGroupReply(sock, remoteJid, {
        text: `👢 Member ${mentionTags} telah dikeluarkan (kick) dari grup oleh Admin.`,
        mentions: effectiveKicked
      });
      const logId = recordGroupModerationOutbox({
        triggerSource: 'group_mod_kick',
        remoteJid,
        senderName: msg?.pushName || 'Admin Grup',
        summary: `Kick ${mentionTags} oleh Admin`
      });
      logBotRuntime('INFO', `👢 [WA MOD KICK]: ${mentionTags} dikeluarkan oleh Admin di ${remoteJid.slice(0, 20)}`);
      return modDone('group_mod_kick', { kickedJids: effectiveKicked, logId });
    } catch (err) {
      logBotRuntime('WARN', `👢 [WA MOD KICK ERROR]: ${err?.message || err}`);
      await sendModerationGroupReply(
        sock,
        remoteJid,
        { text: '⚠️ Gagal meng-kick member. Pastikan Bot adalah Admin Grup & target masih berada di grup.' },
        { quoted: msg }
      ).catch(() => {});
      return modDone('group_kick_error');
    }
  }

  return null;
}

async function handleVideoToAudioMessage({
  sock,
  msg,
  msgId,
  remoteJid,
  isGroup,
  resolvedPhoneJid,
  videoAudioReq,
  downloadMediaFn
}) {
  if (msgId) rememberBoundedId(processedIncomingMsgIds, msgId);

  if (videoAudioReq.source === 'missing_video' || !videoAudioReq.targetMsg) {
    await sendModerationGroupReply(
      sock,
      remoteJid,
      {
        text: '🎥 Kirim video dengan caption *.audio*, atau reply video yang ingin diubah menjadi MP3 320kbps.'
      },
      { quoted: msg }
    );
    return { handled: true, remoteJid, isGroup, action: 'video_to_audio_missing' };
  }

  try {
    const converted = await downloadAndConvertWaVideoToMp3({
      sock,
      targetMsg: videoAudioReq.targetMsg,
      meta: videoAudioReq.meta,
      logger: WA_LOGGER,
      ...(downloadMediaFn ? { downloadMediaFn } : {})
    });

    await sendModerationGroupReply(
      sock,
      remoteJid,
      {
        audio: converted.mp3Buffer,
        mimetype: 'audio/mpeg',
        ptt: false,
        ...(converted.durationSeconds > 0 ? { seconds: converted.durationSeconds } : {})
      },
      { quoted: msg }
    );

    const nowIso = new Date().toISOString();
    const senderDigits = String(resolvedPhoneJid || (!isGroup ? remoteJid : msg?.key?.participant || ''))
      .split(':')[0]
      .split('@')[0]
      .replace(/\D/g, '');
    const senderNorm = normalizeIndonesianWaPhone(senderDigits);
    const displayTarget = isGroup
      ? `Grup (${String(remoteJid || '').split('@')[0].slice(-6)})`
      : senderNorm.isValid
      ? senderNorm.display08
      : senderDigits || String(remoteJid || '').split('@')[0];

    const logEntry = {
      id: `va_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orderId: 'MOD-MP3',
      customerName: String(msg?.pushName || '').trim() || (isGroup ? 'Grup WhatsApp' : 'Chat Pribadi WA'),
      phone: displayTarget,
      cleanPhone: senderNorm.isValid ? senderNorm.intl62 : senderDigits,
      message: `Konversi Video -> MP3 320kbps (${converted.durationSeconds || '?'}s)`,
      triggerSource: 'media_video_to_mp3',
      hasReceiptImage: false,
      status: 'sent',
      createdAt: nowIso,
      sentAt: nowIso,
      error: ''
    };
    botState.sentCount = (Number(botState.sentCount) || 0) + 1;
    recentOutboxLogs = sanitizeOutboxForState([logEntry, ...recentOutboxLogs]);
    fbRequest(`${WA_OUTBOX_PATH}/${logEntry.id}`, 'PUT', logEntry).catch(() => {});
    syncStateToCloudAndSocket().catch(() => {});

    logBotRuntime(
      'INFO',
      `🎵 [WA VIDEO->MP3]: Berhasil konversi video -> MP3 320kbps (${Math.round(converted.outputBytes / 1024)} KB, ${converted.durationSeconds}s) via ${videoAudioReq.source}`
    );
    return {
      handled: true,
      remoteJid,
      isGroup,
      action: 'video_to_mp3_320',
      source: videoAudioReq.source,
      durationSeconds: converted.durationSeconds,
      outputBytes: converted.outputBytes,
      logId: logEntry.id
    };
  } catch (err) {
    logBotRuntime('WARN', `🎵 [WA VIDEO->MP3 ERROR]: ${err?.code || err?.message || err}`);
    const errText =
      err?.code === 'VIDEO_TOO_LARGE'
        ? '⚠️ Ukuran video terlalu besar (maksimal 64 MB).'
        : err?.code === 'NO_AUDIO_TRACK'
        ? '⚠️ Video ini tidak memiliki audio/suara, tidak dapat diubah ke MP3.'
        : '⚠️ Gagal mengubah video ke MP3 320kbps. Coba kirim ulang videonya dengan caption *.audio*.';
    await sendModerationGroupReply(sock, remoteJid, { text: errText }, { quoted: msg }).catch(() => {});
    return { handled: true, remoteJid, isGroup, action: 'video_to_mp3_error', error: err?.code || err?.message };
  }
}

/**
 * Menyambut member baru yang masuk ke grup WhatsApp secara otomatis:
 * membuat foto banner PNG (Foto & Nama Grup di atas, lingkaran foto member,
 * Nama WA, Nomor HP, ID Member) + caption "Selamat datang kak @..." + sambutan AI.
 */
export async function handleGroupParticipantsUpdate(event = {}, sockOverride = null) {
  const targetSock = sockOverride || waSock;
  if (!targetSock) return [];
  const action = String(event?.action || '').trim().toLowerCase();
  const groupJid = String(event?.id || '').trim();
  if (action !== 'add' || !groupJid.endsWith('@g.us')) return [];

  const groupAllowed = await isAllowedBotGroup({
    sock: targetSock,
    groupJid,
    metadataCache: groupMetadataCache
  });
  if (!groupAllowed) {
    return [];
  }

  const list = Array.isArray(event?.participants) ? event.participants : [];
  if (list.length === 0) return [];

  const aiCfg = getWhatsappAiConfig();
  if (aiCfg && aiCfg.enabled === false) return [];

  const sockDigits = String(
    targetSock?.user?.id || targetSock?.authState?.creds?.me?.id || botState.connectedNumber || botState.botPhone || ''
  )
    .split(':')[0]
    .split('@')[0]
    .replace(/\D/g, '')
    .replace(/^0/, '62');
  const sockLidUser = String(
    targetSock?.user?.lid || targetSock?.authState?.creds?.me?.lid || ''
  )
    .split(':')[0]
    .split('@')[0];

  const nowMs = Date.now();
  for (const [k, ts] of recentWelcomedMembers.entries()) {
    if (nowMs - ts > 45000) recentWelcomedMembers.delete(k);
  }

  let cachedGroupMeta = null;
  if (targetSock?.groupMetadata) {
    try {
      cachedGroupMeta = await Promise.race([
        targetSock.groupMetadata(groupJid),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000))
      ]);
    } catch (_) {}
  }

  const welcomedResults = [];
  const apiKey = resolveEffectiveGeminiKey();

  for (const rawParticipant of list) {
    try {
      const rawObj =
        rawParticipant && typeof rawParticipant === 'object'
          ? rawParticipant
          : { id: String(rawParticipant || '').trim() };
      const pid = String(rawObj.id || rawObj.lid || rawObj.phoneNumber || '').split(':')[0].trim();
      const pnUser = String(rawObj.phoneNumber || '').split(':')[0].split('@')[0].replace(/\D/g, '');
      const pidUser = pid.split('@')[0];
      if (!pid) continue;

      const isBotSelf = Boolean(
        (sockDigits && (pidUser === sockDigits || pnUser === sockDigits)) ||
          (sockLidUser && pidUser === sockLidUser)
      );
      if (isBotSelf) continue;

      const dedupeKey = `${groupJid}:${pid}`;
      const lastWelcomedAt = recentWelcomedMembers.get(dedupeKey) || 0;
      if (nowMs - lastWelcomedAt < 45000) continue;
      recentWelcomedMembers.set(dedupeKey, nowMs);

      const profileData = await resolveGroupMemberWelcomeData({
        sock: targetSock,
        groupJid,
        participant: rawParticipant,
        contactCache: contactProfileCache,
        groupMetadataCache: cachedGroupMeta
      });

      const [bannerBuffer, aiGreeting] = await Promise.all([
        Promise.resolve(renderGroupWelcomeBannerPngBuffer(profileData)),
        generateGroupWelcomeAiMessage({
          apiKey,
          groupName: profileData.groupName,
          memberName: profileData.memberName
        })
      ]);

      const caption = buildGroupWelcomeCaption({
        mentionHandle: profileData.mentionHandle,
        aiGreeting
      });

      const payload = {
        image: bannerBuffer,
        mimetype: 'image/png',
        fileName: `Welcome_${String(profileData.memberName || 'Member').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28)}.png`,
        caption,
        ...(profileData.mentionJid ? { mentions: [profileData.mentionJid] } : {})
      };

      const sentRes = await targetSock.sendMessage(groupJid, payload);
      if (sentRes?.key?.id) {
        rememberBoundedId(botSentMessageIds, sentRes.key.id);
        rememberMessageForRetry(sentRes.key, sentRes.message);
      }

      const logEntry = {
        id: `wlc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        orderId: 'WELCOME-GRUP',
        customerName: profileData.memberName,
        phone: `${profileData.groupName} (${profileData.memberPhone})`,
        cleanPhone: profileData.memberId,
        message: `Banner Sambutan Member Baru: ${profileData.memberName}`,
        triggerSource: 'group_welcome',
        hasReceiptImage: true,
        status: 'sent',
        createdAt: new Date().toISOString(),
        sentAt: new Date().toISOString(),
        error: ''
      };

      botState.sentCount = (Number(botState.sentCount) || 0) + 1;
      recentOutboxLogs = sanitizeOutboxForState([logEntry, ...recentOutboxLogs]);
      fbRequest(`${WA_OUTBOX_PATH}/${logEntry.id}`, 'PUT', logEntry).catch(() => {});
      syncStateToCloudAndSocket().catch(() => {});

      logBotRuntime(
        'INFO',
        `🎉 [WA WELCOME]: "${profileData.memberName}" (${profileData.memberPhone} | ${profileData.memberId}) disambut di "${profileData.groupName}"`
      );
      welcomedResults.push({
        groupJid,
        memberName: profileData.memberName,
        memberPhone: profileData.memberPhone,
        memberId: profileData.memberId,
        mentionJid: profileData.mentionJid,
        logId: logEntry.id
      });
    } catch (wErr) {
      logBotRuntime('ERR', `❌ [WA WELCOME ITEM ERR]: ${wErr?.message || wErr}`);
    }
  }

  return welcomedResults;
}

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
        waSock.ev.removeAllListeners?.('messages.upsert');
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
    const {
      useMultiFileAuthState,
      DisconnectReason,
      fetchLatestBaileysVersion,
      Browsers,
      makeCacheableSignalKeyStore
    } = baileys;

    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let version;
    try {
      const latest = await Promise.race([
        fetchLatestBaileysVersion(),
        new Promise((resolve) => setTimeout(() => resolve(null), 2500))
      ]);
      version = latest?.version;
    } catch (_) {}

    const wrappedAuth =
      typeof makeCacheableSignalKeyStore === 'function'
        ? {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, WA_LOGGER)
          }
        : state;

    const sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: wrappedAuth,
      browser: Browsers.ubuntu('ChaizStoreBot'),
      printQRInTerminal: false,
      logger: WA_LOGGER,
      syncFullHistory: false,
      markOnlineOnConnect: true,
      msgRetryCounterCache,
      cachedGroupMetadata: async (jid) => groupMetadataCache.get(jid),
      getMessage: async (key) => {
        if (!key?.remoteJid || !key?.id) return undefined;
        return recentMessagesByKey.get(`${key.remoteJid}:${key.id}`);
      }
    });

    waSock = sock;

    sock.ev.on('creds.update', async () => {
      if (sock !== waSock) return;
      try {
        await saveCreds();
      } catch (_) {}
    });

    sock.ev.on('contacts.upsert', (contacts = []) => {
      if (sock !== waSock) return;
      for (const c of contacts) rememberContactProfile(c);
    });

    sock.ev.on('contacts.update', (updates = []) => {
      if (sock !== waSock) return;
      for (const c of updates) rememberContactProfile(c);
    });

    sock.ev.on('groups.upsert', (groups = []) => {
      if (sock !== waSock) return;
      for (const g of groups) rememberGroupMetadata(g);
    });

    sock.ev.on('groups.update', (updates = []) => {
      if (sock !== waSock) return;
      for (const g of updates) rememberGroupMetadata(g);
    });

    sock.ev.on('group-participants.update', (event) => {
      if (sock !== waSock) return;
      const evJid = String(event?.id || '').trim();
      if (evJid.endsWith('@g.us') && typeof sock?.groupMetadata === 'function') {
        sock.groupMetadata(evJid).then((m) => rememberGroupMetadata(m)).catch(() => {});
      }
      logBotRuntime(
        'INFO',
        `👥 [WA GROUP UPDATE]: action=${event?.action || '-'} group=${String(event?.id || '-').slice(0, 28)} count=${Array.isArray(event?.participants) ? event.participants.length : 0}`
      );
      handleGroupParticipantsUpdate(event, sock).catch((err) => {
        logBotRuntime('ERR', `❌ [WA WELCOME ERR]: ${err?.message || err}`);
      });
    });

    sock.ev.on('messages.upsert', (upsert) => {
      if (sock !== waSock) return;
      const msgs = Array.isArray(upsert?.messages) ? upsert.messages : [];
      const first = msgs[0];
      logBotRuntime(
        'INFO',
        `📥 [WA RAW UPSERT]: type=${upsert?.type || '-'} count=${msgs.length} firstJid=${String(first?.key?.remoteJid || '-').slice(0, 28)} fromMe=${Boolean(first?.key?.fromMe)}`
      );
      handleIncomingWaMessages(upsert, sock).catch((err) => {
        logBotRuntime('ERR', `❌ [WA UPSERT ERR]: ${err?.message || err}`);
      });
    });

    sock.ev.on('connection.update', async (update) => {
      if (sock !== waSock) return;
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
        logBotRuntime('INFO', `✅ [WA Bot 24 Jam]: Terhubung sebagai ${botState.connectedNumber || rawJid}`);
        await syncStateToCloudAndSocket();
        refreshParticipatingGroups(sock).catch(() => {});
        flushPendingOutboxJobs().catch(() => {});
      }

      if (connection === 'close') {
        const statusCode =
          lastDisconnect?.error?.output?.statusCode ??
          lastDisconnect?.error?.statusCode ??
          0;
        const closeReason = lastDisconnect?.error?.message || '';
        const isLoggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;
        const isReplaced = statusCode === DisconnectReason.connectionReplaced || statusCode === 440;
        logBotRuntime('WARN', `🔌 [WA CLOSE]: code=${statusCode} reason="${closeReason}"`);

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
          const delayMs = isRestartRequired ? 600 : isReplaced ? 15000 : 3500;
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            startBaileysConnection({ resetAuth: false }).catch(() => {});
          }, delayMs);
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
      const checkRes = await Promise.race([
        waSock.onWhatsApp(candidateJid),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000))
      ]);
      if (Array.isArray(checkRes) && checkRes[0]?.jid) {
        targetJid = checkRes[0].jid;
      }
    } catch (_) {}

    const captionText = String(job.message || '').trim();
    const safeMeta = sanitizeReceiptMeta(job.receiptMeta, job);
    let sentAsImage = false;
    let sentRes = null;

    if (job.sendPaymentImage || job.triggerSource === 'payment_test') {
      try {
        const payMedia = getPaymentImageMedia(paymentConfig);
        if (payMedia) {
          sentRes = await waSock.sendMessage(targetJid, {
            image: payMedia.buffer,
            mimetype: payMedia.mimetype,
            caption: captionText || paymentConfig.message || DEFAULT_PAYMENT_MESSAGE
          });
          sentAsImage = true;
        }
      } catch (payImgErr) {
        console.warn('[WA BOT] Gagal kirim foto Payment Tes, fallback teks:', payImgErr?.message || payImgErr);
      }
    }

    if (!sentAsImage && safeMeta) {
      try {
        const pngBuffer = renderInvoiceReceiptPngBuffer(safeMeta);
        const safeFileId = String(job.orderId || job.id || 'nota').replace(/[^a-zA-Z0-9_-]/g, '');
        sentRes = await waSock.sendMessage(targetJid, {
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
      sentRes = await waSock.sendMessage(targetJid, { text: textBody });
    }
    if (sentRes?.key?.id) {
      rememberBoundedId(botSentMessageIds, sentRes.key.id);
      rememberMessageForRetry(sentRes.key, sentRes.message);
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
  sendPaymentImage = false,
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
    ...(sendPaymentImage ? { sendPaymentImage: true, hasReceiptImage: true } : {}),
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

async function syncPaymentConfigFromCloud() {
  try {
    const cloudCfg = await fbRequest(WA_PAYMENT_CONFIG_PATH, 'GET');
    if (!cloudCfg || typeof cloudCfg !== 'object') return;
    const cloudMs = Date.parse(cloudCfg.updatedAt || '');
    const localMs = Date.parse(paymentConfig.updatedAt || '');
    if (!paymentConfig.updatedAt || (!isNaN(cloudMs) && (isNaN(localMs) || cloudMs > localMs))) {
      await saveWhatsappPaymentConfig(cloudCfg, { skipCloud: true });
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
    await syncPaymentConfigFromCloud();
    await syncAiConfigFromCloud(ioRef);
    await flushPendingOutboxJobs();
  } catch (_) {}
}

function startFirebaseSseBridge() {
  const sseUrl = `${FIREBASE_DB_URL}/chaiz_wa_bot.json`;
  const connectStream = async () => {
    const ac = new AbortController();
    let idleTimer = null;
    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => ac.abort(), 70000);
    };
    try {
      resetIdle();
      const res = await fetch(sseUrl, {
        headers: { Accept: 'text/event-stream' },
        signal: ac.signal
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
        resetIdle();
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
            if (
              parsed &&
              (parsed.path?.includes('command') ||
                parsed.path?.includes('outbox') ||
                parsed.path?.includes('payment_config') ||
                parsed.path?.includes('ai_config') ||
                parsed.path === '/')
            ) {
              await pollCloudCommandAndOutbox();
            }
          } catch (_) {}
        }
      }
    } catch (_) {
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      isSseConnected = false;
    }
    setTimeout(connectStream, 6000);
  };
  connectStream().catch(() => {});
}

export function getWhatsappBotStatusSnapshot({ includeAiSecret = false } = {}) {
  return {
    state: {
      ...botState,
      isWorkerOnline: true
    },
    outbox: recentOutboxLogs,
    paymentConfig: getWhatsappPaymentConfig(),
    aiConfig: getWhatsappAiConfig({ includeSecret: Boolean(includeAiSecret) })
  };
}

export { getWhatsappAiConfig, saveWhatsappAiConfig, runAiPreviewReply };

export async function initWhatsappBotWorker(io = null) {
  ioRef = io;
  try {
    await syncPaymentConfigFromCloud();
    if (!fs.existsSync(PAYMENT_CONFIG_FILE)) {
      persistLocalPaymentConfig(paymentConfig);
    }
    await syncAiConfigFromCloud(ioRef);
    const existingCloudCfg = await fbRequest(WA_PAYMENT_CONFIG_PATH, 'GET');
    if (!existingCloudCfg) {
      await fbRequest(WA_PAYMENT_CONFIG_PATH, 'PUT', paymentConfig).catch(() => {});
    }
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

  // Watchdog: jika sesi seharusnya aktif tapi socket terhenti tanpa timer reconnect, bangkitkan otomatis
  setInterval(() => {
    if (
      botState.shouldStayActive &&
      hasSavedCredentials() &&
      botState.status !== 'connected' &&
      botState.status !== 'waiting_qr' &&
      !isStartingSocket &&
      !reconnectTimer
    ) {
      logBotRuntime('WARN', `🩺 [WA WATCHDOG]: Memulihkan koneksi socket dari status=${botState.status}`);
      startBaileysConnection({ resetAuth: false }).catch(() => {});
    }
  }, 60000);
}
