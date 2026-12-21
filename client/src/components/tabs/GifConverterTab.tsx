import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { FileVideo, FolderOpen, Scissors, Sparkles, Upload, X } from 'lucide-react';
import { buttonTap, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError } from '../../services/api';
import type { AppConfig } from '../../types/media';
import { PlatformFolderBar } from '../PlatformFolderBar';
import { BentoCard } from '../motion/BentoCard';
import { launchDownloadDroplet } from '../motion/DownloadDropletOverlay';

interface ExternalGifFile {
  path: string;
  name: string;
}

interface Props {
  config: AppConfig;
  externalFile?: ExternalGifFile | null;
  externalDragActive?: boolean;
  onClearExternalFile?: () => void;
  onQueueJobToAlune?: (jobId?: string, title?: string, sourcePlatform?: string) => void;
  onOpenInAlune?: (filePath: string, title?: string, sourcePlatform?: string) => void;
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function GifConverterTab({
  config,
  externalFile = null,
  externalDragActive = false,
  onClearExternalFile,
  onQueueJobToAlune,
  onOpenInAlune,
  onConfigUpdated,
  onNotify
}: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [quality, setQuality] = useState<'high' | 'medium' | 'light'>('medium');
  const [startTime, setStartTime] = useState('00:00:00');
  const [duration, setDuration] = useState(10);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (externalFile) {
      setFile(null);
    }
  }, [externalFile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!externalFile && !file && !videoUrl.trim()) {
      onNotify('Arrastra un video, selecciona un archivo local o ingresa una URL.', 'error');
      return;
    }

    const formData = new FormData();
    if (externalFile) {
      formData.append('localFilePath', externalFile.path);
    } else if (file) {
      formData.append('videoFile', file);
    }
    if (videoUrl.trim()) formData.append('videoUrl', videoUrl.trim());
    formData.append('quality', quality);
    formData.append('startTime', startTime);
    formData.append('duration', String(duration));

