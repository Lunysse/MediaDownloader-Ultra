import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  Download,
  FolderOpen,
  Globe,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles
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
  engine: string;
  accent: string;
  glow: string;
  icon: typeof ChromeBrandIcon;
}> = [
  {
    id: 'chrome',
    name: 'Google Chrome',
    engine: 'Chrome Web Store',
    accent: '#4285F4',
    glow: 'rgba(66, 133, 244, 0.32)',
    icon: ChromeBrandIcon
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    engine: 'Edge Add-ons',
    accent: '#00B4D8',
    glow: 'rgba(0, 180, 216, 0.32)',
    icon: EdgeBrandIcon
  },
  {
    id: 'brave',
    name: 'Brave',
    engine: 'Chromium MV3',
    accent: '#FB542B',
    glow: 'rgba(251, 84, 43, 0.32)',
    icon: BraveBrandIcon
  },
  {
    id: 'opera',
    name: 'Opera',
    engine: 'Opera & Opera GX',
    accent: '#FF1B2D',
    glow: 'rgba(255, 27, 45, 0.32)',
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
    label: 'YouTube 4K',
    url: 'youtube.com/watch?v=demo4kUHD',
    title: 'Cyberpunk Tokyo 4K HDR — 60 FPS Cinematic',
    author: 'Ultra Vision Studio • 08:42',
    badge: '4K 60fps',
    folder: 'downloads\\YouTube',
    accent: '#FF2E4D',
    gradient: 'linear-gradient(135deg, #FF2E4D 0%, #FF6B4A 100%)',
    qualities: ['4K MP4', '1080p', 'MP3 320k']
  },
  instagram: {
    id: 'instagram',
    tab: 'instagram',
    label: 'Instagram Reel',
    url: 'instagram.com/reel/Cx9DemoNative/',
    title: 'Reel & Historia en Resolución Original Sin Compresión',
    author: '@estudio.creativo • Nativo HD',
    badge: 'SIN COMPRESIÓN',
    folder: 'downloads\\Instagram',
    accent: '#EC4899',
    gradient: 'linear-gradient(135deg, #F59E0B 0%, #EC4899 52%, #A855F7 100%)',
    qualities: ['Original HD', 'Solo Audio']
  },
  twitter: {
    id: 'twitter',
    tab: 'twitter',
    label: 'X GIF Directo',
    url: 'x.com/motiondesign/status/189024',
    title: 'Animación Liquid Glass — Enlace .gif listo para Discord',
    author: '@motiondesign • GIF 60fps',
    badge: 'GIF DIRECTO',
    folder: 'downloads\\X (Twitter)',
    accent: '#F4F7FB',
    gradient: 'linear-gradient(135deg, #F8FAFC 0%, #94A3B8 55%, #334155 100%)',
    qualities: ['Copiar .GIF', 'MP4 HD']
  }
};

const EXTENSION_PILLARS = [
  {
    icon: Download,
    title: 'Detección automática en 1 clic',
    desc: 'Un botón sutil sobre el reproductor y el icono en tu barra detectan videos, Reels, Historias y GIFs sin copiar enlaces.'
  },
  {
    icon: RefreshCw,
    title: 'Puente directo con la app en Rust',
    desc: 'Envía la descarga en milisegundos al motor local (yt-dlp + FFmpeg + Deno) usando tus carpetas independientes por plataforma.'
  },
  {
    icon: ShieldCheck,
    title: 'Privacidad 100% local (Manifest V3)',
    desc: 'Sin servidores intermedios, sin rastreo ni anuncios. Toda la comunicación ocurre exclusivamente en localhost.'
  },
  {
    icon: FolderOpen,
    title: 'Respeta tu organización automática',
    desc: 'Cada enlace capturado desde el navegador cae automáticamente en su subcarpeta (YouTube, Facebook, Instagram, X, etc.).'
  }
];

