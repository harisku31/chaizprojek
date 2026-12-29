// ===================================================================
// CHAIZSTORE PRODUCTS & WAREHOUSE VAULT ENGINE
// Atomic Server + Firebase RTDB + localStorage Sync Across All Devices
// ===================================================================

import {
  writeToFirebase,
  readFromFirebase,
  listenToFirebase
} from './firebase.js';
import { fetchProductsFromSql, mutateProductInSql } from './sqlApi.js';
import { subscribeProductsSocket } from './socketClient.js';
import {
  normalizeDeliveryMode,
  normalizeDurationUnit,
  formatDurationLabel,
  parseDurationSpec,
  TOPUP_PRODUCTS_CATALOG,
  BASE_COMBINED_CATALOG,
  mergeProductsWithCatalog,
  resolveProductIndex,
  applyProductMutationOnList
} from './productCatalogCore.js';

export {
  normalizeDeliveryMode,
  normalizeDurationUnit,
  formatDurationLabel,
  parseDurationSpec,
  TOPUP_PRODUCTS_CATALOG
};

const DB_STORAGE_KEY = 'chaiz_products_database';
const PENDING_MUTATIONS_KEY = 'chaiz_products_pending_mutations';
const RECONCILED_V2_KEY = 'chaiz_products_v2_reconciled';
const DEMO_SEED_ACC_IDS = new Set(['acc_canva_1', 'acc_gemini_1', 'acc_gemini_2']);
const SYNC_CHANNEL_NAME = 'chaiz_products_sync';
const FIREBASE_PATH_PRODUCTS = 'products';

let isCloudProductSyncing = false;
let lastResumeSyncAt = 0;

function getSavedAdminSessionToken() {
  if (typeof window === 'undefined') return '';
  try {
    const raw =
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('chaiz_admin_session')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('chaiz_admin_session')) ||
      '';
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    return String(parsed?.token || '').trim();
  } catch {
    return '';
  }
}

function loadPendingMutations() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_MUTATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((m) => m && m.mutId && m.action) : [];
  } catch {
    return [];
  }
}

function savePendingMutations(list) {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!list || list.length === 0) {
      localStorage.removeItem(PENDING_MUTATIONS_KEY);
    } else {
      localStorage.setItem(PENDING_MUTATIONS_KEY, JSON.stringify(list.slice(-30)));
    }
  } catch {}
}

