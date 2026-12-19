import React, { useMemo, useState } from 'react';
import { formatRupiahInput, parseRupiahDigits } from '../utils/format';

const SALARY_PRESETS = [25000, 50000, 100000, 250000, 500000];

/**
 * Mencocokkan akun pengguna terdaftar berdasarkan store ID atau ownerEmail
 */
function findMatchedUserForStore(store, usersList) {
  if (!store || !Array.isArray(usersList)) return null;
  const storeEmail = String(store.ownerEmail || '').toLowerCase().trim();
  return (
    usersList.find(
      (u) =>
        (store.id && (u.id === store.id || u.userId === store.id)) ||
        (storeEmail && u.email && String(u.email).toLowerCase().trim() === storeEmail)
    ) || null
  );
}

/**
 * Mencocokkan seluruh riwayat deposit & gaji milik satu seller toko
 */
function findStoreDeposits(store, depositsList) {
  if (!store || !Array.isArray(depositsList)) return [];
  const storeEmail = String(store.ownerEmail || '').toLowerCase().trim();
  return depositsList.filter((d) => {
    if (!d) return false;
    const dEmail = String(d.userEmail || '').toLowerCase().trim();
    if (d.sellerStoreId && d.sellerStoreId === store.id) return true;
    if (store.id && (d.userId === store.id || d.userKey === store.id)) return true;
    if (storeEmail && dEmail && dEmail === storeEmail) return true;
    return false;
  });
}

function isSalaryDeposit(dep) {
  return (
    dep &&
    (dep.depositType === 'seller_salary' ||
      dep.gateway === 'seller_salary' ||
      dep.paymentMethod === 'Gaji Seller Toko')
  );
}

/**
 * Panel Fitur Khusus Seller Toko & Pembayaran Gaji Dompet di dalam Halaman Deposit Admin
 */
