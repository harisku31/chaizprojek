import React, { useState, useEffect } from 'react';
import { formatRupiah } from '../utils/format';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from '../data/config';

export default function ProductModal({
  product,
  isOpen,
  onClose,
  onAddToCart,
  onProceedCheckout,
  onShowToast,
  isPurchaseClosed = false
}) {
  const [selectedDurationId, setSelectedDurationId] = useState('');

  useEffect(() => {
    if (product && product.durations && product.durations.length > 0) {
      setSelectedDurationId(product.durations[0].id);
    }
  }, [product, isOpen]);

  if (!isOpen || !product) return null;

  const currentDur =
    product.durations.find((d) => d.id === selectedDurationId) ||
    product.durations[0] ||
    {};

  const isOutOfStock = product.stock === 0 || !!currentDur.outOfStock;
  const currentPrice = currentDur.price || 0;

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

        {/* Modal Header Centered with Large Logo */}
        <div className="modal-header-centered">
          <div className="modal-logo-center-wrap">
            {product.image ? (
              <img
                src={`/${product.image}`}
                alt={product.name}
                className="modal-logo-large-img"
              />
            ) : (
              <div
                className="modal-logo-large-icon"
                style={{ color: product.iconColor || 'var(--primary)' }}
              >
                <i className={product.icon || 'fa-solid fa-cube'}></i>
              </div>
            )}
          </div>

          <div className="modal-header-badges">
            <span className="modal-tag">{product.category.toUpperCase()}</span>
            {product.badge && (
              <span className={`badge-status ${product.badgeClass}`}>
                {product.badge}
              </span>
            )}
          </div>

          <h3 className="modal-title-centered">{product.name}</h3>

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

            {isPurchaseClosed && (
              <div className="purchase-closed-modal-banner">
                <i className="fa-solid fa-lock"></i>
                <span>
                  Grup ditutup s/d <strong>{STORE_CLOSURE_CONFIG.reopenDate}</strong> — Anda bebas melihat detail paket, pembelian ditutup sementara.
                </span>
              </div>
            )}

            {/* Dual Actions: Add to cart & Checkout */}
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
