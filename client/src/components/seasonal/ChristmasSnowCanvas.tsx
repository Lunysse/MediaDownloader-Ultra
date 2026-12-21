import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

interface ChristmasSnowCanvasProps {
  enabled?: boolean;
}

interface Snowflake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  alpha: number;
}

export function ChristmasSnowCanvas({ enabled = true }: ChristmasSnowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!enabled || prefersReduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Cache del banco de nieve inferior: se dibuja 1 sola vez por resize en vez de cada frame
    const driftCanvas = document.createElement('canvas');
    const driftCtx = driftCanvas.getContext('2d');

    let width = window.innerWidth;
    let height = window.innerHeight;
    let rafId = 0;
    let lastDraw = 0;
    let paused = document.hidden;
    let windTarget = 0;
    let windCurrent = 0;
    const TARGET_FRAME_MS = 32; // ~30 FPS fluidos con ~75% menos CPU que 60-120 FPS

    const renderStaticSnowdrift = () => {
      if (!driftCtx) return;
      const driftH = 28;
      driftCanvas.width = width;
      driftCanvas.height = driftH;
      driftCtx.clearRect(0, 0, width, driftH);

      const driftSamples = 140;
      const driftHeights = new Float32Array(driftSamples + 1);
      for (let i = 0; i <= driftSamples; i++) {
        const t = i / driftSamples;
        const base =
          11 +
          Math.sin(t * Math.PI * 6) * 3.4 +
          Math.sin(t * Math.PI * 15 + 1.2) * 1.9 +
          Math.cos(t * Math.PI * 29 + 0.4) * 0.95 +
          Math.sin(t * Math.PI * 2) * 3.5;
        driftHeights[i] = Math.max(6, base);
      }

      driftCtx.beginPath();
      driftCtx.moveTo(0, driftH);
      for (let i = 0; i <= driftSamples; i++) {
        const x = (i / driftSamples) * width;
        const y = driftH - driftHeights[i];
        if (i === 0) driftCtx.lineTo(x, y);
        else {
          const prevX = ((i - 1) / driftSamples) * width;
          const prevY = driftH - driftHeights[i - 1];
          driftCtx.quadraticCurveTo(prevX, prevY, (prevX + x) * 0.5, (prevY + y) * 0.5);
        }
      }
      driftCtx.lineTo(width, driftH - driftHeights[driftSamples]);
      driftCtx.lineTo(width, driftH);
      driftCtx.closePath();

      const grad = driftCtx.createLinearGradient(0, 4, 0, driftH);
      grad.addColorStop(0, 'rgba(241, 246, 255, 0.9)');
      grad.addColorStop(0.55, 'rgba(222, 232, 248, 0.82)');
      grad.addColorStop(1, 'rgba(198, 214, 238, 0.74)');
      driftCtx.fillStyle = grad;
      driftCtx.fill();
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      // DPR 1x reduce memoria GPU/VRAM en WebView2 hasta 4x
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      renderStaticSnowdrift();
    };
    resize();

    const flakeCount = Math.min(85, Math.max(45, Math.floor((width * height) / 22000)));
    const makeFlake = (randomY: boolean): Snowflake => {
      const depth = Math.random();
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -10 - Math.random() * 35,
        r: 1.0 + depth * 1.9,
        vy: 0.65 + depth * 1.5,
        vx: (Math.random() - 0.5) * 0.4,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 0.014 + Math.random() * 0.02,
        swayAmp: 0.3 + depth * 0.7,
        alpha: 0.28 + depth * 0.58
      };
    };

    const flakes: Snowflake[] = Array.from({ length: flakeCount }, () => makeFlake(true));

    const onPointerMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(width, 1) - 0.5;
      windTarget = nx * 1.25;
    };

    const updatePauseState = () => {
      paused = document.hidden;
      if (!paused && !rafId) {
        lastDraw = 0;
        rafId = window.requestAnimationFrame(draw);
      }
    };

    const onWindowBlur = () => {
      paused = true;
    };
    const onWindowFocus = () => {
      paused = document.hidden;
      if (!paused && !rafId) {
        lastDraw = 0;
        rafId = window.requestAnimationFrame(draw);
      }
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('blur', onWindowBlur, { passive: true });
    window.addEventListener('focus', onWindowFocus, { passive: true });
    document.addEventListener('visibilitychange', updatePauseState);

    const draw = (now: number) => {
      if (paused) {
        rafId = 0;
        return;
      }
      if (lastDraw && now - lastDraw < TARGET_FRAME_MS) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }
      lastDraw = now;

      ctx.clearRect(0, 0, width, height);
      windCurrent += (windTarget - windCurrent) * 0.06;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.swayPhase += f.swaySpeed;
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.swayPhase) * f.swayAmp + windCurrent;

        if (f.x < -8) f.x = width + 8;
        if (f.x > width + 8) f.x = -8;
        if (f.y > height - 6) {
          flakes[i] = makeFlake(false);
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(240, 247, 255, ${f.alpha})`;
        ctx.fill();
      }

      if (driftCanvas.width > 0) {
        ctx.drawImage(driftCanvas, 0, height - driftCanvas.height);
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', updatePauseState);
    };
  }, [enabled, prefersReduced]);

  if (!enabled || prefersReduced) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[1] pointer-events-none"
    />
  );
}
