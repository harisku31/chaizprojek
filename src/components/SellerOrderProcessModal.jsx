import React, { useEffect, useState } from 'react';
import { compressImageFile, formatRupiah } from '../utils/format';
import {
  getSellerCategoryLabel,
  getSellerProcessBadgeInfo,
  isValidPhotoUrl,
  normalizeSellerProductCategory,
  processSellerOrderSynced
} from '../utils/sellerStores';
import { formatCustomerUsernameDisplay, getChatPortalUrl } from '../utils/directChats';

export default function SellerOrderProcessModal({
  isOpen,
  onClose,
  order,
  matchedProduct = null,
  sellerId,
  onProcessed,
  onOpenBuyerChat,
  onShowToast
}) {
  const normCat = normalizeSellerProductCategory(matchedProduct?.category || order?.productCategory);
  const procInfo = getSellerProcessBadgeInfo(normCat, matchedProduct?.deliveryMode || order?.deliveryMode);
  const stockItems = Array.isArray(matchedProduct?.stockItems) ? matchedProduct.stockItems : [];
  const hasInstantStock = stockItems.length > 0;
  const isCompleted = order?.status === 'completed';
  const isRejected = order?.status === 'rejected';

  const [modeTab, setModeTab] = useState('manual'); // 'instant' | 'manual' | 'reject'
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [profile, setProfile] = useState('');
  const [pin, setPin] = useState('');
  const [code, setCode] = useState('');
  const [sellerNote, setSellerNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [proofPhotoUrl, setProofPhotoUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen || !order) return;
    setErrorMsg('');
    setSellerNote(order.adminNote || '');
    setRejectReason(order.rejectReason || '');
    setAccount(order.credentials?.account || '');
    setPassword(order.credentials?.password || '');
    setUsername(order.credentials?.username || '');
    setProfile(order.credentials?.profile || '');
    setPin(order.credentials?.pin || '');
    setCode(order.credentials?.code || '');
    setProofPhotoUrl(isValidPhotoUrl(order.adminProofUrl) ? order.adminProofUrl : '');
    if (hasInstantStock && normCat !== 'joki' && !isCompleted && !isRejected) {
      setModeTab('instant');
    } else {
      setModeTab('manual');
    }
  }, [isOpen, order, hasInstantStock, normCat, isCompleted, isRejected]);

  if (!isOpen || !order) return null;

  const buyerLabel = formatCustomerUsernameDisplay(order.customerUsername, order.customerName);
  const payoutAmount = Math.round(Number(order.sellerPayoutAmount || (Number(order.price || 0) * (Number(order.qty) || 1))) || 0);
  const isPaid = Boolean(order.isGatewayPaid) || String(order.paymentStatus || '').toLowerCase().includes('lunas');

  const handleProofUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 900, 1200, 0.72);
      if (!isValidPhotoUrl(compressed)) {
        onShowToast?.('Format foto bukti tidak terbaca. Gunakan JPG/PNG/WebP.', 'fa-triangle-exclamation text-warning');
        return;
      }
      setProofPhotoUrl(compressed);
      onShowToast?.('Foto bukti pengiriman siap dikirim ke pembeli!', 'fa-camera text-success');
    } catch {
      onShowToast?.('Gagal memproses foto bukti pengiriman.', 'fa-triangle-exclamation text-warning');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (submitMode) => {
    setErrorMsg('');
    if (submitMode === 'reject' && !rejectReason.trim()) {
      setErrorMsg('Tuliskan alasan penolakan pesanan terlebih dahulu.');
      return;
    }
    if (submitMode === 'manual' && normCat !== 'joki') {
      const hasAnyVal =
        account.trim() ||
        password.trim() ||
        username.trim() ||
        profile.trim() ||
        pin.trim() ||
        code.trim() ||
        sellerNote.trim() ||
        isValidPhotoUrl(proofPhotoUrl);
      if (!hasAnyVal) {
        setErrorMsg('Isi minimal data akun/code redeem, foto bukti, atau catatan pengiriman untuk pembeli.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const res = await processSellerOrderSynced(order.id, {
        sellerId,
        mode: submitMode,
        credentials: { account, password, username, profile, pin, code },
        sellerNote,
        rejectReason,
        adminProofUrl: isValidPhotoUrl(proofPhotoUrl) ? proofPhotoUrl : null
      });

      if (!res || !res.success) {
        setErrorMsg(res?.error || 'Gagal memproses pesanan. Pastikan backend server aktif.');
        if (res?.code === 'NO_STOCK_ITEM') {
          setModeTab('manual');
        }
        return;
      }

      if (submitMode === 'reject') {
        onShowToast?.(`Pesanan #${order.id} telah ditolak.`, 'fa-ban text-danger');
      } else if (submitMode === 'instant') {
        onShowToast?.(`⚡ Pesanan #${order.id} berhasil diproses INSTAN & stok terpotong otomatis!`, 'fa-bolt text-success');
      } else {
        onShowToast?.(`✅ Pesanan #${order.id} berhasil diproses manual & dikirim ke pembeli!`, 'fa-circle-check text-success');
      }
      onProcessed?.(res);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.message || 'Terjadi kendala saat memproses pesanan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="profile-modal-overlay" style={{ display: 'flex' }}>
      <div className="profile-modal-backdrop" onClick={() => !isSubmitting && onClose?.()}></div>
      <div className="seller-modal-card seller-order-process-modal" style={{ maxWidth: '580px' }}>
        <div className="seller-modal-header">
          <div className="seller-modal-title-wrap">
            <i className="fa-solid fa-inbox text-warning"></i>
            <h3>Proses Pesanan #{order.id}</h3>
          </div>
          <button type="button" className="btn-modal-close" onClick={() => !isSubmitting && onClose?.()}>
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="seller-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Ringkasan Pesanan */}
          <div className="seller-order-modal-summary">
            <div className="summary-top-row">
              <strong>{order.productName}</strong>
              <span className={`wd-status-badge status-${isPaid ? 'approved' : 'pending'}`}>
                {isPaid ? 'Sudah Lunas' : 'Menunggu Bayar'}
              </span>
            </div>
            <div className="summary-meta-grid">
              <span><i className="fa-solid fa-user"></i> Pembeli: <strong>{buyerLabel}</strong></span>
              <span><i className="fa-solid fa-layer-group"></i> Kategori: <strong>{getSellerCategoryLabel(normCat)}</strong></span>
              <span><i className={procInfo.icon}></i> Mode: <strong>{procInfo.label}</strong></span>
              <span><i className="fa-solid fa-boxes-stacked"></i> Jumlah: <strong>{order.qty || 1}x</strong></span>
              <span><i className="fa-solid fa-wallet text-success"></i> Hak Seller: <strong className="text-success">{formatRupiah(payoutAmount)}</strong></span>
              <span><i className="fa-solid fa-receipt"></i> Bayar Total: <strong>{formatRupiah(order.total || payoutAmount)}</strong></span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
              {typeof onOpenBuyerChat === 'function' ? (
                <button
                  type="button"
                  className="btn-seller-order-chat"
                  onClick={() => {
                    onClose?.();
                    onOpenBuyerChat(order);
                  }}
                >
                  <i className="fa-solid fa-comments"></i>
                  <span>Chat Pembeli ({buyerLabel}) di ChatMe</span>
                </button>
              ) : (
                <a
                  href={getChatPortalUrl({
                    buyer: order.userId || order.userKey || '',
                    username: (order.customerUsername || '').replace(/^@+/, ''),
                    order: order.id,
                    product: order.productName || ''
                  })}
                  className="btn-seller-order-chat"
                >
                  <i className="fa-solid fa-comments"></i>
                  <span>Chat Pembeli ({buyerLabel}) di ChatMe</span>
                </a>
              )}
            </div>
          </div>

          {!isCompleted && !isRejected && (
            <div className="seller-process-mode-tabs">
              <button
                type="button"
                className={`process-mode-tab ${modeTab === 'instant' ? 'active is-instant' : ''}`}
                onClick={() => setModeTab('instant')}
                disabled={normCat === 'joki'}
                title={normCat === 'joki' ? 'Kategori Joki diproses via Chat & Manual' : 'Ambil otomatis dari stok restock'}
              >
                <i className="fa-solid fa-bolt"></i>
                <span>Proses Instan ({stockItems.length})</span>
              </button>
              <button
                type="button"
                className={`process-mode-tab ${modeTab === 'manual' ? 'active' : ''}`}
                onClick={() => setModeTab('manual')}
              >
                <i className="fa-solid fa-hand"></i>
                <span>Proses Manual</span>
              </button>
              <button
                type="button"
                className={`process-mode-tab ${modeTab === 'reject' ? 'active is-danger' : ''}`}
                onClick={() => setModeTab('reject')}
              >
                <i className="fa-solid fa-ban"></i>
                <span>Tolak</span>
              </button>
            </div>
          )}

          {isCompleted ? (
            <div className="seller-order-done-box">
              <strong><i className="fa-solid fa-circle-check text-success"></i> Pesanan Sudah Selesai Diproses</strong>
              <div className="done-creds-grid">
                {order.credentials?.account && <div><span>Akun/Email:</span> <strong>{order.credentials.account}</strong></div>}
                {order.credentials?.password && <div><span>Password:</span> <strong>{order.credentials.password}</strong></div>}
                {order.credentials?.username && <div><span>Username:</span> <strong>{order.credentials.username}</strong></div>}
                {order.credentials?.profile && <div><span>Profile:</span> <strong>{order.credentials.profile}</strong></div>}
                {order.credentials?.pin && <div><span>PIN:</span> <strong>{order.credentials.pin}</strong></div>}
                {order.credentials?.code && <div><span>Code Redeem:</span> <strong>{order.credentials.code}</strong></div>}
              </div>
              {order.adminNote && <p style={{ margin: '6px 0 0', fontSize: '0.84rem' }}>Catatan: {order.adminNote}</p>}
              {isValidPhotoUrl(order.adminProofUrl) && (
                <div style={{ marginTop: '10px' }}>
                  <small style={{ display: 'block', marginBottom: '4px', fontWeight: 700 }}>Bukti Pengiriman:</small>
                  <img
                    src={order.adminProofUrl}
                    alt="Bukti Pengiriman Penjual"
                    style={{ maxHeight: '140px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              )}
            </div>
          ) : isRejected ? (
            <div className="seller-form-error-box">
              <i className="fa-solid fa-ban"></i>
              <span>Pesanan ditolak: {order.rejectReason || 'Tidak ada keterangan.'}</span>
            </div>
          ) : modeTab === 'instant' ? (
            <div className="seller-instant-panel">
              {hasInstantStock ? (
                <>
                  <div className="instant-stock-preview">
                    <i className="fa-solid fa-bolt text-warning"></i>
                    <div>
                      <strong>Siap Dikirim Otomatis! ({stockItems.length} Stok Tersedia)</strong>
                      <p>
                        Sistem akan mengambil otomatis <strong>Stok #1</strong> dari gudang restock produk ini, mengirimkannya langsung ke pembeli <strong>{buyerLabel}</strong>, dan mengurangi stok otomatis.
                      </p>
                    </div>
                  </div>
                  <div className="seller-form-group">
                    <label className="seller-form-label">Catatan Tambahan Untuk Pembeli (Opsional)</label>
                    <input
                      type="text"
                      className="seller-form-input"
                      placeholder="Contoh: Jangan ubah password/profile ya kak!"
                      value={sellerNote}
                      onChange={(e) => setSellerNote(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <div className="seller-form-error-box" style={{ background: 'rgba(245, 158, 11, 0.14)', color: '#92400e', borderColor: 'rgba(245, 158, 11, 0.4)' }}>
                  <i className="fa-solid fa-triangle-exclamation"></i>
                  <span>
                    Belum ada stok kredensial instan pada produk ini. Silakan Restock dulu di tab <strong>Kelola Dagangan</strong> atau gunakan tab <strong>Proses Manual</strong>.
                  </span>
                </div>
              )}
            </div>
          ) : modeTab === 'manual' ? (
            <div className="seller-manual-panel">
              {normCat === 'top_up' ? (
                <>
                  <div className="seller-form-group">
                    <label className="seller-form-label">Code Redeem (Opsional untuk ML/langsung masuk)</label>
                    <input
                      type="text"
                      className="seller-form-input"
                      placeholder="Contoh: XXXX-YYYY-ZZZZ (kosongkan jika tidak perlu)"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </div>
                  <div className="seller-form-group">
                    <label className="seller-form-label">Keterangan / Bukti Top Up Masuk *</label>
                    <textarea
                      rows={3}
                      className="seller-form-input"
                      placeholder="Contoh: Diamond sudah masuk ke ID pembeli, silakan cek mailbox game."
                      value={sellerNote}
                      onChange={(e) => setSellerNote(e.target.value)}
                    />
                  </div>
                </>
              ) : normCat === 'joki' ? (
                <div className="seller-form-group">
                  <label className="seller-form-label">Catatan Penyelesaian Joki *</label>
                  <textarea
                    rows={3}
                    className="seller-form-input"
                    placeholder="Contoh: Joki selesai sampai target! Silakan cek akun melalui ChatMe."
                    value={sellerNote}
                    onChange={(e) => setSellerNote(e.target.value)}
                  />
                </div>
              ) : (
                <>
                  <div className="seller-modal-row-2">
                    <div className="seller-form-group">
                      <label className="seller-form-label">Nama Akun / Email</label>
                      <input
                        type="text"
                        className="seller-form-input"
                        placeholder="email@domain.com"
                        value={account}
                        onChange={(e) => setAccount(e.target.value)}
                      />
                    </div>
                    <div className="seller-form-group">
                      <label className="seller-form-label">Password Akun</label>
                      <input
                        type="text"
                        className="seller-form-input"
                        placeholder="Password akun..."
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="seller-modal-row-2">
                    <div className="seller-form-group">
                      <label className="seller-form-label">Profile (Opsional)</label>
                      <input
                        type="text"
                        className="seller-form-input"
                        placeholder="Contoh: Profile 2"
                        value={profile}
                        onChange={(e) => setProfile(e.target.value)}
                      />
                    </div>
                    <div className="seller-form-group">
                      <label className="seller-form-label">PIN (Opsional)</label>
                      <input
                        type="text"
                        className="seller-form-input"
                        placeholder="Contoh: 1234"
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="seller-form-group">
                    <label className="seller-form-label">Username (Opsional)</label>
                    <input
                      type="text"
                      className="seller-form-input"
                      placeholder="Username akun jika diperlukan..."
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                  </div>
                  <div className="seller-form-group">
                    <label className="seller-form-label">Catatan Penjual (Opsional)</label>
                    <input
                      type="text"
                      className="seller-form-input"
                      placeholder="Garansi aktif, mohon jangan ubah data akun."
                      value={sellerNote}
                      onChange={(e) => setSellerNote(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="seller-form-group">
              <label className="seller-form-label">Alasan Penolakan Pesanan *</label>
              <textarea
                rows={3}
                className="seller-form-input"
                placeholder="Contoh: Stok habis / data pembeli salah..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
          )}

          {!isCompleted && !isRejected && modeTab !== 'reject' && (
            <div className="seller-form-group">
              <label className="seller-form-label">Foto Bukti Pengiriman Penjual (Opsional, Sama Seperti Admin)</label>
              <div className="seller-edit-logo-row">
                <label className="btn-seller-logo-pick">
                  <i className="fa-solid fa-camera"></i>
                  <span>{isValidPhotoUrl(proofPhotoUrl) ? 'Ganti Foto Bukti' : 'Upload Foto Bukti'}</span>
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleProofUpload} />
                </label>
                {isValidPhotoUrl(proofPhotoUrl) && (
                  <>
                    <img
                      src={proofPhotoUrl}
                      alt="Bukti Pengiriman"
                      style={{ width: '48px', height: '48px', borderRadius: '8px', objectFit: 'cover', border: '1px solid #cbd5e1' }}
                    />
                    <button
                      type="button"
                      className="btn-seller-logo-reset"
                      onClick={() => setProofPhotoUrl('')}
                    >
                      <i className="fa-solid fa-trash-can"></i> Hapus
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="seller-form-error-box">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <div className="seller-modal-footer">
          <button type="button" className="btn btn-outline" onClick={() => onClose?.()} disabled={isSubmitting}>
            Tutup
          </button>
          {!isCompleted && !isRejected && modeTab === 'instant' && (
            <button
              type="button"
              className="btn-seller-submit"
              style={{ background: 'linear-gradient(135deg, #f97316, #ea580c)' }}
              disabled={isSubmitting || !hasInstantStock}
              onClick={() => handleSubmit('instant')}
            >
              <i className="fa-solid fa-bolt"></i>{' '}
              {isSubmitting ? 'Memproses...' : 'Kirim Instan Sekarang'}
            </button>
          )}
          {!isCompleted && !isRejected && modeTab === 'manual' && (
            <button
              type="button"
              className="btn-seller-submit"
              disabled={isSubmitting}
              onClick={() => handleSubmit('manual')}
            >
              <i className="fa-solid fa-paper-plane"></i>{' '}
              {isSubmitting ? 'Mengirim...' : 'Kirim & Selesaikan Pesanan'}
            </button>
          )}
          {!isCompleted && !isRejected && modeTab === 'reject' && (
            <button
              type="button"
              className="btn-seller-submit"
              style={{ background: '#dc2626' }}
              disabled={isSubmitting}
              onClick={() => handleSubmit('reject')}
            >
              <i className="fa-solid fa-ban"></i>{' '}
              {isSubmitting ? 'Menolak...' : 'Konfirmasi Tolak'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
