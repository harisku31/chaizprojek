// ===================================================================
// CHAIZSTORE TRANSACTIONS & REVIEWS ENGINE
// Realtime sync via Firebase Cloud Database + localStorage + BroadcastChannel
// PRIVATE USER DATABASE ARCHITECTURE: 1 Akun = 1 Riwayat Privat di Firebase
// ===================================================================

import {
  writeToFirebase,
  updateInFirebase,
  readFromFirebase,
  deleteFromFirebase,
  listenToFirebase
} from './firebase.js';
import {
  fetchUserTransactionsFromSql,
  fetchAllTransactionsFromSql,
  createTransactionInSql,
  updateTransactionInSql,
  refundTransactionInSql,
  deleteTransactionProofInSql,
  deleteTransactionInSql,
  clearAllTransactionsInSql
} from './sqlApi.js';
import { STORE_CLOSURE_CONFIG } from '../data/config.js';
import { claimVaultAccountsForInstantOrder } from './productDatabase.js';
import { formatWhatsAppFulfillMessage, formatWhatsAppReceiptCaption, normalizeIndonesianWaPhone } from './format.js';
import { buildInvoiceReceiptMeta } from './invoiceReceipt.js';
import { sendWaBotReceiptViaSql } from './sqlApi.js';

const STORAGE_KEY_TRX = 'chaiz_transactions';
const STORAGE_KEY_USER_PREFIX = 'chaiz_user_trx_';
const STORAGE_KEY_REVIEWS = 'chaiz_customer_reviews';
const CHANNEL_NAME = 'chaiz_admin_sync';
const FIREBASE_PATH_TRX = 'transactions';
const FIREBASE_PATH_USER_TRX = 'user_transactions';
const FIREBASE_PATH_REVIEWS = 'customer_reviews';
const FIREBASE_PATH_ORDERS_PULSE = 'chaiz_orders_pulse';

let lastSeenOrdersPulseMs = 0;

function mergeSingleTrxIntoLocalLists(trx) {
  if (!trx || !trx.id) return getTransactions();
  const transactions = getTransactions();
  let found = false;
  const nextList = transactions.map((t) => {
    if (t && t.id === trx.id) {
      found = true;
      return { ...t, ...trx };
    }
    return t;
  });
  if (!found) {
    nextList.unshift(trx);
  }
  saveTransactions(nextList, { broadcast: false });

  const userKey =
    trx.userKey ||
    trx.userId ||
    (trx.customerEmail && trx.customerEmail !== '-'
      ? getUserKey({ email: trx.customerEmail, name: trx.customerName })
      : null);
  if (userKey) {
    const userTrxList = getUserTransactions({ id: userKey, email: trx.customerEmail });
    let foundU = false;
    const nextUserList = userTrxList.map((t) => {
      if (t && t.id === trx.id) {
        foundU = true;
        return { ...t, ...trx };
      }
      return t;
    });
    if (!foundU) nextUserList.unshift(trx);
    saveUserTransactions({ id: userKey }, nextUserList, { broadcast: false });
  }
  return nextList;
}

async function emitOrdersPulse(orderId, status) {
  try {
    const nowMs = Date.now();
    lastSeenOrdersPulseMs = Math.max(lastSeenOrdersPulseMs, nowMs);
    await writeToFirebase(FIREBASE_PATH_ORDERS_PULSE, {
      lastOrderId: String(orderId || '').trim(),
      status: String(status || 'updated').trim(),
      updatedAtMs: nowMs
    });
  } catch {}
}

async function syncOrderMutationToFirebase({ id, userKey, patchData, fullTrx }) {
  const patchGlobal = async () => {
    const res = await updateInFirebase(`${FIREBASE_PATH_TRX}/${id}`, patchData).catch(() => null);
    if (!res || !res.success) {
      await writeToFirebase(`${FIREBASE_PATH_TRX}/${id}`, fullTrx).catch(() => {});
    }
  };
  const tasks = [patchGlobal(), emitOrdersPulse(id, patchData.status || fullTrx?.status || 'updated')];
  if (userKey) {
    tasks.push(
      (async () => {
        const resU = await updateInFirebase(`${FIREBASE_PATH_USER_TRX}/${userKey}/${id}`, patchData).catch(() => null);
        if (!resU || !resU.success) {
          await writeToFirebase(`${FIREBASE_PATH_USER_TRX}/${userKey}/${id}`, fullTrx).catch(() => {});
        }
      })()
    );
  }
  await Promise.allSettled(tasks);
}

/**
 * Tarik 1 pesanan spesifik dari Firebase & gabungkan ke state lokal secara instan (<50ms).
 */
export async function syncSingleTransactionFromCloud(orderId) {
  if (!orderId) return null;
  try {
    const cloudTrx = await readFromFirebase(`${FIREBASE_PATH_TRX}/${orderId}`, { ttlMs: 0 });
    if (cloudTrx && cloudTrx.id) {
      const updatedList = mergeSingleTrxIntoLocalLists(cloudTrx);
      broadcastSync('TRANSACTIONS_UPDATED', updatedList);
      return { trx: cloudTrx, list: updatedList };
    }
  } catch {}
  return null;
}

/**
 * Cek sinyal ringan (~70 byte) untuk mendeteksi pesanan baru/selesai dari perangkat lain (HP <-> Laptop)
 * tanpa mengunduh seluruh database transaksi & foto bukti berulang-ulang.
 */
export async function checkOrdersPulseAndSync() {
  try {
    const pulse = await readFromFirebase(FIREBASE_PATH_ORDERS_PULSE, { ttlMs: 0 });
    if (!pulse || typeof pulse !== 'object' || !pulse.lastOrderId) {
      return { changed: false };
    }
    const pulseMs = Number(pulse.updatedAtMs) || 0;
    const localList = getTransactions();
    const localHit = localList.find((t) => t && t.id === pulse.lastOrderId);
    const localDiffers = !localHit || (pulse.status && localHit.status !== pulse.status);

    if (pulseMs > lastSeenOrdersPulseMs || localDiffers) {
      lastSeenOrdersPulseMs = Math.max(lastSeenOrdersPulseMs, pulseMs);
      const single = await syncSingleTransactionFromCloud(pulse.lastOrderId);
      if (single?.list) {
        return { changed: true, trx: single.trx, list: single.list };
      }
      const fullList = await syncTransactionsFromCloud();
      return { changed: true, list: fullList };
    }
  } catch {}
  return { changed: false };
}

// Database awal transaksi harus KOSONG (0 demo order) agar riwayat akun baru benar-benar bersih & privat
const INITIAL_TRANSACTIONS = [];

// Masa simpan bukti transfer: 2 Hari (48 Jam) dalam milidetik
export const PROOF_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;

// ===================================================================
// USER IDENTITY & PRIVACY HELPERS
// ===================================================================

/**
 * ID pesanan terbaru yang dibuat di perangkat ini (untuk notifikasi & sinkronisasi instan)
 */
export function getRecentOrderIds() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem('chaiz_recent_order_ids');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function addRecentOrderId(id) {
  if (!id || typeof window === 'undefined') return;
  try {
    const existing = getRecentOrderIds();
    const updated = [id, ...existing.filter((x) => x !== id)].slice(0, 50);
    localStorage.setItem('chaiz_recent_order_ids', JSON.stringify(updated));
  } catch {}
}

/**
 * Generate atau ambil ID unik user yang konsisten berdasarkan email/ID
 */
export function getUniqueUserId(user) {
  if (!user) return `usr_${Date.now()}`;
  if (user.id && String(user.id).startsWith('usr_')) return user.id;
  const rawKey = (user.email || user.name || 'guest').toLowerCase().trim();
  let hash = 0;
  for (let i = 0; i < rawKey.length; i++) {
    hash = (hash << 5) - hash + rawKey.charCodeAt(i);
    hash |= 0;
  }
  return `usr_${Math.abs(hash).toString(36)}`;
}

/**
 * Mendapatkan User Key yang aman sebagai path node Firebase RTDB
 */
export function getUserKey(userOrEmail) {
  if (!userOrEmail) return null;
  if (typeof userOrEmail === 'string') {
    if (userOrEmail.startsWith('usr_')) return userOrEmail;
    return getUniqueUserId({ email: userOrEmail });
  }
  if (userOrEmail.id && String(userOrEmail.id).startsWith('usr_')) {
    return userOrEmail.id;
  }
  return getUniqueUserId(userOrEmail);
}

/**
 * Memeriksa apakah sebuah transaksi benar-benar milik user tertentu (Strict Isolation)
 */
