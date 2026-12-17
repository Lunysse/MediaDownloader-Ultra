import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Globe,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap
} from 'lucide-react';
import { GlassBadge, GlassCard, GlassTabs } from '@/components/liquid-glass';
import {
  buttonTap,
  interactiveCardHover,
  motionTokens,
  staggerContainerVariants
} from '../../design/motionTokens';
import type { TabId } from '../../types/media';
import {
  BraveBrandIcon,
  ChromeBrandIcon,
  EdgeBrandIcon,
  OperaBrandIcon,
  PlatformIcon,
  RocketIcon
} from '../icons/PlatformIcons';
import { BentoCard } from '../motion/BentoCard';
import { BrandMark } from '../motion/BrandMark';

type BrowserId = 'chrome' | 'edge' | 'brave' | 'opera';
type DemoScenarioId = 'youtube' | 'instagram' | 'twitter';

const BROWSERS: Array<{
  id: BrowserId;
  name: string;
  shortName: string;
  store: string;
  accent: string;
  glow: string;
  shellBg: string;
  topBarBg: string;
  pillText: string;
  signatureLabel: string;
  icon: typeof ChromeBrandIcon;
}> = [
  {
    id: 'chrome',
    name: 'Google Chrome',
    shortName: 'Chrome',
    store: 'Chrome Web Store',
    accent: '#4285F4',
    glow: 'rgba(66, 133, 244, 0.34)',
    shellBg: 'linear-gradient(155deg, rgba(22,31,52,0.95) 0%, rgba(10,14,24,0.98) 100%)',
    topBarBg: '#1F2430',
    pillText: 'Omnibox Material You + Perfil Google',
    signatureLabel: 'Diseño redondeado clásico con botón de extensiones en la barra derecha',
    icon: ChromeBrandIcon
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    shortName: 'Edge',
    store: 'Edge Add-ons',
    accent: '#00B4D8',
    glow: 'rgba(0, 180, 216, 0.34)',
    shellBg: 'linear-gradient(155deg, rgba(10,34,48,0.95) 0%, rgba(7,15,26,0.98) 100%)',
    topBarBg: '#142230',
    pillText: 'Mica Fluent + Barra lateral derecha',
    signatureLabel: 'Acabado cristal Fluent de Windows 11 con panel acoplado en el borde derecho',
    icon: EdgeBrandIcon
  },
  {
    id: 'brave',
    name: 'Brave',
    shortName: 'Brave',
    store: 'Escudos & MV3',
    accent: '#FB542B',
    glow: 'rgba(251, 84, 43, 0.36)',
    shellBg: 'linear-gradient(155deg, rgba(36,18,16,0.95) 0%, rgba(12,11,16,0.98) 100%)',
    topBarBg: '#20181A',
    pillText: 'Brave Shields Activos • Cero rastreo',
    signatureLabel: 'Integración junto a Brave Shields con bloqueador nativo y puente local',
    icon: BraveBrandIcon
  },
  {
    id: 'opera',
    name: 'Opera / GX',
    shortName: 'Opera',
    store: 'Opera Add-ons',
    accent: '#FF1B2D',
    glow: 'rgba(255, 27, 45, 0.36)',
    shellBg: 'linear-gradient(155deg, rgba(34,11,18,0.95) 0%, rgba(11,9,16,0.98) 100%)',
    topBarBg: '#1B1117',
    pillText: 'Sidebar lateral neón + Acceso rápido',
    signatureLabel: 'Barra lateral vertical característica de Opera / Opera GX con acento carmesí',
    icon: OperaBrandIcon
  }
];

const DEMO_SCENARIOS: Record<
  DemoScenarioId,
  {
    id: DemoScenarioId;
    tab: TabId;
    label: string;
    url: string;
    title: string;
    author: string;
    badge: string;
    folder: string;
    accent: string;
    gradient: string;
    qualities: string[];
  }
