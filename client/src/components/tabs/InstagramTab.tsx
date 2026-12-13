import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  Camera,
  Clapperboard,
  Cookie,
  Download,
  Film,
  ImageDown,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserCheck
} from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { buttonTap, interactiveCardHover, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError } from '../../services/api';
import type { AppConfig, InstagramInfo, InstagramMediaItem, InstagramSession, TabId } from '../../types/media';
import { PlatformFolderBar } from '../PlatformFolderBar';
import { UrlInputBar } from '../UrlInputBar';
import { EyeIcon, EyeOffIcon } from '../icons/PlatformIcons';
import { AnalyzingLoader } from '../motion/AnalyzingLoader';
import { BentoCard } from '../motion/BentoCard';
import { launchDownloadDroplet } from '../motion/DownloadDropletOverlay';
import { RollingNumber } from '../motion/RollingNumber';

interface Props {
  config: AppConfig;
  initialUrl?: string;
  onSwitchPlatform?: (tab: TabId, url: string) => void;
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

type ProfileSection = 'posts' | 'reels' | 'stories' | 'highlights';

function parseCompactNum(raw?: string): number {
  if (!raw) return 0;
  const n = Number(raw.replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

export function InstagramTab({
  config,
  initialUrl = '',
  onSwitchPlatform,
  onConfigUpdated,
  onNotify
}: Props) {
  const [url, setUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<InstagramInfo | null>(null);
  const [session, setSession] = useState<InstagramSession>({ active: false });
  const [revealSession, setRevealSession] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [cookieInput, setCookieInput] = useState('');
  const [antiBanMode, setAntiBanMode] = useState<'safe' | 'medium' | 'turbo'>('safe');

  const [section, setSection] = useState<ProfileSection>('posts');
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  const [activeHighlightTitle, setActiveHighlightTitle] = useState<string>('');
  const [highlightItems, setHighlightItems] = useState<InstagramMediaItem[]>([]);
  const [loadingHighlight, setLoadingHighlight] = useState(false);

  const refreshAuth = async () => {
    try {
      const s = await api.getIgAuthStatus();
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
    setActiveHighlightId(null);
    setActiveHighlightTitle('');
    setHighlightItems([]);
    try {
      const data = await api.inspect<InstagramInfo>(url.trim(), 'instagram');
      setInfo(data);
      if (url.toLowerCase().includes('/stories/')) {
        setSection('stories');
      } else if (url.toLowerCase().includes('/reels')) {
        setSection('reels');
      } else if ((data.posts?.length || 0) > 0) {
        setSection('posts');
      } else if ((data.reels?.length || 0) > 0) {
        setSection('reels');
      } else if ((data.stories?.length || 0) > 0) {
        setSection('stories');
      } else if ((data.highlights?.length || 0) > 0) {
        setSection('highlights');
      } else {
        setSection('posts');
      }
      onNotify('Contenido de Instagram analizado en calidad nativa.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error consultando Instagram'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCookie = async () => {
    if (!cookieInput.trim()) return;
    try {
      await api.saveIgCookie(cookieInput.trim());
      setCookieInput('');
      setShowAuth(false);
      await refreshAuth();
      onNotify('Cookie sessionid guardada. Vuelve a analizar el perfil para cargar todo.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Cookie inválida'), 'error');
    }
  };

  const handleLogout = async () => {
    await api.logoutIg();
    setSession({ active: false });
    setRevealSession(false);
    onNotify('Sesión de Instagram cerrada.', 'info');
  };

  const handleOpenHighlight = async (hl: { id: string; title: string }) => {
    setActiveHighlightId(hl.id);
    setActiveHighlightTitle(hl.title);
    setHighlightItems([]);
    setLoadingHighlight(true);
    try {
      const res = await api.getInstagramHighlightItems(hl.id);
      setHighlightItems(res.items || []);
      onNotify(`Destacada "${hl.title}": ${res.count} archivo(s) en calidad original.`, 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo cargar la historia destacada'), 'error');
    } finally {
      setLoadingHighlight(false);
    }
  };

  const downloadItem = async (item: InstagramMediaItem, index = 1) => {
    try {
      await api.downloadInstagram({
        url: info?.url || item.url,
        mediaUrl: item.url,
        mode: 'single',
        itemIndex: index,
        title: item.title || info?.title || info?.username || 'Instagram',
        thumbnail: item.thumbnail || info?.thumbnail,
        username: info?.username,
        antiBanMode
      });
      onNotify('Descarga nativa (sin compresión) iniciada.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error descargando elemento'), 'error');
    }
  };

  const downloadCarouselZip = async (items: InstagramMediaItem[], customLabel?: string) => {
    if (items.length === 0) return;
    try {
      await api.downloadInstagram({
        url: info?.url || url,
        mode: 'carousel_all',
        title: customLabel || info?.title || info?.username || 'Instagram_Album',
        username: info?.username,
        mediaList: items,
        antiBanMode
      });
      onNotify(`Empaquetando lote ZIP sin compresión (${items.length} archivos)...`, 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error descargando lote'), 'error');
    }
  };

  const isProfile = info?.type === 'profile';
  const posts = info?.posts || [];
  const reels = info?.reels || [];
  const stories = info?.stories || [];
  const highlights = info?.highlights || [];
  const singleMedia = info?.media || [];

  const activeItems: InstagramMediaItem[] = !isProfile
    ? singleMedia
    : section === 'posts'
      ? posts
      : section === 'reels'
        ? reels
        : section === 'stories'
          ? stories
          : highlightItems;

  const activeZipLabel =
    section === 'posts'
      ? `${info?.username || 'ig'}_Publicaciones`
      : section === 'reels'
        ? `${info?.username || 'ig'}_Reels`
        : section === 'stories'
          ? `${info?.username || 'ig'}_Historias`
          : `${info?.username || 'ig'}_Destacada_${activeHighlightTitle || 'Album'}`;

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
              SIN COMPRESIÓN
            </span>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Anti-Ban ZIP:</span>
              <GlassTabs
                aria-label="Modo Anti-Ban ZIP"
                size="sm"
                value={antiBanMode}
                onValueChange={setAntiBanMode}
                highlightClassName="bg-[#EC4899]"
                options={[
                  { value: 'safe', label: 'SAFE' },
                  { value: 'medium', label: 'MED' },
                  { value: 'turbo', label: 'TURBO' }
                ]}
              />
            </div>
          </div>

          <div>
            {session.active ? (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs font-semibold">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="font-mono tracking-wider">
                  {revealSession ? `@${session.username || 'conectado'}` : '••••••••••'}
                </span>
                <button
                  type="button"
                  onClick={() => setRevealSession((v) => !v)}
                  className="text-emerald-300/80 hover:text-white ml-0.5 transition cursor-pointer"
                  title={revealSession ? 'Ocultar usuario' : 'Revelar usuario'}
                  aria-label={revealSession ? 'Ocultar usuario' : 'Revelar usuario'}
                >
                  {revealSession ? <EyeOffIcon className="w-3.5 h-3.5" /> : <EyeIcon className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-rose-300 hover:text-rose-200 ml-0.5 cursor-pointer"
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <motion.button
                type="button"
                whileTap={buttonTap}
                onClick={() => setShowAuth((v) => !v)}
                className="px-3.5 py-1.5 rounded-full brand-btn text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Conectar sesión</span>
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
              className="overflow-hidden"
            >
              <div className="rounded-2xl bg-black/40 border border-white/10 p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
                  <Cookie className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--brand)' }} />
                  <div>
                    <p className="font-semibold text-white">
                      Conectar cookie local de Instagram para Publicaciones, Reels, Historias 24h y Destacadas
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Abre <span className="text-slate-200 font-mono">instagram.com</span> con tu cuenta → pulsa{' '}
                      <span className="text-slate-200 font-mono">F12</span> → Application → Cookies →{' '}
                      <span className="text-slate-200 font-mono">https://www.instagram.com</span> → copia el valor de{' '}
                      <span className="text-slate-200 font-mono">sessionid</span> (se guarda solo en tu PC, nunca se comparte).
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={cookieInput}
                    onChange={(e) => setCookieInput(e.target.value)}
                    placeholder="Pega tu cookie sessionid aquí..."
                    className="flex-1 rounded-full brand-input px-4 py-2 text-xs focus:outline-none font-mono"
                  />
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
                      disabled={!cookieInput.trim()}
                      onClick={handleSaveCookie}
                      className="px-4 py-2 rounded-full brand-btn text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Cookie className="w-3.5 h-3.5" />
                      <span>Guardar sesión local</span>
                    </motion.button>
                  </div>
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
          currentTab="instagram"
          onSwitchPlatform={onSwitchPlatform}
          placeholder="Pega @usuario, instagram.com/usuario/, enlace de Reel, Post o Historia..."
        />

        <PlatformFolderBar
          platform="instagram"
          label="Instagram"
          config={config}
          onConfigUpdated={onConfigUpdated}
          onNotify={onNotify}
        />
      </BentoCard>

      {loading && <AnalyzingLoader platform="instagram" />}

      {info && (
        <>
          <BentoCard tone="dark" className="col-span-12 space-y-5">
            <div className="flex flex-col md:flex-row items-center md:items-start gap-5">
              {(info.profilePicHd || info.thumbnail) && (
                <div
                  className="p-[2.5px] rounded-full shrink-0"
                  style={{ background: 'var(--brand-gradient)' }}
                >
                  <img
                    src={info.profilePicHd || info.thumbnail}
                    alt={info.username || info.title || 'Instagram'}
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 rounded-full object-cover bg-[#060912]"
                  />
                </div>
              )}

              <div className="flex-1 text-center md:text-left space-y-2 min-w-0">
                <div>
                  <h3 className="text-xl font-semibold text-white leading-tight">
                    {info.fullName || info.title || `@${info.username}`}
                  </h3>
                  {info.username && (
                    <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--brand)' }}>
                      @{info.username}
                    </p>
                  )}
                </div>

                {info.bio && (
                  <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">{info.bio}</p>
                )}

                <div className="flex flex-wrap justify-center md:justify-start gap-2 pt-1">
                  {info.profilePicHd && info.username && (
                    <motion.button
                      type="button"
                      whileTap={buttonTap}
                      onClick={async () => {
                        try {
                          await api.saveRemoteImage(
                            info.profilePicHd!,
                            `@${info.username} - PFP Ultra HD`,
                            'instagram'
                          );
                          onNotify('Foto de perfil Ultra HD guardada sin compresión.', 'success');
                        } catch (err) {
                          onNotify(formatApiError(err, 'Error guardando foto'), 'error');
                        }
                      }}
                      className="px-4 py-2 rounded-full brand-btn text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <ImageDown className="w-3.5 h-3.5" />
                      <span>Foto de Perfil Ultra HD</span>
                    </motion.button>
                  )}

                  {activeItems.length > 1 && (
                    <GlassButton
                      material="tinted"
                      size="sm"
                      onClick={(e) => {
                        launchDownloadDroplet(e.currentTarget, 'instagram');
                        return downloadCarouselZip(activeItems, activeZipLabel);
                      }}
                      icon={<Archive />}
                      iconPosition="start"
                      className="bg-[#EC4899] text-white font-semibold"
                    >
                      Descargar ZIP ({activeItems.length})
                    </GlassButton>
                  )}
                </div>
              </div>

              {isProfile && (
                <div className="grid grid-cols-3 gap-2 shrink-0 w-full md:w-auto">
                  <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] px-3.5 py-2.5 text-center">
                    <p className="text-lg font-semibold text-white">
                      <RollingNumber value={parseCompactNum(info.postsCount)} />
                    </p>
                    <p className="text-[10px] text-slate-400 uppercase tracking-wider">Posts</p>
                  </div>
                  <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] px-3.5 py-2.5 text-center">
                    <p className="text-lg font-semibold" style={{ color: 'var(--brand)' }}>
                      <RollingNumber value={parseCompactNum(info.followers)} />
                    </p>
                    <p className="text-[10px] text-slate-400 uppercase tracking-wider">Seguidores</p>
                  </div>
                  <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] px-3.5 py-2.5 text-center">
                    <p className="text-lg font-semibold text-white">
                      <RollingNumber value={parseCompactNum(info.following)} />
                    </p>
                    <p className="text-[10px] text-slate-400 uppercase tracking-wider">Siguiendo</p>
                  </div>
                </div>
              )}
            </div>
          </BentoCard>

          <BentoCard tone="light" className="col-span-12 space-y-5">
            {isProfile && (
              <div className="overflow-x-auto custom-scrollbar pb-1">
                <GlassTabs
                  aria-label="Secciones del perfil de Instagram"
                  size="md"
                  value={section}
                  onValueChange={setSection}
                  highlightClassName="bg-[#EC4899]"
                  options={[
                    { value: 'posts', label: `Publicaciones (${posts.length})`, icon: <Camera /> },
                    { value: 'reels', label: `Reels (${reels.length})`, icon: <Clapperboard /> },
                    { value: 'stories', label: `Historias (${stories.length})`, icon: <Sparkles /> },
                    { value: 'highlights', label: `Destacadas (${highlights.length})`, icon: <Film /> }
                  ]}
                />
              </div>
            )}

            {isProfile && !info.authStatus?.hasSession && (section === 'stories' || section === 'highlights' || activeItems.length === 0) && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-200">
                  Instagram exige una sesión activa (<code className="font-mono font-semibold">sessionid</code>) para desbloquear{' '}
                  <strong>Publicaciones, Reels, Historias 24h y Destacadas</strong> en calidad original.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAuth(true)}
                  className="shrink-0 px-4 py-2 rounded-full brand-btn text-xs font-semibold cursor-pointer"
                >
                  Conectar cookie
                </button>
              </div>
            )}

            {isProfile && info.authStatus?.hasSession && !info.authStatus?.storiesUnlocked && (
              <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 p-4">
                <p className="text-xs text-rose-200">
                  Instagram no aceptó la cookie <code className="font-mono font-semibold">sessionid</code> guardada (puede haber expirado). Cierra sesión arriba y pega una nueva.
                </p>
              </div>
            )}

            {isProfile && section === 'highlights' && (
              <div className="space-y-4">
                {highlights.length > 0 ? (
                  <div className="flex gap-3 overflow-x-auto pb-2 custom-scrollbar">
                    {highlights.map((hl) => {
                      const selected = activeHighlightId === hl.id;
                      return (
                        <motion.button
                          key={hl.id}
                          type="button"
                          whileHover={{ y: -2 }}
                          whileTap={buttonTap}
                          onClick={() => handleOpenHighlight(hl)}
                          className={`shrink-0 w-24 flex flex-col items-center gap-1.5 p-2 rounded-2xl border transition cursor-pointer ${
                            selected
                              ? 'bg-white/15 border-pink-400/60 text-white'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                          }`}
                        >
                          <div
                            className="w-16 h-16 rounded-full p-[2px]"
                            style={{ background: 'var(--brand-gradient)' }}
                          >
                            {hl.cover ? (
                              <img
                                src={hl.cover}
                                alt={hl.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full rounded-full object-cover bg-[#060912]"
                              />
                            ) : (
                              <div className="w-full h-full rounded-full bg-[#0B1020] flex items-center justify-center">
                                <Sparkles className="w-5 h-5 text-pink-300" />
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] font-semibold truncate w-full text-center">
                            {hl.title}
                          </span>
                          {hl.mediaCount > 0 && (
                            <span className="text-[10px] font-mono text-slate-400">{hl.mediaCount} ítems</span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                ) : info.authStatus?.hasSession ? (
                  <p className="text-xs text-slate-400 text-center py-6">
                    Este perfil no tiene Historias Destacadas públicas visibles.
                  </p>
                ) : null}

                {loadingHighlight && (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-pink-200">
                    <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--brand)' }} />
                    <span>Cargando destacada "{activeHighlightTitle}" en resolución nativa...</span>
                  </div>
                )}
              </div>
            )}

            {activeItems.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {activeItems.map((item, idx) => (
                  <motion.div
                    key={`${item.id || idx}-${idx}`}
                    whileHover={interactiveCardHover}
                    className="rounded-2xl overflow-hidden flex flex-col bg-black/35 border border-white/10 shadow-xl"
                  >
                    <div className="relative">
                      {(item.thumbnail || item.url) && (
                        <img
                          src={item.thumbnail || item.url}
                          alt={item.title || `Item ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-48 object-cover bg-[#060912]"
                        />
                      )}
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-[10px] font-mono font-semibold text-white">
                        {item.type === 'video' ? 'VIDEO MP4' : 'IMAGEN'}
                      </span>
                      {item.label && (
                        <span
                          className="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-black/75 backdrop-blur-md border text-[10px] font-mono font-semibold"
                          style={{ borderColor: 'var(--brand-border)', color: 'var(--brand)' }}
                        >
                          {item.label}
                        </span>
                      )}
                    </div>

                    <div className="p-3 flex items-center justify-between gap-2 mt-auto">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {item.title || `#${idx + 1}`}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400">
                          #{idx + 1} • Resolución nativa
                        </p>
                      </div>
                      <motion.button
                        type="button"
                        whileTap={buttonTap}
                        onClick={(e) => {
                          launchDownloadDroplet(e.currentTarget, 'instagram');
                          void downloadItem(item, idx + 1);
                        }}
                        className="shrink-0 px-3.5 py-1.5 rounded-full brand-btn text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Bajar</span>
                      </motion.button>
                    </div>
                  </motion.div>
                ))}
              </div>
            ) : (
              isProfile &&
              section !== 'highlights' &&
              info.authStatus?.hasSession && (
                <p className="text-xs text-slate-400 text-center py-6">
                  No se encontraron elementos en esta sección para @{info.username}.
                </p>
              )
            )}
          </BentoCard>
        </>
      )}
    </motion.div>
  );
}
