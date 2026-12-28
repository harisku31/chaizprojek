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

export const TOPUP_PRODUCTS_CATALOG = [
  {
    id: 'topup-roblox',
    name: 'Roblox Robux (100r via USN)',
    category: 'topup',
    categoryLabel: 'TOP UP ROBLOX',
    isTopUpService: true,
    topUpGroup: 'roblox',
    icon: 'fa-solid fa-cube',
    iconColor: '#a855f7',
    image: 'roblox.png',
    stock: 2000,
    warranty: 'Robux Masuk 100%',
    badge: '100r • Rp 19.000',
    badgeClass: 'badge-flash',
    currentPrice: 19000,
    oldPrice: 25000,
    features: [
      'Top Up 100 Robux resmi via Username Roblox (Tanpa Password)',
      'Proses kilat & aman 100% legal'
    ],
    durations: [{ id: '100r', name: '100 Robux (USN)', price: 19000, warranty: 'Masuk 100%', tag: 'Robux' }]
  },
  {
    id: 'steam-original',
    name: 'Steam Key — Original Tier',
    category: 'topup',
    categoryLabel: 'TOP UP STEAM',
    isTopUpService: true,
    topUpGroup: 'steam',
    icon: 'fa-brands fa-steam',
    iconColor: '#38bdf8',
    image: 'steamori.png',
    stock: 50,
    warranty: 'Kode Valid Resmi Valve',
    badge: 'Steam Key',
    badgeClass: 'badge-bestseller',
    currentPrice: 1500,
    oldPrice: 5000,
    features: [
      'Random game Steam original berlisensi resmi Valve',
      'Bisa restock kode Key di Vault untuk kirim Instant otomatis'
    ],
    durations: [{ id: '1key-ori', name: '1 Key Original', price: 1500, warranty: 'Kode Valid', tag: 'Original' }]
  },
  {
    id: 'steam-epic',
    name: 'Steam Key — Epic Tier',
    category: 'topup',
    categoryLabel: 'TOP UP STEAM',
    isTopUpService: true,
    topUpGroup: 'steam',
    icon: 'fa-brands fa-steam',
    iconColor: '#f59e0b',
    image: 'steamepic.png',
    stock: 50,
    warranty: 'Kode Valid Resmi Valve',
    badge: 'Epic Tier',
    badgeClass: 'badge-flash',
    currentPrice: 3500,
    oldPrice: 10000,
    features: ['Game Steam tier Epic berkualitas tinggi & terpopuler'],
    durations: [{ id: '1key-epic', name: '1 Key Epic Tier', price: 3500, warranty: 'Kode Valid', tag: 'Epic' }]
  },
  {
    id: 'steam-nsfw',
    name: 'Steam Key — NSFW 18+',
    category: 'topup',
    categoryLabel: 'TOP UP STEAM',
    isTopUpService: true,
    topUpGroup: 'steam',
    icon: 'fa-brands fa-steam',
    iconColor: '#fb7185',
    image: 'steamnsfw.png',
    stock: 50,
    warranty: 'Kode Valid Resmi Valve',
    badge: '18+ Uncensored',
    badgeClass: 'badge-flash',
    currentPrice: 3500,
    oldPrice: 10000,
    features: ['Game Steam kategori 18+ unrated tanpa sensor'],
    durations: [{ id: '1key-nsfw', name: '1 Key NSFW', price: 3500, warranty: 'Kode Valid', tag: '18+' }]
  },
  {
    id: 'steam-hanimentai',
    name: 'Steam Key — Hanimetai',
    category: 'topup',
    categoryLabel: 'TOP UP STEAM',
    isTopUpService: true,
    topUpGroup: 'steam',
    icon: 'fa-brands fa-steam',
    iconColor: '#c084fc',
    image: 'steamhanimentai.png',
    stock: 50,
    warranty: 'Kode Valid Resmi Valve',
    badge: 'Anime Special',
    badgeClass: 'badge-guarantee',
    currentPrice: 3500,
    oldPrice: 10000,
    features: ['Game Steam bertema anime / hanime spesial'],
    durations: [{ id: '1key-hani', name: '1 Key Hanimetai', price: 3500, warranty: 'Kode Valid', tag: 'Anime' }]
  },
  {
    id: 'topup-mlbb',
    name: 'Mobile Legends (Diamonds)',
    category: 'topup',
    categoryLabel: 'TOP UP MLBB',
    isTopUpService: true,
    topUpGroup: 'mlbb',
    icon: 'fa-solid fa-gem',
    iconColor: '#38bdf8',
    image: 'mobilelegends.jpg',
    stock: 9999,
    warranty: 'Diamond Masuk 100%',
    badge: '36 Paket DM',
    badgeClass: 'badge-flash',
    currentPrice: 5000,
    features: ['Top Up Diamonds MLBB resmi 24 jam via User ID & Zone ID'],
    durations: [{ id: '10dm', name: '10 Diamonds (9+1)', price: 5000, warranty: 'Masuk 100%', tag: 'MLBB' }]
  },
  {
    id: 'topup-wuwa',
    name: 'Wuthering Waves (60 Lunites)',
    category: 'topup',
    categoryLabel: 'TOP UP WUWA',
    isTopUpService: true,
    topUpGroup: 'wuwa',
    icon: 'fa-solid fa-moon',
    iconColor: '#0ea5e9',
    image: 'wuwa-banner.jpg',
    stock: 500,
    warranty: 'Lunites Masuk 100%',
    badge: '60 Lunites',
    badgeClass: 'badge-bestseller',
    currentPrice: 15399,
    features: ['Top Up 60 Lunites resmi via User ID & Server (SEA/Asia/Global)'],
    durations: [{ id: '60l', name: '60 Lunites', price: 15399, warranty: 'Masuk 100%', tag: 'Lunites' }]
  },
  {
    id: 'topup-bloodstrike',
    name: 'Blood Strike (100-300 Golds)',
    category: 'topup',
    categoryLabel: 'TOP UP BLOOD STRIKE',
    isTopUpService: true,
    topUpGroup: 'bloodstrike',
    icon: 'fa-solid fa-crosshairs',
    iconColor: '#ef4444',
    image: 'bloodstrike-banner.jpg',
    stock: 500,
    warranty: 'Golds Masuk 100%',
    badge: '100-300 Golds',
    badgeClass: 'badge-hot',
    currentPrice: 14200,
    features: ['Top Up 100, 200 & 300 Golds resmi via User ID'],
    durations: [{ id: '100g', name: '100 Golds', price: 14200, warranty: 'Masuk 100%', tag: 'Golds' }]
  }
];

