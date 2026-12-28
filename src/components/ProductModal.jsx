import React, { useState, useEffect } from 'react';
import { formatRupiah, resolveVideoMediaMeta } from '../utils/format';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from '../data/config';
import {
  getProductRatingSummary,
  listenToProductRatings,
  submitProductRating,
  syncProductRatingsFromCloud
} from '../utils/sellerRatings';
import { StarDisplayRow } from './SellerProfileAnalyticsWidgets';
import { getSellerProcessBadgeInfo } from '../utils/sellerStores';
import ProductThumbnailImg from './ProductThumbnailImg';

export default function ProductModal({
  product,
  isOpen,
  onClose,
  onAddToCart,
  onProceedCheckout,
  onShowToast,
  isPurchaseClosed = false,
  authUser = null,
  onOpenLogin
}) {
  const [selectedDurationId, setSelectedDurationId] = useState('');
  const [ratingTick, setRatingTick] = useState(0);
  const [isRatingFormOpen, setIsRatingFormOpen] = useState(false);
  const [draftStars, setDraftStars] = useState(5);
  const [draftComment, setDraftComment] = useState('');
  const [isSavingRating, setIsSavingRating] = useState(false);
  const [mediaTab, setMediaTab] = useState('photo'); // 'photo' | 'video'

  useEffect(() => {
    if (product && product.durations && product.durations.length > 0) {
      setSelectedDurationId(product.durations[0].id);
    }
    setIsRatingFormOpen(false);
    setDraftStars(5);
    setDraftComment('');
    setMediaTab('photo');
  }, [product, isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const bump = () => setRatingTick((t) => t + 1);
    syncProductRatingsFromCloud().then(bump).catch(() => {});
    const unsub = listenToProductRatings(bump);
    return () => unsub?.();
  }, [isOpen, product?.id]);

  if (!isOpen || !product) return null;

  const productRating = getProductRatingSummary(product.id);
  void ratingTick;

  const currentDur =
    product.durations.find((d) => d.id === selectedDurationId) ||
    product.durations[0] ||
    {};

  const isOutOfStock = product.stock === 0 || !!currentDur.outOfStock;
  const currentPrice = currentDur.price || 0;
  const videoMeta = resolveVideoMediaMeta(product.videoUrl, product.videoDriveFileId);

  const handleAddToCart = () => {
    if (isPurchaseClosed) {
      notifyPurchaseClosed(onShowToast);
      return;
    }
    if (isOutOfStock) return;
    const viaLabel = currentDur.tag || currentDur.warranty || 'Reguler';
    onAddToCart({
      id: Date.now(),
      productId: product.id,
      sellerId: product.sellerId || null,
      sellerStoreName: product.sellerStoreName || null,
      productName: product.name,
      durationName: currentDur.name,
      viaType: viaLabel,
      price: currentPrice,
      originalPrice: currentPrice
    });
    onClose();
  };

  const handleCheckout = () => {
    if (isPurchaseClosed) {
      notifyPurchaseClosed(onShowToast);
      return;
    }
    if (isOutOfStock) return;
    const viaLabel = currentDur.tag || currentDur.warranty || 'Reguler';
    onProceedCheckout(
      {
        productId: product.id,
        sellerId: product.sellerId || null,
        sellerStoreName: product.sellerStoreName || null,
        name: product.name,
        duration: currentDur.name,
        via: viaLabel,
        price: currentPrice,
        qty: 1,
        total: currentPrice
      }
    );
    onClose();
  };

  const handleSubmitProductStar = async (e) => {
    e.preventDefault();
    if (!authUser) {
      onShowToast?.('Silakan login terlebih dahulu untuk memberi bintang produk!', 'fa-right-to-bracket text-warning');
      onOpenLogin?.();
      return;
    }
    setIsSavingRating(true);
    try {
      await submitProductRating({
        productId: product.id,
        productName: product.name,
        sellerId: product.sellerId || null,
        sellerStoreName: product.sellerStoreName || null,
        user: authUser,
        stars: draftStars,
        comment: draftComment
      });
      setRatingTick((t) => t + 1);
      setIsRatingFormOpen(false);
      setDraftComment('');
      onShowToast?.(
        `⭐ Bintang ${draftStars}/5 tersimpan & dikalkulasi ke rating ${product.sellerStoreName || 'produk'}!`,
        'fa-star text-warning'
      );
    } catch {
      onShowToast?.('Gagal menyimpan rating produk.', 'fa-triangle-exclamation text-warning');
    } finally {
      setIsSavingRating(false);
    }
  };

  return (
    <div
      className={`modal-overlay active`}
      id="orderModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box modal-box-redesign">
        <button className="modal-close-btn" onClick={onClose} aria-label="Tutup">
          <i className="fa-solid fa-xmark"></i>
        </button>

        {/* Modal Header Centered with Large Logo / Video Switcher */}
        <div className="modal-header-centered">
          {videoMeta && (
            <div className="modal-media-tabs">
              <button
                type="button"
                className={`modal-media-tab-btn ${mediaTab === 'photo' ? 'active' : ''}`}
                onClick={() => setMediaTab('photo')}
              >
                <i className="fa-solid fa-image"></i> Foto Produk
              </button>
              <button
                type="button"
                className={`modal-media-tab-btn ${mediaTab === 'video' ? 'active' : ''}`}
                onClick={() => setMediaTab('video')}
              >
                <i className="fa-solid fa-play-circle"></i> Video Preview
              </button>
            </div>
          )}

          {mediaTab === 'video' && videoMeta ? (
            <div className="modal-video-player-wrap">
              {videoMeta.kind === 'iframe' ? (
                <iframe
                  src={videoMeta.src}
                  title={`Video ${product.name}`}
                  allowFullScreen
                />
              ) : (
                <video
                  src={videoMeta.src}
                  controls
                  playsInline
                  autoPlay
                  muted
                />
              )}
            </div>
          ) : (
            <div className="modal-logo-center-wrap">
              <ProductThumbnailImg
                image={product.image}
                driveFileId={product.driveFileId}
                alt={product.name}
                className={`modal-logo-large-img ${product.imageFit === 'contain' ? 'is-contain' : ''}`}
                loading="eager"
                fallback={
                  <div
                    className="modal-logo-large-icon"
                    style={{ color: product.iconColor || 'var(--primary)' }}
                  >
                    <i className={product.icon || 'fa-solid fa-cube'}></i>
                  </div>
                }
              />
            </div>
          )}

          <div className="modal-header-badges">
            <span className="modal-tag">{(product.categoryLabel || product.category || 'PRODUK').toUpperCase()}</span>
            {product.isSellerProduct && (() => {
              const proc = getSellerProcessBadgeInfo(product.category, product.deliveryMode);
              return (
                <span className={`badge-status ${proc.mode === 'instant' ? 'badge-ready' : ''}`}>
                  <i className={proc.icon} style={{ marginRight: '4px' }}></i>
                  {proc.label}
                </span>
              );
            })()}
            {product.badge && (
              <span className={`badge-status ${product.badgeClass}`}>
                {product.badge}
              </span>
            )}
          </div>

          <h3 className="modal-title-centered">{product.name}</h3>

          <div className="prod-modal-rating-strip">
            <StarDisplayRow score={productRating.average} sizeClass="is-sm" />
            <strong>{productRating.totalReviews > 0 ? productRating.average.toFixed(1) : '0.0'}</strong>
            <span>
              ({productRating.totalReviews} ulasan &bull; 👍 {productRating.goodCount} / 👎 {productRating.badCount})
            </span>
            {product.sellerStoreName ? (
              <span className="prod-seller-chip">
                <i className="fa-solid fa-store"></i> {product.sellerStoreName}{' '}
                <i
                  className={`fa-solid fa-circle-check verified-check-icon ${
                    product.isBlueVerified || product.sellerVerifiedBadge === 'blue' ? 'is-blue' : 'is-green'
                  }`}
                  title={
                    product.isBlueVerified || product.sellerVerifiedBadge === 'blue'
                      ? 'Seller Terverifikasi Resmi Admin (Centang Biru)'
                      : 'Seller Profil Aktif (Centang Hijau)'
                  }
                ></i>
              </span>
            ) : (
              <span className="prod-seller-chip is-official">
                <i className="fa-solid fa-crown"></i> ChaizStore Official{' '}
                <i
                  className="fa-solid fa-circle-check verified-check-icon is-blue"
                  title="Toko Resmi Admin ChaizStore (Centang Biru)"
                ></i>
              </span>
            )}
          </div>

          <div className="modal-quick-perks">
            <span>
              <i className="fa-solid fa-bolt text-amber"></i> Proses 1-5 Menit
            </span>
            <span>
              <i className="fa-solid fa-shield-halved text-emerald"></i> Garansi Resmi
            </span>
            <span>
              <i className="fa-solid fa-circle-check text-primary"></i> 100% Legal & Aman
            </span>
          </div>
        </div>

        <div className="modal-body">
          <form onSubmit={(e) => e.preventDefault()}>
            {/* 1. Deskripsi & Keunggulan Layanan (Pindahan dari kartu menu produk) */}
            {product.features && product.features.length > 0 && (
              <div className="modal-section modal-features-section">
                <div className="modal-section-title">
                  <i className="fa-solid fa-circle-info text-primary"></i>
                  <span>Deskripsi & Keunggulan Produk</span>
                </div>
                <div className="modal-features-card">
                  <ul className="modal-features-list">
                    {product.features.map((f, i) => (
                      <li key={i} className="modal-feature-item">
                        <i className="fa-solid fa-circle-check text-emerald"></i>
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* 2. Menu Baru: Pilih Paket / Durasi */}
            <div className="modal-section modal-packages-section">
              <div className="modal-section-title">
                <i className="fa-solid fa-layer-group text-primary"></i>
                <span>Pilih Paket / Varian</span>
              </div>
              <div className="duration-selector-grid">
                {product.durations && product.durations.map((dur) => (
                  <label key={dur.id} className="duration-option">
                    <input
                      type="radio"
                      name="selectedDuration"
                      value={dur.id}
                      checked={dur.id === selectedDurationId}
                      onChange={() => setSelectedDurationId(dur.id)}
                    />
                    <div className="duration-card">
                      <span className="dur-badge">{dur.name}</span>
                      <span className="dur-price">
                        {dur.price > 0
                          ? formatRupiah(dur.price)
                          : dur.outOfStock
                          ? 'Kosong'
                          : '-'}
                      </span>
                      <span className="dur-tag">
                        {dur.tag || (dur.warranty ? 'Garansi ' + dur.warranty : 'Pilihan')}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Out of Stock Alert */}
            {isOutOfStock && (
              <div
                className="privat-alert-box"
                style={{
                  background: 'rgba(239, 68, 68, 0.15)',
                  borderColor: 'rgba(239, 68, 68, 0.4)'
                }}
              >
                <div className="alert-icon" style={{ color: '#f87171' }}>
                  <i className="fa-solid fa-circle-xmark"></i>
                </div>
                <div className="alert-content">
                  <strong style={{ color: '#f87171' }}>Stok Sedang Kosong</strong>
                  <p>
                    Mohon maaf, stok akun ini sedang kosong. Silakan hubungi CS WhatsApp kami untuk info jadwal restock!
                  </p>
                </div>
              </div>
            )}

            {/* 3. Order Summary & Total di Bawah */}
            <div className="order-summary-box">
              <div className="summary-row">
                <span>Paket Terpilih:</span>
                <strong>{product.name} ({currentDur.name || '-'})</strong>
              </div>
              <div className="summary-row">
                <span>Masa Garansi:</span>
                <strong className="text-success">
                  <i className="fa-solid fa-shield-check"></i>{' '}
                  {currentDur.warranty || product.warranty || 'Sesuai Durasi'}
                </strong>
              </div>
              <div className="summary-row">
                <span>Ketersediaan Stok:</span>
                <strong className={isOutOfStock ? 'text-danger' : 'text-success'}>
                  <i className={isOutOfStock ? 'fa-solid fa-circle-xmark' : 'fa-solid fa-circle-check'}></i>{' '}
                  {isOutOfStock ? 'Stok Kosong' : `${product.stock || 'Ready'} Tersedia`}
                </strong>
              </div>

              <div className="summary-divider"></div>
              <div className="summary-row total-row">
                <span>Total Pembayaran:</span>
                <strong className="total-price">
                  {isOutOfStock
                    ? 'Stok Kosong'
                    : formatRupiah(currentPrice)}
                </strong>
              </div>
            </div>

            {/* Rating Produk (Setiap produk punya bintang & dihitung ke Profil Seller) */}
            <div className="prod-modal-reviews-box">
              <div className="prod-modal-reviews-head">
                <div>
                  <strong>
                    <i className="fa-solid fa-star text-warning"></i> Rating Produk &amp; Ulasan ({productRating.totalReviews})
                  </strong>
                  <small>Bintang bagus maupun kurang ikut dihitung ke rating profil penjual</small>
                </div>
                <button
                  type="button"
                  className="btn-rate-prod-inline"
                  onClick={() => setIsRatingFormOpen((v) => !v)}
                >
                  <i className="fa-solid fa-pen-to-square"></i>
                  <span>{isRatingFormOpen ? 'Tutup Form' : 'Beri Bintang'}</span>
                </button>
              </div>

              {isRatingFormOpen && (
                <div className="prod-inline-rate-panel">
                  <div className="inline-stars-pick">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`inline-star-btn ${n <= draftStars ? 'active' : ''}`}
                        onClick={() => setDraftStars(n)}
                        title={`Beri ${n} bintang`}
                      >
                        <i className="fa-solid fa-star"></i>
                      </button>
                    ))}
                    <span className="inline-star-label">
                      {draftStars}/5 ({draftStars >= 4 ? 'Bagus' : draftStars === 3 ? 'Cukup' : 'Buruk'})
                    </span>
                  </div>
                  <div className="inline-rate-input-row">
                    <input
                      type="text"
                      className="form-input-styled"
                      placeholder="Tulis penilaian Anda untuk produk ini..."
                      value={draftComment}
                      onChange={(e) => setDraftComment(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={isSavingRating}
                      onClick={handleSubmitProductStar}
                    >
                      {isSavingRating ? 'Simpan...' : 'Kirim Bintang'}
                    </button>
                  </div>
                </div>
              )}

              {productRating.reviews.length > 0 && (
                <div className="prod-modal-reviews-list">
                  {productRating.reviews.slice(0, 3).map((rev) => (
                    <div key={rev.id} className="prod-modal-review-item">
                      <div className="rev-top">
                        <strong>{rev.userName}</strong>
                        <span className={`rev-star-badge ${rev.stars >= 4 ? 'good' : rev.stars === 3 ? 'mid' : 'bad'}`}>
                          {rev.stars}★
                        </span>
                      </div>
                      <p>{rev.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isPurchaseClosed && (
              <div className="purchase-closed-modal-banner">
                <i className="fa-solid fa-lock"></i>
                <span>
                  Grup ditutup s/d <strong>{STORE_CLOSURE_CONFIG.reopenDate}</strong> — Anda bebas melihat detail paket, pembelian ditutup sementara.
                </span>
              </div>
            )}

            {/* Dual Actions: Add to cart & Checkout */}
            {product.isSellerProduct && product.sellerId && (
              <a
                href={`/chat?seller=${encodeURIComponent(product.sellerId)}&store=${encodeURIComponent(product.sellerStoreName || 'Toko Seller')}&product=${encodeURIComponent(product.name || '')}`}
                className="btn-modal-chat-seller"
              >
                <i className="fa-solid fa-comments"></i>
                <span>Chat Toko ({product.sellerStoreName || 'Seller'}) di ChatMe</span>
              </a>
            )}
            <div className="modal-dual-actions">
              <button
                type="button"
                className={`btn btn-cart-action${isPurchaseClosed ? ' btn-purchase-locked' : ''}`}
                disabled={isOutOfStock}
                onClick={handleAddToCart}
                style={{
                  opacity: isOutOfStock ? 0.5 : isPurchaseClosed ? 0.72 : 1,
                  cursor: isOutOfStock ? 'not-allowed' : 'pointer'
                }}
              >
                <i className={`fa-solid ${isPurchaseClosed ? 'fa-lock' : 'fa-cart-plus'}`}></i>{' '}
                {isPurchaseClosed ? `Ditutup s/d ${STORE_CLOSURE_CONFIG.shortDate}` : 'Masukkan Keranjang'}
              </button>
              <button
                type="button"
                className={`btn btn-primary btn-buy-action${isPurchaseClosed ? ' btn-purchase-locked' : ''}`}
                disabled={isOutOfStock}
                onClick={handleCheckout}
                style={{
                  opacity: isOutOfStock ? 0.5 : isPurchaseClosed ? 0.72 : 1,
                  cursor: isOutOfStock ? 'not-allowed' : 'pointer'
                }}
              >
                <i className={`fa-solid ${isPurchaseClosed ? 'fa-lock' : 'fa-bolt'}`}></i>{' '}
                {isPurchaseClosed ? 'Pembelian Ditutup (Jelajah Saja)' : 'Beli Sekarang'}
              </button>
            </div>
            <p className="order-note">
              <i className="fa-solid fa-shield-halved"></i> Garansi 100% aman, legal, & proses kilat 1-5 menit via WhatsApp.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
