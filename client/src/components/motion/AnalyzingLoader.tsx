import { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '@/components/liquid-glass';
import { PLATFORM_THEMES } from '../../design/platformTheme';
import type { TabId } from '../../types/media';
import { PlatformIcon } from '../icons/PlatformIcons';

interface AnalyzingLoaderProps {
  platform: TabId;
  label?: string;
}

const PLATFORM_LABELS: Record<TabId, string> = {
  youtube: 'YouTube 4K',
  tiktok: 'TikTok HD',
  spotify: 'Spotify Hi-Fi',
  twitter: 'X (Twitter)',
  facebook: 'Facebook',
  instagram: 'Instagram',
  generic: 'Web Universal',
  gif: 'Video a GIF',
  alune: 'Alune Studio',
  history: 'Biblioteca',
  roadmap: 'Novedades'
};

const LOADING_PHASES = [
  'Conectando con motor Rust nativo...',
  'Extrayendo metadatos y vista previa...',
  'Detectando resoluciones y formatos disponibles...'
];

export function AnalyzingLoader({ platform, label }: AnalyzingLoaderProps) {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const gradId = useId().replace(/:/g, '');
  const theme = PLATFORM_THEMES[platform];
  const displayName = label || PLATFORM_LABELS[platform];

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhaseIdx((prev) => (prev + 1) % LOADING_PHASES.length);
    }, 1350);
    return () => window.clearInterval(id);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.985 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="col-span-12 relative rounded-[26px]"
    >
      {/* Orbes neón difuminados detrás del cristal para que el cuadro único Liquid Glass los refracte */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[26px] overflow-hidden"
      >
        <motion.div
          animate={{ x: [-48, 48, -48], y: [-14, 16, -14], scale: [1, 1.14, 1] }}
          transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-14 left-1/4 w-72 h-72 rounded-full blur-3xl opacity-75"
          style={{
            background: `radial-gradient(circle, ${theme.primary}45 0%, transparent 72%)`
          }}
        />
        <motion.div
          animate={{ x: [44, -44, 44], y: [14, -14, 14], scale: [1.08, 0.94, 1.08] }}
          transition={{ duration: 6.4, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-16 right-1/4 w-72 h-72 rounded-full blur-3xl opacity-70"
          style={{
            background: `radial-gradient(circle, ${theme.secondary}40 0%, transparent 72%)`
          }}
        />
      </div>

      {/* Un solo cuadro completo WebGL2 Liquid Glass con bordeado neón */}
      <GlassCard
        material="clear"
        tint={0.42}
        blur={7}
        live
        className="relative z-10 w-full rounded-[26px] border px-6 py-9 sm:py-11 flex flex-col items-center justify-center text-center gap-4 overflow-hidden"
        style={{
          borderColor: theme.border,
          boxShadow: `0 22px 54px -22px rgba(0,0,0,0.85), 0 0 38px -12px ${theme.glow}`
        }}
      >
        {/* Anillo orbital circular moderno con icono oficial en el centro */}
        <div className="relative w-20 h-20 flex items-center justify-center">
          {/* Resplandor neón de fondo del aro */}
          <div
            className="absolute inset-1 rounded-full blur-xl opacity-55"
            style={{ background: theme.gradient }}
          />

          {/* Aro exterior de arco neón giratorio */}
          <motion.svg
            viewBox="0 0 80 80"
            className="absolute inset-0 w-20 h-20"
            animate={{ rotate: 360 }}
            transition={{ duration: 1.15, repeat: Infinity, ease: 'linear' }}
            style={{ filter: `drop-shadow(0 0 8px ${theme.primary})` }}
          >
            <defs>
              <linearGradient id={`ring-${gradId}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={theme.primary} stopOpacity="1" />
                <stop offset="60%" stopColor={theme.secondary} stopOpacity="0.9" />
                <stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
              </linearGradient>
            </defs>
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="3"
            />
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke={`url(#ring-${gradId})`}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray="135 90"
            />
          </motion.svg>

          {/* Aro interior contrarrotatorio de precisión */}
          <motion.svg
            viewBox="0 0 80 80"
            className="absolute inset-0 w-20 h-20 opacity-65"
            animate={{ rotate: -360 }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'linear' }}
          >
            <circle
              cx="40"
              cy="40"
              r="25"
              fill="none"
              stroke={theme.primary}
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeDasharray="6 10"
            />
          </motion.svg>

          {/* Núcleo cristalino con icono oficial de la plataforma */}
          <motion.div
            animate={{ scale: [1, 1.08, 1] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            className="relative z-10 w-11 h-11 rounded-full bg-black/55 border flex items-center justify-center"
            style={{
              borderColor: theme.border,
              color: theme.primary,
              boxShadow: `0 0 18px ${theme.glow}, inset 0 1px 0 rgba(255,255,255,0.22)`
            }}
          >
            <PlatformIcon tab={platform} className="w-5 h-5" />
          </motion.div>
        </div>

        {/* Título con brillo neón + estado rotativo */}
        <div className="space-y-1.5 w-full max-w-md">
          <p
            className="text-sm sm:text-base font-semibold tracking-tight text-white flex items-center justify-center gap-1"
            style={{ textShadow: `0 0 18px ${theme.glow}` }}
          >
            <span>Analizando</span>
            <span
              className="font-editorial text-[1.15em] bg-clip-text text-transparent"
              style={{ backgroundImage: theme.gradient }}
            >
              {displayName}
            </span>
            <span className="inline-flex gap-0.5 ml-0.5" aria-hidden="true">
              {[0, 1, 2].map((dot) => (
                <motion.span
                  key={dot}
                  animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
                  transition={{
                    duration: 1.1,
                    repeat: Infinity,
                    delay: dot * 0.18,
                    ease: 'easeInOut'
                  }}
                  className="w-1 h-1 rounded-full"
                  style={{ backgroundColor: theme.primary }}
                />
              ))}
            </span>
          </p>

          <div className="h-4 overflow-hidden flex items-center justify-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={phaseIdx}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className="text-[11px] font-mono text-slate-300/90"
              >
                {LOADING_PHASES[phaseIdx]}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {/* Haz neón escaneando */}
        <div className="w-full max-w-sm h-1 rounded-full bg-white/[0.08] overflow-hidden relative">
          <motion.div
            animate={{ x: ['-100%', '220%'] }}
            transition={{ duration: 1.45, repeat: Infinity, ease: 'easeInOut' }}
            className="h-full w-1/2 rounded-full"
            style={{
              background: theme.gradient,
              boxShadow: `0 0 14px ${theme.glow}`
            }}
          />
        </div>
      </GlassCard>
    </motion.div>
  );
}
