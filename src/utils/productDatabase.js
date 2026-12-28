import { PRODUCTS } from '../data/products.js';
import {
  writeToFirebase,
  readFromFirebase,
  listenToFirebase
} from './firebase.js';

export function normalizeDeliveryMode(mode) {
  return mode === 'instant' ? 'instant' : 'manual';
}

const DURATION_UNIT_LABELS = {
  hari: 'Hari',
  bulan: 'Bulan',
  tahun: 'Tahun'
};

export function normalizeDurationUnit(unit) {
  const u = String(unit || '').trim().toLowerCase();
  if (u === 'hari' || u === 'day' || u === 'days' || u === 'hr' || u === 'h' || u === 'd') return 'hari';
  if (u === 'tahun' || u === 'year' || u === 'years' || u === 'thn' || u === 'y') return 'tahun';
  return 'bulan';
}

export function formatDurationLabel(value, unit) {
  const num = parseInt(value, 10);
  if (isNaN(num) || num <= 0) return '';
  const cleanUnit = normalizeDurationUnit(unit);
  return `${num} ${DURATION_UNIT_LABELS[cleanUnit] || 'Bulan'}`;
}

/**
 * Parse teks/angka durasi (mis. "7 Hari Privat", "1 Bulan Privat", "12 Bulan", atau (7, 'hari'))
 * menjadi { durationValue, durationUnit, durationLabel, canonicalKey }.
 */
export function parseDurationSpec(valueOrText, explicitUnit = null) {
  if (explicitUnit !== null && explicitUnit !== undefined && explicitUnit !== '') {
    const num = parseInt(valueOrText, 10);
    if (isNaN(num) || num <= 0) return null;
    const cleanUnit = normalizeDurationUnit(explicitUnit);
    const canonicalKey =
      cleanUnit === 'bulan' && num % 12 === 0
        ? `${num / 12}_tahun`
        : `${num}_${cleanUnit}`;
    return {
      durationValue: num,
      durationUnit: cleanUnit,
      durationLabel: `${num} ${DURATION_UNIT_LABELS[cleanUnit]}`,
      canonicalKey
    };
  }

  const raw = String(valueOrText || '').trim().toLowerCase();
  if (!raw) return null;
  const match = raw.match(/(\d+)\s*(hari|day|days|hr|bulan|month|months|bln|tahun|year|years|thn)\b/i);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  if (isNaN(num) || num <= 0) return null;
  const cleanUnit = normalizeDurationUnit(match[2]);
  const canonicalKey =
    cleanUnit === 'bulan' && num % 12 === 0
      ? `${num / 12}_tahun`
      : `${num}_${cleanUnit}`;
  return {
    durationValue: num,
    durationUnit: cleanUnit,
    durationLabel: `${num} ${DURATION_UNIT_LABELS[cleanUnit]}`,
    canonicalKey
  };
}

const DB_STORAGE_KEY = 'chaiz_products_database';
const SYNC_CHANNEL_NAME = 'chaiz_products_sync';
const FIREBASE_PATH_PRODUCTS = 'products';

let isCloudProductSyncing = false;

