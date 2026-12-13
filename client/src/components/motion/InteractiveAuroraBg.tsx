import { useEffect } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { PLATFORM_THEMES } from '../../design/platformTheme';
import type { TabId } from '../../types/media';
import { ChristmasSnowCanvas } from '../seasonal/ChristmasSnowCanvas';

interface InteractiveAuroraBgProps {
  activeTab: TabId;
  snowEnabled?: boolean;
}

export function InteractiveAuroraBg({ activeTab, snowEnabled = true }: InteractiveAuroraBgProps) {
  const prefersReduced = useReducedMotion();
  const theme = PLATFORM_THEMES[activeTab];

  // Posición 1:1 instantánea del cursor para el orbe (CERO retraso, 100% GPU)
  const cursorX = useMotionValue(typeof window !== 'undefined' ? window.innerWidth * 0.5 : 600);
  const cursorY = useMotionValue(typeof window !== 'undefined' ? window.innerHeight * 0.35 : 300);

  // Paralaje difuminado suave para las nubes aurora de fondo
  const shiftX = useMotionValue(0);
  const shiftY = useMotionValue(0);
  const shiftInvX = useMotionValue(0);
  const shiftInvY = useMotionValue(0);

  const cloud1X = useSpring(shiftX, { stiffness: 75, damping: 24, mass: 0.9 });
  const cloud1Y = useSpring(shiftY, { stiffness: 75, damping: 24, mass: 0.9 });
  const cloud2X = useSpring(shiftInvX, { stiffness: 65, damping: 25, mass: 1.0 });
  const cloud2Y = useSpring(shiftInvY, { stiffness: 65, damping: 25, mass: 1.0 });

  useEffect(() => {
    if (prefersReduced) return;

    const handlePointerMove = (e: PointerEvent) => {
      // Seguimiento directo 1:1 a la par del mouse
      cursorX.set(e.clientX);
      cursorY.set(e.clientY);

      const nx = e.clientX / Math.max(window.innerWidth, 1) - 0.5;
      const ny = e.clientY / Math.max(window.innerHeight, 1) - 0.5;

      shiftX.set(nx * 90);
      shiftY.set(ny * 70);
      shiftInvX.set(-nx * 105);
      shiftInvY.set(-ny * 80);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [prefersReduced, cursorX, cursorY, shiftX, shiftY, shiftInvX, shiftInvY]);

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 overflow-hidden pointer-events-none bg-[#060912]"
      >
        {/* Nube aurora 1 (superior izquierda) */}
        <motion.div
          style={{ x: cloud1X, y: cloud1Y }}
          animate={{ backgroundColor: theme.aurora1 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="absolute -top-40 -left-32 w-[620px] h-[620px] rounded-full blur-[135px] will-change-transform"
        />

        {/* Nube aurora 2 (superior derecha) */}
        <motion.div
          style={{ x: cloud2X, y: cloud2Y }}
          animate={{ backgroundColor: theme.aurora2 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="absolute -top-24 -right-36 w-[580px] h-[580px] rounded-full blur-[145px] will-change-transform"
        />

        {/* Nube aurora 3 (inferior central con tinte invernal) */}
        <motion.div
          style={{ x: cloud1X, y: cloud2Y }}
          animate={{ backgroundColor: theme.aurora3 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="absolute -bottom-48 left-1/4 w-[680px] h-[520px] rounded-full blur-[150px] will-change-transform"
        />

        {/* Orbe difuminado 1:1 sincronizado directamente con el puntero del mouse (sin lag) */}
        {!prefersReduced && (
          <motion.div
            style={{
              x: cursorX,
              y: cursorY,
              translateX: '-50%',
              translateY: '-50%'
            }}
            animate={{
              background: `radial-gradient(circle, ${theme.orbColor} 0%, ${theme.softBg} 44%, transparent 72%)`
            }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="fixed top-0 left-0 w-[400px] h-[400px] rounded-full blur-[54px] opacity-95 will-change-transform"
          />
        )}

        {/* Viñeta suave para contraste sobre nieve y auroras */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, transparent 25%, rgba(4, 7, 15, 0.54) 100%)'
          }}
        />
      </div>

      {/* Capa de nieve estilo Antigravity + banco de nieve ondulado inferior */}
      <ChristmasSnowCanvas enabled={snowEnabled} />
    </>
  );
}
