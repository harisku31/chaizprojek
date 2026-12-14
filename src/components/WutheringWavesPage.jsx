import React, { useState, useRef } from 'react';
import { formatRupiah } from '../utils/format';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from '../data/config';
import WutheringWavesBuyModal, {
  WUWA_BANNER_IMAGE_URL,
  WUWA_LUNITE_IMAGE_URL,
  WUWA_PACKAGES,
  WUWA_SERVERS,
  buildWuwaCartItem,
  buildWuwaCheckoutItem
} from './WutheringWavesBuyModal';

/**
 * Halaman Khusus Top Up Wuthering Waves (Lunites)
 */
export default function WutheringWavesPage({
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
  const [quickServer, setQuickServer] = useState('SEA');
  const [isBuyModalOpen, setIsBuyModalOpen] = useState(false);
  const [selectedPkgId, setSelectedPkgId] = useState('60l');
  const [modalFocusAccount, setModalFocusAccount] = useState(false);

  const userIdRef = useRef(null);

  const guideSteps = [
    {
      num: 1,
      title: 'Pilih Nominal Lunites',
      desc: 'Pilih paket 60 Lunites yang tersedia di bawah.'
    },
    {
      num: 2,
      title: 'Masukkan User ID & Server',
      desc: 'Isi User ID akun Wuthering Waves dan pilih Server Anda (SEA, Asia, America, Europe, HMT).'
    },
    {
      num: 3,
      title: 'Checkout & Lunites Masuk',
      desc: 'Masukkan ke Keranjang atau klik Bayar Sekarang, Lunites otomatis diproses!'
    }
  ];

  const selectedPkg = WUWA_PACKAGES.find((p) => p.id === selectedPkgId) || WUWA_PACKAGES[0];
  const cleanU = quickUserId.trim();
  const cleanSrv = quickServer.trim();
  const isAccountReady = cleanU.length >= 4 && cleanSrv.length >= 2;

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
      onShowToast?.('Silakan isi Masukan Data Akun (User ID & Server) terlebih dahulu!', 'fa-id-card text-cyan');
      handleOpenBuyModal(pkg.id, true);
      return;
    }

    if (mode === 'cart') {
      if (typeof onAddToCart === 'function') {
        onAddToCart(buildWuwaCartItem(pkg, cleanU, cleanSrv));
      }
      return;
    }

    if (typeof onProceedCheckout === 'function') {
      onProceedCheckout(buildWuwaCheckoutItem(pkg, cleanU, cleanSrv));
    } else {
      handleOpenBuyModal(pkg.id, false);
    }
  };

  return (
    <div className="roblox-page-container mlbb-page-container wuwa-page-container" style={{ paddingTop: '16px', paddingBottom: '72px' }}>
      {/* Hero Banner Wuthering Waves */}
      <div
        className="catalog-hero-banner roblox-page-hero mlbb-page-hero wuwa-page-hero"
        style={{ position: 'relative', overflow: 'hidden', borderRadius: '0 0 24px 24px', marginBottom: '24px' }}
      >
        <div
          className="hero-bg-overlay"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 0
          }}
        >
          <img
            src={WUWA_BANNER_IMAGE_URL}
            alt="Banner Wuthering Waves ChaizStore"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center',
              opacity: 0.42,
              filter: 'contrast(1.06) brightness(0.75)'
            }}
            onError={(e) => {
              if (!e.currentTarget.src.endsWith('/wuwa-banner.jpg')) {
                e.currentTarget.src = '/wuwa-banner.jpg';
              }
            }}
          />
        </div>
        <div className="topup-hero-overlay" style={{ position: 'absolute', inset: 0, zIndex: 0 }}></div>

        <div className="container" style={{ position: 'relative', zIndex: 1 }}>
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
              <span>Layanan Lunites 24 Jam</span>
            </div>
          </div>

          {/* Banner Title & Info */}
          <div className="roblox-hero-content">
            <div className="roblox-hero-badges-row">
              <span className="roblox-hero-badge">
                <i className="fa-solid fa-star"></i> CHAIZSTORE WUTHERING WAVES
              </span>
              <span className="badge-status badge-bestseller roblox-hero-subbadge">
                Resmi &amp; Legal 100%
              </span>
            </div>
            <h1 className="topup-hero-title roblox-hero-title">
              Top Up <span className="roblox-text-accent">Wuthering Waves</span>
            </h1>
            <p className="topup-hero-sub roblox-hero-sub">
              Top Up <strong>Lunites</strong> Wuthering Waves resmi, aman, dan proses cepat. Cukup masukkan{' '}
              <strong>User ID</strong> dan pilih <strong>Server</strong> akun Anda (tanpa perlu password).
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
                  <strong>User ID &amp; Server</strong>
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
        </div>
      </div>

      {/* Main Content */}
      <div className="container">
        <div className="mlbb-account-and-guide-grid">
          <div className="mlbb-account-box mlbb-page-account-card">
            <div className="mlbb-account-box-header">
              <span className="mlbb-account-step-pill">
                <i className="fa-solid fa-user-check"></i> Masukan Data Akun
              </span>
              {isAccountReady ? (
                <span className="roblox-verified-badge">
                  <i className="fa-solid fa-circle-check"></i> ID: {cleanU} ({cleanSrv})
                </span>
              ) : (
                <span className="clean-field-badge badge-req">Wajib diisi saat beli</span>
              )}
            </div>

            <div className="mlbb-account-fields-grid">
              <div className="mlbb-account-field">
                <label className="mlbb-account-label" htmlFor="wuwaQuickUserId">
                  User ID
                </label>
                <input
                  ref={userIdRef}
                  id="wuwaQuickUserId"
                  type="text"
                  inputMode="numeric"
                  className={`mlbb-account-input ${cleanU.length >= 4 ? 'is-valid' : ''}`}
                  placeholder="Masukkan User ID"
                  value={quickUserId}
                  onChange={(e) => setQuickUserId(e.target.value.replace(/\D/g, ''))}
                />
              </div>

              <div className="mlbb-account-field">
                <label className="mlbb-account-label" htmlFor="wuwaQuickServer">
                  Server
                </label>
                <select
                  id="wuwaQuickServer"
                  className={`mlbb-account-input wuwa-server-select ${cleanSrv ? 'is-valid' : ''}`}
                  value={quickServer}
                  onChange={(e) => setQuickServer(e.target.value)}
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
              <li>Pastikan User ID dan Server sesuai dengan profil in-game Wuthering Waves Anda.</li>
              <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
            </ul>

            {/* Tombol Keranjang & Bayar Sekarang */}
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
                {isPurchaseClosed ? 'Pembelian Ditutup (Jelajah Saja)' : `Bayar Sekarang (${formatRupiah(selectedPkg.price)})`}
              </button>
            </div>
          </div>

          <div className="mlbb-guide-card">
            <div className="mlbb-guide-header">
              <span className="roblox-subheading">
                <i className="fa-solid fa-bolt"></i> PANDUAN RESMI
              </span>
              <h3>Cara Top Up Wuthering Waves Termurah :</h3>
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

        {/* Section Header */}
        <div className="section-title text-center roblox-katalog-header" style={{ marginTop: '34px' }}>
          <span className="roblox-subheading">
            <i className="fa-solid fa-star"></i> MENU LUNITES WUTHERING WAVES
          </span>
          <h2 className="roblox-section-h2">Pilih Paket Top Up Lunites</h2>
          <p className="roblox-section-p">
            Klik paket <strong>{selectedPkg.name}</strong> di bawah untuk langsung melihat detail atau melanjutkan pemesanan.
          </p>
        </div>

        {/* Package Cards Grid */}
        <div className="mlbb-packages-catalog-grid">
          {WUWA_PACKAGES.map((pkg) => {
            const isSelected = pkg.id === selectedPkgId;
            return (
              <div
                key={pkg.id}
                className={`mlbb-diamond-card ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  setSelectedPkgId(pkg.id);
                  handleOpenBuyModal(pkg.id, false);
                }}
              >
                <div className="mlbb-card-top-badge">
                  <span className={`badge-status ${pkg.badgeClass}`}>{pkg.badge}</span>
                </div>

                <div className="mlbb-card-thumb-wrap">
                  <img
                    src={WUWA_LUNITE_IMAGE_URL}
                    alt={pkg.name}
                    className="mlbb-card-thumb-img"
                    loading="lazy"
                    onError={(e) => {
                      if (!e.currentTarget.src.endsWith('/wuwa-banner.jpg')) {
                        e.currentTarget.src = '/wuwa-banner.jpg';
                      }
                    }}
                  />
                  <div className="mlbb-card-diamond-title">{pkg.name}</div>
                </div>

                <div className="mlbb-card-meta-strip">
                  <span className="mlbb-meta-chip">
                    <i className="fa-solid fa-star"></i> {pkg.amount} Lunites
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
                    <span>{isPurchaseClosed ? `Lihat (${formatRupiah(pkg.price)})` : 'Bayar Sekarang'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal Wuthering Waves */}
      <WutheringWavesBuyModal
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
        initialServer={quickServer}
        focusAccountInput={modalFocusAccount}
        isPurchaseClosed={isPurchaseClosed}
      />
    </div>
  );
}
