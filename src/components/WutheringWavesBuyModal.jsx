import React, { useState, useEffect, useRef } from 'react';
import { formatRupiah } from '../utils/format';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from '../data/config';

export const WUWA_LUNITE_IMAGE_URL =
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcReeRcUrlKfdPiu0EH9SrTMGo-1tCnR7_PeqD-Tf8M2gQ&s=10';

export const WUWA_BANNER_IMAGE_URL =
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR6sptUr8dvc6GVQPd7LNPSyVyBlt2xe4m9Hbhg7-BEYw&s=10';

export const WUWA_SERVERS = [
  'SEA',
  'Asia',
  'America',
  'Europe',
  'HMT (HK, MO, TW)'
];

export const WUWA_PACKAGES = [
  {
    id: '60l',
    amount: 60,
    name: '60 Lunites',
    price: 15399,
    category: 'lunites',
    badge: 'Terlaris',
    badgeClass: 'badge-bestseller'
  }
];

/**
 * Helper membangun payload item keranjang untuk paket Wuthering Waves
 */
export function buildWuwaCartItem(pkg, userId, server) {
  return {
    id: Date.now() + Math.floor(Math.random() * 1000),
    productId: `wuwa-${pkg.id}`,
    productName: `Wuthering Waves ${pkg.name}`,
    durationName: `${pkg.amount} Lunites • ID ${userId} (${server})`,
    viaType: `User ID: ${userId} • Server: ${server}`,
    category: 'Top Up Game',
    price: pkg.price,
    originalPrice: pkg.price,
    customerUsername: `${userId} (${server})`,
    customerWuwaUserId: userId,
    customerWuwaServer: server,
    warrantyPeriod: 'Garansi Lunites Masuk 100%'
  };
}

/**
 * Helper membangun payload CheckoutModal standar ChaizStore untuk Wuthering Waves
 */
export function buildWuwaCheckoutItem(pkg, userId, server) {
  return {
    productId: `wuwa-${pkg.id}`,
    name: `Wuthering Waves ${pkg.name}`,
    duration: `${pkg.amount} Lunites • ID ${userId} (${server})`,
    via: `User ID: ${userId} • Server: ${server}`,
    category: 'Top Up Game',
    price: pkg.price,
    qty: 1,
    total: pkg.price,
    customerUsername: `${userId} (${server})`,
    customerWuwaUserId: userId,
    customerWuwaServer: server,
    warrantyPeriod: 'Garansi Lunites Masuk 100%'
  };
}

/**
 * Modal Pemilihan Paket & Masukan Data Akun Wuthering Waves (User ID & Server)
 */
