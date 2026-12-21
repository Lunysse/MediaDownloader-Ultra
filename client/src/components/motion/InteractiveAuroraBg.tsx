import { useEffect } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { PLATFORM_THEMES } from '../../design/platformTheme';
import type { TabId } from '../../types/media';
import { ChristmasSnowCanvas } from '../seasonal/ChristmasSnowCanvas';

interface InteractiveAuroraBgProps {
  activeTab: TabId;
  snowEnabled?: boolean;
  animationsEnabled?: boolean;
}

export function InteractiveAuroraBg({
  activeTab,
  snowEnabled = true,
  animationsEnabled = true
}: InteractiveAuroraBgProps) {
  const systemReduced = useReducedMotion();
  const perfMinimal = !animationsEnabled || Boolean(systemReduced);
  const theme = PLATFORM_THEMES[activeTab];

  // Posición 1:1 del orbe con actualización throttled a 1 RAF por cuadro para evitar carga extra de GPU
  const cursorX = useMotionValue(typeof window !== 'undefined' ? window.innerWidth * 0.5 : 600);
  const cursorY = useMotionValue(typeof window !== 'undefined' ? window.innerHeight * 0.35 : 300);

  const shiftX = useMotionValue(0);
  const shiftY = useMotionValue(0);
  const shiftInvX = useMotionValue(0);
  const shiftInvY = useMotionValue(0);

  const cloud1X = useSpring(shiftX, { stiffness: 75, damping: 24, mass: 0.9 });
  const cloud1Y = useSpring(shiftY, { stiffness: 75, damping: 24, mass: 0.9 });
  const cloud2X = useSpring(shiftInvX, { stiffness: 65, damping: 25, mass: 1.0 });
  const cloud2Y = useSpring(shiftInvY, { stiffness: 65, damping: 25, mass: 1.0 });

  useEffect(() => {
    if (perfMinimal) return;

    let pendingRaf = 0;
    let latestX = 0;
    let latestY = 0;

    const flush = () => {
      pendingRaf = 0;
      cursorX.set(latestX);
      cursorY.set(latestY);
      const nx = latestX / Math.max(window.innerWidth, 1) - 0.5;
      const ny = latestY / Math.max(window.innerHeight, 1) - 0.5;
      shiftX.set(nx * 72);
      shiftY.set(ny * 56);
      shiftInvX.set(-nx * 84);
      shiftInvY.set(-ny * 64);
    };

    const handlePointerMove = (e: PointerEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      if (!pendingRaf) {
        pendingRaf = window.requestAnimationFrame(flush);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (pendingRaf) window.cancelAnimationFrame(pendingRaf);
    };
  }, [perfMinimal, cursorX, cursorY, shiftX, shiftY, shiftInvX, shiftInvY]);

  if (perfMinimal) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 overflow-hidden pointer-events-none bg-[#060912]"
        style={{
          background: `radial-gradient(circle at 16% 14%, ${theme.aurora1} 0%, transparent 48%), radial-gradient(circle at 86% 18%, ${theme.aurora2} 0%, transparent 50%), #060912`
        }}
      />
    );
  }

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 overflow-hidden pointer-events-none bg-[#060912]"
      >
        {/* Radial gradients nativos en lugar de filter:blur(150px) -> aspecto idéntico con 0 pasadas Gaussian Blur */}
        <motion.div
          style={{
            x: cloud1X,
            y: cloud1Y,
            background: `radial-gradient(circle, ${theme.aurora1} 0%, transparent 68%)`
          }}
          className="absolute -top-40 -left-32 w-[660px] h-[660px] rounded-full will-change-transform"
        />

        <motion.div
          style={{
            x: cloud2X,
            y: cloud2Y,
            background: `radial-gradient(circle, ${theme.aurora2} 0%, transparent 68%)`
          }}
          className="absolute -top-24 -right-36 w-[620px] h-[620px] rounded-full will-change-transform"
        />

        <motion.div
          style={{
            x: cloud1X,
            y: cloud2Y,
            background: `radial-gradient(circle, ${theme.aurora3} 0%, transparent 70%)`
          }}
          className="absolute -bottom-48 left-1/4 w-[700px] h-[540px] rounded-full will-change-transform"
        />

        {/* Orbe del puntero optimizado con gradiente radial (cero blur filter) */}
        <motion.div
          style={{
            x: cursorX,
            y: cursorY,
            translateX: '-50%',
            translateY: '-50%',
            background: `radial-gradient(circle, ${theme.orbColor} 0%, ${theme.softBg} 38%, transparent 70%)`
          }}
          className="fixed top-0 left-0 w-[440px] h-[440px] rounded-full opacity-90 will-change-transform"
        />

        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, transparent 28%, rgba(4, 7, 15, 0.52) 100%)'
          }}
        />
      </div>

      <ChristmasSnowCanvas enabled={snowEnabled && animationsEnabled} />
    </>
  );
}
