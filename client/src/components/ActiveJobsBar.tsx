import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  CheckCircle2,
  Film,
  FolderOpen,
  ImageDown,
  Music,
  Play,
  Scissors,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import { buttonTap, motionTokens } from '../design/motionTokens';
import { api, formatApiError, streamUrl } from '../services/api';
import type { DownloadJob } from '../types/media';
import { BentoCard } from './motion/BentoCard';
import {
  IMPACT_EVENT,
  LAUNCH_EVENT,
  type DropletImpactDetail
} from './motion/DownloadDropletOverlay';
import { RollingNumber } from './motion/RollingNumber';
import { isVideoPath, startSmartFileDrag } from '../utils/internalDrag';

interface ActiveJobsBarProps {
  jobs: DownloadJob[];
  onDismiss: (id: string) => void;
  onClearFinished: () => void;
  onOpenInAlune?: (filePath: string, title?: string, sourcePlatform?: string) => void;
  onSendToGif?: (filePath: string, title?: string) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

function extractFileNameAndExt(filePath: string): { fileName: string; ext: string } {
  const normalized = filePath.replace(/\\/g, '/');
  const fileName = normalized.split('/').pop() || 'archivo';
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx > 0 ? fileName.slice(dotIdx + 1).toLowerCase() : '';
  return { fileName, ext };
}

interface DraggableFileTileProps {
  filePath: string;
  cover?: string;
  title: string;
  onOpenFile: (path: string) => void;
  onInternalDrop: (target: 'alune' | 'gif', filePath: string, fileName: string) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

function DraggableFileTile({
  filePath,
  cover,
  title,
  onOpenFile,
  onInternalDrop,
  onNotify
}: DraggableFileTileProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const { fileName, ext } = useMemo(() => extractFileNameAndExt(filePath), [filePath]);

  const isVideo = ['mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v'].includes(ext);
  const isImage = ['gif', 'jpg', 'jpeg', 'png', 'webp'].includes(ext);
  const isAudio = ['mp3', 'm4a', 'flac', 'wav', 'aac', 'ogg', 'opus'].includes(ext);
  const isArchive = ext === 'zip';

  const previewSrc = useMemo(() => {
    if (isImage) return streamUrl(filePath);
    if (cover && cover.trim()) return cover.trim();
    return '';
  }, [isImage, filePath, cover]);

  useEffect(() => {
    setImgFailed(false);
  }, [previewSrc, filePath]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let launched = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    const onMove = (ev: PointerEvent) => {
      if (launched) return;
      if ((ev.buttons & 1) === 0) {
        cleanup();
        return;
      }
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 5) {
        launched = true;
        cleanup();
        setDragging(true);
        startSmartFileDrag({
          filePath,
          fileName,
          startX: ev.clientX,
          startY: ev.clientY,
          onInternalDrop: (target, fp, fn) => {
            setDragging(false);
            onInternalDrop(target, fp, fn);
          },
          onLaunchNativeOleDrag: (fp) => {
            void api
              .startFileDrag(fp)
              .catch((err) => {
                onNotify(formatApiError(err, 'No se pudo arrastrar el archivo'), 'error');
              })
              .finally(() => {
                setDragging(false);
              });
          }
        });
      }
    };

    const onUp = () => {
      cleanup();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const badgeText = ext ? ext.toUpperCase().slice(0, 4) : 'FILE';

  return (
    <div
      role="button"
      tabIndex={0}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onDoubleClick={() => onOpenFile(filePath)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenFile(filePath);
        }
      }}
      title={`Arrastra "${fileName}" directo a Discord, Chrome, WhatsApp o tu escritorio (doble clic para abrir)`}
      className={`group/tile shrink-0 w-[54px] flex flex-col items-center gap-1 select-none cursor-grab active:cursor-grabbing outline-none transition-transform duration-150 ${
        dragging ? 'scale-95 opacity-80' : 'hover:-translate-y-0.5'
      }`}
    >
      <div className="relative w-[54px] h-[44px] rounded-[9px] overflow-hidden border border-white/20 group-hover/tile:border-white/50 bg-[#0A0E19] shadow-[0_6px_14px_rgba(0,0,0,0.6)] transition-colors">
        {previewSrc && !imgFailed ? (
          <img
            src={previewSrc}
            alt={title}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover pointer-events-none"
          />
        ) : (
          <div
            className="w-full h-full flex items-center justify-center text-white/85 pointer-events-none"
            style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.08), rgba(0,0,0,0.45))' }}
          >
            {isAudio ? (
              <Music className="w-4 h-4 text-emerald-300" />
            ) : isArchive ? (
              <Archive className="w-4 h-4 text-pink-300" />
            ) : isImage ? (
              <ImageDown className="w-4 h-4 text-sky-300" />
            ) : (
              <Film className="w-4 h-4 text-slate-200" />
            )}
          </div>
        )}

