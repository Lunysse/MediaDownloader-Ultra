import { useMemo, useState } from 'react';
import { Activity, FolderOpen, HardDrive, Play, RefreshCw } from 'lucide-react';
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs
} from '@/components/liquid-glass';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { api, formatApiError } from '../services/api';
import type { AppConfig, DownloadJob, HistoryItem, TabId } from '../types/media';
import { ActiveJobsBar } from './ActiveJobsBar';
import { BentoCard } from './motion/BentoCard';
import { PlatformBreakdownChart } from './motion/PlatformBreakdownChart';
import { RollingNumber } from './motion/RollingNumber';

interface ContextualPanelProps {
  jobs: DownloadJob[];
  history: HistoryItem[];
  config: AppConfig;
  snowEnabled: boolean;
  animationsEnabled: boolean;
  onToggleSnow: () => void;
  onToggleAnimations: () => void;
  onOpenInAlune?: (filePath: string, title?: string, sourcePlatform?: string) => void;
  onSendToGif?: (filePath: string, title?: string) => void;
  onConfigUpdated: (cfg: AppConfig) => void;
  onDismissJob: (id: string) => void;
  onClearFinishedJobs: () => void;
  onOpenHistory: (tab: TabId) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const CONCURRENCY_OPTIONS = [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' }
] as const;

function parseFileSizeMb(raw?: string): number {
  if (!raw) return 0;
  const m = raw.trim().match(/^([\d.,]+)\s*(kb|mb|gb|b)$/i);
  if (!m) return 0;
  const val = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(val)) return 0;
  const unit = m[2].toLowerCase();
  if (unit === 'gb') return val * 1024;
  if (unit === 'mb') return val;
  if (unit === 'kb') return val / 1024;
  return val / (1024 * 1024);
}

