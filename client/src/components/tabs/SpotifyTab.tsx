import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckSquare, Download, ImageDown, Pause, Play, Square } from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { buttonTap, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError } from '../../services/api';
import type { AppConfig, AudioFormat, SpotifyInfo, TabId } from '../../types/media';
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
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error' | 'spotify') => void;
}

const AUDIO_FORMATS: AudioFormat[] = ['mp3', 'm4a', 'flac', 'wav'];

export function SpotifyTab({
  config,
  initialUrl = '',
  onSwitchPlatform,
  onConfigUpdated,
  onNotify
}: Props) {
  const [url, setUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<SpotifyInfo | null>(null);
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const handleAnalyze = async () => {
    setLoading(true);
    setInfo(null);
    try {
      const data = await api.inspect<SpotifyInfo>(url.trim());
      setInfo(data);
      setSelected(new Set((data.tracks || []).map((_, idx) => idx)));
      onNotify(`Spotify listo: ${data.trackCount} pista(s) detectadas.`, 'spotify');
    } catch (err) {
      onNotify(formatApiError(err, 'Error consultando Spotify'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleTrack = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const toggleAll = () => {
    if (!info) return;
    if (selected.size === info.tracks.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(info.tracks.map((_, idx) => idx)));
    }
  };

  const togglePreview = (previewUrl?: string | null) => {
    if (!previewUrl) return;
    if (!audioRef.current) audioRef.current = new Audio();
    if (playingUrl === previewUrl) {
      audioRef.current.pause();
      setPlayingUrl(null);
      return;
    }
    audioRef.current.src = previewUrl;
    audioRef.current.play().catch(() => {});
    audioRef.current.onended = () => setPlayingUrl(null);
    setPlayingUrl(previewUrl);
  };

  const handleDownload = async () => {
    if (!info) return;
    const chosen = info.tracks.filter((_, idx) => selected.has(idx));
    if (chosen.length === 0) {
      onNotify('Selecciona al menos una canción.', 'error');
      return;
    }
    try {
      const res =
        chosen.length === 1
          ? await api.downloadSpotify({ track: chosen[0], audioFormat })
          : await api.downloadSpotify({ tracks: chosen, audioFormat });
      onNotify(res.message || 'Descarga de Spotify iniciada.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error descargando Spotify'), 'error');
    }
  };

  const handleSaveCover = async () => {
    if (!info?.cover) return;
    try {
      await api.saveRemoteImage(
        info.cover,
        `${info.artist} - ${info.title} - Portada`,
        'spotify',
        info.cover
      );
      onNotify('Portada en máxima resolución guardada en tu carpeta de Spotify.', 'spotify');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo descargar la portada'), 'error');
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
          currentTab="spotify"
          onSwitchPlatform={onSwitchPlatform}
          placeholder="Pega un enlace de Spotify (track, album o playlist)..."
        />
        <PlatformFolderBar
          platform="spotify"
          label="Spotify"
          config={config}
          onConfigUpdated={onConfigUpdated}
          onNotify={onNotify}
        />
      </BentoCard>

      {loading && <AnalyzingLoader platform="spotify" />}

      {info && (
        <>
          <BentoCard tone="dark" className="col-span-12 lg:col-span-7 flex flex-col sm:flex-row gap-4 items-center sm:items-start">
            {info.cover && (
              <img
                src={info.cover}
                alt={info.title}
                className="w-28 h-28 rounded-2xl object-cover border border-white/15 shadow-lg shrink-0"
              />
            )}
            <div className="flex-1 text-center sm:text-left space-y-2 min-w-0">
              <span
                className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase border"
                style={{
                  backgroundColor: 'var(--brand-soft)',
                  borderColor: 'var(--brand-border)',
                  color: 'var(--brand)'
                }}
              >
                {info.type} • {info.trackCount} pistas
              </span>
              <h3 className="text-lg font-semibold text-white leading-snug">{info.title}</h3>
              <p className="text-xs text-slate-400">{info.artist}</p>

              <div className="flex justify-center sm:justify-start pt-1">
                <GlassTabs
                  aria-label="Formato de audio Spotify"
                  size="sm"
                  value={audioFormat}
                  onValueChange={setAudioFormat}
                  highlightClassName="bg-[#1ED760]"
                  options={AUDIO_FORMATS.map((fmt) => ({
                    value: fmt,
                    label: fmt.toUpperCase()
                  }))}
                />
              </div>
            </div>
          </BentoCard>

          <BentoCard tone="mint" className="col-span-12 lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Pistas seleccionadas
                </p>
                <p className="text-4xl font-semibold text-white mt-1 tracking-tight">
                  <RollingNumber value={selected.size} />
                  <span className="text-base font-normal text-slate-400 ml-1">
                    / {info.tracks.length}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={toggleAll}
                className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white transition cursor-pointer"
              >
                {selected.size === info.tracks.length ? 'Ninguna' : 'Todas'}
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              <GlassButton
                material="tinted"
                size="lg"
                onClick={(e) => {
                  if (selected.size > 0) {
                    launchDownloadDroplet(e.currentTarget, 'spotify');
                  }
                  return handleDownload();
                }}
                icon={<Download />}
                iconPosition="start"
                className="w-full bg-[#1ED760] text-[#04120B] font-semibold"
              >
                Descargar {selected.size} {selected.size === 1 ? 'pista' : 'pistas'} ({audioFormat.toUpperCase()})
              </GlassButton>

              {info.cover && (
                <GlassButton
                  material="tinted"
                  size="md"
                  onClick={handleSaveCover}
                  icon={<ImageDown />}
                  iconPosition="start"
                  className="w-full bg-slate-800 text-slate-100 font-semibold"
                >
                  Descargar portada HD (Máx. resolución)
                </GlassButton>
              )}
            </div>
          </BentoCard>

          <BentoCard tone="light" className="col-span-12 space-y-2">
            <div className="max-h-72 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
              {info.tracks.map((track, idx) => {
                const isChecked = selected.has(idx);
                return (
                  <div
                    key={`${track.name}-${idx}`}
                    className={`rounded-2xl px-3.5 py-2.5 flex items-center gap-3 border transition ${
                      isChecked
                        ? 'bg-white/[0.06] border-white/15'
                        : 'bg-black/25 border-white/[0.06] opacity-60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleTrack(idx)}
                      className="cursor-pointer"
                      style={{ color: isChecked ? 'var(--brand)' : '#64748B' }}
                    >
                      {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{track.name}</p>
                      <p className="text-[11px] text-slate-400 truncate">{track.artist}</p>
                    </div>
                    {track.durationFormatted && (
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {track.durationFormatted}
                      </span>
                    )}
                    {track.previewUrl && (
                      <motion.button
                        type="button"
                        whileTap={buttonTap}
                        onClick={() => togglePreview(track.previewUrl)}
                        className="w-8 h-8 rounded-full brand-btn flex items-center justify-center cursor-pointer"
                        title="Vista previa 30s"
                      >
                        {playingUrl === track.previewUrl ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </motion.button>
                    )}
                  </div>
                );
              })}
            </div>
          </BentoCard>
        </>
      )}
    </motion.div>
  );
}
