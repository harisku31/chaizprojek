import React, { useEffect, useRef } from 'react';

const FIRE_THEMES = {
  orange: {
    stops: [
      { at: 0, rgb: [95, 6, 0] },
      { at: 0.25, rgb: [215, 34, 6] },
      { at: 0.56, rgb: [255, 130, 16] },
      { at: 0.82, rgb: [255, 220, 70] },
      { at: 1, rgb: [255, 254, 235] }
    ],
    emberTrailEarly: [254, 240, 138],
    emberTrailLate: [251, 146, 60],
    emberTailClear: 'rgba(234, 88, 12, 0)',
    emberCore: [255, 251, 235],
    emberMid: [251, 146, 60],
    emberEdge: 'rgba(220, 38, 38, 0)',
    ambientInner: ['rgba(249, 115, 22,', 'rgba(220, 38, 38,', 'rgba(69, 10, 10, 0)'],
    ambientOuter: ['rgba(249, 115, 22,', 'rgba(220, 38, 38,', 'rgba(127, 29, 29, 0)']
  },
  blue: {
    stops: [
      { at: 0, rgb: [8, 28, 145] },
      { at: 0.25, rgb: [14, 96, 248] },
      { at: 0.56, rgb: [28, 188, 255] },
      { at: 0.82, rgb: [120, 236, 255] },
      { at: 1, rgb: [244, 254, 255] }
    ],
    emberTrailEarly: [207, 250, 254],
    emberTrailLate: [56, 189, 248],
    emberTailClear: 'rgba(37, 99, 235, 0)',
    emberCore: [240, 253, 255],
    emberMid: [56, 189, 248],
    emberEdge: 'rgba(29, 78, 216, 0)',
    ambientInner: ['rgba(14, 165, 233,', 'rgba(37, 99, 235,', 'rgba(15, 23, 82, 0)'],
    ambientOuter: ['rgba(56, 189, 248,', 'rgba(37, 99, 235,', 'rgba(15, 23, 82, 0)']
  }
};

function buildFirePalette(stops) {
  const paletteR = new Uint8ClampedArray(256);
  const paletteG = new Uint8ClampedArray(256);
  const paletteB = new Uint8ClampedArray(256);
  const paletteA = new Uint8ClampedArray(256);

  for (let i = 0; i < 256; i += 1) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let j = 0; j < stops.length - 1; j += 1) {
      if (t >= stops[j].at && t <= stops[j + 1].at) {
        s0 = stops[j];
        s1 = stops[j + 1];
        break;
      }
    }
    const span = Math.max(0.0001, s1.at - s0.at);
    const k = (t - s0.at) / span;
    paletteR[i] = s0.rgb[0] + (s1.rgb[0] - s0.rgb[0]) * k;
    paletteG[i] = s0.rgb[1] + (s1.rgb[1] - s0.rgb[1]) * k;
    paletteB[i] = s0.rgb[2] + (s1.rgb[2] - s0.rgb[2]) * k;
    paletteA[i] =
      t < 0.065 ? 0 : Math.min(255, Math.pow((t - 0.065) / 0.935, 0.72) * 278);
  }

  return { paletteR, paletteG, paletteB, paletteA };
}

/**
 * Real-time HTML5 Canvas 2D advected fire + rising ember engine
 * for hero banner poster cards. Supports "orange" (MLBB) and "blue" (Gemini) tones.
 */
