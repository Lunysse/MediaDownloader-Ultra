import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Cookie,
  Copy,
  Download,
  Film,
  ImageDown,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Music,
  Scissors,
  ShieldCheck,
  Sparkles,
  UserCheck
} from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { buttonTap, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError } from '../../services/api';
import type { AppConfig, AudioFormat, TabId, TwitterInfo, TwitterSession } from '../../types/media';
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

export function TwitterTab({
  config,
  initialUrl = '',
  onSwitchPlatform,
  onQueueJobToAlune,
  onConfigUpdated,
  onNotify
}: Props) {
  const [url, setUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<TwitterInfo | null>(null);
  const [mode, setMode] = useState<'video' | 'audio' | 'gif'>('video');
  const [quality, setQuality] = useState('best');
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');
  const [shareableGifUrl, setShareableGifUrl] = useState<string | null>(null);
  const [generatingGifLink, setGeneratingGifLink] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [session, setSession] = useState<TwitterSession>({ active: false });
  const [revealSession, setRevealSession] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [authTokenInput, setAuthTokenInput] = useState('');
  const [ct0Input, setCt0Input] = useState('');
  const [savingCookie, setSavingCookie] = useState(false);

  const refreshAuth = async () => {
    try {
      const s = await api.getXAuthStatus();
      setSession(s);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshAuth();
  }, []);

  const handleSaveCookie = async () => {
    if (!authTokenInput.trim() && !ct0Input.trim()) return;
    setSavingCookie(true);
    try {
      await api.saveXCookie(authTokenInput.trim(), ct0Input.trim());
      setAuthTokenInput('');
      setCt0Input('');
      setShowAuth(false);
      await refreshAuth();
      onNotify('Sesión local de X conectada. Ya puedes analizar contenido delicado (+18) y cuentas que sigues.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Cookies de X inválidas'), 'error');
    } finally {
      setSavingCookie(false);
    }
  };

  const handleLogout = async () => {
    await api.logoutX();
    setSession({ active: false });
    setRevealSession(false);
    onNotify('Sesión de X desconectada.', 'info');
  };

  const handleAnalyze = async () => {
    setLoading(true);
    setInfo(null);
    setShareableGifUrl(null);
    try {
      const data = await api.inspect<TwitterInfo>(url.trim());
      setInfo(data);
      setMode(data.isGif ? 'gif' : 'video');
      setQuality('best');
      if (data.directGifUrl) {
        setShareableGifUrl(data.directGifUrl);
        onNotify('¡GIF directo detectado sin pasar por X! Listo para copiar en Discord.', 'success');
      } else {
        onNotify('Publicación de X analizada con éxito.', 'success');
      }
    } catch (err) {
      onNotify(formatApiError(err, 'Error analizando publicación de X'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = async (text: string, key: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(msg, 'success');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      onNotify('No se pudo copiar automáticamente; selecciona y copia el enlace manualmente.', 'error');
    }
  };

  const handleGenerateDiscordGifLink = async () => {
    if (!info) return;
    const sourceUrl = info.directGifUrl || info.directMediaUrl;
    if (!sourceUrl) {
      onNotify('No hay enlace multimedia directo disponible para generar el GIF.', 'error');
      return;
    }

    setGeneratingGifLink(true);
    try {
      const res = await api.createShareableTwitterGif(sourceUrl, info.title);
      setShareableGifUrl(res.gifUrl);
      await copyToClipboard(
        res.gifUrl,
        'gif',
        '¡Link .gif listo y copiado! Pégalo en Discord y se animará automáticamente sin pasar por X.'
      );
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo generar el enlace GIF directo'), 'error');
    } finally {
      setGeneratingGifLink(false);
    }
  };

  const handleDownload = async (sendToAlune = false) => {
    if (!info) return;
    try {
      const targetMode = sendToAlune ? 'video' : mode;
      const res = await api.downloadTwitter({
        url: info.url,
        mode: targetMode,
        quality,
        audioFormat,
        asGif: targetMode === 'gif',
        title: info.title,
        thumbnail: info.thumbnail,
        directMediaUrl: info.directGifUrl || info.directMediaUrl,
        qualityUrls: info.qualityUrls
      });
      if (sendToAlune && res.jobId) {
        onQueueJobToAlune?.(res.jobId, info.title, 'twitter');
      }
      onNotify('Descarga de X iniciada.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error descargando X'), 'error');
    }
  };

  const handleSaveThumbnail = async () => {
    if (!info?.thumbnail) return;
    try {
      await api.saveRemoteImage(
        info.thumbnail,
        `${info.title} - Miniatura`,
        'twitter',
        info.thumbnail
      );
      onNotify('Miniatura HD guardada en tu carpeta de X (Twitter).', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo guardar la miniatura'), 'error');
    }
  };

  const isExternalGifOnly = info?.gifSource === 'external' && (!info.qualities || info.qualities.length === 0);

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
              VIDEOS · AUDIO · GIFS DIRECTOS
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
                    ? `Conectado (${session.userLabel || 'X'})`
                    : 'Conectado (••••••••••)'}
                </span>
                <button
                  type="button"
                  onClick={() => setRevealSession((v) => !v)}
                  title={revealSession ? 'Ocultar sesión de X' : 'Revelar sesión de X'}
                  aria-label={revealSession ? 'Ocultar sesión de X' : 'Revelar sesión de X'}
                  className="ml-0.5 text-emerald-300/80 hover:text-white transition cursor-pointer"
                >
                  {revealSession ? <EyeOffIcon className="w-3.5 h-3.5" /> : <EyeIcon className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Cerrar sesión de X"
                  aria-label="Cerrar sesión de X"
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
                <span>Sesión X (+18 / Protegidos)</span>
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
                      Conectar cookies locales de X para contenido delicado (+18) y cuentas protegidas
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Abre <span className="text-slate-200 font-mono">x.com</span> con tu cuenta → pulsa{' '}
                      <span className="text-slate-200 font-mono">F12</span> → Application → Cookies →{' '}
                      <span className="text-slate-200 font-mono">https://x.com</span> → copia los valores de{' '}
                      <span className="text-slate-200 font-mono">auth_token</span> y{' '}
                      <span className="text-slate-200 font-mono">ct0</span> (o pega la cabecera Cookie completa; se guardan solo en tu PC).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <input
                    type="password"
                    value={authTokenInput}
                    onChange={(e) => setAuthTokenInput(e.target.value)}
                    placeholder="auth_token (valor de la cookie auth_token)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30 font-mono"
                  />
                  <input
                    type="password"
                    value={ct0Input}
                    onChange={(e) => setCt0Input(e.target.value)}
                    placeholder="ct0 (valor de la cookie ct0)"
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
                    disabled={savingCookie || (!authTokenInput.trim() && !ct0Input.trim())}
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
          currentTab="twitter"
          onSwitchPlatform={onSwitchPlatform}
          placeholder="Pega un enlace de x.com o twitter.com (video o GIF)..."
        />
        <PlatformFolderBar
          platform="twitter"
          label="X (Twitter)"
          config={config}
          onConfigUpdated={onConfigUpdated}
          onNotify={onNotify}
        />
      </BentoCard>

      {loading && <AnalyzingLoader platform="twitter" />}

      {info && (
        <>
          {(info.isGif || shareableGifUrl) && (
            <BentoCard tone="peach" className="col-span-12 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-8 h-8 rounded-full border flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--brand-soft)',
                      borderColor: 'var(--brand-border)',
                      color: 'var(--brand)'
                    }}
                  >
                    <Link2 className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Enlace directo de GIF{' '}
                      <span
                        className="font-editorial text-base bg-clip-text text-transparent"
                        style={{ backgroundImage: 'var(--brand-gradient)' }}
                      >
                        para Discord
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-300">
                      Sin pasar por X — al pegarlo en Discord se anima automáticamente.
                    </p>
                  </div>
                </div>

                {!shareableGifUrl && (
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    disabled={generatingGifLink}
                    onClick={handleGenerateDiscordGifLink}
                    className="px-4 py-2 rounded-full brand-btn disabled:opacity-50 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {generatingGifLink ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{generatingGifLink ? 'Generando .gif...' : 'Generar link .gif directo'}</span>
                  </motion.button>
                )}
              </div>

              {shareableGifUrl && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareableGifUrl}
                    className="flex-1 rounded-full brand-input px-4 py-2 text-xs font-mono"
                  />
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={() =>
                      copyToClipboard(
                        shareableGifUrl,
                        'gif',
                        '¡Enlace .gif copiado! Pégalo en Discord.'
                      )
                    }
                    className="px-4 py-2 rounded-full brand-btn text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'gif' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'gif' ? 'Copiado' : 'Copiar link GIF'}</span>
                  </motion.button>
                </div>
              )}
            </BentoCard>
          )}

          <BentoCard tone="dark" className="col-span-12 lg:col-span-7 space-y-3">
            {info.thumbnail && (
              <img
                src={info.thumbnail}
                alt={info.title}
                className="w-full aspect-video object-cover rounded-2xl border border-white/10"
              />
            )}
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {info.isGif && (
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold border"
                    style={{
                      backgroundColor: 'var(--brand-soft)',
                      borderColor: 'var(--brand-border)',
                      color: 'var(--brand)'
                    }}
                  >
                    GIF DETECTADO
                  </span>
                )}
                {info.durationFormatted && (
                  <span className="text-[11px] font-mono text-slate-400">{info.durationFormatted}</span>
                )}
              </div>
              <h3 className="text-base font-semibold text-white leading-snug">{info.title}</h3>
              <p className="text-xs text-slate-400">{info.uploader}</p>
            </div>
          </BentoCard>

          <BentoCard tone="light" className="col-span-12 lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <GlassTabs
                aria-label="Modo de descarga X"
                size="md"
                value={mode}
                onValueChange={setMode}
                highlightClassName="bg-[#161922] ring-1 ring-white/35"
                className="w-full"
                options={(
                  [
                    { value: 'video' as const, label: 'MP4', icon: <Film />, hidden: isExternalGifOnly },
                    { value: 'audio' as const, label: 'Audio', icon: <Music />, hidden: isExternalGifOnly },
                    { value: 'gif' as const, label: 'GIF', icon: <Sparkles />, hidden: false }
                  ]
                )
                  .filter((t) => !t.hidden)
                  .map(({ value, label, icon }) => ({ value, label, icon }))}
              />

              {mode === 'video' && (info.qualities?.length || 0) > 0 && (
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
              )}

              {mode === 'audio' && (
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

              {mode === 'gif' && (
                <p className="text-xs text-slate-400">
                  Descarga directa en formato <strong className="text-white">.gif</strong> animado en tu carpeta independiente de X (Twitter).
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <GlassButton
                material="tinted"
                size="lg"
                onClick={(e) => {
                  launchDownloadDroplet(e.currentTarget, 'twitter');
                  return handleDownload(false);
                }}
                icon={<Download />}
                iconPosition="start"
                className="w-full bg-[#F4F7FB] text-[#05070B] font-semibold"
              >
                Descargar {mode === 'gif' ? 'GIF Animado' : mode === 'audio' ? audioFormat.toUpperCase() : 'Video MP4'}
              </GlassButton>

              {mode === 'video' && (
                <div className="rounded-2xl bg-purple-500/10 border border-purple-400/25 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-purple-200 flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                      <span>Editor Alune Studio</span>
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      Descarga el clip y ábrelo directo en Alune Studio.
                    </p>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={(e) => {
                      launchDownloadDroplet(e.currentTarget, 'twitter');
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
