import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { motionTokens } from '../../design/motionTokens';
import { BrandMark } from './BrandMark';

interface CinematicSplashProps {
  appVersion: string;
  onRevealStart: () => void;
  onComplete: () => void;
}

type SplashPhase = 'intro' | 'move' | 'reveal' | 'done';

export function CinematicSplash({ appVersion, onRevealStart, onComplete }: CinematicSplashProps) {
  const prefersReduced = useReducedMotion();
  const [phase, setPhase] = useState<SplashPhase>(prefersReduced ? 'done' : 'intro');
  const onRevealStartRef = useRef(onRevealStart);
  const onCompleteRef = useRef(onComplete);
  onRevealStartRef.current = onRevealStart;
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (prefersReduced) {
      onRevealStartRef.current();
      onCompleteRef.current();
      return;
    }

    const tMove = window.setTimeout(() => setPhase('move'), 2000);
    const tReveal = window.setTimeout(() => {
      setPhase('reveal');
      onRevealStartRef.current();
    }, 2380);
    const tDone = window.setTimeout(() => {
      setPhase('done');
      onCompleteRef.current();
    }, 3250);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        window.clearTimeout(tMove);
        window.clearTimeout(tReveal);
        window.clearTimeout(tDone);
        setPhase('done');
        onRevealStartRef.current();
        onCompleteRef.current();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearTimeout(tMove);
      window.clearTimeout(tReveal);
      window.clearTimeout(tDone);
      window.removeEventListener('keydown', onKey);
    };
  }, [prefersReduced]);

  if (phase === 'done') return null;

  const handleSkip = () => {
    setPhase('done');
    onRevealStart();
    onComplete();
  };

  return (
    <motion.div
      onClick={handleSkip}
      role="presentation"
      initial={{ opacity: 1 }}
      animate={{ opacity: phase === 'reveal' ? 0 : 1 }}
      transition={{ duration: 0.45, ease: motionTokens.easing.cinematic }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060912] select-none cursor-pointer overflow-hidden"
      style={{ pointerEvents: phase === 'reveal' ? 'none' : 'auto' }}
    >
      {/* Halo prismático neón difuminado centrado */}
      <motion.div
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{
          opacity: phase === 'intro' ? 0.95 : 0.3,
          scale: phase === 'intro' ? 1 : 1.3
        }}
        transition={{ duration: 0.75, ease: motionTokens.easing.smooth }}
        className="w-[540px] h-[540px] rounded-full pointer-events-none blur-[60px]"
        style={{
          background:
            'radial-gradient(circle, rgba(168, 85, 247, 0.34) 0%, rgba(255, 46, 77, 0.22) 38%, rgba(6, 182, 212, 0.16) 62%, transparent 78%)'
        }}
      />

      {/* Aparición y desplazamiento hacia el sidebar */}
      <motion.div
        initial={{ opacity: 0, scale: 0.85, filter: 'blur(8px)', x: 0, y: 0 }}
        animate={
          phase === 'intro'
            ? { opacity: 1, scale: 1, filter: 'blur(0px)', x: 0, y: 0 }
            : {
                opacity: 0,
                scale: 0.48,
                filter: 'blur(2px)',
                x: '-42vw',
                y: '-40vh'
              }
        }
        transition={{
          duration: phase === 'intro' ? 0.55 : 0.48,
          ease: motionTokens.easing.cinematic
        }}
        className="absolute flex flex-col items-center gap-4"
      >
        <div className="relative">
          <div
            className="absolute -inset-4 rounded-3xl opacity-65 blur-xl"
            style={{
              background: 'linear-gradient(135deg, rgba(255,46,77,0.45), rgba(168,85,247,0.45), rgba(6,182,212,0.45))'
            }}
          />
          <BrandMark
            className="w-16 h-16 relative drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]"
            festive
            hatClassName="w-9 h-9 -top-4 -right-3 rotate-[18deg]"
          />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: phase === 'intro' ? 1 : 0, y: phase === 'intro' ? 0 : -6 }}
          transition={{ delay: 0.15, duration: 0.4, ease: motionTokens.easing.smooth }}
          className="text-center space-y-1"
        >
          <p className="text-xl tracking-tight font-semibold text-white">
            MediaDownloader{' '}
            <span className="font-editorial text-2xl bg-gradient-to-r from-[#FF6B4A] via-[#EC4899] to-[#38BDF8] bg-clip-text text-transparent">
              Ultra
            </span>
          </p>
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-sky-200/80">
            Edición Navidad • Liquid Glass • v{appVersion}
          </p>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