export function isOrderOwnedByUser(trx, user) {
  if (!trx || !user) return false;
  const targetEmail = (user.email || '').toLowerCase().trim();
  const trxEmail = (trx.userEmail || trx.customerEmail || '').toLowerCase().trim();

  // ISOLASI KETAT PER AKUN (PRIORITAS EMAIL UTAMA):
  // Jika user yang login memiliki email (login Google / terdaftar):
  // HANYA pesanan dengan email yang sama persis yang diizinkan!
  if (targetEmail) {
    if (trxEmail && trxEmail !== '-' && trxEmail === targetEmail) {
      return true;
    }
    const targetId = user.id || getUserKey(user);
    if (targetId && (trx.userId === targetId || trx.userKey === targetId)) {
      if (!trxEmail || trxEmail === '-' || trxEmail === targetEmail) {
        return true;
      }
    }
    return false;
  }

  // Fallback hanya untuk akun non-email (member username)
  const targetId = user.id || getUserKey(user);
  if (targetId && (trx.userId === targetId || trx.userKey === targetId)) {
    return true;
  }

  return false;
}

/**
 * Cek apakah sebuah transaksi milik user aktif atau pernah dibuat di sesi perangkat ini
 */
export function isOrderBelongsToSession(trx, user) {
  if (!trx) return false;
  if (user && isOrderOwnedByUser(trx, user)) return true;
  const recentIds = getRecentOrderIds();
  if (recentIds.includes(trx.id)) return true;
  return false;
}

/**
 * Cek apakah sebuah transaksi merupakan pesanan produk Toko Seller (bukan produk resmi Admin).
 * Pesanan Seller hanya masuk ke halaman Seller (tidak masuk ke daftar Pesanan Masuk Admin).
 */
export function isSellerOrder(trx) {
  if (!trx || typeof trx !== 'object') return false;
  const sid = String(trx.sellerId || '').trim();
  const sname = String(trx.sellerStoreName || '').trim().toLowerCase();
  return Boolean(sid || (sname && sname !== 'chaizstore official'));
}

// Helper: Broadcast Channel & Custom Event
function broadcastSync(type, data) {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('chaiz_trx_updated', { detail: { type, data } }));
      if ('BroadcastChannel' in window) {
        try {
          const bc = new BroadcastChannel(CHANNEL_NAME);
          bc.postMessage({ type, data, timestamp: Date.now() });
          setTimeout(() => {
            try { bc.close(); } catch {}
          }, 200);
        } catch {}
      }
    }
  } catch (e) {
    // fallback
  }
}

// Helper: Hapus otomatis foto bukti yang sudah lewat dari 2 hari (48 jam)
function purgeExpiredProofs(list) {
  if (!Array.isArray(list)) return [];
  const now = Date.now();

  const sanitized = list.map((trx) => {
    if (trx && trx.proofUrl) {
      const uploadedTime = new Date(trx.proofUploadedAt || trx.createdAt).getTime();
      if (now - uploadedTime > PROOF_MAX_AGE_MS) {
        return {
          ...trx,
          proofUrl: null,
          proofExpired: true,
          proofDeletedReason: 'Foto bukti terhapus otomatis (masa simpan 2 hari telah berakhir)'
        };
      }
    }
    return trx;
  });

  return sanitized;
}

// ===================================================================
// 1. TRANSAKSI PRIVAT PER USER (1 USER = 1 RIWAYAT PRIVAT)
// ===================================================================

/**
 * Mengambil transaksi privat milik user yang sedang login
 * Riwayat akun baru dipastikan KOSONG (0 pesanan)
 */
