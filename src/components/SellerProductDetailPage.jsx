import React, { useEffect, useMemo, useState } from 'react';
import ProductThumbnailImg from './ProductThumbnailImg';
import RatingModal from './RatingModal';
import { formatRupiah } from '../utils/format';
import { formatMarketplaceSellerProducts } from '../utils/marketplaceSearch';
import {
  getAllActiveMarketplaceProducts,
  getAllSellerProductsLocal,
  getAllStoresLocal,
  getSellerProcessBadgeInfo,
  isValidPhotoUrl,
  listenToSellerUpdates,
  syncSellerStoresFromCloud
} from '../utils/sellerStores';
import {
  getAllCombinedRatingEntries,
  getProductRatingSummary,
  listenToProductRatings,
  syncProductRatingsFromCloud
} from '../utils/sellerRatings';
import { getUserTransactions, isOrderOwnedByUser } from '../utils/transactions';
import { getChatPortalUrl } from '../utils/directChats';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from '../data/config';

/**
 * Halaman Khusus Detail Produk Seller (Terpisah & Berbeda dari Modal/Halaman Produk Admin Resmi)
 * Urutan Vertikal:
 *  1. Foto Produk (Paling Atas)
 *  2. Judul Produk
 *  3. Harga Produk & Ringkasan Rating
 *  4. Deskripsi Produk & Garansi
 *  5. Akun Toko Penjual (Chat & Info Toko)
 *  6. Pembayaran & Tombol Beli Langsung (Tanpa Voucher)
 *  7. Rating Bintang 1-5 & Komentar Pembeli (Realtime & Permanen / Tidak Dihapus)
 */
