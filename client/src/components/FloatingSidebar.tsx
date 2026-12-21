import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  MessageSquarePlus,
  RefreshCw,
  Sparkles
} from 'lucide-react';
import { buttonTap, motionTokens } from '../design/motionTokens';
import { PLATFORM_THEMES } from '../design/platformTheme';
import type { TabId, UpdateCheckResult } from '../types/media';
import { PlatformIcon } from './icons/PlatformIcons';
import { BrandMark } from './motion/BrandMark';
import { SantaHat, SnowflakeSvg } from './seasonal/ChristmasAccents';

interface FloatingSidebarProps {
  activeTab: TabId;
  historyCount: number;
  connected: boolean;
  appVersion: string;
  updateInfo: UpdateCheckResult | null;
  checkingUpdate: boolean;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  onSelect: (tab: TabId) => void;
  onCheckUpdates: () => void;
  onOpenUpdateModal: () => void;
  onOpenSuggestions: () => void;
  onUnlockAdmin: () => void;
}

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
}> = [
  { id: 'youtube', label: 'YouTube 4K' },
  { id: 'tiktok', label: 'TikTok HD' },
  { id: 'spotify', label: 'Spotify Hi-Fi' },
  { id: 'twitter', label: 'X & GIFs' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'generic', label: 'Web Universal' },
  { id: 'gif', label: 'Video a GIF' },
  { id: 'alune', label: 'Editor Alune' },
  { id: 'history', label: 'Historial' },
  { id: 'roadmap', label: 'Próximas Novedades' }
];

