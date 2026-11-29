import React, { useEffect, useRef, useState } from 'react';

export const STOP_BULLYING_POSTER_URL =
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQc2jE1qzBUbGpnIotufaahecqo0axTT4NeXxeYO47kZg&s=10';

export const CONDOLENCE_VICTIM_POSTER_URL = '/korban.jpeg';

/**
 * Jendela notifikasi berurutan (2 langkah) saat memasuki website:
 * Langkah 1: Poster Stop Bullying & Belasungkawa Silva (Kota Malang)
 * Langkah 2: Turut Berduka Cita dengan poster /korban.jpeg setelah menekan X / Lanjut pada jendela pertama
 */
export default function StopBullyingNoticeModal({ isOpen, onClose }) {
  const [step, setStep] = useState(1);
  const [poster1Error, setPoster1Error] = useState(false);
  const [poster2Error, setPoster2Error] = useState(false);
  const cardRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setPoster1Error(false);
      setPoster2Error(false);
    }
  }, [isOpen]);

  const handleAdvanceOrClose = () => {
    if (step === 1) {
      setStep(2);
      if (cardRef.current) {
        cardRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    onClose?.();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleAdvanceOrClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, step]);

  if (!isOpen) return null;

  const isFirstStep = step === 1;

  return (
    <div
      className="stop-bullying-overlay active"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stopBullyingTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleAdvanceOrClose();
      }}
    >
      <div className="stop-bullying-card" ref={cardRef}>
        <button
          type="button"
          className="stop-bullying-close-btn"
          onClick={handleAdvanceOrClose}
          aria-label={isFirstStep ? 'Lanjut ke pemberitahuan berikutnya' : 'Tutup pemberitahuan'}
          title={isFirstStep ? 'Lanjut' : 'Tutup'}
        >
          <i className="fa-solid fa-xmark"></i>
        </button>

        <div className="stop-bullying-header">
          <div className="stop-bullying-badge-row">
            <span className="stop-bullying-badge">
              <i className="fa-solid fa-ribbon"></i>{' '}
              {isFirstStep ? 'STOP BULLYING • SILVA KOTA MALANG' : 'TURUT BERDUKA CITA'}
            </span>
            <span className="stop-bullying-step-count">{step} / 2</span>
          </div>

          <h3 id="stopBullyingTitle" className="stop-bullying-title">
            {isFirstStep
              ? 'Stop Bullying — Turut Berduka Cita Silva (Kota Malang)'
              : 'Turut Berduka Cita'}
          </h3>
          <p className="stop-bullying-sub">
            {isFirstStep
              ? 'Solidaritas Anti-Perundungan (#StopBullying)'
              : 'Doa & Belasungkawa Mendalam Atas Berpulangnya Korban'}
          </p>
        </div>

        <div className="stop-bullying-body">
          {isFirstStep ? (
            <>
              {!poster1Error && (
                <div className="stop-bullying-poster-wrap">
                  <img
                    src={STOP_BULLYING_POSTER_URL}
                    alt="Poster Stop Bullying Turut Berduka Cita Silva Kota Malang"
                    className="stop-bullying-poster-img"
                    referrerPolicy="no-referrer"
                    onError={() => setPoster1Error(true)}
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
            </>
          ) : (
            <>
              {!poster2Error && (
                <div className="stop-bullying-poster-wrap stop-bullying-poster-tall">
                  <img
                    src={CONDOLENCE_VICTIM_POSTER_URL}
                    alt="Poster Turut Berduka Cita"
                    className="stop-bullying-poster-img"
                    onError={() => setPoster2Error(true)}
                  />
                </div>
              )}

              <div className="stop-bullying-message-box">
                <p className="stop-bullying-condolence">
                  Innalillahi wa inna ilaihi raji&apos;un. Turut berduka cita yang sedalam-dalamnya. Semoga almarhum/almarhumah diterima amal ibadahnya, diampuni segala khilafnya, dan keluarga yang ditinggalkan senantiasa diberi kekuatan serta kesabaran.
                </p>
                <div className="stop-bullying-pledge">
                  <i className="fa-solid fa-ribbon"></i>
                  <span>
                    Mari kita jadikan tragedi ini pengingat untuk menolak kekerasan, bullying, dan main hakim sendiri. Semoga kedamaian dan keadilan selalu terjaga.
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="stop-bullying-actions">
          <button
            type="button"
            className="stop-bullying-continue-btn"
            onClick={handleAdvanceOrClose}
          >
            <i className={isFirstStep ? 'fa-solid fa-arrow-right' : 'fa-solid fa-heart'}></i>
            <span>{isFirstStep ? 'Lanjut' : 'Tutup & Masuk ke Toko'}</span>
            {!isFirstStep && <i className="fa-solid fa-arrow-right"></i>}
          </button>
        </div>
      </div>
    </div>
  );
}
