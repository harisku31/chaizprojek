/**
 * ChaizStore 2-Class Rating & Financial Cashflow Analytics Engine
 * - Class 1: Google Maps / Play Store 1-5 star breakdown on Seller Profile
 * - Class 2: Per-product star ratings (good & bad) automatically aggregated into Seller Profile
 * - Cashflow Chart: Pemasukan, Pengeluaran, dan Pencairan Uang
 */

import { readFromFirebase, writeToFirebase, listenToFirebase } from './firebase.js';
import { fetchAllProductRatingsFromSql, saveProductRatingInSql } from './sqlApi.js';
import { getSocket } from './socketClient.js';
import { recordUserActivity } from './userTracker.js';

const PRODUCT_RATINGS_STORAGE_KEY = 'chaiz_product_ratings';
const SYNC_CHANNEL_NAME = 'chaiz_product_ratings_sync';
const FIREBASE_PATH_RATINGS = 'product_ratings';

let memoryRatingsCache = null;
let syncChannel = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  }
} catch {}

export function getProductRatingsLocal() {
  try {
    let parsed = [];
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PRODUCT_RATINGS_STORAGE_KEY);
      parsed = raw ? JSON.parse(raw) : [];
    }
    if (Array.isArray(memoryRatingsCache)) {
      const map = new Map();
      (Array.isArray(parsed) ? parsed : []).forEach((r) => r?.id && map.set(r.id, r));
      memoryRatingsCache.forEach((r) => r?.id && map.set(r.id, r));
      return Array.from(map.values()).sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
    }
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return Array.isArray(memoryRatingsCache) ? memoryRatingsCache : [];
  }
}

export function saveProductRatingsLocal(list) {
  const safeList = Array.isArray(list) ? list : [];
  memoryRatingsCache = safeList;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PRODUCT_RATINGS_STORAGE_KEY, JSON.stringify(safeList.slice(0, 600)));
    }
  } catch {}
}

export function upsertProductRatingLocal(entry) {
  if (!entry || !entry.id) return;
  const current = getProductRatingsLocal();
  const next = [entry, ...current.filter((r) => r.id !== entry.id)];
  saveProductRatingsLocal(next);
}

export async function syncProductRatingsFromCloud() {
  try {
    const [sqlList, fbObj] = await Promise.all([
      fetchAllProductRatingsFromSql().catch(() => null),
      readFromFirebase(FIREBASE_PATH_RATINGS).catch(() => null)
    ]);

    const map = new Map();
    getProductRatingsLocal().forEach((r) => r?.id && map.set(r.id, r));

    if (fbObj && typeof fbObj === 'object') {
      const arr = Array.isArray(fbObj) ? fbObj.filter(Boolean) : Object.values(fbObj).filter(Boolean);
      arr.forEach((r) => {
        if (r?.id && r?.productId) map.set(r.id, r);
      });
    }

    if (Array.isArray(sqlList)) {
      sqlList.forEach((r) => {
        if (r?.id && r?.productId) map.set(r.id, r);
      });
    }

    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    saveProductRatingsLocal(merged);
    return merged;
  } catch {
    return getProductRatingsLocal();
  }
}

