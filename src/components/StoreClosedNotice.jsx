import React from 'react';

/**
 * StoreClosedNotice
 * Jendela pemberitahuan penuh non-interaktif ketika website ditutup sementara.
 * Sengaja tidak menyediakan tombol tutup (X), tombol navigasi, atau akses login
 * agar pengguna tidak dapat melakukan aktivitas maupun login selama masa penutupan.
 */
export default function StoreClosedNotice() {
  return (
    <div
      className="store-closed-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-closed-title"
    >
      <style>{`
        .store-closed-backdrop {
          position: fixed;
          inset: 0;
          z-index: 999999;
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

        .store-closed-window {
          width: 100%;
          max-width: 480px;
          background: rgba(15, 20, 34, 0.94);
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 24px;
          padding: 34px 28px 28px;
          box-shadow:
            0 32px 80px rgba(0, 0, 0, 0.72),
            inset 0 1px 0 rgba(255, 255, 255, 0.12);
          backdrop-filter: blur(22px);
          -webkit-backdrop-filter: blur(22px);
          text-align: center;
          color: #f8fafc;
        }

        .store-closed-logo-wrap {
          width: 88px;
          height: 88px;
          margin: 0 auto 16px;
          border-radius: 50%;
          padding: 5px;
          background: linear-gradient(135deg, rgba(236, 72, 153, 0.55), rgba(56, 189, 248, 0.55));
          box-shadow: 0 0 30px rgba(236, 72, 153, 0.28), 0 0 24px rgba(56, 189, 248, 0.22);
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
          background: rgba(245, 158, 11, 0.14);
          border: 1px solid rgba(245, 158, 11, 0.38);
          color: #fbbf24;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.9px;
          text-transform: uppercase;
          margin-bottom: 14px;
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
          font-size: 25px;
          font-weight: 800;
          letter-spacing: -0.02em;
          color: #ffffff;
          line-height: 1.2;
        }

        .store-closed-message-box {
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 14px;
          padding: 15px 16px;
          margin-bottom: 16px;
        }

        .store-closed-message-box p {
          margin: 0;
          font-size: 14px;
          line-height: 1.6;
          color: #cbd5e1;
        }

        .store-closed-reopen-box {
          background: linear-gradient(135deg, rgba(99, 102, 241, 0.16), rgba(56, 189, 248, 0.12));
          border: 1px solid rgba(99, 102, 241, 0.35);
          border-radius: 14px;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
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
          font-size: 22px;
          font-weight: 800;
          color: #ffffff;
          letter-spacing: -0.01em;
        }

        .store-closed-footer-note {
          margin-top: 18px;
          padding-top: 14px;
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          font-size: 12px;
          color: #64748b;
        }

        .store-closed-footer-note strong {
          color: #94a3b8;
        }

        @media (max-width: 480px) {
          .store-closed-window {
            padding: 28px 20px 24px;
            border-radius: 20px;
          }

          .store-closed-title {
            font-size: 21px;
          }

          .store-closed-reopen-date {
            font-size: 19px;
          }
        }
      `}</style>

      <div className="store-closed-window">
        <div className="store-closed-logo-wrap">
          <img src="/chaizz.png" alt="ChaizStore" />
        </div>

        <div className="store-closed-status-pill">
          <span className="store-closed-dot"></span>
          <span>Website Ditutup Sementara</span>
        </div>

        <h1 id="store-closed-title" className="store-closed-title">
          ChaizStore Tutup Sementara
        </h1>

        <div className="store-closed-message-box">
          <p>
            Mohon maaf, website ChaizStore saat ini sengaja ditutup sementara oleh developer dikarenakan sedang sibuk mengikuti ujian.
          </p>
        </div>

        <div className="store-closed-reopen-box">
          <span className="store-closed-reopen-label">
            <i className="fa-regular fa-calendar-check"></i>
            <span>Dibuka Kembali Pada</span>
          </span>
          <strong className="store-closed-reopen-date">17 Desember 2026</strong>
        </div>

        <div className="store-closed-footer-note">
          Terima kasih atas pengertiannya &bull; <strong>ChaizStore</strong>
        </div>
      </div>
    </div>
  );
}
