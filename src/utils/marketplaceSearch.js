import {
  getSellerCategoryLabel,
  getSellerProcessBadgeInfo,
  isValidPhotoUrl,
  normalizeSellerProductCategory
} from './sellerStores.js';

const RECENT_SEARCHES_KEY = 'chaiz_recent_searches';
const MAX_RECENT_SEARCHES = 6;

const SEARCH_SYNONYMS = {
  nf: ['netflix'],
  yt: ['youtube'],
  sp: ['spotify'],
  spoty: ['spotify'],
  cc: ['capcut'],
  am: ['alight motion'],
  cv: ['canva'],
  ml: ['mobile legends', 'mlbb'],
  mlbb: ['mobile legends'],
  dm: ['diamond', 'mobile legends', 'top up'],
  wdp: ['weekly diamond pass', 'mobile legends'],
  rbx: ['roblox', 'robux'],
  bs: ['blood strike'],
  ww: ['wuthering waves', 'wuwa'],
  wuwa: ['wuthering waves'],
  gpt: ['chatgpt'],
  ai: ['chatgpt', 'gemini', 'perplexity', 'ai'],
  key: ['steam'],
  vid: ['vidio'],
  dis: ['disney']
};

export const OFFICIAL_GAME_PORTALS = [
  {
    id: 'portal-mlbb',
    tab: 'mlbb',
    name: 'Top Up Mobile Legends (MLBB) Diamond & WDP',
    shortName: 'Mobile Legends',
    category: 'Top Up',
    badge: 'RESMI ADMIN • PROSES KILAT',
    priceNote: 'Diamond, Weekly Diamond Pass & Twilight',
    thumbnail: '/mlbb-banner.jpg',
    fallbackIcon: 'fa-solid fa-gem',
    accent: '#0284c7',
    keywords: ['ml', 'mlbb', 'mobile legends', 'diamond', 'wdp', 'weekly diamond pass', 'twilight', 'top up', 'topup']
  },
  {
    id: 'portal-roblox',
    tab: 'roblox',
    name: 'Top Up Robux Roblox Gamepass & Instant',
    shortName: 'Robux Roblox',
    category: 'Top Up',
    badge: 'RESMI ADMIN • CEK USERNAME LIVE',
    priceNote: 'Robux Tax Covered & Pre-order',
    thumbnail: '/roblox-banner.jpg',
    fallbackIcon: 'fa-solid fa-cubes',
    accent: '#0ea5e9',
    keywords: ['roblox', 'robux', 'rbx', 'gamepass', 'top up', 'topup']
  },
  {
    id: 'portal-steam',
    tab: 'steam',
    name: 'Steam Sharing Offline & CD Key Original',
    shortName: 'Steam Game & Key',
    category: 'Gaming',
    badge: 'RESMI ADMIN • GARANSI FULL',
    priceNote: 'Game AAA Steam Murah Legal',
    thumbnail: '/steam-banner.jpg',
    fallbackIcon: 'fa-brands fa-steam',
    accent: '#1d4ed8',
    keywords: ['steam', 'cd key', 'steam key', 'sharing', 'game pc', 'top up', 'gaming']
  },
  {
    id: 'portal-wuwa',
    tab: 'wuwa',
    name: 'Top Up Wuthering Waves Lunites Official',
    shortName: 'Wuthering Waves',
    category: 'Top Up',
    badge: 'RESMI ADMIN • UID + SERVER',
    priceNote: 'Lunites & Subscription Resmi',
    thumbnail: '/wuwa-banner.jpg',
    fallbackIcon: 'fa-solid fa-wind',
    accent: '#0891b2',
    keywords: ['wuwa', 'wuthering', 'wuthering waves', 'lunite', 'lunites', 'top up', 'topup']
  },
  {
    id: 'portal-bloodstrike',
    tab: 'bloodstrike',
    name: 'Top Up Blood Strike Golds Resmi & Instan',
    shortName: 'Blood Strike',
    category: 'Top Up',
    badge: 'RESMI ADMIN • PROSES KILAT',
    priceNote: 'Golds & Pass Resmi Aman',
    thumbnail: '/bloodstrike-banner.jpg',
    fallbackIcon: 'fa-solid fa-crosshairs',
    accent: '#dc2626',
    keywords: ['blood', 'bloodstrike', 'blood strike', 'golds', 'top up', 'topup']
  }
];

