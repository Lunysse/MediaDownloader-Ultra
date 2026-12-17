import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Clapperboard,
  Film,
  FolderOpen,
  History,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Scissors,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap
} from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass';
import { buttonTap, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError, streamUrl } from '../../services/api';
import type {
  AluneFpsOption,
  AluneOperation,
  AluneQualityPreset,
  AluneSession,
  AluneVideoFormat,
  AppConfig,
  AudioFormat,
  HistoryItem
} from '../../types/media';
import { PlatformFolderBar } from '../PlatformFolderBar';
import { BentoCard } from '../motion/BentoCard';
import { launchDownloadDroplet } from '../motion/DownloadDropletOverlay';

interface AluneEditorTabProps {
  config: AppConfig;
  history: HistoryItem[];
  sessions: AluneSession[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onCloseSession: (id: string) => void;
  onUpdateSession: (id: string, patch: Partial<AluneSession>) => void;
  onOpenFileInSession: (filePath: string, title?: string, sourcePlatform?: string) => void;
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const OPERATIONS: Array<{
  id: AluneOperation;
  label: string;
  desc: string;
}> = [
  { id: 'trim', label: 'Cortar Video', desc: 'Recorta el tramo manteniendo video + audio' },
  { id: 'mute', label: 'Quitar Audio', desc: 'Video sin sonido (-an)' },
  { id: 'split', label: 'Separar Audio / Video', desc: '2 archivos: video mudo + audio' },
  { id: 'audio_only', label: 'Solo Audio', desc: 'Extrae la pista de audio recortada' }
];

const VIDEO_FORMATS: AluneVideoFormat[] = ['mp4', 'mkv', 'mov', 'webm'];
const AUDIO_FORMATS: AudioFormat[] = ['mp3', 'm4a', 'flac', 'wav'];

const QUALITY_OPTIONS: Array<{ id: AluneQualityPreset; label: string; hint: string }> = [
  { id: 'copy', label: 'Original', hint: 'Copia rápida / máx. fidelidad' },
  { id: 'high', label: 'Alta 1080p', hint: 'Full HD balanced' },
  { id: 'medium', label: 'Media 720p', hint: 'HD compacta' },
  { id: 'light', label: 'Ligera 480p', hint: 'Peso mínimo' }
];

const FPS_OPTIONS: Array<{ id: AluneFpsOption; label: string }> = [
  { id: 'original', label: 'Original' },
  { id: '60', label: '60 fps' },
  { id: '30', label: '30 fps' },
  { id: '24', label: '24 fps' }
];

const VIDEO_EXTENSIONS = /\.(mp4|mkv|mov|webm|avi|m4v|flv)$/i;
const AUDIO_WAVE_HEIGHTS = [
  32, 58, 44, 76, 62, 38, 86, 68, 42, 74, 92, 54, 48, 82, 66, 36, 72, 88, 52, 64, 40, 78, 60, 46,
  84, 56, 42, 70, 62, 38, 80, 50
];

function formatTimecode(sec: number): string {
  const safe = Number.isFinite(sec) && sec >= 0 ? sec : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}.${tenths}`;
  }
  return `${mm}:${ss}.${tenths}`;
}

export function AluneEditorTab({
  config,
  history,
  sessions,
  activeSessionId,
  onSelectSession,
  onCloseSession,
  onUpdateSession,
  onOpenFileInSession,
  onConfigUpdated,
  onNotify
}: AluneEditorTabProps) {
  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId]
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const dragModeRef = useRef<'playhead' | 'in' | 'out' | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewMuted, setPreviewMuted] = useState(false);
  const [loopTrim, setLoopTrim] = useState(true);
  const [pickingFile, setPickingFile] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showHistoryPicker, setShowHistoryPicker] = useState(false);

  const editableHistoryVideos = useMemo(
    () => history.filter((item) => VIDEO_EXTENSIONS.test(item.filePath || item.fileName || '')).slice(0, 12),
    [history]
  );

  const duration = useMemo(() => {
    const metaDur = activeSession?.meta?.duration ?? 0;
    if (metaDur > 0.1) return metaDur;
    const videoDur = videoRef.current?.duration;
    return videoDur && Number.isFinite(videoDur) && videoDur > 0.1 ? videoDur : 0;
  }, [activeSession?.meta?.duration, activeSession?.id]);

  // Reinicia el tiempo de reproducción cuando cambia la sesión activa (sin cargar múltiples <video>)
  useEffect(() => {
    setIsPlaying(false);
    const start = activeSession?.startSec ?? 0;
    setCurrentTime(start);
    if (videoRef.current) {
      try {
        videoRef.current.currentTime = start;
      } catch {
        // Ignora hasta que cargue metadata
      }
    }
  }, [activeSession?.id]);

  const seekTo = useCallback(
    (targetSec: number) => {
      const maxD = duration > 0 ? duration : 3600;
      const clamped = Math.max(0, Math.min(maxD, targetSec));
      setCurrentTime(clamped);
      if (videoRef.current && Number.isFinite(clamped)) {
        videoRef.current.currentTime = clamped;
      }
    },
    [duration]
  );

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !activeSession) return;
    if (v.paused) {
      if (loopTrim && (v.currentTime < activeSession.startSec || v.currentTime >= activeSession.endSec - 0.05)) {
        v.currentTime = activeSession.startSec;
      }
      v.play().catch(() => {});
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  }, [activeSession, loopTrim]);

  // Atajos de teclado tipo Premiere Pro: Space = Play/Pause, I = In, O = Out
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeSession) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        const nextStart = Math.min(currentTime, Math.max(0, activeSession.endSec - 0.25));
        onUpdateSession(activeSession.id, { startSec: Number(nextStart.toFixed(2)) });
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        const nextEnd = Math.max(currentTime, activeSession.startSec + 0.25);
        onUpdateSession(activeSession.id, {
          endSec: Number(Math.min(duration || nextEnd, nextEnd).toFixed(2))
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSession, currentTime, duration, onUpdateSession, togglePlay]);

  const timeFromClientX = useCallback(
    (clientX: number): number => {
      const track = timelineRef.current;
      if (!track || duration <= 0) return 0;
      const rect = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Number((ratio * duration).toFixed(2));
    },
    [duration]
  );

  const handleTimelinePointerMove = useCallback(
    (clientX: number) => {
      if (!activeSession || !dragModeRef.current) return;
      const t = timeFromClientX(clientX);
      if (dragModeRef.current === 'playhead') {
        seekTo(t);
      } else if (dragModeRef.current === 'in') {
        const clamped = Math.max(0, Math.min(t, activeSession.endSec - 0.2));
        onUpdateSession(activeSession.id, { startSec: clamped });
        seekTo(clamped);
      } else if (dragModeRef.current === 'out') {
        const clamped = Math.min(duration, Math.max(t, activeSession.startSec + 0.2));
        onUpdateSession(activeSession.id, { endSec: clamped });
        seekTo(clamped);
      }
    },
    [activeSession, duration, onUpdateSession, seekTo, timeFromClientX]
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (dragModeRef.current) handleTimelinePointerMove(e.clientX);
    };
    const onUp = () => {
      dragModeRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [handleTimelinePointerMove]);

  const handlePickLocalVideo = async () => {
    if (pickingFile) return;
    setPickingFile(true);
    try {
      const picked = await api.pickVideoFile();
      if (picked.selected) {
        onOpenFileInSession(picked.selected);
      }
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir el selector de video'), 'error');
    } finally {
      setPickingFile(false);
    }
  };

  const handleExport = async (triggerEl?: HTMLElement | null) => {
    if (!activeSession || exporting) return;
    if (activeSession.endSec <= activeSession.startSec + 0.05) {
      onNotify('Ajusta un rango válido: el punto Fin debe ser mayor a Inicio.', 'error');
      return;
    }
    if (
      (activeSession.operation === 'split' || activeSession.operation === 'audio_only') &&
      activeSession.meta &&
      !activeSession.meta.hasAudio
    ) {
      onNotify('Este video no contiene pista de audio para extraer.', 'error');
      return;
    }

    setExporting(true);
    launchDownloadDroplet(triggerEl ?? null, 'alune');
    try {
      const res = await api.aluneExport({
        inputPath: activeSession.filePath,
        title: activeSession.title.trim() || 'Alune_Edit',
        operation: activeSession.operation,
        videoFormat: activeSession.videoFormat,
        audioFormat: activeSession.audioFormat,
        quality: activeSession.quality,
        fps: activeSession.fps,
        startSec: activeSession.startSec,
        endSec: activeSession.endSec
      });
      onNotify(res.message || 'Exportación iniciada en Alune Studio.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error iniciando exportación en Alune Studio'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const isStreamCopyActive = useMemo(() => {
    if (!activeSession) return false;
    const ext = activeSession.filePath.split('.').pop()?.toLowerCase() || 'mp4';
    return (
      activeSession.operation !== 'audio_only' &&
      activeSession.quality === 'copy' &&
      activeSession.fps === 'original' &&
      (ext === activeSession.videoFormat || (ext === 'm4v' && activeSession.videoFormat === 'mp4'))
    );
  }, [activeSession]);

  const inPct = duration > 0 && activeSession ? (activeSession.startSec / duration) * 100 : 0;
  const outPct = duration > 0 && activeSession ? (activeSession.endSec / duration) * 100 : 100;
  const playheadPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
  const trimDuration = activeSession ? Math.max(0, activeSession.endSec - activeSession.startSec) : 0;
  const stepFrameSec = 1 / Math.max(12, Math.min(120, activeSession?.meta?.fps || 30));

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-12 gap-4"
    >
      {/* Barra multi-sesión (Secuencias estilo Premiere Pro) */}
      <BentoCard tone="dark" className="col-span-12 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: 'var(--brand-soft)',
                borderColor: 'var(--brand-border)',
                color: 'var(--brand)'
              }}
            >
              <Clapperboard className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-white flex items-center gap-2">
                <span>Sesiones Activas en Alune Studio</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/10 text-slate-200 border border-white/10">
                  {sessions.length}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Edita múltiples videos en pestañas independientes; solo la sesión visible decodifica vista previa.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              whileTap={buttonTap}
              onClick={handlePickLocalVideo}
              disabled={pickingFile}
              className="px-3.5 py-2 rounded-full brand-btn text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {pickingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Abrir video local</span>
            </motion.button>

            {editableHistoryVideos.length > 0 && (
              <motion.button
                type="button"
                whileTap={buttonTap}
                onClick={() => setShowHistoryPicker((v) => !v)}
                className="px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer transition"
              >
                <History className="w-3.5 h-3.5 text-purple-300" />
                <span>Desde Historial ({editableHistoryVideos.length})</span>
              </motion.button>
            )}
          </div>
        </div>

        {/* Pestañas de sesiones */}
        {sessions.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {sessions.map((sess, idx) => {
              const isSelected = activeSession?.id === sess.id;
              return (
                <div
                  key={sess.id}
                  onClick={() => onSelectSession(sess.id)}
                  className={`group shrink-0 flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-2xl border text-xs cursor-pointer transition ${
                    isSelected
                      ? 'bg-purple-500/20 border-purple-400/50 text-white shadow-[0_0_20px_rgba(168,85,247,0.22)]'
                      : 'bg-black/30 hover:bg-white/[0.06] border-white/10 text-slate-300'
                  }`}
                >
                  <Film
                    className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-purple-300' : 'text-slate-400'}`}
                  />
                  <span className="max-w-[160px] truncate font-medium">
                    {idx + 1}. {sess.title}
                  </span>
                  {sess.meta && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-black/40 text-slate-300">
                      {sess.meta.height}p
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseSession(sess.id);
                    }}
                    className="w-5 h-5 rounded-full hover:bg-rose-500/30 text-slate-400 hover:text-rose-200 flex items-center justify-center transition cursor-pointer"
                    title="Cerrar sesión"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Desplegable rápido de videos recientes */}
        {showHistoryPicker && editableHistoryVideos.length > 0 && (
          <div className="rounded-2xl bg-black/40 border border-white/10 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-52 overflow-y-auto">
            {editableHistoryVideos.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onOpenFileInSession(item.filePath, item.title || item.fileName, item.type);
                  setShowHistoryPicker(false);
                }}
                className="flex items-center justify-between gap-2 text-left rounded-xl px-3 py-2 bg-white/[0.04] hover:bg-purple-500/20 border border-white/10 hover:border-purple-400/40 transition cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">{item.title || item.fileName}</p>
                  <p className="text-[10px] font-mono text-slate-400 truncate">
                    {item.format?.toUpperCase() || 'MP4'} • {item.fileSize || 'Local'}
                  </p>
                </div>
                <Plus className="w-3.5 h-3.5 text-purple-300 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </BentoCard>

      {!activeSession ? (
        /* Empty Studio Welcome Card */
        <BentoCard tone="light" className="col-span-12 py-12 px-6 flex flex-col items-center text-center space-y-5">
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-purple-500/25 via-indigo-500/20 to-sky-500/25 border border-purple-400/35 flex items-center justify-center shadow-[0_0_32px_rgba(168,85,247,0.28)]">
            <Scissors className="w-7 h-7 text-purple-200" />
          </div>
          <div className="max-w-lg space-y-2">
            <h3 className="text-lg font-semibold text-white">Alune Studio · Editor Rust + FFmpeg</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Abre cualquier video de tu equipo, elige uno desde tu historial o activa{' '}
              <span className="text-purple-300 font-semibold">«Enviar a Alune»</span> al descargar en YouTube, TikTok, X,
              Facebook, Web Universal o GIF para comenzar a recortar al instante.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <GlassButton
              material="tinted"
              size="lg"
              onClick={handlePickLocalVideo}
              icon={<FolderOpen />}
              iconPosition="start"
              className="rounded-full bg-[#A855F7] text-white font-semibold"
            >
              Seleccionar video de tu PC
            </GlassButton>
          </div>
          <div className="w-full max-w-2xl pt-2">
            <PlatformFolderBar
              platform="alune"
              label="Alune Studio"
              config={config}
              onConfigUpdated={onConfigUpdated}
              onNotify={onNotify}
            />
          </div>
        </BentoCard>
      ) : (
        <>
          {/* ZONA IZQUIERDA: Program Monitor + Timeline estilo Premiere */}
          <BentoCard tone="light" className="col-span-12 xl:col-span-8 space-y-4">
            {/* Program Monitor */}
            <div className="relative rounded-2xl overflow-hidden bg-[#060812] border border-white/15 aspect-video flex items-center justify-center shadow-[inset_0_0_40px_rgba(0,0,0,0.65)]">
              {activeSession.loading ? (
                <div className="flex flex-col items-center gap-2 text-slate-300 text-xs">
                  <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
                  <span>Analizando flujo con ffprobe nativo...</span>
                </div>
              ) : activeSession.error ? (
                <div className="px-6 text-center space-y-2">
                  <p className="text-xs font-semibold text-rose-300">{activeSession.error}</p>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  key={activeSession.id}
                  src={streamUrl(activeSession.filePath)}
                  preload="metadata"
                  playsInline
                  muted={previewMuted || activeSession.operation === 'mute'}
                  onLoadedMetadata={(e) => {
                    const vid = e.currentTarget;
                    const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                    if (!activeSession.meta && dur > 0) {
                      onUpdateSession(activeSession.id, { endSec: Number(dur.toFixed(2)) });
                    }
                  }}
                  onTimeUpdate={(e) => {
                    const t = e.currentTarget.currentTime;
                    setCurrentTime(t);
                    if (loopTrim && !e.currentTarget.paused && activeSession.endSec > activeSession.startSec + 0.1) {
                      if (t >= activeSession.endSec) {
                        e.currentTarget.currentTime = activeSession.startSec;
                      }
                    }
                  }}
                  onEnded={() => setIsPlaying(false)}
                  onClick={togglePlay}
                  className="w-full h-full object-contain cursor-pointer"
                />
              )}

              {/* Badges superiores del Monitor */}
              <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                <div className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[11px] font-mono text-purple-200 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
                  <span>{formatTimecode(currentTime)}</span>
                  <span className="text-slate-500">/</span>
                  <span className="text-slate-300">{formatTimecode(duration)}</span>
                </div>

                {activeSession.meta && (
                  <div className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[10px] font-mono text-slate-200">
                    {activeSession.meta.width}×{activeSession.meta.height} • {activeSession.meta.fps} fps •{' '}
                    {activeSession.meta.videoCodec} • {activeSession.meta.fileSize}
                  </div>
                )}
              </div>
            </div>

            {/* Transport & Mark In/Out Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/30 border border-white/10 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <motion.button
                  type="button"
                  whileTap={buttonTap}
                  onClick={() => seekTo(currentTime - 5)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-mono text-slate-200 flex items-center gap-1 cursor-pointer transition"
                  title="Retroceder 5s"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                  <span>5s</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={buttonTap}
                  onClick={() => seekTo(currentTime - stepFrameSec)}
                  className="px-2 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-mono text-slate-300 cursor-pointer transition"
                  title="Fotograma anterior"
                >
                  -1f
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={buttonTap}
                  onClick={togglePlay}
                  className="w-9 h-9 rounded-full brand-btn flex items-center justify-center cursor-pointer mx-1"
                  title="Reproducir / Pausar (Espacio)"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={buttonTap}
                  onClick={() => seekTo(currentTime + stepFrameSec)}
                  className="px-2 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-mono text-slate-300 cursor-pointer transition"
                  title="Siguiente fotograma"
                >
                  +1f
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={buttonTap}
                  onClick={() => seekTo(currentTime + 5)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-mono text-slate-200 flex items-center gap-1 cursor-pointer transition"
                  title="Avanzar 5s"
                >
                  <span>5s</span>
                  <SkipForward className="w-3.5 h-3.5" />
                </motion.button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const nextStart = Math.min(currentTime, Math.max(0, activeSession.endSec - 0.2));
                    onUpdateSession(activeSession.id, { startSec: Number(nextStart.toFixed(2)) });
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-[11px] font-semibold text-sky-200 cursor-pointer transition"
                  title="Atajo: tecla I"
                >
                  [ Marcar In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextEnd = Math.max(currentTime, activeSession.startSec + 0.2);
                    onUpdateSession(activeSession.id, {
                      endSec: Number(Math.min(duration || nextEnd, nextEnd).toFixed(2))
                    });
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/30 text-[11px] font-semibold text-purple-200 cursor-pointer transition"
                  title="Atajo: tecla O"
                >
                  Marcar Out ]
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSession(activeSession.id, {
                      startSec: 0,
                      endSec: Number((duration || activeSession.endSec).toFixed(2))
                    })
                  }
                  className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-300 cursor-pointer transition"
                >
                  Todo
                </button>
                <button
                  type="button"
                  onClick={() => setLoopTrim((v) => !v)}
                  className={`p-1.5 rounded-xl border cursor-pointer transition ${
                    loopTrim
                      ? 'bg-purple-500/25 border-purple-400/50 text-purple-200'
                      : 'bg-white/[0.05] border-white/10 text-slate-400'
                  }`}
                  title="Bucle automático dentro del rango In–Out"
                >
                  <Repeat className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMuted((v) => !v)}
                  className={`p-1.5 rounded-xl border cursor-pointer transition ${
                    previewMuted || activeSession.operation === 'mute'
                      ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                      : 'bg-white/[0.05] border-white/10 text-slate-300'
                  }`}
                  title="Silenciar vista previa"
                >
                  {previewMuted || activeSession.operation === 'mute' ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* PREMIERE PRO TIMELINE (V1 Video + A1 Audio + Drag In/Out + Playhead) */}
            <div className="rounded-2xl bg-[#090C18]/90 border border-white/12 p-3.5 space-y-2.5 select-none">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex items-center gap-3 text-slate-300">
                  <span>
                    IN <strong className="text-sky-300">{formatTimecode(activeSession.startSec)}</strong>
                  </span>
                  <span>
                    OUT <strong className="text-purple-300">{formatTimecode(activeSession.endSec)}</strong>
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/35 text-purple-200 font-semibold">
                  Selección: {formatTimecode(trimDuration)}
                </span>
              </div>

              <div className="flex gap-2.5">
                {/* Etiquetas de Pista V1 / A1 */}
                <div className="w-11 shrink-0 pt-6 space-y-1.5">
                  <div className="h-9 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-[11px] font-mono font-bold text-sky-300">
                    V1
                  </div>
                  <div
                    className={`h-8 rounded-lg border flex items-center justify-center text-[11px] font-mono font-bold transition ${
                      activeSession.operation === 'mute'
                        ? 'bg-rose-500/15 border-rose-400/30 text-rose-300 line-through'
                        : 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300'
                    }`}
                  >
                    A1
                  </div>
                </div>

                {/* Área Interactiva de Regla + Clips */}
                <div
                  ref={timelineRef}
                  onPointerDown={(e) => {
                    dragModeRef.current = 'playhead';
                    handleTimelinePointerMove(e.clientX);
                  }}
                  className="relative flex-1 min-w-0 cursor-crosshair"
                >
                  {/* Regla temporal */}
                  <div className="h-6 border-b border-white/10 flex items-end justify-between text-[9px] font-mono text-slate-500 pb-1 px-0.5">
                    <span>00:00</span>
                    <span>{formatTimecode(duration * 0.25)}</span>
                    <span>{formatTimecode(duration * 0.5)}</span>
                    <span>{formatTimecode(duration * 0.75)}</span>
                    <span>{formatTimecode(duration)}</span>
                  </div>

                  {/* Contenedor de pistas */}
                  <div className="relative pt-1.5 space-y-1.5">
                    {/* Pista V1 Video */}
                    <div className="relative h-9 rounded-lg bg-white/[0.04] border border-white/10 overflow-hidden">
                      <div
                        className="absolute inset-y-0 bg-gradient-to-r from-sky-500/45 via-indigo-500/45 to-purple-500/45 border-y border-sky-300/40"
                        style={{
                          left: `${inPct}%`,
                          width: `${Math.max(1, outPct - inPct)}%`
                        }}
                      >
                        <div className="px-2 py-0.5 text-[10px] font-medium text-sky-100 truncate">
                          {activeSession.meta?.fileName || activeSession.title}
                        </div>
                      </div>
                    </div>

                    {/* Pista A1 Audio */}
                    <div className="relative h-8 rounded-lg bg-white/[0.04] border border-white/10 overflow-hidden">
                      <div
                        className={`absolute inset-y-0 flex items-end gap-[2px] px-1 py-1 transition ${
                          activeSession.operation === 'mute'
                            ? 'bg-rose-500/15 opacity-35'
                            : activeSession.operation === 'split' || activeSession.operation === 'audio_only'
                              ? 'bg-amber-500/25 border-y border-amber-300/40'
                              : 'bg-emerald-500/25 border-y border-emerald-300/35'
                        }`}
                        style={{
                          left: `${inPct}%`,
                          width: `${Math.max(1, outPct - inPct)}%`
                        }}
                      >
                        {AUDIO_WAVE_HEIGHTS.map((h, i) => (
                          <span
                            key={i}
                            className={`flex-1 rounded-full ${
                              activeSession.operation === 'mute' ? 'bg-rose-300/50' : 'bg-emerald-300/75'
                            }`}
                            style={{ height: `${h}%` }}
                          />
                        ))}
                      </div>
                      {activeSession.operation === 'mute' && (
                        <div className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-semibold text-rose-200">
                          Pista de audio eliminada (-an)
                        </div>
                      )}
                    </div>

                    {/* Sombras fuera de rango (In / Out dims) */}
                    <div
                      className="pointer-events-none absolute top-1.5 bottom-0 left-0 bg-black/55 rounded-l-lg"
                      style={{ width: `${inPct}%` }}
                    />
                    <div
                      className="pointer-events-none absolute top-1.5 bottom-0 right-0 bg-black/55 rounded-r-lg"
                      style={{ width: `${Math.max(0, 100 - outPct)}%` }}
                    />

                    {/* Manija arrastrable IN */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragModeRef.current = 'in';
                      }}
                      style={{ left: `${inPct}%` }}
                      className="absolute top-1 bottom-0 w-3 -ml-1.5 cursor-ew-resize z-10 flex items-center justify-center group"
                      title="Arrastrar inicio del corte (In)"
                    >
                      <div className="w-1 h-full bg-sky-400 group-hover:w-1.5 transition-all rounded-full shadow-[0_0_10px_#38BDF8]" />
                    </div>

                    {/* Manija arrastrable OUT */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragModeRef.current = 'out';
                      }}
                      style={{ left: `${outPct}%` }}
                      className="absolute top-1 bottom-0 w-3 -ml-1.5 cursor-ew-resize z-10 flex items-center justify-center group"
                      title="Arrastrar fin del corte (Out)"
                    >
                      <div className="w-1 h-full bg-purple-400 group-hover:w-1.5 transition-all rounded-full shadow-[0_0_10px_#C084FC]" />
                    </div>

                    {/* Playhead azul/blanco vertical */}
                    <div
                      className="pointer-events-none absolute -top-5 bottom-0 w-[2px] -ml-[1px] bg-white z-20 shadow-[0_0_10px_rgba(255,255,255,0.85)]"
                      style={{ left: `${playheadPct}%` }}
                    >
                      <div className="w-2.5 h-2.5 -ml-1 bg-white rotate-45 rounded-[2px]" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Ajuste fino numérico (Inicio / Fin en segundos) */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="flex items-center justify-between gap-2 rounded-xl bg-black/35 border border-white/10 px-3 py-1.5 text-[11px] text-slate-300">
                  <span>Inicio (seg)</span>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, activeSession.endSec - 0.1)}
                    step={0.1}
                    value={Number(activeSession.startSec.toFixed(2))}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(Number(e.target.value) || 0, activeSession.endSec - 0.1));
                      onUpdateSession(activeSession.id, { startSec: val });
                    }}
                    className="w-20 bg-transparent text-right font-mono text-white focus:outline-none"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 rounded-xl bg-black/35 border border-white/10 px-3 py-1.5 text-[11px] text-slate-300">
                  <span>Fin (seg)</span>
                  <input
                    type="number"
                    min={activeSession.startSec + 0.1}
                    max={duration || 36000}
                    step={0.1}
                    value={Number(activeSession.endSec.toFixed(2))}
                    onChange={(e) => {
                      const raw = Number(e.target.value) || 0;
                      const clamped = Math.max(
                        activeSession.startSec + 0.1,
                        Math.min(duration || raw, raw)
                      );
                      onUpdateSession(activeSession.id, { endSec: clamped });
                    }}
                    className="w-20 bg-transparent text-right font-mono text-white focus:outline-none"
                  />
                </label>
              </div>
            </div>
          </BentoCard>

          {/* ZONA DERECHA: Inspector de Operación, Formatos, Calidad, FPS y Exportación */}
          <div className="col-span-12 xl:col-span-4 space-y-4">
            <BentoCard tone="dark" className="space-y-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <Sliders className="w-4 h-4" style={{ color: 'var(--brand)' }} />
                <span>Ajustes de Exportación</span>
              </h2>

              {/* Operación */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-400">Operación</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {OPERATIONS.map((op) => {
                    const active = activeSession.operation === op.id;
                    return (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => onUpdateSession(activeSession.id, { operation: op.id })}
                        title={op.desc}
                        className={`text-left px-3 py-2 rounded-xl border text-xs transition cursor-pointer ${
                          active
                            ? 'brand-btn font-semibold'
                            : 'bg-black/30 hover:bg-white/[0.06] border-white/10 text-slate-300'
                        }`}
                      >
                        <div className="truncate">{op.label}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Formato de Video */}
              {activeSession.operation !== 'audio_only' && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-slate-400">Formato de Video</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {VIDEO_FORMATS.map((fmt) => {
                      const active = activeSession.videoFormat === fmt;
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => onUpdateSession(activeSession.id, { videoFormat: fmt })}
                          className={`py-2 rounded-full text-xs font-mono uppercase transition cursor-pointer border ${
                            active
                              ? 'brand-btn font-semibold border-transparent'
                              : 'bg-black/30 hover:bg-white/[0.08] border-white/10 text-slate-300'
                          }`}
                        >
                          {fmt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Formato de Audio (cuando separa o extrae audio) */}
              {(activeSession.operation === 'split' || activeSession.operation === 'audio_only') && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Formato Pista Audio</span>
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {AUDIO_FORMATS.map((af) => {
                      const active = activeSession.audioFormat === af;
                      return (
                        <button
                          key={af}
                          type="button"
                          onClick={() => onUpdateSession(activeSession.id, { audioFormat: af })}
                          className={`py-2 rounded-full text-xs font-mono uppercase transition cursor-pointer border ${
                            active
                              ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100 font-semibold'
                              : 'bg-black/30 hover:bg-white/[0.08] border-white/10 text-slate-300'
                          }`}
                        >
                          {af}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Calidad & Resolución */}
              {activeSession.operation !== 'audio_only' && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-slate-400">Calidad de Render</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUALITY_OPTIONS.map((q) => {
                      const active = activeSession.quality === q.id;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => onUpdateSession(activeSession.id, { quality: q.id })}
                          className={`text-left px-3 py-2 rounded-xl border transition cursor-pointer ${
                            active
                              ? 'bg-purple-500/20 border-purple-400/50 text-white'
                              : 'bg-black/30 hover:bg-white/[0.06] border-white/10 text-slate-300'
                          }`}
                        >
                          <div className="text-xs font-semibold">{q.label}</div>
                          <div className="text-[10px] text-slate-400 truncate">{q.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* FPS */}
              {activeSession.operation !== 'audio_only' && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-slate-400">Fotogramas por Segundo (FPS)</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {FPS_OPTIONS.map((f) => {
                      const active = activeSession.fps === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onUpdateSession(activeSession.id, { fps: f.id })}
                          className={`py-2 rounded-full text-[11px] font-medium transition cursor-pointer border ${
                            active
                              ? 'brand-btn font-semibold border-transparent'
                              : 'bg-black/30 hover:bg-white/[0.08] border-white/10 text-slate-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Indicador Stream Copy vs Re-encode */}
              {activeSession.operation !== 'audio_only' && (
                <div
                  className={`rounded-xl px-3 py-2 border text-[11px] flex items-center gap-2 ${
                    isStreamCopyActive
                      ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
                      : 'bg-sky-500/12 border-sky-400/25 text-sky-200'
                  }`}
                >
                  {isStreamCopyActive ? (
                    <>
                      <Zap className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                      <span>Modo Copia Directa Rust: corte instantáneo sin pérdida ni consumo de CPU.</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                      <span>Render FFmpeg nativo en perfil rápido con ajuste exacto de calidad/FPS.</span>
                    </>
                  )}
                </div>
              )}

              {/* Nombre de exportación */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-400">Nombre del Archivo Final</label>
                <input
                  type="text"
                  value={activeSession.title}
                  onChange={(e) => onUpdateSession(activeSession.id, { title: e.target.value })}
                  placeholder="Mi_Edicion_Alune"
                  className="w-full rounded-full brand-input px-4 py-2 text-xs focus:outline-none"
                />
              </div>

              <GlassButton
                material="tinted"
                size="lg"
                disabled={exporting || activeSession.loading}
                onClick={(e) => handleExport(e.currentTarget)}
                icon={exporting ? <Loader2 className="animate-spin" /> : <Scissors />}
                iconPosition="start"
                className="w-full rounded-full bg-[#A855F7] text-white font-semibold"
              >
                {activeSession.operation === 'split'
                  ? 'Separar y Exportar (Video + Audio)'
                  : activeSession.operation === 'mute'
                    ? 'Quitar Audio y Exportar'
                    : activeSession.operation === 'audio_only'
                      ? `Extraer Audio (${activeSession.audioFormat.toUpperCase()})`
                      : 'Exportar en Alune Studio'}
              </GlassButton>
            </BentoCard>

            <PlatformFolderBar
              platform="alune"
              label="Alune Studio"
              config={config}
              onConfigUpdated={onConfigUpdated}
              onNotify={onNotify}
            />
          </div>
        </>
      )}
    </motion.div>
  );
}