// Inisialisasi Database Produk dan Gudang Restock
export function initializeProductsDatabase() {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Merge with default PRODUCTS to ensure any new fields exist & prices stay updated
        const merged = PRODUCTS.map((prod) => {
          const existing = parsed.find((p) => p && p.id === prod.id);
          const isItemOutOfStock = prod.id === 'youtube-prem' || prod.id === 'bstation-prem';
          if (existing) {
            return {
              ...existing,
              ...prod,
              deliveryMode: normalizeDeliveryMode(existing.deliveryMode || prod.deliveryMode),
              stock: isItemOutOfStock
                ? 0
                : (prod.id === 'viu-prem' && prod.stock === 2000
                    ? 2000
                    : (typeof existing.stock === 'number' ? existing.stock : prod.stock)),
              accounts: isItemOutOfStock
                ? []
                : (Array.isArray(existing.accounts) ? existing.accounts : [])
            };
          }
          return {
            ...prod,
            deliveryMode: normalizeDeliveryMode(prod.deliveryMode),
            stock: isItemOutOfStock ? 0 : prod.stock,
            accounts: []
          };
        });
        localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(merged));
        return merged;
      }
    }
  } catch (e) {
    console.error('Error loading product database, resetting to default:', e);
  }

  // Initial seeding with sample accounts for realistic warehouse experience
  const initial = PRODUCTS.map((p) => {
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
    } else if (p.id === 'youtube-prem') {
      // YouTube Premium habis / stok kosong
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

// Ambil seluruh produk dari database gudang
export function getDatabaseProducts() {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to get database products:', e);
  }
  return initializeProductsDatabase();
}

// Ambil satu produk berdasarkan ID
export function getDatabaseProductById(id) {
  const products = getDatabaseProducts();
  return products.find((p) => p.id === id) || null;
}

// Simpan perubahan ke storage & broadcast event ke semua tab/window & Firebase Cloud
function saveAndBroadcastProducts(products, reason = 'STOCK_UPDATED', meta = {}, syncToCloud = true) {
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(products));
  } catch (e) {
    console.error('Failed to save products to localStorage:', e);
  }

  // 1. Dispatch custom event di window saat ini
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('chaiz_stock_updated', {
        detail: { reason, meta, products }
      })
    );
  }

  // 2. BroadcastChannel antar tab browser
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
      bc.postMessage({ type: 'PRODUCTS_UPDATED', reason, meta, products });
      setTimeout(() => bc.close(), 100);
    } catch {
      // Ignore broadcast channel errors
    }
  }

  // 3. Sinkronisasi Realtime ke Firebase Cloud (lintas seluruh HP & Laptop pembeli dan admin)
  if (syncToCloud && !isCloudProductSyncing) {
    writeToFirebase(FIREBASE_PATH_PRODUCTS, products);
  }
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

  saveAndBroadcastProducts(products, 'ACCOUNT_ADDED', {
    productId,
    productName: target.name,
    email: newAccount.email || newAccount.username,
    durationLabel: newAccount.durationLabel,
    newStock: updatedStock
  }, true);

  return {
    success: true,
    product: products[index],
    newStock: updatedStock,
    addedAccount: newAccount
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

  saveAndBroadcastProducts(products, 'ACCOUNT_UPDATED', {
    productId,
    productName: target.name,
    accountId,
    durationLabel: updatedAccount.durationLabel
  }, true);

  return {
    success: true,
    product: products[index],
    updatedAccount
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

  saveAndBroadcastProducts(products, 'ACCOUNT_DELETED', {
    productId,
    productName: target.name,
    accountId,
    newStock: updatedStock
  }, true);

  return {
    success: true,
    product: products[index],
    newStock: updatedStock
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

  saveAndBroadcastProducts(products, 'MANUAL_RESTOCK', {
    productId,
    productName: target.name,
    oldStock,
    newStock: parsedStock
  }, true);

  return {
    success: true,
    product: products[index],
    newStock: parsedStock,
    diff: parsedStock - oldStock
  };
}

// Kurangi stok produk saat transaksi diproses/dikirim oleh Admin (Realtime Sync ke Pembeli & Admin)
export function deductProductStock(productIdentifier, qty = 1, sentAccountEmail = null) {
  const products = getDatabaseProducts();
  const cleanQty = Math.max(1, parseInt(qty, 10) || 1);

  if (!productIdentifier) return null;

  const targetStr = String(productIdentifier).toLowerCase().trim();

  // 1. Cari exact match ID
  let index = products.findIndex((p) => p.id && p.id.toLowerCase() === targetStr);

  // 2. Jika tidak ketemu, cari partial match ID
  if (index === -1) {
    index = products.findIndex(
      (p) => p.id && (p.id.toLowerCase().includes(targetStr) || targetStr.includes(p.id.toLowerCase()))
    );
  }

  // 3. Cari berdasarkan nama produk
  if (index === -1) {
    index = products.findIndex((p) => {
      if (!p.name) return false;
      const pName = p.name.toLowerCase();
      return pName === targetStr || pName.includes(targetStr) || targetStr.includes(pName);
    });
  }

  // 4. Jika masih tidak ketemu, coba kata kunci utama
  if (index === -1) {
    const keywords = [
      'canva',
      'netflix',
      'youtube',
      'spotify',
      'capcut',
      'gemini',
      'alight',
      'disney',
      'vidio',
      'viu',
      'wibuku',
      'bstation',
      'wink',
      'duolingo',
      'grok'
    ];
    for (const kw of keywords) {
      if (targetStr.includes(kw)) {
        index = products.findIndex((p) => (p.name || p.id || '').toLowerCase().includes(kw));
        if (index !== -1) break;
      }
    }
  }

  if (index === -1) {
    console.warn(`[Stock Deduction] Produk "${productIdentifier}" tidak ditemukan di database.`);
    return null;
  }

  const target = products[index];
  const oldStock = typeof target.stock === 'number' ? target.stock : 5;
  const newStock = Math.max(0, oldStock - cleanQty);

  // Jika akun tertentu dikirimkan dan tersimpan di vault akun produk, hapus akun tersebut dari daftar akun siap pakai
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

  saveAndBroadcastProducts(products, 'PURCHASE_STOCK_DEDUCTED', {
    productId: target.id,
    productName: target.name,
    deductedQty: cleanQty,
    oldStock,
    newStock
  }, true);

  return {
    success: true,
    product: products[index],
    deductedQty: cleanQty,
    oldStock,
    newStock
  };
}

/**
 * Ubah Mode Pengiriman Produk Resmi ('manual' atau 'instant')
 * - 'manual': Admin memproses & mengirim akun secara manual di menu Pesanan
 * - 'instant': Jika stok Vault mencukupi, pesanan lunas otomatis terkirim langsung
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

  saveAndBroadcastProducts(
    products,
    'DELIVERY_MODE_UPDATED',
    {
      productId,
      productName: products[index].name,
      deliveryMode: cleanMode
    },
    true
  );

  return {
    success: true,
    product: products[index],
    deliveryMode: cleanMode
  };
}

/**
 * Klaim akun otomatis dari Vault Gudang untuk pesanan produk Instant yang sudah LUNAS.
 * Mencocokkan durasi paket (mis. 7 Hari vs 1 Bulan) bila akun Vault memiliki label durasi.
 * Jika mode produk 'manual' atau isi Vault kurang dari qty, kembalikan { ok: false } agar tetap diproses manual aman.
 */
export function claimVaultAccountsForInstantOrder(productIdentifier, qty = 1, requestedDuration = '') {
  const rawIdentifier = String(productIdentifier || '').trim().toLowerCase();
  if (!rawIdentifier) {
    return { ok: false, reason: 'missing_identifier' };
  }

  const products = getDatabaseProducts();
  const index = products.findIndex((p) => {
    if (!p) return false;
    const pid = String(p.id || '').toLowerCase();
    const pname = String(p.name || '').toLowerCase();
    return pid === rawIdentifier || pname === rawIdentifier;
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
    true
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
    } catch {
      // Ignore broadcast channel errors
    }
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
// FIREBASE REALTIME PRODUCT SYNC INITIALIZER
// Sinkronisasi realtime stok dan gudang akun ke Firebase Cloud
// ===================================================================
let isProductSyncInitialized = false;

export function initProductDatabaseFirebaseSync() {
  if (isProductSyncInitialized || typeof window === 'undefined') return;
  isProductSyncInitialized = true;

  listenToFirebase(FIREBASE_PATH_PRODUCTS, (cloudProducts) => {
    if (cloudProducts === null) {
      // Seed produk awal ke Firebase jika masih kosong
      const initialProducts = getDatabaseProducts();
      writeToFirebase(FIREBASE_PATH_PRODUCTS, initialProducts);
      return;
    }

    try {
      const parsedProducts = Array.isArray(cloudProducts)
        ? cloudProducts
        : Object.values(cloudProducts);

      if (parsedProducts && parsedProducts.length > 0) {
        // Merge cloud products dengan base PRODUCTS catalog agar harga, paket & durasi selalu sinkron
        const merged = PRODUCTS.map((prod) => {
          const cloudItem = parsedProducts.find((cp) => cp && cp.id === prod.id);
          const isItemOutOfStock = prod.id === 'youtube-prem' || prod.id === 'bstation-prem';
          if (cloudItem) {
            return {
              ...cloudItem,
              ...prod,
              deliveryMode: normalizeDeliveryMode(cloudItem.deliveryMode || prod.deliveryMode),
              stock: isItemOutOfStock
                ? 0
                : (prod.id === 'viu-prem' && prod.stock === 2000
                    ? 2000
                    : (typeof cloudItem.stock === 'number' ? cloudItem.stock : prod.stock)),
              accounts: isItemOutOfStock
                ? []
                : (Array.isArray(cloudItem.accounts) ? cloudItem.accounts : [])
            };
          }
          return {
            ...prod,
            deliveryMode: normalizeDeliveryMode(prod.deliveryMode),
            stock: isItemOutOfStock ? 0 : prod.stock,
            accounts: []
          };
        });

        isCloudProductSyncing = true;
        localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(merged));
        isCloudProductSyncing = false;

        // Beritahu Storefront pembeli & Admin portal
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('chaiz_stock_updated', {
              detail: { reason: 'CLOUD_SYNC', products: merged }
            })
          );
        }
      }
    } catch (err) {
      console.warn('Error syncing cloud products:', err);
    }
  }, { intervalMs: 60000 });
}

// Auto init saat dimuat
if (typeof window !== 'undefined') {
  initProductDatabaseFirebaseSync();
}
