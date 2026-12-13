import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { PLATFORM_THEMES } from '../../design/platformTheme';
import type { TabId } from '../../types/media';

interface DropletLaunchDetail {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  platform: TabId;
  color: string;
  secondary: string;
  glow: string;
}

export interface DropletImpactDetail {
  platform: TabId;
  color: string;
  glow: string;
}

interface ActiveDroplet extends DropletLaunchDetail {
  id: number;
  xs: number[];
  ys: number[];
  angles: number[];
  scaleXs: number[];
  scaleYs: number[];
}

export const LAUNCH_EVENT = 'mdu:launch-droplet';
export const IMPACT_EVENT = 'mdu:droplet-impact';
const FLIGHT_SECONDS = 0.62;
const TOTAL_LIFETIME_MS = 1550;

const SPLASH_ANGLES = [-155, -110, -55, -15, 45, 135];
const TRAIL_CONFIG = [
  { delay: 0.045, size: 13, opacity: 0.78 },
  { delay: 0.09, size: 10, opacity: 0.62 },
  { delay: 0.135, size: 7.5, opacity: 0.48 },
  { delay: 0.18, size: 5.5, opacity: 0.34 }
];

function findTargetPoint(): { x: number; y: number } {
  const badge = document.querySelector<HTMLElement>('[data-live-activity-badge="true"]');
  if (badge) {
    const r = badge.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
  }
  const target = document.querySelector<HTMLElement>('[data-live-activity-target="true"]');
  if (target) {
    const r = target.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return { x: r.left + r.width * 0.5, y: r.top + Math.min(48, r.height * 0.35) };
    }
  }
  const anchor = document.querySelector<HTMLElement>('[data-live-activity-anchor="true"]');
  if (anchor) {
    const r = anchor.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return { x: r.left + r.width * 0.5, y: r.top + 38 };
    }
  }
  return { x: window.innerWidth - 160, y: 120 };
}

function resolveStartPoint(
  source?: HTMLElement | { clientX: number; clientY: number } | null
): { x: number; y: number } {
  if (source && 'getBoundingClientRect' in source) {
    const r = source.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
  } else if (source && typeof source.clientX === 'number' && typeof source.clientY === 'number') {
    return { x: source.clientX, y: source.clientY };
  }
  return { x: window.innerWidth * 0.42, y: window.innerHeight * 0.72 };
}

/**
 * Dispara una gota de agua Liquid Glass desde el botón de descarga hasta Actividad en Vivo
 * con estela líquida y ondas concéntricas al impactar.
 */
export function launchDownloadDroplet(
  source: HTMLElement | { clientX: number; clientY: number } | null | undefined,
  platform: TabId
): void {
  if (typeof window === 'undefined') return;
  const start = resolveStartPoint(source);
  const end = findTargetPoint();
  const theme = PLATFORM_THEMES[platform] ?? PLATFORM_THEMES.youtube;

  const detail: DropletLaunchDetail = {
    startX: start.x,
    startY: start.y,
    endX: end.x,
    endY: end.y,
    platform,
    color: theme.primary,
    secondary: theme.secondary,
    glow: theme.glow
  };
  window.dispatchEvent(new CustomEvent<DropletLaunchDetail>(LAUNCH_EVENT, { detail }));
}

function buildArcKeyframes(startX: number, startY: number, endX: number, endY: number) {
  const dx = endX - startX;
  const dy = endY - startY;
  const dist = Math.hypot(dx, dy);
  const arcLift = Math.min(220, Math.max(95, dist * 0.34));

  const ctrlX = (startX + endX) / 2 - dx * 0.08;
  const ctrlY = Math.min(startY, endY) - arcLift;

  const steps = 20;
  const xs: number[] = [];
  const ys: number[] = [];
  const angles: number[] = [];
  const scaleXs: number[] = [];
  const scaleYs: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const x = inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX;
    const y = inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY;

    // Derivada de la curva Bézier para orientar la gota a lo largo de su trayectoria
    const vx = 2 * inv * (ctrlX - startX) + 2 * t * (endX - ctrlX);
    const vy = 2 * inv * (ctrlY - startY) + 2 * t * (endY - ctrlY);
    const angleDeg = (Math.atan2(vy, vx) * 180) / Math.PI;

    // Estiramiento orgánico de gota en el punto de mayor velocidad
    const stretch = Math.sin(t * Math.PI);
    xs.push(x);
    ys.push(y);
    angles.push(angleDeg);
    scaleXs.push(1 + stretch * 0.34);
    scaleYs.push(1 - stretch * 0.22);
  }

  return { xs, ys, angles, scaleXs, scaleYs };
}

