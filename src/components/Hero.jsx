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
      logoImage: '/chaizz.png',
      badge: 'OFFICIAL CHAIZSTORE',
      badgeColor: 'purple',
      tagPill: 'Tim Pengembang: Haris',
      title: 'ChaizStore — Platform Digital & Top Up Resmi',
      developer: 'Haris — XII A PPLG SMKS AL-ITTIHAD',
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
  const SLIDE_INTERVAL = 4000;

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
        .chaiz-dev-slide {
          background:
            radial-gradient(circle at 82% 28%, rgba(236, 72, 153, 0.28), transparent 46%),
            radial-gradient(circle at 20% 80%, rgba(56, 189, 248, 0.22), transparent 50%),
            linear-gradient(125deg, #090d1a 0%, #17153b 52%, #0c1427 100%);
        }

        .chaiz-dev-overlay {
          background: linear-gradient(90deg, rgba(9, 13, 26, 0.92) 0%, rgba(15, 23, 42, 0.65) 65%, rgba(15, 23, 42, 0.35) 100%);
          justify-content: space-between;
          gap: 24px;
        }

        .slide-badge-pill.badge-purple {
          background: linear-gradient(135deg, #ec4899, #6366f1);
          color: #ffffff;
        }

        .chaiz-dev-info-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin: 8px 0 14px;
        }

        .chaiz-dev-chip {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 6px 11px;
          border-radius: 9px;
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.18);
          backdrop-filter: blur(8px);
          color: #f8fafc;
          font-size: 12px;
          font-weight: 600;
          line-height: 1.25;
        }

        .chaiz-dev-chip i {
          color: #38bdf8;
        }

        .chaiz-dev-logo-showcase {
          flex-shrink: 0;
          z-index: 2;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding-right: 18px;
        }

        .chaiz-dev-logo-ring {
          width: 175px;
          height: 175px;
          border-radius: 50%;
          padding: 8px;
          background: linear-gradient(135deg, rgba(236, 72, 153, 0.5), rgba(56, 189, 248, 0.55));
          box-shadow: 0 0 38px rgba(236, 72, 153, 0.35), 0 0 28px rgba(56, 189, 248, 0.25);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .chaiz-dev-logo-ring img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          border-radius: 50%;
          background: #090d1a;
        }

        @media (max-width: 900px) {
          .chaiz-dev-logo-ring {
            width: 130px;
            height: 130px;
          }
        }

        @media (max-width: 768px) {
          .chaiz-dev-slide {
            min-height: 224px;
            max-height: none !important;
          }

          .chaiz-dev-overlay {
            padding: 12px 14px !important;
            gap: 10px;
          }

          .chaiz-dev-slide .itemku-slide-top-badges {
            margin-bottom: 5px !important;
            flex-wrap: wrap;
          }

          .chaiz-dev-slide .itemku-slide-title {
            font-size: 14.5px !important;
            margin-bottom: 5px !important;
          }

          .chaiz-dev-info-grid {
            gap: 4px;
            margin: 4px 0 8px;
          }

          .chaiz-dev-chip {
            padding: 3px 7px;
            font-size: 9.5px;
            border-radius: 6px;
          }

          .chaiz-dev-slide .btn-itemku-hero-cta {
            padding: 6px 11px !important;
            font-size: 11px !important;
          }

          .chaiz-dev-logo-showcase {
            padding-right: 0;
          }

          .chaiz-dev-logo-ring {
            width: 78px;
            height: 78px;
            padding: 4px;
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
                {!slide.isChaizDevSlide && (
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
                )}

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

                    <h2 className="itemku-slide-title">{slide.title}</h2>

                    {slide.isChaizDevSlide ? (
                      <div className="chaiz-dev-info-grid">
                        <span className="chaiz-dev-chip">
                          <i className="fa-solid fa-code"></i>
                          <span>Developer: {slide.developer}</span>
                        </span>
                        <span className="chaiz-dev-chip">
                          <i className="fa-solid fa-school"></i>
                          <span>Sekolah: {slide.school}</span>
                        </span>
                        <span className="chaiz-dev-chip">
                          <i className="fa-solid fa-users-gear"></i>
                          <span>Tim Pengembang: {slide.team}</span>
                        </span>
                      </div>
                    ) : (
                      <p className="itemku-slide-desc">{slide.desc}</p>
                    )}

                    <div className="itemku-slide-action-row">
                      <button
                        type="button"
                        className="btn-itemku-hero-cta"
                        onClick={slide.action}
                      >
                        <i className={`fa-solid ${slide.btnIcon}`}></i>
                        <span>{slide.btnText}</span>
                        <i className="fa-solid fa-arrow-right"></i>
                      </button>

                      {!slide.isChaizDevSlide && (
                        <div className="itemku-slide-features-inline">
                          <span><i className="fa-solid fa-shield-halved text-success"></i> 100% Legal</span>
                          <span><i className="fa-solid fa-bolt text-warning"></i> Proses Kilat</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {slide.isChaizDevSlide && (
                    <div className="chaiz-dev-logo-showcase">
                      <div className="chaiz-dev-logo-ring">
                        <img src={slide.logoImage || '/chaizz.png'} alt="Logo ChaizStore" />
                      </div>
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
