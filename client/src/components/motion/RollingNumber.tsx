import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { motionTokens } from '../../design/motionTokens';

interface RollingNumberProps {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}

function RollingDigit({ char }: { char: string }) {
  const isDigit = char >= '0' && char <= '9';
  if (!isDigit) {
    return <span className="inline-block">{char}</span>;
  }

  return (
    <span className="relative inline-flex h-[1.15em] w-[0.62em] overflow-hidden align-baseline justify-center">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={char}
          initial={{ y: '75%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-75%', opacity: 0 }}
          transition={{ duration: 0.28, ease: motionTokens.easing.smooth }}
          className="inline-block"
        >
          {char}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function RollingNumber({
  value,
  decimals = 0,
  suffix = '',
  prefix = '',
  className = ''
}: RollingNumberProps) {
  const prefersReduced = useReducedMotion();
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [displayVal, setDisplayVal] = useState(prefersReduced ? safeTarget : 0);
  const prevRef = useRef(prefersReduced ? safeTarget : 0);

  useEffect(() => {
    if (prefersReduced) {
      setDisplayVal(safeTarget);
      prevRef.current = safeTarget;
      return;
    }

    const from = prevRef.current;
    const to = safeTarget;
    if (from === to) return;

    const startTime = performance.now();
    const duration = 520;
    let rafId = 0;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Cubic ease-out desaceleración progresiva
      const eased = 1 - Math.pow(1 - t, 3);
      const current = from + (to - from) * eased;
      setDisplayVal(current);
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setDisplayVal(to);
        prevRef.current = to;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [safeTarget, prefersReduced]);

  const formatted =
    decimals > 0
      ? displayVal.toFixed(decimals)
      : Math.round(displayVal).toLocaleString('es-ES');

  return (
    <span className={`inline-flex items-baseline tabular-nums ${className}`}>
      {prefix && <span>{prefix}</span>}
      {prefersReduced ? (
        <span>{formatted}</span>
      ) : (
        formatted.split('').map((ch, idx) => <RollingDigit key={`${idx}-${ch === '.' || ch === ',' ? 'sep' : 'pos'}`} char={ch} />)
      )}
      {suffix && <span className="ml-0.5">{suffix}</span>}
    </span>
  );
}
