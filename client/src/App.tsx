import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Clock, Sparkles } from 'lucide-react';
import { AdminInboxModal } from './components/AdminInboxModal';
import { ContextualPanel } from './components/ContextualPanel';
import { FloatingSidebar } from './components/FloatingSidebar';
import { SuggestionsModal } from './components/SuggestionsModal';
import { UpdateModal } from './components/UpdateModal';
import { WindowTitlebar } from './components/WindowTitlebar';
import { PlatformIcon } from './components/icons/PlatformIcons';
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast';
import { CinematicSplash } from './components/motion/CinematicSplash';
import { DownloadDropletOverlay } from './components/motion/DownloadDropletOverlay';
import { InteractiveAuroraBg } from './components/motion/InteractiveAuroraBg';
import { SantaHat, SnowflakeSvg } from './components/seasonal/ChristmasAccents';
import { AluneEditorTab } from './components/tabs/AluneEditorTab';
import { FacebookTab } from './components/tabs/FacebookTab';
import { GenericWebTab } from './components/tabs/GenericWebTab';
import { GifConverterTab } from './components/tabs/GifConverterTab';
import { HistoryTab } from './components/tabs/HistoryTab';
import { InstagramTab } from './components/tabs/InstagramTab';
import { SpotifyTab } from './components/tabs/SpotifyTab';
import { TikTokTab } from './components/tabs/TikTokTab';
import { TwitterTab } from './components/tabs/TwitterTab';
import { UpcomingUpdatesTab } from './components/tabs/UpcomingUpdatesTab';
import { YouTubeTab } from './components/tabs/YouTubeTab';
import { motionTokens, pageTransitionVariants } from './design/motionTokens';
import { buildThemeVars } from './design/platformTheme';
import { useDownloadSocket } from './hooks/useDownloadSocket';
import { api, formatApiError } from './services/api';
import type { AluneSession, TabId, ToastItem, UpdateCheckResult } from './types/media';