export const SEARCH_POPULAR_TERMS = [
  { label: 'Netflix UHD', query: 'netflix', icon: 'fa-solid fa-tv' },
  { label: 'Canva Pro', query: 'canva', icon: 'fa-solid fa-palette' },
  { label: 'CapCut Pro', query: 'capcut', icon: 'fa-solid fa-scissors' },
  { label: 'Robux Roblox', query: 'roblox', icon: 'fa-solid fa-cubes' },
  { label: 'Mobile Legends', query: 'mobile legends', icon: 'fa-solid fa-gem' },
  { label: 'Steam Key', query: 'steam', icon: 'fa-brands fa-steam' },
  { label: 'ChatGPT / AI', query: 'chatgpt', icon: 'fa-solid fa-robot' },
  { label: 'Top Up', query: 'top up', icon: 'fa-solid fa-bolt' },
  { label: 'Joki Game', query: 'joki', icon: 'fa-solid fa-gamepad' },
  { label: 'Wuthering Waves', query: 'wuthering', icon: 'fa-solid fa-wind' }
];

export const SEARCH_CATEGORY_TABS = [
  { id: 'all', label: 'Semua Kategori', icon: 'fa-solid fa-border-all' },
  { id: 'Akun Premium', label: 'Akun Premium', icon: 'fa-solid fa-crown' },
  { id: 'Top Up', label: 'Top Up Game', icon: 'fa-solid fa-bolt' },
  { id: 'Joki', label: 'Jasa Joki', icon: 'fa-solid fa-gamepad' },
  { id: 'Streaming', label: 'Streaming', icon: 'fa-solid fa-tv' },
  { id: 'AI', label: 'AI & Produktif', icon: 'fa-solid fa-robot' },
  { id: 'Editing', label: 'Editing & Desain', icon: 'fa-solid fa-wand-magic-sparkles' }
];

/**
 * Simpan & muat riwayat pencarian terbaru secara lokal di browser.
 */
export function loadRecentSearches() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map((s) => String(s || '').trim()).filter(Boolean).slice(0, MAX_RECENT_SEARCHES)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(rawTerm) {
  const clean = String(rawTerm || '').trim();
  if (clean.length < 2) return loadRecentSearches();
  const prev = loadRecentSearches().filter((t) => t.toLowerCase() !== clean.toLowerCase());
  const next = [clean, ...prev].slice(0, MAX_RECENT_SEARCHES);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

export function removeRecentSearch(rawTerm) {
  const target = String(rawTerm || '').trim().toLowerCase();
  const next = loadRecentSearches().filter((t) => t.toLowerCase() !== target);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

export function clearRecentSearches() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    }
  } catch {}
  return [];
}

function tokenMatchesWithSynonyms(token, searchBag) {
  if (searchBag.includes(token)) return true;
  const alts = SEARCH_SYNONYMS[token];
  if (Array.isArray(alts)) {
    return alts.some((alt) => searchBag.includes(alt));
  }
  return false;
}

/**
 * Cocokkan query pencarian ke produk Admin Resmi maupun Seller (termasuk singkatan populer).
 */
