import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { bentoItemVariants, interactiveCardHover } from '../../design/motionTokens';

export type BentoTone = 'light' | 'dark' | 'mint' | 'beige' | 'peach' | 'sky';

interface BentoCardProps {
  children?: ReactNode;
  tone?: BentoTone;
  interactive?: boolean;
  className?: string;
  padding?: 'sm' | 'md' | 'lg';
}

const TONE_CLASS: Record<BentoTone, string> = {
  light: 'liquid-surface text-[#F4F7FB]',
  dark: 'liquid-surface-hero text-[#F4F7FB]',
  mint: 'liquid-surface-accent text-[#F4F7FB]',
  beige: 'liquid-surface-subtle text-[#F4F7FB]',
  peach: 'liquid-surface-accent text-[#F4F7FB]',
  sky: 'liquid-surface-accent text-[#F4F7FB]'
};

const PAD_CLASS: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-5 sm:p-6'
};

export function BentoCard({
  children,
  tone = 'light',
  interactive = false,
  className = '',
  padding = 'lg'
}: BentoCardProps) {
  return (
    <motion.div
      variants={bentoItemVariants}
      whileHover={interactive ? interactiveCardHover : undefined}
      className={`rounded-[24px] ${TONE_CLASS[tone]} ${PAD_CLASS[padding]} ${className}`}
    >
      {children}
    </motion.div>
  );
}
