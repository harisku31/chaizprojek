// ===================================================================
// CHAIZSTORE - ITEMKU SELLER & MARKETPLACE ENGINE
// Menangani pendaftaran toko pengguna, ketentuan penjual, daftar toko,
// pengelolaan dagangan, dan sinkronisasi realtime Cloud + Lokal
// ===================================================================

import {
  writeToFirebase,
  readFromFirebase,
  updateInFirebase,
  listenToFirebase
} from './firebase.js';
import {
  fetchAllSellerStoresFromSql,
  saveSellerStoreInSql,
  reviewSellerStoreInSql,
  deductSellerWalletInSql,
  fetchAllSellerWithdrawalsFromSql,
  createSellerWithdrawalInSql,
  processSellerWithdrawalInSql,
  saveUserToSql,
  fetchAllSellerProductsFromSql,
  fetchSellerIncomingOrdersFromSql,
  processSellerOrderInSql,
  saveSellerProductInSql,
  updateSellerProductInSql,
  deleteSellerProductInSql,
  moderateSellerProductInSql,
  deleteSellerProductByAdminInSql
} from './sqlApi.js';
import { getSocket } from './socketClient.js';
import { getRegisteredUsers, saveRegisteredUsers, recordUserActivity } from './userTracker.js';
import {
  getAllCombinedRatingEntries,
  getSellerProfileRatingSummary
} from './sellerRatings.js';
import { compressImageFile } from './format.js';

const STORES_STORAGE_KEY = 'chaiz_user_stores';
const PRODUCTS_STORAGE_KEY = 'chaiz_seller_products';
const WITHDRAWALS_STORAGE_KEY = 'chaiz_seller_withdrawals';
const SYNC_CHANNEL_NAME = 'chaiz_seller_sync';
const ADMIN_SYNC_CHANNEL_NAME = 'chaiz_admin_sync';

export const WITHDRAWAL_METHODS = [
  {
    id: 'ewallet_dana',
    label: 'DANA (E-Wallet)',
    shortLabel: 'DANA',
    group: 'E-Wallet Web',
    icon: 'fa-solid fa-wallet',
    placeholder: 'Contoh: 081234567890'
  },
  {
    id: 'gopay',
    label: 'GoPay Instant (E-Wallet)',
    shortLabel: 'GoPay Instant',
    group: 'E-Wallet Web',
    icon: 'fa-solid fa-mobile-screen-button',
    placeholder: 'Contoh: 081234567890'
  },
  {
    id: 'ewallet_ovo',
    label: 'OVO (E-Wallet)',
    shortLabel: 'OVO',
    group: 'E-Wallet Web',
    icon: 'fa-solid fa-wallet',
    placeholder: 'Contoh: 081234567890'
  },
  {
    id: 'ewallet_shopeepay',
    label: 'ShopeePay (E-Wallet)',
    shortLabel: 'ShopeePay',
    group: 'E-Wallet Web',
    icon: 'fa-solid fa-bag-shopping',
    placeholder: 'Contoh: 081234567890'
  },
  {
    id: 'qris',
    label: 'QRIS Instant (E-Wallet / Bank)',
    shortLabel: 'QRIS Instant',
    group: 'QRIS Gateway Web',
    icon: 'fa-solid fa-qrcode',
    placeholder: 'Nomor HP E-Wallet / ID Merchant QRIS tujuan'
  },
  {
    id: 'bank_muamalat',
    label: 'Bank Muamalat (Transfer Bank)',
    shortLabel: 'Bank Muamalat',
    group: 'Bank Web',
    icon: 'fa-solid fa-building-columns',
    placeholder: 'Contoh: 1410043224'
  },
  {
    id: 'bank_transfer',
    label: 'Transfer Bank (BCA / BRI / BNI / Mandiri / Jago)',
    shortLabel: 'Transfer Bank',
    group: 'Bank Web',
    icon: 'fa-solid fa-building-columns',
    placeholder: 'Nama Bank + Nomor Rekening (mis. BCA 1234567890)'
  }
];

export function getWithdrawalMethodInfo(methodId = 'ewallet_dana') {
  return WITHDRAWAL_METHODS.find((m) => m.id === methodId) || WITHDRAWAL_METHODS[0];
}

export const SELLER_CATEGORIES = [
  {
    id: 'akun_premium',
    label: 'Akun Premium',
    icon: 'fa-solid fa-crown',
    supportsDeliveryMode: true,
    desc: 'Netflix, Spotify, Canva, AI, Gmail, Akun Game'
  },
  {
    id: 'top_up',
    label: 'Top Up',
    icon: 'fa-solid fa-bolt',
    supportsDeliveryMode: true,
    desc: 'Voucher Kode Redeem (Steam) / Top Up ID (ML, FF)'
  },
  {
    id: 'joki',
    label: 'Joki',
    icon: 'fa-solid fa-gamepad',
    supportsDeliveryMode: false,
    desc: 'Khusus Joki via Chatting Langsung (Tanpa Instant/Manual)'
  }
];

export function normalizeSellerProductCategory(rawCategory = '') {
  const s = String(rawCategory || '').toLowerCase().trim();
  if (s === 'joki' || s.includes('joki')) return 'joki';
  if (s === 'top_up' || s === 'topup' || s === 'voucher' || s.includes('top up') || s.includes('topup')) {
    return 'top_up';
  }
  if (s === 'akun_premium' || s === 'streaming' || s === 'ai' || s === 'game' || s === 'other') {
    return 'akun_premium';
  }
  return 'akun_premium';
}

export function getSellerProcessBadgeInfo(category = 'akun_premium', deliveryMode = 'manual') {
  const normCat = normalizeSellerProductCategory(category);
  if (normCat === 'joki') {
    return {
      mode: 'joki_chat',
      label: 'Joki • Via Chatting',
      icon: 'fa-solid fa-comments',
      className: 'is-joki'
    };
  }
  if (deliveryMode === 'instant') {
    return {
      mode: 'instant',
      label: 'Instant',
      icon: 'fa-solid fa-bolt',
      className: 'is-instant'
    };
  }
  return {
    mode: 'manual',
    label: 'Manual',
    icon: 'fa-solid fa-hand-holding-heart',
    className: 'is-manual'
  };
}

export const SELLER_TERMS_VERSION = '2026.2';

/**
 * URL Portal Khusus Seller (Halaman/Domain Terpisah dari Toko Utama)
 */
export function getSellerPortalUrl() {
  const customUrl =
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_SELLER_PORTAL_URL) || '';
  if (customUrl && /^https?:\/\//i.test(customUrl)) return customUrl;
  return '/seller';
}

export function deriveCategoryIdFromSalesType(salesType = '') {
  const s = String(salesType || '').toLowerCase();
  if (s.includes('joki')) return 'joki';
  if (s.includes('voucher') || s.includes('top up') || s.includes('topup') || s.includes('pulsa') || s.includes('diamond')) {
    return 'top_up';
  }
  return 'akun_premium';
}

