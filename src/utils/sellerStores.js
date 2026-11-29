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

const STORES_STORAGE_KEY = 'chaiz_user_stores';
const PRODUCTS_STORAGE_KEY = 'chaiz_seller_products';
const SYNC_CHANNEL_NAME = 'chaiz_seller_sync';

export const SELLER_CATEGORIES = [
  { id: 'game', label: 'Akun Game', icon: 'fa-solid fa-gamepad' },
  { id: 'streaming', label: 'Streaming VIP', icon: 'fa-solid fa-tv' },
  { id: 'ai', label: 'AI & Produktivitas', icon: 'fa-solid fa-brain' },
  { id: 'voucher', label: 'Voucher & Top Up', icon: 'fa-solid fa-ticket' },
  { id: 'other', label: 'Produk Digital Lain', icon: 'fa-solid fa-box-open' }
];

export const SELLER_TERMS_VERSION = '2026.1';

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

export function getSellerCategoryLabel(categoryId = 'game') {
  const found = SELLER_CATEGORIES.find((c) => c.id === categoryId);
  return found ? found.label : 'Produk Digital';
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
// LOCAL STORAGE HELPERS
// -------------------------------------------------------------
export function getAllStoresLocal() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveAllStoresLocal(storesMap) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORES_STORAGE_KEY, JSON.stringify(storesMap));
  } catch (e) {
    console.warn('Failed to save user stores locally:', e);
  }
}

export function getAllSellerProductsLocal() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PRODUCTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveAllSellerProductsLocal(productsList) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(productsList));
  } catch (e) {
    console.warn('Failed to save seller products locally:', e);
  }
}

// -------------------------------------------------------------
// VALIDATION & USER STORE MANAGEMENT
// -------------------------------------------------------------

const RESERVED_STORE_KEYWORDS = ['chaizstore official', 'official chaizstore', 'admin chaizstore', 'cs chaizstore'];

