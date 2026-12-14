import React, { useState, useEffect, useRef } from 'react';
import { formatRupiah } from '../utils/format';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from '../data/config';

export const BLOODSTRIKE_PRODUCT_IMAGE_URL =
  'https://imgop.itemku.com/?url=https%3A%2F%2Fd1x91p7vw3vuq8.cloudfront.net%2Fitem-type%2F20251016%2Fwy2ntnhp8jo0sdriwat8n2.png&w=96&q=75';

export const BLOODSTRIKE_BANNER_IMAGE_URL =
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSUy98tShbpDtFRoDGQ5EXpXky25zllB7V6SMNDu4UIvw&s=10';

export const BLOODSTRIKE_GOLD_IMAGE_URL =
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTn4M1L5DROlDYfk3hezsn4WKAqRjgSMQsToUB-76-iuA&s=10';

export const BLOODSTRIKE_PACKAGES = [
  {
    id: '100g',
    amount: 100,
    name: '100 Golds',
    price: 14200,
    category: 'golds',
    badge: 'Terlaris',
    badgeClass: 'badge-bestseller'
  },
  {
    id: '200g',
    amount: 200,
    name: '200 Gold',
    price: 27400,
    category: 'golds',
    badge: 'Hemat',
    badgeClass: 'badge-hot'
  },
  {
    id: '300g',
    amount: 300,
    name: '300 Golds',
    price: 40000,
    category: 'golds',
    badge: 'Best Value',
    badgeClass: 'badge-flash'
  }
];

/**
 * Helper membangun payload item keranjang untuk paket Golds Blood Strike.
 */
export function buildBloodStrikeCartItem(pkg, userId) {
  return {
    id: Date.now() + Math.floor(Math.random() * 1000),
    productId: `bloodstrike-${pkg.id}`,
    productName: `Blood Strike ${pkg.name}`,
    durationName: `${pkg.name} • User ID: ${userId}`,
    viaType: `User ID: ${userId}`,
    category: 'Top Up Game',
    price: pkg.price,
    originalPrice: pkg.price,
    customerUsername: userId,
    customerBloodStrikeUserId: userId,
    warrantyPeriod: 'Garansi Golds Masuk 100%'
  };
}

/**
 * Helper membangun payload CheckoutModal standar ChaizStore untuk Blood Strike.
 */
export function buildBloodStrikeCheckoutItem(pkg, userId) {
  return {
    productId: `bloodstrike-${pkg.id}`,
    name: `Blood Strike ${pkg.name}`,
    duration: `${pkg.name} • User ID: ${userId}`,
    via: `User ID: ${userId}`,
    category: 'Top Up Game',
    price: pkg.price,
    qty: 1,
    total: pkg.price,
    customerUsername: userId,
    customerBloodStrikeUserId: userId,
    warrantyPeriod: 'Garansi Golds Masuk 100%'
  };
}

/**
 * Modal pemilihan paket Top Up Golds Blood Strike + pengisian User ID.
 */
