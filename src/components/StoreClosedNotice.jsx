import React, { useEffect } from 'react';

/**
 * StoreClosedNotice
 * Jendela pemberitahuan penutupan website sementara.
 * Muncul setelah jendela Stop Bullying ditutup, menginformasikan bahwa
 * semua fitur website dinonaktifkan kecuali CS Chaiz AI yang tetap aktif 24 jam.
 */
export default function StoreClosedNotice({
  isOpen = true,
  onClose,
  onOpenCsChat,
  reopeningDate = 'Segera Setelah Perbaikan Selesai',
  browseOnlyMode = true,
  groupClosedPendingMode = false,
  maintenanceMode = true
}) {
  const isDismissible = typeof onClose === 'function';

  useEffect(() => {
    if (!isOpen || !isDismissible) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDismissible, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={`store-closed-backdrop ${isDismissible ? 'is-modal-overlay' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-closed-title"
      onClick={(e) => {
        if (isDismissible && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <style>{`
        .store-closed-backdrop {
          position: fixed;
          inset: 0;
          z-index: 999990;
          min-height: 100vh;
          min-height: 100dvh;
          padding: 20px 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          background:
            radial-gradient(circle at 18% 18%, rgba(236, 72, 153, 0.16), transparent 45%),
            radial-gradient(circle at 82% 82%, rgba(56, 189, 248, 0.14), transparent 48%),
            #070a13;
          user-select: none;
          -webkit-user-select: none;
          overflow-y: auto;
          box-sizing: border-box;
        }

        .store-closed-backdrop.is-modal-overlay {
          background:
            radial-gradient(circle at 18% 18%, rgba(236, 72, 153, 0.18), transparent 46%),
            radial-gradient(circle at 82% 82%, rgba(16, 185, 129, 0.18), transparent 48%),
            rgba(4, 7, 15, 0.84);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
        }

        .store-closed-window {
          position: relative;
          width: 100%;
          max-width: 490px;
          background: rgba(15, 20, 34, 0.96);
          border: 1px solid rgba(255, 255, 255, 0.16);
          border-radius: 24px;
          padding: 32px 26px 26px;
          box-shadow:
            0 32px 80px rgba(0, 0, 0, 0.78),
            inset 0 1px 0 rgba(255, 255, 255, 0.12);
          backdrop-filter: blur(22px);
          -webkit-backdrop-filter: blur(22px);
          text-align: center;
          color: #f8fafc;
          animation: storeClosedPopIn 0.28s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @keyframes storeClosedPopIn {
          from {
            opacity: 0;
            transform: translateY(14px) scale(0.96);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        .store-closed-close-btn {
          position: absolute;
          top: 16px;
          right: 16px;
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(255, 255, 255, 0.08);
          color: #e2e8f0;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 16px;
          cursor: pointer;
          transition: background 0.2s ease, transform 0.2s ease, color 0.2s ease;
        }

        .store-closed-close-btn:hover {
          background: rgba(239, 68, 68, 0.24);
          border-color: rgba(239, 68, 68, 0.48);
          color: #ffffff;
          transform: scale(1.06);
        }

        .store-closed-logo-wrap {
          width: 82px;
          height: 82px;
          margin: 0 auto 14px;
          border-radius: 50%;
          padding: 5px;
          background: linear-gradient(135deg, rgba(236, 72, 153, 0.55), rgba(16, 185, 129, 0.55));
          box-shadow: 0 0 28px rgba(236, 72, 153, 0.26), 0 0 24px rgba(16, 185, 129, 0.22);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .store-closed-logo-wrap img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          border-radius: 50%;
          background: #090d1a;
        }

        .store-closed-status-pill {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 5px 14px;
          border-radius: 999px;
          background: rgba(245, 158, 11, 0.15);
          border: 1px solid rgba(245, 158, 11, 0.38);
          color: #fbbf24;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.75px;
          text-transform: uppercase;
          margin-bottom: 12px;
        }

        .store-closed-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #f59e0b;
          box-shadow: 0 0 10px #f59e0b;
        }

        .store-closed-title {
          margin: 0 0 12px;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 23px;
          font-weight: 800;
          letter-spacing: -0.02em;
          color: #ffffff;
          line-height: 1.24;
        }

        .store-closed-message-box {
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.09);
          border-radius: 14px;
          padding: 13px 15px;
          margin-bottom: 12px;
        }

        .store-closed-message-box p {
          margin: 0;
          font-size: 13.5px;
          line-height: 1.6;
          color: #cbd5e1;
        }

        .store-closed-cs-only-box {
          background: linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(14, 165, 233, 0.14));
          border: 1px solid rgba(16, 185, 129, 0.42);
          border-radius: 14px;
          padding: 13px 15px;
          margin-bottom: 12px;
          text-align: left;
        }

        .store-closed-cs-only-head {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 13px;
          font-weight: 800;
          color: #34d399;
          margin-bottom: 5px;
        }

        .store-closed-cs-pulse {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #10b981;
          box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.25);
          flex-shrink: 0;
        }

        .store-closed-cs-only-box p {
          margin: 0;
          font-size: 12.8px;
          line-height: 1.55;
          color: #e2e8f0;
        }

        .store-closed-reopen-box {
          background: linear-gradient(135deg, rgba(99, 102, 241, 0.16), rgba(56, 189, 248, 0.12));
          border: 1px solid rgba(99, 102, 241, 0.35);
          border-radius: 14px;
          padding: 12px 16px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 3px;
        }

        .store-closed-reopen-label {
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.8px;
          text-transform: uppercase;
          color: #93c5fd;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }

        .store-closed-reopen-date {
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 20px;
          font-weight: 800;
          color: #ffffff;
          letter-spacing: -0.01em;
        }

        .store-closed-actions {
          margin-top: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .store-closed-cs-btn {
          width: 100%;
          border: none;
          border-radius: 13px;
          padding: 12px 16px;
          background: linear-gradient(135deg, #0ea5e9 0%, #10b981 100%);
          color: #ffffff;
          font-size: 14px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          box-shadow: 0 10px 24px rgba(16, 185, 129, 0.3);
          transition: transform 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease;
        }

        .store-closed-cs-btn:hover {
          transform: translateY(-1px);
          filter: brightness(1.06);
          box-shadow: 0 12px 28px rgba(16, 185, 129, 0.4);
        }

        .store-closed-dismiss-btn {
          width: 100%;
          border: 1px solid rgba(255, 255, 255, 0.18);
          border-radius: 13px;
          padding: 11px 16px;
          background: rgba(255, 255, 255, 0.07);
          color: #f8fafc;
          font-size: 13.5px;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.18s ease, border-color 0.18s ease;
        }

        .store-closed-dismiss-btn:hover {
          background: rgba(255, 255, 255, 0.14);
          border-color: rgba(255, 255, 255, 0.3);
        }

        .store-closed-footer-note {
          margin-top: 14px;
          padding-top: 12px;
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          font-size: 11.8px;
          color: #94a3b8;
        }

        .store-closed-footer-note strong {
          color: #cbd5e1;
        }

        @media (max-width: 480px) {
          .store-closed-window {
            padding: 26px 18px 20px;
            border-radius: 20px;
          }

          .store-closed-title {
            font-size: 20px;
          }

          .store-closed-reopen-date {
            font-size: 18px;
          }
        }
      `}</style>

      <div className="store-closed-window">
        {isDismissible && (
          <button
            type="button"
            className="store-closed-close-btn"
            onClick={onClose}
            aria-label="Tutup pemberitahuan website tutup sementara"
            title="Tutup Jendela"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        )}

        <div className="store-closed-logo-wrap">
          <img src="/chaizz.png" alt="ChaizStore" />
        </div>

        <div className="store-closed-status-pill">
          <span className="store-closed-dot"></span>
          <span>
            {groupClosedPendingMode
              ? 'Grup Ditutup \u2022 Sistem Masih Aktif'
              : browseOnlyMode
              ? 'Grup & Pembelian Ditutup Sementara'
              : maintenanceMode
              ? 'Perbaikan Sistem Sedang Berlangsung'
              : 'Website Ditutup Sementara'}
          </span>
        </div>

        <h1 id="store-closed-title" className="store-closed-title">
          {groupClosedPendingMode
            ? 'Informasi: Grup Sedang Ditutup Sementara'
            : browseOnlyMode
            ? `Grup Ini Ditutup Sampai ${reopeningDate}`
            : 'Website ChaizStore Tutup Sementara'}
        </h1>

        <div className="store-closed-message-box">
          {groupClosedPendingMode ? (
            <p>
              Saat ini <strong>grup ChaizStore sedang ditutup sementara</strong>, tetapi{' '}
              <strong>sistem website tetap aktif berjalan</strong> seperti biasa.
            </p>
          ) : browseOnlyMode ? (
            <p>
              Grup ini <strong>ditutup sementara sampai tanggal {reopeningDate}</strong>, namun{' '}
              <strong>Anda tetap bisa menjelajahi web kami</strong> dengan bebas.
            </p>
          ) : maintenanceMode ? (
            <p>
              Mohon maaf, website ChaizStore saat ini sedang <strong>tutup sementara</strong> dikarenakan sedang ada{' '}
              <strong>perbaikan sistem error</strong> agar seluruh layanan dapat kembali berjalan normal.
            </p>
          ) : (
            <p>
              Mohon maaf, website ChaizStore saat ini sedang <strong>ditutup sementara</strong> oleh developer.
            </p>
          )}
        </div>

        <div className="store-closed-cs-only-box">
          <div className="store-closed-cs-only-head">
            <span className="store-closed-cs-pulse" aria-hidden="true"></span>
            <i
              className={
                groupClosedPendingMode
                  ? 'fa-solid fa-hourglass-half'
                  : browseOnlyMode
                  ? 'fa-solid fa-compass'
                  : maintenanceMode
                  ? 'fa-solid fa-screwdriver-wrench'
                  : 'fa-solid fa-headset'
              }
            ></i>
            <span>
              {groupClosedPendingMode
                ? 'Tetap Bisa Belanja \u2022 Pesanan Di-Pending Sementara'
                : browseOnlyMode
                ? 'Web Bisa Dijelajahi \u2022 Pembelian Sementara Ditutup'
                : maintenanceMode
                ? 'Sedang Perbaikan Sistem Error \u2022 Akses Ditutup'
                : 'Semua Fitur Nonaktif \u2022 CS AI Aktif 24 Jam'}
            </span>
          </div>
          {groupClosedPendingMode ? (
            <p>
              Pengunjung tetap dapat <strong>memilih produk, mengisi keranjang, isi saldo, dan berbelanja</strong> di website seperti biasa. Semua transaksi yang masuk selama grup ditutup akan masuk ke antrean <strong>Pending Sementara</strong> hingga grup kembali dibuka.
            </p>
          ) : browseOnlyMode ? (
            <p>
              Anda tetap dapat <strong>menjelajahi katalog produk, cek estimasi harga, baca FAQ &amp; testimoni</strong>, serta chat <strong>CS Chaiz AI</strong>. Namun tombol <strong>beli, keranjang checkout, &amp; isi saldo ditutup</strong> sementara karena grup sedang ditutup.
            </p>
          ) : maintenanceMode ? (
            <p>
              Seluruh fitur pemesanan, top up, keranjang belanja, dan login pengguna <strong>dinonaktifkan sementara</strong> selama proses perbaikan sistem berlangsung. Terima kasih atas kesabaran &amp; pengertiannya.
            </p>
          ) : (
            <p>
              Seluruh tombol, login, katalog produk, dan transaksi dinonaktifkan sehingga <strong>tidak akan merespon</strong>. Hanya percakapan <strong>CS Chaiz AI</strong> yang tetap aktif 24 jam.
            </p>
          )}
        </div>

        <div className="store-closed-reopen-box">
          <span className="store-closed-reopen-label">
            <i
              className={
                groupClosedPendingMode
                  ? 'fa-solid fa-clock-rotate-left'
                  : maintenanceMode && !browseOnlyMode
                  ? 'fa-solid fa-wrench'
                  : 'fa-regular fa-calendar-check'
              }
            ></i>
            <span>
              {groupClosedPendingMode
                ? 'Status Pemrosesan Pesanan'
                : maintenanceMode && !browseOnlyMode
                ? 'Status Website'
                : 'Dibuka Kembali Pada'}
            </span>
          </span>
          <strong className="store-closed-reopen-date">
            {groupClosedPendingMode ? 'Pending Sementara (Sistem Aktif)' : reopeningDate}
          </strong>
        </div>

        {(onOpenCsChat || isDismissible) && (
          <div className="store-closed-actions">
            {groupClosedPendingMode && isDismissible ? (
              <>
                <button
                  type="button"
                  className="store-closed-cs-btn"
                  onClick={onClose}
                >
                  <i className="fa-solid fa-bag-shopping"></i>
                  <span>Mengerti &amp; Lanjut Belanja</span>
                </button>
                {onOpenCsChat && (
                  <button
                    type="button"
                    className="store-closed-dismiss-btn"
                    onClick={onOpenCsChat}
                  >
                    <i className="fa-solid fa-comments" style={{ marginRight: '7px' }}></i>
                    Tanya CS Chaiz AI (24 Jam)
                  </button>
                )}
              </>
            ) : browseOnlyMode && isDismissible ? (
              <>
                <button
                  type="button"
                  className="store-closed-cs-btn"
                  onClick={onClose}
                >
                  <i className="fa-solid fa-compass"></i>
                  <span>Jelajahi Web Kami Sekarang</span>
                </button>
                {onOpenCsChat && (
                  <button
                    type="button"
                    className="store-closed-dismiss-btn"
                    onClick={onOpenCsChat}
                  >
                    <i className="fa-solid fa-comments" style={{ marginRight: '7px' }}></i>
                    Tanya CS Chaiz AI (24 Jam)
                  </button>
                )}
              </>
            ) : (
              <>
                {onOpenCsChat && (
                  <button
                    type="button"
                    className="store-closed-cs-btn"
                    onClick={onOpenCsChat}
                  >
                    <i className="fa-solid fa-comments"></i>
                    <span>Tanya / Chat CS Chaiz AI (24 Jam)</span>
                  </button>
                )}
                {isDismissible && (
                  <button
                    type="button"
                    className="store-closed-dismiss-btn"
                    onClick={onClose}
                  >
                    Saya Mengerti &amp; Tutup Jendela
                  </button>
                )}
              </>
            )}
          </div>
        )}

        <div className="store-closed-footer-note">
          {groupClosedPendingMode ? (
            <>
              Grup ditutup sementara &bull; Sistem tetap aktif &amp; transaksi di-pending sementara &bull; <strong>ChaizStore</strong>
            </>
          ) : browseOnlyMode ? (
            <>
              Web bebas dijelajahi &bull; Pembelian dibuka lagi <strong>{reopeningDate}</strong> &bull; <strong>ChaizStore</strong>
            </>
          ) : maintenanceMode ? (
            <>
              Tutup sementara dikarenakan sedang ada perbaikan sistem error &bull; <strong>ChaizStore</strong>
            </>
          ) : (
            <>
              Hanya <strong>CS Chaiz AI</strong> yang aktif 24 jam selama penutupan &bull; <strong>ChaizStore</strong>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
