import { useMemo, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ClipboardPaste, Loader2, Search } from 'lucide-react';
import { buttonTap, motionTokens } from '../design/motionTokens';
import { PLATFORM_THEMES } from '../design/platformTheme';
import type { TabId } from '../types/media';
import { detectPlatformFromUrl, isDedicatedPlatformTab } from '../utils/detectPlatform';
import { PlatformIcon } from './icons/PlatformIcons';
import { GlassButton } from '@/components/liquid-glass';

interface UrlInputBarProps {
  value: string;
  onChange: (val: string) => void;
  onAnalyze: () => void;
  loading: boolean;
  placeholder: string;
  accentGradient?: string;
  buttonLabel?: string;
  currentTab?: TabId;
  onSwitchPlatform?: (tab: TabId, url: string) => void;
}

export function UrlInputBar({
  value,
  onChange,
  onAnalyze,
  loading,
  placeholder,
  buttonLabel = 'Analizar',
  currentTab,
  onSwitchPlatform
}: UrlInputBarProps) {
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!loading && value.trim()) onAnalyze();
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) onChange(text.trim());
    } catch {
      // Clipboard API permission
    }
  };

  const suggested = useMemo(() => {
    if (!onSwitchPlatform || !isDedicatedPlatformTab(currentTab)) return null;
    const det = detectPlatformFromUrl(value);
    if (!det || det.tab === currentTab) return null;
    return det;
  }, [value, currentTab, onSwitchPlatform]);

  const currentTheme = currentTab ? PLATFORM_THEMES[currentTab] : PLATFORM_THEMES.youtube;
  const suggestedTheme = suggested ? PLATFORM_THEMES[suggested.tab] : null;

  return (
    <div className="space-y-2.5">
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1 flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full h-12 rounded-full brand-input pl-11 pr-11 text-sm placeholder-slate-400/75 transition focus:outline-none"
          />
          <motion.button
            type="button"
            whileTap={buttonTap}
            onClick={handlePaste}
            title="Pegar desde el portapapeles"
            aria-label="Pegar enlace"
            className="absolute right-2.5 w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <ClipboardPaste className="w-4 h-4" />
          </motion.button>
        </div>

        <GlassButton
          type="submit"
          material="tinted"
          size="lg"
          disabled={loading || !value.trim()}
          icon={loading ? <Loader2 className="animate-spin" /> : <Search />}
          iconPosition="start"
          className={`${currentTheme.tintedClass} font-semibold shrink-0`}
        >
          {loading ? 'Analizando...' : buttonLabel}
        </GlassButton>
      </form>

      <AnimatePresence>
        {suggested && suggestedTheme && onSwitchPlatform && (
          <motion.div
            initial={{ opacity: 0, y: -6, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -4, height: 0 }}
            transition={motionTokens.snappySpring}
            className="overflow-hidden"
          >
            <div
              className="rounded-2xl px-3.5 py-2 border flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: suggestedTheme.softBg,
                borderColor: suggestedTheme.border
              }}
            >
              <div className="flex items-center gap-2 text-slate-100">
                <span
                  className="w-6 h-6 rounded-lg flex items-center justify-center bg-black/35"
                  style={{ color: suggestedTheme.primary }}
                >
                  <PlatformIcon tab={suggested.tab} className="w-3.5 h-3.5" />
                </span>
                <span>
                  Enlace de <strong className="text-white">{suggested.label}</strong> detectado
                </span>
              </div>
              <GlassButton
                material="tinted"
                size="sm"
                onClick={() => onSwitchPlatform(suggested.tab, value.trim())}
                className={`${suggestedTheme.tintedClass} font-semibold`}
              >
                Cambiar a {suggested.label}
              </GlassButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
