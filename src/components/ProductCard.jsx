import React from 'react';
import { formatRupiah } from '../utils/format';
import { getProductRatingSummary } from '../utils/sellerRatings';
import { getSellerProcessBadgeInfo } from '../utils/sellerStores';
import ProductThumbnailImg from './ProductThumbnailImg';

export default function ProductCard({
  product,
  onOpenModal,
  onShowToast,
  isHighlighted,
  onOpenSteamMenu
}) {
  const isUnreleased = !!product.isUnreleased;
  const isOutOfStock = !isUnreleased && product.stock === 0;
  const hasMultiplePrices = product.durations && product.durations.length > 1;
  const sellerName = product.sellerStoreName || 'ChaizStore Official';
  const ratingSummary = product.ratingSummary || getProductRatingSummary(product.id);
  const hasReviews = (ratingSummary?.totalReviews || 0) > 0;
  const ratingValue = hasReviews ? ratingSummary.average.toFixed(1) : '0.0';
  const isLowRating = hasReviews && ratingSummary.average < 3.0;

  const cleanSubnote = product.priceNote
    ? String(product.priceNote)
        .replace(/^Mulai\s+Rp\s*[\d.]+\s*/i, '')
        .replace(/^\(|\)$/g, '')
        .trim()
    : '';

  const showDiscount = !isUnreleased && !isOutOfStock && product.oldPrice && product.currentPrice && product.oldPrice > product.currentPrice;
  const discountPercent = showDiscount
    ? Math.round(((product.oldPrice - product.currentPrice) / product.oldPrice) * 100)
    : null;

  const variantNote =
    !isUnreleased && !isOutOfStock
      ? cleanSubnote || (hasMultiplePrices ? `${product.durations.length} Paket` : '')
      : '';

  let priceHtml = null;
  if (isUnreleased) {
    priceHtml = (
      <>
        <div className="itemku-price-top-row">
          <span className="price-label-sub">Status Rilis</span>
        </div>
        <span className="itemku-status-price itemku-status-sealed">
          <i className="fa-solid fa-lock"></i> Segel Belum Rilis
        </span>
      </>
    );
  } else if (isOutOfStock) {
    priceHtml = (
      <>
        <div className="itemku-price-top-row">
          <span className="price-label-sub">Ketersediaan</span>
        </div>
        <span className="itemku-status-price itemku-status-empty">
          Habis Terjual
        </span>
      </>
    );
  } else if (product.priceNote && !product.currentPrice) {
    priceHtml = (
      <>
        <div className="itemku-price-top-row">
          <span className="price-label-sub">Harga</span>
        </div>
        <span className="itemku-curr-price">{product.priceNote}</span>
      </>
    );
  } else {
    priceHtml = (
      <>
        <div className="itemku-price-top-row">
          <span className="price-label-sub">
            {hasMultiplePrices ? 'Mulai dari' : 'Harga'}
          </span>
          {product.oldPrice && (
            <span className="itemku-old-price">
              {formatRupiah(product.oldPrice)}
            </span>
          )}
        </div>
        <span className="itemku-curr-price">
          {formatRupiah(product.currentPrice)}
        </span>
      </>
    );
  }

  const handleCardClick = () => {
    if (isUnreleased) {
      onShowToast('Grok AI masih dalam status segel dan belum dirilis resmi!', 'fa-lock');
    } else if (product.isSteamSpecial) {
      if (onOpenSteamMenu) onOpenSteamMenu();
      else window.location.hash = 'steam';
    } else {
      onOpenModal(product);
    }
  };

  return (
    <div
      id={`product-card-${product.id}`}
      className={`product-card itemku-product-card ${isUnreleased ? 'card-unreleased' : ''} ${
        isOutOfStock ? 'card-out-of-stock' : ''
      } ${isHighlighted ? 'highlight-pulse' : ''}`}
      onClick={handleCardClick}
    >
      {/* Search Pointer Pin if highlighted */}
      {isHighlighted && (
        <div className="search-pointer-pin">
          <i className="fa-solid fa-hand-point-down"></i> <span>Produk yang Anda cari</span>
        </div>
      )}

      {/* Top Media / Thumbnail */}
      <div className="itemku-card-thumb-wrap">
        <ProductThumbnailImg
          image={product.image}
          driveFileId={product.driveFileId}
          alt={product.name}
          className={`itemku-card-thumb-img ${product.imageFit === 'contain' ? 'is-contain' : ''}`}
          fallback={
            <div
              className={`itemku-card-thumb-fallback ${isUnreleased ? 'is-sealed-thumb' : ''}`}
              style={{ color: product.iconColor || '#0066FF' }}
            >
              <i className={product.icon || 'fa-solid fa-box'}></i>
            </div>
          }
        />

        {/* Badges on Thumbnail */}
        <div className="itemku-card-top-badges">
          {(() => {
            if (isUnreleased) {
              return (
                <span className="itemku-badge-instant">
                  <i className="fa-solid fa-lock"></i> Segel
                </span>
              );
            }
            if (isOutOfStock) {
              return (
                <span className="itemku-badge-instant is-muted">
                  <i className="fa-solid fa-bolt"></i> Kosong
                </span>
              );
            }
            if (product.isSellerProduct) {
              const proc = getSellerProcessBadgeInfo(product.category, product.deliveryMode);
              return (
                <span className="itemku-badge-instant">
                  <i className={proc.icon}></i> {proc.label}
                </span>
              );
            }
            return (
              <span className="itemku-badge-instant">
                <i className="fa-solid fa-bolt"></i> {product.deliveryMode === 'instant' ? 'Instan Auto' : 'Instan'}
              </span>
            );
          })()}
          {Boolean(product.videoUrl || product.videoDriveFileId) && (
            <span className="itemku-badge-video" title="Tersedia Video Promo Produk">
              <i className="fa-solid fa-play"></i> Video
            </span>
          )}
          {discountPercent && (
            <span className="itemku-badge-discount">-{discountPercent}%</span>
          )}
        </div>

        {/* Category Pill */}
        <span className="itemku-badge-category">
          {(product.categoryLabel || product.category || 'PRODUK').toUpperCase()}
        </span>
      </div>

      {/* Body Info */}
      <div className="itemku-card-body">
        {/* Title (selalu terkunci rapi maks 2 baris) */}
        <h3 className="itemku-card-title" title={product.name}>
          {product.name}
        </h3>

        {/* Store & Rating 1 baris ringkas */}
        <div className="itemku-card-seller">
          <div className="seller-name-row">
            <span className="seller-name" title={sellerName}>{sellerName}</span>
            {(() => {
              const isBlueStore =
                !product.isSellerProduct ||
                Boolean(product.isBlueVerified) ||
                String(product.sellerVerifiedBadge || '').toLowerCase() === 'blue';
              return (
                <i
                  className={`fa-solid fa-circle-check ${isBlueStore ? 'seller-check-blue' : 'seller-check-green'}`}
                  title={
                    isBlueStore
                      ? 'Terverifikasi Resmi / Admin (Centang Biru)'
                      : 'Seller Profil Aktif (Centang Hijau)'
                  }
                ></i>
              );
            })()}
          </div>
          <span
            className={`seller-rating-compact ${isLowRating ? 'is-low-rating' : ''}`}
            title={
              hasReviews
                ? `Rating ${ratingValue}/5 dari ${ratingSummary.totalReviews} ulasan (Bagus: ${ratingSummary.goodCount}, Kurang: ${ratingSummary.badCount})`
                : 'Belum ada ulasan pembeli'
            }
          >
            <i className={`fa-solid fa-star ${isLowRating ? 'text-danger' : 'text-warning'}`}></i>{' '}
            {hasReviews ? `${ratingValue} (${ratingSummary.totalReviews})` : 'Baru'}
          </span>
        </div>

        {/* Stock & Variant Info Row (1 baris sejajar tinggi tetap) */}
        <div className="itemku-card-stock-row">
          {isUnreleased ? (
            <span className="stock-tag tag-sealed">
              <i className="fa-solid fa-shield-halved"></i> Segel Resmi
            </span>
          ) : isOutOfStock ? (
            <span className="stock-tag tag-empty">
              <i className="fa-solid fa-circle-xmark"></i> Stok Habis
            </span>
          ) : (
            <span className="stock-tag tag-ready">
              <i className="fa-solid fa-bolt-lightning text-success"></i> Sisa {product.stock} {product.isSteamSpecial ? 'Key' : 'Akun'}
            </span>
          )}

          {variantNote && (
            <span className="itemku-variant-chip" title={variantNote}>
              {variantNote}
            </span>
          )}
        </div>

        {/* Price & Full-width Action Button (rapi & sejajar di setiap kartu) */}
        <div className="itemku-card-footer">
          <div className="itemku-card-price-area">{priceHtml}</div>

          <div className="itemku-card-btn-area" onClick={(e) => e.stopPropagation()}>
            {isUnreleased ? (
              <button
                type="button"
                className="btn-itemku-sealed"
                onClick={() => onShowToast('Grok AI masih dalam status segel dan belum dirilis resmi!', 'fa-lock')}
                title="Segel Belum Rilis"
              >
                <i className="fa-solid fa-lock"></i>
                <span>Segel</span>
              </button>
            ) : product.isSteamSpecial ? (
              <button
                type="button"
                className="btn-itemku-buy"
                onClick={handleCardClick}
                title="Buka Menu Steam"
              >
                <i className="fa-brands fa-steam"></i>
                <span>Buka</span>
              </button>
            ) : isOutOfStock ? (
              <button
                type="button"
                className="btn-itemku-detail"
                onClick={() => onOpenModal(product)}
                title="Lihat Detail Produk"
              >
                <i className="fa-regular fa-eye"></i>
                <span>Detail</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-itemku-buy"
                onClick={() => onOpenModal(product)}
                title="Beli Sekarang"
              >
                <i className="fa-solid fa-cart-shopping"></i>
                <span>Beli</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