        {/* Perforaciones de tira de película en videos, estilo miniatura de Windows */}
        {isVideo && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[5px] bg-black/75 flex items-center justify-around px-0.5"
            >
              {[0, 1, 2, 3, 4].map((slot) => (
                <span key={slot} className="w-[3px] h-[2.5px] rounded-[1px] bg-white/45" />
              ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[5px] bg-black/75 flex items-center justify-around px-0.5"
            >
              {[0, 1, 2, 3, 4].map((slot) => (
                <span key={slot} className="w-[3px] h-[2.5px] rounded-[1px] bg-white/45" />
              ))}
            </div>
          </>
        )}

        {/* Indicador sutil de agarre al pasar el cursor */}
        <span className="pointer-events-none absolute top-1 left-1 w-3.5 h-3.5 rounded bg-black/70 text-white/85 flex items-center justify-center opacity-0 group-hover/tile:opacity-100 transition-opacity">
          <svg viewBox="0 0 12 12" fill="currentColor" className="w-2.5 h-2.5" aria-hidden="true">
            <circle cx="4" cy="3" r="1" />
            <circle cx="8" cy="3" r="1" />
            <circle cx="4" cy="6" r="1" />
            <circle cx="8" cy="6" r="1" />
            <circle cx="4" cy="9" r="1" />
            <circle cx="8" cy="9" r="1" />
          </svg>
        </span>

        {/* Emblema compacto de tipo de archivo en esquina inferior derecha */}
        <span
          className="pointer-events-none absolute bottom-1 right-1 px-1 py-[1.5px] rounded-[4px] bg-black/85 border text-[7.5px] font-mono font-bold leading-none tracking-tight text-white shadow"
          style={{ borderColor: 'var(--brand-border)' }}
        >
          {badgeText}
        </span>
      </div>

      <span className="w-[54px] text-[8.5px] font-mono text-slate-300/90 group-hover/tile:text-white truncate text-center leading-none">
        {fileName}
      </span>
    </div>
  );
}

export function ActiveJobsBar({
  jobs,
  onDismiss,
  onClearFinished,
  onOpenInAlune,
  onSendToGif,
  onNotify
}: ActiveJobsBarProps) {
  const [ripplePulse, setRipplePulse] = useState<{ id: number; color: string; glow: string } | null>(
    null
  );
  // Controla qué trabajos ya pueden mostrarse: los nuevos esperan al impacto de la gota (sin retrasar Rust)
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set(jobs.map((j) => j.id)));
  const inFlightDropletsRef = useRef(0);
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  useEffect(() => {
    let nextPulse = 1;
    let pulseTimer: number | undefined;

    const onLaunch = () => {
      inFlightDropletsRef.current += 1;
    };

    const onImpact = (ev: Event) => {
      const detail = (ev as CustomEvent<DropletImpactDetail>).detail;
      inFlightDropletsRef.current = Math.max(0, inFlightDropletsRef.current - 1);

      // Revelar todos los trabajos descargándose justo en el instante en que aterriza la gota
      setRevealedIds((prev) => {
        const next = new Set(prev);
        for (const j of jobsRef.current) {
          next.add(j.id);
        }
        return next;
      });

      if (detail) {
        setRipplePulse({ id: nextPulse++, color: detail.color, glow: detail.glow });
        if (pulseTimer) window.clearTimeout(pulseTimer);
        pulseTimer = window.setTimeout(() => setRipplePulse(null), 980);
      }
    };

    window.addEventListener(LAUNCH_EVENT, onLaunch);
    window.addEventListener(IMPACT_EVENT, onImpact);
    return () => {
      window.removeEventListener(LAUNCH_EVENT, onLaunch);
      window.removeEventListener(IMPACT_EVENT, onImpact);
      if (pulseTimer) window.clearTimeout(pulseTimer);
    };
  }, []);

