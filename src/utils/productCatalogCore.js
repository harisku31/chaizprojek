import { PRODUCTS } from '../data/products.js';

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

export const BASE_COMBINED_CATALOG = [...PRODUCTS, ...TOPUP_PRODUCTS_CATALOG];

function coerceArray(rawVal, fallback = []) {
  if (Array.isArray(rawVal)) return rawVal.filter(Boolean);
  if (rawVal && typeof rawVal === 'object') {
    return Object.values(rawVal).filter(Boolean);
  }
  return fallback;
}

export function mergeProductsWithCatalog(parsedList) {
  const safeParsed = coerceArray(parsedList, []);
  const baseIds = new Set(BASE_COMBINED_CATALOG.map((p) => p.id));

  const mergedBase = BASE_COMBINED_CATALOG.map((prod) => {
    const existing = safeParsed.find((p) => p && p.id === prod.id);
    const forceInitialZero =
      (prod.id === 'youtube-prem' || prod.id === 'bstation-prem') &&
      !(existing && typeof existing.stock === 'number' && existing.stock > 0);
    if (existing) {
      const keepAdminEdits = Boolean(existing.hasAdminEdits);
      const existingFeatures = coerceArray(existing.features, []);
      const existingDurations = coerceArray(existing.durations, []);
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
              features: existingFeatures.length > 0 ? existingFeatures : prod.features,
              durations: existingDurations.length > 0 ? existingDurations : prod.durations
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
        accounts: coerceArray(existing.accounts, [])
      };
    }
    return {
      ...prod,
      deliveryMode: normalizeDeliveryMode(prod.deliveryMode),
      stock: forceInitialZero ? 0 : prod.stock,
      accounts: []
    };
  });

  const customProducts = safeParsed
    .filter((p) => p && p.id && !baseIds.has(p.id) && p.isCustomProduct)
    .map((p) => {
      const customDurations = coerceArray(p.durations, []);
      return {
        ...p,
        isCustomProduct: true,
        deliveryMode: normalizeDeliveryMode(p.deliveryMode),
        stock: typeof p.stock === 'number' ? p.stock : 0,
        accounts: coerceArray(p.accounts, []),
        features: coerceArray(p.features, []),
        durations:
          customDurations.length > 0
            ? customDurations
            : [
                {
                  id: 'default',
                  name: p.warranty || '1 Bulan',
                  price: Number(p.currentPrice) || 0,
                  warranty: p.warranty || 'Garansi Penuh',
                  tag: 'Reguler'
                }
              ]
      };
    });

  return [...mergedBase, ...customProducts];
}

export function resolveProductIndex(products, productIdentifier) {
  if (!Array.isArray(products) || !productIdentifier) return -1;
  const targetStr = String(productIdentifier).toLowerCase().trim();

  let index = products.findIndex((p) => p && p.id && p.id.toLowerCase() === targetStr);
  if (index !== -1) return index;

  index = products.findIndex(
    (p) => p && p.id && (p.id.toLowerCase().includes(targetStr) || targetStr.includes(p.id.toLowerCase()))
  );
  if (index !== -1) return index;

  index = products.findIndex((p) => {
    if (!p || !p.name) return false;
    const pName = p.name.toLowerCase();
    return pName === targetStr || pName.includes(targetStr) || targetStr.includes(pName);
  });
  if (index !== -1) return index;

  const keywords = [
    'canva', 'netflix', 'youtube', 'spotify', 'capcut', 'gemini', 'alight',
    'disney', 'vidio', 'viu', 'wibuku', 'bstation', 'wink', 'duolingo', 'grok'
  ];
  for (const kw of keywords) {
    if (targetStr.includes(kw)) {
      const hit = products.findIndex((p) => p && (p.name || p.id || '').toLowerCase().includes(kw));
      if (hit !== -1) return hit;
    }
  }
  return -1;
}

/**
 * Terapkan satu mutasi gudang secara atomik & idempoten pada array produk terbaru dari Cloud.
 * Mencegah overwrite antar perangkat (Laptop vs HP vs Checkout Pembeli).
 */
