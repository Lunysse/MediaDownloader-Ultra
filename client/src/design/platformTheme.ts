import type { CSSProperties } from 'react';
import type { TabId } from '../types/media';

export interface PlatformTheme {
  id: TabId;
  primary: string;
  secondary: string;
  tertiary: string;
  glow: string;
  softBg: string;
  border: string;
  gradient: string;
  orbColor: string;
  aurora1: string;
  aurora2: string;
  aurora3: string;
  textOnAccent: string;
  tintedClass: string;
}

export const PLATFORM_THEMES: Record<TabId, PlatformTheme> = {
  youtube: {
    id: 'youtube',
    primary: '#FF2E4D',
    secondary: '#FF6B4A',
    tertiary: '#FF9E7D',
    glow: 'rgba(255, 46, 77, 0.36)',
    softBg: 'rgba(255, 46, 77, 0.14)',
    border: 'rgba(255, 86, 102, 0.36)',
    gradient: 'linear-gradient(135deg, #FF2E4D 0%, #FF6B4A 100%)',
    orbColor: 'rgba(255, 46, 77, 0.34)',
    aurora1: 'rgba(255, 46, 77, 0.24)',
    aurora2: 'rgba(255, 107, 74, 0.18)',
    aurora3: 'rgba(139, 92, 246, 0.16)',
    textOnAccent: '#FFFFFF',
    tintedClass: 'bg-[#FF2E4D] text-white'
  },
  tiktok: {
    id: 'tiktok',
    primary: '#FF0050',
    secondary: '#00F2EA',
    tertiary: '#A855F7',
    glow: 'rgba(0, 242, 234, 0.32)',
    softBg: 'rgba(255, 0, 80, 0.14)',
    border: 'rgba(0, 242, 234, 0.34)',
    gradient: 'linear-gradient(135deg, #00F2EA 0%, #FF0050 100%)',
    orbColor: 'rgba(0, 242, 234, 0.30)',
    aurora1: 'rgba(0, 242, 234, 0.22)',
    aurora2: 'rgba(255, 0, 80, 0.24)',
    aurora3: 'rgba(168, 85, 247, 0.16)',
    textOnAccent: '#FFFFFF',
    tintedClass: 'bg-[#FF0050] text-white'
  },
  spotify: {
    id: 'spotify',
    primary: '#1ED760',
    secondary: '#10B981',
    tertiary: '#6EE7B7',
    glow: 'rgba(30, 215, 96, 0.35)',
    softBg: 'rgba(30, 215, 96, 0.14)',
    border: 'rgba(30, 215, 96, 0.36)',
    gradient: 'linear-gradient(135deg, #1ED760 0%, #10B981 100%)',
    orbColor: 'rgba(30, 215, 96, 0.32)',
    aurora1: 'rgba(30, 215, 96, 0.24)',
    aurora2: 'rgba(16, 185, 129, 0.18)',
    aurora3: 'rgba(6, 182, 212, 0.15)',
    textOnAccent: '#04120B',
    tintedClass: 'bg-[#1ED760] text-[#04120B]'
  },
  twitter: {
    id: 'twitter',
    primary: '#F4F7FB',
    secondary: '#94A3B8',
    tertiary: '#CBD5E1',
    glow: 'rgba(244, 247, 251, 0.34)',
    softBg: 'rgba(255, 255, 255, 0.08)',
    border: 'rgba(255, 255, 255, 0.28)',
    gradient: 'linear-gradient(135deg, #FFFFFF 0%, #CBD5E1 55%, #64748B 100%)',
    orbColor: 'rgba(226, 232, 240, 0.26)',
    aurora1: 'rgba(255, 255, 255, 0.14)',
    aurora2: 'rgba(148, 163, 184, 0.15)',
    aurora3: 'rgba(51, 65, 85, 0.22)',
    textOnAccent: '#05070B',
    tintedClass: 'bg-[#F4F7FB] text-[#05070B]'
  },
  facebook: {
    id: 'facebook',
    primary: '#1877F2',
    secondary: '#38BDF8',
    tertiary: '#60A5FA',
    glow: 'rgba(24, 119, 242, 0.40)',
    softBg: 'rgba(24, 119, 242, 0.16)',
    border: 'rgba(56, 189, 248, 0.36)',
    gradient: 'linear-gradient(135deg, #1877F2 0%, #38BDF8 100%)',
    orbColor: 'rgba(24, 119, 242, 0.36)',
    aurora1: 'rgba(24, 119, 242, 0.28)',
    aurora2: 'rgba(56, 189, 248, 0.18)',
    aurora3: 'rgba(99, 102, 241, 0.18)',
    textOnAccent: '#FFFFFF',
    tintedClass: 'bg-[#1877F2] text-white'
  },
  instagram: {
    id: 'instagram',
    primary: '#EC4899',
    secondary: '#A855F7',
    tertiary: '#F59E0B',
    glow: 'rgba(236, 72, 153, 0.38)',
    softBg: 'rgba(236, 72, 153, 0.14)',
    border: 'rgba(236, 72, 153, 0.36)',
    gradient: 'linear-gradient(135deg, #F59E0B 0%, #EC4899 52%, #A855F7 100%)',
    orbColor: 'rgba(236, 72, 153, 0.34)',
    aurora1: 'rgba(236, 72, 153, 0.25)',
    aurora2: 'rgba(168, 85, 247, 0.22)',
    aurora3: 'rgba(245, 158, 11, 0.16)',
    textOnAccent: '#FFFFFF',
    tintedClass: 'bg-[#EC4899] text-white'
  },
  generic: {
    id: 'generic',
    primary: '#06B6D4',
    secondary: '#3B82F6',
    tertiary: '#22D3EE',
    glow: 'rgba(6, 182, 212, 0.36)',
    softBg: 'rgba(6, 182, 212, 0.15)',
    border: 'rgba(34, 211, 238, 0.34)',
    gradient: 'linear-gradient(135deg, #06B6D4 0%, #3B82F6 100%)',
    orbColor: 'rgba(6, 182, 212, 0.32)',
    aurora1: 'rgba(6, 182, 212, 0.24)',
    aurora2: 'rgba(59, 130, 246, 0.22)',
    aurora3: 'rgba(139, 92, 246, 0.16)',
    textOnAccent: '#041218',
    tintedClass: 'bg-[#06B6D4] text-[#041218]'
  },
  gif: {
    id: 'gif',
    primary: '#F59E0B',
    secondary: '#FB7185',
    tertiary: '#FBBF24',
    glow: 'rgba(245, 158, 11, 0.36)',
    softBg: 'rgba(245, 158, 11, 0.15)',
    border: 'rgba(251, 191, 36, 0.36)',
    gradient: 'linear-gradient(135deg, #F59E0B 0%, #FB7185 100%)',
    orbColor: 'rgba(245, 158, 11, 0.32)',
    aurora1: 'rgba(245, 158, 11, 0.23)',
    aurora2: 'rgba(251, 113, 133, 0.20)',
    aurora3: 'rgba(168, 85, 247, 0.15)',
    textOnAccent: '#170E02',
    tintedClass: 'bg-[#F59E0B] text-[#170E02]'
  },
  alune: {
    id: 'alune',
    primary: '#A855F7',
    secondary: '#38BDF8',
    tertiary: '#D8B4FE',
    glow: 'rgba(168, 85, 247, 0.42)',
    softBg: 'rgba(168, 85, 247, 0.16)',
    border: 'rgba(192, 132, 252, 0.38)',
    gradient: 'linear-gradient(135deg, #A855F7 0%, #6366F1 52%, #38BDF8 100%)',
    orbColor: 'rgba(168, 85, 247, 0.36)',
    aurora1: 'rgba(168, 85, 247, 0.26)',
    aurora2: 'rgba(56, 189, 248, 0.22)',
    aurora3: 'rgba(99, 102, 241, 0.18)',
    textOnAccent: '#FFFFFF',
    tintedClass: 'bg-[#A855F7] text-white'
  },
  history: {
    id: 'history',
    primary: '#8B5CF6',
    secondary: '#38BDF8',
    tertiary: '#C084FC',
    glow: 'rgba(139, 92, 246, 0.36)',
    softBg: 'rgba(139, 92, 246, 0.15)',
    border: 'rgba(167, 139, 250, 0.36)',
    gradient: 'linear-gradient(135deg, #8B5CF6 0%, #38BDF8 100%)',
    orbColor: 'rgba(139, 92, 246, 0.32)',
    aurora1: 'rgba(139, 92, 246, 0.25)',
    aurora2: 'rgba(56, 189, 248, 0.20)',
    aurora3: 'rgba(236, 72, 153, 0.14)',
    textOnAccent: '#FFFFFF',
    tintedClass: 'bg-[#8B5CF6] text-white'
  },
  roadmap: {
    id: 'roadmap',
    primary: '#22D3EE',
    secondary: '#6366F1',
    tertiary: '#C084FC',
    glow: 'rgba(34, 211, 238, 0.38)',
    softBg: 'rgba(99, 102, 241, 0.16)',
    border: 'rgba(34, 211, 238, 0.38)',
    gradient: 'linear-gradient(135deg, #22D3EE 0%, #6366F1 55%, #C084FC 100%)',
    orbColor: 'rgba(34, 211, 238, 0.34)',
    aurora1: 'rgba(34, 211, 238, 0.24)',
    aurora2: 'rgba(99, 102, 241, 0.24)',
    aurora3: 'rgba(192, 132, 252, 0.18)',
    textOnAccent: '#FFFFFF',
    tintedClass: 'bg-[#6366F1] text-white'
  }
};

export function buildThemeVars(tab: TabId): CSSProperties {
  const t = PLATFORM_THEMES[tab];
  return {
    '--brand': t.primary,
    '--brand-2': t.secondary,
    '--brand-3': t.tertiary,
    '--brand-glow': t.glow,
    '--brand-soft': t.softBg,
    '--brand-border': t.border,
    '--brand-gradient': t.gradient,
    '--brand-text': t.textOnAccent
  } as CSSProperties;
}
