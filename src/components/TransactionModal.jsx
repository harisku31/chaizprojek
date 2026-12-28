import React, { useState } from 'react';
import { formatRupiah, copyToClipboard } from '../utils/format';
import { STORE_CLOSURE_CONFIG } from '../data/config';

export default function TransactionModal({
  isOpen,
  onClose,
  transaction,
  onOpenRatingModal,
  onOpenChat,
  chatSummary = null,
  onShowToast
}) {
  const [showPassword, setShowPassword] = useState(false);

  if (!isOpen || !transaction) return null;

  const isCompleted = transaction.status === 'completed';
  const isRejected = transaction.status === 'rejected';
  const isPendingGroupHold = Boolean(
    transaction.pendingGroupClosure ||
      (STORE_CLOSURE_CONFIG.groupClosedPendingOrders && !STORE_CLOSURE_CONFIG.browseOnlyClosed)
  );
  const creds = transaction.credentials || {};
  const hasAnyCreds = !!(
    creds.account ||
    creds.password ||
    creds.username ||
    creds.pin ||
    creds.profile ||
    creds.code
  );

  const handleCopy = async (text, label) => {
    if (!text) return;
    const success = await copyToClipboard(text);
    if (success) {
      onShowToast?.(`${label} berhasil disalin!`, 'fa-copy text-success');
    }
  };

  const formattedDate = new Date(transaction.createdAt).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  return (
    <div
      className="modal-overlay active"
      id="transactionDetailModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box modal-box-redesign trx-modal-box">
        <button className="modal-close-btn" onClick={onClose} aria-label="Tutup">
          <i className="fa-solid fa-xmark"></i>
        </button>

        {/* Modal Header */}
        <div className="modal-header-centered trx-modal-header">
          <div className="trx-header-icon-wrap">
            <i className={`fa-solid ${isCompleted ? 'fa-circle-check text-emerald' : isRejected ? 'fa-circle-xmark text-danger' : 'fa-clock-rotate-left text-amber'}`}></i>
          </div>
          <span className="modal-tag">DETAIL TRANSAKSI PELANGGAN</span>
          <h3 className="modal-title-centered">{transaction.productName}</h3>
          <div className="trx-status-pill-row">
            <span className={`trx-status-badge ${isCompleted ? 'status-completed' : isRejected ? 'status-rejected' : 'status-processing'}`}>
              <i className={`fa-solid ${isCompleted ? 'fa-check-double' : isRejected ? 'fa-circle-xmark' : isPendingGroupHold ? 'fa-hourglass-half' : 'fa-spinner fa-spin'}`}></i>
              {isCompleted
                ? 'Pesanan Berhasil / Terkirim'
                : isRejected
                ? (transaction.refunded || Number(transaction.refundAmount) > 0)
                  ? 'Pesanan Ditolak • Dana Di-Refund'
                  : 'Pesanan Ditolak'
                : isPendingGroupHold
                ? 'Pending Sementara (Grup Tutup)'
                : 'Sedang Diproses Admin'}
            </span>
          </div>
        </div>

        {/* Modal Body */}
        <div className="trx-modal-body">
          {/* 1. Rincian Informasi Pesanan & Garansi */}
          <div className="trx-meta-card">
            <div className="trx-meta-grid">
              <div className="meta-item">
                <span className="meta-label">ID Transaksi:</span>
                <strong className="meta-val id-val">{transaction.id}</strong>
              </div>
              <div className="meta-item">
                <span className="meta-label">Tanggal Transaksi:</span>
                <strong className="meta-val">{formattedDate} WIB</strong>
              </div>
              {transaction.customerUsername && transaction.customerUsername !== '-' && (
                <div
                  className="meta-item"
                  style={
                    transaction.customerRobloxAvatar || transaction.customerMlUserId
                      ? { gridColumn: '1 / -1', background: 'rgba(56, 189, 248, 0.08)', padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(56, 189, 248, 0.3)' }
                      : {}
                  }
                >
                  <span className="meta-label">
                    {transaction.customerMlUserId || String(transaction.productId || '').startsWith('mlbb-')
                      ? 'Akun Mobile Legends (User ID & Zone ID):'
                      : transaction.customerRobloxAvatar
                      ? 'Akun Roblox Penerima Robux:'
                      : 'Username / ID Game Tujuan:'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
                    {transaction.customerRobloxAvatar && (
                      <img
                        src={transaction.customerRobloxAvatar}
                        alt={transaction.customerUsername}
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '50%',
                          border: '2px solid #38bdf8',
                          background: '#0b1329',
                          objectFit: 'cover',
                          boxShadow: '0 0 12px rgba(56, 189, 248, 0.4)'
                        }}
                      />
                    )}
                    <div>
                      <strong className="meta-val text-purple" style={{ color: '#38bdf8', fontSize: '14px', display: 'block' }}>
                        <i className={transaction.customerMlUserId ? 'fa-solid fa-gem' : 'fa-solid fa-at'}></i> {transaction.customerUsername}
                        {transaction.customerRobloxDisplayName && transaction.customerRobloxDisplayName !== transaction.customerUsername && (
                          <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '12px', marginLeft: '6px', fontWeight: 500 }}>
                            ({transaction.customerRobloxDisplayName})
                          </span>
                        )}
                      </strong>
                      {transaction.customerMlUserId && (
                        <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.6)' }}>
                          User ID: {transaction.customerMlUserId} &bull; Zone ID: {transaction.customerMlZoneId}
                        </span>
                      )}
                      {transaction.customerRobloxId && (
                        <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.6)' }}>
                          Roblox User ID: {transaction.customerRobloxId}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
              <div className="meta-item">
                <span className="meta-label">Paket / Durasi:</span>
                <strong className="meta-val text-cyan">{transaction.productDuration}</strong>
              </div>
              <div className="meta-item">
                <span className="meta-label">Waktu Garansi:</span>
                <strong className="meta-val text-emerald">
                  <i className="fa-solid fa-shield-halved"></i> {transaction.warrantyPeriod || 'Garansi Penuh'}
                </strong>
              </div>
              <div className="meta-item">
                <span className="meta-label">Metode Pembayaran:</span>
                <strong className="meta-val">{transaction.paymentMethod}</strong>
              </div>
              <div className="meta-item">
                <span className="meta-label">Total Tagihan:</span>
                <strong className="meta-val text-warning total-val">{formatRupiah(transaction.total)}</strong>
              </div>
            </div>
          </div>

          {/* Status Pembayaran / Verifikasi */}
          {(transaction.isGatewayPaid || transaction.proofUrl === 'JANSPAYMENT_SETTLED' || transaction.proofUrl === 'GATEWAY_SUCCESS' || transaction.proofUrl === 'DOMPET_SETTLED' || transaction.paymentStatus === 'Lunas') ? (
            <div
              className="trx-proof-sent-box"
              style={{
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1), rgba(6, 182, 212, 0.06))',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                borderRadius: '12px',
                padding: '12px 14px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <i className="fa-solid fa-circle-check text-emerald" style={{ fontSize: '1.3rem' }}></i>
                <div>
                  <strong style={{ color: '#10b981', fontSize: '0.88rem', display: 'block' }}>
                    {transaction.proofUrl === 'DOMPET_SETTLED' || String(transaction.paymentMethod || '').toLowerCase().includes('dompet')
                      ? 'Pembayaran Lunas via Saldo Dompet'
                      : 'Pembayaran Terverifikasi Resmi'}
                  </strong>
                  <small style={{ color: '#94a3b8', fontSize: '0.78rem' }}>
                    {transaction.proofUrl === 'DOMPET_SETTLED' || String(transaction.paymentMethod || '').toLowerCase().includes('dompet')
                      ? 'Saldo Dompet terpotong otomatis dan pesanan langsung masuk antrean Admin.'
                      : 'Transaksi telah divalidasi dan pesanan otomatis masuk ke sistem pemrosesan Admin.'}
                  </small>
                </div>
              </div>
            </div>
          ) : (transaction.proofUrl && typeof transaction.proofUrl === 'string' && (transaction.proofUrl.startsWith('data:image') || (transaction.proofUrl.startsWith('http') && !transaction.proofUrl.includes('JANSPAYMENT')))) ? (
            <div className="trx-proof-sent-box">
              <div className="proof-sent-header">
                <i className="fa-solid fa-receipt text-cyan"></i>
                <span>Foto Bukti Pembayaran Terkirim:</span>
              </div>
              <div className="proof-sent-preview">
                <img src={transaction.proofUrl} alt="Bukti Transfer" className="proof-sent-thumb" />
                <div className="proof-sent-details">
                  <strong>{transaction.proofFileName || 'Bukti_Pembayaran.png'}</strong>
                </div>
              </div>
            </div>
          ) : null}

          {/* Foto Bukti Pengiriman dari Admin (Jika Admin melampirkan foto saat kirim pesanan) */}
          {transaction.adminProofUrl && (
            <div
              className="trx-proof-sent-box"
              style={{
                borderColor: 'rgba(16, 185, 129, 0.45)',
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(2, 132, 199, 0.1) 100%)',
                marginTop: '12px'
              }}
            >
              <div className="proof-sent-header" style={{ color: '#34d399' }}>
                <i className="fa-solid fa-camera-retro"></i>
                <span>Foto Bukti Pengiriman / Aktivasi dari Admin:</span>
              </div>
              <div className="proof-sent-preview" style={{ alignItems: 'flex-start' }}>
                <img
                  src={transaction.adminProofUrl}
                  alt="Bukti Pengiriman Admin"
                  className="proof-sent-thumb"
                  style={{
                    width: '85px',
                    height: '85px',
                    borderRadius: '10px',
                    objectFit: 'cover',
                    border: '2px solid #10b981',
                    boxShadow: '0 0 12px rgba(16, 185, 129, 0.35)',
                    cursor: 'pointer'
                  }}
                  onClick={() => window.open(transaction.adminProofUrl, '_blank')}
                  title="Klik untuk melihat foto ukuran penuh"
                />
                <div className="proof-sent-details" style={{ flex: 1 }}>
                  <strong style={{ color: '#ffffff', fontSize: '13px' }}>
                    {transaction.adminProofFileName || 'Bukti_Pengiriman_Admin.png'}
                  </strong>
                  {transaction.adminProofSize && (
                    <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.6)', display: 'block', marginTop: '2px' }}>
                      Ukuran: {transaction.adminProofSize}
                    </span>
                  )}
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-proof-full"
                      onClick={() => window.open(transaction.adminProofUrl, '_blank')}
                    >
                      <i className="fa-solid fa-up-right-from-square"></i> Lihat Ukuran Penuh
                    </button>
                    <a
                      href={transaction.adminProofUrl}
                      download={transaction.adminProofFileName || 'Bukti_Pengiriman_Admin.jpg'}
                      className="btn-proof-dl"
                    >
                      <i className="fa-solid fa-download"></i> Unduh Foto
                    </a>
                  </div>
                  <small className="text-muted" style={{ display: 'block', marginTop: '6px', fontSize: '11px' }}>
                    <i className="fa-solid fa-circle-check text-emerald"></i> Bukti screenshot resmi pengiriman yang dilampirkan langsung oleh Admin.
                  </small>
                </div>
              </div>
            </div>
          )}

          {/* 2. Kolom Kredensial / Akun yang Diberikan Admin */}
          <div className="trx-credentials-section">
            <div className="section-header-row">
              <h4>
                <i className="fa-solid fa-key text-warning"></i> Data Akun & Akses Pengguna
              </h4>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                {isCompleted && (transaction.deliveryMethod === 'instant_auto' || transaction.autoDelivered) && (
                  <span className="badge-status badge-instant-auto">
                    <i className="fa-solid fa-bolt"></i> Instant Auto
                  </span>
                )}
                {isCompleted && (
                  <span className="badge-status badge-guarantee">Siap Digunakan</span>
                )}
              </div>
            </div>

            {isRejected ? (
              <div className="trx-rejected-modal-box">
                <div className="rejected-icon">
                  <i className="fa-solid fa-circle-xmark text-danger"></i>
                </div>
                <div className="rejected-content">
                  <strong className="rejected-title">Pesanan Ditolak oleh Admin</strong>
                  <div className="rejected-reason-card">
                    <span className="rejected-reason-label">Alasan Penolakan:</span>
                    <p className="rejected-reason-val">
                      "{transaction.rejectReason || transaction.adminNote || 'Bukti transfer tidak valid atau stok produk sedang habis.'}"
                    </p>
                  </div>
                  {(transaction.refunded || Number(transaction.refundAmount) > 0) && (
                    <div className="trx-refunded-pill-box is-modal">
                      <i className="fa-solid fa-rotate-left"></i>
                      <div className="trx-refunded-pill-text">
                        <strong>
                          Dana Sudah Di-Refund ({transaction.refundMethod === 'manual' ? 'Manual / Transfer' : 'Otomatis Masuk Dompet'}):{' '}
                          {formatRupiah(Number(transaction.refundAmount) > 0 ? transaction.refundAmount : totalAmount)}
                        </strong>
                        {transaction.refundNote && <span>Catatan Admin: {transaction.refundNote}</span>}
                      </div>
                    </div>
                  )}
                  <p className="rejected-help-text">
                    Jika Anda memiliki kendala atau ingin melakukan konfirmasi transaksi, silakan hubungi Customer Service kami via WhatsApp.
                  </p>
                  <a
                    href={`https://wa.me/6281809730331?text=${encodeURIComponent(`Halo Admin ChaizStore, pesanan saya #${transaction.id} (${transaction.productName}) ditolak dengan alasan: "${transaction.rejectReason || transaction.adminNote || '-'}". Mohon bantuannya.`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-chat-cs-rejected"
                  >
                    <i className="fa-brands fa-whatsapp"></i> Hubungi CS via WhatsApp (0818-0973-0331)
                  </a>
                </div>
              </div>
            ) : !isCompleted ? (
              <div className="trx-processing-box">
                <div className="processing-spinner">
                  <i className="fa-solid fa-hourglass-half fa-spin"></i>
                </div>
                <div className="processing-text">
                  <strong>
                    {isPendingGroupHold ? 'Pesanan Masuk Antrean Pending Sementara' : 'Admin Sedang Menyiapkan Akun Anda'}
                  </strong>
                  <p>
                    {isPendingGroupHold
                      ? 'Pembayaran dan pesanan Anda sudah tercatat aman di sistem. Karena grup ChaizStore sedang ditutup sementara, pesanan berada di antrean Pending Sementara dan akan segera diproses saat grup kembali dibuka.'
                      : 'Pesanan Anda sedang diproses oleh admin. Akun/key Anda akan langsung muncul di kolom ini begitu proses selesai (estimasi 1–5 menit).'}
                  </p>
                </div>
              </div>
            ) : !hasAnyCreds ? (
              <div className="trx-completed-notice-card" style={{ padding: '16px 20px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '12px', textAlign: 'center', margin: '10px 0' }}>
                <i className="fa-solid fa-circle-check text-emerald" style={{ fontSize: '26px', marginBottom: '8px', display: 'block' }}></i>
                <strong style={{ color: '#ffffff', display: 'block', fontSize: '15px' }}>Pesanan Berhasil Diproses</strong>
                <p style={{ color: 'rgba(255,255,255,0.85)', fontSize: '13px', margin: '4px 0 0', lineHeight: 1.5 }}>
                  Pesanan Anda telah diselesaikan oleh Admin ChaizStore. Silakan ikuti panduan pada catatan admin di bawah untuk mengakses layanan Anda.
                </p>
              </div>
            ) : (
              <div className="trx-creds-grid">
                {/* Email / Akun */}
                {creds.account && (
                  <div className="cred-field-card">
                    <div className="cred-info">
                      <span className="cred-label">Akun / Email:</span>
                      <strong className="cred-val">{creds.account}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm btn-copy"
                      onClick={() => handleCopy(creds.account, 'Email Akun')}
                      title="Salin Email"
                    >
                      <i className="fa-solid fa-copy"></i> Salin
                    </button>
                  </div>
                )}

                {/* Password / PW */}
                {creds.password && (
                  <div className="cred-field-card">
                    <div className="cred-info">
                      <span className="cred-label">Password / PW:</span>
                      <strong className="cred-val">
                        {showPassword ? creds.password : '••••••••••••'}
                      </strong>
                    </div>
                    <div className="cred-actions-group">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm btn-toggle-pw"
                        onClick={() => setShowPassword(!showPassword)}
                        title={showPassword ? 'Sembunyikan' : 'Tampilkan'}
                      >
                        <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm btn-copy"
                        onClick={() => handleCopy(creds.password, 'Password')}
                        title="Salin Password"
                      >
                        <i className="fa-solid fa-copy"></i> Salin
                      </button>
                    </div>
                  </div>
                )}

                {/* Username */}
                {creds.username && (
                  <div className="cred-field-card">
                    <div className="cred-info">
                      <span className="cred-label">Username:</span>
                      <strong className="cred-val">{creds.username}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm btn-copy"
                      onClick={() => handleCopy(creds.username, 'Username')}
                      title="Salin Username"
                    >
                      <i className="fa-solid fa-copy"></i> Salin
                    </button>
                  </div>
                )}

                {/* PIN Profil */}
                {creds.pin && (
                  <div className="cred-field-card">
                    <div className="cred-info">
                      <span className="cred-label">PIN Profil:</span>
                      <strong className="cred-val pin-val">{creds.pin}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm btn-copy"
                      onClick={() => handleCopy(creds.pin, 'PIN Profil')}
                      title="Salin PIN"
                    >
                      <i className="fa-solid fa-copy"></i> Salin
                    </button>
                  </div>
                )}

                {/* Profile / Profil Pengguna */}
                {creds.profile && (
                  <div className="cred-field-card">
                    <div className="cred-info">
                      <span className="cred-label">Nama Profile:</span>
                      <strong className="cred-val">{creds.profile}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm btn-copy"
                      onClick={() => handleCopy(creds.profile, 'Nama Profile')}
                      title="Salin Profile"
                    >
                      <i className="fa-solid fa-copy"></i> Salin
                    </button>
                  </div>
                )}

                {/* Code / Key */}
                {creds.code && (
                  <div className="cred-field-card">
                    <div className="cred-info">
                      <span className="cred-label">Kode / Steam Key / Link:</span>
                      <strong className="cred-val code-val">{creds.code}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm btn-copy"
                      onClick={() => handleCopy(creds.code, 'Kode Key')}
                      title="Salin Kode Key"
                    >
                      <i className="fa-solid fa-copy"></i> Salin
                    </button>
                  </div>
                )}

                {/* Daftar Lengkap Akun jika Pembelian Instant Qty > 1 */}
                {Array.isArray(transaction.instantAccounts) && transaction.instantAccounts.length > 1 && (
                  <div className="instant-multi-accounts-box">
                    <div className="instant-multi-header">
                      <i className="fa-solid fa-layer-group text-emerald"></i>
                      <strong>Rincian Semua Akun ({transaction.instantAccounts.length} Akun Instant):</strong>
                    </div>
                    <div className="instant-multi-list">
                      {transaction.instantAccounts.map((item, idx) => (
                        <div key={item.id || idx} className="instant-multi-item">
                          <div className="instant-multi-meta">
                            <span className="instant-multi-badge">Akun #{idx + 1}</span>
                            <div className="instant-multi-line">
                              <span>Email/User:</span>
                              <code>{item.account || item.username || '-'}</code>
                            </div>
                            {item.account && item.username && (
                              <div className="instant-multi-line">
                                <span>User:</span>
                                <code>{item.username}</code>
                              </div>
                            )}
                            <div className="instant-multi-line">
                              <span>Password:</span>
                              <code>{showPassword ? (item.password || '-') : '••••••••'}</code>
                            </div>
                            {item.pin && (
                              <div className="instant-multi-line">
                                <span>PIN:</span>
                                <code>{item.pin}</code>
                              </div>
                            )}
                            {item.durationLabel && (
                              <div className="instant-multi-line">
                                <span>Durasi:</span>
                                <code>{item.durationLabel}</code>
                              </div>
                            )}
                            {item.note && (
                              <div className="instant-multi-note">Info: {item.note}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm btn-copy"
                            onClick={() =>
                              handleCopy(
                                [
                                  item.account ? `Email: ${item.account}` : '',
                                  item.username ? `User: ${item.username}` : '',
                                  item.password ? `Password: ${item.password}` : '',
                                  item.pin ? `PIN: ${item.pin}` : '',
                                  item.durationLabel ? `Durasi: ${item.durationLabel}` : '',
                                  item.note ? `Info: ${item.note}` : ''
                                ]
                                  .filter(Boolean)
                                  .join('\n'),
                                `Akun #${idx + 1}`
                              )
                            }
                          >
                            <i className="fa-solid fa-copy"></i> Salin
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2B. Fitur Chat Transaksi Langsung dengan Admin */}
          {onOpenChat && (
            <div
              className={`trx-open-chat-banner ${(chatSummary?.unreadCount || 0) > 0 ? 'has-unread' : ''}`}
              onClick={() => onOpenChat(transaction)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenChat(transaction);
                }
              }}
            >
              <div className="trx-chat-banner-left">
                <div className="trx-chat-banner-icon">
                  <i className="fa-solid fa-comments"></i>
                  <span className="banner-online-dot"></span>
                </div>
                <div className="trx-chat-banner-text">
                  <div className="banner-title-row">
                    <strong>Chat Langsung dengan Admin</strong>
                    {(chatSummary?.unreadCount || 0) > 0 && (
                      <span className="trx-chat-unread-pill">
                        {chatSummary.unreadCount} Pesan Baru
                      </span>
                    )}
                  </div>
                  <p>
                    {(chatSummary?.unreadCount || 0) > 0 && chatSummary?.lastMessage
                      ? `Balasan Admin: "${chatSummary.lastMessage}"`
                      : chatSummary?.lastMessage
                      ? `Pesan terakhir: "${chatSummary.lastMessage}"`
                      : 'Tanyakan status proses, konfirmasi pembayaran, atau kendala akun langsung di sini.'}
                  </p>
                </div>
              </div>
              <span className="trx-chat-banner-cta">
                <i className="fa-solid fa-comments"></i>
                <span>Chat Admin</span>
              </span>
            </div>
          )}

          {/* 3. Catatan Khusus dari Admin */}
          {transaction.adminNote && (
            <div className="trx-admin-note-box">
              <div className="admin-note-header">
                <i className="fa-solid fa-comment-dots text-cyan"></i>
                <strong>Catatan Khusus dari Admin:</strong>
              </div>
              <p className="admin-note-text">{transaction.adminNote}</p>
            </div>
          )}

          {/* 4. Tampilan Rating jika sudah pernah diberi rating */}
          {transaction.rating && (
            <div className="trx-user-rating-box">
              <div className="user-rating-header">
                <div className="rating-stars">
                  {[...Array(5)].map((_, i) => (
                    <i
                      key={i}
                      className={`fa-solid fa-star ${i < transaction.rating.stars ? 'star-filled' : 'star-empty'}`}
                    ></i>
                  ))}
                </div>
                <span className="rating-tag">Ulasan Anda</span>
              </div>
              <p className="user-rating-comment">"{transaction.rating.comment}"</p>
            </div>
          )}
        </div>

        {/* Modal Actions Footer */}
        <div className="trx-modal-footer">
          {onOpenChat && (
            <button
              type="button"
              className="btn btn-trx-chat"
              onClick={() => onOpenChat(transaction)}
            >
              <i className="fa-solid fa-comments"></i>
              <span>Chat dengan Admin</span>
              {(chatSummary?.unreadCount || 0) > 0 && (
                <span className="trx-btn-badge">{chatSummary.unreadCount}</span>
              )}
            </button>
          )}

          {(isCompleted || Boolean(transaction.isGatewayPaid) || String(transaction.paymentStatus || '').toLowerCase().includes('lunas')) && !transaction.rating && (
            <button
              type="button"
              className="btn btn-primary btn-rating"
              onClick={() => {
                onClose();
                onOpenRatingModal(transaction);
              }}
            >
              <i className="fa-solid fa-star"></i> Beri Rating & Ulasan
            </button>
          )}

          <button type="button" className="btn btn-outline" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