export function validateStoreRegistration({ storeName, phone, agreedTerms, ownerUserId = null }) {
  const cleanName = String(storeName || '').trim();
  if (cleanName.length < 3) {
    return { valid: false, message: 'Nama toko minimal harus 3 karakter!' };
  }
  if (cleanName.length > 32) {
    return { valid: false, message: 'Nama toko maksimal 32 karakter!' };
  }

  const lowerName = cleanName.toLowerCase();
  if (RESERVED_STORE_KEYWORDS.some((kw) => lowerName.includes(kw))) {
    return { valid: false, message: 'Nama toko tidak boleh menyerupai nama resmi Admin/ChaizStore Official!' };
  }

  const slug = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const existingStores = getAllStoresLocal();
  const duplicateStore = Object.values(existingStores).find(
    (st) => st && st.id !== ownerUserId && (st.slug === slug || String(st.storeName || '').trim().toLowerCase() === lowerName)
  );
  if (duplicateStore) {
    return { valid: false, message: `Nama toko "${cleanName}" sudah digunakan penjual lain. Silakan pilih nama lain!` };
  }

  const cleanPhone = String(phone || '').replace(/[^0-9+]/g, '').trim();
  const digits = cleanPhone.replace(/[^0-9]/g, '');
  if (digits.length < 8 || digits.length > 15) {
    return { valid: false, message: 'Nomor WhatsApp aktif wajib diisi (8-15 digit, contoh: 081234567890)!' };
  }

  if (!agreedTerms) {
    return { valid: false, message: 'Anda wajib membaca dan mencentang persetujuan Ketentuan Penjual ChaizStore!' };
  }

  return { valid: true, cleanName, cleanPhone, slug };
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
 * Ambil daftar semua toko penjual terdaftar lengkap dengan jumlah produk aktifnya
 */
export function getAllRegisteredStoresList() {
  const storesMap = getAllStoresLocal();
  const allProducts = getAllSellerProductsLocal();

  return Object.values(storesMap)
    .filter((st) => st && st.storeName && st.status !== 'suspended')
    .map((store) => {
      const storeProducts = allProducts.filter((p) => p && p.sellerId === store.id);
      const activeProducts = storeProducts.filter((p) => p.status === 'active' && (Number(p.stock) || 0) > 0);
      return {
        ...store,
        categoryLabel: store.categoryLabel || getSellerCategoryLabel(store.mainCategory || 'game'),
        totalProductsCount: storeProducts.length,
        activeProductsCount: activeProducts.length
      };
    })
    .sort((a, b) => {
      if ((a.status === 'open') !== (b.status === 'open')) return a.status === 'open' ? -1 : 1;
      if ((b.activeProductsCount || 0) !== (a.activeProductsCount || 0)) {
        return (b.activeProductsCount || 0) - (a.activeProductsCount || 0);
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
}

/**
 * Daftarkan / Buka Toko Baru untuk User (Daftar Mulai Jualan sesuai Ketentuan)
 */
export async function registerUserStore(userId, {
  storeName,
  slogan = '',
  phone = '',
  mainCategory = 'game',
  city = '',
  ownerName = '',
  ownerUsername = '',
  ownerEmail = '',
  avatar = '',
  agreedTerms = true
}) {
  if (!userId) throw new Error('User ID wajib ada untuk mendaftar toko!');

  const validation = validateStoreRegistration({
    storeName,
    phone,
    agreedTerms,
    ownerUserId: userId
  });
  if (!validation.valid) {
    throw new Error(validation.message);
  }

  const nowIso = new Date().toISOString();
  const newStore = {
    id: userId,
    storeName: validation.cleanName,
    slug: validation.slug,
    slogan: (slogan || 'Pusat Akun & Layanan Digital Terpercaya').trim(),
    phone: validation.cleanPhone,
    mainCategory: mainCategory || 'game',
    categoryLabel: getSellerCategoryLabel(mainCategory || 'game'),
    city: String(city || '').trim(),
    ownerName,
    ownerUsername: String(ownerUsername || '').replace(/^@+/, ''),
    ownerEmail,
    avatar: avatar || '',
    isVerified: true,
    agreedTermsAt: nowIso,
    termsVersion: SELLER_TERMS_VERSION,
    level: 'Super Seller',
    rating: 5.0,
    totalReviews: 0,
    totalSales: 0,
    status: 'open', // 'open' | 'closed' | 'suspended'
    createdAt: nowIso,
    updatedAt: nowIso
  };

  // Simpan ke Local Storage
  const stores = getAllStoresLocal();
  stores[userId] = newStore;
  saveAllStoresLocal(stores);

  // Broadcast ke tab lain
  syncChannel?.postMessage({
    type: 'STORE_UPDATED',
    store: newStore,
    userId
  });

  // Simpan ke Firebase Realtime Database
  try {
    await writeToFirebase(`user_stores/${userId}`, newStore);
  } catch (err) {
    console.warn('Failed to sync store to Firebase:', err);
  }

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

  try {
    await updateInFirebase(`user_stores/${userId}`, updated);
  } catch (err) {
    console.warn('Failed to update store in Firebase:', err);
  }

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
  return allProds.filter((p) => {
    if (!p || p.status !== 'active') return false;
    if (p.stock !== undefined && Number(p.stock) <= 0) return false;
    const ownerStore = storesMap[p.sellerId];
    if (ownerStore && (ownerStore.status === 'closed' || ownerStore.status === 'suspended')) {
      return false;
    }
    return true;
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
  category = 'game',
  categoryLabel = 'Akun Game',
  price = 10000,
  stock = 1,
  description = '',
  credentials = {
    accountUser: '',
    accountPass: '',
    accountNote: ''
  },
  badge = 'Garansi Aman',
  imageUrl = ''
}) {
  if (!userId) throw new Error('Seller ID wajib ada');
  const cleanName = (name || '').trim();
  if (!cleanName) throw new Error('Nama dagangan tidak boleh kosong');

  const productId = `dagangan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const newProduct = {
    id: productId,
    sellerId: userId,
    sellerStoreName: storeName || 'Toko Chaiz',
    sellerName: ownerName || 'Penjual',
    sellerEmail: ownerEmail || '',
    name: cleanName,
    category: category || 'game',
    categoryLabel: categoryLabel || getSellerCategoryLabel(category),
    price: Number(price) || 0,
    originalPrice: Math.round((Number(price) || 0) * 1.25),
    stock: Number(stock) || 1,
    description: (description || 'Akun legal siap pakai langsung bergaransi').trim(),
    credentials: {
      accountUser: credentials?.accountUser || '',
      accountPass: credentials?.accountPass || '',
      accountNote: credentials?.accountNote || ''
    },
    badge: badge || 'Garansi Toko',
    imageUrl: imageUrl || '',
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

  try {
    await writeToFirebase(`seller_products/${productId}`, newProduct);
  } catch (err) {
    console.warn('Failed to sync new product to Firebase:', err);
  }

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

  try {
    await updateInFirebase(`seller_products/${productId}`, partialData);
  } catch (err) {
    console.warn('Failed to update product in Firebase:', err);
  }

  return allProds[index];
}

/**
 * Hapus Dagangan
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

  try {
    await writeToFirebase(`seller_products/${productId}`, null);
  } catch (err) {
    console.warn('Failed to delete product from Firebase:', err);
  }

  return true;
}

/**
 * Toggle Status Aktif / Nonaktif Dagangan
 */
export async function toggleSellerProductStatus(productId) {
  const allProds = getAllSellerProductsLocal();
  const prod = allProds.find((p) => p.id === productId);
  if (!prod) return null;

  const nextStatus = prod.status === 'active' ? 'inactive' : 'active';
  return await updateSellerProduct(productId, { status: nextStatus });
}

// -------------------------------------------------------------
// CLOUD SYNC & REALTIME LISTENER
// -------------------------------------------------------------

/**
 * Sinkronisasi data Toko dan Produk Penjual dari Firebase Realtime Database
 */
export async function syncSellerStoresFromCloud() {
  try {
    const [cloudStoresRes, cloudProdsRes] = await Promise.all([
      readFromFirebase('user_stores').catch(() => null),
      readFromFirebase('seller_products').catch(() => null)
    ]);

    if (cloudStoresRes && typeof cloudStoresRes === 'object') {
      const localStores = getAllStoresLocal();
      const mergedStores = { ...localStores, ...cloudStoresRes };
      saveAllStoresLocal(mergedStores);
    }

    if (cloudProdsRes && typeof cloudProdsRes === 'object') {
      const list = Array.isArray(cloudProdsRes)
        ? cloudProdsRes.filter(Boolean)
        : Object.values(cloudProdsRes).filter(Boolean);
      saveAllSellerProductsLocal(list);
    }
  } catch (e) {
    console.warn('Failed to sync seller stores from cloud:', e);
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
        saveAllStoresLocal({ ...local, ...data });
        callback?.({ type: 'FIREBASE_STORE_SYNC' });
      }
    });
    if (typeof unsubStores === 'function') listeners.push(unsubStores);
  } catch (e) {}

  try {
    const unsubProds = listenToFirebase('seller_products', (data) => {
      if (data && typeof data === 'object') {
        const list = Array.isArray(data) ? data.filter(Boolean) : Object.values(data).filter(Boolean);
        saveAllSellerProductsLocal(list);
        callback?.({ type: 'FIREBASE_PRODUCTS_SYNC' });
      }
    });
    if (typeof unsubProds === 'function') listeners.push(unsubProds);
  } catch (e) {}

  return () => {
    listeners.forEach((unsub) => unsub && unsub());
  };
}