> = {
  youtube: {
    id: 'youtube',
    tab: 'youtube',
    label: 'YouTube',
    url: 'youtube.com/watch?v=demo4kUHD',
    title: 'Cyberpunk Tokyo 4K HDR — 60 FPS Cinematic',
    author: 'Ultra Vision Studio • 08:42',
    badge: '4K 60fps',
    folder: 'YouTube',
    accent: '#FF2E4D',
    gradient: 'linear-gradient(135deg, #FF2E4D 0%, #FF6B4A 100%)',
    qualities: ['4K MP4', '1080p', 'MP3 320k']
  },
  instagram: {
    id: 'instagram',
    tab: 'instagram',
    label: 'Instagram',
    url: 'instagram.com/reel/Cx9DemoNative/',
    title: 'Reel & Historia en Resolución Original Sin Compresión',
    author: '@estudio.creativo • Nativo HD',
    badge: 'SIN COMPRESIÓN',
    folder: 'Instagram',
    accent: '#EC4899',
    gradient: 'linear-gradient(135deg, #F59E0B 0%, #EC4899 52%, #A855F7 100%)',
    qualities: ['Original HD', 'Solo Audio']
  },
  twitter: {
    id: 'twitter',
    tab: 'twitter',
    label: 'X (GIF)',
    url: 'x.com/motiondesign/status/189024',
    title: 'Animación Liquid Glass — Enlace .gif directo para Discord',
    author: '@motiondesign • GIF 60fps',
    badge: 'GIF DIRECTO',
    folder: 'X (Twitter)',
    accent: '#F4F7FB',
    gradient: 'linear-gradient(135deg, #F8FAFC 0%, #94A3B8 55%, #334155 100%)',
    qualities: ['Copiar .GIF', 'MP4 HD']
  }
};

const QUICK_FEATURES = [
  {
    icon: Zap,
    title: 'Detección en 1 clic',
    desc: 'Captura el medio activo sin copiar enlaces.'
  },
  {
    icon: RefreshCw,
    title: 'Puente directo Rust',
    desc: 'Envía directo a yt-dlp, FFmpeg y Deno locales.'
  },
  {
    icon: ShieldCheck,
    title: 'Manifest V3 privado',
    desc: 'Comunicación local sin servidores externos.'
  },
  {
    icon: FolderOpen,
    title: 'Carpetas independientes',
    desc: 'Respeta la subcarpeta de cada red social.'
  }
];

const ROADMAP_MILESTONES = [
  {
    phase: 'CANAL ACTIVO • GITHUB',
    title: 'Actualizaciones Globales GitHub',
    desc: 'Publicado en Lunysse/MediaDownloader-Ultra con manifiesto latest.json y verificación SHA-256 automática.',
    progress: 100,
    status: 'Publicado en GitHub',
    accent: '#10B981'
  },
  {
    phase: 'EN DESARROLLO ACTIVO',
    title: 'Extensión Oficial v1.0',
    desc: 'Compatibilidad nativa con Google Chrome, Microsoft Edge, Brave y Opera mediante popup Liquid Glass.',
    progress: 60,
    status: 'Prototipo UI',
    accent: '#22D3EE'
  },
  {
    phase: 'PRÓXIMA TEMPORADA',
    title: 'Edición Año Nuevo (Enero)',
    desc: 'Tema interactivo de Año Nuevo con fuegos artificiales en Canvas acelerado, acentos dorados y selector estacional.',
    progress: 75,
    status: 'Preparando',
    accent: '#F59E0B'
  }
];

