import React, { useState, useRef } from 'react';
import { formatRupiah } from '../utils/format';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from '../data/config';
import BloodStrikeBuyModal, {
  BLOODSTRIKE_BANNER_IMAGE_URL,
  BLOODSTRIKE_GOLD_IMAGE_URL,
  BLOODSTRIKE_PACKAGES,
  buildBloodStrikeCartItem,
  buildBloodStrikeCheckoutItem
} from './BloodStrikeBuyModal';

/**
 * Halaman Khusus Top Up Blood Strike (Golds)
 * Banner ditampilkan cerah penuh tanpa overlay penggelapan sesuai permintaan pengguna.
 */
export default function BloodStrikePage({
  onBackToTopUp,
  onBackToStore,
  onShowToast,
  authUser,
  isBanned = false,
  onOpenBannedModal,
  onAddToCart,
  onProceedCheckout,
  isPurchaseClosed = false
}) {
  const [quickUserId, setQuickUserId] = useState('');
  const [isBuyModalOpen, setIsBuyModalOpen] = useState(false);
  const [selectedPkgId, setSelectedPkgId] = useState('100g');
  const [modalFocusAccount, setModalFocusAccount] = useState(false);

  const userIdRef = useRef(null);

  const guideSteps = [
    {
      num: 1,
      title: 'Pilih Nominal Golds',
      desc: 'Tersedia paket resmi 100 Golds, 200 Gold, hingga 300 Golds.'
    },
    {
      num: 2,
      title: 'Masukkan User ID',
      desc: 'Salin User ID dari profil game Blood Strike Anda tanpa perlu password.'
    },
    {
      num: 3,
      title: 'Checkout & Golds Masuk',
      desc: 'Masukkan Keranjang atau klik Bayar Sekarang, Golds otomatis diproses kilat!'
    }
  ];

  const selectedPkg =
    BLOODSTRIKE_PACKAGES.find((p) => p.id === selectedPkgId) || BLOODSTRIKE_PACKAGES[0];
  const cleanU = quickUserId.trim();
  const isAccountReady = cleanU.length >= 4;

  const handleOpenBuyModal = (pkgId, focusAccount = false) => {
    setSelectedPkgId(pkgId);
    setModalFocusAccount(focusAccount);
    setIsBuyModalOpen(true);
  };

  const handleActionWithPackage = (pkg, mode) => {
    if (isPurchaseClosed) {
      notifyPurchaseClosed(onShowToast);
      return;
    }

    if (isBanned) {
      onOpenBannedModal?.();
      onShowToast?.('Akses Ditolak: Akun Anda sedang di-banned!', 'fa-ban text-danger');
      return;
    }

    setSelectedPkgId(pkg.id);

    if (!isAccountReady) {
      onShowToast?.(
        'Silakan isi Masukan Data Akun (User ID Blood Strike) terlebih dahulu!',
        'fa-id-card text-cyan'
      );
      handleOpenBuyModal(pkg.id, true);
      return;
    }

    if (mode === 'cart') {
      if (typeof onAddToCart === 'function') {
        onAddToCart(buildBloodStrikeCartItem(pkg, cleanU));
      }
      return;
    }

    if (typeof onProceedCheckout === 'function') {
      onProceedCheckout(buildBloodStrikeCheckoutItem(pkg, cleanU));
    } else {
      handleOpenBuyModal(pkg.id, false);
    }
  };

  return (
    <div
      className="roblox-page-container mlbb-page-container bs-page-container"
      style={{ paddingTop: '16px', paddingBottom: '72px' }}
    >
      {/* Hero Section Blood Strike: Banner Terang Penuh (Tanpa Digelapkan) */}
      <div className="catalog-hero-banner bs-page-hero">
        <div className="container">
          {/* Navigation Row */}
          <div className="roblox-page-nav-bar">
            {onBackToTopUp && (
              <button type="button" className="roblox-nav-back-btn" onClick={onBackToTopUp}>
                <i className="fa-solid fa-arrow-left"></i>
                <span>Kembali ke Halaman Top Up</span>
              </button>
            )}
            {onBackToStore && (
              <button type="button" className="roblox-nav-home-btn" onClick={onBackToStore}>
                <i className="fa-solid fa-house"></i>
                <span>Beranda Toko</span>
              </button>
            )}
            <div className="roblox-status-pill">
              <span className="status-pulse-dot"></span>
              <span>Layanan Golds 24 Jam</span>
            </div>
          </div>

          <div className="bs-hero-split">
            <div className="bs-hero-copy">
              <div className="roblox-hero-badges-row">
                <span className="roblox-hero-badge">
                  <i className="fa-solid fa-crosshairs"></i> CHAIZSTORE BLOOD STRIKE
                </span>
                <span className="badge-status badge-bestseller roblox-hero-subbadge">
                  Resmi &amp; Legal 100%
                </span>
              </div>
              <h1 className="topup-hero-title roblox-hero-title">
                Top Up <span className="bs-text-accent">Blood Strike</span>
              </h1>
              <p className="topup-hero-sub roblox-hero-sub">
                Top Up <strong>Golds</strong> Blood Strike resmi, harga termurah, dan proses cepat. Cukup masukkan{' '}
                <strong>User ID</strong> akun Anda tanpa login atau password.
              </p>
              <div className="roblox-hero-stats">
                <div className="topup-stat-item">
                  <i className="fa-solid fa-bolt text-amber"></i>
                  <div>
                    <strong>1 - 3 Menit</strong>
                    <small>Proses Kilat Otomatis</small>
                  </div>
                </div>
                <div className="topup-stat-item">
                  <i className="fa-solid fa-id-card text-cyan"></i>
                  <div>
                    <strong>User ID</strong>
                    <small>Tanpa Login / Password</small>
                  </div>
                </div>
                <div className="topup-stat-item">
                  <i className="fa-solid fa-shield-halved text-emerald"></i>
                  <div>
                    <strong>100% Legal</strong>
                    <small>Bergaransi Resmi</small>
                  </div>
                </div>
              </div>
            </div>

            {/* Banner Utuh Cerah Alami Tanpa Overlay Gelap */}
            <div className="bs-hero-banner-frame">
              <img
                src={BLOODSTRIKE_BANNER_IMAGE_URL}
                alt="Banner Blood Strike ChaizStore"
                className="bs-hero-banner-img"
                loading="eager"
                onError={(e) => {
                  if (!e.currentTarget.src.endsWith('/bloodstrike-banner.jpg')) {
                    e.currentTarget.src = '/bloodstrike-banner.jpg';
                  }
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Main Content: Masukan Data Akun & Panduan di Atas, Menu Golds di Bawah */}
      <div className="container">
        {/* Masukan Data Akun & Panduan Resmi di Atas Menu */}
        <div
          id="bsAccountSection"
          className="mlbb-account-and-guide-grid"
        >
          <div className="mlbb-account-box mlbb-page-account-card">
            <div className="mlbb-account-box-header">
              <span className="mlbb-account-step-pill">
                <i className="fa-solid fa-user-check"></i> Masukan Data Akun
              </span>
              {isAccountReady ? (
                <span className="roblox-verified-badge">
                  <i className="fa-solid fa-circle-check"></i> ID: {cleanU}
                </span>
              ) : (
                <span className="clean-field-badge badge-req">Wajib diisi saat beli</span>
              )}
            </div>

            <div className="mlbb-card-meta-strip" style={{ marginBottom: '12px' }}>
              <span className="mlbb-meta-chip">
                <i className="fa-solid fa-coins text-warning"></i> Paket Dipilih:{' '}
                <strong>{selectedPkg.name}</strong> ({formatRupiah(selectedPkg.price)})
              </span>
            </div>

            <div className="mlbb-account-field">
              <label className="mlbb-account-label" htmlFor="bsQuickUserId">
                User ID Blood Strike
              </label>
              <input
                ref={userIdRef}
                id="bsQuickUserId"
                type="text"
                inputMode="numeric"
                className={`mlbb-account-input ${isAccountReady ? 'is-valid' : ''}`}
                placeholder="Masukkan User ID"
                value={quickUserId}
                onChange={(e) => setQuickUserId(e.target.value.replace(/\D/g, ''))}
              />
            </div>

            <ul className="mlbb-account-notes">
              <li>Cukup masukkan <strong>User ID</strong> yang tampil pada profil Blood Strike Anda.</li>
              <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
            </ul>

            <div className="modal-dual-actions mlbb-page-dual-actions">
              <button
                type="button"
                className={`btn btn-cart-action${isPurchaseClosed ? ' btn-purchase-locked' : ''}`}
                onClick={() => handleActionWithPackage(selectedPkg, 'cart')}
              >
                <i className={`fa-solid ${isPurchaseClosed ? 'fa-lock' : 'fa-cart-plus'}`}></i>{' '}
                {isPurchaseClosed ? `Ditutup s/d ${STORE_CLOSURE_CONFIG.shortDate}` : 'Masukkan Keranjang'}
              </button>
              <button
                type="button"
                className={`btn btn-primary btn-buy-action${isPurchaseClosed ? ' btn-purchase-locked' : ''}`}
                onClick={() => handleActionWithPackage(selectedPkg, 'buy')}
              >
                <i className={`fa-solid ${isPurchaseClosed ? 'fa-lock' : 'fa-bolt'}`}></i>{' '}
                {isPurchaseClosed
                  ? 'Pembelian Ditutup (Jelajah Saja)'
                  : `Bayar Sekarang (${formatRupiah(selectedPkg.price)})`}
              </button>
            </div>
          </div>

          <div className="mlbb-guide-card">
            <div className="mlbb-guide-header">
              <span className="roblox-subheading">
                <i className="fa-solid fa-bolt"></i> PANDUAN RESMI
              </span>
              <h3>Cara Top Up Blood Strike Termurah :</h3>
            </div>
            <ol className="mlbb-steps-list">
              {guideSteps.map((step) => (
                <li key={step.num} className="mlbb-step-item">
                  <span className="mlbb-step-num">{step.num}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Section Header: Menu di Bawah Daftar Akun */}
        <div className="section-title text-center roblox-katalog-header" style={{ marginTop: '34px' }}>
          <span className="roblox-subheading">
            <i className="fa-solid fa-coins"></i> MENU GOLDS BLOOD STRIKE
          </span>
          <h2 className="roblox-section-h2">Pilih Paket Top Up Golds</h2>
          <p className="roblox-section-p">
            Lengkapi <strong>User ID</strong> akun Anda pada bagian atas, lalu pilih paket nominal Golds di bawah ini.
          </p>
        </div>

        {/* Package Cards Grid */}
        <div className="mlbb-packages-catalog-grid">
          {BLOODSTRIKE_PACKAGES.map((pkg) => {
            const isSelected = pkg.id === selectedPkgId;
            return (
              <div
                key={pkg.id}
                className={`mlbb-diamond-card ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedPkgId(pkg.id)}
              >
                <div className="mlbb-card-top-badge">
                  <span className={`badge-status ${pkg.badgeClass}`}>{pkg.badge}</span>
                </div>

                <div className="mlbb-card-thumb-wrap">
                  <img
                    src={BLOODSTRIKE_GOLD_IMAGE_URL}
                    alt={pkg.name}
                    className="mlbb-card-thumb-img"
                    loading="lazy"
                    onError={(e) => {
                      if (!e.currentTarget.src.endsWith('/bloodstrike-banner.jpg')) {
                        e.currentTarget.src = '/bloodstrike-banner.jpg';
                      }
                    }}
                  />
                  <div className="mlbb-card-diamond-title">{pkg.name}</div>
                </div>

                <div className="mlbb-card-meta-strip">
                  <span className="mlbb-meta-chip">
                    <i className="fa-solid fa-coins"></i> {pkg.name}
                  </span>
                </div>

                <div className="product-price-box mlbb-card-price-row">
                  <div>
                    <span className="price-label">Harga Paket</span>
                    <div className="current-price">{formatRupiah(pkg.price)}</div>
                  </div>
                  <span className="price-unit">/ paket</span>
                </div>

                <div className="card-actions mlbb-card-actions-row" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="btn btn-outline mlbb-cart-btn"
                    onClick={() => handleActionWithPackage(pkg, 'cart')}
                    title={isPurchaseClosed ? 'Pembelian Ditutup Sementara' : 'Masukkan ke Keranjang'}
                  >
                    <i className={`fa-solid ${isPurchaseClosed ? 'fa-lock' : 'fa-cart-plus'}`}></i>
                    <span>{isPurchaseClosed ? 'Tutup' : 'Keranjang'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary roblox-buy-btn mlbb-buy-now-btn"
                    onClick={() => handleOpenBuyModal(pkg.id, false)}
                  >
                    <i className={`fa-solid ${isPurchaseClosed ? 'fa-eye' : 'fa-bolt'}`}></i>
                    <span>
                      {isPurchaseClosed ? `Lihat (${formatRupiah(pkg.price)})` : 'Bayar Sekarang'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal Blood Strike */}
      <BloodStrikeBuyModal
        isOpen={isBuyModalOpen}
        onClose={() => setIsBuyModalOpen(false)}
        authUser={authUser}
        isBanned={isBanned}
        onOpenBannedModal={onOpenBannedModal}
        onShowToast={onShowToast}
        onAddToCart={onAddToCart}
        onProceedCheckout={onProceedCheckout}
        initialPackageId={selectedPkgId}
        initialUserId={quickUserId}
        focusAccountInput={modalFocusAccount}
        isPurchaseClosed={isPurchaseClosed}
      />
    </div>
  );
}