export default function AdminDepositSellerPanel({
  sellerStores = [],
  pendingSellersCount = 0,
  totalAdminStoresCount = 0,
  onOpenSellerTokoTab,
  registeredUsers = [],
  depositsList = [],
  onPaySellerSalary,
  onBackToDeposits,
  onJumpToDepositSearch,
  formatFullDateTime,
  formatTimeAgo
}) {
  const [sellerFilter, setSellerFilter] = useState('all'); // 'all' | 'zero_wallet' | 'has_deposit' | 'paid_salary'
  const [sellerSearch, setSellerSearch] = useState('');
  const [selectedSellerForSalary, setSelectedSellerForSalary] = useState(null);
  const [salaryAmountInput, setSalaryAmountInput] = useState('50.000');
  const [salaryNoteInput, setSalaryNoteInput] = useState('Gaji Seller Toko ChaizStore');
  const [isPayingSalary, setIsPayingSalary] = useState(false);

  // Gabungkan data Seller Toko terdaftar + Saldo Dompet (termasuk Rp 0) + Riwayat Deposit/Gaji
  const enrichedSellers = useMemo(() => {
    const safeStores = Array.isArray(sellerStores) ? sellerStores.filter(Boolean) : [];
    return safeStores.map((store) => {
      const matchedUser = findMatchedUserForStore(store, registeredUsers);
      const currentBalance =
        matchedUser && matchedUser.chaizMoney != null ? Number(matchedUser.chaizMoney) || 0 : 0;
      const storeDeposits = findStoreDeposits(store, depositsList);
      const salaryHistory = storeDeposits.filter(
        (d) => isSalaryDeposit(d) && d.status === 'approved'
      );
      const topupDeposits = storeDeposits.filter((d) => !isSalaryDeposit(d));
      const pendingDepositsCount = topupDeposits.filter((d) => d.status === 'pending').length;
      const totalSalaryPaid = salaryHistory.reduce(
        (sum, d) => sum + (Number(d.creditedAmount || d.amount) || 0),
        0
      );

      return {
        store,
        matchedUser,
        currentBalance,
        isZeroBalance: currentBalance === 0,
        topupDeposits,
        topupCount: topupDeposits.length,
        pendingDepositsCount,
        latestTopup: topupDeposits[0] || null,
        salaryHistory,
        salaryCount: salaryHistory.length,
        totalSalaryPaid
      };
    });
  }, [sellerStores, registeredUsers, depositsList]);

  const sellerStats = useMemo(() => {
    let zeroWalletCount = 0;
    let withDepositCount = 0;
    let paidSalarySellers = 0;
    let totalSalaryDistributed = 0;

    enrichedSellers.forEach((item) => {
      if (item.isZeroBalance) zeroWalletCount += 1;
      if (item.topupCount > 0) withDepositCount += 1;
      if (item.salaryCount > 0) paidSalarySellers += 1;
      totalSalaryDistributed += item.totalSalaryPaid;
    });

    return {
      totalSellers: enrichedSellers.length,
      zeroWalletCount,
      withDepositCount,
      paidSalarySellers,
      totalSalaryDistributed
    };
  }, [enrichedSellers]);

  const filteredSellers = useMemo(() => {
    const q = (sellerSearch || '').trim().toLowerCase();
    return enrichedSellers.filter((item) => {
      if (sellerFilter === 'zero_wallet' && !item.isZeroBalance) return false;
      if (sellerFilter === 'has_deposit' && item.topupCount === 0) return false;
      if (sellerFilter === 'paid_salary' && item.salaryCount === 0) return false;

      if (!q) return true;
      const st = item.store;
      const u = item.matchedUser;
      const hay = [
        st.storeName,
        st.ownerName,
        st.ownerEmail,
        st.ownerUsername,
        st.phone,
        st.categoryLabel,
        u?.name,
        u?.email,
        u?.username
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedSellers, sellerFilter, sellerSearch]);

  // Deteksi jika Admin mencari akun pengguna yang belum mendaftar sebagai Seller Toko
  const unmatchedNonSellerUser = useMemo(() => {
    const q = (sellerSearch || '').trim().toLowerCase();
    if (!q || filteredSellers.length > 0) return null;
    return (registeredUsers || []).find((u) => {
      if (!u) return false;
      const hay = [u.name, u.email, u.username, u.whatsapp]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
      return !enrichedSellers.some(
        (s) =>
          s.store.id === u.id ||
          (s.store.ownerEmail &&
            u.email &&
            s.store.ownerEmail.toLowerCase() === u.email.toLowerCase())
      );
    }) || null;
  }, [sellerSearch, filteredSellers.length, registeredUsers, enrichedSellers]);

  const recentSalaryPayouts = useMemo(() => {
    return (Array.isArray(depositsList) ? depositsList : [])
      .filter((d) => isSalaryDeposit(d))
      .slice(0, 5);
  }, [depositsList]);

  const handleOpenSalaryModal = (sellerItem) => {
    if (!sellerItem?.store) return;
    setSelectedSellerForSalary(sellerItem);
    setSalaryAmountInput('50.000');
    setSalaryNoteInput(`Gaji Seller Toko • ${sellerItem.store.storeName}`);
  };

  const handleSubmitSalary = async (e) => {
    e.preventDefault();
    if (!selectedSellerForSalary || isPayingSalary) return;

    const numAmount = parseRupiahDigits(salaryAmountInput);
    if (isNaN(numAmount) || numAmount < 1) return;

    setIsPayingSalary(true);
    try {
      const ok = await onPaySellerSalary?.({
        sellerStore: selectedSellerForSalary.store,
        userRecord: selectedSellerForSalary.matchedUser,
        amount: numAmount,
        salaryNote: salaryNoteInput.trim() || 'Pembayaran Gaji Seller Toko'
      });
      if (ok) {
        setSelectedSellerForSalary(null);
      }
    } finally {
      setIsPayingSalary(false);
    }
  };

  return (
    <div className="seller-deposit-panel">
      {/* Banner Info Fitur Khusus Seller */}
      <section className="seller-feature-banner">
        <div className="seller-banner-left">
          <div className="seller-banner-icon">
            <i className="fa-solid fa-store"></i>
          </div>
          <div>
            <h3>Fitur Khusus Seller Toko & Pembayaran Gaji Dompet</h3>
            <p>
              Memantau saldo Dompet seluruh <strong>Seller Toko terdaftar</strong> (termasuk akun Seller dengan saldo{' '}
              <strong className="seller-zero-inline">Rp 0</strong> maupun saat mengajukan deposit), serta membayarkan{' '}
              <strong>Gaji Seller</strong> langsung ke Dompet mereka. Pembayaran gaji hanya berlaku untuk akun yang sudah terdaftar menjadi Seller Toko.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          {typeof onOpenSellerTokoTab === 'function' && (
            <button
              type="button"
              className="admin-action-btn"
              onClick={onOpenSellerTokoTab}
              style={{
                background: pendingSellersCount > 0 ? 'linear-gradient(135deg, #f59e0b, #d97706)' : undefined,
                color: pendingSellersCount > 0 ? '#ffffff' : undefined,
                border: pendingSellersCount > 0 ? '1px solid rgba(245, 158, 11, 0.5)' : undefined
              }}
            >
              <i className="fa-solid fa-clipboard-check"></i>
              <span>
                Menu Seller Toko
                {pendingSellersCount > 0
                  ? ` (${pendingSellersCount} Pending ACC)`
                  : totalAdminStoresCount > 0
                  ? ` (${totalAdminStoresCount})`
                  : ''}
              </span>
            </button>
          )}
          <button
            type="button"
            className="admin-action-btn seller-back-btn"
            onClick={onBackToDeposits}
          >
            <i className="fa-solid fa-arrow-left"></i>
            <span>Kembali ke Daftar Deposit</span>
          </button>
        </div>
      </section>

      {/* Stat Cards Fitur Seller */}
      <section className="admin-stats-grid orders-stats-grid">
        <div
          className={`admin-stat-card ${sellerFilter === 'all' ? 'active-filter' : ''}`}
          onClick={() => setSellerFilter('all')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#34d399' }}>
            <i className="fa-solid fa-store"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Seller Toko Terdaftar</span>
            <strong className="stat-value">{sellerStats.totalSellers}</strong>
          </div>
        </div>

        <div
          className={`admin-stat-card ${sellerFilter === 'zero_wallet' ? 'active-filter' : ''}`}
          onClick={() => setSellerFilter('zero_wallet')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(245, 158, 11, 0.16)', color: '#fbbf24' }}>
            <i className="fa-solid fa-wallet"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Seller Saldo Dompet Rp 0</span>
            <strong className="stat-value text-warning">{sellerStats.zeroWalletCount}</strong>
          </div>
        </div>

        <div
          className={`admin-stat-card ${sellerFilter === 'has_deposit' ? 'active-filter' : ''}`}
          onClick={() => setSellerFilter('has_deposit')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(6, 182, 212, 0.16)', color: '#22d3ee' }}>
            <i className="fa-solid fa-money-bill-transfer"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Seller Ada Transaksi Depo</span>
            <strong className="stat-value text-cyan">{sellerStats.withDepositCount}</strong>
          </div>
        </div>

        <div
          className={`admin-stat-card ${sellerFilter === 'paid_salary' ? 'active-filter' : ''}`}
          onClick={() => setSellerFilter('paid_salary')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(139, 92, 246, 0.16)', color: '#c084fc' }}>
            <i className="fa-solid fa-hand-holding-dollar"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Total Gaji Seller Dibayar</span>
            <strong className="stat-value text-cyan" style={{ fontSize: '1.12rem' }}>
              Rp {sellerStats.totalSalaryDistributed.toLocaleString('id-ID')}
            </strong>
          </div>
        </div>
      </section>

      {/* Filter Pills & Search */}
      <section className="admin-filter-bar">
        <div className="filter-pill-group">
          <button
            type="button"
            className={`filter-pill ${sellerFilter === 'all' ? 'active' : ''}`}
            onClick={() => setSellerFilter('all')}
          >
            Semua Seller ({sellerStats.totalSellers})
          </button>
          <button
            type="button"
            className={`filter-pill ${sellerFilter === 'zero_wallet' ? 'active' : ''}`}
            onClick={() => setSellerFilter('zero_wallet')}
          >
            <span className="pill-dot warning"></span>
            Dompet Rp 0 ({sellerStats.zeroWalletCount})
          </button>
          <button
            type="button"
            className={`filter-pill ${sellerFilter === 'has_deposit' ? 'active' : ''}`}
            onClick={() => setSellerFilter('has_deposit')}
          >
            <span className="pill-dot success"></span>
            Ada Deposit ({sellerStats.withDepositCount})
          </button>
          <button
            type="button"
            className={`filter-pill ${sellerFilter === 'paid_salary' ? 'active' : ''}`}
            onClick={() => setSellerFilter('paid_salary')}
          >
            <span className="pill-dot" style={{ background: '#c084fc' }}></span>
            Sudah Terima Gaji ({sellerStats.paidSalarySellers})
          </button>
        </div>

        <div className="search-input-wrap">
          <i className="fa-solid fa-magnifying-glass search-icon"></i>
          <input
            type="text"
            placeholder="Cari nama toko, owner seller, email, atau WhatsApp..."
            value={sellerSearch}
            onChange={(e) => setSellerSearch(e.target.value)}
            className="admin-search-input"
          />
          {sellerSearch && (
            <button
              type="button"
              className="clear-search-btn"
              onClick={() => setSellerSearch('')}
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          )}
        </div>
      </section>

      {/* Daftar Seller Toko Terdaftar */}
      <section className="admin-orders-list-section">
        {filteredSellers.length === 0 ? (
          <div className="admin-empty-state">
            {unmatchedNonSellerUser ? (
              <>
                <i className="fa-solid fa-user-lock" style={{ color: '#f59e0b' }}></i>
                <h3>Akun Belum Terdaftar Sebagai Seller Toko</h3>
                <p>
                  Akun <strong>{unmatchedNonSellerUser.name || unmatchedNonSellerUser.email}</strong> (Saldo Dompet:{' '}
                  <strong>Rp {(Number(unmatchedNonSellerUser.chaizMoney) || 0).toLocaleString('id-ID')}</strong>) belum membuka Toko di menu{' '}
                  <em>Toko Saya / Mulai Jualan</em>, sehingga <strong>tidak dapat dibayarkan gaji seller</strong>.
                </p>
              </>
            ) : (
              <>
                <i className="fa-solid fa-store-slash"></i>
                <h3>Belum Ada Seller Toko Pada Filter Ini</h3>
                <p>
                  Hanya akun yang telah mendaftar di fitur <strong>Mulai Jualan / Toko Seller</strong> yang akan muncul di daftar gaji khusus Seller ini.
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="admin-orders-table-wrapper desktop-table-only">
              <table className="admin-orders-table">
                <thead>
                  <tr>
                    <th>Toko Seller & Kategori</th>
                    <th>Akun Pemilik Seller</th>
                    <th>Saldo Dompet Saat Ini</th>
                    <th>Transaksi Deposit & Gaji</th>
                    <th style={{ textAlign: 'center' }}>Aksi Bayar Gaji</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSellers.map((item) => {
                    const { store, matchedUser, currentBalance, isZeroBalance, topupCount, pendingDepositsCount, totalSalaryPaid, salaryCount } = item;
                    const avatar = matchedUser?.picture || matchedUser?.photoURL || store.avatar;
                    const joinedDate = formatFullDateTime ? formatFullDateTime(store.createdAt) : null;

                    return (
                      <tr key={store.id} className={pendingDepositsCount > 0 ? 'order-row-urgent' : ''}>
                        <td>
                          <div className="seller-store-cell">
                            <div className="seller-store-badge-row">
                              <strong className="seller-store-title">
                                <i className="fa-solid fa-store"></i>
                                {store.storeName}
                              </strong>
                              <span className={`seller-status-chip ${store.status === 'open' ? 'is-open' : 'is-closed'}`}>
                                {store.status === 'open' ? 'Toko Buka' : 'Tutup'}
                              </span>
                            </div>
                            <div className="seller-store-sub">
                              <span>{store.categoryLabel || 'Produk Digital'}</span>
                              {store.city && <span>• {store.city}</span>}
                            </div>
                            {joinedDate && (
                              <div className="depo-relative-text">
                                Terdaftar {formatTimeAgo ? formatTimeAgo(store.createdAt) : joinedDate.dateFormatted}
                              </div>
                            )}
                          </div>
                        </td>

                        <td>
                          <div className="depo-user-cell">
                            <div className="depo-user-avatar-wrap">
                              {avatar ? (
                                <img
                                  src={avatar}
                                  alt={store.ownerName || store.storeName}
                                  className="depo-user-avatar"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => { e.target.style.display = 'none'; }}
                                />
                              ) : (
                                <div className="depo-user-initial">
                                  {(store.ownerName || store.storeName || 'S').charAt(0).toUpperCase()}
                                </div>
                              )}
                            </div>
                            <div className="depo-user-details">
                              <strong className="depo-user-name">{matchedUser?.name || store.ownerName || 'Seller'}</strong>
                              <span className="depo-user-email">{matchedUser?.email || store.ownerEmail || '-'}</span>
                              {(matchedUser?.whatsapp || store.phone) && (
                                <a
                                  href={`https://wa.me/${String(matchedUser?.whatsapp || store.phone).replace(/\D/g, '')}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="depo-user-phone"
                                >
                                  <i className="fa-brands fa-whatsapp"></i> {matchedUser?.whatsapp || store.phone}
                                </a>
                              )}
                            </div>
                          </div>
                        </td>

                        <td>
                          <div className="seller-wallet-box">
                            <div className={`user-current-chaizmoney-badge ${isZeroBalance ? 'is-zero' : ''}`}>
                              <i className="fa-solid fa-wallet text-cyan"></i>
                              <span className="badge-label">Dompet:</span>
                              <strong>Rp {currentBalance.toLocaleString('id-ID')}</strong>
                            </div>
                            {isZeroBalance && (
                              <span className="seller-zero-note">
                                Saldo masih Rp 0 (belum terisi)
                              </span>
                            )}
                          </div>
                        </td>

                        <td>
                          <div className="seller-tx-summary">
                            <div className="seller-tx-line">
                              <span>Deposit Akun:</span>
                              <strong>
                                {topupCount > 0 ? `${topupCount}x transaksi` : 'Belum ada depo'}
                              </strong>
                            </div>
                            {pendingDepositsCount > 0 && onJumpToDepositSearch && (
                              <button
                                type="button"
                                className="seller-pending-link"
                                onClick={() => onJumpToDepositSearch(store.ownerEmail || store.ownerName || store.storeName)}
                              >
                                <i className="fa-solid fa-bell"></i>
                                <span>{pendingDepositsCount} Depo Menunggu Cek</span>
                              </button>
                            )}
                            <div className="seller-tx-line">
                              <span>Gaji Diterima:</span>
                              <strong className={salaryCount > 0 ? 'text-success' : ''}>
                                Rp {totalSalaryPaid.toLocaleString('id-ID')} ({salaryCount}x)
                              </strong>
                            </div>
                          </div>
                        </td>

                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="btn-pay-seller-salary"
                            onClick={() => handleOpenSalaryModal(item)}
                            title={`Bayar gaji khusus seller ${store.storeName}`}
                          >
                            <i className="fa-solid fa-hand-holding-dollar"></i>
                            <span>Bayar Gaji</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Seller Cards */}
            <div className="mobile-cards-only">
              {filteredSellers.map((item) => {
                const { store, matchedUser, currentBalance, isZeroBalance, topupCount, totalSalaryPaid, salaryCount } = item;
                const avatar = matchedUser?.picture || matchedUser?.photoURL || store.avatar;

                return (
                  <article key={`mseller-${store.id}`} className="mobile-record-card is-online">
                    <div className="mcard-head">
                      <div className="mcard-id-group">
                        <span className="mcard-id-code">
                          <i className="fa-solid fa-store"></i> {store.storeName}
                        </span>
                        <span className="mcard-subtime">{store.categoryLabel || 'Produk Digital'}</span>
                      </div>
                      <span className={`dash-pill ${store.status === 'open' ? 'is-emerald' : 'is-amber'}`}>
                        {store.status === 'open' ? 'Seller Aktif' : 'Tutup'}
                      </span>
                    </div>

                    <div className="mcard-user-row">
                      {avatar ? (
                        <img src={avatar} alt={store.ownerName || 'Seller'} className="mcard-avatar-img" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="mcard-avatar-init">
                          {(store.ownerName || store.storeName || 'S').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="mcard-user-meta">
                        <strong>{matchedUser?.name || store.ownerName || 'Seller'}</strong>
                        <span>{matchedUser?.email || store.ownerEmail || '-'}</span>
                      </div>
                    </div>

                    <div className="mcard-box">
                      <div className="mcard-price-row">
                        <span className="mcard-price-val">
                          Dompet: Rp {currentBalance.toLocaleString('id-ID')}
                        </span>
                        {isZeroBalance && <span className="dash-pill is-amber">Saldo Rp 0</span>}
                      </div>
                      <div className="mcard-meta-chips">
                        <span className="mcard-chip">
                          <i className="fa-solid fa-money-bill-transfer"></i> Depo: {topupCount}x
                        </span>
                        <span className="mcard-chip">
                          <i className="fa-solid fa-hand-holding-dollar"></i> Gaji: Rp {totalSalaryPaid.toLocaleString('id-ID')} ({salaryCount}x)
                        </span>
                      </div>
                    </div>

                    <div className="mcard-actions">
                      <button
                        type="button"
                        className="mbtn mbtn-primary mbtn-grow"
                        onClick={() => handleOpenSalaryModal(item)}
                      >
                        <i className="fa-solid fa-hand-holding-dollar"></i>
                        <span>Bayar Gaji Seller</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Riwayat Gaji Seller Terbaru */}
      {recentSalaryPayouts.length > 0 && (
        <section className="seller-salary-history-box">
          <div className="seller-history-head">
            <h4>
              <i className="fa-solid fa-clock-rotate-left text-success"></i>
              <span>Riwayat Pembayaran Gaji Seller Terbaru</span>
            </h4>
            <span>Otomatis tercatat di halaman Deposit</span>
          </div>
          <div className="seller-history-list">
            {recentSalaryPayouts.map((pay) => (
              <div key={`gaji-${pay.id}`} className="seller-history-item">
                <div className="seller-history-main">
                  <strong>{pay.sellerStoreName || pay.userName}</strong>
                  <span>{pay.userEmail || pay.customerNote}</span>
                </div>
                <div className="seller-history-right">
                  <strong className="text-success">
                    + Rp {Number(pay.creditedAmount || pay.amount || 0).toLocaleString('id-ID')}
                  </strong>
                  <small>{formatTimeAgo ? formatTimeAgo(pay.createdAt) : 'Baru saja'}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Modal Pembayaran Gaji Khusus Seller Toko */}
      {selectedSellerForSalary && (() => {
        const { store, matchedUser, currentBalance, isZeroBalance } = selectedSellerForSalary;
        const avatar = matchedUser?.picture || matchedUser?.photoURL || store.avatar;
        const inputAmount = parseRupiahDigits(salaryAmountInput);
        const estimatedNewBalance = currentBalance + inputAmount;

        return (
          <div
            className="admin-modal-backdrop"
            onClick={() => !isPayingSalary && setSelectedSellerForSalary(null)}
          >
            <div className="modal-box-credit-deposit seller-salary-modal" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header" style={{ borderBottomColor: 'rgba(16, 185, 129, 0.3)', paddingBottom: '12px' }}>
                <div className="modal-title-wrap">
                  <i className="fa-solid fa-hand-holding-dollar" style={{ color: '#34d399', fontSize: '1.35rem' }}></i>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Bayar Gaji Seller Toko</h3>
                    <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                      Hanya untuk akun terdaftar Seller Toko • Langsung masuk Dompet
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-modal-close"
                  onClick={() => setSelectedSellerForSalary(null)}
                  disabled={isPayingSalary}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <form onSubmit={handleSubmitSalary}>
                <div className="seller-salary-modal-body">
                  <div className="seller-target-card">
                    <div className="seller-target-top">
                      {avatar ? (
                        <img src={avatar} alt={store.ownerName || store.storeName} className="seller-target-avatar" />
                      ) : (
                        <div className="seller-target-initial">
                          {(store.storeName || 'S').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <span className="seller-verified-pill">
                          <i className="fa-solid fa-store"></i> Seller Toko Terdaftar
                        </span>
                        <strong className="seller-target-store">{store.storeName}</strong>
                        <span className="seller-target-owner">
                          {matchedUser?.name || store.ownerName} • {matchedUser?.email || store.ownerEmail || '-'}
                        </span>
                      </div>
                    </div>

                    <div className="seller-balance-preview-grid">
                      <div>
                        <span>Saldo Dompet Saat Ini</span>
                        <strong className={isZeroBalance ? 'text-warning' : ''}>
                          Rp {currentBalance.toLocaleString('id-ID')}
                        </strong>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span>Estimasi Saldo Setelah Gaji</span>
                        <strong className="text-success">
                          Rp {estimatedNewBalance.toLocaleString('id-ID')}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Preset Nominal Cepat */}
                  <div className="seller-preset-wrap">
                    <label>Pilih Nominal Cepat atau Ketik Sendiri:</label>
                    <div className="seller-preset-grid">
                      {SALARY_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`seller-preset-chip ${parseRupiahDigits(salaryAmountInput) === preset ? 'active' : ''}`}
                          onClick={() => setSalaryAmountInput(formatRupiahInput(preset))}
                        >
                          Rp {preset.toLocaleString('id-ID')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="seller-input-group">
                    <label htmlFor="sellerSalaryInput">Nominal Gaji Seller (Rp)</label>
                    <div className="seller-rp-input-wrap">
                      <span>Rp</span>
                      <input
                        id="sellerSalaryInput"
                        type="text"
                        inputMode="numeric"
                        required
                        value={salaryAmountInput}
                        onChange={(e) => setSalaryAmountInput(formatRupiahInput(e.target.value))}
                        placeholder="Contoh: 3.000"
                      />
                    </div>
                  </div>

                  <div className="seller-input-group">
                    <label htmlFor="sellerSalaryNote">Keterangan / Periode Gaji</label>
                    <input
                      id="sellerSalaryNote"
                      type="text"
                      value={salaryNoteInput}
                      onChange={(e) => setSalaryNoteInput(e.target.value)}
                      placeholder="Contoh: Gaji Seller Mingguan / Bonus Penjualan"
                      className="seller-note-input"
                    />
                  </div>

                  <div className="seller-salary-modal-actions">
                    <button
                      type="button"
                      className="admin-modal-btn btn-cancel"
                      onClick={() => setSelectedSellerForSalary(null)}
                      disabled={isPayingSalary}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="admin-modal-btn btn-confirm-salary"
                      disabled={isPayingSalary || inputAmount < 1}
                    >
                      {isPayingSalary ? (
                        <>
                          <i className="fa-solid fa-spinner fa-spin"></i>
                          <span>Mengirim Gaji...</span>
                        </>
                      ) : (
                        <>
                          <i className="fa-solid fa-hand-holding-dollar"></i>
                          <span>Bayar Gaji Rp {inputAmount.toLocaleString('id-ID')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
