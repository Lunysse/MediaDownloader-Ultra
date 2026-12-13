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

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;
    let hidden = document.hidden;
    let windTarget = 0;
    let windCurrent = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const flakeCount = Math.min(130, Math.max(70, Math.floor((width * height) / 14500)));
    const makeFlake = (randomY: boolean): Snowflake => {
      const depth = Math.random(); // 0 = lejos, 1 = cerca
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -10 - Math.random() * 40,
        r: 0.9 + depth * 2.1,
        vy: 0.35 + depth * 0.95,
        vx: (Math.random() - 0.5) * 0.25,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 0.008 + Math.random() * 0.014,
        swayAmp: 0.25 + depth * 0.55,
        alpha: 0.28 + depth * 0.62
      };
    };

    const flakes: Snowflake[] = Array.from({ length: flakeCount }, () => makeFlake(true));

    // Perfil orgánico del banco de nieve inferior (estilo Antigravity)
    const driftSamples = 180;
    const driftHeights = new Float32Array(driftSamples + 1);
    for (let i = 0; i <= driftSamples; i++) {
      const t = i / driftSamples;
      // Ondulación orgánica suave con pequeños montículos naturales
      const base =
        11 +
        Math.sin(t * Math.PI * 6) * 3.4 +
        Math.sin(t * Math.PI * 15 + 1.2) * 1.9 +
        Math.cos(t * Math.PI * 29 + 0.4) * 0.95 +
        Math.sin(t * Math.PI * 2) * 3.5;
      driftHeights[i] = Math.max(6, base);
    }

    const onPointerMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(width, 1) - 0.5;
      windTarget = nx * 0.9;
    };

    const onVisibility = () => {
      hidden = document.hidden;
      if (!hidden && !rafId) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    const drawSnowdrift = () => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i <= driftSamples; i++) {
        const x = (i / driftSamples) * width;
        const y = height - driftHeights[i];
        if (i === 0) ctx.lineTo(x, y);
        else {
          const prevX = ((i - 1) / driftSamples) * width;
          const prevY = height - driftHeights[i - 1];
          const midX = (prevX + x) * 0.5;
          const midY = (prevY + y) * 0.5;
          ctx.quadraticCurveTo(prevX, prevY, midX, midY);
        }
      }
      ctx.lineTo(width, height - driftHeights[driftSamples]);
      ctx.lineTo(width, height);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, height - 24, 0, height);
      grad.addColorStop(0, 'rgba(241, 246, 255, 0.92)');
      grad.addColorStop(0.55, 'rgba(222, 232, 248, 0.85)');
      grad.addColorStop(1, 'rgba(198, 214, 238, 0.78)');
      ctx.fillStyle = grad;
      ctx.shadowColor = 'rgba(220, 236, 255, 0.45)';
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.restore();
    };

    const draw = () => {
      if (hidden) {
        rafId = 0;
        return;
      }

      ctx.clearRect(0, 0, width, height);
      windCurrent += (windTarget - windCurrent) * 0.04;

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

      drawSnowdrift();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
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