const PAGE_HEADINGS: Record<TabId, { lead: string; italic: string; subtitle: string }> = {
  youtube: {
    lead: 'YouTube',
    italic: 'Ultra 4K',
    subtitle: 'Videos 4K/Full HD, Shorts y audio 320 kbps con carátula.'
  },
  tiktok: {
    lead: 'TikTok',
    italic: 'Sin Marca',
    subtitle: 'Descarga limpia en resolución nativa o extracción directa de audio.'
  },
  spotify: {
    lead: 'Spotify',
    italic: 'Alta Fidelidad',
    subtitle: 'Canciones, álbumes y playlists con portadas y etiquetas ID3.'
  },
  twitter: {
    lead: 'X (Twitter)',
    italic: '& GIFs Directos',
    subtitle: 'Videos HD y enlaces .gif directos listos para animarse en Discord.'
  },
  facebook: {
    lead: 'Facebook',
    italic: 'Watch, Reels & Historias',
    subtitle: 'Videos, Reels, Historias (fotos/videos) y privados en calidad nativa o solo audio.'
  },
  instagram: {
    lead: 'Instagram',
    italic: 'Calidad Nativa',
    subtitle: 'Publicaciones, carruseles, Reels, Historias 24h y Destacadas sin compresión.'
  },
  generic: {
    lead: 'Extractor',
    italic: 'Web Universal',
    subtitle: 'Videos embebidos MP4 y streams HLS de cualquier sitio público.'
  },
  gif: {
    lead: 'Estudio',
    italic: 'Video a GIF',
    subtitle: 'Paleta adaptativa Lanczos en FFmpeg desde archivo local o URL.'
  },
  alune: {
    lead: 'Editor',
    italic: 'Alune Studio',
    subtitle: 'Timeline multipista estilo Premiere Pro en Rust + FFmpeg para cortar, silenciar y separar.'
  },
  history: {
    lead: 'Biblioteca',
    italic: '& Historial',
    subtitle: 'Analítica local real, carpetas independientes y gestión de descargas.'
  },
  roadmap: {
    lead: 'Próximas',
    italic: 'Actualizaciones',
    subtitle: 'Adelanto interactivo de la futura extensión para Chrome, Edge, Brave y Opera.'
  }
};

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('youtube');
  const [pendingUrl, setPendingUrl] = useState<{ tab: TabId; url: string } | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [splashRevealing, setSplashRevealing] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [clock, setClock] = useState({ time: '--:--', date: '' });
  const [aluneSessions, setAluneSessions] = useState<AluneSession[]>([]);
  const [activeAluneSessionId, setActiveAluneSessionId] = useState<string | null>(null);
  const aluneQueueRef = useRef<Map<string, { title?: string; sourcePlatform?: string }>>(new Map());

  const {
    connected,
    appVersion,
    githubIssuesUrl,
    jobs,
    history,
    config,
    setConfig,
    dismissJob,
    clearFinishedJobs
  } = useDownloadSocket();

  const handleSwitchPlatform = useCallback((targetTab: TabId, pastedUrl: string) => {
    setPendingUrl({ tab: targetTab, url: pastedUrl });
    setActiveTab(targetTab);
  }, []);

  const handleSplashReveal = useCallback(() => setSplashRevealing(true), []);
  const handleSplashComplete = useCallback(() => setSplashDone(true), []);

  const notify = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    if (type === 'error') {
      toast.error(message);
    } else if (type === 'success' || type === 'spotify' || type === 'yt') {
      toast.success(message);
    } else {
      toast.info(message);
    }
  }, []);

  const updateAluneSession = useCallback((id: string, patch: Partial<AluneSession>) => {
    setAluneSessions((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  const openInAluneSession = useCallback(
    (filePath: string, title?: string, sourcePlatform?: string) => {
      if (!filePath) return;
      const fileName = filePath.replace(/\\/g, '/').split('/').pop() || 'Video';
      const stem = fileName.replace(/\.[^.]+$/, '');
      const cleanTitle = (title && title.trim()) || stem || 'Clip Alune';
      const id = `alune_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      setAluneSessions((prev) => {
        const existing = prev.find((s) => s.filePath.toLowerCase() === filePath.toLowerCase());
        if (existing) {
          setActiveAluneSessionId(existing.id);
          return prev;
        }
        const next: AluneSession = {
          id,
          title: cleanTitle,
          filePath,
          meta: null,
          loading: true,
          error: null,
          startSec: 0,
          endSec: 0,
          operation: 'trim',
          videoFormat: 'mp4',
          audioFormat: 'mp3',
          quality: 'copy',
          fps: 'original',
          sourcePlatform
        };
        setActiveAluneSessionId(id);
        return [...prev, next];
      });

      setActiveTab('alune');

      api
        .aluneProbeVideo(filePath)
        .then((meta) => {
          setAluneSessions((prev) =>
            prev.map((s) =>
              s.filePath.toLowerCase() === filePath.toLowerCase()
                ? {
                    ...s,
                    meta,
                    loading: false,
                    error: null,
                    endSec: s.endSec > 0 ? s.endSec : Number((meta.duration || 0).toFixed(2))
                  }
                : s
            )
          );
        })
        .catch((err) => {
          const msg = formatApiError(err, 'No se pudo inspeccionar el video');
          setAluneSessions((prev) =>
            prev.map((s) =>
              s.filePath.toLowerCase() === filePath.toLowerCase()
                ? { ...s, loading: false, error: msg }
                : s
            )
          );
        });
    },
    []
  );

  const closeAluneSession = useCallback((id: string) => {
    setAluneSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      setActiveAluneSessionId((cur) => {
        if (cur !== id) return cur;
        return filtered.length > 0 ? filtered[filtered.length - 1].id : null;
      });
      return filtered;
    });
  }, []);

  const queueJobToAlune = useCallback(
    (jobId?: string, title?: string, sourcePlatform?: string) => {
      if (!jobId) return;
      aluneQueueRef.current.set(jobId, { title, sourcePlatform });
      notify('Se abrirá en Alune Studio automáticamente al finalizar la descarga.', 'info');
    },
    [notify]
  );

  // Importa automáticamente en una nueva sesión de Alune cualquier descarga en cola
  useEffect(() => {
    if (aluneQueueRef.current.size === 0) return;
    for (const job of jobs) {
      const queued = aluneQueueRef.current.get(job.id);
      if (!queued) continue;
      if (job.status === 'completed' && job.filePath) {
        aluneQueueRef.current.delete(job.id);
        openInAluneSession(job.filePath, queued.title || job.title, queued.sourcePlatform || job.platform);
        notify(`Importado en Alune Studio: ${queued.title || job.title}`, 'success');
      } else if (job.status === 'cancelled' || job.status === 'error') {
        aluneQueueRef.current.delete(job.id);
      }
    }
  }, [jobs, notify, openInAluneSession]);

  const runUpdateCheck = useCallback(
    async (silent: boolean) => {
      setCheckingUpdate(true);
      try {
        const res = await api.checkForUpdates();
        setUpdateInfo(res);
        if (res.available) {
          setUpdateModalOpen(true);
          if (!silent) {
            notify(`¡Nueva versión v${res.latestVersion} disponible!`, 'success');
          }
        } else if (!silent) {
          if (!res.configured) {
            notify(
              `Versión actual v${res.currentVersion}. El canal de GitHub Releases aún está pendiente de vincular.`,
              'info'
            );
          } else {
            notify(`Ya tienes la última versión instalada (v${res.currentVersion}).`, 'success');
          }
        }
      } catch (err) {
        if (!silent) {
          notify(
            err instanceof Error ? err.message : 'No se pudo comprobar actualizaciones.',
            'error'
          );
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('admin') === 'lunysse' || window.location.hash === '#admin') {
      setAdminOpen(true);
    }
    const timer = window.setTimeout(() => {
      void runUpdateCheck(true);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [runUpdateCheck]);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock({
        time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: now.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
      });
    };
    tick();
    const id = window.setInterval(tick, 10000);
    return () => window.clearInterval(id);
  }, []);

  const heading = PAGE_HEADINGS[activeTab];

  return (
    <MotionConfig reducedMotion="user">
      <div
        style={buildThemeVars(activeTab)}
        className="min-h-screen w-full bg-[#060912] text-[#F4F7FB] relative overflow-x-hidden"
      >
        {/* Barra superior sin costuras + controles Liquid Glass WebGL2 neón */}
        <WindowTitlebar appVersion={appVersion} showBrand={splashRevealing || splashDone} />

        {/* Animación de gota de agua Liquid Glass hacia Actividad en Vivo */}
        <DownloadDropletOverlay />

        {!splashDone && (
          <CinematicSplash
            appVersion={appVersion}
            onRevealStart={handleSplashReveal}
            onComplete={handleSplashComplete}
          />
        )}

        {/* Revelado circular expansivo sobre Dark Liquid Glass + Aurora reactiva al mouse */}
        <motion.div
          initial={{ clipPath: 'circle(0% at 3% 3%)' }}
          animate={{
            clipPath: splashRevealing || splashDone ? 'circle(150% at 3% 3%)' : 'circle(0% at 3% 3%)'
          }}
          transition={{ duration: motionTokens.duration.cinematic, ease: motionTokens.easing.cinematic }}
          style={splashDone ? { clipPath: 'none' } : undefined}
          className="min-h-screen w-full relative"
        >
          {/* Fondo difuminado interactivo con orbe 1:1 + nieve navideña estilo Antigravity */}
          <InteractiveAuroraBg activeTab={activeTab} snowEnabled={snowEnabled} />

          {/* Zona 1: Sidebar cápsula flotante Liquid Glass */}
          <FloatingSidebar
            activeTab={activeTab}
            historyCount={history.length}
            connected={connected}
            appVersion={appVersion}
            updateInfo={updateInfo}
            checkingUpdate={checkingUpdate}
            snowEnabled={snowEnabled}
            onToggleSnow={() => setSnowEnabled((v) => !v)}
            onSelect={setActiveTab}
            onCheckUpdates={() => void runUpdateCheck(false)}
            onOpenUpdateModal={() => setUpdateModalOpen(true)}
            onOpenSuggestions={() => setSuggestionsOpen(true)}
            onUnlockAdmin={() => setAdminOpen(true)}
          />

          {/* Zonas 2 y 3: Espacio principal Bento Grid + Panel contextual */}
          <div className="relative z-10 md:pl-[92px] px-4 sm:px-6 pt-14 pb-24 md:pb-12 max-w-[1520px] mx-auto">
            <header className="flex flex-wrap items-end justify-between gap-3 mb-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold tracking-wide border"
                    style={{
                      backgroundColor: 'var(--brand-soft)',
                      borderColor: 'var(--brand-border)',
                      color: 'var(--brand)'
                    }}
                  >
                    v{appVersion}
                  </span>
                  {snowEnabled && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-sky-400/15 border border-sky-300/30 text-sky-200 inline-flex items-center gap-1">
                      <SnowflakeSvg className="w-3 h-3 text-sky-300" />
                      <span>Edición Navidad</span>
                    </span>
                  )}
                  <span className="text-[11px] font-medium text-slate-400">
                    Lunysse Liquid Glass • Rust Nativo
                  </span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight flex items-center gap-2.5">
                  <span
                    className="w-9 h-9 rounded-2xl flex items-center justify-center border shrink-0 transition-all"
                    style={{
                      backgroundColor: 'var(--brand-soft)',
                      borderColor: 'var(--brand-border)',
                      color: 'var(--brand)',
                      boxShadow: '0 0 18px var(--brand-glow)'
                    }}
                  >
                    <PlatformIcon tab={activeTab} className="w-[18px] h-[18px]" />
                  </span>
                  <span>
                    {heading.lead}{' '}
                    <span
                      className="font-editorial text-[1.16em] bg-clip-text text-transparent"
                      style={{ backgroundImage: 'var(--brand-gradient)' }}
                    >
                      {heading.italic}
                    </span>
                  </span>
                  {snowEnabled && (
                    <SantaHat className="w-6 h-6 -mt-2 rotate-[14deg] drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)] shrink-0" />
                  )}
                </h1>
                <p className="text-xs sm:text-[13px] text-slate-400 mt-0.5">{heading.subtitle}</p>
              </div>

              <div className="flex items-center gap-2">
                {updateInfo?.available && (
                  <button
                    type="button"
                    onClick={() => setUpdateModalOpen(true)}
                    className="px-3.5 py-1.5 rounded-full brand-btn text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Nueva v{updateInfo.latestVersion}</span>
                  </button>
                )}
                <div className="px-3.5 py-1.5 rounded-full liquid-surface-subtle text-xs text-slate-200 font-medium flex items-center gap-2 tabular-nums">
                  <Clock className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
                  <span className="font-semibold text-white">{clock.time}</span>
                  <span className="text-slate-600">•</span>
                  <span className="text-slate-400 capitalize">{clock.date}</span>
                </div>
              </div>
            </header>

            <div className="flex flex-col xl:flex-row items-start gap-5">
              <main className="w-full flex-1 min-w-0">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab}
                    variants={pageTransitionVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                  >
                    {activeTab === 'youtube' && (
                      <YouTubeTab
                        config={config}
                        initialUrl={pendingUrl?.tab === 'youtube' ? pendingUrl.url : ''}
                        onSwitchPlatform={handleSwitchPlatform}
                        onQueueJobToAlune={queueJobToAlune}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'tiktok' && (
                      <TikTokTab
                        config={config}
                        initialUrl={pendingUrl?.tab === 'tiktok' ? pendingUrl.url : ''}
                        onSwitchPlatform={handleSwitchPlatform}
                        onQueueJobToAlune={queueJobToAlune}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'spotify' && (
                      <SpotifyTab
                        config={config}
                        initialUrl={pendingUrl?.tab === 'spotify' ? pendingUrl.url : ''}
                        onSwitchPlatform={handleSwitchPlatform}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'twitter' && (
                      <TwitterTab
                        config={config}
                        initialUrl={pendingUrl?.tab === 'twitter' ? pendingUrl.url : ''}
                        onSwitchPlatform={handleSwitchPlatform}
                        onQueueJobToAlune={queueJobToAlune}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'facebook' && (
                      <FacebookTab
                        config={config}
                        initialUrl={pendingUrl?.tab === 'facebook' ? pendingUrl.url : ''}
                        onSwitchPlatform={handleSwitchPlatform}
                        onQueueJobToAlune={queueJobToAlune}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'instagram' && (
                      <InstagramTab
                        config={config}
                        initialUrl={pendingUrl?.tab === 'instagram' ? pendingUrl.url : ''}
                        onSwitchPlatform={handleSwitchPlatform}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'generic' && (
                      <GenericWebTab
                        config={config}
                        onQueueJobToAlune={queueJobToAlune}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'gif' && (
                      <GifConverterTab
                        config={config}
                        onQueueJobToAlune={queueJobToAlune}
                        onOpenInAlune={openInAluneSession}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'alune' && (
                      <AluneEditorTab
                        config={config}
                        history={history}
                        sessions={aluneSessions}
                        activeSessionId={activeAluneSessionId}
                        onSelectSession={setActiveAluneSessionId}
                        onCloseSession={closeAluneSession}
                        onUpdateSession={updateAluneSession}
                        onOpenFileInSession={openInAluneSession}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'history' && (
                      <HistoryTab
                        history={history}
                        config={config}
                        onOpenInAlune={openInAluneSession}
                        onConfigUpdated={setConfig}
                        onNotify={notify}
                      />
                    )}
                    {activeTab === 'roadmap' && <UpcomingUpdatesTab />}
                  </motion.div>
                </AnimatePresence>
              </main>

              <ContextualPanel
                jobs={jobs}
                history={history}
                config={config}
                snowEnabled={snowEnabled}
                onToggleSnow={() => setSnowEnabled((v) => !v)}
                onOpenInAlune={openInAluneSession}
                onConfigUpdated={setConfig}
                onDismissJob={dismissJob}
                onClearFinishedJobs={clearFinishedJobs}
                onOpenHistory={setActiveTab}
                onNotify={notify}
              />
            </div>
          </div>

          <UpdateModal
            open={updateModalOpen}
            update={updateInfo}
            onClose={() => setUpdateModalOpen(false)}
            onNotify={notify}
          />
          <SuggestionsModal
            open={suggestionsOpen}
            githubIssuesUrl={githubIssuesUrl}
            onClose={() => setSuggestionsOpen(false)}
            onNotify={notify}
          />
          <AdminInboxModal open={adminOpen} onClose={() => setAdminOpen(false)} />
          <GlassToaster
            side="bottom"
            align="end"
            gather={false}
            title="Notificaciones"
            labels={{ less: 'Contraer', clear: 'Limpiar' }}
          />
        </motion.div>
      </div>
    </MotionConfig>
  );
}

export default App;
