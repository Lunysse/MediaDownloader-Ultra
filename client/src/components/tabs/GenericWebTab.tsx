import { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, Film, Globe, ImageDown, Music, Scissors } from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { buttonTap, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError } from '../../services/api';
import type { AppConfig, AudioFormat, GenericWebInfo } from '../../types/media';
import { PlatformFolderBar } from '../PlatformFolderBar';
import { UrlInputBar } from '../UrlInputBar';
import { AnalyzingLoader } from '../motion/AnalyzingLoader';
import { BentoCard } from '../motion/BentoCard';
import { launchDownloadDroplet } from '../motion/DownloadDropletOverlay';

interface Props {
  config: AppConfig;
  onQueueJobToAlune?: (jobId?: string, title?: string, sourcePlatform?: string) => void;
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const AUDIO_FORMATS: AudioFormat[] = ['mp3', 'm4a', 'flac', 'wav'];

export function GenericWebTab({ config, onQueueJobToAlune, onConfigUpdated, onNotify }: Props) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<GenericWebInfo | null>(null);
  const [mode, setMode] = useState<'video' | 'audio'>('video');
  const [quality, setQuality] = useState('best');
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');

  const handleAnalyze = async () => {
    setLoading(true);
    setInfo(null);
    try {
      const data = await api.inspectGeneric<GenericWebInfo>(url.trim());
      setInfo(data);
      setQuality('best');
      onNotify(`Video detectado en ${data.domain}.`, 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'No se detectó video en la URL'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (sendToAlune = false) => {
    if (!info) return;
    try {
      const targetMode = sendToAlune ? 'video' : mode;
      const res = await api.downloadGeneric({
        url: info.url,
        mode: targetMode,
        quality,
        audioFormat,
        title: info.title,
        thumbnail: info.thumbnail,
        directMediaUrl: info.directMediaUrl
      });
      if (sendToAlune && res.jobId) {
        onQueueJobToAlune?.(res.jobId, info.title, 'generic');
      }
      onNotify('Descarga web universal iniciada.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error descargando video web'), 'error');
    }
  };

  const handleSaveThumbnail = async () => {
    if (!info?.thumbnail) return;
    try {
      await api.saveRemoteImage(info.thumbnail, `${info.title} - Miniatura`, 'generic');
      onNotify('Miniatura HD guardada en tu carpeta Web Universal.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo guardar la miniatura'), 'error');
    }
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-12 gap-4"
    >
      <BentoCard tone="light" className="col-span-12 space-y-4">
        <UrlInputBar
          value={url}
          onChange={setUrl}
          onAnalyze={handleAnalyze}
          loading={loading}
          placeholder="Pega cualquier URL pública con video (MP4, HLS/M3U8, blogs)..."
        />
        <PlatformFolderBar
          platform="generic"
          label="Web Universal"
          config={config}
          onConfigUpdated={onConfigUpdated}
          onNotify={onNotify}
        />
      </BentoCard>

      {loading && <AnalyzingLoader platform="generic" />}

      {info && (
        <>
          <BentoCard tone="dark" className="col-span-12 lg:col-span-7 space-y-3">
            {info.thumbnail && (
              <img
                src={info.thumbnail}
                alt={info.title}
                className="w-full aspect-video object-cover rounded-2xl border border-white/10"
              />
            )}
            <div className="space-y-1.5">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono border"
                style={{
                  backgroundColor: 'var(--brand-soft)',
                  borderColor: 'var(--brand-border)',
                  color: 'var(--brand)'
                }}
              >
                <Globe className="w-3 h-3" />
                {info.domain}
              </span>
              <h3 className="text-base font-semibold text-white leading-snug">{info.title}</h3>
              <p className="text-xs text-slate-400">
                {info.uploader} • {info.durationFormatted}
              </p>
            </div>
          </BentoCard>

          <BentoCard tone="beige" className="col-span-12 lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <GlassTabs
                aria-label="Modo de descarga web"
                size="md"
                value={mode}
                onValueChange={setMode}
                highlightClassName="bg-[#06B6D4]"
                className="w-full"
                options={[
                  { value: 'video', label: 'Video MP4', icon: <Film /> },
                  { value: 'audio', label: 'Solo Audio', icon: <Music /> }
                ]}
              />

              {mode === 'video' ? (
                <div className="flex flex-wrap gap-1.5">
                  {(info.qualities || []).map((q) => (
                    <motion.button
                      key={q.value}
                      type="button"
                      whileTap={buttonTap}
                      onClick={() => setQuality(q.value)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                        quality === q.value
                          ? 'brand-pill-active border-transparent'
                          : 'bg-white/[0.06] text-slate-200 border-white/10 hover:bg-white/[0.12]'
                      }`}
                    >
                      {q.label}
                    </motion.button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {AUDIO_FORMATS.map((fmt) => (
                    <motion.button
                      key={fmt}
                      type="button"
                      whileTap={buttonTap}
                      onClick={() => setAudioFormat(fmt)}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold uppercase border cursor-pointer ${
                        audioFormat === fmt
                          ? 'brand-pill-active border-transparent'
                          : 'bg-white/[0.06] text-slate-200 border-white/10 hover:bg-white/[0.12]'
                      }`}
                    >
                      {fmt}
                    </motion.button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <GlassButton
                material="tinted"
                size="lg"
                onClick={(e) => {
                  launchDownloadDroplet(e.currentTarget, 'generic');
                  return handleDownload(false);
                }}
                icon={<Download />}
                iconPosition="start"
                className="w-full bg-[#06B6D4] text-[#041218] font-semibold"
              >
                Descargar {mode === 'video' ? 'Video MP4' : `Audio ${audioFormat.toUpperCase()}`}
              </GlassButton>

              {mode === 'video' && (
                <div className="rounded-2xl bg-purple-500/10 border border-purple-400/25 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-purple-200 flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                      <span>Editor Alune Studio</span>
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      Descarga e importa el video directo en Alune Studio.
                    </p>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={(e) => {
                      launchDownloadDroplet(e.currentTarget, 'generic');
                      return handleDownload(true);
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-full bg-purple-500/30 hover:bg-purple-500/45 border border-purple-400/45 text-[11px] font-semibold text-white cursor-pointer transition"
                  >
                    Enviar a Alune
                  </motion.button>
                </div>
              )}

              {info.thumbnail && (
                <GlassButton
                  material="tinted"
                  size="md"
                  onClick={handleSaveThumbnail}
                  icon={<ImageDown />}
                  iconPosition="start"
                  className="w-full bg-slate-800 text-slate-100 font-semibold"
                >
                  Guardar miniatura HD
                </GlassButton>
              )}
            </div>
          </BentoCard>
        </>
      )}
    </motion.div>
  );
}