const BASE_COMBINED_CATALOG = [...PRODUCTS, ...TOPUP_PRODUCTS_CATALOG];

function mergeProductsWithCatalog(parsedList) {
  const safeParsed = Array.isArray(parsedList) ? parsedList.filter(Boolean) : [];
  const baseIds = new Set(BASE_COMBINED_CATALOG.map((p) => p.id));

  const mergedBase = BASE_COMBINED_CATALOG.map((prod) => {
    const existing = safeParsed.find((p) => p && p.id === prod.id);
    const forceInitialZero =
      (prod.id === 'youtube-prem' || prod.id === 'bstation-prem') &&
      !(existing && typeof existing.stock === 'number' && existing.stock > 0);
    if (existing) {
      const keepAdminEdits = Boolean(existing.hasAdminEdits);
      return {
        ...existing,
        ...prod,
        ...(keepAdminEdits
          ? {
              name: existing.name || prod.name,
              category: existing.category || prod.category,
              categoryLabel: existing.categoryLabel || prod.categoryLabel,
              image: existing.image !== undefined ? existing.image : prod.image,
              driveFileId: existing.driveFileId || '',
              imageAspect: existing.imageAspect || '',
              imageFit: existing.imageFit || '',
              videoUrl: existing.videoUrl || '',
              videoDriveFileId: existing.videoDriveFileId || '',
              currentPrice:
                typeof existing.currentPrice === 'number' ? existing.currentPrice : prod.currentPrice,
              oldPrice: existing.oldPrice !== undefined ? existing.oldPrice : prod.oldPrice,
              warranty: existing.warranty || prod.warranty,
              badge: existing.badge !== undefined ? existing.badge : prod.badge,
              features:
                Array.isArray(existing.features) && existing.features.length > 0
                  ? existing.features
                  : prod.features,
              durations:
                Array.isArray(existing.durations) && existing.durations.length > 0
                  ? existing.durations
                  : prod.durations
            }
          : {}),
        deliveryMode: normalizeDeliveryMode(existing.deliveryMode || prod.deliveryMode),
        stock: forceInitialZero
          ? 0
          : prod.id === 'viu-prem' && prod.stock === 2000 && typeof existing.stock !== 'number'
          ? 2000
          : typeof existing.stock === 'number'
          ? existing.stock
          : prod.stock,
        accounts: Array.isArray(existing.accounts) ? existing.accounts : []
      };
    }
    return {
      ...prod,
      deliveryMode: normalizeDeliveryMode(prod.deliveryMode),
      stock: forceInitialZero ? 0 : prod.stock,
      accounts: []
    };
  });

  // Pertahankan seluruh produk baru (custom) yang ditambahkan Admin
  const customProducts = safeParsed
    .filter((p) => p && p.id && !baseIds.has(p.id) && p.isCustomProduct)
    .map((p) => ({
      ...p,
      isCustomProduct: true,
      deliveryMode: normalizeDeliveryMode(p.deliveryMode),
      stock: typeof p.stock === 'number' ? p.stock : 0,
      accounts: Array.isArray(p.accounts) ? p.accounts : [],
      durations:
        Array.isArray(p.durations) && p.durations.length > 0
          ? p.durations
          : [
              {
                id: 'default',
                name: p.warranty || '1 Bulan',
                price: Number(p.currentPrice) || 0,
                warranty: p.warranty || 'Garansi Penuh',
                tag: 'Reguler'
              }
            ]
    }));

  return [...mergedBase, ...customProducts];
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

  // Initial seeding with sample accounts for realistic warehouse experience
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
  const cleanCat = String(productInput.category || 'streaming').trim().toLowerCase() || 'streaming';
  const isTopUp = cleanCat === 'topup' || Boolean(productInput.isTopUpService);
  const cleanWarranty = String(productInput.warranty || '1 Bulan Penuh').trim() || 'Garansi Penuh';

  const cleanDurations =
    Array.isArray(productInput.durations) && productInput.durations.length > 0
      ? productInput.durations
          .filter((d) => d && String(d.name || '').trim())
          .map((d, idx) => ({
            id: d.id || `dur_${Date.now()}_${idx}`,
            name: String(d.name).trim(),
            price: Math.max(0, parseInt(d.price, 10) || priceNum),
            warranty: String(d.warranty || cleanWarranty).trim(),
            tag: String(d.tag || 'Pilihan').trim()
          }))
      : [
          {
            id: 'dur_default',
            name: cleanWarranty,
            price: priceNum,
            warranty: cleanWarranty,
            tag: isTopUp ? 'Top Up' : 'Reguler'
          }
        ];

  const minPrice =
    cleanDurations.length > 0
      ? Math.min(...cleanDurations.map((d) => Number(d.price) || priceNum))
      : priceNum;

  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const newId = `prod-${slug || 'item'}-${Date.now().toString(36)}`;

  const cleanFeatures = Array.isArray(productInput.features)
    ? productInput.features.map((f) => String(f || '').trim()).filter(Boolean)
    : [];

  const newProduct = {
    id: newId,
    name: cleanName,
    category: cleanCat,
    categoryLabel: String(productInput.categoryLabel || '').trim() || undefined,
    isTopUpService: isTopUp,
    isCustomProduct: true,
    hasAdminEdits: true,
    icon: productInput.icon || (isTopUp ? 'fa-solid fa-gamepad' : 'fa-solid fa-gem'),
    iconColor: productInput.iconColor || (isTopUp ? '#38bdf8' : '#10b981'),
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

  saveAndBroadcastProducts(
    updated,
    'PRODUCT_ADDED',
    { productId: newProduct.id, productName: newProduct.name },
    true
  );

  return {
    success: true,
    product: newProduct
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
  saveAndBroadcastProducts(
    products,
    'PRODUCT_UPDATED',
    { productId, productName: updatedProduct.name },
    true
  );

  return {
    success: true,
    product: updatedProduct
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
  saveAndBroadcastProducts(
    updated,
    'PRODUCT_DELETED',
    { productId, productName: target.name },
    true
  );
  return { success: true };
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
        const merged = mergeProductsWithCatalog(parsedProducts);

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