export function ContextualPanel({
  jobs,
  history,
  config,
  snowEnabled,
  animationsEnabled,
  onToggleSnow,
  onToggleAnimations,
  onOpenInAlune,
  onSendToGif,
  onConfigUpdated,
  onDismissJob,
  onClearFinishedJobs,
  onOpenHistory,
  onNotify
}: ContextualPanelProps) {
  const [updatingYtDlp, setUpdatingYtDlp] = useState(false);
  const [savingConcurrent, setSavingConcurrent] = useState(false);

  const handleSetConcurrent = async (val: string) => {
    const n = Number(val);
    if (savingConcurrent || !Number.isFinite(n) || config.maxConcurrent === n) return;
    setSavingConcurrent(true);
    try {
      const res = await api.updateConfig({ maxConcurrent: n });
      if (res.config) onConfigUpdated(res.config);
      onNotify(`Descargas simultáneas ajustadas a ${n}.`, 'info');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo actualizar la concurrencia'), 'error');
    } finally {
      setSavingConcurrent(false);
    }
  };

  const handleUpdateYtDlp = async () => {
    if (updatingYtDlp) return;
    setUpdatingYtDlp(true);
    onNotify('Verificando última versión oficial de yt-dlp (SHA-256)...', 'info');
    try {
      const res = await api.updateYtDlp();
      onNotify(res.message, res.updated ? 'success' : 'info');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo actualizar yt-dlp'), 'error');
    } finally {
      setUpdatingYtDlp(false);
    }
  };

  const activeCount = useMemo(
    () => jobs.filter((j) => !['completed', 'cancelled', 'error'].includes(j.status)).length,
    [jobs]
  );

  const totalMb = useMemo(
    () => history.reduce((acc, item) => acc + parseFileSizeMb(item.fileSize), 0),
    [history]
  );

  const recentItems = useMemo(() => history.slice(0, 4), [history]);

  const handlePlaySystem = async (filePath: string) => {
    try {
      await api.openFile(filePath);
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir en el reproductor de tu PC'), 'error');
    }
  };

  const handleOpenFolder = async (filePath: string) => {
    try {
      await api.openFolder(filePath);
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir la ubicación'), 'error');
    }
  };

  return (
    <aside data-live-activity-anchor="true" className="w-full xl:w-[320px] shrink-0">
      <ActiveJobsBar
        jobs={jobs}
        onDismiss={onDismissJob}
        onClearFinished={onClearFinishedJobs}
        onOpenInAlune={onOpenInAlune}
        onSendToGif={onSendToGif}
        onNotify={onNotify}
      />

      <div className="space-y-4">
      <BentoCard tone="dark" padding="md" className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-full border flex items-center justify-center"
              style={{
                backgroundColor: 'var(--brand-soft)',
                borderColor: 'var(--brand-border)',
                color: 'var(--brand)'
              }}
            >
              <Activity className="w-4 h-4" />
            </span>
            <div>
              <p className="text-xs font-semibold text-white">Pulso de Biblioteca</p>
              <p className="text-[10px] text-slate-400">Datos reales locales</p>
            </div>
          </div>

          {activeCount > 0 && (
            <span className="px-2.5 py-0.5 rounded-full brand-pill-active text-[10px] font-bold">
              {activeCount} activa{activeCount === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Descargas</p>
            <p className="text-2xl font-semibold text-white mt-1 tracking-tight">
              <RollingNumber value={history.length} />
            </p>
          </div>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <HardDrive className="w-3 h-3" style={{ color: 'var(--brand)' }} />
              <span>Volumen</span>
            </p>
            <p
              className="text-2xl font-semibold mt-1 tracking-tight"
              style={{ color: 'var(--brand)' }}
            >
              <RollingNumber
                value={totalMb >= 1024 ? totalMb / 1024 : totalMb}
                decimals={1}
                suffix={totalMb >= 1024 ? 'GB' : 'MB'}
              />
            </p>
          </div>
        </div>

        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
            Distribución por plataforma
          </p>
          <PlatformBreakdownChart history={history} dark />
        </div>

        {/* Controles Liquid Glass reales (WebGL2): Concurrencia, Nieve y Motor yt-dlp */}
        <div className="pt-3 border-t border-white/[0.08] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-300 font-medium">En paralelo</span>
            <GlassTabs
              aria-label="Descargas simultáneas"
              size="sm"
              value={String(config.maxConcurrent || 2)}
              onValueChange={handleSetConcurrent}
              options={CONCURRENCY_OPTIONS}
              highlightClassName="bg-slate-700"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] text-slate-300 font-medium block">Animaciones UI</span>
              <span className="text-[9.5px] text-slate-500 block">
                {animationsEnabled ? 'Efectos Liquid Glass activos' : 'Modo Rendimiento (CPU mínimo)'}
              </span>
            </div>
            <Switch
              checked={animationsEnabled}
              onChange={() => onToggleAnimations()}
              label=""
              theme="dark"
              color="#A855F7"
              size="sm"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-300 font-medium">Nieve navideña</span>
            <Switch
              checked={snowEnabled && animationsEnabled}
              onChange={() => onToggleSnow()}
              label=""
              theme="dark"
              color="#38BDF8"
              size="sm"
            />
          </div>

          <GlassButton
            material="tinted"
            size="sm"
            disabled={updatingYtDlp}
            onClick={handleUpdateYtDlp}
            icon={<RefreshCw className={updatingYtDlp ? 'animate-spin' : ''} />}
            iconPosition="start"
            className="w-full bg-slate-800 text-slate-100 font-semibold"
          >
            {updatingYtDlp ? 'Actualizando yt-dlp...' : 'Actualizar motor yt-dlp'}
          </GlassButton>
        </div>
      </BentoCard>

      <BentoCard tone="light" padding="md" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recientes
          </h3>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenHistory('history')}
              className="text-[11px] font-semibold transition cursor-pointer hover:brightness-125"
              style={{ color: 'var(--brand)' }}
            >
              Ver todo
            </button>
          )}
        </div>

        {recentItems.length === 0 ? (
          <p className="text-xs text-slate-400 py-3 text-center">
            Tus últimas descargas aparecerán aquí para abrirlas o reproducirlas al instante.
          </p>
        ) : (
          <div className="space-y-2">
            {recentItems.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-2 transition"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">
                    {item.artist ? `${item.artist} — ${item.title}` : item.title || item.fileName}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400 truncate">
                    {item.format?.toUpperCase() || 'MEDIA'} • {item.fileSize || 'HD'}
                  </p>
                </div>

                <GlassButtonGroup
                  aria-label="Acciones de descarga reciente"
                  size="sm"
                  material="tinted"
                  className="bg-slate-800 text-white shrink-0"
                >
                  <GlassButtonGroupItem
                    aria-label="Reproducir en el reproductor predeterminado"
                    onClick={() => handlePlaySystem(item.filePath)}
                  >
                    <Play />
                  </GlassButtonGroupItem>
                  <GlassButtonGroupSeparator />
                  <GlassButtonGroupItem
                    aria-label="Abrir carpeta del archivo"
                    onClick={() => handleOpenFolder(item.filePath)}
                  >
                    <FolderOpen />
                  </GlassButtonGroupItem>
                </GlassButtonGroup>
              </div>
            ))}
          </div>
        )}
      </BentoCard>
      </div>
    </aside>
  );
}