export function UpcomingUpdatesTab() {
  const [selectedBrowser, setSelectedBrowser] = useState<BrowserId>('chrome');
  const [scenarioId, setScenarioId] = useState<DemoScenarioId>('youtube');
  const [selectedQuality, setSelectedQuality] = useState<string>('4K MP4');
  const [simState, setSimState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [simProgress, setSimProgress] = useState(0);
  const simTimerRef = useRef<number | null>(null);

  const browser = BROWSERS.find((b) => b.id === selectedBrowser) || BROWSERS[0];
  const scenario = DEMO_SCENARIOS[scenarioId];
  const ActiveBrowserIcon = browser.icon;

  useEffect(() => {
    setSelectedQuality(scenario.qualities[0]);
    setSimState('idle');
    setSimProgress(0);
    if (simTimerRef.current) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
  }, [scenarioId, scenario.qualities]);

  useEffect(() => {
    return () => {
      if (simTimerRef.current) window.clearInterval(simTimerRef.current);
    };
  }, []);

  const handleSimulateClick = () => {
    if (simState === 'sending') return;
    if (simTimerRef.current) window.clearInterval(simTimerRef.current);
    setSimState('sending');
    setSimProgress(14);
    let current = 14;
    simTimerRef.current = window.setInterval(() => {
      current += Math.floor(Math.random() * 18) + 16;
      if (current >= 100) {
        setSimProgress(100);
        setSimState('done');
        if (simTimerRef.current) {
          window.clearInterval(simTimerRef.current);
          simTimerRef.current = null;
        }
      } else {
        setSimProgress(current);
      }
    }, 170);
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-12 gap-4"
    >
      {/* Cabecera minimalista + selector de los 4 navegadores */}
      <BentoCard tone="dark" className="col-span-12 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-30 transition-colors duration-500"
          style={{ background: `radial-gradient(circle, ${browser.accent}66, transparent 70%)` }}
        />

        <div className="relative z-10 grid grid-cols-12 gap-5 items-center">
          <div className="col-span-12 lg:col-span-6 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <GlassBadge className="text-cyan-200">Extensión v1.0</GlassBadge>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-white/[0.06] border border-white/10 text-slate-300">
                MANIFEST V3 • LOCALHOST
              </span>
            </div>

            <h2 className="text-2xl font-semibold text-white tracking-tight leading-tight">
              MediaDownloader Ultra{' '}
              <span
                className="font-editorial text-[1.15em] bg-clip-text text-transparent"
                style={{ backgroundImage: 'var(--brand-gradient)' }}
              >
                en tu navegador
              </span>
            </h2>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-xl">
              Captura videos 4K, Reels, Historias y GIFs sin copiar enlaces. Elige un navegador para previsualizar su diseño nativo.
            </p>
          </div>

          {/* Selector minimalista con iconos oficiales de Chrome, Edge, Brave y Opera */}
          <div className="col-span-12 lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {BROWSERS.map((b) => {
              const Icon = b.icon;
              const active = selectedBrowser === b.id;
              return (
                <motion.button
                  key={b.id}
                  type="button"
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={buttonTap}
                  onClick={() => setSelectedBrowser(b.id)}
                  className={`relative rounded-2xl p-3 border text-center transition-all cursor-pointer flex flex-col items-center gap-2 ${
                    active
                      ? 'bg-white/[0.11] border-white/30'
                      : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.07]'
                  }`}
                  style={
                    active
                      ? {
                          borderColor: `${b.accent}88`,
                          boxShadow: `0 12px 26px -12px ${b.glow}, inset 0 1px 0 rgba(255,255,255,0.22)`
                        }
                      : undefined
                  }
                >
                  <span className="w-10 h-10 rounded-xl bg-black/45 border border-white/10 flex items-center justify-center">
                    <Icon className="w-6 h-6" />
                  </span>
                  <div className="min-w-0 w-full">
                    <p className="text-xs font-semibold text-white truncate">{b.shortName}</p>
                    <p className="text-[10px] text-slate-400 truncate">{b.store}</p>
                  </div>
                  {active && (
                    <motion.span
                      layoutId="active-browser-dot"
                      className="w-1.5 h-1.5 rounded-full absolute top-2.5 right-2.5"
                      style={{ backgroundColor: b.accent, boxShadow: `0 0 10px ${b.accent}` }}
                    />
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>
      </BentoCard>

      {/* Vista previa diferenciada por navegador + Resumen técnico compacto */}
      <BentoCard tone="dark" className="col-span-12 lg:col-span-8 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-xl bg-black/40 border flex items-center justify-center shrink-0"
              style={{ borderColor: `${browser.accent}66`, boxShadow: `0 0 16px ${browser.glow}` }}
            >
              <ActiveBrowserIcon className="w-5 h-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">{browser.name}</h3>
                <span
                  className="px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold border"
                  style={{
                    color: '#FFFFFF',
                    backgroundColor: `${browser.accent}28`,
                    borderColor: `${browser.accent}66`
                  }}
                >
                  {browser.pillText}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{browser.signatureLabel}</p>
            </div>
          </div>

          <GlassTabs
            aria-label="Escenario de demostración"
            size="sm"
            value={scenarioId}
            onValueChange={setScenarioId}
            highlightClassName="bg-[#1E293B] ring-1 ring-white/25"
            options={(['youtube', 'instagram', 'twitter'] as const).map((id) => ({
              value: id,
              label: DEMO_SCENARIOS[id].label,
              icon: <PlatformIcon tab={DEMO_SCENARIOS[id].tab} className="w-3.5 h-3.5" />
            }))}
          />
        </div>

        {/* Ventana de navegador dinámica según Chrome / Edge / Brave / Opera */}
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedBrowser}
            initial={{ opacity: 0, y: 8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl border overflow-hidden shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] flex"
            style={{
              borderColor: `${browser.accent}45`,
              background: browser.shellBg
            }}
          >
            {/* Opera / GX: Rail vertical izquierdo característico */}
            {selectedBrowser === 'opera' && (
              <div
                aria-label="Barra lateral de Opera"
                className="w-10 shrink-0 bg-[#130A0F] border-r border-[#FF1B2D]/35 py-3 flex flex-col items-center justify-between"
              >
                <div className="flex flex-col items-center gap-2.5">
                  <OperaBrandIcon className="w-4 h-4" />
                  <span className="w-5 h-[2px] rounded-full bg-[#FF1B2D] shadow-[0_0_8px_#FF1B2D]" />
                  <span className="w-5 h-5 rounded-lg bg-white/10 border border-white/10 flex items-center justify-center">
                    <Sparkles className="w-2.5 h-2.5 text-rose-300" />
                  </span>
                  <span className="w-5 h-5 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center">
                    <Globe className="w-2.5 h-2.5 text-slate-400" />
                  </span>
                </div>
                <span className="w-4 h-4 rounded-md bg-[#FF1B2D]/25 border border-[#FF1B2D]/60 flex items-center justify-center">
                  <BrandMark className="w-2.5 h-2.5" festive={false} />
                </span>
              </div>
            )}

            <div className="flex-1 min-w-0 flex flex-col">
              {/* Tira de pestañas superior personalizada por navegador */}
              <div
                className="px-3 pt-2 pb-0 flex items-end justify-between gap-2 border-b border-white/[0.07]"
                style={{ backgroundColor: browser.topBarBg }}
              >
                <div className="flex items-end gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 pb-2 pr-1 shrink-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500/75" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400/75" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/75" />
                  </div>

                  {/* Pestaña activa con silueta propia */}
                  <div
                    className={`px-3 py-1.5 text-[10px] font-medium text-white flex items-center gap-1.5 max-w-[190px] truncate border-t border-x border-white/10 ${
                      selectedBrowser === 'chrome'
                        ? 'rounded-t-xl bg-[#0D1322]'
                        : selectedBrowser === 'edge'
                        ? 'rounded-t-lg bg-[#0B1724] border-t-2'
                        : selectedBrowser === 'brave'
                        ? 'rounded-t-md bg-[#121017]'
                        : 'rounded-t-sm bg-[#160D14] border-t-2'
                    }`}
                    style={
                      selectedBrowser === 'edge' || selectedBrowser === 'opera'
                        ? { borderTopColor: browser.accent }
                        : undefined
                    }
                  >
                    <PlatformIcon tab={scenario.tab} className="w-3 h-3 shrink-0" />
                    <span className="truncate">{scenario.title}</span>
                  </div>
                </div>

                {/* Insignia superior derecha distintiva */}
                <span className="pb-1.5 hidden sm:inline-flex items-center gap-1 text-[9px] font-mono text-slate-300/80">
                  {selectedBrowser === 'chrome' && 'Chrome Profile'}
                  {selectedBrowser === 'edge' && 'Windows Mica'}
                  {selectedBrowser === 'brave' && 'Private Shields'}
                  {selectedBrowser === 'opera' && 'GX Sidebar'}
                </span>
              </div>

              {/* Barra de direcciones / Toolbar diferenciada */}
              <div
                className="px-3 py-2 flex items-center gap-2 border-b border-white/10"
                style={{ backgroundColor: browser.topBarBg }}
              >
                {/* Omnibox */}
                <div
                  className={`flex-1 min-w-0 px-3 py-1 bg-black/45 border flex items-center gap-2 text-[11px] font-mono text-slate-300 ${
                    selectedBrowser === 'chrome' || selectedBrowser === 'edge'
                      ? 'rounded-full border-white/10'
                      : 'rounded-lg border-white/15'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="truncate">https://{scenario.url}</span>

                  {/* Brave: Insignia integrada de Brave Shields en la barra */}
                  {selectedBrowser === 'brave' && (
                    <span className="ml-auto shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FB542B]/20 border border-[#FB542B]/50 text-[9px] font-semibold text-orange-200">
                      <ShieldCheck className="w-2.5 h-2.5 text-[#FB542B]" />
                      <span>12 bloq.</span>
                    </span>
                  )}
                </div>

                {/* Botón de extensiones + nuestra extensión anclada */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedBrowser === 'chrome' && (
                    <span className="w-7 h-7 rounded-full bg-white/[0.06] flex items-center justify-center text-slate-300">
                      <Layers className="w-3.5 h-3.5" />
                    </span>
                  )}

                  <motion.div
                    animate={{ scale: [1, 1.07, 1] }}
                    transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="relative w-7 h-7 rounded-lg bg-white/[0.10] border flex items-center justify-center"
                    style={{
                      borderColor: `${browser.accent}88`,
                      boxShadow: `0 0 14px ${browser.glow}`
                    }}
                  >
                    <BrandMark className="w-4 h-4" festive={false} />
                    <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-400 text-[#04120B] text-[9px] font-bold flex items-center justify-center">
                      1
                    </span>
                  </motion.div>

                  {selectedBrowser === 'edge' && (
                    <span
                      className="px-2 py-1 rounded-full text-[9px] font-semibold text-cyan-200 border border-cyan-400/40 bg-cyan-500/15"
                    >
                      Split
                    </span>
                  )}
                </div>
              </div>

              {/* Contenido minimalista del navegador + Popup interactivo */}
              <div className="flex flex-1">
                <div className="flex-1 p-4 grid grid-cols-12 gap-4 items-center">
                  {/* Reproductor minimalista detrás */}
                  <div className="col-span-12 md:col-span-5 space-y-2">
                    <div
                      className="aspect-video rounded-xl border border-white/10 relative overflow-hidden flex items-center justify-center"
                      style={{
                        background: `radial-gradient(circle at 30% 25%, ${scenario.accent}36, rgba(9,13,25,0.92) 75%)`
                      }}
                    >
                      <div className="w-10 h-10 rounded-full bg-black/60 border border-white/20 flex items-center justify-center text-white">
                        <Play className="w-4 h-4 ml-0.5" />
                      </div>
                      <span
                        className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold text-white border border-white/20"
                        style={{ background: scenario.gradient }}
                      >
                        Detectado 1-Clic
                      </span>
                    </div>
                    <div className="h-2 w-4/5 rounded-full bg-white/10" />
                    <div className="h-1.5 w-1/2 rounded-full bg-white/[0.06]" />
                  </div>

                  {/* Popup flotante Liquid Glass WebGL2 */}
                  <div className="col-span-12 md:col-span-7">
                    <GlassCard
                      material="clear"
                      tint={0.58}
                      blur={5}
                      className="rounded-2xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <div className="flex items-center gap-2">
                          <BrandMark className="w-5 h-5" festive={false} />
                          <div>
                            <p className="text-[11px] font-semibold text-white leading-none">
                              MediaDownloader Ultra
                            </p>
                            <p className="text-[9px] text-emerald-300 flex items-center gap-1 mt-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              Conectado vía {browser.shortName}
                            </p>
                          </div>
                        </div>
                        <span
                          className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold text-white"
                          style={{ background: scenario.gradient }}
                        >
                          {scenario.badge}
                        </span>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span
                          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border border-white/15"
                          style={{ backgroundColor: `${scenario.accent}22`, color: scenario.accent }}
                        >
                          <PlatformIcon tab={scenario.tab} className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white leading-snug line-clamp-1">
                            {scenario.title}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5">{scenario.author}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {scenario.qualities.map((q) => {
                          const active = selectedQuality === q;
                          return (
                            <button
                              key={q}
                              type="button"
                              onClick={() => setSelectedQuality(q)}
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border transition cursor-pointer ${
                                active
                                  ? 'text-white border-transparent'
                                  : 'bg-white/[0.05] text-slate-300 border-white/10 hover:bg-white/[0.10]'
                              }`}
                              style={active ? { background: scenario.gradient } : undefined}
                            >
                              {q}
                            </button>
                          );
                        })}
                      </div>

                      <div className="space-y-1.5">
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.015 }}
                          whileTap={buttonTap}
                          onClick={handleSimulateClick}
                          className="w-full py-2 rounded-full text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
                          style={{ background: scenario.gradient }}
                        >
                          {simState === 'done' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>¡Enviado! • Repetir demo</span>
                            </>
                          ) : simState === 'sending' ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Enviando... {simProgress}%</span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5" />
                              <span>Probar captura ({selectedQuality})</span>
                            </>
                          )}
                        </motion.button>

                        {simState !== 'idle' && (
                          <div className="space-y-1">
                            <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                              <motion.div
                                className="h-full rounded-full"
                                style={{ background: scenario.gradient }}
                                initial={{ width: 0 }}
                                animate={{ width: `${simProgress}%` }}
                                transition={{ duration: 0.18 }}
                              />
                            </div>
                            <p className="text-[9px] font-mono text-slate-400 flex items-center justify-between">
                              <span>Carpeta: {scenario.folder}</span>
                              <span>{simProgress}%</span>
                            </p>
                          </div>
                        )}
                      </div>
                    </GlassCard>
                  </div>
                </div>

                {/* Edge: barra lateral derecha característica */}
                {selectedBrowser === 'edge' && (
                  <div
                    aria-label="Barra derecha de Edge"
                    className="hidden sm:flex w-9 shrink-0 bg-[#0B1824] border-l border-cyan-400/25 py-3 flex-col items-center gap-2.5"
                  >
                    <EdgeBrandIcon className="w-4 h-4" />
                    <span className="w-5 h-5 rounded-lg bg-cyan-400/15 border border-cyan-300/40 flex items-center justify-center">
                      <BrandMark className="w-3 h-3" festive={false} />
                    </span>
                    <span className="w-5 h-5 rounded-lg bg-white/[0.05] border border-white/10 flex items-center justify-center">
                      <Download className="w-2.5 h-2.5 text-slate-300" />
                    </span>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </BentoCard>

      {/* Panel lateral compacto de ventajas */}
      <BentoCard tone="sky" className="col-span-12 lg:col-span-4 flex flex-col justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="w-8 h-8 rounded-xl flex items-center justify-center border"
            style={{
              backgroundColor: 'var(--brand-soft)',
              borderColor: 'var(--brand-border)',
              color: 'var(--brand)'
            }}
          >
            <RocketIcon className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-white">Arquitectura limpia</h3>
            <p className="text-[11px] text-slate-400">Minimalista, rápida y privada</p>
          </div>
        </div>

        <div className="space-y-2">
          {QUICK_FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl bg-black/30 border border-white/10 px-3 py-2.5 flex items-center gap-3"
              >
                <span
                  className="w-7 h-7 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0"
                  style={{ color: 'var(--brand)' }}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white leading-tight">{item.title}</p>
                  <p className="text-[11px] text-slate-400 leading-snug mt-0.5">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-3 py-2 flex items-center justify-between text-[11px] text-slate-300">
          <span>Compatibilidad</span>
          <span className="font-mono font-semibold text-cyan-200">Chromium MV3</span>
        </div>
      </BentoCard>

      {/* Hoja de ruta actualizada (GitHub activo 100%) */}
      <BentoCard tone="light" className="col-span-12 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Hoja de ruta y estado del ecosistema</h3>
            <p className="text-xs text-slate-400">
              Progreso real sincronizado con Lunysse/MediaDownloader-Ultra
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/15 border border-emerald-400/35 text-emerald-200">
            GITHUB RELEASES ACTIVO
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {ROADMAP_MILESTONES.map((m, idx) => (
            <motion.div
              key={m.title}
              whileHover={interactiveCardHover}
              className="rounded-2xl bg-black/30 border border-white/10 p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[10px] font-mono font-bold tracking-wider"
                    style={{ color: m.accent }}
                  >
                    {m.phase}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                    style={{
                      backgroundColor: `${m.accent}18`,
                      borderColor: `${m.accent}50`,
                      color: m.progress === 100 ? '#A7F3D0' : '#E2E8F0'
                    }}
                  >
                    {m.status}
                  </span>
                </div>
                <h4 className="text-sm font-semibold text-white">{m.title}</h4>
                <p className="text-xs text-slate-300 leading-relaxed">{m.desc}</p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>{m.progress === 100 ? 'Estado completado' : 'Avance estimado'}</span>
                  <span style={{ color: m.accent }}>{m.progress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ backgroundColor: m.accent }}
                    initial={{ width: 0 }}
                    animate={{ width: `${m.progress}%` }}
                    transition={{
                      duration: 0.9,
                      delay: 0.12 + idx * 0.1,
                      ease: motionTokens.easing.smooth
                    }}
                  />
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </BentoCard>
    </motion.div>
  );
}