export default function WutheringWavesBuyModal({
  isOpen,
  onClose,
  isBanned = false,
  onOpenBannedModal,
  onShowToast,
  onAddToCart,
  onProceedCheckout,
  initialPackageId = '60l',
  initialUserId = '',
  initialServer = '',
  focusAccountInput = false,
  isPurchaseClosed = false
}) {
  const [selectedPkgId, setSelectedPkgId] = useState(initialPackageId);
  const [wuwaUserId, setWuwaUserId] = useState(initialUserId);
  const [wuwaServer, setWuwaServer] = useState(initialServer || 'SEA');

  const userIdInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      if (initialPackageId) setSelectedPkgId(initialPackageId);
      setWuwaUserId(initialUserId || '');
      setWuwaServer(initialServer || 'SEA');
      if (focusAccountInput || !initialUserId) {
        setTimeout(() => userIdInputRef.current?.focus(), 140);
      }
    }
  }, [isOpen, initialPackageId, initialUserId, initialServer, focusAccountInput]);

  if (!isOpen) return null;

  const currentPkg =
    WUWA_PACKAGES.find((p) => p.id === selectedPkgId) || WUWA_PACKAGES[0];
  const totalPrice = currentPkg.price;
  const cleanUserId = wuwaUserId.trim();
  const cleanServer = wuwaServer.trim();
  const formattedGameId = cleanUserId
    ? `${cleanUserId}${cleanServer ? ` (${cleanServer})` : ''}`
    : '(Belum diisi)';

  const validateGameAccount = () => {
    if (!cleanUserId || cleanUserId.length < 4) {
      onShowToast?.('Silakan isi User ID Wuthering Waves Anda dengan benar!', 'fa-triangle-exclamation text-warning');
      userIdInputRef.current?.focus();
      userIdInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    if (!cleanServer) {
      onShowToast?.('Silakan pilih Server Wuthering Waves Anda!', 'fa-triangle-exclamation text-warning');
      const serverEl = document.getElementById('wuwaModalServerInput');
      serverEl?.focus();
      serverEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
      onAddToCart(buildWuwaCartItem(currentPkg, cleanUserId, cleanServer));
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

    const checkoutItem = buildWuwaCheckoutItem(currentPkg, cleanUserId, cleanServer);
    onClose();

    if (typeof onProceedCheckout === 'function') {
      onProceedCheckout(checkoutItem);
    }
  };

  return (
    <div
      className="modal-overlay active"
      id="wuwaBuyModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box modal-box-redesign mlbb-buy-modal-box wuwa-buy-modal-box">
        <button className="modal-close-btn" onClick={onClose} aria-label="Tutup">
          <i className="fa-solid fa-xmark"></i>
        </button>

        {/* Modal Header */}
        <div className="modal-header-centered roblox-modal-header">
          <div className="trx-header-icon-wrap mlbb-header-icon">
            <img
              src={WUWA_LUNITE_IMAGE_URL}
              alt="Wuthering Waves Lunites"
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '14px' }}
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/wuwa-banner.jpg')) {
                  e.currentTarget.src = '/wuwa-banner.jpg';
                }
              }}
            />
          </div>
          <div className="modal-header-badges">
            <span className="modal-tag">WUTHERING WAVES</span>
            <span className={`badge-status ${currentPkg.badgeClass}`}>
              {currentPkg.badge}
            </span>
          </div>
          <h3 className="modal-title-centered">Top Up Lunites Wuthering Waves</h3>
          <p className="roblox-modal-desc">
            Isi nominal {currentPkg.name} sebelum memasukkan ke Keranjang atau Bayar Sekarang.
          </p>
        </div>

        <form onSubmit={handleBayarSekarang} className="roblox-buy-form">
          {/* 1. Masukan Data Akun Wuthering Waves: User ID & Server */}
          <div className="mlbb-account-box">
            <div className="mlbb-account-box-header">
              <span className="mlbb-account-step-pill">
                <i className="fa-solid fa-user-check"></i> Masukan Data Akun
              </span>
              {cleanUserId && cleanServer && (
                <span className="roblox-verified-badge">
                  <i className="fa-solid fa-circle-check"></i> ID: {cleanUserId} ({cleanServer})
                </span>
              )}
            </div>

            <div className="mlbb-account-fields-grid">
              <div className="mlbb-account-field">
                <label className="mlbb-account-label" htmlFor="wuwaModalUserIdInput">
                  User ID
                </label>
                <input
                  ref={userIdInputRef}
                  id="wuwaModalUserIdInput"
                  type="text"
                  inputMode="numeric"
                  className={`mlbb-account-input ${cleanUserId.length >= 4 ? 'is-valid' : ''}`}
                  placeholder="Masukkan User ID"
                  value={wuwaUserId}
                  onChange={(e) => setWuwaUserId(e.target.value.replace(/\D/g, ''))}
                />
              </div>

              <div className="mlbb-account-field">
                <label className="mlbb-account-label" htmlFor="wuwaModalServerInput">
                  Server
                </label>
                <select
                  id="wuwaModalServerInput"
                  className={`mlbb-account-input wuwa-server-select ${cleanServer ? 'is-valid' : ''}`}
                  value={wuwaServer}
                  onChange={(e) => setWuwaServer(e.target.value)}
                >
                  {WUWA_SERVERS.map((srv) => (
                    <option key={srv} value={srv}>
                      {srv}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <ul className="mlbb-account-notes">
              <li>Pastikan <strong>User ID</strong> dan pilihan <strong>Server</strong> sesuai dengan akun Wuthering Waves Anda.</li>
              <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
            </ul>
          </div>

          {/* 2. Paket Lunites */}
          <div className="roblox-form-section">
            <label className="roblox-form-label-header">
              <span>
                <i className="fa-solid fa-star text-cyan"></i> Paket Tersedia:
              </span>
              <span className="roblox-current-deco-symbol">{WUWA_PACKAGES.length} Paket</span>
            </label>
            <div className="roblox-packages-grid single-pkg">
              {WUWA_PACKAGES.map((pkg) => {
                const isSelected = selectedPkgId === pkg.id;
                return (
                  <div
                    key={pkg.id}
                    className={`roblox-pkg-card wuwa-modal-pkg-card ${isSelected ? 'active' : ''}`}
                    onClick={() => setSelectedPkgId(pkg.id)}
                  >
                    <div className="roblox-pkg-thumb-sm wuwa-pkg-thumb-sm">
                      <img
                        src={WUWA_LUNITE_IMAGE_URL}
                        alt={pkg.name}
                        onError={(e) => {
                          if (!e.currentTarget.src.endsWith('/wuwa-banner.jpg')) {
                            e.currentTarget.src = '/wuwa-banner.jpg';
                          }
                        }}
                      />
                    </div>
                    <div className="roblox-pkg-meta wuwa-pkg-meta">
                      <span className="roblox-pkg-name">{pkg.name}</span>
                      <span className="roblox-pkg-price">{formatRupiah(pkg.price)}</span>
                    </div>
                    <i className={isSelected ? 'fa-solid fa-circle-check text-cyan wuwa-pkg-check' : 'fa-regular fa-circle wuwa-pkg-check'}></i>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Summary Box */}
          <div className="roblox-order-summary-box">
            <div className="summary-row">
              <span className="summary-label">Produk:</span>
              <strong className="summary-val">{currentPkg.name}</strong>
            </div>
            <div className="summary-row">
              <span className="summary-label">Data Akun (User ID &amp; Server):</span>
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
