import React, { useEffect, useRef, useState } from 'react';
import { formatRupiah } from '../utils/format';
import {
  getSellerCategoryLabel,
  getSellerProcessBadgeInfo,
  normalizeSellerProductCategory
} from '../utils/sellerStores';
import { getProductRatingSummary } from '../utils/sellerRatings';
import { StarDisplayRow } from './SellerProfileAnalyticsWidgets';
import ProductThumbnailImg from './ProductThumbnailImg';

/**
 * Kartu Produk Seller Bersama (dipakai di Portal Seller & Profil Toko Saya)
 * Memiliki poster Google Drive, badge kategori, proses (Manual/Instant/Joki),
 * dan menu Titik Tiga (⋮) -> Edit, Restock, Aktif/Nonaktif, Hapus.
 */
export default function SellerProductCardItem({
  prod,
  combinedRatings = [],
  onEdit,
  onRestock,
  onToggleStatus,
  onDelete
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handleOutside = (e) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  if (!prod) return null;

  const normCat = normalizeSellerProductCategory(prod.category);
  const catLabel = getSellerCategoryLabel(normCat);
  const processInfo = getSellerProcessBadgeInfo(normCat, prod.deliveryMode);
  const isActive = prod.status === 'active';
  const isBlocked = prod.status === 'blocked';
  const isUnderReview = prod.status === 'under_review';
  const isAdminModerated = isBlocked || isUnderReview;
  const prodRating = getProductRatingSummary(prod.id, combinedRatings);
  const stockNum = Math.max(0, Number(prod.stock) || 0);
  const savedItemsCount = Array.isArray(prod.stockItems) ? prod.stockItems.length : 0;

  return (
    <div className={`seller-prod-card ${menuOpen ? 'is-menu-open' : ''} ${isBlocked ? 'is-admin-blocked' : isUnderReview ? 'is-admin-review' : ''}`}>
      {(prod.imageUrl || prod.driveFileId) && (
        <div className="seller-prod-card-thumb">
          <ProductThumbnailImg
            image={prod.imageUrl}
            driveFileId={prod.driveFileId}
            alt={prod.name}
            className="seller-prod-card-thumb-img"
            fallback={
              <div className="seller-prod-card-thumb-fallback">
                <i className="fa-solid fa-image"></i>
              </div>
            }
          />
          {prod.driveFileId && (
            <span className="seller-prod-drive-badge" title="Poster tersimpan di Google Drive">
              <i className="fa-brands fa-google-drive"></i> Drive
            </span>
          )}
        </div>
      )}

      <div className="prod-card-top">
        <div className="prod-card-badges-left">
          <span className="wd-method-badge">{catLabel}</span>
          <span className={`seller-process-pill ${processInfo.className}`}>
            <i className={processInfo.icon}></i> {processInfo.label}
          </span>
        </div>

        {/* MENU TITIK TIGA (⋮): EDIT, RESTOCK, NONAKTIFKAN, HAPUS */}
        <div className="prod-kebab-wrap" ref={menuWrapRef}>
          <button
            type="button"
            className="btn-prod-kebab"
            aria-label="Menu Aksi Produk"
            title="Edit, Restock, atau Hapus"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
          >
            <i className="fa-solid fa-ellipsis-vertical"></i>
          </button>

          {menuOpen && (
            <div className="prod-kebab-dropdown" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="kebab-item"
                onClick={() => {
                  setMenuOpen(false);
                  onEdit?.(prod);
                }}
              >
                <i className="fa-solid fa-pen-to-square text-blue"></i>
                <span>Edit Produk</span>
              </button>

              <button
                type="button"
                className="kebab-item"
                onClick={() => {
                  setMenuOpen(false);
                  onRestock?.(prod);
                }}
              >
                <i className="fa-solid fa-boxes-stacked text-emerald"></i>
                <span>Restock ({normCat === 'joki' ? 'Slot Joki' : catLabel})</span>
              </button>

              {!isAdminModerated && (
                <button
                  type="button"
                  className="kebab-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleStatus?.(prod.id);
                  }}
                >
                  <i className={`fa-solid ${isActive ? 'fa-pause text-warning' : 'fa-play text-success'}`}></i>
                  <span>{isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                </button>
              )}

              <div className="kebab-divider"></div>

              <button
                type="button"
                className="kebab-item is-danger"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete?.(prod);
                }}
              >
                <i className="fa-solid fa-trash"></i>
                <span>Hapus Produk</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <h4>{prod.name}</h4>
      {prod.description && <p className="seller-prod-desc-line">{prod.description}</p>}

      <div className="seller-prod-star-line">
        <StarDisplayRow score={prodRating.average} sizeClass="is-xs" />
        <strong>{prodRating.totalReviews > 0 ? prodRating.average.toFixed(1) : '0.0'}</strong>
        <span>
          ({prodRating.totalReviews} ulasan &bull; 👍 {prodRating.goodCount} / 👎 {prodRating.badCount})
        </span>
      </div>

      <div className="prod-price-stock">
        <strong>{formatRupiah(prod.price)}</strong>
        <div className="prod-stock-status-wrap">
          <span
            className={`wd-status-badge ${
              isBlocked
                ? 'status-blocked'
                : isUnderReview
                ? 'status-review'
                : isActive
                ? 'status-approved'
                : 'status-pending'
            }`}
          >
            {isBlocked
              ? 'Diblokir Admin'
              : isUnderReview
              ? 'Ditinjau Admin'
              : isActive
              ? 'Aktif'
              : 'Nonaktif'}
          </span>
          <span className={`prod-stock-pill ${stockNum === 0 ? 'is-empty' : ''}`}>
            Stok: {stockNum}
          </span>
        </div>
      </div>

      {isAdminModerated && (
        <div className={`seller-prod-moderation-alert ${isBlocked ? 'is-blocked' : 'is-review'}`}>
          <i className={`fa-solid ${isBlocked ? 'fa-ban' : 'fa-magnifying-glass'}`}></i>
          <span>
            {prod.moderationNote ||
              (isBlocked
                ? 'Penjualan produk ini diblokir sementara oleh Admin.'
                : 'Produk sedang ditinjau oleh Admin sebelum dijual kembali.')}
          </span>
        </div>
      )}

      <div className="prod-restock-summary-strip">
        {normCat === 'joki' ? (
          <span>
            <i className="fa-solid fa-comments"></i>{' '}
            {prod.jokiNote
              ? `Info Joki: ${prod.jokiNote}`
              : 'Pesanan Joki diarahkan ke chat pembeli.'}
          </span>
        ) : normCat === 'top_up' ? (
          <span>
            <i className="fa-solid fa-ticket"></i>{' '}
            {savedItemsCount > 0
              ? `${savedItemsCount} entri restock Top Up tersimpan`
              : 'Belum ada entri restock — klik ⋮ Restock'}
          </span>
        ) : (
          <span>
            <i className="fa-solid fa-key"></i>{' '}
            {savedItemsCount > 0
              ? `${savedItemsCount} akun premium siap kirim`
              : prod.credentials?.accountUser
              ? `Akun: ${prod.credentials.accountUser}`
              : 'Belum ada stok akun — klik ⋮ Restock'}
          </span>
        )}
      </div>
    </div>
  );
}
