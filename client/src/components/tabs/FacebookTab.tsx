import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Cookie,
  Download,
  Film,
  ImageDown,
  KeyRound,
  LogOut,
  Music,
  Scissors,
  ShieldCheck,
  Sparkles,
  UserCheck
} from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { buttonTap, interactiveCardHover, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError } from '../../services/api';
import type {
  AppConfig,
  AudioFormat,
  FacebookInfo,
  FacebookMediaItem,
  FacebookSession,
  TabId
} from '../../types/media';
import { PlatformFolderBar } from '../PlatformFolderBar';
import { UrlInputBar } from '../UrlInputBar';
import { EyeIcon, EyeOffIcon } from '../icons/PlatformIcons';
import { AnalyzingLoader } from '../motion/AnalyzingLoader';
import { BentoCard } from '../motion/BentoCard';
import { launchDownloadDroplet } from '../motion/DownloadDropletOverlay';

interface Props {
  config: AppConfig;
  initialUrl?: string;
  onSwitchPlatform?: (tab: TabId, url: string) => void;
  onQueueJobToAlune?: (jobId?: string, title?: string, sourcePlatform?: string) => void;
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const AUDIO_FORMATS: AudioFormat[] = ['mp3', 'm4a', 'flac', 'wav'];

export function FacebookTab({
  config,
  initialUrl = '',
  onSwitchPlatform,
  onQueueJobToAlune,
  onConfigUpdated,
  onNotify
}: Props) {
  const [url, setUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<FacebookInfo | null>(null);
  const [mode, setMode] = useState<'video' | 'audio'>('video');
  const [quality, setQuality] = useState('best');
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');

  const [session, setSession] = useState<FacebookSession>({ active: false });
  const [revealSession, setRevealSession] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [cUserInput, setCUserInput] = useState('');
  const [xsInput, setXsInput] = useState('');
  const [savingCookie, setSavingCookie] = useState(false);

  const refreshAuth = async () => {
    try {
      const s = await api.getFbAuthStatus();
      setSession(s);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshAuth();
  }, []);

  const handleAnalyze = async () => {
    setLoading(true);
    setInfo(null);
    try {
      const data = await api.inspect<FacebookInfo>(url.trim(), 'facebook');
      setInfo(data);
      setQuality('best');
      setMode('video');
      onNotify(
        data.type === 'story'
          ? `Historia de Facebook lista (${data.stories?.length || 1} elemento(s)).`
          : 'Video de Facebook listo.',
        'success'
      );
    } catch (err) {
      onNotify(formatApiError(err, 'Error analizando Facebook'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCookie = async () => {
    if (!cUserInput.trim() && !xsInput.trim()) return;
    setSavingCookie(true);
    try {
      await api.saveFbCookie(cUserInput.trim(), xsInput.trim());
      setCUserInput('');
      setXsInput('');
      setShowAuth(false);
      await refreshAuth();
      onNotify('Sesión local de Facebook conectada. Ya puedes analizar Historias y videos privados.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Cookies de Facebook inválidas'), 'error');
    } finally {
      setSavingCookie(false);
    }
  };

  const handleLogout = async () => {
    await api.logoutFb();
    setSession({ active: false });
    setRevealSession(false);
    onNotify('Sesión de Facebook desconectada.', 'info');
  };

  const handleDownloadPrimary = async (sendToAlune = false) => {
    if (!info) return;
    const isImage = !sendToAlune && info.mediaType === 'image';
    const resolvedDirect = info.qualityUrls?.[quality] || info.directMediaUrl;
    try {
      const targetMode = sendToAlune ? 'video' : isImage ? 'image' : mode;
      const res = await api.downloadFacebook({
        url: info.url,
        directMediaUrl: resolvedDirect,
        mediaType: info.mediaType,
        mode: targetMode,
        quality,
        audioFormat,
        title: info.title,
        thumbnail: info.thumbnail
      });
      if (sendToAlune && res.jobId) {
        onQueueJobToAlune?.(res.jobId, info.title, 'facebook');
      }
      onNotify(
        isImage ? 'Descargando foto de Historia HD...' : 'Descarga de Facebook iniciada.',
        'success'
      );
    } catch (err) {
      onNotify(formatApiError(err, 'Error descargando Facebook'), 'error');
    }
  };

  const handleDownloadStoryItem = async (item: FacebookMediaItem) => {
    if (!info) return;
    try {
      await api.downloadFacebook({
        url: info.url,
        directMediaUrl: item.url,
        mediaType: item.type,
        mode: item.type === 'image' ? 'image' : 'video',
        quality: 'best',
        audioFormat: 'mp3',
        title: item.title || `${info.uploader}_Historia_${item.index}`,
        thumbnail: item.thumbnail || info.thumbnail
      });
      onNotify(`Descargando Historia #${item.index} (${item.type === 'image' ? 'Foto HD' : 'Video HD'})...`, 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error descargando historia'), 'error');
    }
  };

  const handleSaveThumbnail = async () => {
    if (!info?.thumbnail) return;
    try {
      await api.saveRemoteImage(info.thumbnail, `${info.title} - Miniatura`, 'facebook');
      onNotify('Miniatura HD guardada en tu carpeta de Facebook.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo guardar la miniatura'), 'error');
    }
  };

  const isImagePrimary = info?.mediaType === 'image';
  const storiesList = info?.stories || [];

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-12 gap-4"
    >
      <BentoCard tone="light" className="col-span-12 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="px-3 py-1 rounded-full text-[10px] font-mono font-semibold border"
              style={{
                backgroundColor: 'var(--brand-soft)',
                borderColor: 'var(--brand-border)',
                color: 'var(--brand)'
              }}
            >
              VIDEOS · REELS · HISTORIAS
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Cookies guardadas solo en tu PC</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {session.active ? (
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-medium">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="font-mono tracking-wider">
                  {revealSession
                    ? `Conectado (${session.userLabel || 'Facebook'})`
                    : 'Conectado (••••••••••)'}
                </span>
                <button
                  type="button"
                  onClick={() => setRevealSession((v) => !v)}
                  title={revealSession ? 'Ocultar ID de Facebook' : 'Revelar ID de Facebook'}
                  aria-label={revealSession ? 'Ocultar ID de Facebook' : 'Revelar ID de Facebook'}
                  className="ml-0.5 text-emerald-300/80 hover:text-white transition cursor-pointer"
                >
                  {revealSession ? <EyeOffIcon className="w-3.5 h-3.5" /> : <EyeIcon className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Cerrar sesión de Facebook"
                  aria-label="Cerrar sesión de Facebook"
                  className="ml-0.5 text-slate-300 hover:text-rose-300 transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <motion.button
                type="button"
                whileTap={buttonTap}
                onClick={() => setShowAuth((prev) => !prev)}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold border bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-slate-100 flex items-center gap-1.5 transition cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
                <span>Sesión Facebook (Historias / Privados)</span>
              </motion.button>
            )}
          </div>
        </div>

        <AnimatePresence>
          {showAuth && !session.active && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden"
            >
              <div className="rounded-2xl bg-black/35 border border-white/10 p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
                  <Cookie className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--brand)' }} />
                  <div>
                    <p className="font-semibold text-white">
                      Conectar cookies locales de Facebook para Historias y videos privados
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Abre <span className="text-slate-200 font-mono">facebook.com</span> con tu cuenta → pulsa{' '}
                      <span className="text-slate-200 font-mono">F12</span> → Application → Cookies → copia los valores de{' '}
                      <span className="text-slate-200 font-mono">c_user</span> y{' '}
                      <span className="text-slate-200 font-mono">xs</span> (o pega la cabecera Cookie completa).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <input
                    type="password"
                    value={cUserInput}
                    onChange={(e) => setCUserInput(e.target.value)}
                    placeholder="c_user (ej. 100012345678901)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30 font-mono"
                  />
                  <input
                    type="password"
                    value={xsInput}
                    onChange={(e) => setXsInput(e.target.value)}
                    placeholder="xs (valor de la cookie xs)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30 font-mono"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAuth(false)}
                    className="px-3.5 py-2 rounded-full text-xs text-slate-400 hover:text-white transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    disabled={savingCookie || (!cUserInput.trim() && !xsInput.trim())}
                    onClick={handleSaveCookie}
                    className="px-4 py-2 rounded-full brand-btn text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {savingCookie ? 'Guardando...' : 'Guardar sesión local'}
                  </motion.button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <UrlInputBar
          value={url}
          onChange={setUrl}
          onAnalyze={handleAnalyze}
          loading={loading}
          currentTab="facebook"
          onSwitchPlatform={onSwitchPlatform}
          placeholder="Pega un enlace de facebook.com (Videos, Reels, Historias) o fb.watch..."
        />
        <PlatformFolderBar
          platform="facebook"
          label="Facebook"
          config={config}
          onConfigUpdated={onConfigUpdated}
          onNotify={onNotify}
        />
      </BentoCard>

      {loading && <AnalyzingLoader platform="facebook" />}

      {info && (
        <>
          <BentoCard tone="dark" className="col-span-12 lg:col-span-7 space-y-3">
            {info.thumbnail && (
              <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/40">
                <img
                  src={info.thumbnail}
                  alt={info.title}
                  className={`w-full ${
                    info.type === 'story' ? 'max-h-[380px] object-contain mx-auto' : 'aspect-video object-cover'
                  }`}
                />
                {info.type === 'story' && (
                  <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white">
                    <Sparkles className="w-3 h-3" style={{ color: 'var(--brand)' }} />
                    {isImagePrimary ? 'Historia Foto HD' : 'Historia Video HD'}
                  </span>
                )}
              </div>
            )}
            <div>
              <h3 className="text-base font-semibold text-white leading-snug">{info.title}</h3>
              <p className="text-xs text-slate-400 mt-1">
                {info.uploader} • {info.durationFormatted}
              </p>
            </div>
          </BentoCard>

          <BentoCard tone="sky" className="col-span-12 lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {!isImagePrimary ? (
                <>
                  <GlassTabs
                    aria-label="Modo de descarga Facebook"
                    size="md"
                    value={mode}
                    onValueChange={setMode}
                    highlightClassName="bg-[#1877F2]"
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
                </>
              ) : (
                <div className="rounded-2xl bg-black/30 border border-white/10 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Camera className="w-4 h-4" style={{ color: 'var(--brand)' }} />
                    <span>Foto de Historia en calidad original</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Se descargará la imagen nativa directamente en tu carpeta independiente de Facebook sin recompresión.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <GlassButton
                material="tinted"
                size="lg"
                onClick={(e) => {
                  launchDownloadDroplet(e.currentTarget, 'facebook');
                  return handleDownloadPrimary(false);
                }}
                icon={isImagePrimary ? <ImageDown /> : <Download />}
                iconPosition="start"
                className="w-full bg-[#1877F2] text-white font-semibold"
              >
                {isImagePrimary
                  ? 'Descargar Foto Original HD'
                  : `Descargar ${mode === 'audio' ? `Audio ${audioFormat.toUpperCase()}` : 'Video MP4'}`}
              </GlassButton>

              {!isImagePrimary && mode === 'video' && (
                <div className="rounded-2xl bg-purple-500/10 border border-purple-400/25 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-purple-200 flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                      <span>Editor Alune Studio</span>
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      Descarga e importa el video directo en una nueva sesión.
                    </p>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={(e) => {
                      launchDownloadDroplet(e.currentTarget, 'facebook');
                      return handleDownloadPrimary(true);
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-full bg-purple-500/30 hover:bg-purple-500/45 border border-purple-400/45 text-[11px] font-semibold text-white cursor-pointer transition"
                  >
                    Enviar a Alune
                  </motion.button>
                </div>
              )}

              {info.thumbnail && !isImagePrimary && (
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

          {storiesList.length > 1 && (
            <BentoCard tone="light" className="col-span-12 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-white">
                  Todas las historias detectadas ({storiesList.length})
                </h4>
                <span className="text-[11px] text-slate-400">
                  Haz clic en cualquiera para descargar en calidad nativa
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {storiesList.map((item) => (
                  <motion.div
                    key={item.id}
                    whileHover={interactiveCardHover}
                    className="rounded-2xl overflow-hidden bg-black/35 border border-white/10 flex flex-col justify-between"
                  >
                    <div className="relative aspect-[9/14] bg-black/60 overflow-hidden">
                      {item.thumbnail ? (
                        <img
                          src={item.thumbnail}
                          alt={item.title || `Historia #${item.index}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-500">
                          {item.type === 'image' ? <Camera className="w-6 h-6" /> : <Film className="w-6 h-6" />}
                        </div>
                      )}
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 border border-white/15 text-[10px] font-semibold uppercase text-white">
                        {item.type === 'image' ? 'Foto' : 'Video'} #{item.index}
                      </span>
                    </div>
                    <div className="p-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-300 truncate">
                        {item.durationFormatted || (item.type === 'image' ? 'Foto HD' : 'Video HD')}
                      </span>
                      <motion.button
                        type="button"
                        whileTap={buttonTap}
                        onClick={(e) => {
                          launchDownloadDroplet(e.currentTarget, 'facebook');
                          void handleDownloadStoryItem(item);
                        }}
                        className="px-2.5 py-1 rounded-full brand-btn text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Download className="w-3 h-3" />
                        <span>Bajar</span>
                      </motion.button>
                    </div>
                  </motion.div>
                ))}
              </div>
            </BentoCard>
          )}
        </>
      )}
    </motion.div>
  );
}