export function listenToProductRatings(callback) {
  if (typeof window === 'undefined') return () => {};
  const listeners = [];

  if (syncChannel) {
    const onMsg = (ev) => {
      if (ev.data?.type === 'RATING_UPDATED') {
        if (ev.data.rating) upsertProductRatingLocal(ev.data.rating);
        callback?.();
      }
    };
    syncChannel.addEventListener('message', onMsg);
    listeners.push(() => syncChannel.removeEventListener('message', onMsg));
  }

  const onStorage = (ev) => {
    if (ev.key === PRODUCT_RATINGS_STORAGE_KEY || ev.key === 'chaiz_transactions') {
      callback?.();
    }
  };
  window.addEventListener('storage', onStorage);
  listeners.push(() => window.removeEventListener('storage', onStorage));

  const onCustom = () => callback?.();
  window.addEventListener('chaiz_product_rating_updated', onCustom);
  listeners.push(() => window.removeEventListener('chaiz_product_rating_updated', onCustom));

  try {
    const socket = getSocket();
    if (socket) {
      const onSock = (rating) => {
        if (rating?.id) upsertProductRatingLocal(rating);
        callback?.(rating);
      };
      socket.on('product_rating:updated', onSock);
      listeners.push(() => socket.off('product_rating:updated', onSock));
    }
  } catch {}

  try {
    const unsubFb = listenToFirebase(FIREBASE_PATH_RATINGS, (data) => {
      if (data && typeof data === 'object') {
        const arr = Array.isArray(data) ? data.filter(Boolean) : Object.values(data).filter(Boolean);
        arr.forEach((r) => r?.id && upsertProductRatingLocal(r));
        callback?.();
      }
    });
    if (typeof unsubFb === 'function') listeners.push(unsubFb);
  } catch {}

  return () => listeners.forEach((fn) => fn?.());
}

/**
 * Simpan rating produk (1..5 bintang) ke SQLite, Firebase, LocalStorage & Socket
 */