export function getUserTransactions(user) {
  if (!user) return [];
  const key = getUserKey(user);
  if (!key) return [];

  let list = [];
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_USER_PREFIX}${key}`);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed;
      }
    }
  } catch (e) {}

  // Buang data demo lama yang mungkin tersisa di cache
  list = list.filter((t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2');
  list = list.filter((t) => isOrderOwnedByUser(t, user));

  // Fallback: Jika storage privat kosong, periksa apakah ada pesanan milik user ini di cache umum
  if (list.length === 0) {
    const all = getTransactions();
    const matched = all.filter((t) => isOrderOwnedByUser(t, user));
    if (matched.length > 0) {
      list = matched;
      saveUserTransactions(user, list, { broadcast: false });
    }
  }

  return purgeExpiredProofs(list);
}

/**
 * Menyimpan transaksi privat user ke localStorage terisolasi
 * Mendukung options.broadcast = false untuk penyimpanan tenang tanpa memicu loop reload
 */
export function saveUserTransactions(user, transactions, options = { broadcast: true }) {
  if (!user) return;
  const key = getUserKey(user);
  if (!key) return;

  const sanitized = (transactions || []).filter(
    (t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2'
  );

  try {
    localStorage.setItem(`${STORAGE_KEY_USER_PREFIX}${key}`, JSON.stringify(sanitized));
  } catch (e) {
    try {
      const stripped = sanitized.map((t) => ({
        ...t,
        proofUrl: t.proofUrl && t.proofUrl.length > 500 ? null : t.proofUrl
      }));
      localStorage.setItem(`${STORAGE_KEY_USER_PREFIX}${key}`, JSON.stringify(stripped));
    } catch {}
  }

  const shouldBroadcast = options !== false && (typeof options !== 'object' || options.broadcast !== false);
  if (shouldBroadcast) {
    broadcastSync('USER_TRANSACTIONS_UPDATED', { userKey: key, count: sanitized.length });
  }
}

/**
 * Tarik data transaksi privat user langsung dari Firebase Cloud Database
 * Memastikan status riwayat privat database selalu sinkron tanpa lag
 * Dilengkapi Self-Healing Reconciliation antara Global & Privat
 */
export async function syncUserTransactionsFromCloud(user) {
  if (!user) return [];
  const key = getUserKey(user);
  if (!key) return [];

  // PRIORITAS 1: Tarik dari Database SQL (PHP + MySQL Backend) jika aktif
  // Server SQL menyaring dengan WHERE LOWER(user_email) = :email (100% isolasi per akun)
  if (user?.email) {
    try {
      const sqlList = await fetchUserTransactionsFromSql(user.email);
      if (Array.isArray(sqlList) && sqlList.length > 0) {
        const filteredSql = sqlList.filter((t) => isOrderOwnedByUser(t, user));
        filteredSql.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        saveUserTransactions(user, filteredSql, { broadcast: false });
        return purgeExpiredProofs(filteredSql);
      }
    } catch (sqlErr) {
      // Backend PHP offline, lanjut ke Firebase fallback
    }
  }

  let userList = [];

  try {
    // 1. Baca langsung dari node privat database user: user_transactions/{key}
    const privateData = await readFromFirebase(`${FIREBASE_PATH_USER_TRX}/${key}`);
    if (privateData) {
      const rawList = Array.isArray(privateData)
        ? privateData.filter(Boolean)
        : Object.values(privateData).filter(Boolean);
      userList = rawList.filter((t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2');
    }

    // 2. Self-Healing Reconciliation Otomatis dengan Node Global Transaksi
    // Memastikan jika Admin sudah menyelesaikan/menolak pesanan di global,
    // data akun dan status di user tidak pernah stuck "menunggu proses"
    try {
      const globalData = await readFromFirebase(FIREBASE_PATH_TRX);
      if (globalData) {
        const globalList = Array.isArray(globalData)
          ? globalData.filter(Boolean)
          : Object.values(globalData).filter(Boolean);

        const matchedInGlobal = globalList.filter((t) => isOrderOwnedByUser(t, user));

        matchedInGlobal.forEach((gt) => {
          const idx = userList.findIndex((u) => u.id === gt.id);
          if (idx === -1) {
            // Pesanan ada di global tapi belum masuk node user -> sinkronkan
            userList.push(gt);
            writeToFirebase(`${FIREBASE_PATH_USER_TRX}/${key}/${gt.id}`, gt);
          } else {
            // Pesanan ada di keduanya -> ambil status & kredensial terbaru jika ada perbedaan
            const existing = userList[idx];
            const isGlobalNewerStatus = (gt.status === 'completed' || gt.status === 'rejected') && existing.status === 'processing';
            const hasNewerCredentials = gt.credentials && (gt.credentials.account || gt.credentials.password || gt.credentials.code) && (!existing.credentials || (!existing.credentials.account && !existing.credentials.code));
            const hasNewerAdminNote = gt.adminNote && !existing.adminNote;
            const hasNewerRating = gt.rating && !existing.rating;

            if (isGlobalNewerStatus || hasNewerCredentials || hasNewerAdminNote || hasNewerRating) {
              const merged = { ...existing, ...gt };
              userList[idx] = merged;
              // Sembuhkan node privat user secara otomatis di background
              updateInFirebase(`${FIREBASE_PATH_USER_TRX}/${key}/${gt.id}`, merged);
            }
          }
        });
      }
    } catch (reconcileErr) {
      console.warn('Reconcile error in syncUserTransactionsFromCloud:', reconcileErr);
    }

    // Filter ketat isolasi akun user aktif
    userList = userList.filter((t) => isOrderOwnedByUser(t, user));
    userList.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    saveUserTransactions(user, userList, { broadcast: false });
    return purgeExpiredProofs(userList);
  } catch (err) {
    console.warn('Gagal sync transaksi user dari cloud:', err);
  }

  return getUserTransactions(user);
}

/**
 * Langganan Realtime Firebase khusus untuk node privat user yang sedang aktif
 */
export function listenToUserTransactions(user, callback) {
  if (!user || typeof window === 'undefined') return () => {};
  const key = getUserKey(user);
  if (!key) return () => {};

  return listenToFirebase(`${FIREBASE_PATH_USER_TRX}/${key}`, (cloudData) => {
    // Jika undefined (gangguan koneksi/timeout), JANGAN timpa riwayat user dengan array kosong!
    if (cloudData === undefined) {
      const cached = getUserTransactions(user);
      if (cached && cached.length > 0) {
        callback(cached);
      }
      return;
    }

    if (cloudData === null) {
      saveUserTransactions(user, [], { broadcast: false });
      callback([]);
      return;
    }

    try {
      const list = Array.isArray(cloudData)
        ? cloudData.filter(Boolean)
        : Object.values(cloudData).filter(Boolean);
      let filtered = list.filter((t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2');
      filtered = filtered.filter((t) => isOrderOwnedByUser(t, user));
      filtered.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      saveUserTransactions(user, filtered, { broadcast: false });
      callback(purgeExpiredProofs(filtered));
    } catch (err) {
      console.warn('Error in listenToUserTransactions:', err);
    }
  });
}

// ===================================================================
// 2. TRANSAKSI GLOBAL (UNTUK ADMIN DASHBOARD)
// ===================================================================

/**
 * Ambil Semua Transaksi Global (Untuk Admin)
 */
export function getTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TRX);
    if (raw === null) {
      return [];
    }
    const parsed = JSON.parse(raw);
    const validList = Array.isArray(parsed) ? parsed : [];
    const filtered = validList.filter((t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2');
    return purgeExpiredProofs(filtered);
  } catch (e) {
    return [];
  }
}

/**
 * Simpan Transaksi Global ke LocalStorage Admin
 */
export function saveTransactions(transactions, options = { broadcast: true }) {
  const filtered = (transactions || []).filter(
    (t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2'
  );
  try {
    localStorage.setItem(STORAGE_KEY_TRX, JSON.stringify(filtered));
  } catch (e) {
    try {
      const stripped = filtered.map((t) => ({
        ...t,
        proofUrl: t.proofUrl && t.proofUrl.length > 500 ? null : t.proofUrl
      }));
      localStorage.setItem(STORAGE_KEY_TRX, JSON.stringify(stripped));
    } catch (inner) {}
  }

  const shouldBroadcast = options !== false && (typeof options !== 'object' || options.broadcast !== false);
  if (shouldBroadcast) {
    broadcastSync('TRANSACTIONS_UPDATED', filtered);
  }
}

/**
 * Tarik Data Transaksi Paling Segar dari Firebase Cloud (Admin)
 */
export async function syncTransactionsFromCloud() {
  // Ambil dari Firebase langsung (atau /api/transactions) agar selalu mendapat status paling mutakhir
  try {
    const cloudData = await readFromFirebase(FIREBASE_PATH_TRX, { ttlMs: 0 });
    if (cloudData) {
      const list = Array.isArray(cloudData)
        ? cloudData.filter(Boolean)
        : Object.values(cloudData).filter(Boolean);

      const filtered = list.filter((t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2');
      filtered.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      saveTransactions(filtered, { broadcast: false });
      return purgeExpiredProofs(filtered);
    }
  } catch (err) {
    console.warn('Gagal sync transaksi dari Firebase:', err);
  }

  try {
    const sqlAll = await fetchAllTransactionsFromSql();
    if (Array.isArray(sqlAll) && sqlAll.length > 0) {
      const filtered = sqlAll.filter((t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2');
      filtered.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      saveTransactions(filtered, { broadcast: false });
      return purgeExpiredProofs(filtered);
    }
  } catch (sqlErr) {}

  return getTransactions();
}

/**
 * Langganan Realtime Firebase untuk Seluruh Transaksi Global (Admin App)
 * Memakai native Server-Sent Events (SSE) dengan in-memory delta merging sub-50ms
 */
export function listenToAllTransactions(callback) {
  if (typeof window === 'undefined' || typeof callback !== 'function') return () => {};

  return listenToFirebase(FIREBASE_PATH_TRX, (cloudData) => {
    // Jika undefined (gangguan koneksi/timeout), JANGAN hapus cache lokal! Gunakan data transaksi yang tersimpan
    if (cloudData === undefined) {
      const cached = getTransactions();
      if (cached && cached.length > 0) {
        callback(cached);
      }
      return;
    }

    if (cloudData === null) {
      // Hanya jika node benar-benar kosong di database Firebase
      saveTransactions([], { broadcast: false });
      callback([]);
      return;
    }

    try {
      const list = Array.isArray(cloudData)
        ? cloudData.filter(Boolean)
        : Object.values(cloudData).filter(Boolean);

      let filtered = list.filter((t) => t && t.id !== 'TRX-20261003-CANVA1' && t.id !== 'TRX-20261003-NETFLIX2');
      filtered.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

      saveTransactions(filtered, { broadcast: false });
      callback(purgeExpiredProofs(filtered));
    } catch (err) {
      console.warn('Error in listenToAllTransactions:', err);
    }
  });
}

// ===================================================================
// 3. PEMBUATAN & PENGELOLAAN TRANSAKSI
// ===================================================================

/**
 * Buat Transaksi Baru (Dari Checkout Akun Premium / Steam Key)
 * Menyimpan otomatis ke node global (Admin) dan node privat user (Firebase & local)
 */
export function createTransaction({
  productId = null,
  sellerId = null,
  sellerStoreName = null,
  productName,
  productDuration = 'Reguler',
  productCategory = 'Akun Premium',
  price = 0,
  qty = 1,
  total = 0,
  userId = null,
  userEmail = null,
  customerUsername = '',
  customerName = 'Pelanggan Chaiz',
  customerEmail = '-',
  customerPhone = '-',
  paymentMethod = 'QRIS Instant',
  paymentStatus = 'Pending',
  isGatewayPaid = false,
  gatewayKey = null,
  proofUrl = null,
  proofFileName = null,
  proofSize = null,
  warrantyPeriod = 'Garansi Penuh',
  voucherCode = null,
  voucherDiscount = 0,
  voucherName = null,
  voucherDescription = null,
  adminFee = 0,
  gatewayFeeEstimate = 0,
  ownerProfit = 0,
  sellerPayoutAmount = 0,
  pendingGroupClosure = Boolean(STORE_CLOSURE_CONFIG?.groupClosedPendingOrders)
}) {
  const cleanEmail = (userEmail || (customerEmail && customerEmail !== '-' ? customerEmail : null) || '').toLowerCase().trim() || null;
  const computedUserKey =
    userId ||
    (cleanEmail ? getUserKey({ email: cleanEmail }) : null) ||
    (customerEmail && customerEmail !== '-' ? getUserKey({ email: customerEmail, name: customerName }) : null);

  const idSuffix = Math.floor(1000 + Math.random() * 9000);
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const newId = `TRX-${dateStr}-${idSuffix}`;

  const hasProof = !!proofUrl;
  const proofExpires = hasProof ? new Date(now.getTime() + PROOF_MAX_AGE_MS).toISOString() : null;
  const resolvedPaymentStatus =
    paymentStatus || (proofUrl === 'GATEWAY_SUCCESS' || proofUrl === 'DOMPET_SETTLED' ? 'Lunas' : 'Pending');
  const resolvedIsGatewayPaid =
    Boolean(isGatewayPaid) ||
    proofUrl === 'GATEWAY_SUCCESS' ||
    proofUrl === 'DOMPET_SETTLED' ||
    String(paymentMethod || '').includes('Gateway');
  const isPaidOfficialOrder =
    !sellerId &&
    !pendingGroupClosure &&
    (resolvedIsGatewayPaid || String(resolvedPaymentStatus).toLowerCase().includes('lunas'));

  const instantClaim = isPaidOfficialOrder
    ? claimVaultAccountsForInstantOrder(productId || productName, qty || 1, productDuration, newId)
    : { ok: false, reason: 'unpaid_or_seller' };
  const isInstantAuto = Boolean(instantClaim?.ok);

  const newTrx = {
    id: newId,
    productId: productId || null,
    sellerId: sellerId || null,
    sellerStoreName: sellerStoreName || null,
    userId: computedUserKey || null,
    userKey: computedUserKey || null,
    userEmail: cleanEmail,
    createdAt: now.toISOString(),
    customerUsername: customerUsername || '',
    customerName,
    customerEmail: cleanEmail || customerEmail || '-',
    customerPhone,
    productName,
    productDuration,
    productCategory,
    price,
    qty,
    total: total !== undefined && total !== null ? total : price * qty,
    adminFee: Number(adminFee) || 0,
    gatewayFeeEstimate: Number(gatewayFeeEstimate) || 0,
    ownerProfit: Number(ownerProfit) || 0,
    sellerPayoutAmount: sellerId ? (Number(sellerPayoutAmount) || (Number(price || 0) * (Number(qty) || 1))) : 0,
    sellerSettled: false,
    paymentMethod,
    voucherCode: voucherCode ? String(voucherCode).trim().toUpperCase() : null,
    voucherDiscount: Number(voucherDiscount) || 0,
    voucherName: voucherName || null,
    voucherDescription: voucherDescription || null,
    paymentStatus: resolvedPaymentStatus,
    isGatewayPaid: resolvedIsGatewayPaid,
    gatewayKey: gatewayKey || (proofUrl === 'GATEWAY_SUCCESS' ? 'js_c2ae56533ce1a2da9470e1e5916bd8cc67c732718d7b9c43' : null),
    proofUrl: proofUrl || null,
    proofFileName: proofFileName || (proofUrl === 'DOMPET_SETTLED' ? 'Pembayaran Saldo Dompet' : (hasProof ? 'Bukti_Pembayaran.png' : null)),
    proofSize: proofSize || null,
    proofUploadedAt: hasProof ? now.toISOString() : null,
    proofExpiresAt: proofExpires,
    proofExpired: false,
    proofDeletedReason: null,
    warrantyPeriod,
    status: isInstantAuto ? 'completed' : 'processing', // Instant auto-kirim jika Vault mencukupi
    deliveryMethod: isInstantAuto ? 'instant_auto' : 'manual',
    autoDelivered: isInstantAuto,
    pendingGroupClosure: Boolean(pendingGroupClosure),
    credentials: isInstantAuto
      ? instantClaim.credentials
      : {
          account: '',
          password: '',
          username: '',
          pin: '',
          profile: '',
          code: ''
        },
    instantAccounts: isInstantAuto ? instantClaim.claimedAccounts : [],
    adminNote: isInstantAuto ? instantClaim.adminNote : '',
    processedAt: isInstantAuto ? now.toISOString() : null,
    rating: null,
    isRead: false
  };

  // 0. Simpan ID pesanan terbaru ke sesi browser pelanggan
  addRecentOrderId(newId);

  // 1. Simpan ke Global Transaksi (untuk Admin)
  const allTransactions = getTransactions();
  const updatedAll = [newTrx, ...allTransactions];
  saveTransactions(updatedAll);

  // 2. Simpan ke Private User Storage
  if (computedUserKey) {
    const userTrxList = getUserTransactions({ id: computedUserKey, email: customerEmail });
    const updatedUserList = [newTrx, ...userTrxList.filter((t) => t.id !== newTrx.id)];
    saveUserTransactions({ id: computedUserKey }, updatedUserList);
  }

  // 3. Simpan ke Firebase Realtime Database & sinyal pulse
  const fbMainWritePromise = writeToFirebase(`${FIREBASE_PATH_TRX}/${newTrx.id}`, newTrx);
  emitOrdersPulse(newTrx.id, newTrx.status);
  // B. Node Privat Database User: user_transactions/{userKey}/{id}
  if (computedUserKey) {
    writeToFirebase(`${FIREBASE_PATH_USER_TRX}/${computedUserKey}/${newTrx.id}`, newTrx);
  }

  // 4. Simpan ke Database SQL (PHP + MySQL Backend) secara aman & privat
  const sqlCreatePromise = createTransactionInSql(newTrx).catch(() => {});

  // 5. Kirim Struk Nota Otomatis ke WhatsApp Pembeli jika pesanan Instant Auto selesai otomatis
  if (isInstantAuto) {
    const normPhone = normalizeIndonesianWaPhone(newTrx.customerPhone);
    if (normPhone.isValid) {
      const extraAccounts =
        Array.isArray(instantClaim?.claimedAccounts) && instantClaim.claimedAccounts.length > 1
          ? '\n\n📦 *AKUN TAMBAHAN (QTY ' + instantClaim.claimedAccounts.length + '):*\n' +
            instantClaim.claimedAccounts
              .slice(1)
              .map((acc, idx) => {
                const lines = [`Akun #${idx + 2}: ${acc.account || '-'}`];
                if (acc.password) lines.push(`Pass: ${acc.password}`);
                if (acc.username) lines.push(`User: ${acc.username}`);
                if (acc.pin) lines.push(`PIN: ${acc.pin}`);
                if (acc.note) lines.push(`Info: ${acc.note}`);
                return lines.join(' | ');
              })
              .join('\n')
          : '';
      const instantNote = `${newTrx.adminNote || ''}${extraAccounts}`.trim();
      const instantCredData = {
        account: newTrx.credentials?.account || '',
        password: newTrx.credentials?.password || '',
        profile: newTrx.credentials?.profile || '',
        pin: newTrx.credentials?.pin || '',
        duration: newTrx.productDuration || '',
        warranty: newTrx.warrantyPeriod || 'Sesuai Paket',
        email: newTrx.customerEmail || '',
        phone: normPhone.display08
      };
      const instantReceiptMeta = buildInvoiceReceiptMeta(newTrx, instantCredData);
      const instantCaptionMsg = formatWhatsAppReceiptCaption(
        newTrx,
        'premium_account',
        instantCredData,
        instantNote
      );
      const instantFullFallbackMsg = formatWhatsAppFulfillMessage(
        newTrx,
        'premium_account',
        instantCredData,
        instantNote
      );

      Promise.race([
        Promise.allSettled([fbMainWritePromise, sqlCreatePromise]),
        new Promise((resolve) => setTimeout(resolve, 2500))
      ])
        .then(() =>
          sendWaBotReceiptViaSql({
            orderId: newTrx.id,
            customerName: newTrx.customerName || 'Pelanggan',
            phone: normPhone.display08,
            message: instantCaptionMsg,
            receiptMeta: instantReceiptMeta,
            fallbackMessage: instantFullFallbackMsg,
            triggerSource: 'instant_auto'
          })
        )
        .catch(() => {});
    }
  }

  broadcastSync('NEW_TRANSACTION', { newTrx, userKey: computedUserKey });
  return newTrx;
}

