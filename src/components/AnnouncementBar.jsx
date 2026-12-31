import React, { useState, useEffect } from 'react';
import { STORE_CLOSURE_CONFIG } from '../data/config';

const TEXT_ADS = [
  {
    badge: 'IKLAN PROMO',
    text: 'Canva Pro & VIU Premium cuma Rp 3.000/bln • Full Garansi Resmi!'
  },
  {
    badge: 'TERLARIS',
    text: 'Netflix 4K UHD Rp 30.000 (1 User 1 Profil) • Proses Kilat 1–5 Menit!'
  },
  {
    badge: 'AI & GAME',
    text: 'Gemini Pro AI cuma Rp 13.000/bln & Steam Key Original mulai Rp 1.500!'
  },
  {
    badge: 'TOP UP 24 JAM',
    text: 'Top Up MLBB mulai Rp 5.000 & Robux Roblox Rate Termurah Anti-Banned!'
  },
  {
    badge: 'BEST DEAL',
    text: 'Alight Motion Pro Rp 3.000 & Duolingo Super mulai Rp 10.000 • Cek Sekarang!'
  }
];

export default function AnnouncementBar({
  onOpenInstall,
  onOpenTesti,
  onOpenFaq,
  isPurchaseClosed = false,
  isGroupClosedPending = Boolean(STORE_CLOSURE_CONFIG.groupClosedPendingOrders && !STORE_CLOSURE_CONFIG.browseOnlyClosed),
  onOpenClosedNotice
}) {
  const [adIndex, setAdIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const isPinnedClosure = isPurchaseClosed || isGroupClosedPending;
  const adsSource = TEXT_ADS;

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (prefersReducedMotion || isPaused || isPinnedClosure) return;

    const timer = setInterval(() => {
      setAdIndex((prev) => (prev + 1) % adsSource.length);
    }, 5000);

    return () => clearInterval(timer);
  }, [isPaused, isPinnedClosure, adsSource.length]);

  const currentAd = isPinnedClosure
    ? {
        badge: STORE_CLOSURE_CONFIG.bannerBadge,
        text: STORE_CLOSURE_CONFIG.bannerText
      }
    : adsSource[adIndex % adsSource.length];

  const handleAdClick = () => {
    if ((isPurchaseClosed || isGroupClosedPending) && typeof onOpenClosedNotice === 'function') {
      onOpenClosedNotice();
      return;
    }
    const katalogEl = document.getElementById('katalog');
    if (katalogEl) {
      katalogEl.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="announcement-bar itemku-top-bar">
      <div className="container announcement-content">
        <button
          type="button"
          className="announcement-left announcement-ad-trigger"
          onClick={handleAdClick}
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          title={
            isPinnedClosure
              ? 'Klik untuk baca informasi penutupan grup & status pending pesanan'
              : 'Klik untuk lihat promo di katalog'
          }
        >
          <span key={`badge-${adIndex}`} className="announcement-badge announcement-ad-fade">
            <i className="fa-solid fa-bullhorn"></i> {currentAd.badge}
          </span>
          <span key={`text-${adIndex}`} className="announcement-text announcement-ad-fade">
            {currentAd.text}
          </span>
        </button>

        <div className="announcement-right">
          {onOpenInstall && (
            <button
              type="button"
              className="top-bar-link"
              onClick={onOpenInstall}
              title="Download Aplikasi ChaizStore di HP"
            >
              <i className="fa-solid fa-mobile-screen"></i> Download App
            </button>
          )}

          {onOpenTesti && (
            <button
              type="button"
              className="top-bar-link"
              onClick={onOpenTesti}
              title="Testimoni Pembeli"
            >
              <i className="fa-solid fa-star text-warning"></i> Testimoni
            </button>
          )}

          <a
            href="https://wa.me/6287795172347?text=Halo%20Admin%20ChaizStore,%20mau%20tanya%20produk%20dan%20stok"
            target="_blank"
            rel="noopener noreferrer"
            className="top-bar-link"
            title="Customer Service 24 Jam"
          >
            <i className="fa-brands fa-whatsapp text-success"></i> CS 24 Jam
          </a>
        </div>
      </div>
    </div>
  );
}