function enqueuePendingMutation(mutation) {
  if (!mutation || !mutation.action) return null;
  const mutWithId = {
    ...mutation,
    mutId: mutation.mutId || `mut_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    queuedAt: mutation.queuedAt || new Date().toISOString()
  };
  const current = loadPendingMutations();
  savePendingMutations([...current, mutWithId]);
  return mutWithId;
}

function removePendingMutation(mutId) {
  if (!mutId) return;
  const filtered = loadPendingMutations().filter((m) => m.mutId !== mutId);
  savePendingMutations(filtered);
}

export function getPendingProductSyncCount() {
  return loadPendingMutations().length;
}

function applyPendingMutationsOnCatalog(cloudList) {
  const pending = loadPendingMutations();
  if (pending.length === 0) return mergeProductsWithCatalog(cloudList);
  let acc = mergeProductsWithCatalog(cloudList);
  for (const mut of pending) {
    acc = applyProductMutationOnList(acc, mut);
  }
  return acc;
}

function broadcastProductsUpdate(products, reason = 'STOCK_UPDATED', meta = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('chaiz_stock_updated', {
        detail: { reason, meta, products }
      })
    );
  }

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
      bc.postMessage({ type: 'PRODUCTS_UPDATED', reason, meta, products });
      setTimeout(() => bc.close(), 100);
    } catch {}
  }
}

// Inisialisasi Database Produk dan Gudang Restock
export function initializeProductsDatabase() {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const merged = mergeProductsWithCatalog(parsed);
        localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(merged));
        return merged;
      }
    }
  } catch (e) {
    console.error('Error loading product database, resetting to default:', e);
  }

  const initial = BASE_COMBINED_CATALOG.map((p) => {
    const accounts = [];
    if (p.id === 'gemini-advanced') {
      accounts.push(
        {
          id: 'acc_gemini_1',
          email: 'gemini.ultra.pro1@gmail.com',
          password: 'GeminiPass2026!',
          note: 'Gemini 1.5 Pro 2TB Cloud',
          addedAt: new Date(Date.now() - 3600000 * 24).toISOString()
        },
        {
          id: 'acc_gemini_2',
          email: 'gemini.vip.ai2@gmail.com',
          password: 'AiMasterGemini#99',
          note: 'Paket 1 Tahun Garansi',
          addedAt: new Date(Date.now() - 3600000 * 12).toISOString()
        }
      );
    } else if (p.id === 'canva-pro') {
      accounts.push({
        id: 'acc_canva_1',
        email: 'canva.team.desain@gmail.com',
        password: 'CanvaMagicStudio#77',
        note: 'Brand Kit & Template Unlocked',
        addedAt: new Date(Date.now() - 3600000 * 5).toISOString()
      });
    }

    return {
      ...p,
      deliveryMode: normalizeDeliveryMode(p.deliveryMode),
      accounts
    };
  });

  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(initial));
  } catch (err) {
    console.warn('Unable to persist initial product database:', err);
  }

  return initial;
}

// Ambil seluruh produk dari database gudang (selalu memastikan item katalog terbaru tersedia)
export function getDatabaseProducts() {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (parsed.length < BASE_COMBINED_CATALOG.length) {
          const upgraded = mergeProductsWithCatalog(parsed);
          localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(upgraded));
          return upgraded;
        }
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to get database products:', e);
  }
  return initializeProductsDatabase();
}

export function getDatabaseProductById(id) {
  const products = getDatabaseProducts();
  return products.find((p) => p.id === id) || null;
}

/**
 * Push mutasi ke Backend Server API (merge atomik server-side) dengan fallback Firebase langsung.
 */
async function syncMutationToCloudAndServer(queuedMut, fallbackCatalog, { delayMs = 0 } = {}) {
  if (delayMs > 0) {
    await new Promise((r) => setTimeout(r, delayMs));
  }

  const token = getSavedAdminSessionToken();
  const isOrderDeduction =
    queuedMut?.action === 'deduct_stock' || queuedMut?.action === 'claim_instant';

  if (queuedMut && (token || (isOrderDeduction && queuedMut.orderId))) {
    try {
      const res = await mutateProductInSql(queuedMut, token);
      if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
        removePendingMutation(queuedMut.mutId);
        const merged = applyPendingMutationsOnCatalog(res.data);
        try {
          isCloudProductSyncing = true;
          localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(merged));
          isCloudProductSyncing = false;
        } catch {}
        broadcastProductsUpdate(merged, 'CLOUD_SYNC', { via: 'server_api' });
        return { ok: true, via: 'server_api', products: merged };
      }
    } catch (_) {}
  }

  // Fallback langsung ke Firebase RTDB jika endpoint API tidak tersedia / sesi customer awal
  try {
    const fbRes = await writeToFirebase(FIREBASE_PATH_PRODUCTS, fallbackCatalog);
    if (fbRes?.success) {
      if (queuedMut?.mutId) removePendingMutation(queuedMut.mutId);
      return { ok: true, via: 'firebase_direct', products: fallbackCatalog };
    }
  } catch (_) {}

  return {
    ok: false,
    error: 'Gagal menyinkronkan perubahan ke Cloud. Tersimpan sementara di perangkat ini.'
  };
}

// Simpan perubahan ke storage, broadcast lokal, antrekan mutasi atomik, dan sinkronkan ke Cloud
function saveAndBroadcastProducts(
  products,
  reason = 'STOCK_UPDATED',
  meta = {},
  syncToCloud = true,
  backendMutation = null,
  syncOptions = {}
) {
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(products));
  } catch (e) {
    console.error('Failed to save products to localStorage:', e);
  }

  broadcastProductsUpdate(products, reason, meta);

  if (!syncToCloud || isCloudProductSyncing) {
    return Promise.resolve({ ok: true, skipped: true });
  }

  const mutationPayload = backendMutation || { action: 'full_replace', products };
  const queuedMut = enqueuePendingMutation(mutationPayload);
  return syncMutationToCloudAndServer(queuedMut, products, syncOptions);
}

/**
 * Flush seluruh mutasi lokal yang tertunda agar perangkat Laptop/HP kembali sinkron dengan Cloud.
 */
export async function flushPendingProductMutations() {
  const pending = loadPendingMutations();
  if (pending.length === 0) return { ok: true, flushed: 0 };

  let flushed = 0;
  for (const mut of pending) {
    const currentCatalog = getDatabaseProducts();
    const res = await syncMutationToCloudAndServer(mut, currentCatalog);
    if (res?.ok) {
      flushed += 1;
    } else {
      return { ok: false, flushed, remaining: loadPendingMutations().length };
    }
  }
  return { ok: true, flushed, remaining: loadPendingMutations().length };
}

/**
 * Tarik katalog Gudang & stok terbaru dari Server / Firebase Cloud (untuk HP, Laptop & Tab Gudang).
 */
export async function syncProductsFromCloud({ force = false } = {}) {
  try {
    // 1. Upload perubahan lokal yang belum sempat terkirim sebelum menarik data cloud
    await flushPendingProductMutations();

    // 2. Ambil snapshot segar dari API backend atau langsung Firebase RTDB (tanpa cache basi)
    let rawCloud = null;
    try {
      const apiList = await fetchProductsFromSql();
      if (Array.isArray(apiList) && apiList.length > 0) {
        rawCloud = apiList;
      }
    } catch (_) {}

    if (!rawCloud) {
      const fbList = await readFromFirebase(FIREBASE_PATH_PRODUCTS, { ttlMs: force ? 0 : 1500 });
      if (fbList && typeof fbList === 'object') {
        rawCloud = Array.isArray(fbList) ? fbList : Object.values(fbList);
      }
    }

    if (!rawCloud || rawCloud.length === 0) {
      return { ok: false, products: getDatabaseProducts() };
    }

    // Selamatkan restock lama di Admin Laptop (pre-v2) yang sempat tersimpan lokal saja sebelum fix ini
    if (
      typeof localStorage !== 'undefined' &&
      !localStorage.getItem(RECONCILED_V2_KEY) &&
      getSavedAdminSessionToken()
    ) {
      localStorage.setItem(RECONCILED_V2_KEY, '1');
      try {
        const localRaw = JSON.parse(localStorage.getItem(DB_STORAGE_KEY) || '[]');
        const cloudMerged = mergeProductsWithCatalog(rawCloud);
        if (Array.isArray(localRaw) && localRaw.length > 0) {
          let rescuedAny = false;
          for (const lp of localRaw) {
            if (!lp || !lp.id) continue;
            const cp = cloudMerged.find((c) => c && c.id === lp.id);
            const localAccs = Array.isArray(lp.accounts) ? lp.accounts : [];
            const cloudAccs = Array.isArray(cp?.accounts) ? cp.accounts : [];
            if (cloudAccs.length === 0 && localAccs.length > 0) {
              for (const acc of localAccs) {
                if (acc && acc.id && !DEMO_SEED_ACC_IDS.has(acc.id)) {
                  enqueuePendingMutation({
                    action: 'add_account',
                    productId: lp.id,
                    account: acc
                  });
                  rescuedAny = true;
                }
              }
            }
          }
          if (rescuedAny) {
            await flushPendingProductMutations();
            const refreshedAfterRescue = await fetchProductsFromSql().catch(() => null);
            if (Array.isArray(refreshedAfterRescue) && refreshedAfterRescue.length > 0) {
              rawCloud = refreshedAfterRescue;
            }
          }
        }
      } catch (_) {}
    }

    const merged = applyPendingMutationsOnCatalog(rawCloud);
    isCloudProductSyncing = true;
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(merged));
    isCloudProductSyncing = false;

    broadcastProductsUpdate(merged, 'CLOUD_SYNC', { via: 'pull' });
    return { ok: true, products: merged, pendingCount: getPendingProductSyncCount() };
  } catch (err) {
    isCloudProductSyncing = false;
    return { ok: false, error: err?.message, products: getDatabaseProducts() };
  }
}

/**
 * Paksa unggah seluruh katalog lokal saat ini ke Cloud (bila Admin butuh menyamakan paksa dari perangkat ini).
 */
export async function pushLocalProductsToCloud() {
  const localList = mergeProductsWithCatalog(getDatabaseProducts());
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(localList));
  savePendingMutations([]);
  const res = await syncMutationToCloudAndServer(
    enqueuePendingMutation({ action: 'full_replace', products: localList }),
    localList
  );
  broadcastProductsUpdate(localList, 'MANUAL_CLOUD_PUSH', {});
  return res;
}

// Tambah Akun Baru (Email, Password, User, PIN & Durasi) -> Otomatis Restock Nambah +1
export function addAccountToProduct(
  productId,
  {
    email = '',
    password = '',
    username = '',
    pin = '',
    note = '',
    durationValue = null,
    durationUnit = ''
  }
) {
  const cleanEmail = String(email || '').trim();
  const cleanPassword = String(password || '').trim();
  const cleanUsername = String(username || '').trim();
  const cleanPin = String(pin || '').trim();
  const cleanNote = String(note || '').trim();

  if ((!cleanEmail && !cleanUsername) || (!cleanPassword && !cleanPin)) {
    throw new Error('Isi minimal Email/User dan Password/PIN akun!');
  }

  const products = getDatabaseProducts();
  const index = products.findIndex((p) => p.id === productId);
  if (index === -1) {
    throw new Error('Produk tidak ditemukan!');
  }

  const parsedDur =
    durationValue !== null && durationValue !== undefined && durationValue !== '' && durationUnit
      ? parseDurationSpec(durationValue, durationUnit)
      : null;

  const target = products[index];
  const newAccount = {
    id: 'acc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    email: cleanEmail,
    password: cleanPassword,
    username: cleanUsername,
    pin: cleanPin,
    note: cleanNote,
    durationValue: parsedDur ? parsedDur.durationValue : null,
    durationUnit: parsedDur ? parsedDur.durationUnit : '',
    durationLabel: parsedDur ? parsedDur.durationLabel : '',
    addedAt: new Date().toISOString()
  };

  const updatedAccounts = Array.isArray(target.accounts) ? [...target.accounts, newAccount] : [newAccount];
  const updatedStock = Math.max(0, (target.stock || 0) + 1);

  products[index] = {
    ...target,
    stock: updatedStock,
    accounts: updatedAccounts
  };

  const cloudSyncPromise = saveAndBroadcastProducts(
    products,
    'ACCOUNT_ADDED',
    {
      productId,
      productName: target.name,
      email: newAccount.email || newAccount.username,
      durationLabel: newAccount.durationLabel,
      newStock: updatedStock
    },
    true,
    { action: 'add_account', productId, account: newAccount }
  );

  return {
    success: true,
    product: products[index],
    newStock: updatedStock,
    addedAccount: newAccount,
    cloudSyncPromise
  };
}

// Perbarui Akun Restock di Vault Gudang (Edit Email, Password, User, PIN & Durasi)
export function updateAccountInProduct(
  productId,
  accountId,
  {
    email = '',
    password = '',
    username = '',
    pin = '',
    note = '',
    durationValue = null,
    durationUnit = ''
  }
) {
  const cleanEmail = String(email || '').trim();
  const cleanPassword = String(password || '').trim();
  const cleanUsername = String(username || '').trim();
  const cleanPin = String(pin || '').trim();
  const cleanNote = String(note || '').trim();

  if ((!cleanEmail && !cleanUsername) || (!cleanPassword && !cleanPin)) {
    throw new Error('Isi minimal Email/User dan Password/PIN akun!');
  }

  const products = getDatabaseProducts();
  const index = products.findIndex((p) => p.id === productId);
  if (index === -1) {
    throw new Error('Produk tidak ditemukan!');
  }

  const target = products[index];
  const existingList = Array.isArray(target.accounts) ? target.accounts : [];
  const accIdx = existingList.findIndex((acc) => acc && acc.id === accountId);
  if (accIdx === -1) {
    throw new Error('Akun restock tidak ditemukan di Vault!');
  }

  const parsedDur =
    durationValue !== null && durationValue !== undefined && durationValue !== '' && durationUnit
      ? parseDurationSpec(durationValue, durationUnit)
      : null;

  const updatedAccount = {
    ...existingList[accIdx],
    email: cleanEmail,
    password: cleanPassword,
    username: cleanUsername,
    pin: cleanPin,
    note: cleanNote,
    durationValue: parsedDur ? parsedDur.durationValue : null,
    durationUnit: parsedDur ? parsedDur.durationUnit : '',
    durationLabel: parsedDur ? parsedDur.durationLabel : '',
    updatedAt: new Date().toISOString()
  };

  const updatedAccounts = [...existingList];
  updatedAccounts[accIdx] = updatedAccount;

  products[index] = {
    ...target,
    accounts: updatedAccounts
  };

  const cloudSyncPromise = saveAndBroadcastProducts(
    products,
    'ACCOUNT_UPDATED',
    {
      productId,
      productName: target.name,
      accountId,
      durationLabel: updatedAccount.durationLabel
    },
    true,
    { action: 'update_account', productId, accountId, account: updatedAccount }
  );

  return {
    success: true,
    product: products[index],
    updatedAccount,
    cloudSyncPromise
  };
}

// Hapus satu akun dari Vault Gudang (Stok berkurang -1)
export function deleteAccountFromProduct(productId, accountId) {
  const products = getDatabaseProducts();
  const index = products.findIndex((p) => p.id === productId);
  if (index === -1) {
    throw new Error('Produk tidak ditemukan!');
  }

  const target = products[index];
  const updatedAccounts = (target.accounts || []).filter((acc) => acc.id !== accountId);
  const updatedStock = Math.max(0, (target.stock || 1) - 1);

  products[index] = {
    ...target,
    stock: updatedStock,
    accounts: updatedAccounts
  };

  const cloudSyncPromise = saveAndBroadcastProducts(
    products,
    'ACCOUNT_DELETED',
    {
      productId,
      productName: target.name,
      accountId,
      newStock: updatedStock
    },
    true,
    { action: 'delete_account', productId, accountId }
  );

  return {
    success: true,
    product: products[index],
    newStock: updatedStock,
    cloudSyncPromise
  };
}

// Atur Restock Secara Manuality (Manual Stok Langsung)
export function updateStockManuality(productId, newStockValue) {
  const parsedStock = parseInt(newStockValue, 10);
  if (isNaN(parsedStock) || parsedStock < 0) {
    throw new Error('Jumlah restock harus berupa angka positif (minimal 0)!');
  }

  const products = getDatabaseProducts();
  const index = products.findIndex((p) => p.id === productId);
  if (index === -1) {
    throw new Error('Produk tidak ditemukan!');
  }

  const target = products[index];
  const oldStock = target.stock || 0;

  products[index] = {
    ...target,
    stock: parsedStock
  };

  const cloudSyncPromise = saveAndBroadcastProducts(
    products,
    'MANUAL_RESTOCK',
    {
      productId,
      productName: target.name,
      oldStock,
      newStock: parsedStock
    },
    true,
    { action: 'manual_stock', productId, stock: parsedStock }
  );

  return {
    success: true,
    product: products[index],
    newStock: parsedStock,
    diff: parsedStock - oldStock,
    cloudSyncPromise
  };
}

// Kurangi stok produk saat transaksi diproses/dikirim oleh Admin (Realtime Sync ke Pembeli & Admin)
export function deductProductStock(productIdentifier, qty = 1, sentAccountEmail = null, orderId = '') {
  const products = getDatabaseProducts();
  const cleanQty = Math.max(1, parseInt(qty, 10) || 1);

  if (!productIdentifier) return null;

  const index = resolveProductIndex(products, productIdentifier);
  if (index === -1) {
    console.warn(`[Stock Deduction] Produk "${productIdentifier}" tidak ditemukan di database.`);
    return null;
  }

  const target = products[index];
  const oldStock = typeof target.stock === 'number' ? target.stock : 5;
  const newStock = Math.max(0, oldStock - cleanQty);

  let updatedAccounts = Array.isArray(target.accounts) ? [...target.accounts] : [];
  if (sentAccountEmail && updatedAccounts.length > 0) {
    const cleanMail = String(sentAccountEmail).toLowerCase().trim();
    const accMatchIdx = updatedAccounts.findIndex(
      (a) => a.email && a.email.toLowerCase().trim() === cleanMail
    );
    if (accMatchIdx !== -1) {
      updatedAccounts.splice(accMatchIdx, 1);
    }
  }

  products[index] = {
    ...target,
    stock: newStock,
    accounts: updatedAccounts
  };

  const cloudSyncPromise = saveAndBroadcastProducts(
    products,
    'PURCHASE_STOCK_DEDUCTED',
    {
      productId: target.id,
      productName: target.name,
      deductedQty: cleanQty,
      oldStock,
      newStock
    },
    true,
    {
      action: 'deduct_stock',
      productId: target.id,
      productIdentifier,
      qty: cleanQty,
      sentAccountEmail,
      orderId
    }
  );

  return {
    success: true,
    product: products[index],
    deductedQty: cleanQty,
    oldStock,
    newStock,
    cloudSyncPromise
  };
}

/**
 * Ubah Mode Pengiriman Produk Resmi ('manual' atau 'instant')
 */
export function updateProductDeliveryMode(productId, mode) {
  const cleanMode = normalizeDeliveryMode(mode);
  const products = getDatabaseProducts();
  const index = products.findIndex((p) => p && p.id === productId);
  if (index === -1) {
    throw new Error('Produk tidak ditemukan!');
  }

  products[index] = {
    ...products[index],
    deliveryMode: cleanMode
  };

  const cloudSyncPromise = saveAndBroadcastProducts(
    products,
    'DELIVERY_MODE_UPDATED',
    {
      productId,
      productName: products[index].name,
      deliveryMode: cleanMode
    },
    true,
    { action: 'delivery_mode', productId, deliveryMode: cleanMode }
  );

  return {
    success: true,
    product: products[index],
    deliveryMode: cleanMode,
    cloudSyncPromise
  };
}

/**
 * Klaim akun otomatis dari Vault Gudang untuk pesanan produk Instant yang sudah LUNAS.
 */
export function claimVaultAccountsForInstantOrder(
  productIdentifier,
  qty = 1,
  requestedDuration = '',
  orderId = ''
) {
  const rawIdentifier = String(productIdentifier || '').trim().toLowerCase();
  if (!rawIdentifier) {
    return { ok: false, reason: 'missing_identifier' };
  }

  const products = getDatabaseProducts();
  const aliasMap = {
    'roblox-100r': 'topup-roblox',
    'steam-game-valve': 'steam-original'
  };
  const resolvedId = aliasMap[rawIdentifier] || rawIdentifier;
  const index = products.findIndex((p) => {
    if (!p) return false;
    const pid = String(p.id || '').toLowerCase();
    const pname = String(p.name || '').toLowerCase();
    return pid === resolvedId || pid === rawIdentifier || pname === rawIdentifier;
  });

  if (index === -1) {
    return { ok: false, reason: 'product_not_found' };
  }

  const target = products[index];
  if (normalizeDeliveryMode(target.deliveryMode) !== 'instant') {
    return { ok: false, reason: 'manual_mode', deliveryMode: 'manual' };
  }

  const needQty = Math.max(1, parseInt(qty, 10) || 1);
  const vaultAccounts = Array.isArray(target.accounts) ? [...target.accounts] : [];
  const requestedSpec = parseDurationSpec(requestedDuration);

  let selectedIndices = [];
  if (requestedSpec) {
    const exactIndices = [];
    const legacyUntaggedIndices = [];
    vaultAccounts.forEach((acc, idx) => {
      if (!acc) return;
      const accSpec =
        acc.durationValue && acc.durationUnit
          ? parseDurationSpec(acc.durationValue, acc.durationUnit)
          : parseDurationSpec(acc.durationLabel);
      if (accSpec && accSpec.canonicalKey === requestedSpec.canonicalKey) {
        exactIndices.push(idx);
      } else if (!accSpec && !acc.durationLabel && !acc.durationValue) {
        legacyUntaggedIndices.push(idx);
      }
    });
    selectedIndices = [...exactIndices, ...legacyUntaggedIndices].slice(0, needQty);
  } else {
    selectedIndices = vaultAccounts.map((_, idx) => idx).slice(0, needQty);
  }

  if (selectedIndices.length < needQty) {
    return {
      ok: false,
      reason: requestedSpec ? 'insufficient_vault_for_duration' : 'insufficient_vault',
      requestedDuration: requestedSpec ? requestedSpec.durationLabel : '',
      availableVault: selectedIndices.length,
      needQty
    };
  }

  const selectedSet = new Set(selectedIndices);
  const claimedRaw = selectedIndices.map((idx) => vaultAccounts[idx]);
  const remainingAccounts = vaultAccounts.filter((_, idx) => !selectedSet.has(idx));
  const oldStock = typeof target.stock === 'number' ? target.stock : vaultAccounts.length;
  const newStock = Math.max(0, oldStock - needQty);

  products[index] = {
    ...target,
    stock: newStock,
    accounts: remainingAccounts
  };

  saveAndBroadcastProducts(
    products,
    'INSTANT_ORDER_VAULT_CLAIMED',
    {
      productId: target.id,
      productName: target.name,
      claimedQty: needQty,
      requestedDuration: requestedSpec ? requestedSpec.durationLabel : '',
      oldStock,
      newStock
    },
    true,
    {
      action: 'claim_instant',
      productId: target.id,
      claimedIds: claimedRaw.map((c) => c.id),
      qty: needQty,
      newStock,
      orderId
    },
    // Tunggu sebentar agar write transaksi orderId selesai ke Firebase sebelum verifikasi /api/products
    { delayMs: orderId ? 400 : 0 }
  );

  const claimedAccounts = claimedRaw.map((acc, idx) => ({
    index: idx + 1,
    id: acc.id || `acc_${Date.now()}_${idx}`,
    account: acc.email || '',
    password: acc.password || '',
    username: acc.username || '',
    pin: acc.pin || '',
    note: acc.note || '',
    durationLabel: acc.durationLabel || (requestedSpec ? requestedSpec.durationLabel : '')
  }));
  const first = claimedAccounts[0];
  const notesText = claimedAccounts
    .map((c) => c.note)
    .filter(Boolean)
    .join(' | ');

  return {
    ok: true,
    productId: target.id,
    productName: target.name,
    newStock,
    claimedAccounts,
    credentials: {
      account: first.account,
      password: first.password,
      username: first.username,
      pin: first.pin,
      profile: claimedAccounts.length > 1 ? `Total ${claimedAccounts.length} Akun (Lihat rincian di bawah)` : '',
      code: ''
    },
    adminNote: notesText
      ? `Pengiriman Otomatis (Instant) dari Gudang ChaizStore. Info Akun: ${notesText}`
      : 'Pesanan Anda telah diproses & dikirim otomatis (Instant) dari Gudang ChaizStore!'
  };
}

/**
 * Tambah Produk Baru buatan Admin (mendukung Foto hasil Crop, Video Promo, Paket Durasi, & Mode Manual/Instant).
 */
export function addCustomProductToDatabase(productInput = {}) {
  const cleanName = String(productInput.name || '').trim();
  if (!cleanName) {
    throw new Error('Nama produk wajib diisi!');
  }

  const priceNum = Math.max(0, parseInt(productInput.currentPrice, 10) || 0);
  const oldPriceRaw = parseInt(productInput.oldPrice, 10);
  const oldPriceNum = !isNaN(oldPriceRaw) && oldPriceRaw > priceNum ? oldPriceRaw : null;
  const stockNum = Math.max(0, parseInt(productInput.stock, 10) || 0);
  const cleanCategory = String(productInput.category || 'produktivitas').trim().toLowerCase() || 'produktivitas';
  const cleanWarranty = String(productInput.warranty || 'Garansi Penuh').trim() || 'Garansi Penuh';

  const catLabels = {
    ai: 'AI PREMIUM',
    streaming: 'STREAMING',
    produktivitas: 'PRODUKTIVITAS',
    utility: 'UTILITY & VPN',
    topup: 'TOP UP & KEY'
  };

  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const newId = `custom-${slug || 'prod'}-${Date.now().toString(36)}`;

  const cleanDurations =
    Array.isArray(productInput.durations) && productInput.durations.length > 0
      ? productInput.durations
          .filter((d) => d && String(d.name || '').trim())
          .map((d, idx) => ({
            id: d.id || `dur_${idx + 1}`,
            name: String(d.name).trim(),
            price: Math.max(0, parseInt(d.price, 10) || priceNum),
            warranty: String(d.warranty || cleanWarranty).trim(),
            tag: String(d.tag || 'Paket').trim()
          }))
      : [
          {
            id: '1m',
            name: cleanWarranty || '1 Bulan',
            price: priceNum,
            warranty: cleanWarranty,
            tag: 'Terlaris'
          }
        ];

  const minPrice =
    cleanDurations.length > 0
      ? Math.min(...cleanDurations.map((d) => Number(d.price) || 0))
      : priceNum;

  const cleanFeatures = Array.isArray(productInput.features)
    ? productInput.features.map((f) => String(f || '').trim()).filter(Boolean)
    : String(productInput.featuresText || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

  const newProduct = {
    id: newId,
    isCustomProduct: true,
    hasAdminEdits: true,
    name: cleanName,
    category: cleanCategory,
    categoryLabel: String(productInput.categoryLabel || catLabels[cleanCategory] || 'PRODUK PREMIUM').trim(),
    isTopUpService: cleanCategory === 'topup',
    icon: productInput.icon || (cleanCategory === 'topup' ? 'fa-solid fa-gamepad' : 'fa-solid fa-box-open'),
    iconColor: productInput.iconColor || '#38bdf8',
    image: String(productInput.image || '').trim(),
    driveFileId: String(productInput.driveFileId || '').trim(),
    imageAspect: String(productInput.imageAspect || '1:1'),
    imageFit: String(productInput.imageFit || 'cover'),
    videoUrl: String(productInput.videoUrl || '').trim(),
    videoDriveFileId: String(productInput.videoDriveFileId || '').trim(),
    stock: stockNum,
    warranty: cleanWarranty,
    badge: String(productInput.badge || 'Produk Baru').trim(),
    badgeClass: String(productInput.badgeClass || 'badge-bestseller'),
    isFlashSale: Boolean(productInput.isFlashSale),
    oldPrice: oldPriceNum,
    currentPrice: minPrice,
    deliveryMode: normalizeDeliveryMode(productInput.deliveryMode),
    features:
      cleanFeatures.length > 0
        ? cleanFeatures
        : [`Garansi ${cleanWarranty}`, 'Proses Cepat & Aman 100%'],
    durations: cleanDurations,
    accounts: [],
    createdAt: new Date().toISOString()
  };

  const products = getDatabaseProducts();
  const updated = [newProduct, ...products];

  const cloudSyncPromise = saveAndBroadcastProducts(
    updated,
    'PRODUCT_ADDED',
    { productId: newProduct.id, productName: newProduct.name },
    true,
    { action: 'add_product', product: newProduct }
  );

  return {
    success: true,
    product: newProduct,
    cloudSyncPromise
  };
}

/**
 * Perbarui detail / foto / video / harga / kategori produk di Gudang & Storefront.
 */
export function updateProductDetailsInDatabase(productId, updates = {}) {
  if (!productId) throw new Error('ID produk wajib diisi!');
  const products = getDatabaseProducts();
  const index = products.findIndex((p) => p && p.id === productId);
  if (index === -1) throw new Error('Produk tidak ditemukan!');

  const existing = products[index];
  const nextDurations =
    Array.isArray(updates.durations) && updates.durations.length > 0
      ? updates.durations
          .filter((d) => d && String(d.name || '').trim())
          .map((d, idx) => ({
            id: d.id || `dur_${Date.now()}_${idx}`,
            name: String(d.name).trim(),
            price: Math.max(0, parseInt(d.price, 10) || 0),
            warranty: String(d.warranty || updates.warranty || existing.warranty || 'Garansi Penuh').trim(),
            tag: String(d.tag || 'Pilihan').trim()
          }))
      : existing.durations;

  const basePrice =
    updates.currentPrice !== undefined
      ? Math.max(0, parseInt(updates.currentPrice, 10) || 0)
      : existing.currentPrice;
  const resolvedMinPrice =
    Array.isArray(nextDurations) && nextDurations.length > 0 && updates.durations
      ? Math.min(...nextDurations.map((d) => Number(d.price) || 0))
      : basePrice;

  const updatedProduct = {
    ...existing,
    hasAdminEdits: true,
    name: updates.name !== undefined ? String(updates.name).trim() || existing.name : existing.name,
    category: updates.category !== undefined ? String(updates.category).trim().toLowerCase() || existing.category : existing.category,
    categoryLabel: updates.categoryLabel !== undefined ? String(updates.categoryLabel).trim() : existing.categoryLabel,
    isTopUpService:
      updates.category !== undefined
        ? String(updates.category).trim().toLowerCase() === 'topup' || Boolean(existing.isTopUpService)
        : Boolean(existing.isTopUpService),
    image: updates.image !== undefined ? String(updates.image).trim() : existing.image,
    driveFileId: updates.driveFileId !== undefined ? String(updates.driveFileId).trim() : existing.driveFileId || '',
    imageAspect: updates.imageAspect !== undefined ? String(updates.imageAspect) : existing.imageAspect || '1:1',
    imageFit: updates.imageFit !== undefined ? String(updates.imageFit) : existing.imageFit || 'cover',
    videoUrl: updates.videoUrl !== undefined ? String(updates.videoUrl).trim() : existing.videoUrl || '',
    videoDriveFileId:
      updates.videoDriveFileId !== undefined
        ? String(updates.videoDriveFileId).trim()
        : existing.videoDriveFileId || '',
    currentPrice: resolvedMinPrice,
    oldPrice:
      updates.oldPrice !== undefined
        ? (parseInt(updates.oldPrice, 10) > resolvedMinPrice ? parseInt(updates.oldPrice, 10) : null)
        : existing.oldPrice,
    stock:
      updates.stock !== undefined
        ? Math.max(0, parseInt(updates.stock, 10) || 0)
        : existing.stock,
    warranty: updates.warranty !== undefined ? String(updates.warranty).trim() || existing.warranty : existing.warranty,
    badge: updates.badge !== undefined ? String(updates.badge).trim() : existing.badge,
    deliveryMode:
      updates.deliveryMode !== undefined
        ? normalizeDeliveryMode(updates.deliveryMode)
        : normalizeDeliveryMode(existing.deliveryMode),
    features:
      Array.isArray(updates.features) && updates.features.length > 0
        ? updates.features.map((f) => String(f || '').trim()).filter(Boolean)
        : existing.features,
    durations: nextDurations,
    updatedAt: new Date().toISOString()
  };

  products[index] = updatedProduct;
  const cloudSyncPromise = saveAndBroadcastProducts(
    products,
    'PRODUCT_UPDATED',
    { productId, productName: updatedProduct.name },
    true,
    { action: 'update_product', productId, product: updatedProduct }
  );

  return {
    success: true,
    product: updatedProduct,
    cloudSyncPromise
  };
}

/**
 * Hapus produk custom buatan Admin dari database Gudang & Storefront.
 */
export function deleteCustomProductFromDatabase(productId) {
  const products = getDatabaseProducts();
  const target = products.find((p) => p && p.id === productId);
  if (!target) throw new Error('Produk tidak ditemukan!');
  if (!target.isCustomProduct) {
    throw new Error('Produk bawaan katalog utama tidak dapat dihapus.');
  }
  const updated = products.filter((p) => p && p.id !== productId);
  const cloudSyncPromise = saveAndBroadcastProducts(
    updated,
    'PRODUCT_DELETED',
    { productId, productName: target.name },
    true,
    { action: 'delete_product', productId }
  );
  return { success: true, cloudSyncPromise };
}

// Listener untuk subscribe perubahan stok realtime (untuk Admin dan Storefront)
export function subscribeToProductChanges(callback) {
  if (typeof window === 'undefined') return () => {};

  const handleCustom = (e) => {
    callback(e.detail?.products || getDatabaseProducts(), e.detail);
  };

  const handleStorage = (e) => {
    if (e.key === DB_STORAGE_KEY) {
      callback(getDatabaseProducts(), { reason: 'STORAGE_EVENT' });
    }
  };

  window.addEventListener('chaiz_stock_updated', handleCustom);
  window.addEventListener('storage', handleStorage);

  let bc = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'PRODUCTS_UPDATED') {
          callback(msg.data.products || getDatabaseProducts(), msg.data);
        }
      };
    } catch {}
  }

  return () => {
    window.removeEventListener('chaiz_stock_updated', handleCustom);
    window.removeEventListener('storage', handleStorage);
    if (bc) {
      bc.close();
    }
  };
}

// ===================================================================
// FIREBASE + SERVER REALTIME PRODUCT SYNC INITIALIZER
// Sinkronisasi realtime stok dan gudang akun ke semua HP & Laptop
// ===================================================================
let isProductSyncInitialized = false;

export function initProductDatabaseFirebaseSync() {
  if (isProductSyncInitialized || typeof window === 'undefined') return;
  isProductSyncInitialized = true;

  // 1. Tarik segera snapshot katalog terbaru & kirim mutasi yang masih antre
  syncProductsFromCloud().catch(() => {});

  // 2. Listener Realtime Firebase RTDB (SSE + auto-reconnect saat app HP dibuka kembali)
  listenToFirebase(
    FIREBASE_PATH_PRODUCTS,
    (cloudProducts) => {
      if (cloudProducts === null) {
        // Konfirmasi sekali lagi via REST bahwa cloud benar-benar kosong sebelum seeding awal
        readFromFirebase(FIREBASE_PATH_PRODUCTS, { ttlMs: 0 })
          .then((verified) => {
            if (verified === null) {
              const initialProducts = getDatabaseProducts();
              writeToFirebase(FIREBASE_PATH_PRODUCTS, initialProducts);
            }
          })
          .catch(() => {});
        return;
      }

      try {
        const parsedProducts = Array.isArray(cloudProducts)
          ? cloudProducts
          : Object.values(cloudProducts);

        if (parsedProducts && parsedProducts.length > 0) {
          const merged = applyPendingMutationsOnCatalog(parsedProducts);

          isCloudProductSyncing = true;
          localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(merged));
          isCloudProductSyncing = false;

          broadcastProductsUpdate(merged, 'CLOUD_SYNC', { via: 'sse' });
        }
      } catch (err) {
        console.warn('Error syncing cloud products:', err);
      }
    },
    { pollIntervalMs: 30000 }
  );

  // 3. Listener Realtime Socket.io server backend (0ms lintas Laptop, HP & Pembeli)
  subscribeProductsSocket({
    onProductsUpdated: (socketProducts) => {
      if (!Array.isArray(socketProducts) || socketProducts.length === 0) return;
      try {
        const merged = applyPendingMutationsOnCatalog(socketProducts);
        isCloudProductSyncing = true;
        localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(merged));
        isCloudProductSyncing = false;
        broadcastProductsUpdate(merged, 'CLOUD_SYNC', { via: 'socket' });
      } catch (_) {}
    }
  });

  // 4. Saat aplikasi HP (ChaizAdmin) / tab browser dibuka kembali, segarkan stok dari Cloud/API
  const handleAppResume = () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const now = Date.now();
    if (now - lastResumeSyncAt < 4000) return;
    lastResumeSyncAt = now;
    syncProductsFromCloud().catch(() => {});
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleAppResume);
  }
  window.addEventListener('focus', handleAppResume);
  window.addEventListener('online', handleAppResume);
}

// Auto init saat dimuat
if (typeof window !== 'undefined') {
  initProductDatabaseFirebaseSync();
}