/**
 * Hapus Bukti Transfer Langsung oleh Admin
 */
export function deleteTransactionProof(id, deletedBy = 'Admin') {
  const transactions = getTransactions();
  let targetTrx = null;

  const updated = transactions.map((trx) => {
    if (trx.id === id) {
      targetTrx = {
        ...trx,
        proofUrl: null,
        proofExpired: true,
        proofDeletedReason: `Foto bukti dihapus langsung oleh ${deletedBy}`
      };
      return targetTrx;
    }
    return trx;
  });

  saveTransactions(updated);

  if (targetTrx) {
    const userKey =
      targetTrx.userKey ||
      targetTrx.userId ||
      (targetTrx.customerEmail && targetTrx.customerEmail !== '-'
        ? getUserKey({ email: targetTrx.customerEmail, name: targetTrx.customerName })
        : null);

    const patch = {
      proofUrl: null,
      proofExpired: true,
      proofDeletedReason: `Foto bukti dihapus langsung oleh ${deletedBy}`
    };

    updateInFirebase(`${FIREBASE_PATH_TRX}/${id}`, patch);

    if (userKey) {
      const userList = getUserTransactions({ id: userKey, email: targetTrx.customerEmail });
      saveUserTransactions({ id: userKey }, userList.map((t) => (t.id === id ? targetTrx : t)));
      updateInFirebase(`${FIREBASE_PATH_USER_TRX}/${userKey}/${id}`, patch);
    }

    // Hapus foto bukti di Database SQL jika aktif
    deleteTransactionProofInSql(id).catch(() => {});
  }
  return targetTrx;
}