export function matchesMarketplaceQuery(prod, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  if (!prod) return false;

  const tokens = q.split(/\s+/).filter(Boolean);
  const searchBag = [
    prod.name,
    prod.title,
    prod.category,
    prod.categoryLabel,
    prod.sellerStoreName,
    prod.sellerName,
    prod.badge,
    prod.priceNote,
    prod.description,
    ...(Array.isArray(prod.features) ? prod.features : []),
    ...(Array.isArray(prod.durations)
      ? prod.durations.map((d) => `${d.name || ''} ${d.label || ''} ${d.tag || ''} ${d.price || ''} ${d.via || ''}`)
      : [])
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (searchBag.includes(q)) return true;
  return tokens.every((tk) => tokenMatchesWithSynonyms(tk, searchBag));
}

function computeProductRelevanceScore(prod, lowerQuery) {
  let score = prod.stock === 0 || prod.isUnreleased ? -50 : 25;
  if (!lowerQuery) return score;

  const nameLower = String(prod.name || prod.title || '').toLowerCase();
  const storeLower = String(prod.sellerStoreName || '').toLowerCase();
  if (nameLower === lowerQuery) score += 150;
  else if (nameLower.startsWith(lowerQuery)) score += 90;
  else if (nameLower.includes(lowerQuery)) score += 55;
  if (storeLower.includes(lowerQuery)) score += 30;

  lowerQuery
    .split(/\s+/)
    .filter(Boolean)
    .forEach((tk) => {
      if (tokenMatchesWithSynonyms(tk, nameLower)) score += 22;
    });
  return score;
}

/**
 * Format daftar produk mentah seller dari storage/cloud agar seragam dengan struktur ProductCard & ProductModal.
 */
export function formatMarketplaceSellerProducts(
  rawSellerProducts = [],
  allCombinedRatings = [],
  getRatingSummaryFn = null
) {
  return (Array.isArray(rawSellerProducts) ? rawSellerProducts : [])
    .filter((sp) => sp && sp.status === 'active')
    .map((sp) => {
      const normalizedCat = normalizeSellerProductCategory(sp.category);
      const badgeInfo = getSellerProcessBadgeInfo(normalizedCat, sp.deliveryMode);
      const catLabel = sp.categoryLabel || getSellerCategoryLabel(normalizedCat);
      const ratingSummary =
        typeof getRatingSummaryFn === 'function'
          ? getRatingSummaryFn(sp.id, allCombinedRatings)
          : sp.ratingSummary || { average: 0, totalReviews: 0, goodCount: 0, badCount: 0 };
      const procFeature =
        badgeInfo.mode === 'joki_chat'
          ? 'Layanan Khusus Joki • Koordinasi langsung via Chatting'
          : badgeInfo.mode === 'instant'
            ? 'Pengiriman Instant ⚡ dari stok penjual'
            : 'Proses Manual ✋ oleh penjual';
      const priceNum = Number(sp.price) || 0;

      return {
        id: sp.id,
        sellerId: sp.sellerId,
        sellerStoreName: sp.sellerStoreName || sp.storeName || 'Toko Seller',
        sellerAvatar: sp.sellerAvatar || '',
        sellerHandle: sp.sellerHandle || sp.storeHandle || '',
        sellerIsVerified: Boolean(sp.isVerified || sp.isBlueVerified),
        isBlueVerified: Boolean(sp.isBlueVerified),
        sellerVerifiedBadge: sp.sellerVerifiedBadge || (sp.isBlueVerified ? 'blue' : 'green'),
        isSellerProduct: true,
        isInstant: badgeInfo.mode === 'instant',
        deliveryMode: badgeInfo.mode,
        processBadge: badgeInfo,
        jokiNote: sp.jokiNote || '',
        name: sp.name || sp.title || 'Produk Seller',
        category: normalizedCat,
        categoryLabel: catLabel,
        badge: `🏪 ${sp.sellerStoreName || sp.storeName || 'Toko'}`,
        icon: 'fa-solid fa-store',
        iconColor: '#ff5c00',
        image: sp.imageUrl || sp.posterUrl || sp.thumbnail || '',
        driveFileId: sp.driveFileId || '',
        currentPrice: priceNum,
        oldPrice: sp.originalPrice || sp.oldPrice || (priceNum > 0 ? Math.round(priceNum * 1.25) : null),
        stock: sp.stock,
        description: sp.description || '',
        durations: [
          {
            id: '1x',
            name: '1 Akun / Item',
            price: priceNum,
            currentPrice: priceNum,
            stock: sp.stock
          }
        ],
        features: [
          procFeature,
          sp.description || 'Garansi Toko Terpercaya',
          `Penjual: ${sp.sellerStoreName || sp.storeName || 'Super Seller'}`
        ],
        ratingSummary,
        createdAt: sp.createdAt || ''
      };
    });
}

function getEffectiveProductPrice(prod) {
  if (!prod) return Number.MAX_SAFE_INTEGER;
  if (Number(prod.currentPrice) > 0) return Number(prod.currentPrice);
  if (Array.isArray(prod.durations) && prod.durations.length > 0) {
    const prices = prod.durations.map((d) => Number(d.price) || 0).filter((n) => n > 0);
    if (prices.length > 0) return Math.min(...prices);
  }
  return Number.MAX_SAFE_INTEGER;
}

function getProductCategoryMatch(prod, categoryFilter) {
  if (!categoryFilter || categoryFilter === 'all') return true;
  if (!prod) return false;
  const cat = String(prod.category || '').toLowerCase();
  const catLabel = String(prod.categoryLabel || '').toLowerCase();

  if (categoryFilter === 'Akun Premium') {
    return (
      cat === 'akun_premium' ||
      cat === 'akun premium' ||
      (!cat.includes('top up') && !cat.includes('topup') && !cat.includes('joki'))
    );
  }
  if (categoryFilter === 'Top Up') {
    return cat === 'topup' || cat.includes('top up') || catLabel.includes('top up') || Boolean(prod.isSteamSpecial);
  }
  if (categoryFilter === 'Joki') {
    return cat === 'joki' || catLabel.includes('joki') || String(prod.name || '').toLowerCase().includes('joki');
  }
  return cat === categoryFilter.toLowerCase() || catLabel.includes(categoryFilter.toLowerCase());
}

/**
 * Jalankan pencarian terpadu untuk Katalog Resmi Admin, Produk Seller, Portal Top Up Resmi, dan Toko Seller.
 */
export function searchMarketplaceCatalog({
  officialProducts = [],
  sellerProducts = [],
  stores = [],
  query = '',
  sourceFilter = 'all',
  categoryFilter = 'all',
  sortBy = 'relevant',
  readyOnly = false,
  instantOnly = false
} = {}) {
  const cleanQuery = String(query || '').trim();
  const lowerQuery = cleanQuery.toLowerCase();

  const annotatedOfficial = (Array.isArray(officialProducts) ? officialProducts : []).map((prod) => ({
    ...prod,
    isSellerProduct: false,
    sellerStoreName: prod.sellerStoreName || 'ChaizStore Official'
  }));

  const passesToggles = (prod) => {
    if (readyOnly && (prod.stock === 0 || prod.isUnreleased)) return false;
    if (instantOnly) {
      if (prod.isUnreleased || prod.stock === 0) return false;
      if (prod.isSellerProduct) {
        if (prod.deliveryMode !== 'instant' && !prod.isInstant) return false;
      }
    }
    return true;
  };

  const officialBase = annotatedOfficial.filter(
    (p) => matchesMarketplaceQuery(p, cleanQuery) && passesToggles(p)
  );
  const sellerBase = (Array.isArray(sellerProducts) ? sellerProducts : []).filter(
    (p) => matchesMarketplaceQuery(p, cleanQuery) && passesToggles(p)
  );

  const officialMatched = officialBase.filter((p) => getProductCategoryMatch(p, categoryFilter));
  const sellerMatched = sellerBase.filter((p) => getProductCategoryMatch(p, categoryFilter));

  const categoryCounts = {};
  const countSourcePool =
    sourceFilter === 'admin'
      ? officialBase
      : sourceFilter === 'seller'
      ? sellerBase
      : [...officialBase, ...sellerBase];
  SEARCH_CATEGORY_TABS.forEach((cat) => {
    categoryCounts[cat.id] =
      cat.id === 'all'
        ? countSourcePool.length
        : countSourcePool.filter((p) => getProductCategoryMatch(p, cat.id)).length;
  });

  const portalMatched = OFFICIAL_GAME_PORTALS.filter((portal) => {
    if (sourceFilter === 'seller') return false;
    if (categoryFilter !== 'all' && categoryFilter !== 'Top Up' && portal.category !== categoryFilter) {
      return false;
    }
    if (!lowerQuery) return true;
    const bag = `${portal.name} ${portal.shortName} ${portal.category} ${portal.priceNote} ${portal.keywords.join(' ')}`.toLowerCase();
    return lowerQuery.split(/\s+/).every((tk) => tokenMatchesWithSynonyms(tk, bag));
  });

  const matchingStores = lowerQuery
    ? (Array.isArray(stores) ? stores : [])
        .filter((st) => {
          if (!st || (st.status && st.status !== 'open')) return false;
          const bag = `${st.storeName || ''} ${st.ownerUsername || ''} ${st.salesType || ''} ${st.slogan || ''}`.toLowerCase();
          return lowerQuery.split(/\s+/).every((tk) => tokenMatchesWithSynonyms(tk, bag));
        })
        .map((st) => ({
          ...st,
          sellerId: st.sellerId || st.id,
          storeAvatar: isValidPhotoUrl(st.avatar) ? st.avatar : ''
        }))
    : [];

  let merged = [];
  if (sourceFilter === 'admin') {
    merged = officialMatched;
  } else if (sourceFilter === 'seller') {
    merged = sellerMatched;
  } else {
    merged = [...officialMatched, ...sellerMatched];
  }

  const sorted = [...merged].sort((a, b) => {
    if (sortBy === 'price_asc') {
      return getEffectiveProductPrice(a) - getEffectiveProductPrice(b);
    }
    if (sortBy === 'price_desc') {
      return getEffectiveProductPrice(b) - getEffectiveProductPrice(a);
    }
    if (sortBy === 'rating_desc') {
      const rA = Number(a.ratingSummary?.average || 0);
      const rB = Number(b.ratingSummary?.average || 0);
      if (rB !== rA) return rB - rA;
      return Number(b.ratingSummary?.totalReviews || 0) - Number(a.ratingSummary?.totalReviews || 0);
    }
    if (sortBy === 'newest') {
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    }
    return computeProductRelevanceScore(b, lowerQuery) - computeProductRelevanceScore(a, lowerQuery);
  });

  return {
    officialItems: officialMatched,
    sellerItems: sellerMatched,
    visibleItems: sorted,
    matchingGamePortals: portalMatched,
    matchingStores,
    categoryCounts,
    totalCount: officialMatched.length + sellerMatched.length
  };
}

/**
 * Ambil saran pencarian instan (produk + portal + toko) saat pengguna mengetik di omnibox Navbar.
 */
export function getInstantSearchSuggestions({
  officialProducts = [],
  sellerProducts = [],
  stores = [],
  query = '',
  limit = 6
} = {}) {
  const clean = String(query || '').trim();
  if (!clean) {
    return { products: [], portals: [], stores: [] };
  }
  const result = searchMarketplaceCatalog({
    officialProducts,
    sellerProducts,
    stores,
    query: clean,
    sourceFilter: 'all',
    categoryFilter: 'all',
    sortBy: 'relevant'
  });
  return {
    products: result.visibleItems.slice(0, limit),
    portals: result.matchingGamePortals.slice(0, 2),
    stores: result.matchingStores.slice(0, 2)
  };
}
