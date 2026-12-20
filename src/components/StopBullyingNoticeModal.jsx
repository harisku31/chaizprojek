import React, { useEffect, useState } from 'react';

export const STOP_BULLYING_POSTER_URL = '/stop-bullying-poster.jpg?v=20261220';

/**
 * Jendela notifikasi Stop Bullying & Anti-Perundungan yang tampil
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
          aria-label="Tutup pemberitahuan Stop Bullying"
          title="Tutup"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>

        <div className="stop-bullying-header">
          <div className="stop-bullying-badge-row">
            <span className="stop-bullying-badge">
              <i className="fa-solid fa-hand"></i> STOP BULLYING &amp; ANTI-PERUNDUNGAN
            </span>
          </div>

          <h3 id="stopBullyingTitle" className="stop-bullying-title">
            Stop Bullying &amp; Anti-Perundungan
          </h3>
          <p className="stop-bullying-sub">
            Mari bersama menolak segala bentuk perundungan &amp; saling menghargai sesama
          </p>
        </div>

        <div className="stop-bullying-body">
          {!posterError && (
            <div className="stop-bullying-poster-wrap stop-bullying-poster-tall">
              <img
                src={STOP_BULLYING_POSTER_URL}
                alt="Poster Pengumuman"
                className="stop-bullying-poster-img"
                onError={() => setPosterError(true)}
              />
            </div>
          )}

          <div className="stop-bullying-message-box">
            <p className="stop-bullying-condolence">
              <strong>Bullying</strong> dengan tujuan tidak jelas hanya merugikan pihak-pihak serta orang-orang yang tidak berdosa, menjadikan sesama sebagai bahan perundungan, dan merusak kesehatan mental.
            </p>
            <div className="stop-bullying-pledge">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>
                <strong>#StopBullying:</strong> Tidak ada tujuan baik maupun keuntungan apa pun dari tindakan bullying — perbuatan tersebut hanya merugikan orang lain dan akan menjadi bahan permasalahan yang menjerat pelakunya di kemudian hari.
              </span>
            </div>
          </div>
        </div>

        <div className="stop-bullying-actions">
          <button
            type="button"
            className="stop-bullying-continue-btn"
            onClick={onClose}
          >
            <i className="fa-solid fa-heart"></i>
            <span>Saya Mengerti &amp; Masuk ke Toko</span>
            <i className="fa-solid fa-arrow-right"></i>
          </button>
        </div>
      </div>
    </div>
  );
}