  useEffect(() => {
    const activeIdSet = new Set(jobs.map((j) => j.id));
    const hasUnrevealed = jobs.some((j) => !revealedIds.has(j.id));

    // Limpiar IDs ya eliminados para mantener el conjunto ligero
    const hasStale = Array.from(revealedIds).some((id) => !activeIdSet.has(id));
    if (hasStale && !hasUnrevealed) {
      setRevealedIds(activeIdSet);
      return;
    }

    if (!hasUnrevealed) return;

    // Si no hay gota en vuelo (p.ej. carga inicial o animación reducida), revelar al instante
    if (inFlightDropletsRef.current <= 0) {
      setRevealedIds(activeIdSet);
      return;
    }

    // Red de seguridad: si por alguna razón faltara el evento de impacto, nunca dejar un trabajo oculto
    const safetyTimer = window.setTimeout(() => {
      inFlightDropletsRef.current = 0;
      setRevealedIds(new Set(jobsRef.current.map((j) => j.id)));
    }, 840);

    return () => window.clearTimeout(safetyTimer);
  }, [jobs, revealedIds]);

  const visibleJobs = useMemo(
    () => jobs.filter((j) => revealedIds.has(j.id)),
    [jobs, revealedIds]
  );

  const finishedCount = useMemo(
    () => visibleJobs.filter((j) => ['completed', 'cancelled', 'error'].includes(j.status)).length,
    [visibleJobs]
  );

  const handleCancel = async (jobId: string) => {
    try {
      await api.cancelJob(jobId);
      onNotify('Descarga cancelada.', 'info');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo cancelar'), 'error');
    }
  };

  const handlePlaySystem = async (filePath: string) => {
    try {
      await api.openFile(filePath);
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir con el reproductor de tu PC'), 'error');
    }
  };

  const handleOpenFolder = async (filePath?: string | null) => {
    try {
      const res = await api.openFolder(filePath || undefined);
      if (res.message) onNotify(res.message, 'info');
    } catch (err) {
      onNotify(formatApiError(err, 'Error abriendo la ubicación del archivo'), 'error');
    }
  };

