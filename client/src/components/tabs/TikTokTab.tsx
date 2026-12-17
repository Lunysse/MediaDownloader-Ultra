import { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, Film, ImageDown, Music, Scissors, Sparkles } from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { buttonTap, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError } from '../../services/api';
import type { AppConfig, AudioFormat, TabId, TikTokInfo } from '../../types/media';
import { PlatformFolderBar } from '../PlatformFolderBar';
import { UrlInputBar } from '../UrlInputBar';
import { AnalyzingLoader } from '../motion/AnalyzingLoader';
import { BentoCard } from '../motion/BentoCard';
import { launchDownloadDroplet } from '../motion/DownloadDropletOverlay';
import { RollingNumber } from '../motion/RollingNumber';

interface Props {
  config: AppConfig;
  initialUrl?: string;
  onSwitchPlatform?: (tab: TabId, url: string) => void;
  onQueueJobToAlune?: (jobId?: string, title?: string, sourcePlatform?: string) => void;
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const AUDIO_FORMATS: AudioFormat[] = ['mp3', 'm4a', 'flac', 'wav'];

export function TikTokTab({
  config,
  initialUrl = '',
  onSwitchPlatform,
  onQueueJobToAlune,
  onConfigUpdated,
  onNotify
}: Props) {
  const [url, setUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<TikTokInfo | null>(null);
  const [mode, setMode] = useState<'video' | 'audio'>('video');
  const [quality, setQuality] = useState('best');
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');

  const handleAnalyze = async () => {
    setLoading(true);
    setInfo(null);
    try {
      const data = await api.inspect<TikTokInfo>(url.trim(), 'tiktok');
      setInfo(data);
      setQuality('best');
      onNotify('Video de TikTok detectado (sin marca de agua).', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error analizando enlace de TikTok'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (sendToAlune = false) => {
    if (!info) return;
    try {
      const targetMode = sendToAlune ? 'video' : mode;
      const res = await api.downloadTikTok({
        url: info.url,
        mode: targetMode,
        quality,
        audioFormat,
        title: info.title,
        thumbnail: info.thumbnail,
        directMediaUrl: info.directMediaUrl
      });
      if (sendToAlune && res.jobId) {
        onQueueJobToAlune?.(res.jobId, info.title, 'tiktok');
      }
      onNotify(`Descarga de TikTok iniciada: ${info.title}`, 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error descargando TikTok'), 'error');
    }
  };

  const handleSaveThumbnail = async () => {
    if (!info?.thumbnail) return;
    try {
      await api.saveRemoteImage(info.thumbnail, `${info.title} - Miniatura`, 'tiktok');
      onNotify('Miniatura HD guardada en tu carpeta de TikTok.', 'success');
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
          currentTab="tiktok"
          onSwitchPlatform={onSwitchPlatform}
          placeholder="Pega un enlace de TikTok (tiktok.com/@.../video/... o vm.tiktok.com/...)..."
        />
        <PlatformFolderBar
          platform="tiktok"
          label="TikTok"
          config={config}
          onConfigUpdated={onConfigUpdated}
          onNotify={onNotify}
        />
      </BentoCard>

      {loading && <AnalyzingLoader platform="tiktok" />}

      {info && (
        <>
          <BentoCard tone="dark" className="col-span-12 md:col-span-5 flex flex-col gap-3">
            {info.thumbnail && (
              <img
                src={info.thumbnail}
                alt={info.title}
                className="w-full h-64 object-cover rounded-2xl border border-white/10"
              />
            )}
            <div className="flex items-center justify-between gap-2">
              <span
                className="px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold border inline-flex items-center gap-1"
                style={{
                  backgroundColor: 'var(--brand-soft)',
                  borderColor: 'var(--brand-border)',
                  color: 'var(--brand-2)'
                }}
              >
                <Sparkles className="w-3 h-3" />
                SIN MARCA DE AGUA
              </span>
              {info.viewCount ? (
                <span className="text-[11px] font-mono text-slate-300">
                  <RollingNumber value={info.viewCount} suffix=" vistas" />
                </span>
              ) : null}
            </div>
          </BentoCard>

          <BentoCard tone="sky" className="col-span-12 md:col-span-7 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-semibold text-white leading-snug">{info.title}</h3>
                <p className="text-xs text-slate-400 mt-1">
                  {info.uploader} {info.uploaderHandle} • {info.durationFormatted || 'Video HD'}
                </p>
              </div>

              <GlassTabs
                aria-label="Modo de descarga TikTok"
                size="md"
                value={mode}
                onValueChange={setMode}
                highlightClassName="bg-[#FF0050]"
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
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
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
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold uppercase border transition cursor-pointer ${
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
                  launchDownloadDroplet(e.currentTarget, 'tiktok');
                  return handleDownload(false);
                }}
                icon={<Download />}
                iconPosition="start"
                className="w-full bg-[#FF0050] text-white font-semibold"
              >
                Descargar TikTok ({mode === 'video' ? 'MP4 Limpio' : audioFormat.toUpperCase()})
              </GlassButton>

              {mode === 'video' && (
                <div className="rounded-2xl bg-purple-500/10 border border-purple-400/25 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-purple-200 flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                      <span>Editor Alune Studio</span>
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      Importa este TikTok en una nueva sesión al finalizar.
                    </p>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={(e) => {
                      launchDownloadDroplet(e.currentTarget, 'tiktok');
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