export default function SellerProductDetailPage({
  productId = '',
  initialProduct = null,
  authUser = null,
  onBack,
  onAddToCart,
  onProceedCheckout,
  onOpenLogin,
  onShowToast,
  isPurchaseClosed = false
}) {
  const [sellerTick, setSellerTick] = useState(0);
  const [ratingsTick, setRatingsTick] = useState(0);
  const [qty, setQty] = useState(1);
  const [trxToRate, setTrxToRate] = useState(null);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);

  useEffect(() => {
    setQty(1);
    setLogoLoadFailed(false);
  }, [productId, initialProduct?.id]);

  useEffect(() => {
    const bumpSeller = () => setSellerTick((t) => t + 1);
    const bumpRatings = () => setRatingsTick((t) => t + 1);

    syncSellerStoresFromCloud().then(bumpSeller).catch(() => {});
    syncProductRatingsFromCloud().then(bumpRatings).catch(() => {});

    const unsubSeller = listenToSellerUpdates(bumpSeller);
    const unsubRatings = listenToProductRatings(bumpRatings);
    const handleTrxEvent = () => bumpRatings();
    window.addEventListener('chaiz_trx_updated', handleTrxEvent);
    window.addEventListener('storage', bumpRatings);

    return () => {
      unsubSeller?.();
      unsubRatings?.();
      window.removeEventListener('chaiz_trx_updated', handleTrxEvent);
      window.removeEventListener('storage', bumpRatings);
    };
  }, []);

  const allCombinedRatings = useMemo(() => {
    void ratingsTick;
    return getAllCombinedRatingEntries();
  }, [ratingsTick]);

  const productState = useMemo(() => {
    void sellerTick;
    const allRaw = getAllSellerProductsLocal();
    const targetId = String(productId || initialProduct?.id || '').trim();
    const rawMatch = targetId ? allRaw.find((p) => p && String(p.id) === targetId) : null;
    const activeRaw = getAllActiveMarketplaceProducts();
    const formattedActive = formatMarketplaceSellerProducts(activeRaw, allCombinedRatings, getProductRatingSummary);
    const liveActive = targetId ? formattedActive.find((p) => String(p.id) === targetId) : null;

    if (liveActive) {
      return { product: liveActive, rawStatus: 'active', moderationNote: '', wasDeleted: false };
    }

    if (rawMatch) {
      const formattedRaw = formatMarketplaceSellerProducts(
        [{ ...rawMatch, status: 'active' }],
        allCombinedRatings,
        getProductRatingSummary
      )[0];
      return {
        product: formattedRaw || initialProduct || null,
        rawStatus: rawMatch.status || 'inactive',
        moderationNote: rawMatch.moderationNote || '',
        wasDeleted: false
      };
    }

    if (initialProduct && allRaw.length === 0) {
      return {
        product: {
          ...initialProduct,
          ratingSummary: getProductRatingSummary(initialProduct.id, allCombinedRatings)
        },
        rawStatus: initialProduct.status || 'active',
        moderationNote: '',
        wasDeleted: false
      };
    }

    return { product: null, rawStatus: 'deleted', moderationNote: '', wasDeleted: true };
  }, [productId, initialProduct, sellerTick, allCombinedRatings]);

  const product = productState.product;
  const rawProductStatus = productState.rawStatus;
  const productModerationNote = productState.moderationNote;

  const sellerStoreMeta = useMemo(() => {
    void sellerTick;
    if (!product?.sellerId) return null;
    try {
      const storesMap = getAllStoresLocal();
      return storesMap[product.sellerId] || null;
    } catch {
      return null;
    }
  }, [product?.sellerId, sellerTick]);

  // Cek apakah pembeli yang login memiliki pesanan produk ini yang siap diberi rating
  const unratedEligibleOrder = useMemo(() => {
    void ratingsTick;
    if (!authUser || !product?.id) return null;
    try {
      const orders = (getUserTransactions(authUser) || []).filter((t) => isOrderOwnedByUser(t, authUser));
      return (
        orders.find((t) => {
          if (!t || String(t.productId || '') !== String(product.id)) return false;
          if (t.status === 'rejected') return false;
          const isPaidOrDone =
            t.status === 'completed' ||
            Boolean(t.isGatewayPaid) ||
            String(t.paymentStatus || '').toLowerCase().includes('lunas');
          if (!isPaidOrDone) return false;
          const alreadyRated =
            Boolean(t.rating) ||
            allCombinedRatings.some((r) => r.orderId && String(r.orderId) === String(t.id));
          return !alreadyRated;
        }) || null
      );
    } catch {
      return null;
    }
  }, [authUser, product?.id, allCombinedRatings, ratingsTick]);

  if (!product) {
    return (
      <section className="seller-detail-page" id="produk-seller">
        <div className="container">
          <div className="itemku-empty-state" style={{ marginTop: '24px' }}>
            <div className="empty-state-icon">
              <i className="fa-solid fa-store-slash"></i>
            </div>
            <h3>Produk Seller Tidak Ditemukan</h3>
            <p>Produk mungkin sedang nonaktif atau sudah habis terjual oleh toko seller.</p>
            <button type="button" className="btn-itemku-primary" onClick={onBack}>
              <i className="fa-solid fa-arrow-left"></i> Kembali ke Katalog
            </button>
          </div>
        </div>
      </section>
    );
  }

  const ratingSummary = product.ratingSummary || getProductRatingSummary(product.id, allCombinedRatings);
  const reviewsList = Array.isArray(ratingSummary?.reviews) ? ratingSummary.reviews : [];
  const procInfo = getSellerProcessBadgeInfo(product.category, product.deliveryMode);
  const unitPrice = Number(product.currentPrice || product.durations?.[0]?.price || 0);
  const maxStock = Math.max(0, Number(product.stock) || 0);
  const isOutOfStock = maxStock <= 0;
  const isStorePaused = Boolean(sellerStoreMeta && sellerStoreMeta.status !== 'open');
  const isModerationHold = rawProductStatus === 'blocked' || rawProductStatus === 'under_review' || rawProductStatus === 'inactive' || isStorePaused;
  const isBuyDisabled = isOutOfStock || isModerationHold;
  const safeQty = isOutOfStock ? 1 : Math.min(Math.max(1, qty), maxStock);
  const productSubtotal = unitPrice * safeQty;

  const isBlueVerified =
    Boolean(product.isBlueVerified) ||
    String(product.sellerVerifiedBadge || '').toLowerCase() === 'blue' ||
    Boolean(sellerStoreMeta?.isOfficialVerified);

  const storeLogoUrl = isValidPhotoUrl(sellerStoreMeta?.avatar)
    ? sellerStoreMeta.avatar
    : isValidPhotoUrl(product.sellerAvatar)
    ? product.sellerAvatar
    : '';

  const chatTokoUrl = getChatPortalUrl({
    seller: product.sellerId || '',
    store: product.sellerStoreName || sellerStoreMeta?.storeName || 'Toko Seller',
    product: product.name || ''
  });

  const handleAddToCartClick = () => {
    if (isPurchaseClosed) {
      notifyPurchaseClosed(onShowToast);
      return;
    }
    if (isModerationHold) {
      onShowToast?.('Produk ini sedang diblokir sementara atau ditinjau Admin.', 'fa-shield-halved text-warning');
      return;
    }
    if (isOutOfStock) return;
    const baseItem = {
      id: Date.now(),
      productId: product.id,
      sellerId: product.sellerId || null,
      sellerStoreName: product.sellerStoreName || 'Toko Seller',
      isSellerProduct: true,
      productName: product.name,
      durationName: `${product.categoryLabel || 'Produk Seller'} • ${procInfo.label}`,
      viaType: procInfo.label,
      price: unitPrice,
      originalPrice: unitPrice
    };
    for (let i = 0; i < safeQty; i++) {
      onAddToCart?.({ ...baseItem, id: Date.now() + i });
    }
  };

  const handleBuyNowClick = () => {
    if (isPurchaseClosed) {
      notifyPurchaseClosed(onShowToast);
      return;
    }
    if (isModerationHold) {
      onShowToast?.('Produk ini sedang diblokir sementara atau ditinjau Admin.', 'fa-shield-halved text-warning');
      return;
    }
    if (isOutOfStock) return;
    onProceedCheckout?.({
      productId: product.id,
      sellerId: product.sellerId || null,
      sellerStoreName: product.sellerStoreName || 'Toko Seller',
      isSellerProduct: true,
      name: product.name,
      duration: `${product.categoryLabel || 'Produk Seller'} • ${procInfo.label}`,
      via: procInfo.label,
      price: unitPrice,
      qty: safeQty,
      total: unitPrice * safeQty
    });
  };

  return (
    <section className="seller-detail-page" id="produk-seller">
      <div className="container seller-detail-container">
        {/* Top Bar Navigasi Khusus Produk Seller */}
        <div className="seller-detail-topbar">
          <button type="button" className="btn-seller-detail-back" onClick={onBack}>
            <i className="fa-solid fa-arrow-left"></i>
            <span>Kembali</span>
          </button>
          <div className="seller-detail-topbar-right">
            <span className="seller-detail-domain-badge">
              <i className="fa-solid fa-shop"></i> HALAMAN PRODUK SELLER
            </span>
            {product.sellerId && (
              <a href={chatTokoUrl} className="btn-seller-detail-chat-top">
                <i className="fa-solid fa-comments"></i>
                <span>Chat Toko</span>
              </a>
            )}
          </div>
        </div>

        {/* URUTAN 1 (PALING ATAS): FOTO PRODUK */}
        <div className="seller-detail-section-card seller-detail-photo-card">
          <div className="seller-detail-photo-stage">
            <ProductThumbnailImg
              image={product.image}
              driveFileId={product.driveFileId}
              alt={product.name}
              className="seller-detail-hero-img"
              fallback={
                <div className="seller-detail-photo-fallback">
                  <i className={product.icon || 'fa-solid fa-store'}></i>
                  <span>{product.name}</span>
                </div>
              }
            />
            <div className="seller-detail-photo-badges">
              <span className={`spd-pill ${procInfo.mode === 'instant' ? 'is-instant' : procInfo.mode === 'joki_chat' ? 'is-joki' : 'is-manual'}`}>
                <i className={procInfo.icon}></i> {procInfo.label}
              </span>
              <span className="spd-pill is-cat">
                {(product.categoryLabel || product.category || 'PRODUK SELLER').toUpperCase()}
              </span>
            </div>
            <span className={`spd-stock-pill ${isOutOfStock ? 'is-empty' : 'is-ready'}`}>
              {isOutOfStock ? 'Stok Habis' : `Stok Siap: ${maxStock}`}
            </span>
          </div>
        </div>

        {/* URUTAN 2 (DI BAWAH FOTO): JUDUL -> HARGA -> DESKRIPSI -> AKUN PENJUAL */}
        <div className="seller-detail-section-card seller-detail-desc-card">
          <div className="spd-header-block">
            <div className="spd-title-wrap">
              <h1 className="spd-product-title">{product.name}</h1>
              <div className="spd-price-rating-row">
                <strong className="spd-main-price">{formatRupiah(unitPrice)}</strong>
                {product.oldPrice && product.oldPrice > unitPrice && (
                  <span className="spd-old-price">{formatRupiah(product.oldPrice)}</span>
                )}
                <a href="#seller-reviews-section" className="spd-rating-anchor">
                  <i className="fa-solid fa-star text-warning"></i>
                  <strong>{ratingSummary.totalReviews > 0 ? ratingSummary.average.toFixed(1) : 'Baru'}</strong>
                  <span>({ratingSummary.totalReviews} Ulasan)</span>
                </a>
              </div>
            </div>
          </div>

          <div className="spd-section-divider" />

          <div className="spd-description-body">
            <h2 className="spd-section-heading spd-desc-label">
              <i className="fa-solid fa-align-left text-orange"></i> Deskripsi Produk
            </h2>
            <p className="spd-description-paragraph">
              {product.description || 'Produk digital resmi dari toko seller terverifikasi ChaizStore.'}
            </p>
            {product.jokiNote && (
              <div className="spd-joki-note">
                <i className="fa-solid fa-gamepad"></i>
                <span>
                  <strong>Catatan Joki Seller:</strong> {product.jokiNote}
                </span>
              </div>
            )}
            <ul className="spd-features-list">
              {(Array.isArray(product.features) ? product.features : []).map((feat, idx) => (
                <li key={idx}>
                  <i className="fa-solid fa-circle-check text-success"></i>
                  <span>{feat}</span>
                </li>
              ))}
              <li>
                <i className="fa-solid fa-shield-halved text-cyan"></i>
                <span>
                  {sellerStoreMeta?.warrantyPolicy || 'Dilindungi sistem transaksi aman ChaizStore.'}
                </span>
              </li>
            </ul>
          </div>

          <div className="spd-section-divider" />

          {/* URUTAN 5 (DI BAWAH DESKRIPSI): AKUN TOKO PENJUAL */}
          <div className="spd-store-account-block">
            <h2 className="spd-section-heading spd-desc-label">
              <i className="fa-solid fa-store text-orange"></i> Akun Penjual
            </h2>
            <div className="spd-store-info-chip">
              <div className="spd-store-avatar">
                {storeLogoUrl && !logoLoadFailed ? (
                  <img
                    src={storeLogoUrl}
                    alt={product.sellerStoreName || 'Logo Toko'}
                    className="spd-store-avatar-img"
                    referrerPolicy="no-referrer"
                    onError={() => setLogoLoadFailed(true)}
                  />
                ) : (
                  (product.sellerStoreName || 'S').trim().charAt(0).toUpperCase()
                )}
              </div>
              <div className="spd-store-meta">
                <div className="spd-store-name-line">
                  <strong>{product.sellerStoreName || 'Toko Seller ChaizStore'}</strong>
                  <i
                    className={`fa-solid fa-circle-check verified-check-icon ${isBlueVerified ? 'is-blue' : 'is-green'}`}
                    title={isBlueVerified ? 'Seller Terverifikasi Admin (Biru)' : 'Seller Profil Aktif (Hijau)'}
                  ></i>
                </div>
              </div>
              {product.sellerId && (
                <a href={chatTokoUrl} className="spd-store-chat-mini">
                  <i className="fa-solid fa-comments"></i> Chat
                </a>
              )}
            </div>
          </div>
        </div>

        {/* URUTAN 3 (DI BAWAH DESKRIPSI): PEMBAYARAN PRODUK SELLER */}
        <div className="seller-detail-section-card seller-detail-payment-card" id="seller-payment-section">
          <div className="spd-payment-head">
            <h2 className="spd-section-heading">
              <i className="fa-solid fa-wallet text-success"></i> Pembayaran &amp; Pemesanan
            </h2>
            <span className="spd-no-voucher-pill">
              <i className="fa-solid fa-ban"></i> Harga Net Seller (Tanpa Voucher)
            </span>
          </div>

          <div className="spd-payment-grid">
            <div className="spd-qty-box">
              <label>Jumlah Pembelian</label>
              <div className="spd-qty-controls">
                <button
                  type="button"
                  onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                  disabled={isOutOfStock || safeQty <= 1}
                  aria-label="Kurangi jumlah"
                >
                  <i className="fa-solid fa-minus"></i>
                </button>
                <strong>{safeQty}</strong>
                <button
                  type="button"
                  onClick={() => setQty((prev) => Math.min(maxStock || 1, prev + 1))}
                  disabled={isOutOfStock || safeQty >= maxStock}
                  aria-label="Tambah jumlah"
                >
                  <i className="fa-solid fa-plus"></i>
                </button>
              </div>
              <small>Tersedia: {maxStock} stok</small>
            </div>

            <div className="spd-price-breakdown">
              <div className="spd-price-line">
                <span>Harga Produk ({safeQty}x)</span>
                <strong>{formatRupiah(productSubtotal)}</strong>
              </div>
              <div className="spd-price-line">
                <span>Biaya Payment Gateway</span>
                <strong>Menyesuaikan otomatis saat bayar</strong>
              </div>
              <div className="spd-price-total-line">
                <span>Subtotal Pesanan</span>
                <strong>{formatRupiah(productSubtotal)}</strong>
              </div>
            </div>
          </div>

          {isModerationHold && (
            <div className={`spd-mod-alert-banner ${rawProductStatus === 'blocked' || isStorePaused ? 'is-blocked' : 'is-review'}`}>
              <i className={`fa-solid ${rawProductStatus === 'blocked' || isStorePaused ? 'fa-ban' : 'fa-magnifying-glass'}`}></i>
              <span>
                {isStorePaused
                  ? `Penjualan toko ${product.sellerStoreName || 'ini'} sedang diblokir sementara / ditinjau Admin.`
                  : productModerationNote ||
                    (rawProductStatus === 'blocked'
                      ? 'Penjualan produk ini diblokir sementara oleh Admin.'
                      : rawProductStatus === 'under_review'
                      ? 'Produk ini sedang ditinjau oleh Admin dan belum dapat dipesan.'
                      : 'Produk sedang dinonaktifkan oleh penjual.')}
              </span>
            </div>
          )}

          <div className="spd-payment-actions">
            <button
              type="button"
              className={`spd-btn-buy ${isPurchaseClosed || isBuyDisabled ? 'is-disabled' : ''}`}
              disabled={isBuyDisabled}
              onClick={handleBuyNowClick}
            >
              <i className={`fa-solid ${isPurchaseClosed || isModerationHold ? 'fa-lock' : 'fa-bolt'}`}></i>
              <span>
                {isPurchaseClosed
                  ? `Ditutup s/d ${STORE_CLOSURE_CONFIG.shortDate}`
                  : rawProductStatus === 'blocked' || isStorePaused
                  ? 'Diblokir Sementara Admin'
                  : rawProductStatus === 'under_review'
                  ? 'Sedang Ditinjau Admin'
                  : isModerationHold
                  ? 'Produk Sedang Nonaktif'
                  : isOutOfStock
                  ? 'Stok Sedang Habis'
                  : `Beli Sekarang (${formatRupiah(productSubtotal)})`}
              </span>
            </button>

            <button
              type="button"
              className="spd-btn-cart"
              disabled={isBuyDisabled}
              onClick={handleAddToCartClick}
            >
              <i className="fa-solid fa-cart-plus"></i>
              <span>Masukkan Keranjang</span>
            </button>

            {product.sellerId && (
              <a href={chatTokoUrl} className="spd-btn-chat-seller">
                <i className="fa-solid fa-comments"></i>
                <span>Chat Toko di ChatMe</span>
              </a>
            )}
          </div>

          <p className="spd-payment-note">
            <i className="fa-solid fa-qrcode text-cyan"></i> Mendukung pembayaran <strong>QRIS Otomatis, GoPay, Saldo Dompet, E-Wallet &amp; Bank Transfer</strong>. Setelah scan lunas, saldo otomatis diteruskan ke penjual saat pesanan aman.
          </p>
        </div>

        {/* URUTAN 4 (PALING BAWAH): RATING BINTANG 1-5 & KOMENTAR REALTIME PERMANEN */}
        <div className="seller-detail-section-card seller-detail-reviews-card" id="seller-reviews-section">
          <div className="spd-reviews-header">
            <div>
              <h2 className="spd-section-heading">
                <i className="fa-solid fa-star text-warning"></i> Rating &amp; Komentar Pembeli
              </h2>
              <span className="spd-permanent-badge">
                <i className="fa-solid fa-lock"></i> Realtime &amp; Permanen (Tidak Dapat Dihapus)
              </span>
            </div>
            {!authUser && (
              <button type="button" className="spd-btn-login-rate" onClick={onOpenLogin}>
                <i className="fa-solid fa-right-to-bracket"></i> Masuk Akun
              </button>
            )}
          </div>

          {/* Banner Ajakan Rating Otomatis Jika Buyer Punya Pesanan Belum Dirating */}
          {unratedEligibleOrder && (
            <div className="spd-eligible-rate-banner">
              <div>
                <strong>Pesanan #{unratedEligibleOrder.id} siap diberi ulasan!</strong>
                <p>Berikan bintang 1–5 dan komentar pengalaman belanja Anda agar langsung tampil di bawah ini.</p>
              </div>
              <button
                type="button"
                className="spd-btn-write-review"
                onClick={() => setTrxToRate(unratedEligibleOrder)}
              >
                <i className="fa-solid fa-star"></i> Beri Rating Sekarang
              </button>
            </div>
          )}

          {/* Ringkasan Bintang 1-5 & Progress Grafik */}
          <div className="spd-rating-overview-box">
            <div className="spd-rating-big-score">
              <strong>{ratingSummary.totalReviews > 0 ? ratingSummary.average.toFixed(1) : '0.0'}</strong>
              <div className="spd-big-stars">
                {[1, 2, 3, 4, 5].map((s) => (
                  <i
                    key={s}
                    className={`fa-solid fa-star ${s <= Math.round(ratingSummary.average) ? 'text-warning' : 'spd-star-muted'}`}
                  ></i>
                ))}
              </div>
              <span>{ratingSummary.totalReviews} Ulasan Permanen</span>
            </div>

            <div className="spd-rating-bars">
              {(ratingSummary.bars || []).map((b) => (
                <div key={b.star} className="spd-bar-row">
                  <span className="spd-bar-label">{b.star} ★</span>
                  <div className="spd-bar-track">
                    <div className="spd-bar-fill" style={{ width: `${b.percent}%` }} />
                  </div>
                  <span className="spd-bar-count">{b.count}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Daftar Komentar Pembeli (Realtime & Tidak Dihapus) */}
          {reviewsList.length === 0 ? (
            <div className="spd-reviews-empty">
              <i className="fa-regular fa-comment-dots"></i>
              <strong>Belum Ada Komentar Untuk Produk Ini</strong>
              <p>Pembeli yang menyelesaikan pesanan di menu Pesanan &rarr; Beri Rating akan otomatis tampil di sini secara realtime.</p>
            </div>
          ) : (
            <div className="spd-reviews-list">
              {reviewsList.map((rev) => {
                const starsCount = Math.max(1, Math.min(5, Math.round(Number(rev.stars) || 5)));
                const dateLabel = rev.createdAt
                  ? new Date(rev.createdAt).toLocaleString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })
                  : '';
                return (
                  <article key={rev.id} className="spd-review-item">
                    <div className="spd-review-item-head">
                      <div className="spd-reviewer-id">
                        <div className="spd-reviewer-avatar">
                          {(rev.userName || 'P').replace(/^@+/, '').charAt(0).toUpperCase() || 'P'}
                        </div>
                        <div>
                          <div className="spd-reviewer-name-row">
                            <strong>{rev.userName || 'Pembeli ChaizStore'}</strong>
                            {rev.orderId && (
                              <span className="spd-verified-buyer-tag">
                                <i className="fa-solid fa-circle-check"></i> Pembeli Terverifikasi
                              </span>
                            )}
                          </div>
                          <small>{dateLabel}</small>
                        </div>
                      </div>
                      <div className="spd-review-stars" aria-label={`Rating ${starsCount} dari 5`}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <i
                            key={s}
                            className={`fa-solid fa-star ${s <= starsCount ? 'text-warning' : 'spd-star-muted'}`}
                          ></i>
                        ))}
                      </div>
                    </div>
                    <p className="spd-review-comment">{rev.comment || 'Pesanan sesuai & memuaskan!'}</p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal Beri Rating jika dibuka langsung dari Halaman Produk Seller */}
      <RatingModal
        isOpen={Boolean(trxToRate)}
        onClose={() => setTrxToRate(null)}
        transaction={trxToRate}
        authUser={authUser}
        onRatingSubmitted={() => setRatingsTick((t) => t + 1)}
        onShowToast={onShowToast}
      />
    </section>
  );
}