    setSubmitting(true);
    const submitBtn = e.currentTarget.querySelector<HTMLElement>('button[type="submit"]');
    launchDownloadDroplet(submitBtn, 'gif');
    try {
      await api.convertVideoToGif(formData);
      onNotify('Conversión a GIF iniciada con paleta Lanczos.', 'success');
      setFile(null);
      onClearExternalFile?.();
    } catch (err) {
      onNotify(formatApiError(err, 'Error convirtiendo a GIF'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendUrlToAlune = async (triggerEl?: HTMLElement | null) => {
    const cleanUrl = videoUrl.trim();
    if (!cleanUrl) {
      onNotify('Pega una URL de video arriba para enviarla a Alune Studio.', 'info');
      return;
    }
    setSubmitting(true);
    launchDownloadDroplet(triggerEl ?? null, 'gif');
    try {
      const res = await api.downloadGeneric({
        url: cleanUrl,
        mode: 'video',
        quality: 'best',
        audioFormat: 'mp3',
        title: 'Clip para Alune Studio'
      });
      if (res.jobId) {
        onQueueJobToAlune?.(res.jobId, 'Clip desde GIF Studio', 'gif');
      }
      onNotify('Descargando video para abrirlo en Alune Studio...', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo enviar la URL a Alune Studio'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenLocalInAlune = async () => {
    if (externalFile) {
      onOpenInAlune?.(externalFile.path, externalFile.name.replace(/\.[^.]+$/, ''), 'gif');
      return;
    }
    try {
      const picked = await api.pickVideoFile();
      if (picked.selected) {
        onOpenInAlune?.(picked.selected, undefined, 'gif');
      }
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir el selector de video'), 'error');
    }
  };

  return (
    <motion.form
      onSubmit={handleSubmit}
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-12 gap-4"
    >
      <BentoCard tone="light" className="col-span-12 lg:col-span-7 space-y-4">
        <div
          data-internal-drop-target="gif"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped) {
              onClearExternalFile?.();
              setFile(dropped);
            }
          }}
          className={`rounded-2xl transition ${
            externalDragActive
              ? 'ring-2 ring-amber-400 bg-amber-500/15'
              : 'data-[internal-drag-over=true]:ring-2 data-[internal-drag-over=true]:ring-amber-400 data-[internal-drag-over=true]:bg-amber-500/15'
          }`}
        >
          <label className="block border-2 border-dashed border-white/15 hover:border-amber-400/60 rounded-2xl p-7 text-center cursor-pointer transition bg-black/30">
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                onClearExternalFile?.();
                setFile(e.target.files?.[0] || null);
              }}
            />
            {externalFile ? (
              <div className="flex flex-col items-center gap-2 text-amber-300">
                <span
                  className="w-12 h-12 rounded-full border flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--brand-soft)',
                    borderColor: 'var(--brand-border)',
                    color: 'var(--brand)'
                  }}
                >
                  <FileVideo className="w-6 h-6" />
                </span>
                <span className="text-sm font-semibold text-white">{externalFile.name}</span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-emerald-300">
                    Lectura directa desde disco (0 MB RAM extra)
                  </span>
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      onClearExternalFile?.();
                    }}
                    className="w-5 h-5 rounded-full bg-white/10 hover:bg-rose-500/30 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                    title="Quitar archivo"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ) : file ? (
              <div className="flex flex-col items-center gap-2 text-amber-300">
                <span
                  className="w-12 h-12 rounded-full border flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--brand-soft)',
                    borderColor: 'var(--brand-border)',
                    color: 'var(--brand)'
                  }}
                >
                  <FileVideo className="w-6 h-6" />
                </span>
                <span className="text-sm font-semibold text-white">{file.name}</span>
                <span className="text-xs font-mono text-slate-400">
                  {(file.size / (1024 * 1024)).toFixed(2)} MB
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 text-slate-400">
                <span
                  className="w-12 h-12 rounded-full border flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--brand-soft)',
                    borderColor: 'var(--brand-border)',
                    color: 'var(--brand)'
                  }}
                >
                  <Upload className="w-5 h-5" />
                </span>
                <span className="text-sm font-semibold text-white">
                  Arrastra un video aquí (desde Windows o Descargas) o haz clic
                </span>
                <span className="text-xs">MP4, MOV, WebM, MKV, AVI</span>
              </div>
            )}
          </label>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-400">O pega una URL directa de video:</label>
          <input
            type="text"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-full brand-input px-4 py-3 text-sm placeholder-slate-500 focus:outline-none"
          />
        </div>
      </BentoCard>

      <BentoCard tone="beige" className="col-span-12 lg:col-span-5 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Ajustes FFmpeg Lanczos
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Inicio (HH:MM:SS)</label>
              <input
                type="text"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-2xl brand-input px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Duración (1–60 s)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-full rounded-2xl brand-input px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] text-slate-400">Calidad / Peso</label>
            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value as 'high' | 'medium' | 'light')}
              className="w-full rounded-2xl brand-input px-3 py-2.5 text-xs font-medium"
            >
              <option value="high">Alta (600px @ 20fps)</option>
              <option value="medium">Equilibrada (480px @ 15fps)</option>
              <option value="light">Ligera (320px @ 12fps)</option>
            </select>
          </div>
        </div>

        <motion.button
          type="submit"
          whileHover={{ scale: 1.015 }}
          whileTap={buttonTap}
          disabled={submitting}
          className="w-full py-3.5 rounded-full brand-btn disabled:opacity-50 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          <span>{submitting ? 'Procesando...' : 'Generar GIF Animado'}</span>
        </motion.button>

        <div className="rounded-2xl bg-purple-500/10 border border-purple-400/25 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-200">
            <Scissors className="w-3.5 h-3.5 text-purple-300" />
            <span>Editor Alune Studio</span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Prefieres recortar, quitar audio o ajustar FPS antes de exportar? Ábrelo en una nueva sesión de Alune.
          </p>
          <div className="flex flex-wrap gap-2">
            <motion.button
              type="button"
              whileTap={buttonTap}
              disabled={submitting || !videoUrl.trim()}
              onClick={(e) => handleSendUrlToAlune(e.currentTarget)}
              className="flex-1 px-3 py-2 rounded-full bg-purple-500/30 hover:bg-purple-500/45 disabled:opacity-45 border border-purple-400/45 text-[11px] font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Scissors className="w-3 h-3" />
              <span>Enviar URL a Alune</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={buttonTap}
              onClick={handleOpenLocalInAlune}
              className="flex-1 px-3 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-[11px] font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <FolderOpen className="w-3 h-3 text-purple-300" />
              <span>Abrir video PC</span>
            </motion.button>
          </div>
        </div>
      </BentoCard>

      <BentoCard tone="light" padding="md" className="col-span-12">
        <PlatformFolderBar
          platform="gif"
          label="Video a GIF"
          config={config}
          onConfigUpdated={onConfigUpdated}
          onNotify={onNotify}
        />
      </BentoCard>
    </motion.form>
  );
}