export default function PosterFireEffect({
  variant = 'inner',
  tone = 'orange',
  isHovered = false,
  className = ''
}) {
  const canvasRef = useRef(null);
  const hoveredRef = useRef(isHovered);

  useEffect(() => {
    hoveredRef.current = isHovered;
  }, [isHovered]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const container = canvas.parentElement;
    const cardEl = container?.parentElement;
    if (!container) return undefined;

    const theme = FIRE_THEMES[tone] || FIRE_THEMES.orange;
    const { paletteR, paletteG, paletteB, paletteA } = buildFirePalette(theme.stops);

    const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let prefersReduced = Boolean(reducedMotionQuery?.matches);

    const gw = variant === 'inner' ? 108 : 128;
    const gh = variant === 'inner' ? 166 : 196;

    const offCanvas = document.createElement('canvas');
    offCanvas.width = gw;
    offCanvas.height = gh;
    const offCtx = offCanvas.getContext('2d');
    if (!offCtx) return undefined;

    const imgData = offCtx.createImageData(gw, gh);
    const pixels = imgData.data;

    let heat = new Float32Array(gw * gh);
    let nextHeat = new Float32Array(gw * gh);

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cardBox = { left: 0, top: 0, width: 196, height: 304 };

    let rafId = 0;
    let isVisible = true;
    let isTabActive = !document.hidden;
    let lastTime = performance.now();
    let simAccum = 0;
    let simTime = tone === 'blue' ? 17.3 : 0; // offset phase so adjacent cards flicker independently
    let heatBoost = 1;

    const rand = (min, max) => min + Math.random() * (max - min);
    const embers = [];

    const spawnEmber = (e = {}, randomAge = false) => {
      if (variant === 'inner') {
        e.x = rand(width * 0.06, width * 0.94);
        e.y = rand(height * 0.52, height * 0.95);
        e.vx = rand(-18, 18);
        e.vy = rand(-115, -55);
        e.radius = rand(0.55, 1.3);
      } else {
        const { left, top, width: cw, height: ch } = cardBox;
        const right = left + cw;
        const bottom = top + ch;
        const pick = Math.random();
        if (pick < 0.64) {
          e.x = rand(left + 4, right - 4);
          e.y = top + rand(-3, 3);
        } else if (pick < 0.82) {
          e.x = left + rand(-4, 2);
          e.y = rand(top + 10, bottom - 18);
        } else {
          e.x = right + rand(-2, 4);
          e.y = rand(top + 10, bottom - 18);
        }
        e.vx = rand(-18, 18);
        e.vy = rand(-72, -32);
        e.radius = rand(0.55, 1.25);
      }
      e.maxLife = rand(0.6, 1.45);
      e.life = randomAge ? rand(0, e.maxLife) : 0;
      e.seed = rand(0, Math.PI * 2);
      e.sway = rand(16, 36);
      e.flicker = rand(12, 24);
      return e;
    };

    const initEmbers = () => {
      embers.length = 0;
      const count = variant === 'inner' ? 38 : 34;
      for (let i = 0; i < count; i += 1) {
        embers.push(spawnEmber({}, true));
      }
    };

    const injectFuel = (boost) => {
      const t = simTime;
      if (variant === 'inner') {
        for (let x = 0; x < gw; x += 1) {
          const wave =
            0.55 +
            0.25 * Math.sin(x * 0.18 + t * 7.2) +
            0.2 * Math.cos(x * 0.33 - t * 10.8);
          const edgeBoost = x < 14 || x > gw - 15 ? 1.08 : 1.0;
          const baseVal = Math.min(
            255,
            (170 + wave * 110 + Math.random() * 38) * boost * edgeBoost
          );
          for (let row = gh - 8; row < gh; row += 1) {
            const depthRatio = (row - (gh - 8)) / 7;
            const val = baseVal * (0.58 + 0.42 * depthRatio);
            const idx = row * gw + x;
            if (val > heat[idx]) heat[idx] = val;
          }
        }

        const sideStart = Math.floor(gh * 0.22);
        const sideEnd = Math.floor(gh * 0.94);
        for (let y = sideStart; y < sideEnd; y += 1) {
          const heightFade = (y - sideStart) / Math.max(1, sideEnd - sideStart);
          const lickL = 0.5 + 0.5 * Math.sin(y * 0.22 + t * 9.5);
          const lickR = 0.5 + 0.5 * Math.cos(y * 0.22 - t * 9.1);
          const baseSide = (70 + heightFade * 95) * boost;

          for (let dx = 0; dx < 3; dx += 1) {
            const falloff = 1 - dx * 0.28;
            const vL = Math.min(245, (baseSide + lickL * 90 + Math.random() * 30) * falloff);
            const vR = Math.min(245, (baseSide + lickR * 90 + Math.random() * 30) * falloff);
            const idxL = y * gw + dx;
            const idxR = y * gw + (gw - 1 - dx);
            if (vL > heat[idxL]) heat[idxL] = vL;
            if (vR > heat[idxR]) heat[idxR] = vR;
          }
        }
      } else {
        const wSafe = Math.max(1, width);
        const hSafe = Math.max(1, height);
        const cLeft = Math.max(2, Math.round((cardBox.left / wSafe) * gw));
        const cRight = Math.min(
          gw - 3,
          Math.round(((cardBox.left + cardBox.width) / wSafe) * gw)
        );
        const cTop = Math.max(2, Math.round((cardBox.top / hSafe) * gh));
        const cBottom = Math.min(
          gh - 3,
          Math.round(((cardBox.top + cardBox.height) / hSafe) * gh)
        );

        for (let x = cLeft + 2; x <= cRight - 2; x += 1) {
          const edgeCurve = Math.sin(((x - cLeft) / Math.max(1, cRight - cLeft)) * Math.PI);
          const hotWave =
            0.45 +
            0.35 * Math.sin(x * 0.26 + t * 8.8) +
            0.25 * Math.cos(x * 0.48 - t * 12.6);
          const val = Math.min(
            245,
            (130 + hotWave * 115 + Math.random() * 35) * (0.45 + 0.6 * edgeCurve) * boost
          );
          for (let dy = -1; dy <= 2; dy += 1) {
            const ry = cTop + dy;
            if (ry >= 0 && ry < gh) {
              const idx = ry * gw + x;
              if (val > heat[idx]) heat[idx] = val;
            }
          }
        }

        for (let y = cTop + 6; y <= cBottom - 6; y += 1) {
          const edgeHeightFade = Math.sin(
            ((y - (cTop + 6)) / Math.max(1, cBottom - cTop - 12)) * Math.PI
          );
          const pulseL = 0.45 + 0.55 * Math.sin(y * 0.26 + t * 10.2);
          const pulseR = 0.45 + 0.55 * Math.cos(y * 0.26 - t * 9.8);
          const valL = Math.min(
            230,
            (92 + pulseL * 110 + Math.random() * 28) * (0.45 + 0.55 * edgeHeightFade) * boost
          );
          const valR = Math.min(
            230,
            (92 + pulseR * 110 + Math.random() * 28) * (0.45 + 0.55 * edgeHeightFade) * boost
          );

          for (let dx = -1; dx <= 1; dx += 1) {
            if (cLeft + dx >= 0 && cLeft + dx < gw) {
              const iL = y * gw + (cLeft + dx);
              if (valL > heat[iL]) heat[iL] = valL;
            }
            if (cRight - dx >= 0 && cRight - dx < gw) {
              const iR = y * gw + (cRight - dx);
              if (valR > heat[iR]) heat[iR] = valR;
            }
          }
        }

        for (let x = cLeft + 4; x <= cRight - 4; x += 1) {
          const edgeCurve = Math.sin(((x - cLeft) / Math.max(1, cRight - cLeft)) * Math.PI);
          const glow = 0.5 + 0.5 * Math.sin(x * 0.21 - t * 6.5);
          const val = Math.min(
            185,
            (75 + glow * 85 + Math.random() * 22) * (0.5 + 0.5 * edgeCurve) * boost
          );
          const idx = cBottom * gw + x;
          if (val > heat[idx]) heat[idx] = val;
        }
      }
    };

    const stepSimulation = (dt, boost) => {
      simTime += dt;
      injectFuel(boost);

      const t = simTime;
      const wSafe = Math.max(1, width);
      const cLeftGrid = (cardBox.left / wSafe) * gw;
      const cRightGrid = ((cardBox.left + cardBox.width) / wSafe) * gw;
      const cMidX = (cLeftGrid + cRightGrid) * 0.5;

      const riseBase = variant === 'inner' ? 1.54 : 1.38;
      const coolBase = variant === 'inner' ? 1.78 : 3.55;

      for (let y = 0; y < gh - 1; y += 1) {
        const rowOffset = y * gw;
        for (let x = 0; x < gw; x += 1) {
          let wind =
            Math.sin(y * 0.16 + t * 6.4 + x * 0.05) * 0.58 +
            Math.cos(y * 0.29 - t * 9.6 + x * 0.11) * 0.36;

          if (variant === 'outer') {
            if (x < cLeftGrid + 2) wind -= 0.2;
            else if (x > cRightGrid - 2) wind += 0.2;
          } else {
            wind += (gw * 0.5 - x) * 0.004;
          }

          const rise =
            riseBase + 0.35 * Math.sin(x * 0.18 + y * 0.12 - t * 7.2);

          const srcX = Math.max(0, Math.min(gw - 1.001, x - wind));
          const srcY = Math.max(0, Math.min(gh - 1.001, y + rise));

          const x0 = Math.floor(srcX);
          const y0 = Math.floor(srcY);
          const x1 = Math.min(gw - 1, x0 + 1);
          const y1 = Math.min(gh - 1, y0 + 1);
          const fx = srcX - x0;
          const fy = srcY - y0;

          const h00 = heat[y0 * gw + x0];
          const h10 = heat[y0 * gw + x1];
          const h01 = heat[y1 * gw + x0];
          const h11 = heat[y1 * gw + x1];

          const sampled =
            (h00 * (1 - fx) + h10 * fx) * (1 - fy) +
            (h01 * (1 - fx) + h11 * fx) * fy;

          const tongueBreakup =
            0.5 +
            0.5 *
              Math.sin(x * 0.31 + Math.sin(y * 0.17 - t * 5.6) * 2.1) *
              Math.cos(y * 0.2 + t * 7.4);

          let cool =
            (coolBase + tongueBreakup * (variant === 'inner' ? 2.65 : 4.2) + Math.random() * 1.8) /
            Math.pow(boost, 0.78);

          if (variant === 'outer' && Math.abs(x - cMidX) < (cRightGrid - cLeftGrid) * 0.44) {
            cool += 0.35;
          }

          nextHeat[rowOffset + x] = Math.max(0, sampled - cool);
        }
      }

      const lastRow = (gh - 1) * gw;
      for (let x = 0; x < gw; x += 1) {
        nextHeat[lastRow + x] = Math.max(0, heat[lastRow + x] * 0.85);
      }

      const tmp = heat;
      heat = nextHeat;
      nextHeat = tmp;
    };

    const warmupSimulation = () => {
      for (let i = 0; i < 42; i += 1) {
        stepSimulation(1 / 42, 1);
      }
    };

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (cardEl) {
        const cardRect = cardEl.getBoundingClientRect();
        cardBox = {
          left: cardRect.left - rect.left,
          top: cardRect.top - rect.top,
          width: cardRect.width,
          height: cardRect.height
        };
      } else {
        cardBox = { left: 0, top: 0, width, height };
      }

      if (!embers.length) {
        initEmbers();
        warmupSimulation();
      }
    };

    const drawGridFire = (boost) => {
      const len = gw * gh;
      for (let i = 0; i < len; i += 1) {
        const v = Math.min(255, Math.max(0, heat[i] | 0));
        const p = i * 4;
        pixels[p] = paletteR[v];
        pixels[p + 1] = paletteG[v];
        pixels[p + 2] = paletteB[v];
        pixels[p + 3] = paletteA[v];
      }
      offCtx.putImageData(imgData, 0, 0);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      ctx.globalAlpha = variant === 'inner' ? 0.94 : 0.92;
      ctx.drawImage(offCanvas, 0, 0, width, height);

      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (variant === 'inner' ? 0.42 : 0.36) * Math.min(1.25, boost);
      ctx.drawImage(offCanvas, 0, 0, width, height);
      ctx.restore();
    };

    const drawEmbers = (dt, boost) => {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      const [teR, teG, teB] = theme.emberTrailEarly;
      const [tlR, tlG, tlB] = theme.emberTrailLate;
      const [cR, cG, cB] = theme.emberCore;
      const [mR, mG, mB] = theme.emberMid;

      for (let i = 0; i < embers.length; i += 1) {
        const e = embers[i];
        e.life += dt;
        if (e.life >= e.maxLife) {
          spawnEmber(e, false);
        }

        const prog = e.life / e.maxLife;
        const flutter = Math.sin(simTime * 8.2 + e.seed) * e.sway;
        const prevX = e.x;
        const prevY = e.y;
        e.x += (e.vx + flutter) * dt;
        e.y += e.vy * boost * dt;

        const flicker = 0.45 + 0.55 * Math.abs(Math.sin(simTime * e.flicker + e.seed));
        const alpha = Math.sin(prog * Math.PI) * flicker * Math.min(1.18, boost);
        if (alpha <= 0.02) continue;

        const tailX = e.x - (e.x - prevX) * 1.9;
        const tailY = e.y - (e.y - prevY) * 1.9;

        const trailGrad = ctx.createLinearGradient(tailX, tailY, e.x, e.y);
        trailGrad.addColorStop(0, theme.emberTailClear);
        trailGrad.addColorStop(
          1,
          prog < 0.35
            ? `rgba(${teR}, ${teG}, ${teB}, ${alpha * 0.85})`
            : `rgba(${tlR}, ${tlG}, ${tlB}, ${alpha * 0.78})`
        );

        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = e.radius;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();

        const glowGrad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.radius * 2.8);
        glowGrad.addColorStop(0, `rgba(${cR}, ${cG}, ${cB}, ${alpha * 0.95})`);
        glowGrad.addColorStop(0.45, `rgba(${mR}, ${mG}, ${mB}, ${alpha * 0.5})`);
        glowGrad.addColorStop(1, theme.emberEdge);
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const drawAmbientGlow = (boost) => {
      const pulse = 0.92 + 0.08 * Math.sin(simTime * 7.2);
      if (variant === 'inner') {
        const [a0, a1, a2] = theme.ambientInner;
        const grad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.72,
          4,
          width * 0.5,
          height * 0.65,
          width * 0.78
        );
        grad.addColorStop(0, `${a0} ${0.32 * pulse * boost})`);
        grad.addColorStop(0.5, `${a1} ${0.2 * pulse * boost})`);
        grad.addColorStop(1, a2);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      } else {
        const [a0, a1, a2] = theme.ambientOuter;
        const { left, top, width: cw, height: ch } = cardBox;
        const cx = left + cw * 0.5;
        const cy = top + ch * 0.45;
        const aura = ctx.createRadialGradient(
          cx,
          cy,
          cw * 0.24,
          cx,
          cy,
          Math.max(cw, ch) * 0.72
        );
        aura.addColorStop(0, `${a0} ${0.26 * pulse * boost})`);
        aura.addColorStop(0.55, `${a1} ${0.2 * pulse * boost})`);
        aura.addColorStop(1, a2);
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, width, height);
      }
    };

    const renderFrame = (dt) => {
      if (!width || !height) return;
      const targetBoost = hoveredRef.current ? 1.2 : 1;
      heatBoost += (targetBoost - heatBoost) * Math.min(1, dt * 8);

      const stepDt = 1 / 42;
      simAccum = Math.min(simAccum + dt, stepDt * 3);
      while (simAccum >= stepDt) {
        stepSimulation(stepDt, heatBoost);
        simAccum -= stepDt;
      }

      ctx.clearRect(0, 0, width, height);
      drawAmbientGlow(heatBoost);
      drawGridFire(heatBoost);
      drawEmbers(dt, heatBoost);
    };

    const tick = (now) => {
      rafId = 0;
      if (!isVisible || !isTabActive || prefersReduced) return;

      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;
      renderFrame(dt);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (prefersReduced) {
        renderFrame(0.024);
        return;
      }
      if (!rafId && isVisible && isTabActive) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    updateSize();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            updateSize();
            if (prefersReduced) renderFrame(0.024);
          })
        : null;
    if (resizeObserver) {
      resizeObserver.observe(container);
      if (cardEl) resizeObserver.observe(cardEl);
    }

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              isVisible = Boolean(entry?.isIntersecting);
              if (isVisible) startLoop();
              else stopLoop();
            },
            { threshold: 0.05 }
          )
        : null;
    if (intersectionObserver) {
      intersectionObserver.observe(cardEl || container);
    }

    const onVisibilityChange = () => {
      isTabActive = !document.hidden;
      if (isTabActive) startLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onMotionPrefChange = (e) => {
      prefersReduced = Boolean(e.matches);
      if (prefersReduced) {
        stopLoop();
        renderFrame(0.024);
      } else {
        startLoop();
      }
    };
    reducedMotionQuery?.addEventListener?.('change', onMotionPrefChange);

    startLoop();

    return () => {
      stopLoop();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotionQuery?.removeEventListener?.('change', onMotionPrefChange);
    };
  }, [variant, tone]);

  const baseClass =
    variant === 'outer'
      ? 'hero-poster-outer-fire-canvas'
      : 'hero-poster-inner-fire-canvas';

  return (
    <canvas
      ref={canvasRef}
      className={className ? `${baseClass} ${className}` : baseClass}
      aria-hidden="true"
    />
  );
}