export const SELLER_POLICIES_CHAPTERS = [
  {
    id: 'pasal-1',
    chapter: 'Pasal 1',
    title: 'Ketentuan Umum, Identitas Asli & Verifikasi Manual Admin',
    points: [
      'Setiap calon Seller wajib mendaftar melalui akun ChaizStore yang aktif dan mengisi seluruh formulir biodata sesuai identitas resmi (KTP / SIM / Paspor / Kartu Pelajar/Mahasiswa) yang berlaku.',
      'Satu identitas hanya diperkenankan mendaftarkan 1 (satu) toko utama, kecuali mendapat persetujuan tertulis dari Admin ChaizStore.',
      'Nama Toko wajib unik dan dilarang keras memakai kata "ChaizStore Official", "Admin ChaizStore", "CS Resmi", atau kata yang menyesatkan seolah milik pengelola platform.',
      'Seluruh pengajuan toko masuk ke status Menunggu Verifikasi (Pending) untuk dibaca dan diperiksa secara manual oleh Admin ChaizStore sebelum toko diaktifkan.'
    ]
  },
  {
    id: 'pasal-2',
    chapter: 'Pasal 2',
    title: 'Kebijakan Produk Legal, Sumber Stok & Anti-Penipuan',
    points: [
      'Seller wajib menjamin bahwa 100% produk, akun digital, jasa, maupun voucher yang dijual berasal dari sumber legal, halal, dan merupakan hak milik sah atau reseller resmi.',
      'DILARANG KERAS menjual akun hasil peretasan (hacking), phishing, carding, pencurian data, brute-force, trial ilegal, maupun produk yang melanggar hukum Republik Indonesia.',
      'Admin ChaizStore berhak meminta bukti kepemilikan akun, riwayat pembuatan, atau faktur resmi apabila ditemukan laporan mencurigakan dari pembeli.',
      'Segala bentuk modus transaksi fiktif (order sendiri untuk menaikkan reputasi/cuci dana) dilarang mutlak dan berakibat pemblokiran instan.'
    ]
  },
  {
    id: 'pasal-3',
    chapter: 'Pasal 3',
    title: 'Kejujuran Jenis Penjualan, Deskripsi & Harga Transparan',
    points: [
      'Seller wajib menuliskan jenis penjualan dan ruang lingkup dagangan secara jujur, jelas, serta sesuai dengan produk yang benar-benar siap dikirim.',
      'Judul, deskripsi, batas garansi, sistem akun (private/sharing/legal), dan harga wajib dicantumkan apa adanya tanpa biaya tersembunyi.',
      'Dilarang mengalihkan transaksi pembayaran pembeli ke luar sistem ChaizStore untuk menghindari pencatatan resmi dan perlindungan garansi.'
    ]
  },
  {
    id: 'pasal-4',
    chapter: 'Pasal 4',
    title: 'Standar Pelayanan Pembeli & Kewajiban Garansi 1×24 Jam',
    points: [
      'Seller wajib menjaga nomor WhatsApp dan kontak cadangan yang didaftarkan agar selalu aktif selama jam operasional toko.',
      'Klaim garansi dari pembeli wajib direspons maksimal 1×24 jam. Apabila produk bermasalah bukan akibat kelalaian pembeli, Seller wajib mengganti unit baru sesuai masa garansi atau melakukan pengembalian dana.',
      'Mengabaikan pembeli yang mengajukan komplain garansi dianggap sebagai pelanggaran berat terhadap perlindungan konsumen.'
    ]
  },
  {
    id: 'pasal-5',
    chapter: 'Pasal 5',
    title: 'Keuangan Dompet Seller, Gaji & Pencairan Dana (Withdraw)',
    points: [
      'Penghasilan penjualan serta gaji Seller dikreditkan ke saldo Dompet ChaizStore milik akun Seller terdaftar.',
      'Pencairan uang (Withdraw) hanya dapat diajukan menggunakan metode resmi yang tersedia pada website ChaizStore (DANA, GoPay Instant, OVO, ShopeePay, QRIS Instant, Bank Muamalat, atau Transfer Bank BCA/BRI/BNI/Mandiri/Jago).',
      'Nama pemilik rekening atau akun E-Wallet tujuan pencairan HARUS identik/sesuai dengan Nama Lengkap Identitas Pendaftar di formulir. Pengajuan ke rekening pihak ketiga anonim akan ditolak demi keamanan anti-penipuan.',
      'Setiap ajuan pencairan uang diperiksa dan dicairkan oleh Admin setelah verifikasi saldo mencukupi.'
    ]
  },
  {
    id: 'pasal-6',
    chapter: 'Pasal 6',
    title: 'Penahanan Dana, Pemotongan Saldo Sengketa & Sanksi',
    points: [
      'Apabila terjadi sengketa transaksi atau terbukti penipuan oleh Seller, Admin berhak menahan pencairan dana sementara waktu sampai investigasi selesai.',
      'Admin berhak menggunakan fitur Kurangi Saldo pada Dompet Seller untuk keperluan pengembalian dana (refund) pembeli yang dirugikan, denda pelanggaran garansi, atau koreksi kesalahan nominal.',
      'Pelanggaran ringan dapat dikenai peringatan dan penonaktifan toko sementara; pelanggaran berat/penipuan berakibat penutupan toko permanen, blacklist identitas, serta banned permanen akun.'
    ]
  },
  {
    id: 'pasal-7',
    chapter: 'Pasal 7',
    title: 'Kebijakan Privasi, Perlindungan Data & Persetujuan Digital',
    points: [
      'Seluruh data biodata, digit identitas, foto verifikasi, kontak, dan detail rekening disimpan terproteksi dan HANYA digunakan untuk verifikasi internal Admin ChaizStore serta pencegahan penipuan.',
      'ChaizStore tidak akan pernah memperjualbelikan atau mempublikasikan data identitas pribadi Seller kepada pihak umum.',
      'Dengan menandatangani persetujuan digital pada akhir formulir, pendaftar menyatakan telah membaca lengkap Pasal 1 hingga Pasal 7 dan tunduk pada seluruh kebijakan ChaizStore.'
    ]
  }
];

export const SELLER_TERMS = [
  {
    id: 'identity',
    title: 'Identitas Valid & Nama Toko Unik',
    desc: 'Penjual wajib memakai akun terverifikasi, menyertakan nomor WhatsApp aktif (min. 8 digit), serta dilarang memakai nama toko yang meniru ChaizStore Official atau mengandung unsur SARA/penipuan.',
    icon: 'fa-solid fa-id-card-clip'
  },
  {
    id: 'legal_stock',
    title: 'Produk Legal & Stok Akurat',
    desc: 'Hanya diperbolehkan menjual akun premium, akun game, voucher, atau produk digital legal (bukan hasil hack, phishing, atau carding) dengan kredensial yang siap pakai.',
    icon: 'fa-solid fa-shield-check'
  },
  {
    id: 'warranty',
    title: 'Garansi Jelas & Respon Cepat',
    desc: 'Penjual wajib menuliskan durasi & syarat garansi secara jujur serta merespons kendala pembeli maksimal 1×24 jam via WhatsApp terdaftar.',
    icon: 'fa-solid fa-clock-rotate-left'
  },
  {
    id: 'payout',
    title: 'Pencairan Transparan ke Dompet',
    desc: 'Pendaftaran toko 100% gratis tanpa biaya sewa bulanan. Penghasilan penjualan yang terverifikasi masuk ke saldo Dompet penjual.',
    icon: 'fa-solid fa-wallet'
  },
  {
    id: 'sanction',
    title: 'Sanksi Tegas Atas Pelanggaran',
    desc: 'Penipuan, pengiriman akun kosong/palsu, atau pengabaian klaim garansi akan berakibat pembekuan toko serta banned permanen akun.',
    icon: 'fa-solid fa-gavel'
  }
];

export function getSellerCategoryLabel(categoryId = 'akun_premium') {
  const norm = normalizeSellerProductCategory(categoryId);
  const found = SELLER_CATEGORIES.find((c) => c.id === norm);
  return found ? found.label : 'Akun Premium';
}

// BroadcastChannel for instant cross-tab & cross-device updates
let syncChannel = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  }
} catch (e) {
  // BroadcastChannel not available
}

// -------------------------------------------------------------
// LOCAL STORAGE & IN-MEMORY CACHE HELPERS
// -------------------------------------------------------------
// Note: Chrome/browser localStorage is ~5MB per origin and shared with large
// transaction/backup keys. Storing raw ~500KB+ base64 user avatars inside
// chaiz_user_stores throws QuotaExceededError and silently drops pending stores.
// We keep an authoritative in-memory cache and strip oversized data-URIs only
// in the localStorage fallback copy.
let memoryStoresCache = null;
let memoryProductsCache = null;

export function isValidPhotoUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed === 'data:,') return false;
  return trimmed.startsWith('data:image/') || /^https?:\/\//i.test(trimmed) || trimmed.startsWith('/');
}

/**
 * Kompres file logo toko pilihan seller agar ringan disimpan di SQLite, Firebase, dan localStorage.
 */
export async function prepareStoreLogoDataUrl(file) {
  if (!file) throw new Error('Pilih file gambar JPG, PNG, atau WebP terlebih dahulu.');
  const compressed = await compressImageFile(file, 280, 280, 0.78);
  if (!isValidPhotoUrl(compressed)) {
    throw new Error('Format foto tidak terbaca. Gunakan gambar JPG, PNG, atau WebP.');
  }
  return compressed;
}

function stripOversizedDataUris(record, defaultMaxLen = 35000) {
  if (!record || typeof record !== 'object') return record;
  const cleaned = { ...record };
  Object.keys(cleaned).forEach((key) => {
    const val = cleaned[key];
    if (typeof val === 'string') {
      if (val.trim() === 'data:,') {
        cleaned[key] = null;
        return;
      }
      // Pertahankan identityPhotoUrl & logo toko (avatar) terkompresi agar tidak hilang saat reload
      const keyLimit = key === 'identityPhotoUrl' ? 220000 : key === 'avatar' ? 120000 : defaultMaxLen;
      if (val.startsWith('data:') && val.length > keyLimit) {
        cleaned[key] = '';
      }
    }
  });
  return cleaned;
}

function compactStoreSummaryForStorage(st) {
  if (!st || typeof st !== 'object') return st;
  return {
    id: st.id || st.userId || '',
    userId: st.userId || st.id || '',
    ownerName: st.ownerName || '',
    ownerNickname: st.ownerNickname || '',
    ownerEmail: st.ownerEmail || '',
    ownerPhone: st.ownerPhone || '',
    ownerCity: st.ownerCity || '',
    ownerAddress: st.ownerAddress || '',
    ktpNumber: st.ktpNumber || '',
    storeName: st.storeName || '',
    storeSlug: st.storeSlug || '',
    salesType: st.salesType || '',
    category: st.category || '',
    status: st.status || 'pending',
    rejectionReason: st.rejectionReason || '',
    walletBalance: Number(st.walletBalance) || 0,
    totalSalaryPaid: Number(st.totalSalaryPaid) || 0,
    totalWithdrawn: Number(st.totalWithdrawn) || 0,
    rating: Number(st.rating) || 0,
    totalSales: Number(st.totalSales) || 0,
    payoutBankName: st.payoutBankName || '',
    payoutAccountNumber: st.payoutAccountNumber || '',
    payoutAccountHolder: st.payoutAccountHolder || '',
    policiesAcceptedAt: st.policiesAcceptedAt || null,
    policiesReadCount: Number(st.policiesReadCount) || 0,
    digitalSignatureName: st.digitalSignatureName || '',
    reviewedAt: st.reviewedAt || null,
    reviewedBy: st.reviewedBy || '',
    createdAt: st.createdAt || '',
    updatedAt: st.updatedAt || '',
    avatar: typeof st.avatar === 'string' && st.avatar.startsWith('data:') && st.avatar.length > 4000 ? '' : (st.avatar || '')
  };
}

function mergeStoreEntryByTimestamp(existingStore, incomingStore, storeId, preferIncomingOnTie = true) {
  if (!incomingStore || typeof incomingStore !== 'object') return existingStore;
  const resolvedId = incomingStore.id || incomingStore.userId || storeId;
  if (!existingStore) {
    return { ...incomingStore, id: resolvedId };
  }
  const existingTime = new Date(existingStore.updatedAt || existingStore.createdAt || 0).getTime() || 0;
  const incomingTime = new Date(incomingStore.updatedAt || incomingStore.createdAt || 0).getTime() || 0;
  if (incomingTime > existingTime || (preferIncomingOnTie && incomingTime === existingTime)) {
    const merged = { ...existingStore, ...incomingStore, id: resolvedId };
    if (incomingStore.status === 'open' && incomingStore.rejectionReason === undefined) {
      merged.rejectionReason = '';
    }
    if (incomingStore.status === 'active') {
      if (incomingStore.moderationNote === undefined) merged.moderationNote = '';
      if (incomingStore.moderatedBy === undefined) merged.moderatedBy = '';
      if (incomingStore.moderatedAt === undefined) merged.moderatedAt = '';
    }
    return merged;
  }
  return existingStore;
}