/**
 * Bersihkan Seluruh Riwayat Pesanan & Foto Bukti oleh Admin
 */
export function clearAllTransactions() {
  saveTransactions([]);
  deleteFromFirebase(FIREBASE_PATH_TRX);
  deleteFromFirebase(FIREBASE_PATH_USER_TRX);
  clearAllTransactionsInSql().catch(() => {});

  try {
    if (typeof localStorage !== 'undefined') {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith(STORAGE_KEY_USER_PREFIX) || k === STORAGE_KEY_TRX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    }
  } catch {}

  broadcastSync('TRANSACTIONS_UPDATED', []);
  return [];
}

/**
 * Bersihkan hanya riwayat pesanan resmi Admin (pesanan Seller tetap dipertahankan aman)
 */
export function clearAdminOnlyTransactions(currentList = null) {
  const all = Array.isArray(currentList) ? currentList : getTransactions();
  const sellerOnly = all.filter((t) => t && isSellerOrder(t));
  if (sellerOnly.length === 0) {
    return clearAllTransactions();
  }

  const adminOnly = all.filter((t) => t && !isSellerOrder(t));
  saveTransactions(sellerOnly, { broadcast: false });

  adminOnly.forEach((trx) => {
    if (!trx?.id) return;
    deleteFromFirebase(`${FIREBASE_PATH_TRX}/${trx.id}`);
    deleteTransactionInSql(trx.id).catch(() => {});
    const uKey =
      trx.userKey ||
      trx.userId ||
      (trx.customerEmail && trx.customerEmail !== '-'
        ? getUserKey({ email: trx.customerEmail, name: trx.customerName })
        : null);
    if (uKey) {
      deleteFromFirebase(`${FIREBASE_PATH_USER_TRX}/${uKey}/${trx.id}`);
    }
  });

  broadcastSync('TRANSACTIONS_UPDATED', sellerOnly);
  return sellerOnly;
}

/**
 * Hitung Sisa Waktu Masa Aktif Foto Bukti (Maks 2 Hari / 48 Jam)
 */
export function getProofTimeRemaining(trx) {
  if (!trx) return { isExpired: true, text: 'Tidak ada bukti', hoursLeft: 0 };
  if (!trx.proofUrl) {
    return {
      isExpired: true,
      text: trx.proofDeletedReason || 'Foto bukti tidak tersedia',
      hoursLeft: 0
    };
  }

  const uploadedTime = new Date(trx.proofUploadedAt || trx.createdAt).getTime();
  const expiresTime = uploadedTime + PROOF_MAX_AGE_MS;
  const diffMs = expiresTime - Date.now();

  if (diffMs <= 0) {
    return { isExpired: true, text: 'Kedaluwarsa (2 Hari)', hoursLeft: 0 };
  }

  const hours = Math.floor(diffMs / (3600 * 1000));
  const minutes = Math.floor((diffMs % (3600 * 1000)) / (60 * 1000));

  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    return {
      isExpired: false,
      text: `Sisa ${days} hari ${remainingHours} jam`,
      hoursLeft: hours,
      minutesLeft: minutes
    };
  }

  return {
    isExpired: false,
    text: `Sisa ${hours} jam ${minutes} menit`,
    hoursLeft: hours,
    minutesLeft: minutes
  };
}

/**
 * Update Status Pesanan oleh Admin (Kirim Akun & Catatan Khusus)
 * Mengupdate data di node global dan node privat user di Firebase RTDB
 */
export async function fulfillTransaction(id, credentials = {}, adminNote = '', fallbackOrder = null, extraMeta = {}) {
  const transactions = getTransactions();
  let existing = transactions.find((trx) => trx.id === id) || fallbackOrder;

  // Cek kondisi cloud terbaru (maks 1.2 detik) untuk cegah bentrok antar HP & Laptop
  try {
    const cloudLatest = await Promise.race([
      readFromFirebase(`${FIREBASE_PATH_TRX}/${id}`, { ttlMs: 0 }),
      new Promise((resolve) => setTimeout(() => resolve(undefined), 1200))
    ]);
    if (cloudLatest && cloudLatest.id) {
      if (cloudLatest.status === 'completed' && !extraMeta.allowOverwrite) {
        mergeSingleTrxIntoLocalLists(cloudLatest);
        broadcastSync('TRANSACTION_FULFILLED', {
          updatedTrx: cloudLatest,
          userKey: cloudLatest.userKey || cloudLatest.userId || null
        });
        return { ...cloudLatest, alreadyProcessedOnOtherDevice: true };
      }
      existing = { ...(existing || {}), ...cloudLatest };
    }
  } catch (e) {}

  const userKey =
    existing?.userKey ||
    existing?.userId ||
    (existing?.customerEmail && existing.customerEmail !== '-'
      ? getUserKey({ email: existing.customerEmail, name: existing.customerName })
      : null);

  const deliveryMethod = extraMeta.deliveryMethod || (extraMeta.sendViaWhatsApp ? 'whatsapp' : 'web');
  const updatedTrx = {
    ...(existing || {}),
    id,
    userId: userKey || existing?.userId || null,
    userKey: userKey || existing?.userKey || null,
    status: 'completed',
    paymentStatus: 'Lunas',
    isGatewayPaid: true,
    deliveryMethod,
    productDuration: extraMeta.duration || credentials?.duration || existing?.productDuration || 'Reguler',
    warrantyPeriod: extraMeta.warranty || credentials?.warranty || existing?.warrantyPeriod || 'Garansi Penuh',
    credentials: {
      account: credentials?.account || existing?.credentials?.account || '',
      password: credentials?.password || existing?.credentials?.password || '',
      username: credentials?.username || existing?.credentials?.username || '',
      pin: credentials?.pin || existing?.credentials?.pin || '',
      profile: credentials?.profile || existing?.credentials?.profile || '',
      code: credentials?.code || existing?.credentials?.code || ''
    },
    adminNote:
      adminNote ||
      existing?.adminNote ||
      'Pesanan Anda telah berhasil diproses oleh Admin ChaizStore. Selamat menikmati layanan kami!',
    adminProofUrl: extraMeta.adminProofUrl || credentials?.adminProofUrl || existing?.adminProofUrl || null,
    adminProofFileName: extraMeta.adminProofFileName || credentials?.adminProofFileName || existing?.adminProofFileName || null,
    adminProofSize: extraMeta.adminProofSize || credentials?.adminProofSize || existing?.adminProofSize || null,
    processedAt: new Date().toISOString(),
    isRead: false
  };

  // 1. Simpan di Global Admin List (tanpa memicu broadcast loop)
  let foundInList = false;
  const updatedList = transactions.map((trx) => {
    if (trx.id === id) {
      foundInList = true;
      return updatedTrx;
    }
    return trx;
  });

  if (!foundInList) {
    updatedList.unshift(updatedTrx);
  }

  saveTransactions(updatedList, { broadcast: false });

  // 2. Simpan di Private User List (tanpa memicu broadcast loop)
  if (userKey) {
    const userTrxList = getUserTransactions({ id: userKey, email: updatedTrx.customerEmail });
    let foundInUser = false;
    const updatedUserList = userTrxList.map((trx) => {
      if (trx.id === id) {
        foundInUser = true;
        return updatedTrx;
      }
      return trx;
    });
    if (!foundInUser) {
      updatedUserList.unshift(updatedTrx);
    }
    saveUserTransactions({ id: userKey }, updatedUserList, { broadcast: false });
  }

  // 3. Sinkronisasi atomic paralel ke Firebase Global, User & Pulse (cegah lambat beruntun)
  const patchData = {
    status: 'completed',
    deliveryMethod,
    productDuration: updatedTrx.productDuration,
    warrantyPeriod: updatedTrx.warrantyPeriod,
    credentials: updatedTrx.credentials,
    adminNote: updatedTrx.adminNote,
    processedAt: updatedTrx.processedAt,
    isRead: false
  };

  await Promise.allSettled([
    syncOrderMutationToFirebase({ id, userKey, patchData, fullTrx: updatedTrx }),
    updateTransactionInSql({
      id,
      status: 'completed',
      deliveryMethod,
      productDuration: updatedTrx.productDuration,
      warrantyPeriod: updatedTrx.warrantyPeriod,
      credentials: updatedTrx.credentials,
      adminNote: updatedTrx.adminNote,
      processedAt: updatedTrx.processedAt,
      isRead: false
    }).catch(() => {})
  ]);

  broadcastSync('TRANSACTION_FULFILLED', { updatedTrx, userKey });
  return updatedTrx;
}

/**
 * Tolak Pesanan oleh Admin
 */