  return (
    <AnimatePresence initial={false}>
      {visibleJobs.length > 0 && (
        <motion.div
          key="live-activity-panel"
          data-live-activity-target="true"
          initial={{
            opacity: 0,
            height: 0,
            scale: 0.9,
            y: -12,
            marginBottom: 0,
            filter: 'blur(8px)'
          }}
          animate={{
            opacity: 1,
            height: 'auto',
            scale: 1,
            y: 0,
            marginBottom: 16,
            filter: 'blur(0px)'
          }}
          exit={{
            opacity: 0,
            height: 0,
            scale: 0.92,
            y: -12,
            marginBottom: 0,
            filter: 'blur(8px)'
          }}
          transition={{
            duration: 0.44,
            ease: [0.22, 1, 0.36, 1]
          }}
          style={{ transformOrigin: 'top center' }}
          className="relative rounded-[24px] overflow-hidden"
        >
          <BentoCard
            tone="light"
            padding="md"
            className="space-y-3 relative overflow-hidden transition-shadow duration-300"
          >
            {/* Ondas líquidas internas propagándose sobre el panel al caer la gota */}
            <AnimatePresence>
              {ripplePulse && (
                <motion.div
                  key={ripplePulse.id}
                  aria-hidden="true"
                  initial={{ opacity: 0.92 }}
                  animate={{ opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.92, ease: 'easeOut' }}
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px] z-0"
                >
                  {[0, 0.12, 0.24].map((delay, idx) => (
                    <motion.span
                      key={idx}
                      initial={{ scale: 0.12, opacity: 0.65 - idx * 0.15 }}
                      animate={{ scale: 3.4 + idx * 0.85, opacity: 0 }}
                      transition={{ duration: 0.82, delay, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute right-6 top-5 w-24 h-24 -translate-y-1/2 translate-x-1/2 rounded-full"
                      style={{
                        border: `1.5px solid ${ripplePulse.color}`,
                        boxShadow: `0 0 22px ${ripplePulse.glow}, inset 0 0 12px ${ripplePulse.glow}`
                      }}
                    />
                  ))}
                  <motion.span
                    initial={{ opacity: 0.32 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 0.65, ease: 'easeOut' }}
                    className="absolute inset-0 rounded-[24px]"
                    style={{
                      boxShadow: `inset 0 0 28px ${ripplePulse.glow}`
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <div className="relative z-10 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Actividad en Vivo
              </h2>

              <div className="flex items-center gap-1.5">
                <AnimatePresence>
                  {finishedCount > 0 && (
                    <motion.button
                      key="clear-finished-btn"
                      type="button"
                      initial={{ opacity: 0, scale: 0.82, x: 6 }}
                      animate={{ opacity: 1, scale: 1, x: 0 }}
                      exit={{ opacity: 0, scale: 0.82, x: 6 }}
                      whileHover={{ scale: 1.04 }}
                      whileTap={buttonTap}
                      onClick={onClearFinished}
                      title="Limpiar descargas finalizadas o canceladas"
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.08] hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-100 inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                      <span>Limpiar</span>
                    </motion.button>
                  )}
                </AnimatePresence>

                <motion.span
                  key={ripplePulse ? `pulse-${ripplePulse.id}` : 'idle'}
                  data-live-activity-badge="true"
                  initial={ripplePulse ? { scale: 1 } : false}
                  animate={ripplePulse ? { scale: [1, 1.38, 0.92, 1.06, 1] } : { scale: 1 }}
                  transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold brand-pill-active tabular-nums"
                >
                  {visibleJobs.length}
                </motion.span>
              </div>
            </div>

            <div className="relative z-10 space-y-2.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
              <AnimatePresence initial={false}>
                {visibleJobs.map((job) => {
                  const isRunning = !['completed', 'cancelled', 'error'].includes(job.status);
                  const showDraggableTile = job.status === 'completed' && Boolean(job.filePath);

                  return (
                    <motion.div
                      key={job.id}
                      layout
                      initial={{
                        opacity: 0,
                        height: 0,
                        y: -12,
                        scale: 0.94,
                        filter: 'blur(6px)'
                      }}
                      animate={{
                        opacity: 1,
                        height: 'auto',
                        y: 0,
                        scale: 1,
                        filter: 'blur(0px)'
                      }}
                      exit={{
                        opacity: 0,
                        height: 0,
                        x: 24,
                        scale: 0.92,
                        filter: 'blur(6px)',
                        marginTop: 0,
                        marginBottom: 0
                      }}
                      transition={{
                        duration: 0.36,
                        ease: [0.22, 1, 0.36, 1],
                        layout: motionTokens.spring
                      }}
                      className="overflow-hidden"
                    >
                      <div className="rounded-2xl bg-black/35 border border-white/[0.09] p-2.5 flex items-center gap-2.5">
                        {showDraggableTile && job.filePath && (
                          <DraggableFileTile
                            filePath={job.filePath}
                            cover={job.cover}
                            title={job.title}
                            onOpenFile={handlePlaySystem}
                            onInternalDrop={(target, fp, fn) => {
                              if (!isVideoPath(fp)) {
                                onNotify('Solo los archivos de video pueden importarse a Alune Studio o GIF.', 'info');
                                return;
                              }
                              if (target === 'alune') {
                                onOpenInAlune?.(fp, job.title || fn, job.platform);
                              } else if (target === 'gif') {
                                onSendToGif?.(fp, job.title || fn);
                              }
                            }}
                            onNotify={onNotify}
                          />
                        )}

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase bg-white/10 text-slate-200 shrink-0">
                                  {job.platform}
                                </span>
                                <p className="text-xs font-semibold text-white truncate">
                                  {job.title}
                                </p>
                              </div>
                              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                                {job.error || job.message || 'Procesando...'}
                                {isRunning && job.speed && job.speed !== '0 KB/s'
                                  ? ` • ${job.speed}`
                                  : ''}
                                {isRunning && job.eta && job.eta !== '--:--' ? ` • ${job.eta}` : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {isRunning && (
                                <motion.button
                                  type="button"
                                  whileTap={buttonTap}
                                  onClick={() => handleCancel(job.id)}
                                  title="Cancelar descarga"
                                  className="px-2 py-1 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <XCircle className="w-3 h-3" />
                                  <span>Parar</span>
                                </motion.button>
                              )}

                              {job.status === 'completed' && job.filePath && (
                                <>
                                  {onOpenInAlune && /\.(mp4|mkv|mov|webm|avi|m4v|flv)$/i.test(job.filePath) && (
                                    <motion.button
                                      type="button"
                                      whileTap={buttonTap}
                                      onClick={() => onOpenInAlune(job.filePath!, job.title, job.platform)}
                                      className="w-6 h-6 rounded-full bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/35 text-purple-200 flex items-center justify-center transition cursor-pointer"
                                      title="Editar en Alune Studio"
                                    >
                                      <Scissors className="w-3 h-3" />
                                    </motion.button>
                                  )}
                                  <motion.button
                                    type="button"
                                    whileTap={buttonTap}
                                    onClick={() => handlePlaySystem(job.filePath!)}
                                    className="w-6 h-6 rounded-full brand-btn flex items-center justify-center transition cursor-pointer"
                                    title="Reproducir con el reproductor predeterminado de la PC"
                                  >
                                    <Play className="w-3 h-3" />
                                  </motion.button>
                                  <motion.button
                                    type="button"
                                    whileTap={buttonTap}
                                    onClick={() => handleOpenFolder(job.filePath)}
                                    className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition cursor-pointer"
                                    title="Abrir ubicación del archivo"
                                  >
                                    <FolderOpen className="w-3 h-3" />
                                  </motion.button>
                                </>
                              )}

                              {!isRunning && (
                                <button
                                  type="button"
                                  onClick={() => onDismiss(job.id)}
                                  className="w-6 h-6 rounded-full text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer transition"
                                  title="Quitar de Actividad en Vivo"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${Math.min(100, Math.max(0, job.percent || 0))}%` }}
                                transition={{ duration: 0.3, ease: motionTokens.easing.smooth }}
                                className="h-full rounded-full"
                                style={{
                                  background:
                                    job.status === 'error'
                                      ? '#FB7185'
                                      : job.status === 'cancelled'
                                      ? '#64748B'
                                      : 'var(--brand-gradient)'
                                }}
                              />
                            </div>
                            <span className="text-[10px] font-mono font-semibold text-slate-200 w-7 text-right tabular-nums">
                              {job.status === 'completed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 inline" />
                              ) : (
                                <RollingNumber value={Math.round(job.percent || 0)} suffix="%" />
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </BentoCard>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
