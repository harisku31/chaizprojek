import React, { useEffect, useState } from 'react';

export const STOP_BULLYING_POSTER_URL = '/stop-bullying-poster.jpg?v=20261220';

/**
 * Jendela notifikasi pengumuman Kucing Hilang (Caca) yang tampil
 * setelah animasi intro logo selesai saat memasuki website.
 */
export default function StopBullyingNoticeModal({ isOpen, onClose }) {
  const [posterError, setPosterError] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPosterError(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="stop-bullying-overlay active"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stopBullyingTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="stop-bullying-card">
        <button
          type="button"
          className="stop-bullying-close-btn"
          onClick={onClose}
          aria-label="Tutup pengumuman kucing hilang Caca"
          title="Tutup"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>

        <div className="stop-bullying-header">
          <div className="stop-bullying-badge-row">
            <span className="stop-bullying-badge is-lost-cat">
              <i className="fa-solid fa-paw"></i> PENGUMUMAN KUCING HILANG • CACA
            </span>
          </div>

          <h3 id="stopBullyingTitle" className="stop-bullying-title">
            Kucing Hilang — Namanya Caca
          </h3>
          <p className="stop-bullying-sub">
            Mohon bantuannya apabila melihat atau menemukan kucing kesayangan kami
          </p>
        </div>

        <div className="stop-bullying-body">
          {!posterError && (
            <div className="stop-bullying-poster-wrap stop-bullying-poster-tall">
              <img
                src={STOP_BULLYING_POSTER_URL}
                alt="Poster Kucing Hilang Caca"
                className="stop-bullying-poster-img"
                onError={() => setPosterError(true)}
              />
            </div>
          )}

          <div className="stop-bullying-message-box">
            <p className="stop-bullying-condolence">
              <strong>Ciri-Ciri Caca:</strong> Menggunakan kalung tanpa lonceng, ukuran tubuh besar, kondisi takut / galak, dan berstatus <strong>sudah disterilkan</strong>.
            </p>
            <div className="stop-bullying-pledge is-lost-cat">
              <i className="fa-solid fa-gift"></i>
              <div>
                <span>
                  <strong>Hadiah / Reward:</strong> Bagi yang menemukan akan mendapatkan hadiah / reward. Hubungi kami di{' '}
                  <a href="tel:081809730331" className="lost-cat-phone-link">081809730331</a>
                  {' / '}
                  <a href="tel:081912211433" className="lost-cat-phone-link">081912211433</a>.
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="stop-bullying-actions">
          <button
            type="button"
            className="stop-bullying-continue-btn"
            onClick={onClose}
          >
            <i className="fa-solid fa-paw"></i>
            <span>Saya Mengerti &amp; Masuk ke Toko</span>
            <i className="fa-solid fa-arrow-right"></i>
          </button>
        </div>
      </div>
    </div>
  );
}