export async function rejectTransaction(id, rejectReason = 'Pesanan tidak dapat diproses', fallbackOrder = null) {
  const transactions = getTransactions();
  let existing = transactions.find((trx) => trx.id === id) || fallbackOrder;

  try {
    const cloudLatest = await Promise.race([
      readFromFirebase(`${FIREBASE_PATH_TRX}/${id}`, { ttlMs: 0 }),
      new Promise((resolve) => setTimeout(() => resolve(undefined), 1200))
    ]);
    if (cloudLatest && cloudLatest.id) {
      if (cloudLatest.status === 'completed' || cloudLatest.status === 'rejected') {
        mergeSingleTrxIntoLocalLists(cloudLatest);
        broadcastSync('TRANSACTION_REJECTED', {
          updatedTrx: cloudLatest,
          userKey: cloudLatest.userKey || cloudLatest.userId || null
        });
        return { ...cloudLatest, alreadyProcessedOnOtherDevice: true };
      }
      existing = { ...(existing || {}), ...cloudLatest };
    }
  } catch (e) {}

  const userKey =
    existing?.userKey ||
    existing?.userId ||
    (existing?.customerEmail && existing.customerEmail !== '-'
      ? getUserKey({ email: existing.customerEmail, name: existing.customerName })
      : null);

  const updatedTrx = {
    ...(existing || {}),
    id,
    userId: userKey || existing?.userId || null,
    userKey: userKey || existing?.userKey || null,
    status: 'rejected',
    rejectReason: rejectReason || 'Pesanan ditolak oleh admin',
    adminNote: rejectReason || 'Pesanan ditolak oleh admin',
    rejectedAt: new Date().toISOString(),
    isRead: false
  };

  // 1. Simpan di Global Admin List
  let foundInList = false;
  const updatedList = transactions.map((trx) => {
    if (trx.id === id) {
      foundInList = true;
      return updatedTrx;
    }
    return trx;
  });

  if (!foundInList) {
    updatedList.unshift(updatedTrx);
  }

  saveTransactions(updatedList, { broadcast: false });

  // 2. Simpan di Private User List
  if (userKey) {
    const userTrxList = getUserTransactions({ id: userKey, email: updatedTrx.customerEmail });
    let foundInUser = false;
    const updatedUserList = userTrxList.map((trx) => {
      if (trx.id === id) {
        foundInUser = true;
        return updatedTrx;
      }
      return trx;
    });
    if (!foundInUser) {
      updatedUserList.unshift(updatedTrx);
    }
    saveUserTransactions({ id: userKey }, updatedUserList, { broadcast: false });
  }

  // 3. Sinkronisasi atomic paralel ke Firebase & SQL
  const patchData = {
    status: 'rejected',
    rejectReason: updatedTrx.rejectReason,
    adminNote: updatedTrx.adminNote,
    rejectedAt: updatedTrx.rejectedAt,
    isRead: false
  };

  await Promise.allSettled([
    syncOrderMutationToFirebase({ id, userKey, patchData, fullTrx: updatedTrx }),
    updateTransactionInSql({
      id,
      status: 'rejected',
      adminNote: updatedTrx.adminNote,
      rejectedAt: updatedTrx.rejectedAt,
      isRead: false
    }).catch(() => {})
  ]);

  broadcastSync('TRANSACTION_REJECTED', { updatedTrx, userKey });
  return updatedTrx;
}

/**
 * Refund Dana Pesanan oleh Admin (Kembalikan ke Dompet Pembeli atau Refund Manual)
 */
export async function refundOrderTransaction(
  order,
  { amount = null, refundMethod = 'dompet', note = '', adminName = 'Admin ChaizStore' } = {}
) {
  const id = typeof order === 'string' ? order : order?.id;
  if (!id) return { success: false, error: 'ID pesanan tidak valid.' };

  const transactions = getTransactions();
  const existing = transactions.find((t) => t.id === id) || (typeof order === 'object' ? order : null);
  const res = await refundTransactionInSql(id, { amount, refundMethod, note, adminName });

  if (!res || !res.success || !res.transaction) {
    return {
      success: false,
      error: res?.error || 'Gagal memproses refund pesanan di server.'
    };
  }

  const updatedTrx = res.transaction;
  const userKey =
    updatedTrx.userKey ||
    updatedTrx.userId ||
    existing?.userKey ||
    existing?.userId ||
    (updatedTrx.customerEmail && updatedTrx.customerEmail !== '-'
      ? getUserKey({ email: updatedTrx.customerEmail, name: updatedTrx.customerName })
      : null);

  let foundInList = false;
  const updatedList = transactions.map((trx) => {
    if (trx.id === id) {
      foundInList = true;
      return updatedTrx;
    }
    return trx;
  });
  if (!foundInList) updatedList.unshift(updatedTrx);
  saveTransactions(updatedList, { broadcast: false });

  if (userKey) {
    const userTrxList = getUserTransactions({ id: userKey, email: updatedTrx.customerEmail });
    let foundInUser = false;
    const updatedUserList = userTrxList.map((trx) => {
      if (trx.id === id) {
        foundInUser = true;
        return updatedTrx;
      }
      return trx;
    });
    if (!foundInUser) updatedUserList.unshift(updatedTrx);
    saveUserTransactions({ id: userKey }, updatedUserList, { broadcast: false });
  }

  const patchData = {
    status: updatedTrx.status,
    rejectReason: updatedTrx.rejectReason || null,
    rejectedAt: updatedTrx.rejectedAt || null,
    refunded: true,
    refundAmount: Number(updatedTrx.refundAmount) || 0,
    refundMethod: updatedTrx.refundMethod || refundMethod,
    refundNote: updatedTrx.refundNote || '',
    refundedAt: updatedTrx.refundedAt || new Date().toISOString(),
    refundedBy: updatedTrx.refundedBy || adminName,
    adminNote: updatedTrx.adminNote || '',
    isRead: false
  };

  await syncOrderMutationToFirebase({ id, userKey, patchData, fullTrx: updatedTrx });

  broadcastSync('TRANSACTION_REJECTED', { updatedTrx, userKey });
  return {
    success: true,
    transaction: updatedTrx,
    user: res.user || null,
    deposit: res.deposit || null,
    previousBalance: res.previousBalance ?? 0,
    newBalance: res.newBalance ?? 0
  };
}

/**
 * Beri Rating & Ulasan oleh Pelanggan (1 - 5 Bintang + Catatan)
 */
export function rateTransaction(id, stars, comment, authUser = null) {
  const transactions = getTransactions();
  let ratedTrx = null;

  const updated = transactions.map((trx) => {
    if (trx.id === id) {
      ratedTrx = {
        ...trx,
        rating: {
          stars: Math.max(1, Math.min(5, Number(stars) || 5)),
          comment: comment || 'Pelayanan sangat memuaskan!',
          ratedAt: new Date().toISOString()
        }
      };
      return ratedTrx;
    }
    return trx;
  });

  saveTransactions(updated);

  if (ratedTrx) {
    const userKey =
      (authUser && getUserKey(authUser)) ||
      ratedTrx.userKey ||
      ratedTrx.userId ||
      (ratedTrx.customerEmail && ratedTrx.customerEmail !== '-'
        ? getUserKey({ email: ratedTrx.customerEmail, name: ratedTrx.customerName })
        : null);

    if (userKey) {
      const userList = getUserTransactions({ id: userKey, email: ratedTrx.customerEmail });
      const updatedUserList = userList.map((t) => (t.id === id ? ratedTrx : t));
      saveUserTransactions({ id: userKey }, updatedUserList);
      updateInFirebase(`${FIREBASE_PATH_USER_TRX}/${userKey}/${id}`, { rating: ratedTrx.rating });
    }

    updateInFirebase(`${FIREBASE_PATH_TRX}/${id}`, { rating: ratedTrx.rating });

    // Sinkronkan ulasan rating ke SQL database & engine rating produk 2 kelas
    updateTransactionInSql({
      id,
      rating: ratedTrx.rating
    }).catch(() => {});

    try {
      import('./sellerRatings.js')
        .then(({ submitProductRating }) => {
          submitProductRating({
            productId: ratedTrx.productId || ratedTrx.productName || ratedTrx.id,
            productName: ratedTrx.productName,
            sellerId: ratedTrx.sellerId || null,
            sellerStoreName: ratedTrx.sellerStoreName || null,
            orderId: ratedTrx.id,
            user: authUser || {
              id: ratedTrx.userId,
              name: ratedTrx.customerName,
              username: ratedTrx.customerUsername,
              email: ratedTrx.customerEmail
            },
            stars: ratedTrx.rating.stars,
            comment: ratedTrx.rating.comment
          }).catch(() => {});
        })
        .catch(() => {});
    } catch {}

    const reviewNow = new Date();
    const reviewDateTime = formatIndonesianDateTime(reviewNow);
    addCustomerReview({
      id: `REV-${reviewNow.getTime()}`,
      name: ratedTrx.customerName || 'Pelanggan Setia',
      role: `Pembeli ${ratedTrx.productName}`,
      category: `Pembeli ${ratedTrx.productName}`,
      stars: ratedTrx.rating.stars,
      text: ratedTrx.rating.comment,
      date: reviewDateTime,
      dateTime: reviewDateTime,
      createdAt: reviewNow.toISOString(),
      timestamp: reviewNow.getTime(),
      comments: []
    });
  }

  broadcastSync('TRANSACTION_RATED', { ratedTrx, userKey: ratedTrx?.userKey });
  return ratedTrx;
}

