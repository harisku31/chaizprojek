import React, { useRef, useEffect, useState } from 'react';

export default function CtaBanner() {
  const stageRef = useRef(null);
  const [isHovered, setIsHovered] = useState(false);

  const animRef = useRef({
    rx: 0,
    ry: 0,
    mx: 50,
    my: 50,
    px: 0,
    py: 0,
    hover: 0,
    targetRx: 0,
    targetRy: 0,
    targetMx: 50,
    targetMy: 50,
    targetPx: 0,
    targetPy: 0,
    targetHover: 0,
    isHovered: false,
    isInView: true,
    reducedMotion: false,
    rafId: null
  });

  const applyVars = () => {
    const el = stageRef.current;
    if (!el) return;
    const s = animRef.current;
    el.style.setProperty('--rx', `${s.rx.toFixed(3)}deg`);
    el.style.setProperty('--ry', `${s.ry.toFixed(3)}deg`);
    el.style.setProperty('--mx', `${s.mx.toFixed(2)}%`);
    el.style.setProperty('--my', `${s.my.toFixed(2)}%`);
    el.style.setProperty('--px', s.px.toFixed(4));
    el.style.setProperty('--py', s.py.toFixed(4));
    el.style.setProperty('--cta-hover', s.hover.toFixed(4));
  };

  const startLoop = () => {
    const s = animRef.current;
    if (s.rafId !== null) return;

    const tick = (now) => {
      if (!s.isHovered && s.isInView && !s.reducedMotion) {
        // Subtle ambient 3D floating motion before cursor touches the banner
        s.targetRx = Math.sin(now * 0.0012) * 0.8;
        s.targetRy = Math.cos(now * 0.001) * 1.1;
        s.targetPx = Math.cos(now * 0.001) * 0.12;
        s.targetPy = Math.sin(now * 0.0012) * 0.09;
        s.targetMx = 50 + Math.cos(now * 0.001) * 12;
        s.targetMy = 50 + Math.sin(now * 0.0012) * 10;
        s.targetHover = 0.14;
      }

      const ease = s.isHovered ? 0.12 : 0.08;
      s.rx += (s.targetRx - s.rx) * ease;
      s.ry += (s.targetRy - s.ry) * ease;
      s.mx += (s.targetMx - s.mx) * ease;
      s.my += (s.targetMy - s.my) * ease;
      s.px += (s.targetPx - s.px) * ease;
      s.py += (s.targetPy - s.py) * ease;
      s.hover += (s.targetHover - s.hover) * ease;

      applyVars();

      const shouldKeepRunning = s.isHovered || (s.isInView && !s.reducedMotion);
      const settled =
        Math.abs(s.targetRx - s.rx) < 0.005 &&
        Math.abs(s.targetRy - s.ry) < 0.005 &&
        Math.abs(s.targetMx - s.mx) < 0.03 &&
        Math.abs(s.targetMy - s.my) < 0.03 &&
        Math.abs(s.targetPx - s.px) < 0.002 &&
        Math.abs(s.targetPy - s.py) < 0.002 &&
        Math.abs(s.targetHover - s.hover) < 0.003;

      if (!shouldKeepRunning && settled) {
        s.rx = s.targetRx;
        s.ry = s.targetRy;
        s.mx = s.targetMx;
        s.my = s.targetMy;
        s.px = s.targetPx;
        s.py = s.targetPy;
        s.hover = s.targetHover;
        applyVars();
        s.rafId = null;
        return;
      }

      s.rafId = requestAnimationFrame(tick);
    };

    s.rafId = requestAnimationFrame(tick);
  };

  const resetToNeutral = () => {
    const s = animRef.current;
    s.targetRx = 0;
    s.targetRy = 0;
    s.targetMx = 50;
    s.targetMy = 50;
    s.targetPx = 0;
    s.targetPy = 0;
    s.targetHover = 0;
    startLoop();
  };

  useEffect(() => {
    const s = animRef.current;
    const mediaQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    s.reducedMotion = Boolean(mediaQuery?.matches);

    const handleMotionChange = (event) => {
      s.reducedMotion = event.matches;
      if (event.matches) {
        s.isHovered = false;
        setIsHovered(false);
        resetToNeutral();
      } else if (s.isInView) {
        startLoop();
      }
    };

    mediaQuery?.addEventListener?.('change', handleMotionChange);

    let observer = null;
    if (typeof IntersectionObserver !== 'undefined' && stageRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          s.isInView = Boolean(entry?.isIntersecting);
          if (s.isInView && !s.reducedMotion) {
            startLoop();
          } else if (!s.isHovered) {
            resetToNeutral();
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(stageRef.current);
    } else if (!s.reducedMotion) {
      startLoop();
    }

    return () => {
      mediaQuery?.removeEventListener?.('change', handleMotionChange);
      observer?.disconnect();
      if (s.rafId !== null) {
        cancelAnimationFrame(s.rafId);
        s.rafId = null;
      }
    };
  }, []);

  const updateTargetFromPointer = (e) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const clamp = (val, min, max) => Math.min(max, Math.max(min, val));
    const nx = clamp((e.clientX - rect.left) / rect.width - 0.5, -0.5, 0.5);
    const ny = clamp((e.clientY - rect.top) / rect.height - 0.5, -0.5, 0.5);

    const s = animRef.current;
    // Tasteful, balanced 3D tilt when cursor touches the banner
    s.targetRx = -ny * 9;
    s.targetRy = nx * 11;
    s.targetMx = (nx + 0.5) * 100;
    s.targetMy = (ny + 0.5) * 100;
    s.targetPx = nx * 2;
    s.targetPy = ny * 2;
    s.targetHover = 1;
    startLoop();
  };

  const handlePointerEnter = (e) => {
    if (e.pointerType !== 'mouse' || animRef.current.reducedMotion) return;
    animRef.current.isHovered = true;
    setIsHovered(true);
    updateTargetFromPointer(e);
  };

  const handlePointerMove = (e) => {
    if (e.pointerType !== 'mouse' || animRef.current.reducedMotion) return;
    animRef.current.isHovered = true;
    updateTargetFromPointer(e);
  };

  const handlePointerLeave = () => {
    animRef.current.isHovered = false;
    setIsHovered(false);
    if (!animRef.current.isInView || animRef.current.reducedMotion) {
      resetToNeutral();
    } else {
      startLoop();
    }
  };

  return (
    <section className="cta-section">
      <div className="container cta-container">
        <div
          ref={stageRef}
          className={`cta-3d-stage ${isHovered ? 'is-3d-active' : ''}`}
          onPointerEnter={handlePointerEnter}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
        >
          <div className="cta-card cta-card-3d">
            {/* Subtle physical 3D edge plate */}
            <div className="cta-depth-plate cta-depth-plate-1" aria-hidden="true"></div>

            {/* Clipped patterned & holographic surface */}
            <div className="cta-card-surface" aria-hidden="true">
              <div className="cta-iso-pattern"></div>
              <div className="cta-surface-orb cta-surface-orb-1"></div>
              <div className="cta-surface-orb cta-surface-orb-2"></div>
              <div className="cta-surface-orb cta-surface-orb-3"></div>
              <div className="cta-holo-foil"></div>
              <div className="cta-surface-glare"></div>
              <div className="cta-surface-sheen"></div>
              <div className="cta-readability-scrim"></div>
            </div>

            {/* Clean Luminous Rim */}
            <div className="cta-card-rim" aria-hidden="true"></div>

            {/* Foreground Content */}
            <div className="cta-content">
              <div className="cta-pill-tag">
                <i className="fa-solid fa-wand-magic-sparkles"></i>
                <span>REQUEST CUSTOM AKUN</span>
              </div>
              <h2>Mau Request Akun Premium Lainnya?</h2>
              <p>
                Belum menemukan akun yang kamu cari? Hubungi admin untuk request aplikasi atau akun digital lainnya dengan harga terbaik.
              </p>
              <div className="cta-actions-row">
                <a
                  href="https://wa.me/6287795172347?text=Halo%20Admin%20ChaizStore,%20saya%20mau%20request%20akun%20premium"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary cta-btn-3d"
                >
                  <i className="fa-brands fa-whatsapp"></i>
                  <span>Chat Admin Sekarang</span>
                  <i className="fa-solid fa-arrow-right cta-btn-arrow"></i>
                </a>
                <span className="cta-fast-note">
                  <i className="fa-solid fa-bolt"></i> Fast Respon Admin
                </span>
              </div>
            </div>

            {/* Balanced Right-Side 3D Visual Cluster */}
            <div className="cta-visual-3d" aria-hidden="true">
              <div className="cta-visual-glow"></div>

              <div className="cta-orbit-tilt cta-orbit-tilt-outer">
                <div className="cta-orbit-ring cta-orbit-ring-outer"></div>
              </div>

              {/* Small subtle orbiting 3D cube */}
              <div className="cta-cube-anchor">
                <div className="cta-mini-cube">
                  <span className="cube-face cube-front"></span>
                  <span className="cube-face cube-back"></span>
                  <span className="cube-face cube-right"></span>
                  <span className="cube-face cube-left"></span>
                  <span className="cube-face cube-top"></span>
                  <span className="cube-face cube-bottom"></span>
                </div>
              </div>

              {/* Clean 3D frosted centerpiece tile */}
              <div className="cta-prism-stage">
                <div className="cta-prism-slab cta-prism-slab-1"></div>
                <div className="cta-icon-box cta-icon-box-3d"></div>
                <div className="cta-prism-icon-float">
                  <i className="fa-solid fa-headset"></i>
                </div>
              </div>

              <div className="cta-float-chip cta-float-chip-vip">
                <i className="fa-solid fa-crown"></i>
                <span>VIP Request</span>
              </div>
              <div className="cta-float-chip cta-float-chip-fast">
                <i className="fa-solid fa-shield-halved"></i>
                <span>Bergaransi</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