export function FloatingSidebar({
  activeTab,
  historyCount,
  connected,
  appVersion,
  updateInfo,
  checkingUpdate,
  snowEnabled,
  onToggleSnow,
  onSelect,
  onCheckUpdates,
  onOpenUpdateModal,
  onOpenSuggestions,
  onUnlockAdmin
}: FloatingSidebarProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const clickCount = useRef(0);
  const clickTimer = useRef<number | null>(null);

  const handleBrandClick = () => {
    clickCount.current += 1;
    if (clickTimer.current) window.clearTimeout(clickTimer.current);
    if (clickCount.current >= 5) {
      clickCount.current = 0;
      onUnlockAdmin();
    } else {
      clickTimer.current = window.setTimeout(() => {
        clickCount.current = 0;
      }, 1800);
    }
  };

  return (
    <>
      {/* Escritorio: Cápsula vertical Liquid Glass (Edición Navidad) */}
      <aside
        aria-label="Navegación principal"
        className="hidden md:flex fixed left-4 top-12 bottom-4 z-30 w-[64px] sidebar-liquid rounded-[30px] py-3.5 flex-col items-center justify-between select-none"
      >
        <div
          className="relative"
          onMouseEnter={() => setHoveredId('brand')}
          onMouseLeave={() => setHoveredId(null)}
        >
          <motion.button
            type="button"
            whileHover={{ scale: 1.07 }}
            whileTap={buttonTap}
            onClick={handleBrandClick}
            aria-label="MediaDownloader Ultra"
            className="w-10 h-10 rounded-2xl flex items-center justify-center cursor-pointer"
          >
            <BrandMark
              className="w-9 h-9"
              festive={snowEnabled}
              hatClassName="w-5 h-5 -top-2 -right-2 rotate-[16deg]"
            />
          </motion.button>
          <AnimatePresence>
            {hoveredId === 'brand' && (
              <motion.div
                initial={{ opacity: 0, x: -6, scale: 0.95 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -4, scale: 0.95 }}
                transition={{ duration: 0.16 }}
                className="absolute left-[58px] top-1/2 -translate-y-1/2 whitespace-nowrap px-3.5 py-1.5 rounded-full bg-[#0B1020]/95 text-white text-xs font-semibold border border-white/15 shadow-2xl backdrop-blur-xl pointer-events-none"
              >
                MediaDownloader <span className="font-editorial text-sm">Ultra</span> • Navidad v{appVersion}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <nav className="flex flex-col items-center gap-1 my-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            const itemTheme = PLATFORM_THEMES[item.id];
            const isHovered = hoveredId === item.id;

            return (
              <div
                key={item.id}
                className="relative"
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                <motion.button
                  type="button"
                  whileTap={buttonTap}
                  onClick={() => onSelect(item.id)}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  data-internal-drop-target={
                    item.id === 'alune' || item.id === 'gif' ? item.id : undefined
                  }
                  className="relative w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer data-[internal-drag-over=true]:ring-2 data-[internal-drag-over=true]:ring-purple-400 data-[internal-drag-over=true]:scale-115 data-[internal-drag-over=true]:bg-purple-500/25"
                  style={{
                    color: active
                      ? itemTheme.textOnAccent
                      : isHovered
                      ? itemTheme.primary
                      : '#8B9AB5'
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-active-indicator"
                      transition={motionTokens.spring}
                      className="absolute inset-0 rounded-full"
                      style={{
                        background: itemTheme.gradient,
                        boxShadow: `0 0 24px ${itemTheme.glow}, inset 0 1px 0 rgba(255,255,255,0.45)`
                      }}
                    />
                  )}
                  <span
                    className="relative z-10 flex items-center justify-center transition-transform duration-200"
                    style={{
                      transform: isHovered && !active ? 'scale(1.12)' : undefined,
                      filter: isHovered && !active ? `drop-shadow(0 0 8px ${itemTheme.glow})` : undefined
                    }}
                  >
                    <PlatformIcon tab={item.id} className="w-[18px] h-[18px]" />
                  </span>

                  {/* Gorrita navideña posada sobre el icono de cada app (activa o al pasar el mouse) */}
                  {snowEnabled && (active || isHovered) && (
                    <motion.span
                      initial={{ opacity: 0, scale: 0.5, rotate: -10 }}
                      animate={{ opacity: 1, scale: 1, rotate: active ? 14 : 20 }}
                      exit={{ opacity: 0, scale: 0.6 }}
                      transition={motionTokens.snappySpring}
                      className="absolute -top-1.5 -right-1 z-20 pointer-events-none"
                    >
                      <SantaHat className="w-4 h-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
                    </motion.span>
                  )}

                  {item.id === 'history' && historyCount > 0 && !active && (
                    <span
                      className="absolute bottom-1.5 right-1.5 w-2 h-2 rounded-full z-10"
                      style={{ backgroundColor: itemTheme.primary }}
                    />
                  )}
                  {item.id === 'roadmap' && !active && (
                    <span
                      className="absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full z-10"
                      style={{ backgroundColor: itemTheme.primary, boxShadow: `0 0 8px ${itemTheme.primary}` }}
                    />
                  )}
                </motion.button>

                <AnimatePresence>
                  {isHovered && (
                    <motion.div
                      initial={{ opacity: 0, x: -6, scale: 0.95 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -4, scale: 0.95 }}
                      transition={{ duration: 0.16 }}
                      className="absolute left-[58px] top-1/2 -translate-y-1/2 whitespace-nowrap px-3.5 py-1.5 rounded-full bg-[#0B1020]/95 text-white text-xs font-medium border shadow-2xl backdrop-blur-xl pointer-events-none flex items-center gap-2"
                      style={{ borderColor: itemTheme.border }}
                    >
                      <span style={{ color: itemTheme.primary }} className="flex items-center">
                        <PlatformIcon tab={item.id} className="w-3.5 h-3.5" />
                      </span>
                      <span>{item.label}</span>
                      {item.id === 'history' && historyCount > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold"
                          style={{
                            backgroundColor: itemTheme.softBg,
                            color: itemTheme.primary
                          }}
                        >
                          {historyCount}
                        </span>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>

        <div className="flex flex-col items-center gap-1.5">
          {/* Toggle Nieve Navideña */}
          <div
            className="relative"
            onMouseEnter={() => setHoveredId('snow')}
            onMouseLeave={() => setHoveredId(null)}
          >
            <motion.button
              type="button"
              whileTap={buttonTap}
              onClick={onToggleSnow}
              aria-label="Activar o desactivar tema navideño"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                snowEnabled
                  ? 'bg-sky-400/20 text-sky-200 border border-sky-300/35 shadow-[0_0_14px_rgba(125,211,252,0.3)]'
                  : 'text-slate-500 hover:text-slate-300 hover:bg-white/10'
              }`}
            >
              <SnowflakeSvg className="w-4 h-4" />
            </motion.button>
            <AnimatePresence>
              {hoveredId === 'snow' && (
                <motion.div
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -4 }}
                  className="absolute left-[58px] top-1/2 -translate-y-1/2 whitespace-nowrap px-3.5 py-1.5 rounded-full bg-[#0B1020]/95 text-sky-100 text-xs font-medium border border-sky-300/25 shadow-2xl pointer-events-none"
                >
                  {snowEnabled ? 'Nieve navideña: Activa' : 'Activar nieve navideña'}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div
            className="relative"
            onMouseEnter={() => setHoveredId('update')}
            onMouseLeave={() => setHoveredId(null)}
          >
            <motion.button
              type="button"
              whileTap={buttonTap}
              disabled={checkingUpdate}
              onClick={updateInfo?.available ? onOpenUpdateModal : onCheckUpdates}
              aria-label="Buscar actualizaciones"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                updateInfo?.available
                  ? 'brand-btn'
                  : 'text-slate-400 hover:text-white hover:bg-white/10'
              }`}
            >
              {updateInfo?.available ? (
                <Sparkles className="w-4 h-4" />
              ) : (
                <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin text-white' : ''}`} />
              )}
            </motion.button>
            <AnimatePresence>
              {hoveredId === 'update' && (
                <motion.div
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -4 }}
                  className="absolute left-[58px] top-1/2 -translate-y-1/2 whitespace-nowrap px-3.5 py-1.5 rounded-full bg-[#0B1020]/95 text-white text-xs font-medium border border-white/15 shadow-2xl pointer-events-none"
                >
                  {updateInfo?.available
                    ? `Actualizar a v${updateInfo.latestVersion}`
                    : `Versión v${appVersion} • Buscar mejoras`}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div
            className="relative"
            onMouseEnter={() => setHoveredId('suggestions')}
            onMouseLeave={() => setHoveredId(null)}
          >
            <motion.button
              type="button"
              whileTap={buttonTap}
              onClick={onOpenSuggestions}
              aria-label="Enviar sugerencia"
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </motion.button>
            <AnimatePresence>
              {hoveredId === 'suggestions' && (
                <motion.div
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -4 }}
                  className="absolute left-[58px] top-1/2 -translate-y-1/2 whitespace-nowrap px-3.5 py-1.5 rounded-full bg-[#0B1020]/95 text-white text-xs font-medium border border-white/15 shadow-2xl pointer-events-none"
                >
                  Enviar sugerencia
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div
            className="w-9 h-5 flex items-center justify-center"
            title={connected ? 'Motores Rust + yt-dlp + FFmpeg activos' : 'Reconectando motores...'}
          >
            <span
              className="w-2.5 h-2.5 rounded-full transition-colors"
              style={{
                backgroundColor: connected ? 'var(--brand)' : '#F59E0B',
                boxShadow: connected ? '0 0 12px var(--brand-glow)' : '0 0 10px rgba(245,158,11,0.7)'
              }}
            />
          </div>
        </div>
      </aside>

      {/* Móvil / Ventana estrecha: Cápsula horizontal Liquid Glass */}
      <nav
        aria-label="Navegación compacta"
        className="md:hidden fixed bottom-3 left-3 right-3 z-30 sidebar-liquid rounded-full px-2.5 py-2 flex items-center gap-1 overflow-x-auto custom-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          const itemTheme = PLATFORM_THEMES[item.id];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-label={item.label}
              className="relative shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer"
              style={{ color: active ? itemTheme.textOnAccent : '#8B9AB5' }}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-active-mobile"
                  transition={motionTokens.spring}
                  className="absolute inset-0 rounded-full"
                  style={{ background: itemTheme.gradient }}
                />
              )}
              <PlatformIcon tab={item.id} className="w-4 h-4 relative z-10" />
              {snowEnabled && active && (
                <SantaHat className="w-3.5 h-3.5 absolute -top-1 -right-0.5 rotate-[14deg] z-20 pointer-events-none" />
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
}