/**
 * Tandai Notifikasi Transaksi Sudah Dibaca (Khusus untuk Akun User yang Sedang Login)
 */
export function markTransactionsAsRead(user = null) {
  let targetUser = user;
  if (!targetUser && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('chaiz_auth_user');
      if (raw) targetUser = JSON.parse(raw);
    } catch {}
  }
  if (!targetUser) return;
  const list = getUserTransactions(targetUser);
  const hasUnread = list.some((t) => !t.isRead);
  if (!hasUnread) return;

  const updated = list.map((t) => (t.isRead ? t : { ...t, isRead: true }));
  saveUserTransactions(targetUser, updated, { broadcast: false });
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('chaiz_notifications_read', { detail: { userKey: getUserKey(targetUser) } }));
    }
  } catch {}
}

/**
 * Ambil Hitungan Notifikasi Transaksi Aktif untuk User yang Sedang Login
 * Jika belum login, return 0
 */
export function getActiveNotificationCount(user = null) {
  let targetUser = user;
  if (!targetUser && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('chaiz_auth_user');
      if (raw) targetUser = JSON.parse(raw);
    } catch {}
  }
  if (!targetUser) {
    const recent = getRecentOrderIds();
    if (recent.length > 0) {
      const all = getTransactions();
      const myOrders = all.filter((t) => recent.includes(t.id));
      return myOrders.filter((t) => !t.isRead && (t.status === 'completed' || t.status === 'rejected')).length;
    }
    return 0;
  }
  const list = getUserTransactions(targetUser);
  return list.filter((t) => !t.isRead).length;
}

// ===================================================================
// 4. TESTIMONI & KOMENTAR PUBLIK REALTIME (CLOUD + TIMESTAMP AKTIF)
// ===================================================================

const INITIAL_REVIEWS = [
  {
    id: 'REV-1',
    name: 'Dimas Pratama',
    role: 'Pelanggan Netflix & Spotify',
    category: 'Netflix Premium',
    stars: 5,
    text: 'Gokil cepet banget pelayanannya! Transfer QRIS, 2 menit kemudian akun Netflix udah dikirim dan langsung bisa nonton 4K bareng keluarga. Garansinya beneran aman.',
    date: '3 Okt 2026, 10:15 WIB',
    dateTime: '3 Okt 2026, 10:15 WIB',
    createdAt: '2026-10-03T03:15:00.000Z',
    timestamp: 1791004500000,
    isVerifiedUser: true,
    comments: []
  },
  {
    id: 'REV-2',
    name: 'Siti Rahmawati',
    role: 'Freelance Designer - Canva Pro',
    category: 'Canva Pro',
    stars: 5,
    text: 'Langganan Canva Pro di sini hemat banyak buat tugas kuliah dan desain freelance. Udah 6 bulan lancar jaya no kendala. Pasti bakal repurchase terus di sini.',
    date: '3 Okt 2026, 09:30 WIB',
    dateTime: '3 Okt 2026, 09:30 WIB',
    createdAt: '2026-10-03T02:30:00.000Z',
    timestamp: 1791001800000,
    isVerifiedUser: true,
    comments: []
  },
  {
    id: 'REV-3',
    name: 'Fajar Kurniawan',
    role: 'Software Engineer - Gemini AI',
    category: 'Gemini AI',
    stars: 5,
    text: 'Gemini Advanced AI nya mantap banget, kencang buat bantu kerjaan koding dan riset. Adminnya juga ramah ditanya-tanya malam-malam tetep dibales gercep. Recommended seller JB akun!',
    date: '2 Okt 2026, 21:05 WIB',
    dateTime: '2 Okt 2026, 21:05 WIB',
    createdAt: '2026-10-02T14:05:00.000Z',
    timestamp: 1790949900000,
    isVerifiedUser: true,
    comments: []
  }
];

/**
 * Format tanggal dan jam bahasa Indonesia realtime (contoh: 30 Nov 2026, 14:25 WIB)
 */
export function formatIndonesianDateTime(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return 'Baru saja';

  const bulanIndo = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const tgl = d.getDate();
  const bln = bulanIndo[d.getMonth()];
  const thn = d.getFullYear();
  const jam = String(d.getHours()).padStart(2, '0');
  const mnt = String(d.getMinutes()).padStart(2, '0');
  return `${tgl} ${bln} ${thn}, ${jam}:${mnt} WIB`;
}

/**
 * Format waktu relatif berbahasa Indonesia (contoh: Baru saja, 5 mnt lalu, 2 jam lalu)
 */
