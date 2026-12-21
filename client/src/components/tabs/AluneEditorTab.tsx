import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Clapperboard,
  Film,
  FolderOpen,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Music,
  PanelRight,
  Pause,
  Play,
  Plus,
  Repeat,
  Scissors,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Unlink,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap
} from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass';
import { buttonTap, motionTokens } from '../../design/motionTokens';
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
  fullscreenStudio: boolean;
  externalDragActive?: boolean;
  onToggleFullscreenStudio: () => void;
  onExitStudio: () => void;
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
  { id: 'audio_only', label: 'Solo Audio (320k)', desc: 'Extrae la pista de audio recortada' },
  { id: 'gif', label: 'Exportar a GIF', desc: 'Convierte la selección del timeline a GIF' }
];

const VIDEO_FORMATS: AluneVideoFormat[] = ['mp4', 'mkv', 'mov', 'webm', 'avi'];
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
  fullscreenStudio,
  externalDragActive = false,
  onToggleFullscreenStudio,
  onExitStudio,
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

  // Libera explícitamente buffers de video al cambiar sesión o cerrar el editor (reduce RAM WebView2)
  useEffect(() => {
    const el = videoRef.current;
    return () => {
      if (el) {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {
          // Ignorar errores de limpieza en desmontaje
        }
      }
    };
  }, [activeSession?.id]);

  useEffect(() => {
    setIsPlaying(false);
    const start = activeSession?.startSec ?? 0;
    setCurrentTime(start);
    if (videoRef.current) {
      try {
        videoRef.current.currentTime = start;
      } catch {
        // Ignora hasta cargar metadata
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

  // Atajos estilo Premiere Pro: Espacio = Play/Pause, I = In, O = Out, M = Mute A1, Flechas = -1/+1s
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
        const nextStart = Math.min(currentTime, Math.max(0, activeSession.endSec - 0.2));
        onUpdateSession(activeSession.id, { startSec: Number(nextStart.toFixed(2)) });
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        const nextEnd = Math.max(currentTime, activeSession.startSec + 0.2);
        onUpdateSession(activeSession.id, {
          endSec: Number(Math.min(duration || nextEnd, nextEnd).toFixed(2))
        });
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        onUpdateSession(activeSession.id, {
          operation: activeSession.operation === 'mute' ? 'trim' : 'mute'
        });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(currentTime - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentTime + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSession, currentTime, duration, onUpdateSession, seekTo, togglePlay]);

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

  const runDirectAction = async (
    opOverride?: AluneOperation,
    triggerEl?: HTMLElement | null
  ) => {
    if (!activeSession || exporting) return;
    const op = opOverride ?? activeSession.operation;

    if (activeSession.endSec <= activeSession.startSec + 0.05) {
      onNotify('Ajusta un rango válido: el punto Fin debe ser mayor a Inicio.', 'error');
      return;
    }
    if (
      (op === 'split' || op === 'audio_only') &&
      activeSession.meta &&
      !activeSession.meta.hasAudio
    ) {
      onNotify('Este video no contiene pista de audio para extraer.', 'error');
      return;
    }

    if (opOverride && opOverride !== activeSession.operation) {
      onUpdateSession(activeSession.id, { operation: opOverride });
    }

    setExporting(true);
    if (!fullscreenStudio) {
      launchDownloadDroplet(triggerEl ?? null, 'alune');
    }

    try {
      const res = await api.aluneExport({
        inputPath: activeSession.filePath,
        title: activeSession.title.trim() || 'Alune_Edit',
        operation: op,
        videoFormat: activeSession.videoFormat,
        audioFormat: activeSession.audioFormat,
        quality: activeSession.quality,
        fps: activeSession.fps,
        startSec: activeSession.startSec,
        endSec: activeSession.endSec
      });
      onNotify(res.message || 'Procesando en Alune Studio...', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error procesando en Alune Studio'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const isStreamCopyActive = useMemo(() => {
    if (!activeSession) return false;
    const ext = activeSession.filePath.split('.').pop()?.toLowerCase() || 'mp4';
    return (
      activeSession.operation !== 'audio_only' &&
      activeSession.operation !== 'gif' &&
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
      data-internal-drop-target="alune"
      initial={{ opacity: 0, scale: 0.96, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={motionTokens.spring}
      className={`grid grid-cols-12 gap-3.5 rounded-3xl transition ${
        fullscreenStudio ? 'min-h-[calc(100vh-5.2rem)] content-start' : ''
      } ${
        externalDragActive
          ? 'ring-2 ring-purple-400/80 bg-purple-500/10'
          : 'data-[internal-drag-over=true]:ring-2 data-[internal-drag-over=true]:ring-purple-400 data-[internal-drag-over=true]:bg-purple-500/10'
      }`}
    >
      {/* Barra superior estilo Premiere Pro Studio (Sesiones + Pantalla completa + Volver) */}
      <BentoCard tone="dark" padding="sm" className="col-span-12 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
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
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
                  Alune Studio · NLE Nativo Rust
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-purple-500/20 text-purple-200 border border-purple-400/35">
                  {sessions.length} {sessions.length === 1 ? 'sesión' : 'sesiones'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Arrastra videos desde Windows o Descargas directo aquí • Atajos: Espacio, I, O, M
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              whileTap={buttonTap}
              onClick={handlePickLocalVideo}
              disabled={pickingFile}
              className="px-3.5 py-1.5 rounded-full brand-btn text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {pickingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Abrir video</span>
            </motion.button>

            {editableHistoryVideos.length > 0 && (
              <motion.button
                type="button"
                whileTap={buttonTap}
                onClick={() => setShowHistoryPicker((v) => !v)}
                className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer transition"
              >
                <History className="w-3.5 h-3.5 text-purple-300" />
                <span>Historial ({editableHistoryVideos.length})</span>
              </motion.button>
            )}

            <motion.button
              type="button"
              whileTap={buttonTap}
              onClick={onToggleFullscreenStudio}
              className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer transition"
              title={fullscreenStudio ? 'Mostrar panel lateral de descargas' : 'Expandir editor a pantalla completa'}
            >
              {fullscreenStudio ? (
                <>
                  <PanelRight className="w-3.5 h-3.5 text-sky-300" />
                  <Minimize2 className="w-3 h-3 text-slate-400" />
                  <span className="hidden sm:inline">Mostrar Panel</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-purple-300" />
                  <span className="hidden sm:inline">Pantalla Completa</span>
                </>
              )}
            </motion.button>

            <motion.button
              type="button"
              whileTap={buttonTap}
              onClick={onExitStudio}
              className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer transition"
              title="Volver a Descargas"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Descargas</span>
            </motion.button>
          </div>
        </div>

        {/* Pestañas de sesiones */}
        {sessions.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 custom-scrollbar">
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
                  <span className="max-w-[180px] truncate font-medium">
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
          <div className="rounded-2xl bg-black/45 border border-white/10 p-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-48 overflow-y-auto custom-scrollbar">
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
        /* Empty Studio Dropzone Card */
        <BentoCard
          tone="light"
          className="col-span-12 py-14 px-6 flex flex-col items-center text-center space-y-5 border-2 border-dashed border-purple-400/25"
        >
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-purple-500/25 via-indigo-500/20 to-sky-500/25 border border-purple-400/35 flex items-center justify-center shadow-[0_0_32px_rgba(168,85,247,0.28)]">
            <Upload className="w-7 h-7 text-purple-200" />
          </div>
          <div className="max-w-xl space-y-2">
            <h3 className="text-lg font-semibold text-white">
              Arrastra un video desde Windows o desde Descargas
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Suelta cualquier video (<span className="font-mono text-purple-200">MP4, MKV, MOV, WebM, AVI</span>)
              en esta pantalla o usa{' '}
              <span className="text-purple-300 font-semibold">«Enviar a Alune»</span> al descargar para abrir sesiones
              independientes con recorte sin pérdida, mute instantáneo, separación de pistas, audio 320 kbps y GIF.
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
          {/* ZONA IZQUIERDA (NLE Monitor + Timeline Directo estilo Premiere Pro) */}
          <BentoCard
            tone="light"
            padding="sm"
            className={`col-span-12 ${fullscreenStudio ? 'xl:col-span-9' : 'xl:col-span-8'} space-y-3`}
          >
            {/* Program Monitor */}
            <div
              className={`relative rounded-2xl overflow-hidden bg-[#060812] border border-white/15 flex items-center justify-center shadow-[inset_0_0_40px_rgba(0,0,0,0.65)] ${
                fullscreenStudio ? 'h-[42vh] min-h-[260px] max-h-[480px]' : 'aspect-video'
              }`}
            >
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
                <div className="px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[11px] font-mono text-purple-200 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-purple-400" />
                  <span>{formatTimecode(currentTime)}</span>
                  <span className="text-slate-500">/</span>
                  <span className="text-slate-300">{formatTimecode(duration)}</span>
                </div>

                {activeSession.meta && (
                  <div className="px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[10px] font-mono text-slate-200">
                    {activeSession.meta.width}×{activeSession.meta.height} • {activeSession.meta.fps} fps •{' '}
                    {activeSession.meta.videoCodec} • {activeSession.meta.fileSize}
                  </div>
                )}
              </div>
            </div>

            {/* Transport + Acciones Directas NLE (1 clic sobre el tramo actual sin configurar) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/35 border border-white/10 px-3 py-2">
              <div className="flex items-center gap-1">
                <motion.button
                  type="button"
                  whileTap={buttonTap}
                  onClick={() => seekTo(currentTime - 5)}
                  className="px-2 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-mono text-slate-200 flex items-center gap-1 cursor-pointer transition"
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
                  className="px-2 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-mono text-slate-200 flex items-center gap-1 cursor-pointer transition"
                  title="Avanzar 5s"
                >
                  <span>5s</span>
                  <SkipForward className="w-3.5 h-3.5" />
                </motion.button>
              </div>

              {/* Acciones directas inmediatas sobre el timeline */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={exporting || activeSession.loading}
                  onClick={(e) => void runDirectAction('trim', e.currentTarget)}
                  className="px-2.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/35 text-[11px] font-semibold text-sky-100 flex items-center gap-1 cursor-pointer transition disabled:opacity-45"
                  title="Recortar e inmediatamente guardar el tramo In–Out"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Cortar Ya</span>
                </button>
                <button
                  type="button"
                  disabled={exporting || activeSession.loading}
                  onClick={(e) => void runDirectAction('mute', e.currentTarget)}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/35 text-[11px] font-semibold text-rose-100 flex items-center gap-1 cursor-pointer transition disabled:opacity-45"
                  title="Quitar audio del video y guardarlo al instante"
                >
                  <VolumeX className="w-3 h-3" />
                  <span>Quitar Audio Ya</span>
                </button>
                <button
                  type="button"
                  disabled={exporting || activeSession.loading}
                  onClick={(e) => void runDirectAction('split', e.currentTarget)}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/35 text-[11px] font-semibold text-amber-100 flex items-center gap-1 cursor-pointer transition disabled:opacity-45"
                  title="Separar inmediatamente en Video mudo + Pista de Audio"
                >
                  <Unlink className="w-3 h-3" />
                  <span>Separar Ya</span>
                </button>
                <button
                  type="button"
                  disabled={exporting || activeSession.loading}
                  onClick={(e) => void runDirectAction('gif', e.currentTarget)}
                  className="px-2.5 py-1.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/35 text-[11px] font-semibold text-purple-100 flex items-center gap-1 cursor-pointer transition disabled:opacity-45"
                  title="Convertir tramo seleccionado a GIF animado al instante"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>GIF Ya</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const nextStart = Math.min(currentTime, Math.max(0, activeSession.endSec - 0.2));
                    onUpdateSession(activeSession.id, { startSec: Number(nextStart.toFixed(2)) });
                  }}
                  className="px-2 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-[11px] font-semibold text-sky-200 cursor-pointer transition"
                  title="Atajo: tecla I"
                >
                  [ In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextEnd = Math.max(currentTime, activeSession.startSec + 0.2);
                    onUpdateSession(activeSession.id, {
                      endSec: Number(Math.min(duration || nextEnd, nextEnd).toFixed(2))
                    });
                  }}
                  className="px-2 py-1.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/30 text-[11px] font-semibold text-purple-200 cursor-pointer transition"
                  title="Atajo: tecla O"
                >
                  Out ]
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSession(activeSession.id, {
                      startSec: 0,
                      endSec: Number((duration || activeSession.endSec).toFixed(2))
                    })
                  }
                  className="px-2 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-300 cursor-pointer transition"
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

            {/* PREMIERE PRO TIMELINE (V1 Video + A1 Audio clicable para Mute + Drag In/Out + Playhead) */}
            <div className="rounded-2xl bg-[#090C18]/90 border border-white/12 p-3 space-y-2 select-none">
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
                {/* Etiquetas de Pista V1 / A1 (clic en A1 alterna Mudo M directamente) */}
                <div className="w-12 shrink-0 pt-6 space-y-1.5">
                  <div className="h-9 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-[11px] font-mono font-bold text-sky-300">
                    V1
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSession(activeSession.id, {
                        operation: activeSession.operation === 'mute' ? 'trim' : 'mute'
                      })
                    }
                    title="Clic para silenciar / restaurar pista A1 (tecla M)"
                    className={`w-full h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-mono font-bold transition cursor-pointer ${
                      activeSession.operation === 'mute'
                        ? 'bg-rose-500/25 border-rose-400/50 text-rose-200 line-through'
                        : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/30 text-emerald-300'
                    }`}
                  >
                    <span>A1</span>
                  </button>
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
                          Pista A1 silenciada en exportación (-an) • Pulsa A1 o tecla M para restaurar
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

                    {/* Playhead */}
                    <div
                      className="pointer-events-none absolute -top-5 bottom-0 w-[2px] -ml-[1px] bg-white z-20 shadow-[0_0_10px_rgba(255,255,255,0.85)]"
                      style={{ left: `${playheadPct}%` }}
                    >
                      <div className="w-2.5 h-2.5 -ml-1 bg-white rotate-45 rounded-[2px]" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Ajuste fino numérico */}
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

          {/* ZONA DERECHA: Inspector completo de Operación, Todos los Formatos, Calidad, FPS y Carpeta */}
          <div className={`col-span-12 ${fullscreenStudio ? 'xl:col-span-3' : 'xl:col-span-4'} space-y-3.5`}>
            <BentoCard tone="dark" padding="sm" className="space-y-3.5">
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
                        className={`text-left px-2.5 py-2 rounded-xl border text-[11px] transition cursor-pointer ${
                          op.id === 'gif' ? 'col-span-2' : ''
                        } ${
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

              {/* Formato de Video (todos los contenedores de la app: MP4, MKV, MOV, WEBM, AVI) */}
              {activeSession.operation !== 'audio_only' && activeSession.operation !== 'gif' && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-slate-400">Formato de Video</label>
                  <div className="grid grid-cols-5 gap-1">
                    {VIDEO_FORMATS.map((fmt) => {
                      const active = activeSession.videoFormat === fmt;
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => onUpdateSession(activeSession.id, { videoFormat: fmt })}
                          className={`py-1.5 rounded-full text-[11px] font-mono uppercase transition cursor-pointer border ${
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

              {/* Formato de Audio (320 kbps CBR en MP3/M4A + Lossless FLAC/WAV) */}
              {(activeSession.operation === 'split' || activeSession.operation === 'audio_only') && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Formato Pista Audio (320 kbps / Lossless)</span>
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {AUDIO_FORMATS.map((af) => {
                      const active = activeSession.audioFormat === af;
                      return (
                        <button
                          key={af}
                          type="button"
                          onClick={() => onUpdateSession(activeSession.id, { audioFormat: af })}
                          className={`py-1.5 rounded-full text-[11px] font-mono uppercase transition cursor-pointer border ${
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
                          className={`text-left px-2.5 py-1.5 rounded-xl border transition cursor-pointer ${
                            active
                              ? 'bg-purple-500/20 border-purple-400/50 text-white'
                              : 'bg-black/30 hover:bg-white/[0.06] border-white/10 text-slate-300'
                          }`}
                        >
                          <div className="text-[11px] font-semibold">{q.label}</div>
                          <div className="text-[9.5px] text-slate-400 truncate">{q.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* FPS */}
              {activeSession.operation !== 'audio_only' && activeSession.operation !== 'gif' && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-slate-400">FPS</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {FPS_OPTIONS.map((f) => {
                      const active = activeSession.fps === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onUpdateSession(activeSession.id, { fps: f.id })}
                          className={`py-1.5 rounded-full text-[11px] font-medium transition cursor-pointer border ${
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
              {activeSession.operation !== 'audio_only' && activeSession.operation !== 'gif' && (
                <div
                  className={`rounded-xl px-3 py-2 border text-[10.5px] flex items-center gap-2 ${
                    isStreamCopyActive
                      ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
                      : 'bg-sky-500/12 border-sky-400/25 text-sky-200'
                  }`}
                >
                  {isStreamCopyActive ? (
                    <>
                      <Zap className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                      <span>Copia Directa Rust (-c copy): recorte instantáneo sin pérdida ni CPU.</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                      <span>Render FFmpeg nativo optimizado con audio 320 kbps y FPS exactos.</span>
                    </>
                  )}
                </div>
              )}

              {/* Nombre */}
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-400">Nombre del Archivo Final</label>
                <input
                  type="text"
                  value={activeSession.title}
                  onChange={(e) => onUpdateSession(activeSession.id, { title: e.target.value })}
                  placeholder="Mi_Edicion_Alune"
                  className="w-full rounded-full brand-input px-3.5 py-2 text-xs focus:outline-none"
                />
              </div>

              <GlassButton
                material="tinted"
                size="lg"
                disabled={exporting || activeSession.loading}
                onClick={(e) => void runDirectAction(undefined, e.currentTarget)}
                icon={exporting ? <Loader2 className="animate-spin" /> : <Scissors />}
                iconPosition="start"
                className="w-full rounded-full bg-[#A855F7] text-white font-semibold"
              >
                {activeSession.operation === 'split'
                  ? 'Separar y Exportar (Video + Audio)'
                  : activeSession.operation === 'mute'
                    ? 'Quitar Audio y Exportar'
                    : activeSession.operation === 'audio_only'
                      ? `Extraer Audio (${activeSession.audioFormat.toUpperCase()} 320k)`
                      : activeSession.operation === 'gif'
                        ? 'Exportar Selección como GIF'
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
