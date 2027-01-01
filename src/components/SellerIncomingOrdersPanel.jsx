import React, { useMemo, useState } from 'react';
import SellerOrderProcessModal from './SellerOrderProcessModal';
import { formatRupiah } from '../utils/format';
import {
  getSellerProcessBadgeInfo,
  isValidPhotoUrl,
  normalizeSellerProductCategory,
  processSellerOrderSynced
} from '../utils/sellerStores';
import { formatCustomerUsernameDisplay, getChatPortalUrl } from '../utils/directChats';
import { playUserNoticeSound, playUserRejectSound, playUserSuccessSound } from '../utils/audioNotification';

function buildOrderViewMeta(ord, matchedProd) {
  const normCat = normalizeSellerProductCategory(matchedProd?.category || ord.productCategory);
  const procBadge = getSellerProcessBadgeInfo(normCat, matchedProd?.deliveryMode || ord.deliveryMode);
  const stockItems = Array.isArray(matchedProd?.stockItems) ? matchedProd.stockItems : [];
  const isCompleted = ord.status === 'completed';
  const isRejected = ord.status === 'rejected';
  const isProcessing = !isCompleted && !isRejected;
  const isPaid =
    Boolean(ord.isGatewayPaid) ||
    ord.proofUrl === 'GATEWAY_SUCCESS' ||
    ord.proofUrl === 'CHAIZPAY_SETTLED' ||
    ord.proofUrl === 'JANSPAYMENT_SETTLED' ||
    ord.proofUrl === 'DOMPET_SETTLED' ||
    String(ord.paymentStatus || '').toLowerCase().includes('lunas');
  const buyerHandle = formatCustomerUsernameDisplay(ord.customerUsername, ord.customerName);
  const payoutAmount = Math.round(
    Number(ord.sellerPayoutAmount || Number(ord.price || 0) * (Number(ord.qty) || 1)) || 0
  );
  const hasCreds = Boolean(
    ord.credentials &&
      (ord.credentials.account ||
        ord.credentials.code ||
        ord.credentials.password ||
        ord.credentials.username ||
        ord.credentials.profile ||
        ord.credentials.pin)
  );
  const buyerProofImage = isValidPhotoUrl(ord.proofUrl) ? ord.proofUrl : '';
  const sellerProofImage = isValidPhotoUrl(ord.adminProofUrl) ? ord.adminProofUrl : '';
  const proofPreviewUrl = sellerProofImage || buyerProofImage;

  return {
    normCat,
    procBadge,
    readyStockCount: stockItems.length,
    isCompleted,
    isRejected,
    isProcessing,
    isPaid,
    buyerHandle,
    payoutAmount,
    hasCreds,
    buyerProofImage,
    sellerProofImage,
    proofPreviewUrl
  };
}

/**
 * Panel Pesanan Masuk Khusus Seller (disamakan dengan fitur Pesanan Masuk Admin):
 * - Stats 4 kartu (Total, Menunggu Diproses, Selesai, Total Hak Seller)
 * - Tes Suara Notif & Refresh Realtime
 * - Pencarian + Filter (Semua, Menunggu Diproses, Selesai, Ditolak)
 * - Aksi Admin-style per pesanan: Ceklis Cepat (✓), Tolak Cepat (✕), Kirim/Proses Lengkap (✈), Chat Pembeli (💬), Lihat Bukti Foto (📷)
 */