export function DownloadDropletOverlay() {
  const prefersReduced = useReducedMotion();
  const [droplets, setDroplets] = useState<ActiveDroplet[]>([]);

  useEffect(() => {
    let nextId = 1;
    const timers: number[] = [];

    const onLaunch = (ev: Event) => {
      const detail = (ev as CustomEvent<DropletLaunchDetail>).detail;
      if (!detail) return;

      if (prefersReduced) {
        window.dispatchEvent(
          new CustomEvent<DropletImpactDetail>(IMPACT_EVENT, {
            detail: { platform: detail.platform, color: detail.color, glow: detail.glow }
          })
        );
        return;
      }

      const id = nextId++;
      const arc = buildArcKeyframes(detail.startX, detail.startY, detail.endX, detail.endY);
      const item: ActiveDroplet = { id, ...detail, ...arc };

      setDroplets((prev) => [...prev.slice(-5), item]);

      const impactTimer = window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent<DropletImpactDetail>(IMPACT_EVENT, {
            detail: { platform: detail.platform, color: detail.color, glow: detail.glow }
          })
        );
      }, Math.round(FLIGHT_SECONDS * 1000));

      const cleanupTimer = window.setTimeout(() => {
        setDroplets((prev) => prev.filter((d) => d.id !== id));
      }, TOTAL_LIFETIME_MS);

      timers.push(impactTimer, cleanupTimer);
    };

    window.addEventListener(LAUNCH_EVENT, onLaunch);
    return () => {
      window.removeEventListener(LAUNCH_EVENT, onLaunch);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [prefersReduced]);

  if (droplets.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[70] pointer-events-none overflow-hidden"
    >
      {droplets.map((d) => (
        <div key={d.id} className="absolute inset-0">
          {/* Ondas sutiles al desprenderse del botón Descargar */}
          {[0, 0.1].map((delay, idx) => (
            <motion.span
              key={`launch-${idx}`}
              initial={{ scale: 0.35, opacity: 0.72 }}
              animate={{ scale: 2.5 + idx * 0.55, opacity: 0 }}
              transition={{ duration: 0.42, delay, ease: [0.16, 1, 0.3, 1] }}
              className="absolute rounded-full border"
              style={{
                left: d.startX - 16,
                top: d.startY - 16,
                width: 32,
                height: 32,
                borderColor: d.color,
                boxShadow: `0 0 14px ${d.glow}`
              }}
            />
          ))}

          {/* Estela líquida de mini-gotitas siguiendo la misma curva */}
          {TRAIL_CONFIG.map((tr, idx) => (
            <motion.span
              key={`trail-${idx}`}
              initial={{
                x: d.startX - tr.size / 2,
                y: d.startY - tr.size / 2,
                scale: 0.9,
                opacity: tr.opacity
              }}
              animate={{
                x: d.xs.map((v) => v - tr.size / 2),
                y: d.ys.map((v) => v - tr.size / 2),
                scale: [0.9, 0.75, 0.25],
                opacity: [tr.opacity, tr.opacity * 0.7, 0]
              }}
              transition={{
                duration: FLIGHT_SECONDS * 0.92,
                delay: tr.delay,
                ease: [0.22, 0.65, 0.36, 1]
              }}
              className="absolute rounded-full"
              style={{
                width: tr.size,
                height: tr.size,
                background: `radial-gradient(circle at 32% 30%, #FFFFFF 0%, ${d.color} 58%, transparent 100%)`,
                boxShadow: `0 0 12px ${d.glow}`
              }}
            />
          ))}

          {/* Gota de agua principal Liquid Glass con estiramiento direccional y brillo especular */}
          <motion.div
            initial={{
              x: d.startX - 13,
              y: d.startY - 13,
              scale: 0.55,
              opacity: 0.95
            }}
            animate={{
              x: d.xs.map((v) => v - 13),
              y: d.ys.map((v) => v - 13),
              rotate: d.angles,
              scaleX: d.scaleXs,
              scaleY: d.scaleYs,
              opacity: [0.95, 1, 1, 1, 0]
            }}
            transition={{
              duration: FLIGHT_SECONDS,
              ease: [0.22, 0.68, 0.35, 1],
              opacity: { duration: FLIGHT_SECONDS, times: [0, 0.12, 0.84, 0.96, 1] }
            }}
            className="absolute w-[26px] h-[26px] rounded-full flex items-center justify-center"
            style={{
              background: `radial-gradient(circle at 30% 28%, rgba(255,255,255,0.98) 0%, ${d.color}E6 46%, ${d.secondary}CC 88%, rgba(255,255,255,0.4) 100%)`,
              border: '1.25px solid rgba(255,255,255,0.75)',
              boxShadow: `0 0 24px ${d.glow}, 0 0 10px rgba(255,255,255,0.75), inset 0 2px 5px rgba(255,255,255,0.85)`
            }}
          >
            {/* Destello especular curvo de agua */}
            <span
              className="w-2.5 h-1.5 rounded-full bg-white/95 -translate-x-1 -translate-y-1.5 -rotate-25 blur-[0.4px]"
            />
          </motion.div>

          {/* Destello central al caer la gota sobre Actividad en Vivo */}
          <motion.span
            initial={{ scale: 0.25, opacity: 0 }}
            animate={{ scale: [0.25, 1.85, 2.3], opacity: [0, 0.9, 0] }}
            transition={{
              duration: 0.45,
              delay: FLIGHT_SECONDS - 0.02,
              ease: [0.16, 1, 0.3, 1]
            }}
            className="absolute rounded-full blur-[4px]"
            style={{
              left: d.endX - 18,
              top: d.endY - 18,
              width: 36,
              height: 36,
              background: `radial-gradient(circle, #FFFFFF 0%, ${d.color}AA 48%, transparent 75%)`
            }}
          />

          {/* 4 ondas concéntricas de agua expandiéndose al impactar */}
          {[0, 0.095, 0.19, 0.29].map((delay, idx) => (
            <motion.span
              key={`wave-${idx}`}
              initial={{ scale: 0.2, opacity: 0 }}
              animate={{
                scale: [0.2, 2.2 + idx * 0.72, 3.3 + idx * 0.95],
                opacity: [0, 0.85 - idx * 0.14, 0]
              }}
              transition={{
                duration: 0.72 + idx * 0.08,
                delay: FLIGHT_SECONDS - 0.01 + delay,
                ease: [0.16, 1, 0.3, 1]
              }}
              className="absolute rounded-full"
              style={{
                left: d.endX - 22,
                top: d.endY - 22,
                width: 44,
                height: 44,
                border: `${idx === 0 ? 2 : 1.35}px solid ${idx % 2 === 0 ? d.color : 'rgba(255,255,255,0.75)'}`,
                boxShadow: `0 0 18px ${d.glow}, inset 0 0 10px ${d.glow}`
              }}
            />
          ))}

          {/* Micro-salpicaduras radiales de agua */}
          {SPLASH_ANGLES.map((deg, idx) => {
            const rad = (deg * Math.PI) / 180;
            const dist = 28 + (idx % 3) * 11;
            const tx = Math.cos(rad) * dist;
            const ty = Math.sin(rad) * dist;
            const sz = idx % 2 === 0 ? 6 : 4.5;
            return (
              <motion.span
                key={`splash-${idx}`}
                initial={{ x: d.endX - sz / 2, y: d.endY - sz / 2, scale: 0, opacity: 0 }}
                animate={{
                  x: [d.endX - sz / 2, d.endX + tx * 0.65 - sz / 2, d.endX + tx - sz / 2],
                  y: [d.endY - sz / 2, d.endY + ty * 0.65 - 8 - sz / 2, d.endY + ty + 4 - sz / 2],
                  scale: [0.4, 1.15, 0],
                  opacity: [0, 0.95, 0]
                }}
                transition={{
                  duration: 0.48,
                  delay: FLIGHT_SECONDS + 0.01 + idx * 0.015,
                  ease: [0.22, 1, 0.36, 1]
                }}
                className="absolute rounded-full"
                style={{
                  width: sz,
                  height: sz,
                  background: `radial-gradient(circle at 35% 35%, #FFFFFF 0%, ${d.color} 72%)`,
                  boxShadow: `0 0 10px ${d.glow}`
                }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
