import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { motionTokens } from '../../design/motionTokens';
import type { HistoryItem } from '../../types/media';

interface PlatformBreakdownChartProps {
  history: HistoryItem[];
  dark?: boolean;
}

interface BarDatum {
  key: string;
  label: string;
  shortLabel: string;
  count: number;
  color: string;
  glow: string;
}

function classifyHistoryType(rawType: string): {
  key: string;
  label: string;
  shortLabel: string;
  color: string;
  glow: string;
} {
  const t = (rawType || '').toLowerCase();
  if (t.includes('youtube'))
    return { key: 'youtube', label: 'YouTube', shortLabel: 'YT', color: '#FF2E4D', glow: 'rgba(255,46,77,0.45)' };
  if (t.includes('spotify'))
    return { key: 'spotify', label: 'Spotify', shortLabel: 'SP', color: '#1ED760', glow: 'rgba(30,215,96,0.45)' };
  if (t.includes('instagram') || t.includes('image'))
    return { key: 'instagram', label: 'Instagram', shortLabel: 'IG', color: '#EC4899', glow: 'rgba(236,72,153,0.45)' };
  if (t.includes('tiktok'))
    return { key: 'tiktok', label: 'TikTok', shortLabel: 'TT', color: '#00F2EA', glow: 'rgba(0,242,234,0.45)' };
  if (t.includes('twitter'))
    return { key: 'twitter', label: 'X', shortLabel: 'X', color: '#38BDF8', glow: 'rgba(56,189,248,0.45)' };
  if (t.includes('facebook'))
    return { key: 'facebook', label: 'Facebook', shortLabel: 'FB', color: '#1877F2', glow: 'rgba(24,119,242,0.45)' };
  if (t.includes('gif'))
    return { key: 'gif', label: 'GIF', shortLabel: 'GIF', color: '#F59E0B', glow: 'rgba(245,158,11,0.45)' };
  return { key: 'generic', label: 'Web', shortLabel: 'WEB', color: '#06B6D4', glow: 'rgba(6,182,212,0.45)' };
}

export function PlatformBreakdownChart({ history }: PlatformBreakdownChartProps) {
  const [hovered, setHovered] = useState<string | null>(null);

  const bars = useMemo<BarDatum[]>(() => {
    const map = new Map<string, BarDatum>();
    for (const item of history) {
      const meta = classifyHistoryType(item.type);
      const prev = map.get(meta.key);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(meta.key, { ...meta, count: 1 });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [history]);

  if (bars.length === 0) {
    return (
      <div className="rounded-2xl px-3.5 py-5 text-center text-[11px] bg-white/[0.04] border border-white/[0.06] text-slate-400">
        Aún sin descargas registradas. Tu distribución por plataforma aparecerá aquí automáticamente.
      </div>
    );
  }

  const maxCount = Math.max(...bars.map((b) => b.count), 1);

  return (
    <div className="space-y-2.5">
      <div className="flex items-end justify-between gap-2 h-24 pt-4 px-1">
        {bars.map((bar, idx) => {
          const pct = Math.max(14, Math.round((bar.count / maxCount) * 100));
          const isHovered = hovered === bar.key;
          return (
            <div
              key={bar.key}
              onMouseEnter={() => setHovered(bar.key)}
              onMouseLeave={() => setHovered(null)}
              className="relative flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-default"
            >
              {isHovered && (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  className="absolute -top-6 whitespace-nowrap px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#0B1020]/95 text-white border border-white/15 shadow-lg z-10 pointer-events-none"
                >
                  {bar.label}: {bar.count}
                </motion.div>
              )}

              <div className="w-full max-w-[26px] h-full rounded-full flex items-end overflow-hidden p-[2px] bg-white/[0.06] border border-white/[0.06]">
                <motion.div
                  initial={{ height: '0%' }}
                  animate={{ height: `${pct}%` }}
                  transition={{
                    duration: 0.55,
                    delay: idx * 0.06,
                    ease: motionTokens.easing.smooth
                  }}
                  className="w-full rounded-full"
                  style={{
                    backgroundColor: bar.color,
                    boxShadow: `0 0 12px ${bar.glow}`,
                    opacity: hovered && !isHovered ? 0.45 : 1
                  }}
                />
              </div>

              <span className="text-[10px] font-mono font-semibold text-slate-400">
                {bar.shortLabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