export function getAllStoresLocal() {
  try {
    let parsed = {};
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORES_STORAGE_KEY);
      parsed = raw ? JSON.parse(raw) : {};
    }
    if (memoryStoresCache && typeof memoryStoresCache === 'object') {
      const merged = { ...parsed };
      Object.entries(memoryStoresCache).forEach(([k, v]) => {
        if (v && typeof v === 'object') {
          merged[k] = { ...(merged[k] || {}), ...v, id: v.id || k };
        }
      });
      return merged;
    }
    return parsed;
  } catch {
    return memoryStoresCache ? { ...memoryStoresCache } : {};
  }
}

export function saveAllStoresLocal(storesMap) {
  if (storesMap && typeof storesMap === 'object') {
    memoryStoresCache = { ...storesMap };
  }
  try {
    if (typeof localStorage === 'undefined') return;
    const compactMap = {};
    Object.entries(storesMap || {}).forEach(([k, v]) => {
      compactMap[k] = stripOversizedDataUris(v);
    });
    try {
      localStorage.setItem(STORES_STORAGE_KEY, JSON.stringify(compactMap));
    } catch {
      const minimalMap = {};
      Object.entries(storesMap || {}).forEach(([k, v]) => {
        minimalMap[k] = compactStoreSummaryForStorage(v);
      });
      localStorage.setItem(STORES_STORAGE_KEY, JSON.stringify(minimalMap));
    }
  } catch (e) {
    console.warn('Failed to save user stores locally (in-memory cache active):', e);
  }
}

export function upsertStoreLocal(store) {
  if (!store || typeof store !== 'object') return null;
  const storeKey = store.id || store.userId;
  if (!storeKey) return null;
  const stores = getAllStoresLocal();
  stores[storeKey] = mergeStoreEntryByTimestamp(stores[storeKey], store, storeKey, true);
  saveAllStoresLocal(stores);
  return stores[storeKey];
}

export function getAllSellerProductsLocal() {
  try {
    let parsed = [];
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PRODUCTS_STORAGE_KEY);
      parsed = raw ? JSON.parse(raw) : [];
    }
    if (!Array.isArray(parsed)) parsed = [];
    if (Array.isArray(memoryProductsCache) && memoryProductsCache.length > 0 && parsed.length === 0) {
      return [...memoryProductsCache];
    }
    return parsed;
  } catch {
    return Array.isArray(memoryProductsCache) ? [...memoryProductsCache] : [];
  }
}

export function saveAllSellerProductsLocal(productsList) {
  const safeList = Array.isArray(productsList) ? productsList.filter(Boolean) : [];
  memoryProductsCache = [...safeList];
  try {
    if (typeof localStorage === 'undefined') return;
    const sanitizedForStorage = safeList.map((p) => stripOversizedDataUris(p, 8000));
    localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(sanitizedForStorage));
  } catch (e) {
    console.warn('Failed to save seller products locally:', e);
  }
}

export function getSellerWithdrawalsLocal() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(WITHDRAWALS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveSellerWithdrawalsLocal(withdrawalsList) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(WITHDRAWALS_STORAGE_KEY, JSON.stringify(withdrawalsList || []));
  } catch (e) {
    console.warn('Failed to save seller withdrawals locally:', e);
  }
}

export function getUserSellerWithdrawals(userId, userEmail = null) {
  const all = getSellerWithdrawalsLocal();
  const cleanEmail = String(userEmail || '').toLowerCase().trim();
  return all.filter((w) => {
    if (!w) return false;
    if (userId && (w.sellerStoreId === userId || w.userId === userId)) return true;
    if (cleanEmail && String(w.userEmail || '').toLowerCase().trim() === cleanEmail) return true;
    return false;
  });
}

// -------------------------------------------------------------
// VALIDATION & USER STORE MANAGEMENT
// -------------------------------------------------------------

const RESERVED_STORE_KEYWORDS = ['chaizstore official', 'official chaizstore', 'admin chaizstore', 'cs chaizstore'];

export function validateStoreRegistration({
  storeName,
  salesType,
  phone,
  city,
  fullNameLegal,
  identityLastDigits,
  stockSource,
  payoutMethodId,
  payoutAccountNumber,
  payoutAccountName,
  warrantyPolicy,
  agreedTerms,
  digitalSignatureName,
  ownerUserId = null
}) {
  const cleanName = String(storeName || '').trim();
  if (cleanName.length < 3) {
    return { valid: false, message: 'Nama toko minimal harus 3 karakter!' };
  }
  if (cleanName.length > 40) {
    return { valid: false, message: 'Nama toko maksimal 40 karakter!' };
  }

  const lowerName = cleanName.toLowerCase();
  if (RESERVED_STORE_KEYWORDS.some((kw) => lowerName.includes(kw))) {
    return { valid: false, message: 'Nama toko tidak boleh menyerupai nama resmi Admin/ChaizStore Official!' };
  }

  const slug = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const existingStores = getAllStoresLocal();
  const duplicateStore = Object.values(existingStores).find(
    (st) =>
      st &&
      st.id !== ownerUserId &&
      st.status !== 'rejected' &&
      (st.slug === slug || String(st.storeName || '').trim().toLowerCase() === lowerName)
  );
  if (duplicateStore) {
    return { valid: false, message: `Nama toko "${cleanName}" sudah digunakan penjual lain. Silakan pilih nama lain!` };
  }

  const cleanSalesType = String(salesType || '').trim();
  if (cleanSalesType.length < 3) {
    return { valid: false, message: 'Tuliskan Jenis Penjualan toko Anda secara mandiri (min. 3 karakter)!' };
  }

  const cleanLegalName = String(fullNameLegal || '').trim();
  if (cleanLegalName.length < 3) {
    return { valid: false, message: 'Nama lengkap sesuai identitas / rekening wajib diisi (min. 3 karakter)!' };
  }

  const cleanCity = String(city || '').trim();
  if (cleanCity.length < 4) {
    return { valid: false, message: 'Alamat / kota domisili wajib diisi dengan jelas (min. 4 karakter)!' };
  }

  const cleanPhone = String(phone || '').replace(/[^0-9+]/g, '').trim();
  const digits = cleanPhone.replace(/[^0-9]/g, '');
  if (digits.length < 8 || digits.length > 15) {
    return { valid: false, message: 'Nomor WhatsApp aktif wajib diisi (8-15 digit, contoh: 081234567890)!' };
  }

  const cleanIdDigits = String(identityLastDigits || '').replace(/[^a-zA-Z0-9]/g, '').trim();
  if (cleanIdDigits.length < 4) {
    return { valid: false, message: 'Masukkan minimal 4-8 digit terakhir identitas (KTP/SIM/Kartu Pelajar) untuk verifikasi anti-penipuan!' };
  }

  const cleanStockSource = String(stockSource || '').trim();
  if (cleanStockSource.length < 4) {
    return { valid: false, message: 'Jelaskan asal / sumber legalitas stok produk yang Anda jual!' };
  }

  if (!payoutMethodId) {
    return { valid: false, message: 'Pilih metode pencairan dana terlebih dahulu!' };
  }

  const cleanPayoutAcc = String(payoutAccountNumber || '').trim();
  if (cleanPayoutAcc.length < 5) {
    return { valid: false, message: 'Nomor rekening / E-Wallet pencairan wajib diisi lengkap!' };
  }

  const cleanPayoutName = String(payoutAccountName || '').trim();
  if (cleanPayoutName.length < 3) {
    return { valid: false, message: 'Nama pemilik rekening / E-Wallet pencairan wajib diisi!' };
  }

  const cleanWarranty = String(warrantyPolicy || '').trim();
  if (cleanWarranty.length < 8) {
    return { valid: false, message: 'Tuliskan komitmen garansi toko Anda secara jelas.' };
  }

  if (!agreedTerms) {
    return { valid: false, message: 'Anda wajib membaca kebijakan lengkap dan mencentang seluruh persetujuan Seller!' };
  }

  const cleanSig = String(digitalSignatureName || '').trim();
  if (cleanSig.length < 3) {
    return { valid: false, message: 'Tuliskan nama lengkap Anda sebagai Tanda Tangan Digital persetujuan kebijakan!' };
  }

  return {
    valid: true,
    cleanName,
    cleanSalesType,
    cleanCity,
    cleanPhone,
    slug,
    cleanLegalName,
    cleanIdDigits,
    cleanStockSource,
    cleanPayoutAcc,
    cleanPayoutName,
    cleanWarranty,
    cleanSig
  };
}

/**
 * Ambil data toko milik user tertentu berdasarkan userId atau email
 */
export function getUserStore(userId, userEmail = null) {
  if (!userId && !userEmail) return null;
  const stores = getAllStoresLocal();

  if (userId && stores[userId]) {
    return stores[userId];
  }

  if (userEmail) {
    const cleanEmail = userEmail.toLowerCase().trim();
    for (const id in stores) {
      if (stores[id]?.ownerEmail?.toLowerCase()?.trim() === cleanEmail) {
        return stores[id];
      }
    }
  }

  return null;
}

/**
 * Ambil daftar semua toko penjual (default: hanya yang sudah disetujui Admin; includeAllStatuses=true untuk Admin)
 */
