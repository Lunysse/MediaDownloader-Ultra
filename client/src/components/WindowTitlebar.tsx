import { useCallback, useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator
} from '@/components/liquid-glass/glass-button-group';
import { BrandMark } from './motion/BrandMark';

interface WindowTitlebarProps {
  appVersion: string;
  showBrand: boolean;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function WindowTitlebar({ appVersion, showBrand }: WindowTitlebarProps) {
  const [isMaximized, setIsMaximized] = useState(true);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    let active = true;

    const appWindow = getCurrentWindow();
    const syncMaximized = async () => {
      try {
        const max = await appWindow.isMaximized();
        if (active) setIsMaximized(max);
      } catch {
        // Ignorar si la ventana aún está inicializando
      }
    };

    void syncMaximized();
    appWindow
      .onResized(() => {
        void syncMaximized();
      })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const handleMinimize = useCallback(() => {
    if (!isTauriRuntime()) return;
    void getCurrentWindow().minimize().catch(() => {});
  }, []);

  const handleToggleMaximize = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const appWindow = getCurrentWindow();
      await appWindow.toggleMaximize();
      const max = await appWindow.isMaximized();
      setIsMaximized(max);
    } catch {
      // Ignorar errores transitorios
    }
  }, []);

  const handleClose = useCallback(() => {
    if (!isTauriRuntime()) return;
    void getCurrentWindow().close().catch(() => {});
  }, []);

  return (
    <div
      className={`fixed top-0 inset-x-0 z-[60] h-11 flex items-center justify-between px-4 select-none transition-all duration-300 ${
        scrolled
          ? 'bg-[#060912]/60 backdrop-blur-xl border-b border-white/[0.06] shadow-[0_8px_24px_rgba(0,0,0,0.32)]'
          : 'bg-transparent border-b border-transparent'
      }`}
    >
      {/* Zona de arrastre nativa (transparente, fusionada con el fondo de nieve/aurora) */}
      <div
        data-tauri-drag-region
        onDoubleClick={(e) => {
          if (e.button === 0) void handleToggleMaximize();
        }}
        className="flex-1 h-full flex items-center gap-2.5 pr-4 cursor-default"
      >
        <div
          className={`pointer-events-none flex items-center gap-2.5 transition-opacity duration-500 ${
            showBrand ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <BrandMark className="w-[22px] h-[22px] shrink-0" festive={false} />
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold tracking-tight text-white/90 drop-shadow-[0_0_10px_rgba(255,255,255,0.22)]">
              MediaDownloader Ultra
            </span>
            <span
              className="w-1.5 h-1.5 rounded-full transition-colors duration-300"
              style={{
                backgroundColor: 'var(--brand)',
                boxShadow: '0 0 10px var(--brand)'
              }}
            />
            <span className="hidden sm:inline text-[11px] font-medium text-slate-300/75">
              Lunysse Edition
            </span>
            <span className="hidden md:inline text-[10px] font-mono text-slate-400/70">
              v{appVersion}
            </span>
          </div>
        </div>
      </div>

      {/* Cápsula Liquid Glass WebGL2 para Minimizar, Maximizar/Restaurar y Cerrar con brillo neón */}
      <div
        className="flex items-center shrink-0"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <GlassButtonGroup
          aria-label="Controles de ventana"
          material="clear"
          size="sm"
          tint={0.14}
          className="border border-white/15 shadow-[0_0_22px_rgba(0,0,0,0.35)]"
        >
          <GlassButtonGroupItem
            aria-label="Minimizar ventana"
            title="Minimizar"
            onClick={handleMinimize}
            className="!px-2.5 text-sky-300/90 hover:text-sky-100 hover:bg-sky-400/20 transition-all duration-200"
          >
            <svg
              viewBox="0 0 12 12"
              fill="none"
              className="w-3 h-3"
              style={{ filter: 'drop-shadow(0 0 6px rgba(56, 189, 248, 0.85))' }}
              aria-hidden="true"
            >
              <path
                d="M2 6.5H10"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </GlassButtonGroupItem>

          <GlassButtonGroupSeparator className="opacity-25" />

          <GlassButtonGroupItem
            aria-label={isMaximized ? 'Restaurar ventana' : 'Maximizar ventana'}
            title={isMaximized ? 'Restaurar' : 'Maximizar'}
            onClick={() => void handleToggleMaximize()}
            className="!px-2.5 hover:bg-white/15 transition-all duration-200"
            style={{ color: 'var(--brand)' }}
          >
            {isMaximized ? (
              <svg
                viewBox="0 0 12 12"
                fill="none"
                className="w-3 h-3"
                style={{ filter: 'drop-shadow(0 0 7px var(--brand-glow))' }}
                aria-hidden="true"
              >
                <rect
                  x="2"
                  y="3.8"
                  width="6.2"
                  height="6.2"
                  rx="1.4"
                  stroke="currentColor"
                  strokeWidth="1.35"
                />
                <path
                  d="M4.2 3.8V2.9C4.2 2.4 4.6 2 5.1 2H9.1C9.6 2 10 2.4 10 2.9V6.9C10 7.4 9.6 7.8 9.1 7.8H8.2"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg
                viewBox="0 0 12 12"
                fill="none"
                className="w-3 h-3"
                style={{ filter: 'drop-shadow(0 0 7px var(--brand-glow))' }}
                aria-hidden="true"
              >
                <rect
                  x="2.2"
                  y="2.2"
                  width="7.6"
                  height="7.6"
                  rx="1.6"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
              </svg>
            )}
          </GlassButtonGroupItem>

          <GlassButtonGroupSeparator className="opacity-25" />

          <GlassButtonGroupItem
            aria-label="Cerrar aplicación"
            title="Cerrar"
            onClick={handleClose}
            className="!px-2.5 text-rose-400 hover:text-rose-100 hover:bg-rose-500/35 transition-all duration-200"
          >
            <svg
              viewBox="0 0 12 12"
              fill="none"
              className="w-3 h-3"
              style={{ filter: 'drop-shadow(0 0 7px rgba(244, 63, 94, 0.9))' }}
              aria-hidden="true"
            >
              <path
                d="M2.6 2.6L9.4 9.4M9.4 2.6L2.6 9.4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </GlassButtonGroupItem>
        </GlassButtonGroup>
      </div>
    </div>
  );
}
