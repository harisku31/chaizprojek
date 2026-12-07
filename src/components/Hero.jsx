import React, { useState } from 'react';
import PosterFireEffect from './PosterFireEffect';

const POSTER_FOREGROUND_EMBERS = [
  { left: '12%', size: '3px', duration: '2.1s', delay: '0s', drift: '-10px' },
  { left: '26%', size: '2.5px', duration: '1.8s', delay: '0.45s', drift: '12px' },
  { left: '42%', size: '3.5px', duration: '2.4s', delay: '0.9s', drift: '-8px' },
  { left: '58%', size: '2.5px', duration: '1.9s', delay: '0.25s', drift: '10px' },
  { left: '72%', size: '3px', duration: '2.25s', delay: '1.2s', drift: '-12px' },
  { left: '84%', size: '2.5px', duration: '1.7s', delay: '0.7s', drift: '8px' },
  { left: '34%', size: '2px', duration: '2.6s', delay: '1.5s', drift: '14px' }
];

function PosterEmbersOverlay() {
  return (
    <div className="hero-poster-foreground-embers" aria-hidden="true">
      {POSTER_FOREGROUND_EMBERS.map((ember, idx) => (
        <span
          key={idx}
          className="hero-poster-ember-speck"
          style={{
            '--ember-left': ember.left,
            '--ember-size': ember.size,
            '--ember-dur': ember.duration,
            '--ember-delay': ember.delay,
            '--ember-drift': ember.drift
          }}
        />
      ))}
    </div>
  );
}

export default function Hero({ onSwitchTab }) {
  const [mlbbHovered, setMlbbHovered] = useState(false);
  const [mlbbImgFallback, setMlbbImgFallback] = useState(false);

  const handleOpenMlbb = (e) => {
    e?.stopPropagation?.();
    if (onSwitchTab) {
      onSwitchTab('mlbb');
    } else {
      window.location.hash = 'mlbb';
    }
  };

  const handleOpenSteam = (e) => {
    e?.stopPropagation?.();
    if (onSwitchTab) {
      onSwitchTab('steam');
    } else {
      window.location.hash = 'steam';
    }
  };

  return (
    <section className="hero-landscape-section itemku-hero-section">
      <div className="hero-fullbleed-container">
        <div className="hero-wallpaper-banner">
          <img
            src="/catalog-wallpaper.png"
            alt="ChaizStore Banner Wallpaper"
            className="hero-wallpaper-bg"
            onError={(e) => {
              if (e.currentTarget.src.indexOf('banner-premium-ai.png') === -1) {
                e.currentTarget.src = '/banner-premium-ai.png';
              }
            }}
          />

          <div className="hero-wallpaper-overlay">
            {/* Poster Kiri: Top Up Mobile Legends */}
            <div
              className="product-card itemku-product-card hero-featured-gemini-card hero-poster-card hero-poster-card-fire hero-poster-card-mlbb"
              onClick={handleOpenMlbb}
              onMouseEnter={() => setMlbbHovered(true)}
              onMouseLeave={() => setMlbbHovered(false)}
              onFocus={() => setMlbbHovered(true)}
              onBlur={() => setMlbbHovered(false)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleOpenMlbb(e);
                }
              }}
            >
              <div className="hero-poster-outer-fire" aria-hidden="true">
                <PosterFireEffect variant="outer" tone="orange" isHovered={mlbbHovered} />
              </div>

              <div className="hero-poster-bg-wrap hero-poster-bg-wrap-mlbb">
                <PosterFireEffect variant="inner" tone="orange" isHovered={mlbbHovered} />
                <img
                  src="/mlbb-poster.png"
                  alt="Top Up Mobile Legends"
                  className={`hero-poster-bg-img hero-poster-bg-img-mlbb${mlbbImgFallback ? ' is-fallback' : ''}`}
                  onError={(e) => {
                    if (e.currentTarget.src.indexOf('mobilelegends.jpg') === -1) {
                      setMlbbImgFallback(true);
                      e.currentTarget.src = '/mobilelegends.jpg';
                    }
                  }}
                />
              </div>

              <PosterEmbersOverlay />

              <div className="hero-poster-body hero-poster-body-mlbb">
                <h3 className="hero-poster-title hero-poster-title-mlbb">Mobile Legends</h3>
                <p className="hero-poster-desc">
                  Top Up Diamonds MLBB 24 Jam Proses Kilat
                </p>

                <button
                  type="button"
                  className="btn-itemku-buy hero-poster-btn hero-poster-btn-fire hero-poster-btn-mlbb"
                  onClick={handleOpenMlbb}
                  title="Top Up Mobile Legends"
                >
                  <i className="fa-solid fa-bolt"></i>
                  <span>Top Up</span>
                </button>
              </div>
            </div>

            {/* Poster Kanan: Steam */}
            <div
              className="product-card itemku-product-card hero-featured-gemini-card hero-poster-card"
              onClick={handleOpenSteam}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleOpenSteam(e);
                }
              }}
            >
              <div className="hero-poster-bg-wrap">
                <img
                  src="/steam.png"
                  alt="Steam Key Original"
                  className="hero-poster-bg-img"
                  onError={(e) => {
                    if (e.currentTarget.src.indexOf('banner-steam.png') === -1) {
                      e.currentTarget.src = '/banner-steam.png';
                    }
                  }}
                />
              </div>

              <div className="hero-poster-body">
                <h3 className="hero-poster-title">Steam</h3>
                <p className="hero-poster-desc">
                  Ready Steam Key Original, Epic &amp; Lainnya
                </p>

                <button
                  type="button"
                  className="btn-itemku-buy hero-poster-btn"
                  onClick={handleOpenSteam}
                  title="Cek Paket Steam"
                >
                  <i className="fa-brands fa-steam"></i>
                  <span>Cek Paket</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
