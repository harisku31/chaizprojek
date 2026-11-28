import React, { useEffect, useState } from 'react';

export const STOP_BULLYING_POSTER_URL =
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQc2jE1qzBUbGpnIotufaahecqo0axTT4NeXxeYO47kZg&s=10';

/**
 * Jendela notifikasi belasungkawa Silva (Kota Malang) & kampanye Stop Bullying saat memasuki website
 */
export default function StopBullyingNoticeModal({ isOpen, onClose }) {
  const [posterError, setPosterError] = useState(false);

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
          aria-label="Tutup pemberitahuan"
          title="Tutup"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>

        <div className="stop-bullying-header">
          <span className="stop-bullying-badge">
            <i className="fa-solid fa-ribbon"></i> STOP BULLYING &bull; TURUT BERDUKA CITA
          </span>
          <h3 id="stopBullyingTitle" className="stop-bullying-title">
            Turut Berduka Cita — Silva (Kota Malang)
          </h3>
          <p className="stop-bullying-sub">
            Solidaritas Anti-Perundungan (#StopBullying)
          </p>
        </div>

        <div className="stop-bullying-body">
          {!posterError && (
            <div className="stop-bullying-poster-wrap">
              <img
                src={STOP_BULLYING_POSTER_URL}
                alt="Poster Stop Bullying Turut Berduka Cita Silva Kota Malang"
                className="stop-bullying-poster-img"
                referrerPolicy="no-referrer"
                onError={() => setPosterError(true)}
              />
            </div>
          )}

          <div className="stop-bullying-message-box">
            <p className="stop-bullying-condolence">
              Innalillahi wa inna ilaihi raji&apos;un. Turut berduka cita yang sedalam-dalamnya atas kepergian <strong>Silva (Kota Malang)</strong>. Semoga almarhumah mendapatkan tempat terbaik di sisi-Nya, dan keluarga yang ditinggalkan diberi ketabahan.
            </p>
            <div className="stop-bullying-pledge">
              <i className="fa-solid fa-hand-holding-heart"></i>
              <span>
                <strong>#StopBullying:</strong> Hentikan segala bentuk perundungan di sekolah, lingkungan sekitar, maupun media sosial. Mari saling menjaga dan menghargai sesama.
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
            <span>Tutup &amp; Lanjut ke Toko</span>
            <i className="fa-solid fa-arrow-right"></i>
          </button>
        </div>
      </div>
    </div>
  );
}