export default function BloodStrikeBuyModal({
  isOpen,
  onClose,
  isBanned,
  onOpenBannedModal,
  onShowToast,
  onAddToCart,
  onProceedCheckout,
  initialPackageId = '100g',
  initialUserId = '',
  focusAccountInput = false,
  isPurchaseClosed = false
}) {
  const [selectedPkgId, setSelectedPkgId] = useState(initialPackageId || '100g');
  const [bsUserId, setBsUserId] = useState(initialUserId || '');
  const userIdInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      if (initialPackageId) setSelectedPkgId(initialPackageId);
      setBsUserId(initialUserId || '');
    }
  }, [isOpen, initialPackageId, initialUserId]);

  useEffect(() => {
    if (isOpen && focusAccountInput) {
      const t = setTimeout(() => {
        userIdInputRef.current?.focus();
      }, 150);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [isOpen, focusAccountInput]);

  if (!isOpen) return null;

  const currentPkg =
    BLOODSTRIKE_PACKAGES.find((p) => p.id === selectedPkgId) || BLOODSTRIKE_PACKAGES[0];
  const cleanUserId = bsUserId.trim();
  const formattedGameId = cleanUserId || 'Belum diisi';
  const totalPrice = currentPkg.price;

  const validateGameAccount = () => {
    if (cleanUserId.length < 4) {
      onShowToast?.(
        'Silakan isi User ID akun Blood Strike Anda terlebih dahulu!',
        'fa-id-card text-warning'
      );
      userIdInputRef.current?.focus();
      return false;
    }
    return true;
  };

  const handleAddCurrentToCart = () => {
    if (isPurchaseClosed) {
      notifyPurchaseClosed(onShowToast);
      return;
    }
    if (isBanned) {
      onOpenBannedModal?.();
      onShowToast?.('Akses Ditolak: Akun Anda sedang di-banned!', 'fa-ban text-danger');
      return;
    }
    if (!validateGameAccount()) return;

    if (typeof onAddToCart === 'function') {
      onAddToCart(buildBloodStrikeCartItem(currentPkg, cleanUserId));
      onClose();
    }
  };

  const handleBayarSekarang = (e) => {
    if (e) e.preventDefault();
    if (isPurchaseClosed) {
      notifyPurchaseClosed(onShowToast);
      return;
    }
    if (isBanned) {
      onOpenBannedModal?.();
      onShowToast?.('Akses Ditolak: Akun Anda sedang di-banned!', 'fa-ban text-danger');
      return;
    }
    if (!validateGameAccount()) return;

    const checkoutItem = buildBloodStrikeCheckoutItem(currentPkg, cleanUserId);
    onClose();

    if (typeof onProceedCheckout === 'function') {
      onProceedCheckout(checkoutItem);
    }
  };

  return (
    <div
      className="modal-overlay active"
      id="bloodstrikeBuyModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box modal-box-redesign mlbb-buy-modal-box wuwa-buy-modal-box bs-buy-modal-box">
        <button className="modal-close-btn" onClick={onClose} aria-label="Tutup">
          <i className="fa-solid fa-xmark"></i>
        </button>

        {/* Modal Header */}
        <div className="modal-header-centered roblox-modal-header">
          <div className="trx-header-icon-wrap mlbb-header-icon bs-modal-icon-wrap">
            <img
              src={BLOODSTRIKE_PRODUCT_IMAGE_URL}
              alt="Blood Strike Golds"
              style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '14px' }}
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/bloodstrike-banner.jpg')) {
                  e.currentTarget.src = '/bloodstrike-banner.jpg';
                }
              }}
            />
          </div>
          <div className="modal-header-badges">
            <span className="modal-tag">BLOOD STRIKE</span>
            <span className={`badge-status ${currentPkg.badgeClass}`}>
              {currentPkg.badge}
            </span>
          </div>
          <h3 className="modal-title-centered">Top Up Golds Blood Strike</h3>
          <p className="roblox-modal-desc">
            Pilih nominal Golds dan masukkan User ID Blood Strike Anda.
          </p>
        </div>

        <form onSubmit={handleBayarSekarang} className="roblox-buy-form">
          {/* 1. Paket Golds Blood Strike (Di Atas) */}
          <div className="roblox-form-section">
            <label className="roblox-form-label-header">
              <span>
                <i className="fa-solid fa-coins text-warning"></i> 1. Pilih Paket Golds:
              </span>
              <span className="roblox-current-deco-symbol">{BLOODSTRIKE_PACKAGES.length} Paket</span>
            </label>
            <div className="bs-modal-packages-list">
              {BLOODSTRIKE_PACKAGES.map((pkg) => {
                const isSelected = selectedPkgId === pkg.id;
                return (
                  <div
                    key={pkg.id}
                    className={`roblox-pkg-card wuwa-modal-pkg-card bs-modal-pkg-card ${isSelected ? 'active' : ''}`}
                    onClick={() => setSelectedPkgId(pkg.id)}
                  >
                    <div className="wuwa-pkg-thumb-sm bs-pkg-thumb-sm">
                      <img
                        src={BLOODSTRIKE_GOLD_IMAGE_URL}
                        alt={pkg.name}
                        onError={(e) => {
                          if (!e.currentTarget.src.endsWith('/bloodstrike-banner.jpg')) {
                            e.currentTarget.src = '/bloodstrike-banner.jpg';
                          }
                        }}
                      />
                    </div>
                    <div className="wuwa-pkg-meta">
                      <span className="roblox-pkg-name">{pkg.name}</span>
                      <span className="roblox-pkg-price">{formatRupiah(pkg.price)}</span>
                    </div>
                    <i
                      className={
                        isSelected
                          ? 'fa-solid fa-circle-check text-cyan wuwa-pkg-check'
                          : 'fa-regular fa-circle wuwa-pkg-check'
                      }
                    ></i>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Masukan Data Akun Blood Strike: User ID (Di Bawah Menu) */}
          <div className="mlbb-account-box">
            <div className="mlbb-account-box-header">
              <span className="mlbb-account-step-pill">
                <i className="fa-solid fa-user-check"></i> 2. Masukan Data Akun
              </span>
              {cleanUserId.length >= 4 && (
                <span className="roblox-verified-badge">
                  <i className="fa-solid fa-circle-check"></i> ID: {cleanUserId}
                </span>
              )}
            </div>

            <div className="mlbb-account-field">
              <label className="mlbb-account-label" htmlFor="bsModalUserIdInput">
                User ID
              </label>
              <input
                ref={userIdInputRef}
                id="bsModalUserIdInput"
                type="text"
                inputMode="numeric"
                className={`mlbb-account-input ${cleanUserId.length >= 4 ? 'is-valid' : ''}`}
                placeholder="Masukkan User ID Blood Strike"
                value={bsUserId}
                onChange={(e) => setBsUserId(e.target.value.replace(/\D/g, ''))}
              />
            </div>

            <ul className="mlbb-account-notes">
              <li>Pastikan <strong>User ID</strong> sesuai dengan profil di dalam game Blood Strike Anda.</li>
              <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
            </ul>
          </div>

          {/* Summary Box */}
          <div className="roblox-order-summary-box">
            <div className="summary-row">
              <span className="summary-label">Produk:</span>
              <strong className="summary-val">{currentPkg.name}</strong>
            </div>
            <div className="summary-row">
              <span className="summary-label">User ID Akun:</span>
              <strong className="summary-val text-cyan">{formattedGameId}</strong>
            </div>
            <div className="summary-total-row">
              <span className="total-label">Total Pembayaran:</span>
              <strong className="total-val">{formatRupiah(totalPrice)}</strong>
            </div>
          </div>

          {isPurchaseClosed && (
            <div className="purchase-closed-modal-banner">
              <i className="fa-solid fa-lock"></i>
              <span>
                Grup ditutup s/d <strong>{STORE_CLOSURE_CONFIG.reopenDate}</strong> — Anda bebas melihat paket, pembelian ditutup sementara.
              </span>
            </div>
          )}

          {/* Dual Actions */}
          <div className="modal-dual-actions">
            {typeof onAddToCart === 'function' && (
              <button
                type="button"
                className={`btn btn-cart-action${isPurchaseClosed ? ' btn-purchase-locked' : ''}`}
                onClick={handleAddCurrentToCart}
              >
                <i className={`fa-solid ${isPurchaseClosed ? 'fa-lock' : 'fa-cart-plus'}`}></i>{' '}
                {isPurchaseClosed ? `Ditutup s/d ${STORE_CLOSURE_CONFIG.shortDate}` : 'Masukkan Keranjang'}
              </button>
            )}
            <button
              type="submit"
              className={`btn btn-primary btn-buy-action${isPurchaseClosed ? ' btn-purchase-locked' : ''}`}
            >
              <i className={`fa-solid ${isPurchaseClosed ? 'fa-lock' : 'fa-bolt'}`}></i>{' '}
              {isPurchaseClosed ? 'Pembelian Ditutup (Jelajah Saja)' : `Bayar Sekarang (${formatRupiah(totalPrice)})`}
            </button>
          </div>
          <p className="order-note" style={{ marginTop: '10px', textAlign: 'center' }}>
            <i className="fa-solid fa-shield-halved"></i> Pembayaran lengkap (QRIS Gateway, GoPay, DANA, Dompet &amp; Voucher Promo).
          </p>
        </form>
      </div>
    </div>
  );
}