export default function SellerIncomingOrdersPanel({
  sellerStore = null,
  authUser = null,
  sellerProducts = [],
  incomingOrders = [],
  isLoadingOrders = false,
  onRefreshOrders,
  onOrdersChange,
  onProductUpdated,
  onOpenBuyerChat,
  onShowToast
}) {
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState('all'); // 'all' | 'processing' | 'completed' | 'rejected'
  const [orderToProcess, setOrderToProcess] = useState(null);
  const [proofToPreview, setProofToPreview] = useState(null);
  const [busyOrderId, setBusyOrderId] = useState('');

  const storeId = sellerStore?.id || authUser?.id || '';
  const storeName = sellerStore?.storeName || 'Toko Saya';

  const stats = useMemo(() => {
    const safeList = Array.isArray(incomingOrders) ? incomingOrders : [];
    let processing = 0;
    let completed = 0;
    let rejected = 0;
    let totalPayout = 0;

    safeList.forEach((o) => {
      if (!o) return;
      if (o.status === 'completed') {
        completed += 1;
        totalPayout += Math.round(
          Number(o.sellerPayoutAmount || Number(o.price || 0) * (Number(o.qty) || 1)) || 0
        );
      } else if (o.status === 'rejected') {
        rejected += 1;
      } else {
        processing += 1;
      }
    });

    return {
      total: safeList.length,
      processing,
      completed,
      rejected,
      totalPayout
    };
  }, [incomingOrders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return (Array.isArray(incomingOrders) ? incomingOrders : []).filter((ord) => {
      if (!ord) return false;
      const isDone = ord.status === 'completed';
      const isRej = ord.status === 'rejected';
      if (orderFilter === 'processing' && (isDone || isRej)) return false;
      if (orderFilter === 'completed' && !isDone) return false;
      if (orderFilter === 'rejected' && !isRej) return false;

      if (!q) return true;
      const buyerLabel = formatCustomerUsernameDisplay(ord.customerUsername, ord.customerName).toLowerCase();
      return (
        String(ord.id || '').toLowerCase().includes(q) ||
        String(ord.productName || '').toLowerCase().includes(q) ||
        String(ord.customerName || '').toLowerCase().includes(q) ||
        buyerLabel.includes(q)
      );
    });
  }, [incomingOrders, orderFilter, orderSearch]);

  const applyUpdatedOrder = (updatedTrx, updatedProduct = null) => {
    if (updatedTrx?.id && typeof onOrdersChange === 'function') {
      onOrdersChange((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        return list.some((o) => o && o.id === updatedTrx.id)
          ? list.map((o) => (o && o.id === updatedTrx.id ? updatedTrx : o))
          : [updatedTrx, ...list];
      });
    }
    if (updatedProduct && typeof onProductUpdated === 'function') {
      onProductUpdated(updatedProduct);
    }
  };

  const handleQuickComplete = async (ord, meta) => {
    if (!ord || meta.isCompleted || meta.isRejected || busyOrderId) return;
    const useInstant = meta.readyStockCount > 0 && meta.normCat !== 'joki';
    const confirmText = useInstant
      ? `Proses & selesaikan cepat Pesanan #${ord.id} (${ord.productName}) menggunakan Stok Instan #1 untuk ${meta.buyerHandle}?`
      : `Tandai selesai cepat Pesanan #${ord.id} (${ord.productName}) untuk ${meta.buyerHandle}?`;
    if (!window.confirm(confirmText)) return;

    setBusyOrderId(ord.id);
    try {
      const res = await processSellerOrderSynced(ord.id, {
        sellerId: storeId,
        mode: useInstant ? 'instant' : 'manual',
        credentials: ord.credentials || {},
        sellerNote:
          ord.adminNote ||
          `Pesanan telah selesai diproses cepat oleh toko ${storeName}. Silakan cek detail di halaman Transaksi Anda.`
      });
      if (!res?.success) {
        onShowToast?.(res?.error || 'Gagal menyelesaikan pesanan.', 'fa-triangle-exclamation text-warning');
        return;
      }
      applyUpdatedOrder(res.transaction || res.data, res.updatedProduct);
      playUserSuccessSound();
      onShowToast?.(
        useInstant
          ? `⚡ Pesanan #${ord.id} selesai diproses instan!`
          : `✅ Pesanan #${ord.id} ditandai selesai & diteruskan ke pembeli!`,
        'fa-circle-check text-success'
      );
    } finally {
      setBusyOrderId('');
    }
  };

  const handleQuickReject = async (ord, meta) => {
    if (!ord || meta.isCompleted || meta.isRejected || busyOrderId) return;
    const reason = window.prompt(
      `Tolak Pesanan #${ord.id} (${ord.productName}) dari ${meta.buyerHandle}?\n\nMasukkan alasan penolakan:`,
      'Stok produk habis atau data pembeli tidak valid'
    );
    if (reason === null) return;

    setBusyOrderId(ord.id);
    try {
      const res = await processSellerOrderSynced(ord.id, {
        sellerId: storeId,
        mode: 'reject',
        rejectReason: reason.trim() || 'Pesanan ditolak oleh penjual'
      });
      if (!res?.success) {
        onShowToast?.(res?.error || 'Gagal menolak pesanan.', 'fa-triangle-exclamation text-warning');
        return;
      }
      applyUpdatedOrder(res.transaction || res.data, null);
      playUserRejectSound();
      onShowToast?.(`Pesanan #${ord.id} berhasil ditolak.`, 'fa-ban text-danger');
    } finally {
      setBusyOrderId('');
    }
  };

  const renderChatButton = (ord, meta) => {
    if (typeof onOpenBuyerChat === 'function') {
      return (
        <button
          type="button"
          className="sip-act-btn is-chat"
          title={`Chat ${meta.buyerHandle} di ChatMe`}
          onClick={() => onOpenBuyerChat(ord)}
        >
          <i className="fa-solid fa-comments"></i>
        </button>
      );
    }
    return (
      <a
        href={getChatPortalUrl({
          buyer: ord.userId || ord.userKey || '',
          username: (ord.customerUsername || '').replace(/^@+/, ''),
          order: ord.id,
          product: ord.productName || ''
        })}
        className="sip-act-btn is-chat"
        title={`Chat ${meta.buyerHandle} di ChatMe`}
      >
        <i className="fa-solid fa-comments"></i>
      </a>
    );
  };

  const renderActionButtons = (ord, meta) => (
    <div className="sip-action-group">
      <button
        type="button"
        className="sip-act-btn is-check"
        disabled={!meta.isProcessing || busyOrderId === ord.id}
        onClick={() => handleQuickComplete(ord, meta)}
        title={
          meta.readyStockCount > 0 && meta.normCat !== 'joki'
            ? 'Ceklis Cepat: Kirim Instan Stok #1 & Selesaikan Pesanan'
            : 'Ceklis Cepat: Tandai Pesanan Selesai'
        }
      >
        <i className={`fa-solid ${busyOrderId === ord.id ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
      </button>
      <button
        type="button"
        className="sip-act-btn is-reject"
        disabled={!meta.isProcessing || busyOrderId === ord.id}
        onClick={() => handleQuickReject(ord, meta)}
        title="X Merah: Tolak Pesanan dengan Alasan"
      >
        <i className="fa-solid fa-xmark"></i>
      </button>
      <button
        type="button"
        className="sip-act-btn is-plane"
        onClick={() => setOrderToProcess(ord)}
        title={
          meta.isProcessing
            ? 'Kirim Pesawat: Isi Akun Premium / Code Redeem / Bukti Foto / Instan'
            : 'Lihat Rincian Pengiriman Pesanan'
        }
      >
        <i className={`fa-solid ${meta.isProcessing ? 'fa-paper-plane' : 'fa-eye'}`}></i>
      </button>
      {renderChatButton(ord, meta)}
      {meta.proofPreviewUrl && (
        <button
          type="button"
          className="sip-act-btn is-proof"
          onClick={() => setProofToPreview({ order: ord, url: meta.proofPreviewUrl })}
          title="Lihat Foto Bukti Pengiriman / Pembayaran"
        >
          <i className="fa-solid fa-camera"></i>
        </button>
      )}
    </div>
  );

  return (
    <div className="sip-wrapper">
      {/* Header Utama (Gaya Admin Pesanan Masuk Khusus Seller) */}
      <div className="sip-hero-bar">
        <div className="sip-hero-text">
          <div className="sip-hero-title-row">
            <h2>
              <i className="fa-solid fa-inbox"></i> Pesanan Masuk &amp; Pengiriman Akun
            </h2>
            <span className="sip-seller-only-tag">Khusus Seller • {storeName}</span>
          </div>
          <p>
            Pantau pesanan masuk pelanggan toko secara realtime. Kirim kredensial akun (
            <strong>Email, Password, Username, Profile, PIN, Code Redeem</strong>), bukti foto pengiriman, atau chat
            pembeli langsung.
          </p>
        </div>

        <div className="sip-hero-actions">
          <div className="sip-live-pill">
            <span className="sip-live-dot"></span>
            <span>Cloud Sync Aktif</span>
          </div>
          <button
            type="button"
            className="sip-head-btn"
            onClick={() => {
              playUserNoticeSound();
              onShowToast?.('🔔 Ting! Suara notifikasi pesanan masuk seller aktif.', 'fa-volume-high text-warning');
            }}
          >
            <i className="fa-solid fa-volume-high"></i>
            <span>Tes Suara</span>
          </button>
          <button
            type="button"
            className="sip-head-btn is-orange"
            onClick={() => onRefreshOrders?.()}
            disabled={isLoadingOrders}
          >
            <i className={`fa-solid fa-arrows-rotate ${isLoadingOrders ? 'fa-spin' : ''}`}></i>
            <span>{isLoadingOrders ? 'Memuat...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* 4 Kartu Statistik (Persis Admin Orders Stats) */}
      <div className="sip-stats-grid">
        <div className="sip-stat-card">
          <div className="sip-stat-icon is-blue">
            <i className="fa-solid fa-receipt"></i>
          </div>
          <div>
            <span>Total Semua Pesanan</span>
            <strong>{stats.total}</strong>
            <small>Transaksi toko Anda</small>
          </div>
        </div>
        <div className="sip-stat-card">
          <div className="sip-stat-icon is-orange">
            <i className="fa-solid fa-clock"></i>
          </div>
          <div>
            <span>Menunggu Diproses</span>
            <strong className="text-warning">{stats.processing}</strong>
            <small>Perlu dikirim ke pembeli</small>
          </div>
        </div>
        <div className="sip-stat-card">
          <div className="sip-stat-icon is-green">
            <i className="fa-solid fa-circle-check"></i>
          </div>
          <div>
            <span>Pesanan Selesai</span>
            <strong className="text-success">{stats.completed}</strong>
            <small>Akun sukses terkirim</small>
          </div>
        </div>
        <div className="sip-stat-card">
          <div className="sip-stat-icon is-emerald">
            <i className="fa-solid fa-wallet"></i>
          </div>
          <div>
            <span>Total Hak Seller</span>
            <strong className="text-success">{formatRupiah(stats.totalPayout)}</strong>
            <small>Dari pesanan selesai</small>
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="sip-controls-card">
        <div className="sip-controls-top">
          <div className="sip-search-box">
            <i className="fa-solid fa-magnifying-glass"></i>
            <input
              type="text"
              placeholder="Cari pesanan (ID #TRX, @username pembeli, nama produk)..."
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
            />
            {orderSearch && (
              <button type="button" onClick={() => setOrderSearch('')} aria-label="Hapus pencarian">
                <i className="fa-solid fa-xmark"></i>
              </button>
            )}
          </div>
          <span className="sip-count-pill">
            Menampilkan <strong>{filteredOrders.length}</strong> dari <strong>{incomingOrders.length}</strong> Pesanan
          </span>
        </div>

        <div className="sip-filter-row">
          {[
            { id: 'all', label: 'Semua Pesanan', count: stats.total, icon: 'fa-layer-group' },
            { id: 'processing', label: 'Menunggu Diproses', count: stats.processing, icon: 'fa-hourglass-half' },
            { id: 'completed', label: 'Pesanan Selesai', count: stats.completed, icon: 'fa-circle-check' },
            { id: 'rejected', label: 'Ditolak', count: stats.rejected, icon: 'fa-circle-xmark' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`sip-filter-pill ${orderFilter === tab.id ? 'active' : ''}`}
              onClick={() => setOrderFilter(tab.id)}
            >
              <i className={`fa-solid ${tab.icon}`}></i>
              <span>{tab.label}</span>
              <strong>{tab.count}</strong>
            </button>
          ))}
        </div>
      </div>

      {/* Daftar Pesanan: Tabel Desktop + Kartu Mobile */}
      {isLoadingOrders && incomingOrders.length === 0 ? (
        <div className="sip-empty-state">
          <i className="fa-solid fa-spinner fa-spin"></i>
          <strong>Memuat Pesanan Masuk...</strong>
          <p>Menghubungkan data pesanan toko Anda.</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="sip-empty-state">
          <i className="fa-solid fa-box-open"></i>
          <strong>Belum Ada Pesanan yang Sesuai</strong>
          <p>Saat pelanggan membeli produk toko Anda, pesanan masuk langsung muncul di sini untuk diproses.</p>
        </div>
      ) : (
        <>
          <div className="sip-table-wrap">
            <table className="sip-orders-table">
              <thead>
                <tr>
                  <th>ID &amp; Waktu</th>
                  <th>Pembeli</th>
                  <th>Produk &amp; Proses</th>
                  <th>Hak Seller &amp; Bayar</th>
                  <th>Status</th>
                  <th>Kredensial Terkirim</th>
                  <th>Aksi Seller</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((ord) => {
                  const matchedProd = sellerProducts.find((p) => p && p.id === ord.productId) || null;
                  const meta = buildOrderViewMeta(ord, matchedProd);
                  return (
                    <tr key={ord.id}>
                      <td>
                        <strong className="sip-id-badge">#{ord.id}</strong>
                        <span className="sip-sub-time">
                          {ord.createdAt
                            ? new Date(ord.createdAt).toLocaleString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit'
                              })
                            : '-'}
                        </span>
                      </td>
                      <td>
                        <strong className="sip-buyer-tag">
                          <i className="fa-solid fa-user-circle"></i> {meta.buyerHandle}
                        </strong>
                        <span className="sip-sub-muted">Jumlah: {ord.qty || 1}x</span>
                      </td>
                      <td>
                        <strong className="sip-prod-name">{ord.productName}</strong>
                        <span className={`seller-process-pill ${meta.procBadge.className}`}>
                          <i className={meta.procBadge.icon}></i> {meta.procBadge.label}
                        </span>
                      </td>
                      <td>
                        <strong className="sip-payout-amt">{formatRupiah(meta.payoutAmount)}</strong>
                        <span className={`sip-pay-badge ${meta.isPaid ? 'is-paid' : 'is-wait'}`}>
                          <i className={`fa-solid ${meta.isPaid ? 'fa-circle-check' : 'fa-clock'}`}></i>{' '}
                          {meta.isPaid ? 'Pembayaran Lunas' : 'Menunggu Bayar'}
                        </span>
                        {ord.sellerSettled && (
                          <span className="sip-settled-tag">
                            <i className="fa-solid fa-wallet"></i> Masuk Dompet
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`sip-status-pill ${
                            meta.isProcessing ? 'is-proc' : meta.isRejected ? 'is-rej' : 'is-done'
                          }`}
                        >
                          {meta.isProcessing
                            ? 'Menunggu Diproses'
                            : meta.isRejected
                            ? 'Ditolak'
                            : ord.deliveryMethod === 'seller_instant'
                            ? 'Selesai (Instan)'
                            : 'Selesai Dikirim'}
                        </span>
                        {ord.rating?.stars && (
                          <div className="sip-rating-line">
                            {'★'.repeat(ord.rating.stars)}{'☆'.repeat(5 - ord.rating.stars)} ({ord.rating.stars}/5)
                          </div>
                        )}
                      </td>
                      <td>
                        {meta.hasCreds ? (
                          <div className="sip-creds-mini">
                            {ord.credentials.account && <span>{ord.credentials.account}</span>}
                            {ord.credentials.code && <span>Code: {ord.credentials.code}</span>}
                            {ord.credentials.profile && <small>Profile: {ord.credentials.profile}</small>}
                          </div>
                        ) : (
                          <span className="sip-sub-muted">Belum dikirim</span>
                        )}
                      </td>
                      <td>{renderActionButtons(ord, meta)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="sip-mobile-list">
            {filteredOrders.map((ord) => {
              const matchedProd = sellerProducts.find((p) => p && p.id === ord.productId) || null;
              const meta = buildOrderViewMeta(ord, matchedProd);
              return (
                <article
                  key={`msip-${ord.id}`}
                  className={`sip-mobile-card ${meta.isProcessing ? 'is-proc' : meta.isRejected ? 'is-rej' : 'is-done'}`}
                >
                  <div className="sip-mcard-top">
                    <div>
                      <strong className="sip-id-badge">#{ord.id}</strong>
                      <span className="sip-sub-time">
                        {ord.createdAt
                          ? new Date(ord.createdAt).toLocaleString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit'
                            })
                          : '-'}
                      </span>
                    </div>
                    <span
                      className={`sip-status-pill ${
                        meta.isProcessing ? 'is-proc' : meta.isRejected ? 'is-rej' : 'is-done'
                      }`}
                    >
                      {meta.isProcessing ? 'Perlu Diproses' : meta.isRejected ? 'Ditolak' : 'Selesai'}
                    </span>
                  </div>

                  <strong className="sip-prod-name">{ord.productName} ({ord.qty || 1}x)</strong>

                  <div className="sip-mcard-meta">
                    <span><i className="fa-solid fa-user"></i> {meta.buyerHandle}</span>
                    <span className={`seller-process-pill ${meta.procBadge.className}`}>
                      <i className={meta.procBadge.icon}></i> {meta.procBadge.label}
                    </span>
                    <strong className="text-success">Hak: {formatRupiah(meta.payoutAmount)}</strong>
                    <span className={`sip-pay-badge ${meta.isPaid ? 'is-paid' : 'is-wait'}`}>
                      {meta.isPaid ? 'Lunas' : 'Menunggu Bayar'}
                    </span>
                  </div>

                  {meta.hasCreds && (
                    <div className="sip-creds-mini">
                      {ord.credentials.account && <span>Akun: {ord.credentials.account}</span>}
                      {ord.credentials.code && <span>Code: {ord.credentials.code}</span>}
                    </div>
                  )}

                  <div className="sip-mcard-actions">{renderActionButtons(ord, meta)}</div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Modal Proses Pesanan Lengkap (Instan / Manual / Upload Foto Bukti / Tolak) */}
      <SellerOrderProcessModal
        isOpen={Boolean(orderToProcess)}
        onClose={() => setOrderToProcess(null)}
        order={orderToProcess}
        matchedProduct={
          orderToProcess ? sellerProducts.find((p) => p && p.id === orderToProcess.productId) || null : null
        }
        sellerId={storeId}
        onOpenBuyerChat={onOpenBuyerChat}
        onProcessed={(res) => {
          applyUpdatedOrder(res?.transaction || res?.data, res?.updatedProduct);
        }}
        onShowToast={onShowToast}
      />

      {/* Modal Preview Foto Bukti */}
      {proofToPreview && (
        <div className="profile-modal-overlay" style={{ display: 'flex' }}>
          <div className="profile-modal-backdrop" onClick={() => setProofToPreview(null)}></div>
          <div className="seller-modal-card" style={{ maxWidth: '460px' }}>
            <div className="seller-modal-header">
              <div className="seller-modal-title-wrap">
                <i className="fa-solid fa-image text-warning"></i>
                <h3>Bukti Foto Pesanan #{proofToPreview.order?.id}</h3>
              </div>
              <button type="button" className="btn-modal-close" onClick={() => setProofToPreview(null)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <div className="seller-modal-body" style={{ textAlign: 'center' }}>
              <img
                src={proofToPreview.url}
                alt="Bukti Pesanan"
                style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: '10px', border: '1px solid #cbd5e1' }}
              />
            </div>
            <div className="seller-modal-footer">
              <button type="button" className="btn btn-outline" onClick={() => setProofToPreview(null)}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
