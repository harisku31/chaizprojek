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
            Pesan Solidaritas &amp; Kepedulian Keluarga Besar ChaizStore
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
              Innalillahi wa inna ilaihi raji&apos;un. Keluarga besar <strong>ChaizStore</strong> menyampaikan rasa duka cita yang mendalam atas berpulangnya <strong>Ananda Silva (Kota Malang)</strong>. Semoga almarhumah mendapatkan tempat terbaik di sisi Tuhan Yang Maha Esa dan keluarga yang ditinggalkan diberikan ketabahan serta kekuatan.
            </p>
            <div className="stop-bullying-pledge">
              <i className="fa-solid fa-hand-holding-heart"></i>
              <span>
                <strong>#StopBullying:</strong> Mari hentikan segala bentuk perundungan. Jadilah teman yang peduli, saling menjaga, dan berani menolak kekerasan baik secara langsung maupun di dunia digital.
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
            <span>Lanjut Masuk ke ChaizStore</span>
            <i className="fa-solid fa-arrow-right"></i>
          </button>
        </div>
      </div>
    </div>
  );
}
