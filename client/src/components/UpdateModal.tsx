import { useEffect, useState } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react';
import { buttonTap, modalTransition } from '../design/motionTokens';
import { api } from '../services/api';
import type { ToastItem, UpdateCheckResult, UpdateProgressEvent } from '../types/media';

interface UpdateModalProps {
  open: boolean;
  update: UpdateCheckResult | null;
  onClose: () => void;
  onNotify: (msg: string, type?: ToastItem['type']) => void;
}

export function UpdateModal({ open, update, onClose, onNotify }: UpdateModalProps) {
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let unlisten: UnlistenFn | null = null;
    listen<UpdateProgressEvent>('update_progress', (e) => {
      setProgress(e.payload);
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, [open]);

  const handleInstall = async () => {
    if (!update?.downloadUrl || !update.sha256) {
      setErrorMsg('El manifiesto no contiene enlace o firma SHA-256 válidos.');
      return;
    }
    setErrorMsg(null);
    setInstalling(true);
    setProgress({
      stage: 'downloading',
      percent: 0,
      message: 'Iniciando descarga segura...'
    });

    try {
      await api.downloadAndInstallUpdate({
        downloadUrl: update.downloadUrl,
        sha256: update.sha256,
        latestVersion: update.latestVersion
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      setInstalling(false);
      onNotify(msg, 'error');
    }
  };

  const handleOpenReleasePage = async () => {
    const target = update?.releasePageUrl || update?.downloadUrl;
    if (!target) return;
    try {
      await api.openTrustedReleaseUrl(target);
      onNotify('Abriendo página oficial de lanzamiento en tu navegador...', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  return (
    <AnimatePresence>
      {open && update && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={modalTransition}
            className="w-full max-w-lg rounded-[26px] liquid-surface-hero overflow-hidden text-white"
          >
            <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between bg-white/[0.03]">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-2xl border flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--brand-soft)',
                    borderColor: 'var(--brand-border)',
                    color: 'var(--brand)'
                  }}
                >
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold">
                    Nueva actualización{' '}
                    <span
                      className="font-editorial text-lg bg-clip-text text-transparent"
                      style={{ backgroundImage: 'var(--brand-gradient)' }}
                    >
                      disponible
                    </span>
                  </h2>
                  <p className="text-xs text-slate-400 font-mono">
                    v{update.currentVersion} →{' '}
                    <span className="font-bold" style={{ color: 'var(--brand)' }}>
                      v{update.latestVersion}
                    </span>
                    {update.releasedAt ? ` • ${update.releasedAt}` : ''}
                    {update.sizeMb ? ` • ${update.sizeMb.toFixed(1)} MB` : ''}
                  </p>
                </div>
              </div>

              {!installing && (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="p-6 space-y-4">
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Novedades y mejoras
                </h3>
                {update.notes.length > 0 ? (
                  <ul className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                    {update.notes.map((note, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-slate-200 bg-white/[0.04] border border-white/[0.08] rounded-2xl px-3.5 py-2.5"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--brand)' }} />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400 bg-white/[0.04] rounded-2xl px-3.5 py-3">
                    Mejoras generales de estabilidad, seguridad y rendimiento.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2.5 text-xs text-emerald-200 bg-emerald-500/10 border border-emerald-400/25 rounded-2xl px-3.5 py-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Verificación <strong>HTTPS + SHA-256</strong>. Tus descargas, carpetas e historial se conservan intactos.
                </span>
              </div>

              {installing && progress && (
                <div className="space-y-2 bg-black/45 border border-white/10 rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium flex items-center gap-2" style={{ color: 'var(--brand)' }}>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {progress.message}
                    </span>
                    <span className="font-mono tabular-nums text-slate-300">{Math.round(progress.percent)}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full transition-all duration-200 rounded-full"
                      style={{
                        width: `${Math.min(100, Math.max(0, progress.percent))}%`,
                        background: 'var(--brand-gradient)'
                      }}
                    />
                  </div>
                  {progress.downloadedMb != null && progress.totalMb != null && (
                    <p className="text-[11px] font-mono text-slate-400 text-right tabular-nums">
                      {progress.downloadedMb.toFixed(1)} MB / {progress.totalMb.toFixed(1)} MB
                    </p>
                  )}
                </div>
              )}

              {errorMsg && (
                <div className="text-xs text-rose-200 bg-rose-500/15 border border-rose-500/35 rounded-2xl px-3.5 py-2.5">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                {!installing && (
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-slate-200 transition cursor-pointer"
                  >
                    Más tarde
                  </motion.button>
                )}

                {update.isPortable ? (
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={handleOpenReleasePage}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-full brand-btn font-semibold text-xs transition cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Abrir lanzamiento (Portable)</span>
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    disabled={installing}
                    onClick={handleInstall}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-full brand-btn disabled:opacity-60 font-semibold text-xs transition cursor-pointer"
                  >
                    {installing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Actualizando...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        <span>Descargar y actualizar</span>
                      </>
                    )}
                  </motion.button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