export function formatRelativeTimeId(dateInput) {
  if (!dateInput) return 'Aktif';
  const ts = typeof dateInput === 'number' ? dateInput : new Date(dateInput).getTime();
  if (isNaN(ts) || ts <= 0) return 'Aktif';

  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 30) return 'Baru saja';
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} hr lalu`;
  return formatIndonesianDateTime(ts);
}

function normalizeReviewCommentsList(rawComments) {
  if (!rawComments) return [];
  const arr = Array.isArray(rawComments)
    ? rawComments.filter(Boolean)
    : Object.values(rawComments).filter(Boolean);

  return arr
    .filter((c) => c && String(c.text || '').trim().length > 0)
    .map((c) => {
      const ts = Number(c.timestamp) || new Date(c.createdAt || 0).getTime() || Date.now();
      return {
        ...c,
        id: c.id || `COM-${ts}-${Math.floor(100 + Math.random() * 900)}`,
        name: c.name || 'Pengunjung ChaizStore',
        text: String(c.text || '').trim(),
        timestamp: ts,
        createdAt: c.createdAt || new Date(ts).toISOString(),
        dateTime: c.dateTime || formatIndonesianDateTime(ts)
      };
    })
    .sort((a, b) => a.timestamp - b.timestamp);
}

function normalizeReviewItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const seedMatch = INITIAL_REVIEWS.find((s) => s.id === raw.id);
  const base = seedMatch ? { ...seedMatch, ...raw } : { ...raw };
  const ts =
    Number(base.timestamp) ||
    (base.createdAt ? new Date(base.createdAt).getTime() : 0) ||
    (seedMatch?.timestamp || 0);

  return {
    ...base,
    name: base.name || 'Pelanggan ChaizStore',
    stars: Math.max(1, Math.min(5, parseInt(base.stars, 10) || 5)),
    category: base.category || base.role || 'Pelanggan Setia',
    dateTime: base.dateTime || (ts > 0 ? formatIndonesianDateTime(ts) : base.date || 'Baru saja'),
    createdAt: base.createdAt || (ts > 0 ? new Date(ts).toISOString() : undefined),
    timestamp: ts,
    comments: normalizeReviewCommentsList(base.comments)
  };
}

function mergeAndSortReviews(cloudList = []) {
  const map = new Map();
  INITIAL_REVIEWS.forEach((item) => {
    const norm = normalizeReviewItem(item);
    if (norm) map.set(norm.id, norm);
  });
  (Array.isArray(cloudList) ? cloudList : []).forEach((item) => {
    const norm = normalizeReviewItem(item);
    if (norm && norm.id) {
      const existing = map.get(norm.id);
      if (existing && (!norm.text || !norm.name)) {
        map.set(norm.id, normalizeReviewItem({ ...existing, ...norm }));
      } else {
        map.set(norm.id, norm);
      }
    }
  });
  return Array.from(map.values()).sort(
    (a, b) => (Number(b.timestamp) || new Date(b.createdAt || 0).getTime() || 0) - (Number(a.timestamp) || new Date(a.createdAt || 0).getTime() || 0)
  );
}

export function getCustomerReviews() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REVIEWS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_REVIEWS, JSON.stringify(INITIAL_REVIEWS));
      return INITIAL_REVIEWS.map(normalizeReviewItem);
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return mergeAndSortReviews(parsed);
    }
    return INITIAL_REVIEWS.map(normalizeReviewItem);
  } catch (e) {
    return INITIAL_REVIEWS.map(normalizeReviewItem);
  }
}

/**
 * Tambah ulasan / komentar baru dari pembeli atau pengunjung (Realtime Cloud + Local + Broadcast)
 */
export function createNewCustomerReview({
  user,
  guestName = '',
  stars = 5,
  text,
  category = 'Komentar & Testimoni'
}) {
  const now = new Date();
  const formattedDateTime = formatIndonesianDateTime(now);
  const newId = `REV-${now.getTime()}-${Math.floor(100 + Math.random() * 900)}`;

  const resolvedName =
    user?.name ||
    user?.displayName ||
    (user?.username ? `@${user.username}` : '') ||
    String(guestName || '').trim() ||
    'Pelanggan ChaizStore';
  const isVerified = Boolean(user);

  const newReview = {
    id: newId,
    userId: user?.id || user?.userId || null,
    username: user?.username || '',
    name: resolvedName,
    email: user?.email || '-',
    picture: user?.picture || user?.photoURL || null,
    avatarLetter: resolvedName.replace(/^@/, '').charAt(0).toUpperCase() || 'P',
    isGoogle: !!(user?.isGoogle || (user?.email && user?.email.includes('@'))),
    isVerifiedUser: isVerified,
    stars: Math.max(1, Math.min(5, parseInt(stars, 10) || 5)),
    text: String(text || '').trim(),
    role: category || 'Komentar & Testimoni',
    category: category || 'Komentar & Testimoni',
    date: formattedDateTime,
    dateTime: formattedDateTime,
    createdAt: now.toISOString(),
    timestamp: now.getTime(),
    comments: []
  };

  const current = getCustomerReviews();
  const updated = mergeAndSortReviews([newReview, ...current.filter((r) => r.id !== newId)]);
  localStorage.setItem(STORAGE_KEY_REVIEWS, JSON.stringify(updated));

  // Sync atomic ke Cloud Firebase RTDB
  writeToFirebase(`${FIREBASE_PATH_REVIEWS}/${newId}`, newReview).catch(() => {});

  // Broadcast ke tab browser lain
  broadcastSync('NEW_CUSTOMER_REVIEW', newReview);

  return newReview;
}

/**
 * Tambah balasan / komentar di dalam kartu testimoni tertentu (aktif realtime + tanggal & jam WIB)
 */
export function addReplyToCustomerReview(reviewId, { user = null, guestName = '', text = '' } = {}) {
  const cleanText = String(text || '').trim();
  if (!reviewId || cleanText.length < 2) {
    throw new Error('Komentar minimal 2 karakter.');
  }

  const now = new Date();
  const formattedDateTime = formatIndonesianDateTime(now);
  const resolvedName =
    user?.name ||
    user?.displayName ||
    (user?.username ? `@${user.username}` : '') ||
    String(guestName || '').trim() ||
    'Pengunjung ChaizStore';

  const replyId = `COM-${now.getTime()}-${Math.floor(100 + Math.random() * 900)}`;
  const replyObj = {
    id: replyId,
    reviewId,
    name: resolvedName,
    email: user?.email || '',
    username: user?.username || '',
    picture: user?.picture || user?.photoURL || null,
    avatarLetter: resolvedName.replace(/^@/, '').charAt(0).toUpperCase() || 'K',
    isVerifiedUser: Boolean(user),
    text: cleanText,
    dateTime: formattedDateTime,
    createdAt: now.toISOString(),
    timestamp: now.getTime()
  };

  const current = getCustomerReviews();
  let targetParent = current.find((r) => r.id === reviewId) || INITIAL_REVIEWS.find((r) => r.id === reviewId);
  if (!targetParent) {
    throw new Error('Testimoni tidak ditemukan.');
  }

  const normalizedParent = normalizeReviewItem(targetParent);
  const nextComments = [...(normalizedParent.comments || []), replyObj];
  const updatedParent = {
    ...normalizedParent,
    comments: nextComments
  };

  const updatedList = mergeAndSortReviews(
    current.some((r) => r.id === reviewId)
      ? current.map((r) => (r.id === reviewId ? updatedParent : r))
      : [updatedParent, ...current]
  );

  localStorage.setItem(STORAGE_KEY_REVIEWS, JSON.stringify(updatedList));

  // Pastikan parent review ikut tertulis di Firebase agar tidak kehilangan metadata jika seed review pertama kali dibalas
  const commentsMap = {};
  nextComments.forEach((c) => {
    commentsMap[c.id] = c;
  });
  updateInFirebase(`${FIREBASE_PATH_REVIEWS}/${reviewId}`, {
    ...updatedParent,
    comments: commentsMap
  }).catch(() => {});

  broadcastSync('REVIEWS_UPDATED', updatedList);

  return { reply: replyObj, reviews: updatedList };
}

export function addCustomerReview(review) {
  try {
    const now = new Date();
    const formattedDateTime = review?.dateTime || formatIndonesianDateTime(review?.createdAt || now);
    const enriched = normalizeReviewItem({
      ...review,
      date: review?.date || formattedDateTime,
      dateTime: formattedDateTime,
      createdAt: review?.createdAt || now.toISOString(),
      timestamp: review?.timestamp || now.getTime(),
      comments: review?.comments || []
    });
    const reviews = getCustomerReviews();
    const updated = mergeAndSortReviews([enriched, ...reviews.filter((r) => r.id !== enriched.id)]);
    localStorage.setItem(STORAGE_KEY_REVIEWS, JSON.stringify(updated));
    broadcastSync('NEW_CUSTOMER_REVIEW', enriched);
    writeToFirebase(`${FIREBASE_PATH_REVIEWS}/${enriched.id}`, enriched).catch(() => {});
    return updated;
  } catch (e) {
    return [];
  }
}

/**
 * Sinkronkan ulasan pelanggan dari Firebase Cloud
 */
export async function syncCustomerReviewsFromCloud() {
  try {
    const cloudReviews = await readFromFirebase(FIREBASE_PATH_REVIEWS);
    if (cloudReviews) {
      const rawList = Array.isArray(cloudReviews)
        ? cloudReviews.filter(Boolean)
        : Object.values(cloudReviews).filter(Boolean);
      const revList = mergeAndSortReviews([...getCustomerReviews(), ...rawList]);
      localStorage.setItem(STORAGE_KEY_REVIEWS, JSON.stringify(revList));
      return revList;
    }
  } catch (e) {}
  return getCustomerReviews();
}

/**
 * Streaming Realtime Ulasan Pelanggan dari Cloud Firebase
 */
export function listenToCustomerReviews(callback) {
  if (typeof window === 'undefined' || typeof callback !== 'function') return () => {};

  return listenToFirebase(FIREBASE_PATH_REVIEWS, (cloudReviews) => {
    if (cloudReviews === undefined) {
      callback(getCustomerReviews());
      return;
    }
    if (cloudReviews === null) {
      callback(INITIAL_REVIEWS.map(normalizeReviewItem));
      return;
    }

    try {
      const rawList = Array.isArray(cloudReviews)
        ? cloudReviews.filter(Boolean)
        : Object.values(cloudReviews).filter(Boolean);
      const revList = mergeAndSortReviews(rawList);
      localStorage.setItem(STORAGE_KEY_REVIEWS, JSON.stringify(revList));
      callback(revList);
    } catch (e) {
      callback(getCustomerReviews());
    }
  });
}

// ===================================================================
// 5. AUTOMATIC FIREBASE REALTIME LISTENER INITIALIZER
// ===================================================================

let isListenerActive = false;

export function initTransactionsFirebaseSync() {
  if (isListenerActive || typeof window === 'undefined') return;
  isListenerActive = true;

  // Sinkronisasi Realtime Ulasan & Komentar Pelanggan dari Cloud
  listenToFirebase(FIREBASE_PATH_REVIEWS, (cloudReviews) => {
    if (cloudReviews === null) return;

    try {
      const rawList = Array.isArray(cloudReviews)
        ? cloudReviews.filter(Boolean)
        : Object.values(cloudReviews).filter(Boolean);
      const revList = mergeAndSortReviews(rawList);

      localStorage.setItem(STORAGE_KEY_REVIEWS, JSON.stringify(revList));
      broadcastSync('REVIEWS_UPDATED', revList);
    } catch (err) {
      console.warn('Error syncing cloud reviews:', err);
    }
  });
}

// Inisialisasi otomatis listener saat file ini dimuat di browser
if (typeof window !== 'undefined') {
  initTransactionsFirebaseSync();
}