export async function submitProductRating({
  productId,
  productName = 'Produk ChaizStore',
  sellerId = null,
  sellerStoreName = null,
  orderId = null,
  user = null,
  stars = 5,
  comment = ''
}) {
  if (!productId) throw new Error('Produk wajib dipilih.');
  const numStars = Math.max(1, Math.min(5, Math.round(Number(stars) || 5)));
  const cleanComment = String(comment || '').trim() || (numStars >= 4 ? 'Produk bagus & sesuai!' : 'Perlu ditingkatkan.');
  const nowIso = new Date().toISOString();
  const id = orderId ? `pr_order_${orderId}` : `pr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const cleanHandle = user?.username ? `@${String(user.username).trim().replace(/^@+/, '')}` : '';
  const displayReviewerName = cleanHandle || user?.name || 'Pembeli ChaizStore';
  const entry = {
    id,
    productId: String(productId),
    productName,
    sellerId: sellerId || null,
    sellerStoreName: sellerStoreName || null,
    orderId: orderId || null,
    userId: user?.id || null,
    userName: displayReviewerName,
    userEmail: user?.email ? String(user.email).toLowerCase().trim() : null,
    stars: numStars,
    comment: cleanComment,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  upsertProductRatingLocal(entry);
  syncChannel?.postMessage({ type: 'RATING_UPDATED', rating: entry });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('chaiz_product_rating_updated', { detail: entry }));
  }

  await Promise.allSettled([
    writeToFirebase(`${FIREBASE_PATH_RATINGS}/${id}`, entry).catch(() => null),
    saveProductRatingInSql(entry).catch(() => null)
  ]);

  try {
    if (user) {
      recordUserActivity(user, 'RATE_PRODUCT', `Memberi ${numStars} bintang untuk ${productName}`);
    }
  } catch {}

  return entry;
}

/**
 * Gabungkan rating langsung produk & rating pesanan yang sudah selesai tanpa duplikasi
 */
export function getAllCombinedRatingEntries(extraTransactions = null) {
  const directRatings = getProductRatingsLocal();
  const byKey = new Map();

  directRatings.forEach((r) => {
    if (!r || !r.productId) return;
    const dedupeKey = r.orderId ? `order:${r.orderId}` : r.id;
    byKey.set(dedupeKey, {
      ...r,
      stars: Math.max(1, Math.min(5, Math.round(Number(r.stars) || 5)))
    });
  });

  let trxList = Array.isArray(extraTransactions) ? extraTransactions : [];
  if (!Array.isArray(extraTransactions) && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem('chaiz_transactions');
      trxList = raw ? JSON.parse(raw) : [];
    } catch {
      trxList = [];
    }
  }

  trxList.forEach((trx) => {
    if (!trx || !trx.rating || typeof trx.rating !== 'object') return;
    const stars = Math.max(1, Math.min(5, Math.round(Number(trx.rating.stars) || 5)));
    const key = `order:${trx.id}`;
    if (!byKey.has(key)) {
      const trxHandle = trx.customerUsername ? `@${String(trx.customerUsername).trim().replace(/^@+/, '')}` : '';
      byKey.set(key, {
        id: key,
        productId: String(trx.productId || trx.productName || trx.id),
        productName: trx.productName || 'Pesanan Produk',
        sellerId: trx.sellerId || null,
        sellerStoreName: trx.sellerStoreName || null,
        orderId: trx.id,
        userId: trx.userId || null,
        userName: trxHandle || trx.customerName || 'Pelanggan ChaizStore',
        userEmail: trx.userEmail || trx.customerEmail || null,
        stars,
        comment: trx.rating.comment || '',
        createdAt: trx.rating.ratedAt || trx.createdAt
      });
    }
  });

  return Array.from(byKey.values()).sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

export function buildDistributionStats(reviews = []) {
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  let goodCount = 0;
  let neutralCount = 0;
  let badCount = 0;

  reviews.forEach((r) => {
    const s = Math.max(1, Math.min(5, Math.round(Number(r?.stars) || 5)));
    distribution[s] += 1;
    sum += s;
    if (s >= 4) goodCount += 1;
    else if (s === 3) neutralCount += 1;
    else badCount += 1;
  });

  const totalReviews = reviews.length;
  const average = totalReviews > 0 ? Math.round((sum / totalReviews) * 10) / 10 : 0;
  const bars = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: distribution[star],
    percent: totalReviews > 0 ? Math.round((distribution[star] / totalReviews) * 100) : 0
  }));

  return {
    average,
    totalReviews,
    distribution,
    bars,
    goodCount,
    neutralCount,
    badCount
  };
}

/**
 * Kelas 2: Ringkasan Bintang Per Produk (baik bagus 4-5★ maupun jelek 1-2★)
 */
export function getProductRatingSummary(productId, allEntries = null) {
  if (!productId) {
    return {
      ...buildDistributionStats([]),
      reviews: [],
      sentimentLabel: 'Belum Dinilai'
    };
  }
  const entries = allEntries || getAllCombinedRatingEntries();
  const matched = entries.filter((r) => String(r.productId) === String(productId));
  const stats = buildDistributionStats(matched);
  let sentimentLabel = 'Belum Ada Ulasan';
  if (stats.totalReviews > 0) {
    if (stats.average >= 4.2) sentimentLabel = 'Sangat Bagus';
    else if (stats.average >= 3.5) sentimentLabel = 'Bagus';
    else if (stats.average >= 2.5) sentimentLabel = 'Cukup';
    else sentimentLabel = 'Rating Buruk';
  }
  return {
    ...stats,
    reviews: matched,
    sentimentLabel
  };
}

/**
 * Kelas 1 + Kelas 2: Agregasi seluruh bintang produk (jelek & bagus) ke Rating Profil Seller
 */
export function getSellerProfileRatingSummary(sellerId, { sellerProducts = [], store = null, allEntries = null } = {}) {
  const entries = allEntries || getAllCombinedRatingEntries();
  const productIdsSet = new Set((sellerProducts || []).map((p) => String(p?.id || '')).filter(Boolean));
  const sellerStoreNameLower = String(store?.storeName || '').toLowerCase().trim();

  const sellerReviews = entries.filter((r) => {
    if (sellerId && r.sellerId && String(r.sellerId) === String(sellerId)) return true;
    if (r.productId && productIdsSet.has(String(r.productId))) return true;
    if (sellerStoreNameLower && r.sellerStoreName && r.sellerStoreName.toLowerCase().trim() === sellerStoreNameLower) {
      return true;
    }
    return false;
  });

  const profileStats = buildDistributionStats(sellerReviews);

  // Petakan setiap produk milik seller agar SEMUA produk punya bintang & terhitung ke profil
  const productMap = new Map();
  (sellerProducts || []).forEach((p) => {
    if (p?.id) {
      productMap.set(String(p.id), {
        productId: String(p.id),
        productName: p.name || 'Produk Toko',
        price: Number(p.price) || 0,
        status: p.status || 'active',
        reviews: []
      });
    }
  });

  sellerReviews.forEach((r) => {
    const pid = String(r.productId || 'misc');
    if (!productMap.has(pid)) {
      productMap.set(pid, {
        productId: pid,
        productName: r.productName || 'Produk Toko',
        price: 0,
        status: 'active',
        reviews: []
      });
    }
    productMap.get(pid).reviews.push(r);
  });

  const perProductRatings = Array.from(productMap.values()).map((item) => {
    const stats = buildDistributionStats(item.reviews);
    let badgeText = 'Belum Ada Bintang';
    let tone = 'neutral';
    if (stats.totalReviews > 0) {
      if (stats.average >= 4.0) {
        badgeText = 'Produk Bagus';
        tone = 'good';
      } else if (stats.average >= 3.0) {
        badgeText = 'Cukup Baik';
        tone = 'mid';
      } else {
        badgeText = 'Perlu Perbaikan';
        tone = 'bad';
      }
    }
    return {
      productId: item.productId,
      productName: item.productName,
      price: item.price,
      status: item.status,
      ...stats,
      badgeText,
      tone,
      recentReviews: item.reviews.slice(0, 4)
    };
  });

  perProductRatings.sort((a, b) => {
    if ((b.totalReviews > 0) !== (a.totalReviews > 0)) return b.totalReviews > 0 ? 1 : -1;
    return b.average - a.average;
  });

  return {
    profile: profileStats,
    perProductRatings,
    recentReviews: sellerReviews.slice(0, 12)
  };
}

/**
 * Bangun data grafik keuangan Profil: Pemasukan Uang, Pengeluaran Uang, & Pencairan Uang
 */
export function buildProfileFinanceChartData({
  deposits = [],
  orders = [],
  withdrawals = [],
  sellerSalesOrders = [],
  period = '7d' // '7d' | '30d' | 'all'
} = {}) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const cutoffMs =
    period === '7d'
      ? todayStart - 6 * 86400000
      : period === '30d'
      ? todayStart - 29 * 86400000
      : 0;

  let salaryIncome = 0;
  let topupIncome = 0;
  let salesIncome = 0;
  let totalExpense = 0;
  let approvedWithdrawal = 0;
  let pendingWithdrawal = 0;

  const events = [];

  const settledOrderIds = new Set();

  (Array.isArray(deposits) ? deposits : []).forEach((dep) => {
    if (!dep || dep.status !== 'approved') return;
    const ms = new Date(dep.approvedAt || dep.createdAt || 0).getTime();
    if (!ms || (cutoffMs && ms < cutoffMs)) return;
    const amt = Number(dep.creditedAmount || dep.amount) || 0;
    if (amt <= 0) return;
    const isSaleCredit =
      dep.depositType === 'seller_sale' ||
      dep.gateway === 'auto_qris_sale' ||
      dep.gateway === 'seller_sale_settled';
    if (isSaleCredit) {
      salesIncome += amt;
      if (dep.paymentId) settledOrderIds.add(String(dep.paymentId));
      if (dep.id && String(dep.id).startsWith('SALE-')) settledOrderIds.add(String(dep.id).slice(5));
      events.push({ ms, type: 'income', amount: amt });
      return;
    }
    const isSalary =
      dep.depositType === 'seller_salary' ||
      dep.gateway === 'seller_salary' ||
      dep.paymentMethod === 'Gaji Seller Toko';
    if (isSalary) salaryIncome += amt;
    else topupIncome += amt;
    events.push({ ms, type: 'income', amount: amt });
  });

  (Array.isArray(sellerSalesOrders) ? sellerSalesOrders : []).forEach((trx) => {
    if (!trx || trx.status !== 'completed') return;
    if (trx.sellerSettled || settledOrderIds.has(String(trx.id))) return;
    const ms = new Date(trx.processedAt || trx.createdAt || 0).getTime();
    if (!ms || (cutoffMs && ms < cutoffMs)) return;
    const amt = Number(trx.sellerPayoutAmount || trx.total || trx.price) || 0;
    if (amt <= 0) return;
    salesIncome += amt;
    events.push({ ms, type: 'income', amount: amt });
  });

  (Array.isArray(orders) ? orders : []).forEach((trx) => {
    if (!trx || trx.status === 'rejected') return;
    const ms = new Date(trx.createdAt || 0).getTime();
    if (!ms || (cutoffMs && ms < cutoffMs)) return;
    const amt = Number(trx.total || trx.totalPrice || trx.price) || 0;
    if (amt <= 0) return;
    totalExpense += amt;
    events.push({ ms, type: 'expense', amount: amt });
  });

  (Array.isArray(withdrawals) ? withdrawals : []).forEach((wd) => {
    if (!wd || wd.status === 'rejected') return;
    const ms = new Date(wd.processedAt || wd.createdAt || 0).getTime();
    if (!ms || (cutoffMs && ms < cutoffMs)) return;
    const amt = Number(wd.amount) || 0;
    if (amt <= 0) return;
    if (wd.status === 'approved') approvedWithdrawal += amt;
    else if (wd.status === 'pending') pendingWithdrawal += amt;
    events.push({ ms, type: 'withdrawal', amount: amt });
  });

  const buckets = [];
  if (period === '7d') {
    for (let i = 6; i >= 0; i -= 1) {
      const start = todayStart - i * 86400000;
      const end = start + 86400000;
      const dt = new Date(start);
      buckets.push({
        label: dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
        fullLabel: dt.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }),
        start,
        end,
        income: 0,
        expense: 0,
        withdrawal: 0
      });
    }
  } else if (period === '30d') {
    // 6 segmen masing-masing 5 hari agar rapi dibaca di desktop maupun HP
    for (let i = 5; i >= 0; i -= 1) {
      const end = todayStart + 86400000 - i * 5 * 86400000;
      const start = end - 5 * 86400000;
      const sDt = new Date(start);
      const eDt = new Date(end - 86400000);
      buckets.push({
        label: `${sDt.getDate()}-${eDt.getDate()} ${eDt.toLocaleDateString('id-ID', { month: 'short' })}`,
        fullLabel: `${sDt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} – ${eDt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}`,
        start,
        end,
        income: 0,
        expense: 0,
        withdrawal: 0
      });
    }
  } else {
    // 6 bulan terakhir (all time ringkas)
    for (let i = 5; i >= 0; i -= 1) {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const nextMonth = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      buckets.push({
        label: monthDate.toLocaleDateString('id-ID', { month: 'short' }),
        fullLabel: monthDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
        start: monthDate.getTime(),
        end: nextMonth.getTime(),
        income: 0,
        expense: 0,
        withdrawal: 0
      });
    }
  }

  events.forEach((ev) => {
    const b = buckets.find((bk) => ev.ms >= bk.start && ev.ms < bk.end);
    if (b) {
      b[ev.type] += ev.amount;
    }
  });

  const maxBarValue = Math.max(
    1000,
    ...buckets.flatMap((b) => [b.income, b.expense, b.withdrawal])
  );

  return {
    totals: {
      income: salaryIncome + topupIncome + salesIncome,
      salaryIncome,
      topupIncome,
      salesIncome,
      expense: totalExpense,
      withdrawal: approvedWithdrawal + pendingWithdrawal,
      approvedWithdrawal,
      pendingWithdrawal
    },
    buckets,
    maxBarValue
  };
}