export function getAllRegisteredStoresList({ includeAllStatuses = false } = {}) {
  const storesMap = getAllStoresLocal();
  const allProducts = getAllSellerProductsLocal();
  const allRatings = getAllCombinedRatingEntries();

  return Object.values(storesMap)
    .filter((st) => {
      if (!st || !st.storeName || st.status === 'suspended') return false;
      if (includeAllStatuses) return true;
      return st.status === 'open' || st.status === 'closed';
    })
    .map((store) => {
      const storeProducts = allProducts.filter((p) => p && p.sellerId === store.id);
      const activeProducts = storeProducts.filter((p) => p.status === 'active' && (Number(p.stock) || 0) > 0);
      const ratingSummary = getSellerProfileRatingSummary(store.id, {
        sellerProducts: storeProducts,
        store,
        allEntries: allRatings
      });
      const computedReviews = ratingSummary.profile.totalReviews;
      const computedRating =
        computedReviews > 0
          ? ratingSummary.profile.average
          : Number(store.totalReviews) > 0
          ? Number(store.rating) || 0
          : 0;
      return {
        ...store,
        rating: computedRating,
        totalReviews: computedReviews > 0 ? computedReviews : Number(store.totalReviews) || 0,
        categoryLabel: store.categoryLabel || getSellerCategoryLabel(store.mainCategory || 'game'),
        totalProductsCount: storeProducts.length,
        activeProductsCount: activeProducts.length
      };
    })
    .sort((a, b) => {
      if (includeAllStatuses && (a.status === 'pending') !== (b.status === 'pending')) {
        return a.status === 'pending' ? -1 : 1;
      }
      if ((a.status === 'open') !== (b.status === 'open')) return a.status === 'open' ? -1 : 1;
      if ((b.activeProductsCount || 0) !== (a.activeProductsCount || 0)) {
        return (b.activeProductsCount || 0) - (a.activeProductsCount || 0);
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
}

export function getAllStoresForAdminList() {
  return getAllRegisteredStoresList({ includeAllStatuses: true });
}

/**
 * Ajukan Pendaftaran Toko Baru (Masuk status 'pending' untuk dibaca & di-ACC Admin sesuai ketentuan anti-penipuan)
 */
export async function registerUserStore(userId, {
  storeName,
  salesType = '',
  slogan = '',
  phone = '',
  backupContact = '',
  mainCategory = '',
  city = '',
  displayName = '',
  fullNameLegal = '',
  identityType = 'KTP',
  identityLastDigits = '',
  identityPhotoUrl = '',
  socialLink = '',
  stockSource = '',
  experienceDesc = '',
  operatingHours = '',
  payoutMethodId = 'ewallet_dana',
  payoutAccountNumber = '',
  payoutAccountName = '',
  payoutBankBranch = '',
  warrantyPolicy = '',
  policiesReadCount = 7,
  digitalSignatureName = '',
  ownerName = '',
  ownerUsername = '',
  ownerEmail = '',
  avatar = '',
  agreedTerms = true
}) {
  if (!userId) throw new Error('User ID wajib ada untuk mendaftar toko!');

  const resolvedSalesType = String(salesType || '').trim() || getSellerCategoryLabel(mainCategory || 'game');
  const validation = validateStoreRegistration({
    storeName,
    salesType: resolvedSalesType,
    phone,
    city,
    fullNameLegal: fullNameLegal || ownerName,
    identityLastDigits,
    stockSource,
    payoutMethodId,
    payoutAccountNumber,
    payoutAccountName: payoutAccountName || fullNameLegal || ownerName,
    warrantyPolicy,
    agreedTerms,
    digitalSignatureName: digitalSignatureName || fullNameLegal || ownerName,
    ownerUserId: userId
  });
  if (!validation.valid) {
    throw new Error(validation.message);
  }

  const nowIso = new Date().toISOString();
  const methodInfo = getWithdrawalMethodInfo(payoutMethodId);
  const derivedCatId = mainCategory || deriveCategoryIdFromSalesType(validation.cleanSalesType);
  const newStore = {
    id: userId,
    storeName: validation.cleanName,
    slug: validation.slug,
    salesType: validation.cleanSalesType,
    mainCategory: derivedCatId,
    categoryLabel: validation.cleanSalesType,
    slogan: (slogan || 'Pusat Akun & Layanan Digital Terpercaya').trim(),
    phone: validation.cleanPhone,
    backupContact: String(backupContact || '').trim(),
    city: validation.cleanCity,
    displayName: String(displayName || ownerName || validation.cleanLegalName).trim(),
    ownerName: ownerName || validation.cleanLegalName,
    ownerUsername: String(ownerUsername || '').replace(/^@+/, ''),
    ownerEmail,
    avatar: avatar || '',
    fullNameLegal: validation.cleanLegalName,
    identityType: identityType || 'KTP',
    identityLastDigits: validation.cleanIdDigits.slice(-8),
    identityPhotoUrl: isValidPhotoUrl(identityPhotoUrl) ? identityPhotoUrl : null,
    socialLink: String(socialLink || '').trim(),
    stockSource: validation.cleanStockSource,
    experienceDesc: String(experienceDesc || '').trim(),
    operatingHours: String(operatingHours || 'Setiap hari 08:00 - 22:00 WIB').trim(),
    payoutMethodId: methodInfo.id,
    payoutMethodLabel: methodInfo.label,
    payoutAccountNumber: validation.cleanPayoutAcc,
    payoutAccountName: validation.cleanPayoutName,
    payoutBankBranch: String(payoutBankBranch || '').trim(),
    warrantyPolicy: validation.cleanWarranty,
    policiesReadCount: Number(policiesReadCount) || SELLER_POLICIES_CHAPTERS.length,
    digitalSignatureName: validation.cleanSig,
    antiFraudAgreementAt: nowIso,
    isVerified: false,
    agreedTermsAt: nowIso,
    termsVersion: SELLER_TERMS_VERSION,
    level: 'Verified Seller Candidate',
    rating: 5.0,
    totalReviews: 0,
    totalSales: 0,
    status: 'pending', // 'pending' | 'open' | 'closed' | 'rejected' | 'suspended'
    rejectionReason: null,
    reviewedAt: null,
    reviewedBy: null,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const stores = getAllStoresLocal();
  stores[userId] = newStore;
  saveAllStoresLocal(stores);

  syncChannel?.postMessage({
    type: 'STORE_UPDATED',
    store: newStore,
    userId
  });

  await Promise.allSettled([
    writeToFirebase(`user_stores/${userId}`, newStore).catch((err) => {
      console.warn('Failed to sync store to Firebase:', err);
    }),
    saveSellerStoreInSql(newStore).catch(() => null)
  ]);

  try {
    recordUserActivity(
      { id: userId, email: ownerEmail, name: ownerName || validation.cleanLegalName },
      'SELLER_REGISTER_SUBMITTED',
      `Mengajukan pendaftaran Seller Toko "${newStore.storeName}" (Menunggu review Admin)`
    );
  } catch (e) {}

  return newStore;
}

/**
 * Perbarui informasi toko yang sudah ada
 */
export async function updateUserStore(userId, partialData) {
  if (!userId) return null;
  const stores = getAllStoresLocal();
  const existing = stores[userId] || {};

  const enrichedPartial = { ...partialData };
  if (enrichedPartial.mainCategory && !enrichedPartial.categoryLabel) {
    enrichedPartial.categoryLabel = getSellerCategoryLabel(enrichedPartial.mainCategory);
  }

  const updated = {
    ...existing,
    ...enrichedPartial,
    updatedAt: new Date().toISOString()
  };

  stores[userId] = updated;
  saveAllStoresLocal(stores);

  syncChannel?.postMessage({
    type: 'STORE_UPDATED',
    store: updated,
    userId
  });

  await Promise.allSettled([
    updateInFirebase(`user_stores/${userId}`, updated).catch((err) => {
      console.warn('Failed to update store in Firebase:', err);
    }),
    saveSellerStoreInSql(updated).catch(() => null)
  ]);

  return updated;
}

// -------------------------------------------------------------
// SELLER PRODUCTS / DAGANGAN MANAGEMENT
// -------------------------------------------------------------

/**
 * Ambil seluruh dagangan milik seller tertentu
 */
export function getSellerProducts(userId) {
  if (!userId) return [];
  const allProds = getAllSellerProductsLocal();
  return allProds.filter((p) => p.sellerId === userId);
}

/**
 * Ambil seluruh dagangan aktif dari toko yang sedang BUKA untuk ditampilkan di pasar
 */
export function getAllActiveMarketplaceProducts() {
  const allProds = getAllSellerProductsLocal();
  const storesMap = getAllStoresLocal();
  let blueVerifiedUserIds = new Set();
  let blueVerifiedEmails = new Set();
  try {
    const rawUsers = localStorage.getItem('chaiz_admin_registered_users');
    if (rawUsers) {
      const parsed = JSON.parse(rawUsers);
      if (Array.isArray(parsed)) {
        parsed.forEach((u) => {
          if (u && (u.isOfficialVerified || u.verifiedBadge === 'blue')) {
            if (u.id) blueVerifiedUserIds.add(u.id);
            if (u.userId) blueVerifiedUserIds.add(u.userId);
            if (u.email) blueVerifiedEmails.add(String(u.email).toLowerCase().trim());
          }
        });
      }
    }
  } catch {}

  return allProds
    .filter((p) => {
      if (!p || p.status !== 'active') return false;
      if (p.stock !== undefined && Number(p.stock) <= 0) return false;
      const ownerStore = storesMap[p.sellerId];
      if (ownerStore && ownerStore.status !== 'open') {
        return false;
      }
      return true;
    })
    .map((p) => {
      const ownerStore = storesMap[p.sellerId];
      const ownerEmail = String(ownerStore?.ownerEmail || p.sellerEmail || '').toLowerCase().trim();
      const isOwnerBlue =
        Boolean(ownerStore?.isOfficialVerified || ownerStore?.verifiedBadge === 'blue') ||
        blueVerifiedUserIds.has(p.sellerId) ||
        (ownerEmail && blueVerifiedEmails.has(ownerEmail));
      return {
        ...p,
        sellerAvatar: isValidPhotoUrl(ownerStore?.avatar) ? ownerStore.avatar : '',
        isBlueVerified: isOwnerBlue,
        sellerVerifiedBadge: isOwnerBlue ? 'blue' : 'green'
      };
    });
}

/**
 * Tambah Dagangan Baru Milik Seller (Itemku Style)
 */
export async function addSellerProduct(userId, {
  storeName,
  ownerName,
  ownerEmail,
  name,
  category = 'akun_premium',
  categoryLabel,
  deliveryMode = 'manual',
  price = 10000,
  stock,
  description = '',
  credentials = {
    accountUser: '',
    accountPass: '',
    accountNote: ''
  },
  stockItems = [],
  jokiNote = '',
  badge = 'Garansi Aman',
  imageUrl = '',
  driveFileId = ''
}) {
  if (!userId) throw new Error('Seller ID wajib ada');
  const cleanName = (name || '').trim();
  if (!cleanName) throw new Error('Nama dagangan tidak boleh kosong');

  const normCat = normalizeSellerProductCategory(category);
  const resolvedMode = normCat === 'joki' ? 'joki_chat' : (deliveryMode === 'instant' ? 'instant' : 'manual');
  const defaultStock = resolvedMode === 'instant' ? (Array.isArray(stockItems) ? stockItems.length : 0) : 1;
  const resolvedStock = stock !== undefined && stock !== null ? Math.max(0, Number(stock) || 0) : defaultStock;

  const productId = `dagangan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const newProduct = {
    id: productId,
    sellerId: userId,
    sellerStoreName: storeName || 'Toko Chaiz',
    sellerName: ownerName || 'Penjual',
    sellerEmail: ownerEmail || '',
    name: cleanName,
    category: normCat,
    categoryLabel: categoryLabel || getSellerCategoryLabel(normCat),
    deliveryMode: resolvedMode,
    price: Number(price) || 0,
    originalPrice: Math.round((Number(price) || 0) * 1.25),
    stock: resolvedStock,
    description: (description || 'Produk legal siap kirim bergaransi toko').trim(),
    credentials: {
      accountUser: credentials?.accountUser || '',
      accountPass: credentials?.accountPass || '',
      accountNote: credentials?.accountNote || ''
    },
    stockItems: Array.isArray(stockItems) ? stockItems : [],
    jokiNote: String(jokiNote || '').trim(),
    badge: badge || 'Garansi Toko',
    imageUrl: String(imageUrl || '').startsWith('data:image/') ? '' : String(imageUrl || '').trim(),
    driveFileId: String(driveFileId || '').trim(),
    status: 'active', // 'active' | 'inactive' | 'sold_out'
    createdAt: new Date().toISOString(),
    salesCount: 0
  };

  const allProds = getAllSellerProductsLocal();
  allProds.unshift(newProduct);
  saveAllSellerProductsLocal(allProds);

  syncChannel?.postMessage({
    type: 'PRODUCT_ADDED',
    product: newProduct
  });

  await Promise.allSettled([
    saveSellerProductInSql(newProduct).catch((err) => {
      console.warn('Failed to sync new product to SQLite:', err);
    }),
    writeToFirebase(`seller_products/${productId}`, newProduct).catch((err) => {
      console.warn('Failed to sync new product to Firebase:', err);
    })
  ]);

  return newProduct;
}

/**
 * Update Dagangan yang Sudah Ada
 */
export async function updateSellerProduct(productId, partialData) {
  if (!productId) return null;
  const allProds = getAllSellerProductsLocal();
  const index = allProds.findIndex((p) => p.id === productId);
  if (index === -1) return null;

  allProds[index] = {
    ...allProds[index],
    ...partialData,
    updatedAt: new Date().toISOString()
  };

  saveAllSellerProductsLocal(allProds);

  syncChannel?.postMessage({
    type: 'PRODUCT_UPDATED',
    product: allProds[index]
  });

  await Promise.allSettled([
    updateSellerProductInSql(productId, partialData).catch((err) => {
      console.warn('Failed to update product in SQLite:', err);
    }),
    updateInFirebase(`seller_products/${productId}`, partialData).catch((err) => {
      console.warn('Failed to update product in Firebase:', err);
    })
  ]);

  return allProds[index];
}

/**
 * Hapus Dagangan (+ bersihkan foto Google Drive via server bila ada)
 */
export async function deleteSellerProduct(productId) {
  if (!productId) return false;
  let allProds = getAllSellerProductsLocal();
  allProds = allProds.filter((p) => p.id !== productId);
  saveAllSellerProductsLocal(allProds);

  syncChannel?.postMessage({
    type: 'PRODUCT_DELETED',
    productId
  });

  await Promise.allSettled([
    deleteSellerProductInSql(productId).catch((err) => {
      console.warn('Failed to delete product from SQLite:', err);
    }),
    writeToFirebase(`seller_products/${productId}`, null).catch((err) => {
      console.warn('Failed to delete product from Firebase:', err);
    })
  ]);

  return true;
}

/**
 * Toggle Status Aktif / Nonaktif Dagangan
 */
export async function toggleSellerProductStatus(productId) {
  const allProds = getAllSellerProductsLocal();
  const prod = allProds.find((p) => p.id === productId);
  if (!prod) return null;
  if (prod.status === 'blocked' || prod.status === 'under_review') {
    return prod;
  }

  const nextStatus = prod.status === 'active' ? 'inactive' : 'active';
  return await updateSellerProduct(productId, { status: nextStatus });
}

/**
 * Moderasi Produk Seller oleh Admin ('block' = Blokir Sementara, 'review' = Sedang Ditinjau, 'activate' = Aktifkan Lagi)
 */
export async function adminModerateSellerProduct(
  productId,
  { action = 'review', note = '', adminToken = '', adminName = 'Admin ChaizStore' } = {}
) {
  if (!productId) return { success: false, message: 'ID produk tidak ditemukan.' };

  const nowIso = new Date().toISOString();
  const allProds = getAllSellerProductsLocal();
  const idx = allProds.findIndex((p) => p && p.id === productId);
  const baseProd = allProds[idx] || null;
  let sqlUpdated = null;

  if (adminToken) {
    try {
      const sqlRes = await moderateSellerProductInSql(productId, adminToken, {
        action,
        note,
        productData: baseProd ? stripOversizedDataUris(baseProd, 8000) : null
      });
      if (sqlRes?.success && sqlRes?.data) {
        sqlUpdated = sqlRes.data;
      } else if (sqlRes && sqlRes.success === false && (sqlRes.status === 401 || sqlRes.status === 403)) {
        return { success: false, message: sqlRes.error || 'Sesi admin tidak valid atau kedaluwarsa.' };
      }
    } catch (_) {}
  }

  const targetBase = sqlUpdated || baseProd;
  if (!targetBase) {
    return { success: false, message: 'Produk seller tidak ditemukan.' };
  }

  let nextStatus = 'under_review';
  let nextNote = String(note || '').trim() || 'Produk sedang ditinjau sementara oleh Admin.';
  if (action === 'block' || action === 'blocked') {
    nextStatus = 'blocked';
    nextNote = String(note || '').trim() || 'Penjualan produk diblokir sementara oleh Admin.';
  } else if (action === 'activate' || action === 'active' || action === 'approve') {
    nextStatus = 'active';
    nextNote = '';
  }

  const finalProduct = sqlUpdated
    ? {
        ...sqlUpdated,
        status: nextStatus === 'active' ? 'active' : sqlUpdated.status,
        moderationNote: nextStatus === 'active' ? '' : (sqlUpdated.moderationNote || ''),
        moderatedBy: nextStatus === 'active' ? '' : (sqlUpdated.moderatedBy || ''),
        moderatedAt: nextStatus === 'active' ? '' : (sqlUpdated.moderatedAt || '')
      }
    : {
        ...targetBase,
        status: nextStatus,
        moderationNote: nextNote,
        moderatedBy: nextStatus === 'active' ? '' : adminName,
        moderatedAt: nextStatus === 'active' ? '' : nowIso,
        updatedAt: nowIso
      };

  if (idx !== -1) {
    allProds[idx] = finalProduct;
  } else {
    allProds.unshift(finalProduct);
  }
  saveAllSellerProductsLocal(allProds);

  syncChannel?.postMessage({ type: 'PRODUCT_UPDATED', product: finalProduct });

  await Promise.allSettled([
    writeToFirebase(`seller_products/${productId}`, stripOversizedDataUris(finalProduct, 8000)).catch(() => {})
  ]);

  return { success: true, product: finalProduct };
}

/**
 * Hapus Produk Seller oleh Admin (hapus dari SQLite, Drive, Firebase & semua client realtime)
 */
export async function adminDeleteSellerProduct(productId, { adminToken = '' } = {}) {
  if (!productId) return { success: false, message: 'ID produk tidak ditemukan.' };

  if (adminToken) {
    try {
      const sqlRes = await deleteSellerProductByAdminInSql(productId, adminToken);
      if (sqlRes && sqlRes.success === false && sqlRes.status === 401) {
        return { success: false, message: sqlRes.error || 'Sesi admin berakhir.' };
      }
    } catch (_) {}
  } else {
    await deleteSellerProductInSql(productId).catch(() => {});
  }

  const filtered = getAllSellerProductsLocal().filter((p) => p && p.id !== productId);
  saveAllSellerProductsLocal(filtered);
  syncChannel?.postMessage({ type: 'PRODUCT_DELETED', productId });

  await Promise.allSettled([
    writeToFirebase(`seller_products/${productId}`, null).catch(() => {})
  ]);

  return { success: true, productId };
}

// -------------------------------------------------------------
// CLOUD SYNC & REALTIME LISTENER
// -------------------------------------------------------------

/**
 * Helper internal: sinkronisasi saldo user tepat setelah aksi Admin/Pencairan
 */
function applyExactBalanceToLocalAndCloud({ userId, email, exactNewBalance, activitySummary, syncSqlUser = false }) {
  const nowIso = new Date().toISOString();
  const targetEmail = String(email || '').toLowerCase().trim();
  const targetId = userId || '';

  try {
    const users = getRegisteredUsers();
    const idx = users.findIndex(
      (u) =>
        (targetId && (u.id === targetId || u.userId === targetId)) ||
        (targetEmail && u.email && u.email.toLowerCase().trim() === targetEmail)
    );
    if (idx !== -1) {
      users[idx] = {
        ...users[idx],
        chaizMoney: Number(exactNewBalance) || 0,
        lastActiveTime: nowIso,
        ...(activitySummary ? { lastActivitySummary: activitySummary } : {})
      };
      saveRegisteredUsers(users);
      const uId = users[idx].id || targetId;
      if (uId) {
        updateInFirebase(`registered_users/${uId}`, {
          chaizMoney: Number(exactNewBalance) || 0,
          lastActiveTime: nowIso
        }).catch(() => {});
      }
      if (syncSqlUser) {
        saveUserToSql(users[idx]).catch(() => {});
      }
    }
  } catch (e) {}

  try {
    const rawAuth = localStorage.getItem('chaiz_auth_user');
    if (rawAuth) {
      const authObj = JSON.parse(rawAuth);
      const authEmail = String(authObj.email || '').toLowerCase().trim();
      const authId = authObj.id || authObj.userId || '';
      if ((targetId && authId === targetId) || (targetEmail && authEmail === targetEmail)) {
        authObj.chaizMoney = Number(exactNewBalance) || 0;
        localStorage.setItem('chaiz_auth_user', JSON.stringify(authObj));
      }
    }
  } catch (e) {}

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(ADMIN_SYNC_CHANNEL_NAME);
      bc.postMessage({
        type: 'DOMPET_BALANCE_UPDATED',
        userId: targetId,
        userEmail: targetEmail,
        newBalance: Number(exactNewBalance) || 0
      });
      bc.close();
    } catch (e) {}
  }
}

/**
 * Admin meninjau pendaftaran Seller Toko ('approve' atau 'reject')
 */
export async function reviewUserStore(storeId, action, reason = '', adminName = 'Admin ChaizStore') {
  if (!storeId) return { success: false, message: 'ID toko tidak ditemukan.' };
  const stores = getAllStoresLocal();
  const existing = stores[storeId];
  if (!existing) return { success: false, message: 'Data pendaftaran toko tidak ditemukan.' };

  let updated = null;
  try {
    const sqlRes = await reviewSellerStoreInSql(storeId, {
      action,
      reason,
      adminName,
      storeData: existing
    });
    if (sqlRes?.success && sqlRes?.data) {
      updated = sqlRes.data;
    } else if (sqlRes && sqlRes.success === false && sqlRes.error) {
      return { success: false, message: sqlRes.error };
    }
  } catch (e) {}

  const nowIso = new Date().toISOString();
  const isApproveOrReopen = action === 'approve' || action === 'reopen';
  const isSuspendOrReview = action === 'suspend' || action === 'review_hold';
  const nextStatus = isApproveOrReopen ? 'open' : isSuspendOrReview ? 'closed' : 'rejected';
  const nextVerified = isApproveOrReopen || isSuspendOrReview;
  const nextReason = isApproveOrReopen
    ? ''
    : action === 'suspend'
    ? (reason || 'Penjualan toko diblokir sementara / dalam peninjauan oleh Admin.')
    : action === 'review_hold'
    ? (reason || 'Toko dan daftar produk sedang ditinjau oleh Admin.')
    : (reason || 'Data verifikasi belum lengkap / belum sesuai ketentuan anti-penipuan.');
  if (!updated) {
    updated = {
      ...existing,
      status: nextStatus,
      isVerified: nextVerified,
      level: isApproveOrReopen ? 'Verified Seller' : existing.level,
      rejectionReason: nextReason,
      reviewedAt: nowIso,
      reviewedBy: adminName,
      updatedAt: nowIso
    };
  } else {
    updated = {
      ...updated,
      rejectionReason: isApproveOrReopen ? '' : (updated.rejectionReason || nextReason)
    };
  }

  stores[storeId] = updated;
  saveAllStoresLocal(stores);
  syncChannel?.postMessage({ type: 'STORE_UPDATED', store: updated, userId: storeId });

  if (isApproveOrReopen) {
    const prods = getAllSellerProductsLocal();
    let changedProds = false;
    const updatedForFb = [];
    const nextProds = prods.map((p) => {
      if (p && p.sellerId === storeId && p.status === 'under_review') {
        changedProds = true;
        const cleanP = { ...p, status: 'active', moderationNote: '', moderatedBy: '', moderatedAt: '', updatedAt: nowIso };
        updatedForFb.push(cleanP);
        return cleanP;
      }
      return p;
    });
    if (changedProds) {
      saveAllSellerProductsLocal(nextProds);
      updatedForFb.forEach((p) => {
        syncChannel?.postMessage({ type: 'PRODUCT_UPDATED', product: p });
        writeToFirebase(`seller_products/${p.id}`, stripOversizedDataUris(p, 8000)).catch(() => {});
      });
    }
  }

  try {
    await updateInFirebase(`user_stores/${storeId}`, stripOversizedDataUris(updated));
  } catch (e) {}

  try {
    recordUserActivity(
      { id: storeId, email: updated.ownerEmail, name: updated.ownerName },
      isApproveOrReopen ? 'SELLER_APPROVED' : 'SELLER_REJECTED',
      isApproveOrReopen
        ? `Admin mengaktifkan Toko Seller "${updated.storeName}"`
        : `Admin memoderasi/menolak Toko "${updated.storeName}": ${updated.rejectionReason}`
    );
  } catch (e) {}

  return { success: true, store: updated };
}

/**
 * Admin mengurangi saldo Dompet Seller (dengan alasan tercatat & validasi saldo >= 0)
 */
export async function deductSellerWallet({
  sellerStore,
  userRecord = null,
  amount,
  reason = 'Penyesuaian / Pengurangan saldo oleh Admin',
  adminName = 'Admin ChaizStore'
}) {
  if (!sellerStore || !sellerStore.storeName) {
    return { success: false, message: 'Data toko seller tidak ditemukan.' };
  }
  const numAmount = Math.floor(Number(amount) || 0);
  if (numAmount < 1) {
    return { success: false, message: 'Nominal pengurangan saldo harus lebih dari Rp 0.' };
  }

  const targetEmail = (userRecord?.email || sellerStore.ownerEmail || '').toLowerCase().trim();
  let serverData = null;

  try {
    const sqlRes = await deductSellerWalletInSql(sellerStore.id, {
      ownerEmail: targetEmail,
      amount: numAmount,
      reason,
      adminName,
      storeData: sellerStore
    });
    if (sqlRes?.success && sqlRes?.data) {
      serverData = sqlRes.data;
    } else if (sqlRes && sqlRes.success === false && sqlRes.error) {
      return { success: false, message: sqlRes.error };
    }
  } catch (e) {}

  let finalNewBalance = serverData?.newBalance;
  if (serverData) {
    applyExactBalanceToLocalAndCloud({
      userId: serverData.user?.id || sellerStore.id,
      email: serverData.user?.email || targetEmail,
      exactNewBalance: finalNewBalance,
      activitySummary: `Saldo Dompet dikurangi Rp ${numAmount.toLocaleString('id-ID')} (${reason})`,
      syncSqlUser: false
    });
  } else {
    const users = getRegisteredUsers();
    const matched = users.find(
      (u) =>
        (sellerStore.id && (u.id === sellerStore.id || u.userId === sellerStore.id)) ||
        (targetEmail && u.email && u.email.toLowerCase().trim() === targetEmail)
    );
    const prevBal = Number(matched?.chaizMoney) || 0;
    if (prevBal < numAmount) {
      return {
        success: false,
        message: `Saldo Dompet seller hanya Rp ${prevBal.toLocaleString('id-ID')}, tidak cukup untuk dikurangi.`
      };
    }
    finalNewBalance = prevBal - numAmount;
    applyExactBalanceToLocalAndCloud({
      userId: matched?.id || sellerStore.id,
      email: matched?.email || targetEmail,
      exactNewBalance: finalNewBalance,
      activitySummary: `Saldo Dompet dikurangi Rp ${numAmount.toLocaleString('id-ID')} (${reason})`,
      syncSqlUser: true
    });
  }

  try {
    recordUserActivity(
      { id: sellerStore.id, email: targetEmail, name: sellerStore.ownerName },
      'SELLER_WALLET_DEDUCTED',
      `Admin mengurangi saldo Dompet Seller "${sellerStore.storeName}" sebesar Rp ${numAmount.toLocaleString('id-ID')} (${reason})`
    );
  } catch (e) {}

  return {
    success: true,
    store: sellerStore,
    deductedAmount: numAmount,
    newBalance: finalNewBalance,
    reason
  };
}

/**
 * Mengajukan Pencairan Uang Seller sesuai Method yang tersedia di ChaizStore
 */
export async function submitSellerWithdrawal({
  sellerStore,
  userRecord = null,
  amount,
  methodId,
  destinationNumber,
  destinationName,
  note = ''
}) {
  if (!sellerStore || (sellerStore.status !== 'open' && sellerStore.status !== 'closed')) {
    return { success: false, message: 'Toko Anda harus berstatus aktif/terverifikasi Admin sebelum mengajukan pencairan uang.' };
  }

  const numAmount = Math.floor(Number(amount) || 0);
  if (numAmount < 1000) {
    return { success: false, message: 'Minimal pencairan uang adalah Rp 1.000.' };
  }

  const cleanDest = String(destinationNumber || '').trim();
  if (cleanDest.length < 5) {
    return { success: false, message: 'Nomor rekening / E-Wallet tujuan wajib diisi lengkap.' };
  }

  const methodInfo = getWithdrawalMethodInfo(methodId || sellerStore.payoutMethodId);
  const nowIso = new Date().toISOString();
  const id = `WD-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const targetEmail = (userRecord?.email || sellerStore.ownerEmail || '').toLowerCase().trim();
  const targetName = userRecord?.name || sellerStore.ownerName || sellerStore.storeName;

  let savedWd = null;
  try {
    const sqlRes = await createSellerWithdrawalInSql({
      id,
      sellerId: sellerStore.id,
      ownerEmail: targetEmail,
      storeData: sellerStore,
      amount: numAmount,
      methodId: methodInfo.id,
      methodLabel: methodInfo.label,
      destinationNumber: cleanDest,
      destinationName: destinationName || sellerStore.payoutAccountName || targetName,
      note
    });
    if (sqlRes?.success && sqlRes?.data) {
      savedWd = sqlRes.data;
    } else if (sqlRes && sqlRes.success === false && sqlRes.error) {
      return { success: false, message: sqlRes.error };
    }
  } catch (e) {}

  if (!savedWd) {
    const currentBal = Number(userRecord?.chaizMoney) || 0;
    const pendingSum = getSellerWithdrawalsLocal()
      .filter((w) => w && w.sellerStoreId === sellerStore.id && w.status === 'pending')
      .reduce((s, w) => s + (Number(w.amount) || 0), 0);
    const available = Math.max(0, currentBal - pendingSum);
    if (available < numAmount) {
      return {
        success: false,
        message: `Saldo tersedia untuk pencairan hanya Rp ${available.toLocaleString('id-ID')}.`
      };
    }
    savedWd = {
      id,
      sellerStoreId: sellerStore.id,
      sellerStoreName: sellerStore.storeName,
      userId: userRecord?.id || sellerStore.id,
      userEmail: targetEmail,
      userName: targetName,
      amount: numAmount,
      methodId: methodInfo.id,
      methodLabel: methodInfo.label,
      destinationNumber: cleanDest,
      destinationName: String(destinationName || sellerStore.payoutAccountName || targetName).trim(),
      note: String(note || '').trim(),
      status: 'pending',
      rejectReason: null,
      processedBy: null,
      processedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  const existingList = getSellerWithdrawalsLocal();
  saveSellerWithdrawalsLocal([savedWd, ...existingList.filter((w) => w.id !== savedWd.id)]);
  syncChannel?.postMessage({ type: 'WITHDRAWAL_UPDATED', withdrawal: savedWd });

  try {
    await writeToFirebase(`seller_withdrawals/${savedWd.id}`, savedWd);
  } catch (e) {}

  try {
    recordUserActivity(
      { id: sellerStore.id, email: targetEmail, name: targetName },
      'SELLER_WITHDRAWAL_REQUEST',
      `Mengajukan pencairan uang Rp ${numAmount.toLocaleString('id-ID')} via ${methodInfo.label}`
    );
  } catch (e) {}

  return { success: true, withdrawal: savedWd };
}

/**
 * Admin memproses pengajuan pencairan uang Seller ('approve' atau 'reject')
 */
export async function processSellerWithdrawal({
  withdrawalId,
  action,
  reason = '',
  adminName = 'Admin ChaizStore'
}) {
  const list = getSellerWithdrawalsLocal();
  const target = list.find((w) => w && w.id === withdrawalId);
  if (!target) return { success: false, message: 'Pengajuan pencairan tidak ditemukan.' };
  if (target.status !== 'pending') return { success: false, message: 'Pengajuan ini sudah diproses.' };

  let serverRes = null;
  try {
    const sqlRes = await processSellerWithdrawalInSql(withdrawalId, { action, reason, adminName });
    if (sqlRes?.success && sqlRes?.data) {
      serverRes = sqlRes.data;
    } else if (sqlRes && sqlRes.success === false && sqlRes.error) {
      return { success: false, message: sqlRes.error };
    }
  } catch (e) {}

  const nowIso = new Date().toISOString();
  let updatedWd = serverRes?.withdrawal;
  let updatedNewBalance = serverRes?.newBalance;

  if (serverRes) {
    if (action === 'approve' && serverRes.newBalance !== undefined) {
      applyExactBalanceToLocalAndCloud({
        userId: serverRes.user?.id || target.userId || target.sellerStoreId,
        email: serverRes.user?.email || target.userEmail,
        exactNewBalance: serverRes.newBalance,
        activitySummary: `Pencairan Uang Rp ${Number(target.amount).toLocaleString('id-ID')} via ${target.methodLabel} selesai`,
        syncSqlUser: false
      });
    }
  } else {
    if (action === 'approve') {
      const users = getRegisteredUsers();
      const targetEmail = String(target.userEmail || '').toLowerCase().trim();
      const matched = users.find(
        (u) =>
          (target.userId && (u.id === target.userId || u.userId === target.userId)) ||
          (targetEmail && u.email && u.email.toLowerCase().trim() === targetEmail)
      );
      const curBal = Number(matched?.chaizMoney) || 0;
      if (curBal < Number(target.amount)) {
        return { success: false, message: `Saldo Dompet seller hanya Rp ${curBal.toLocaleString('id-ID')}.` };
      }
      updatedNewBalance = curBal - Number(target.amount);
      applyExactBalanceToLocalAndCloud({
        userId: matched?.id || target.userId || target.sellerStoreId,
        email: matched?.email || targetEmail,
        exactNewBalance: updatedNewBalance,
        activitySummary: `Pencairan Uang Rp ${Number(target.amount).toLocaleString('id-ID')} via ${target.methodLabel} selesai`,
        syncSqlUser: true
      });
    }

    updatedWd = {
      ...target,
      status: action === 'approve' ? 'approved' : 'rejected',
      rejectReason: action === 'reject' ? (reason || 'Ditolak oleh Admin.') : null,
      processedBy: adminName,
      processedAt: nowIso,
      updatedAt: nowIso
    };
  }

  const nextList = list.map((w) => (w.id === withdrawalId ? updatedWd : w));
  saveSellerWithdrawalsLocal(nextList);
  syncChannel?.postMessage({ type: 'WITHDRAWAL_UPDATED', withdrawal: updatedWd });

  try {
    await writeToFirebase(`seller_withdrawals/${updatedWd.id}`, updatedWd);
  } catch (e) {}

  return { success: true, withdrawal: updatedWd, newBalance: updatedNewBalance };
}

/**
 * Sinkronisasi data Pencairan Uang Seller dari SQLite & Firebase
 */
export async function syncSellerWithdrawalsFromCloud() {
  try {
    const [sqlList, fbObj] = await Promise.all([
      fetchAllSellerWithdrawalsFromSql().catch(() => null),
      readFromFirebase('seller_withdrawals').catch(() => null)
    ]);

    const map = new Map();
    getSellerWithdrawalsLocal().forEach((w) => w?.id && map.set(w.id, w));

    if (fbObj && typeof fbObj === 'object') {
      const fbArr = Array.isArray(fbObj) ? fbObj.filter(Boolean) : Object.values(fbObj).filter(Boolean);
      fbArr.forEach((w) => {
        if (!w?.id) return;
        const ex = map.get(w.id);
        const wTime = new Date(w.updatedAt || w.createdAt || 0).getTime();
        const exTime = new Date(ex?.updatedAt || ex?.createdAt || 0).getTime();
        if (!ex || wTime >= exTime) map.set(w.id, w);
      });
    }

    if (Array.isArray(sqlList)) {
      sqlList.forEach((w) => {
        if (w?.id) map.set(w.id, { ...(map.get(w.id) || {}), ...w });
      });
    }

    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    saveSellerWithdrawalsLocal(merged);
    return merged;
  } catch (e) {
    console.warn('Failed to sync seller withdrawals:', e);
    return getSellerWithdrawalsLocal();
  }
}

/**
 * Listener Realtime Pencairan Uang Seller
 */
export function listenToSellerWithdrawals(callback) {
  if (typeof window === 'undefined') return () => {};
  const listeners = [];

  if (syncChannel) {
    const handler = (ev) => {
      if (ev.data?.type === 'WITHDRAWAL_UPDATED') callback?.(getSellerWithdrawalsLocal());
    };
    syncChannel.addEventListener('message', handler);
    listeners.push(() => syncChannel?.removeEventListener('message', handler));
  }

  try {
    const unsubFb = listenToFirebase('seller_withdrawals', (data) => {
      if (data && typeof data === 'object') {
        const list = Array.isArray(data) ? data.filter(Boolean) : Object.values(data).filter(Boolean);
        list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        saveSellerWithdrawalsLocal(list);
        callback?.(list);
      }
    });
    if (typeof unsubFb === 'function') listeners.push(unsubFb);
  } catch (e) {}

  return () => listeners.forEach((u) => u && u());
}

/**
 * Sinkronisasi data Toko dan Produk Penjual dari Firebase Realtime Database & SQLite
 */
export async function syncSellerStoresFromCloud() {
  try {
    const [cloudStoresRes, sqlStoresList, cloudProdsRes, sqlProdsList] = await Promise.all([
      readFromFirebase('user_stores').catch(() => null),
      fetchAllSellerStoresFromSql().catch(() => null),
      readFromFirebase('seller_products').catch(() => null),
      fetchAllSellerProductsFromSql().catch(() => null)
    ]);

    const localStores = getAllStoresLocal();
    const mergedStores = { ...localStores };

    if (Array.isArray(sqlStoresList)) {
      sqlStoresList.forEach((st) => {
        if (st && (st.id || st.userId)) {
          const storeId = st.id || st.userId;
          mergedStores[storeId] = mergeStoreEntryByTimestamp(mergedStores[storeId], st, storeId, true);
        }
      });
    }

    if (cloudStoresRes && typeof cloudStoresRes === 'object') {
      Object.entries(cloudStoresRes).forEach(([key, st]) => {
        if (st && typeof st === 'object') {
          const storeId = st.id || st.userId || key;
          mergedStores[storeId] = mergeStoreEntryByTimestamp(mergedStores[storeId], st, storeId, true);
        }
      });
    }

    saveAllStoresLocal(mergedStores);

    const hasRemoteProds = Array.isArray(sqlProdsList) || (cloudProdsRes && typeof cloudProdsRes === 'object');
    const mergedProdsMap = {};
    if (!hasRemoteProds) {
      getAllSellerProductsLocal().forEach((p) => {
        if (p && p.id) mergedProdsMap[p.id] = p;
      });
    }

    if (Array.isArray(sqlProdsList)) {
      sqlProdsList.forEach((p) => {
        if (p && p.id) {
          mergedProdsMap[p.id] = mergeStoreEntryByTimestamp(mergedProdsMap[p.id], p, p.id, true);
        }
      });
    }

    if (cloudProdsRes && typeof cloudProdsRes === 'object') {
      const fbList = Array.isArray(cloudProdsRes)
        ? cloudProdsRes.filter(Boolean)
        : Object.values(cloudProdsRes).filter(Boolean);
      fbList.forEach((p) => {
        if (p && p.id) {
          mergedProdsMap[p.id] = mergeStoreEntryByTimestamp(mergedProdsMap[p.id], p, p.id, false);
        }
      });
    }

    const mergedProducts = Object.values(mergedProdsMap).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    saveAllSellerProductsLocal(mergedProducts);

    return getAllRegisteredStoresList();
  } catch (e) {
    console.warn('Failed to sync seller stores from cloud:', e);
    return getAllRegisteredStoresList();
  }
}

/**
 * Listener Realtime untuk Perubahan Toko & Dagangan
 */
export function listenToSellerUpdates(callback) {
  if (typeof window === 'undefined') return () => {};
  const listeners = [];

  if (syncChannel) {
    const handleMessage = (event) => {
      if (event.data?.type && callback) {
        callback(event.data);
      }
    };
    syncChannel.addEventListener('message', handleMessage);
    listeners.push(() => syncChannel?.removeEventListener('message', handleMessage));
  }

  const handleStorage = (e) => {
    if (e.key === STORES_STORAGE_KEY || e.key === PRODUCTS_STORAGE_KEY) {
      callback?.({ type: 'STORAGE_CHANGE', key: e.key });
    }
  };
  window.addEventListener('storage', handleStorage);
  listeners.push(() => window.removeEventListener('storage', handleStorage));

  try {
    const unsubStores = listenToFirebase('user_stores', (data) => {
      if (data && typeof data === 'object') {
        const local = getAllStoresLocal();
        const merged = { ...local };
        Object.entries(data).forEach(([key, st]) => {
          if (st && typeof st === 'object') {
            const storeId = st.id || st.userId || key;
            merged[storeId] = mergeStoreEntryByTimestamp(merged[storeId], st, storeId, false);
          }
        });
        saveAllStoresLocal(merged);
        callback?.({ type: 'FIREBASE_STORE_SYNC' });
      }
    });
    if (typeof unsubStores === 'function') listeners.push(unsubStores);
  } catch (e) {}

  try {
    const unsubProds = listenToFirebase('seller_products', (data) => {
      if (data && typeof data === 'object') {
        const fbList = Array.isArray(data) ? data.filter(Boolean) : Object.values(data).filter(Boolean);
        const existingMap = {};
        getAllSellerProductsLocal().forEach((p) => {
          if (p && p.id) existingMap[p.id] = p;
        });
        fbList.forEach((p) => {
          if (p && p.id) {
            existingMap[p.id] = mergeStoreEntryByTimestamp(existingMap[p.id], p, p.id, false);
          }
        });
        const mergedList = Object.values(existingMap).sort(
          (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
        saveAllSellerProductsLocal(mergedList);
        callback?.({ type: 'FIREBASE_PRODUCTS_SYNC' });
      }
    });
    if (typeof unsubProds === 'function') listeners.push(unsubProds);
  } catch (e) {}

  try {
    const socket = getSocket();
    if (socket) {
      const onProdUpd = (prod) => {
        if (!prod || !prod.id) return;
        const list = getAllSellerProductsLocal().filter((p) => p && p.id !== prod.id);
        list.unshift(prod);
        saveAllSellerProductsLocal(list);
        callback?.({ type: 'SOCKET_PRODUCT_UPDATED', product: prod });
      };
      const onProdDel = ({ id } = {}) => {
        if (!id) return;
        const list = getAllSellerProductsLocal().filter((p) => p && p.id !== id);
        saveAllSellerProductsLocal(list);
        callback?.({ type: 'SOCKET_PRODUCT_DELETED', productId: id });
      };
      const onStoreUpd = (store) => {
        if (!store || typeof store !== 'object') return;
        const storeKey = store.id || store.userId;
        if (!storeKey) return;
        upsertStoreLocal(store);
        callback?.({ type: 'SOCKET_STORE_UPDATED', store });
      };
      const onStoreDel = ({ id } = {}) => {
        if (!id) return;
        const stores = getAllStoresLocal();
        if (stores[id]) {
          delete stores[id];
          saveAllStoresLocal(stores);
          callback?.({ type: 'SOCKET_STORE_DELETED', storeId: id });
        }
      };
      socket.on('seller:product_updated', onProdUpd);
      socket.on('seller:product_deleted', onProdDel);
      socket.on('seller:store_updated', onStoreUpd);
      socket.on('seller:store_deleted', onStoreDel);
      listeners.push(() => {
        socket.off('seller:product_updated', onProdUpd);
        socket.off('seller:product_deleted', onProdDel);
        socket.off('seller:store_updated', onStoreUpd);
        socket.off('seller:store_deleted', onStoreDel);
      });
    }
  } catch (e) {}

  return () => {
    listeners.forEach((unsub) => unsub && unsub());
  };
}

/**
 * Ambil daftar pesanan masuk khusus seller dengan gabungan backend API + Firebase RTDB
 * agar sinkron di localhost maupun deployment Vercel.
 */
export async function fetchSellerIncomingOrdersMerged(sellerId, storeName = '') {
  const cleanId = String(sellerId || '').trim();
  const cleanStore = String(storeName || '').trim().toLowerCase();
  if (!cleanId && !cleanStore) return [];

  const matchedIds = new Set();
  if (cleanId) matchedIds.add(cleanId);
  try {
    const storesMap = getAllStoresLocal();
    Object.values(storesMap || {}).forEach((st) => {
      if (!st) return;
      if (cleanId && (st.id === cleanId || st.userId === cleanId || st.ownerEmail === cleanId)) {
        if (st.id) matchedIds.add(st.id);
        if (st.userId) matchedIds.add(st.userId);
      } else if (cleanStore && String(st.storeName || '').trim().toLowerCase() === cleanStore) {
        if (st.id) matchedIds.add(st.id);
      }
    });
  } catch {}

  const [sqlList, fbRaw] = await Promise.all([
    fetchSellerIncomingOrdersFromSql(cleanId, storeName).catch(() => null),
    readFromFirebase('transactions').catch(() => null)
  ]);

  const mergedMap = new Map();
  const pushIfOwned = (trx) => {
    if (!trx || !trx.id) return;
    const owned =
      (trx.sellerId && matchedIds.has(String(trx.sellerId).trim())) ||
      (cleanStore && String(trx.sellerStoreName || '').trim().toLowerCase() === cleanStore);
    if (!owned) return;
    const prev = mergedMap.get(trx.id);
    if (!prev) {
      mergedMap.set(trx.id, trx);
      return;
    }
    const prevTime = new Date(prev.updatedAt || prev.processedAt || prev.createdAt || 0).getTime() || 0;
    const nextTime = new Date(trx.updatedAt || trx.processedAt || trx.createdAt || 0).getTime() || 0;
    if (nextTime >= prevTime) {
      mergedMap.set(trx.id, { ...prev, ...trx });
    }
  };

  if (fbRaw && typeof fbRaw === 'object') {
    const fbArr = Array.isArray(fbRaw) ? fbRaw : Object.values(fbRaw);
    fbArr.forEach(pushIfOwned);
  }
  if (Array.isArray(sqlList)) {
    sqlList.forEach(pushIfOwned);
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

/**
 * Proses pesanan masuk seller (Instan / Manual / Joki / Tolak) lewat backend & sinkronkan ke Firebase + cache lokal.
 */
export async function processSellerOrderSynced(orderId, payload = {}) {
  const res = await processSellerOrderInSql(orderId, payload);
  if (!res?.success) return res;

  const updatedTrx = res.transaction || res.data;
  if (updatedTrx?.id) {
    const tasks = [updateInFirebase(`transactions/${updatedTrx.id}`, updatedTrx).catch(() => {})];
    const uKey = updatedTrx.userKey || updatedTrx.userId;
    if (uKey) {
      tasks.push(
        updateInFirebase(`user_transactions/${String(uKey).toLowerCase().trim()}/${updatedTrx.id}`, updatedTrx).catch(() => {})
      );
    }
    Promise.allSettled(tasks).catch(() => {});
  }

  if (res.updatedProduct?.id) {
    const nextProds = getAllSellerProductsLocal().filter((p) => p && p.id !== res.updatedProduct.id);
    nextProds.unshift(res.updatedProduct);
    saveAllSellerProductsLocal(nextProds);
    updateInFirebase(
      `seller_products/${res.updatedProduct.id}`,
      stripOversizedDataUris(res.updatedProduct, 8000)
    ).catch(() => {});
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('chaiz_trx_updated'));
  }

  return res;
}
