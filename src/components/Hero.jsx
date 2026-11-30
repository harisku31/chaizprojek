import React, { useState, useEffect, useRef } from 'react';

export default function Hero({ onSwitchTab }) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const touchStartXRef = useRef(null);
  const touchEndXRef = useRef(null);

  const slides = [
    // Slide 1: Akun Premium Resmi
    {
      id: 1,
      bgImage: '/banner-premium-ai.png',
      fallbackImage: '/banner.jpg',
      badge: 'PROMO SPESIAL DIGITAL',
      badgeColor: 'blue',
      title: 'Beli Akun Premium Murah, Legal & Bergaransi',
      desc: 'Netflix 4K, Spotify, YouTube No-Ads, Canva Pro & AI Tools siap pakai langsung aktif dalam 1-5 menit!',
      btnText: 'Beli Sekarang',
      btnIcon: 'fa-cart-shopping',
      action: () => {
        const el = document.getElementById('katalog');
        el?.scrollIntoView({ behavior: 'smooth' });
      },
      tagPill: 'Diskon s/d 70%'
    },
    // Slide 2: Mobile Legends Diamonds
    {
      id: 2,
      bgImage: '/mobilelegends.jpg',
      fallbackImage: '/banner.jpg',
      badge: 'MOBILE LEGENDS INDONESIA',
      badgeColor: 'cyan',
      title: 'Top Up Diamonds MLBB 24 Jam Proses Instant!',
      desc: 'Cukup masukkan User ID dan Zone ID dengan benar. 36 pilihan nominal mulai 10 Diamonds Rp 5.000!',
      btnText: 'Top Up MLBB',
      btnIcon: 'fa-gem',
      action: () => onSwitchTab?.('mlbb'),
      tagPill: 'Mulai Rp 5.000'
    },
    // Slide 3: Robux Roblox
    {
      id: 3,
      bgImage: '/roblox.png',
      fallbackImage: '/banner.jpg',
      badge: 'TOP UP GAME TERLARIS',
      badgeColor: 'orange',
      title: 'Top Up Robux Roblox Kilat 1-3 Menit Masuk',
      desc: 'Cukup username Roblox tanpa butuh password akun. 100% aman anti-banned dengan rate termurah!',
      btnText: 'Top Up Robux',
      btnIcon: 'fa-bolt',
      action: () => onSwitchTab?.('roblox'),
      tagPill: 'Rate Termurah'
    },
    // Slide 4: Steam Key Valve
    {
      id: 4,
      bgImage: '/banner-steam.png',
      fallbackImage: '/steamori.png',
      badge: 'GAME RESMI VALVE',
      badgeColor: 'cyan',
      title: 'Steam Key Game Original PC Mulai Rp 1.500 Saja!',
      desc: 'Game original bergaransi Valve, aktivasi langsung ke library Steam. Varian Epic AAA, Original & NSFW.',
      btnText: 'Klaim Steam Key',
      btnIcon: 'fa-gamepad',
      action: () => onSwitchTab?.('steam'),
      tagPill: 'Mulai Rp 1.500'
    },
    // Slide 5: Netflix 4K (Updated Rp 30.000)
    {
      id: 5,
      bgImage: '/banner-netflix.png',
      fallbackImage: '/netflix.png',
      badge: 'STREAMING FAVORIT',
      badgeColor: 'red',
      title: 'Netflix Premium Ultra HD 4K Hanya Rp 30.000!',
      desc: 'Nonton ribuan film, serial & drakor favorit kualitas 4K tanpa batas. Full garansi selama berlangganan!',
      btnText: 'Beli Netflix Rp 30rb',
      btnIcon: 'fa-play',
      action: () => {
        const el = document.getElementById('katalog');
        el?.scrollIntoView({ behavior: 'smooth' });
      },
      tagPill: 'Hanya Rp 30.000'
    },
    // Slide 6: Banner Iklan Resmi ChaizStore & Developer Credit
    {
      id: 6,
      isChaizDevSlide: true,
      bgImage: '/banner-chaizstore.jpg',
      fallbackImage: '/banner.jpg',
      logoImage: '/chaizz.png',
      badge: 'OFFICIAL CHAIZSTORE',
      badgeColor: 'purple',
      tagPill: 'SMKS AL-ITTIHAD CIANJUR',
      title: 'ChaizStore Official Marketplace',
      desc: 'Platform jual beli akun premium & top up game tercepat, aman, legal, dan bergaransi penuh 24 jam.',
      developerName: 'Haris',
      developerClass: 'XII A PPLG SMKS AL-ITTIHAD',
      school: 'PONPES SMKS AL-ITTIHAD CIANJUR',
      team: 'Haris',
      btnText: 'Jelajahi Katalog',
      btnIcon: 'fa-store',
      action: () => {
        const el = document.getElementById('katalog');
        el?.scrollIntoView({ behavior: 'smooth' });
      }
    }
  ];

  const SLIDES_COUNT = slides.length;
  const SLIDE_INTERVAL = 4500;

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % SLIDES_COUNT);
    }, SLIDE_INTERVAL);
    return () => clearInterval(timer);
  }, [currentSlide, SLIDES_COUNT]);

  const handleNext = () => {
    setCurrentSlide((prev) => (prev + 1) % SLIDES_COUNT);
  };

  const handlePrev = () => {
    setCurrentSlide((prev) => (prev - 1 + SLIDES_COUNT) % SLIDES_COUNT);
  };

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e) => {
    touchEndXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (touchStartXRef.current !== null && touchEndXRef.current !== null) {
      const distance = touchStartXRef.current - touchEndXRef.current;
      if (distance > 50) {
        handleNext();
      } else if (distance < -50) {
        handlePrev();
      }
    }
    touchStartXRef.current = null;
    touchEndXRef.current = null;
  };

  return (
    <section className="hero-landscape-section itemku-hero-section">
      <style>{`
        @keyframes chaizBgBreath {
          0%, 100% {
            transform: scale(1);
          }
          50% {
            transform: scale(1.06);
          }
        }

        @keyframes chaizLogoFloat {
          0%, 100% {
            transform: translateY(0px) rotate(0deg) scale(1);
            filter: drop-shadow(0 8px 20px rgba(236, 72, 153, 0.45)) drop-shadow(0 0 18px rgba(56, 189, 248, 0.35));
          }
          50% {
            transform: translateY(-8px) rotate(1.2deg) scale(1.025);
            filter: drop-shadow(0 14px 28px rgba(236, 72, 153, 0.6)) drop-shadow(0 0 26px rgba(56, 189, 248, 0.5));
          }
        }

        @keyframes chaizSpinSlow {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }

        @keyframes chaizSpinReverse {
          from {
            transform: rotate(360deg);
          }
          to {
            transform: rotate(0deg);
          }
        }

        @keyframes chaizSheenSweep {
          0%, 55% {
            transform: translateX(-140%) skewX(-18deg);
          }
          80%, 100% {
            transform: translateX(260%) skewX(-18deg);
          }
        }

        @keyframes chaizTextFlow {
          0% {
            background-position: 0% 50%;
          }
          50% {
            background-position: 100% 50%;
          }
          100% {
            background-position: 0% 50%;
          }
        }

        @keyframes chaizSlideReveal {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .chaiz-dev-slide {
          background: #070a14;
        }

        .chaiz-dev-slide .itemku-slide-bg {
          filter: brightness(0.95) saturate(1.12);
          object-position: 78% center;
          transition: transform 0.6s ease;
        }

        .chaiz-dev-slide.active .itemku-slide-bg {
          animation: chaizBgBreath 12s ease-in-out infinite;
        }

        .chaiz-dev-overlay {
          background: linear-gradient(
            95deg,
            rgba(7, 10, 22, 0.94) 0%,
            rgba(10, 14, 30, 0.84) 48%,
            rgba(10, 14, 30, 0.32) 76%,
            rgba(7, 10, 22, 0.12) 100%
          ) !important;
          padding: 0 68px !important;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
        }

        .chaiz-dev-overlay .itemku-slide-content {
          max-width: 600px;
        }

        .chaiz-dev-slide.active .itemku-slide-content > * {
          animation: chaizSlideReveal 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
        }

        .chaiz-dev-slide.active .itemku-slide-content > *:nth-child(2) {
          animation-delay: 0.08s;
        }

        .chaiz-dev-slide.active .itemku-slide-content > *:nth-child(3) {
          animation-delay: 0.14s;
        }

        .chaiz-dev-slide.active .itemku-slide-content > *:nth-child(4) {
          animation-delay: 0.2s;
        }

        .chaiz-dev-slide.active .itemku-slide-content > *:nth-child(5) {
          animation-delay: 0.26s;
        }

        .slide-badge-pill.badge-purple {
          background: linear-gradient(135deg, #ec4899 0%, #6366f1 100%);
          color: #ffffff;
          box-shadow: 0 4px 14px rgba(236, 72, 153, 0.35);
        }

        .chaiz-dev-title-accent {
          background: linear-gradient(120deg, #ffffff 0%, #f472b6 38%, #38bdf8 70%, #ffffff 100%);
          background-size: 200% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: chaizTextFlow 5s ease infinite;
        }

        .chaiz-credit-panel {
          position: relative;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          margin: 10px 0 16px;
          background: rgba(12, 17, 34, 0.74);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border: 1px solid rgba(255, 255, 255, 0.16);
          border-radius: 14px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.14);
          overflow: hidden;
        }

        .chaiz-credit-panel::after {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          width: 35%;
          height: 100%;
          background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.11), transparent);
          pointer-events: none;
          animation: chaizSheenSweep 5.5s ease-in-out infinite;
        }

        .chaiz-credit-col {
          padding: 10px 14px;
          display: flex;
          flex-direction: column;
          gap: 3px;
          position: relative;
        }

        .chaiz-credit-col + .chaiz-credit-col::before {
          content: '';
          position: absolute;
          left: 0;
          top: 16%;
          bottom: 16%;
          width: 1px;
          background: rgba(255, 255, 255, 0.12);
        }

        .chaiz-credit-kicker {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 9.5px;
          font-weight: 800;
          letter-spacing: 0.7px;
          text-transform: uppercase;
          color: #38bdf8;
        }

        .chaiz-credit-col strong {
          font-size: 12.5px;
          font-weight: 800;
          color: #ffffff;
          line-height: 1.25;
        }

        .chaiz-credit-col small {
          font-size: 10.5px;
          font-weight: 500;
          color: rgba(226, 232, 240, 0.85);
          line-height: 1.25;
        }

        .chaiz-dev-cta-btn {
          background: linear-gradient(135deg, #ec4899 0%, #6366f1 100%) !important;
          box-shadow: 0 8px 24px rgba(236, 72, 153, 0.38) !important;
        }

        .chaiz-dev-logo-showcase {
          flex: 0 0 auto;
          width: 28%;
          z-index: 2;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
        }

        .chaiz-hero-emblem {
          position: relative;
          width: 210px;
          height: 210px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .chaiz-orbit-ring {
          position: absolute;
          inset: -6px;
          border-radius: 50%;
          border: 1.5px dashed rgba(56, 189, 248, 0.55);
          pointer-events: none;
          animation: chaizSpinSlow 16s linear infinite;
        }

        .chaiz-orbit-ring::after {
          content: '';
          position: absolute;
          top: -4px;
          left: 50%;
          transform: translateX(-50%);
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #38bdf8;
          box-shadow: 0 0 12px #38bdf8, 0 0 22px #38bdf8;
        }

        .chaiz-orbit-ring-2 {
          position: absolute;
          inset: -16px;
          border-radius: 50%;
          border: 1px solid rgba(236, 72, 153, 0.32);
          pointer-events: none;
          animation: chaizSpinReverse 22s linear infinite;
        }

        .chaiz-orbit-ring-2::after {
          content: '';
          position: absolute;
          bottom: -4px;
          left: 50%;
          transform: translateX(-50%);
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #f472b6;
          box-shadow: 0 0 12px #f472b6, 0 0 22px #ec4899;
        }

        .chaiz-hero-emblem img {
          position: relative;
          z-index: 2;
          width: 92%;
          height: 92%;
          object-fit: contain;
          animation: chaizLogoFloat 4.6s ease-in-out infinite;
        }

        .chaiz-emblem-caption {
          padding: 4px 12px;
          border-radius: 999px;
          background: rgba(9, 13, 26, 0.84);
          border: 1px solid rgba(56, 189, 248, 0.45);
          color: #e0f2fe;
          font-size: 10.5px;
          font-weight: 700;
          letter-spacing: 0.4px;
          backdrop-filter: blur(8px);
          white-space: nowrap;
        }

        @media (max-width: 960px) {
          .chaiz-dev-overlay {
            padding: 0 54px !important;
          }

          .chaiz-hero-emblem {
            width: 150px;
            height: 150px;
          }

          .chaiz-credit-col {
            padding: 8px 10px;
          }
        }

        @media (max-width: 768px) {
          .chaiz-dev-slide {
            aspect-ratio: 16 / 9 !important;
            min-height: 244px;
            max-height: 274px !important;
          }

          .chaiz-dev-overlay {
            padding: 12px 44px 28px !important;
            display: block !important;
          }

          .chaiz-dev-overlay .itemku-slide-content {
            max-width: 100%;
          }

          .chaiz-dev-slide .itemku-slide-top-badges {
            max-width: calc(100% - 76px);
            margin-bottom: 5px !important;
            flex-wrap: wrap;
            gap: 4px;
          }

          .chaiz-dev-slide .itemku-slide-title {
            max-width: calc(100% - 76px);
            font-size: 15px !important;
            margin-bottom: 8px !important;
            line-height: 1.2 !important;
          }

          .chaiz-credit-panel {
            grid-template-columns: 1fr;
            margin: 6px 0 9px;
            border-radius: 10px;
          }

          .chaiz-credit-col {
            padding: 5px 10px;
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
          }

          .chaiz-credit-col + .chaiz-credit-col::before {
            left: 10px;
            right: 10px;
            top: 0;
            bottom: auto;
            width: auto;
            height: 1px;
          }

          .chaiz-credit-kicker {
            font-size: 8.5px;
            flex-shrink: 0;
          }

          .chaiz-credit-text-wrap {
            text-align: right;
          }

          .chaiz-credit-col strong {
            font-size: 10px;
          }

          .chaiz-credit-col small {
            display: inline;
            margin-left: 4px;
            font-size: 9px;
          }

          .chaiz-dev-slide .btn-itemku-hero-cta {
            padding: 6px 12px !important;
            font-size: 11px !important;
          }

          .chaiz-dev-logo-showcase {
            position: absolute;
            top: 12px;
            right: 44px;
            width: auto;
            gap: 0;
          }

          .chaiz-hero-emblem {
            width: 66px;
            height: 66px;
          }

          .chaiz-orbit-ring {
            inset: -3px;
          }

          .chaiz-orbit-ring-2 {
            inset: -7px;
          }

          .chaiz-orbit-ring::after,
          .chaiz-orbit-ring-2::after {
            width: 5px;
            height: 5px;
          }

          .chaiz-emblem-caption {
            display: none;
          }
        }
      `}</style>

      <div className="container">
        {/* Main Banner Slider Carousel */}
        <div
          className="itemku-carousel-wrap"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div
            className="itemku-carousel-track"
            style={{ transform: `translateX(-${currentSlide * 100}%)` }}
          >
            {slides.map((slide, idx) => (
              <div
                key={slide.id}
                className={`itemku-slide ${slide.isChaizDevSlide ? 'chaiz-dev-slide' : ''} ${currentSlide === idx ? 'active' : ''}`}
              >
                <img
                  src={slide.bgImage}
                  alt={slide.title}
                  className="itemku-slide-bg"
                  onError={(e) => {
                    if (slide.fallbackImage && e.currentTarget.src !== slide.fallbackImage) {
                      e.currentTarget.src = slide.fallbackImage;
                    }
                  }}
                />

                <div className={`itemku-slide-overlay ${slide.isChaizDevSlide ? 'chaiz-dev-overlay' : ''}`}>
                  <div className="itemku-slide-content">
                    <div className="itemku-slide-top-badges">
                      <span className={`slide-badge-pill badge-${slide.badgeColor}`}>
                        <i className="fa-solid fa-crown"></i> {slide.badge}
                      </span>
                      {slide.tagPill && (
                        <span className="slide-tag-promo">
                          <i className="fa-solid fa-fire"></i> {slide.tagPill}
                        </span>
                      )}
                    </div>

                    {slide.isChaizDevSlide ? (
                      <>
                        <h2 className="itemku-slide-title">
                          <span className="chaiz-dev-title-accent">ChaizStore</span> Official Marketplace
                        </h2>
                        <p className="itemku-slide-desc">{slide.desc}</p>

                        <div className="chaiz-credit-panel">
                          <div className="chaiz-credit-col">
                            <span className="chaiz-credit-kicker">
                              <i className="fa-solid fa-code"></i> Developer
                            </span>
                            <div className="chaiz-credit-text-wrap">
                              <strong>{slide.developerName}</strong>
                              <small>{slide.developerClass}</small>
                            </div>
                          </div>

                          <div className="chaiz-credit-col">
                            <span className="chaiz-credit-kicker">
                              <i className="fa-solid fa-school"></i> Sekolah
                            </span>
                            <div className="chaiz-credit-text-wrap">
                              <strong>PONPES SMKS AL-ITTIHAD</strong>
                              <small>CIANJUR</small>
                            </div>
                          </div>

                          <div className="chaiz-credit-col">
                            <span className="chaiz-credit-kicker">
                              <i className="fa-solid fa-users-gear"></i> Tim Pengembang
                            </span>
                            <div className="chaiz-credit-text-wrap">
                              <strong>{slide.team}</strong>
                              <small>XII A PPLG</small>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <h2 className="itemku-slide-title">{slide.title}</h2>
                        <p className="itemku-slide-desc">{slide.desc}</p>
                      </>
                    )}

                    <div className="itemku-slide-action-row">
                      <button
                        type="button"
                        className={`btn-itemku-hero-cta ${slide.isChaizDevSlide ? 'chaiz-dev-cta-btn' : ''}`}
                        onClick={slide.action}
                      >
                        <i className={`fa-solid ${slide.btnIcon}`}></i>
                        <span>{slide.btnText}</span>
                        <i className="fa-solid fa-arrow-right"></i>
                      </button>

                      <div className="itemku-slide-features-inline">
                        <span><i className="fa-solid fa-shield-halved text-success"></i> 100% Legal</span>
                        <span><i className="fa-solid fa-bolt text-warning"></i> Proses Kilat</span>
                      </div>
                    </div>
                  </div>

                  {slide.isChaizDevSlide && (
                    <div className="chaiz-dev-logo-showcase">
                      <div className="chaiz-hero-emblem">
                        <span className="chaiz-orbit-ring" aria-hidden="true"></span>
                        <span className="chaiz-orbit-ring-2" aria-hidden="true"></span>
                        <img src={slide.logoImage || '/chaizz.png'} alt="Logo ChaizStore" />
                      </div>
                      <span className="chaiz-emblem-caption">
                        <i className="fa-solid fa-circle-check text-cyan"></i> Verified Platform 2026
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Nav Arrows */}
          <button
            type="button"
            className="itemku-arrow prev"
            onClick={handlePrev}
            aria-label="Banner Sebelumnya"
          >
            <i className="fa-solid fa-chevron-left"></i>
          </button>
          <button
            type="button"
            className="itemku-arrow next"
            onClick={handleNext}
            aria-label="Banner Berikutnya"
          >
            <i className="fa-solid fa-chevron-right"></i>
          </button>

          {/* Dots Indicator */}
          <div className="itemku-dots">
            {slides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                className={`itemku-dot-item ${currentSlide === idx ? 'active' : ''}`}
                onClick={() => setCurrentSlide(idx)}
                aria-label={`Slide ${idx + 1}`}
              ></button>
            ))}
          </div>
        </div>

        {/* ITEMKU TRUST BAR (4 KARTU KEUNGGULAN UTAMA) */}
        <div className="itemku-trust-bar">
          <div className="trust-card">
            <div className="trust-icon-box bg-blue-soft">
              <i className="fa-solid fa-bolt-lightning text-blue"></i>
            </div>
            <div className="trust-text">
              <strong>Pengiriman Kilat 1-5 Menit</strong>
              <small>Proses otomatis & instan siap pakai</small>
            </div>
          </div>

          <div className="trust-card">
            <div className="trust-icon-box bg-green-soft">
              <i className="fa-solid fa-shield-halved text-success"></i>
            </div>
            <div className="trust-text">
              <strong>Garansi Toko 100% Aman</strong>
              <small>Garansi anti hackback & full ganti baru</small>
            </div>
          </div>

          <div className="trust-card">
            <div className="trust-icon-box bg-orange-soft">
              <i className="fa-solid fa-wallet text-orange"></i>
            </div>
            <div className="trust-text">
              <strong>Pembayaran Terlengkap</strong>
              <small>QRIS All Payment, E-Wallet & All Bank</small>
            </div>
          </div>

          <div className="trust-card">
            <div className="trust-icon-box bg-purple-soft">
              <i className="fa-solid fa-headset text-purple"></i>
            </div>
            <div className="trust-text">
              <strong>CS Live 24/7 Responsif</strong>
              <small>Bantuan cepat jika butuh panduan</small>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