export function applyProductMutationOnList(rawBaseList, mutation) {
  const products = mergeProductsWithCatalog(rawBaseList);
  if (!mutation || !mutation.action) return products;

  const { action } = mutation;

  if (action === 'full_replace' && Array.isArray(mutation.products)) {
    return mergeProductsWithCatalog(mutation.products);
  }

  if (action === 'add_product' && mutation.product?.id) {
    const exists = products.some((p) => p && p.id === mutation.product.id);
    if (exists) {
      return products.map((p) => (p && p.id === mutation.product.id ? { ...p, ...mutation.product } : p));
    }
    return [mutation.product, ...products];
  }

  if (action === 'delete_product' && mutation.productId) {
    return products.filter((p) => p && p.id !== mutation.productId);
  }

  const idx = resolveProductIndex(products, mutation.productId || mutation.productIdentifier);
  if (idx === -1) return products;

  const target = products[idx];
  const accounts = coerceArray(target.accounts, []);
  const nextList = [...products];

  if (action === 'add_account' && mutation.account?.id) {
    const alreadyExists = accounts.some((a) => a && a.id === mutation.account.id);
    if (alreadyExists) return products;
    nextList[idx] = {
      ...target,
      stock: Math.max(0, (Number(target.stock) || 0) + 1),
      accounts: [...accounts, mutation.account]
    };
    return nextList;
  }

  if (action === 'update_account' && mutation.accountId && mutation.account) {
    const accIdx = accounts.findIndex((a) => a && a.id === mutation.accountId);
    if (accIdx === -1) return products;
    const nextAcc = [...accounts];
    nextAcc[accIdx] = { ...nextAcc[accIdx], ...mutation.account };
    nextList[idx] = { ...target, accounts: nextAcc };
    return nextList;
  }

  if (action === 'delete_account' && mutation.accountId) {
    const exists = accounts.some((a) => a && a.id === mutation.accountId);
    if (!exists) return products;
    nextList[idx] = {
      ...target,
      stock: Math.max(0, (Number(target.stock) || 1) - 1),
      accounts: accounts.filter((a) => a && a.id !== mutation.accountId)
    };
    return nextList;
  }

  if (action === 'manual_stock') {
    const parsedStock = Math.max(0, parseInt(mutation.stock, 10) || 0);
    nextList[idx] = { ...target, stock: parsedStock };
    return nextList;
  }

  if (action === 'delivery_mode') {
    nextList[idx] = { ...target, deliveryMode: normalizeDeliveryMode(mutation.deliveryMode) };
    return nextList;
  }

  if (action === 'update_product' && mutation.product) {
    // Pertahankan accounts terbaru dari cloud agar tidak menimpa restock perangkat lain
    nextList[idx] = {
      ...target,
      ...mutation.product,
      accounts
    };
    return nextList;
  }

  if (action === 'deduct_stock') {
    const cleanQty = Math.max(1, parseInt(mutation.qty, 10) || 1);
    const oldStock = typeof target.stock === 'number' ? target.stock : 5;
    let nextAcc = [...accounts];
    if (mutation.sentAccountEmail && nextAcc.length > 0) {
      const cleanMail = String(mutation.sentAccountEmail).toLowerCase().trim();
      const hitIdx = nextAcc.findIndex((a) => a?.email && a.email.toLowerCase().trim() === cleanMail);
      if (hitIdx !== -1) nextAcc.splice(hitIdx, 1);
    }
    nextList[idx] = {
      ...target,
      stock: Math.max(0, oldStock - cleanQty),
      accounts: nextAcc
    };
    return nextList;
  }

  if (action === 'claim_instant') {
    const claimedSet = new Set(Array.isArray(mutation.claimedIds) ? mutation.claimedIds : []);
    const remainingAcc = accounts.filter((a) => a && !claimedSet.has(a.id));
    const removedCount = Math.max(0, accounts.length - remainingAcc.length);
    if (claimedSet.size > 0 && removedCount === 0 && accounts.length === 0) {
      return products;
    }
    const deductCount = removedCount > 0 ? removedCount : Math.max(1, parseInt(mutation.qty, 10) || 1);
    const oldStock = typeof target.stock === 'number' ? target.stock : accounts.length;
    nextList[idx] = {
      ...target,
      stock: Math.max(0, oldStock - deductCount),
      accounts: remainingAcc
    };
    return nextList;
  }

  return products;
}