const ROADMAP_MILESTONES = [
  {
    phase: 'PRÓXIMA TEMPORADA',
    title: 'Edición Año Nuevo (Enero)',
    desc: 'Tema interactivo de Año Nuevo con fuegos artificiales en Canvas acelerado, acentos dorados y selector estacional.',
    progress: 75,
    status: 'Preparando',
    accent: '#F59E0B'
  },
  {
    phase: 'EN DESARROLLO ACTIVO',
    title: 'Extensión Oficial v1.0',
    desc: 'Compatibilidad completa para Google Chrome, Microsoft Edge, Brave y Opera con popup Liquid Glass y descarga en 1 clic.',
    progress: 55,
    status: 'Prototipo UI',
    accent: '#22D3EE'
  },
  {
    phase: 'INFRAESTRUCTURA LISTA',
    title: 'Actualizaciones Globales GitHub',
    desc: 'Despliegue global en 1 clic desde GitHub Releases con verificación criptográfica SHA-256 automática.',
    progress: 90,
    status: 'Pendiente de repo',
    accent: '#A855F7'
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
    setSimProgress(12);
    let current = 12;
    simTimerRef.current = window.setInterval(() => {
      current += Math.floor(Math.random() * 18) + 14;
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
    }, 180);
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-12 gap-4"
    >
      {/* Fila 1: Hero de Lanzamiento + Compatibilidad de Navegadores */}
      <BentoCard tone="dark" className="col-span-12 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-30"
          style={{ background: 'var(--brand-gradient)' }}
        />

        <div className="relative z-10 grid grid-cols-12 gap-5 items-center">
          <div className="col-span-12 lg:col-span-7 space-y-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <GlassBadge className="text-cyan-200">Nuevo</GlassBadge>
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono font-bold tracking-wider border"
                style={{
                  backgroundColor: 'var(--brand-soft)',
                  borderColor: 'var(--brand-border)',
                  color: 'var(--brand)'
                }}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse" />
                PRÓXIMAMENTE · EXTENSIÓN OFICIAL
              </span>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold bg-white/[0.06] border border-white/10 text-slate-300">
                MANIFEST V3 · 100% LOCAL
              </span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-tight">
              MediaDownloader Ultra{' '}
              <span
                className="font-editorial text-[1.15em] bg-clip-text text-transparent"
                style={{ backgroundImage: 'var(--brand-gradient)' }}
              >
                en tu navegador
              </span>
            </h2>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
              Muy pronto podrás capturar videos 4K, Reels, Historias, música y GIFs directamente mientras navegas,
              sin copiar ni pegar enlaces. La extensión se conectará de forma instantánea con tu app nativa en Rust.
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {['Descarga en 1 clic', 'Conexión local cifrada', 'Cero anuncios', 'Menos de 1 MB en RAM'].map(
                (tag) => (
                  <span
                    key={tag}
                    className="px-3 py-1 rounded-full text-[11px] font-medium bg-white/[0.05] border border-white/10 text-slate-200"
                  >
                    {tag}
                  </span>
                )
              )}
            </div>
          </div>

          {/* Tarjetas interactivas de los 4 navegadores */}
          <div className="col-span-12 lg:col-span-5">
            <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-2.5 flex items-center justify-between">
              <span>Navegadores compatibles al lanzamiento</span>
              <span className="text-cyan-300">Haz clic para previsualizar</span>
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {BROWSERS.map((b) => {
                const Icon = b.icon;
                const active = selectedBrowser === b.id;
                return (
                  <motion.button
                    key={b.id}
                    type="button"
                    whileHover={{ y: -3, scale: 1.02 }}
                    whileTap={buttonTap}
                    onClick={() => setSelectedBrowser(b.id)}
                    className={`relative rounded-2xl p-3 text-left border transition-all cursor-pointer flex items-center gap-3 overflow-hidden ${
                      active
                        ? 'bg-white/[0.10] border-white/25'
                        : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08] hover:border-white/15'
                    }`}
                    style={
                      active
                        ? {
                            borderColor: `${b.accent}80`,
                            boxShadow: `0 10px 28px -10px ${b.glow}, inset 0 1px 0 rgba(255,255,255,0.2)`
                          }
                        : undefined
                    }
                  >
                    <span className="w-10 h-10 rounded-xl bg-black/40 border border-white/10 flex items-center justify-center shrink-0">
                      <Icon className="w-6 h-6" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{b.name}</p>
                      <p className="text-[10px] text-slate-400 truncate">{b.engine}</p>
                    </div>
                    {active && (
                      <span
                        className="w-2 h-2 rounded-full absolute top-2.5 right-2.5"
                        style={{ backgroundColor: b.accent, boxShadow: `0 0 10px ${b.accent}` }}
                      />
                    )}
                  </motion.button>
                );
              })}
            </div>
          </div>
        </div>
      </BentoCard>

      {/* Fila 2 Izquierda: Maqueta Ilustrativa Interactiva del Navegador + Popup */}
      <BentoCard tone="dark" className="col-span-12 lg:col-span-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Sparkles className="w-3 h-3" />
              <span>Vista previa interactiva • Solo ilustrativo</span>
            </p>
            <h3 className="text-base font-semibold text-white mt-0.5">
              Así se verá en {browser.name}
            </h3>
          </div>

          <GlassTabs
            aria-label="Escenario de demostración"
            size="sm"
            value={scenarioId}
            onValueChange={setScenarioId}
            highlightClassName="bg-[#6366F1]"
            options={(['youtube', 'instagram', 'twitter'] as const).map((id) => ({
              value: id,
              label: DEMO_SCENARIOS[id].label,
              icon: <PlatformIcon tab={DEMO_SCENARIOS[id].tab} className="w-3.5 h-3.5" />
            }))}
          />
        </div>

        {/* Ventana de navegador simulada */}
        <div className="rounded-2xl border border-white/15 bg-[#070B14]/95 overflow-hidden shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]">
          {/* Barra superior del navegador */}
          <div className="px-3.5 py-2.5 bg-white/[0.04] border-b border-white/10 flex items-center gap-3">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            </div>

            {/* Badge navegador activo */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/40 border border-white/10 text-[10px] font-semibold text-slate-200 shrink-0">
              <ActiveBrowserIcon className="w-3.5 h-3.5" />
              <span>{browser.name}</span>
            </div>

            {/* Barra de direcciones */}
            <div className="flex-1 min-w-0 px-3 py-1 rounded-full bg-black/50 border border-white/10 text-[11px] font-mono text-slate-300 flex items-center gap-2 truncate">
              <Globe className="w-3 h-3 text-slate-500 shrink-0" />
              <span className="truncate">https://{scenario.url}</span>
            </div>

            {/* Icono de la extensión en la barra del navegador */}
            <div className="relative shrink-0">
              <motion.div
                animate={{ scale: [1, 1.07, 1] }}
                transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                className="w-7 h-7 rounded-lg bg-white/[0.10] border border-cyan-300/45 flex items-center justify-center shadow-[0_0_14px_rgba(34,211,238,0.45)]"
                title="Extensión MediaDownloader Ultra"
              >
                <BrandMark className="w-4 h-4" />
              </motion.div>
              <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-400 text-[#04120B] text-[9px] font-bold flex items-center justify-center">
                1
              </span>
            </div>
          </div>

          {/* Cuerpo del navegador simulado + Popup flotante Liquid Glass */}
          <div className="relative p-4 sm:p-5 min-h-[290px] bg-gradient-to-br from-[#0A1020] via-[#070B16] to-[#0B1326] grid grid-cols-12 gap-4 items-center">
            {/* Silueta de la página web detrás */}
            <div className="col-span-12 md:col-span-5 space-y-2.5 opacity-80">
              <div
                className="aspect-video rounded-xl border border-white/10 relative overflow-hidden flex items-center justify-center"
                style={{
                  background: `radial-gradient(circle at 30% 25%, ${scenario.accent}38, rgba(9,13,25,0.92) 75%)`
                }}
              >
                <div className="w-11 h-11 rounded-full bg-black/55 border border-white/20 flex items-center justify-center text-white backdrop-blur-md">
                  <Play className="w-4 h-4 ml-0.5" />
                </div>
                <span
                  className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold text-white border border-white/20 backdrop-blur-md"
                  style={{ background: scenario.gradient }}
                >
                  ⚡ Botón 1-Clic detectado
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-5/6 rounded-full bg-white/10" />
                <div className="h-2 w-3/5 rounded-full bg-white/[0.06]" />
              </div>
              <p className="text-[10px] text-slate-500 leading-snug">
                El botón flotante aparece discretamente al detectar contenido multimedia compatible en la pestaña.
              </p>
            </div>

            {/* Popup flotante ilustrativo con GlassCard WebGL2 real sobre gradiente de color */}
            <div className="col-span-12 md:col-span-7">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${selectedBrowser}-${scenarioId}`}
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={motionTokens.snappySpring}
                >
                  <GlassCard
                    material="clear"
                    tint={0.58}
                    blur={5}
                    className="rounded-2xl p-3.5 space-y-3"
                  >
                  {/* Cabecera del popup */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                    <div className="flex items-center gap-2">
                      <BrandMark className="w-5 h-5" />
                      <div>
                        <p className="text-[11px] font-semibold text-white leading-none">
                          MediaDownloader Ultra
                        </p>
                        <p className="text-[9px] text-emerald-300 flex items-center gap-1 mt-0.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          App de escritorio conectada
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

                  {/* Medio detectado */}
                  <div className="flex items-start gap-2.5">
                    <span
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border border-white/15"
                      style={{ backgroundColor: `${scenario.accent}22`, color: scenario.accent }}
                    >
                      <PlatformIcon tab={scenario.tab} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white leading-snug line-clamp-2">
                        {scenario.title}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{scenario.author}</p>
                    </div>
                  </div>

                  {/* Selector rápido de calidad dentro del popup */}
                  <div className="flex flex-wrap gap-1.5">
                    {scenario.qualities.map((q) => {
                      const active = selectedQuality === q;
                      return (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setSelectedQuality(q)}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border transition cursor-pointer ${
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

                  {/* Botón interactivo de simulación */}
                  <div className="space-y-2">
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
                          <span>Simulación completada • Volver a probar</span>
                        </>
                      ) : simState === 'sending' ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Enviando a la app... {simProgress}%</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          <span>Simular descarga ({selectedQuality})</span>
                        </>
                      )}
                    </motion.button>

                    {simState !== 'idle' && (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            className="h-full rounded-full"
                            style={{ background: scenario.gradient }}
                            initial={{ width: 0 }}
                            animate={{ width: `${simProgress}%` }}
                            transition={{ duration: 0.2 }}
                          />
                        </div>
                        <p className="text-[10px] font-mono text-slate-400 flex items-center justify-between">
                          <span>Destino: {scenario.folder}</span>
                          <span>{simProgress}%</span>
                        </p>
                      </div>
                    )}
                  </div>
                  </GlassCard>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 italic">
          * Ejemplo visual ilustrativo e interactivo. La extensión oficial está en preparación y se integrará directamente con esta aplicación.
        </p>
      </BentoCard>

      {/* Fila 2 Derecha: Arquitectura y Beneficios */}
      <BentoCard tone="sky" className="col-span-12 lg:col-span-5 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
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
              <h3 className="text-sm font-semibold text-white">Cómo funcionará la extensión</h3>
              <p className="text-[11px] text-slate-400">Diseñada para velocidad y privacidad real</p>
            </div>
          </div>

          <div className="space-y-2.5">
            {EXTENSION_PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  whileHover={interactiveCardHover}
                  className="rounded-2xl bg-black/30 border border-white/10 p-3 flex items-start gap-3"
                >
                  <span
                    className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0 mt-0.5"
                    style={{ color: 'var(--brand)' }}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">{item.title}</p>
                    <p className="text-[11px] text-slate-300 leading-relaxed mt-0.5">{item.desc}</p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-300">
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span>Estado actual:</span>
          </span>
          <span className="font-mono font-semibold text-cyan-200">Fase de prototipo & arquitectura</span>
        </div>
      </BentoCard>

      {/* Fila 3: Hoja de Ruta de Próximas Entregas */}
      <BentoCard tone="light" className="col-span-12 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Hoja de ruta de próximas entregas</h3>
            <p className="text-xs text-slate-400">
              Lo que viene en camino para MediaDownloader Ultra
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-[10px] font-mono font-semibold bg-white/[0.06] border border-white/10 text-slate-300">
            ROADMAP 2027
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
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.07] border border-white/10 text-slate-200">
                    {m.status}
                  </span>
                </div>
                <h4 className="text-sm font-semibold text-white">{m.title}</h4>
                <p className="text-xs text-slate-300 leading-relaxed">{m.desc}</p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>Avance estimado</span>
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
                      delay: 0.15 + idx * 0.12,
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
