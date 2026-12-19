import { getUserStore } from './sellerStores';

const CS_CHAT_HISTORY_KEY = 'chaiz_chatme_cs_history_v1';

/**
 * URL halaman/domain khusus chatting ChatMe (/chat • chat.html)
 */
export function getChatPortalUrl(params = null) {
  if (!params || typeof params !== 'object') return '/chat';
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      qs.set(k, String(v).trim());
    }
  });
  const s = qs.toString();
  return s ? `/chat?${s}` : '/chat';
}

export function sanitizeHandle(raw) {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

/**
 * Format nama pelanggan khusus untuk dilihat Seller (selalu @username, bukan email pribadi)
 */
export function formatCustomerUsernameDisplay(username, fallbackName = '') {
  const clean = sanitizeHandle(username);
  if (clean) return `@${clean}`;
  const fallbackClean = sanitizeHandle(fallbackName);
  return fallbackClean ? `@${fallbackClean}` : '@pelanggan';
}

export function buildDevAdminThreadId(userId) {
  const clean = String(userId || '').trim();
  return clean ? `dev_${clean}` : '';
}

export function buildCustomerSellerThreadId(customerId, sellerId) {
  const c = String(customerId || '').trim();
  const s = String(sellerId || '').trim();
  if (!c || !s) return '';
  return `p2p_${c}__${s}`;
}

/**
 * Cek apakah user terdaftar sebagai Seller Toko resmi (approved: open atau closed).
 * Digunakan untuk membedakan warna tombol ChatMe (OREN untuk Seller, Biru/Indigo untuk Non-Seller).
 */
export function getActiveApprovedSellerStore(authUser) {
  if (!authUser) return null;
  try {
    const store = getUserStore(authUser.id, authUser.email);
    if (!store) return null;
    if (store.status === 'open' || store.status === 'closed') return store;
    return null;
  } catch {
    return null;
  }
}

export function isApprovedSellerAccount(authUser) {
  return Boolean(getActiveApprovedSellerStore(authUser));
}

/**
 * Riwayat lokal chat dengan CS Chaiz AI di halaman ChatMe
 */
export function loadLocalCsChatHistory(authUser = null) {
  try {
    const key = authUser?.id ? `${CS_CHAT_HISTORY_KEY}_${authUser.id}` : CS_CHAT_HISTORY_KEY;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLocalCsChatHistory(messages, authUser = null) {
  try {
    const key = authUser?.id ? `${CS_CHAT_HISTORY_KEY}_${authUser.id}` : CS_CHAT_HISTORY_KEY;
    localStorage.setItem(key, JSON.stringify((messages || []).slice(-60)));
  } catch {}
}
