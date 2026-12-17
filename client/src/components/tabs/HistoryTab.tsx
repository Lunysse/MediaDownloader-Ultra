import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { FolderOpen, Play, Scissors, Search, Settings2, Trash2 } from 'lucide-react';
import { buttonTap, motionTokens, staggerContainerVariants } from '../../design/motionTokens';
import { api, formatApiError } from '../../services/api';
import type { AppConfig, HistoryItem } from '../../types/media';
import { BentoCard } from '../motion/BentoCard';
import { PlatformBreakdownChart } from '../motion/PlatformBreakdownChart';
import { RollingNumber } from '../motion/RollingNumber';

interface Props {
  history: HistoryItem[];
  config: AppConfig;
  onOpenInAlune?: (filePath: string, title?: string, sourcePlatform?: string) => void;
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function HistoryTab({ history, config, onOpenInAlune, onConfigUpdated, onNotify }: Props) {
  const [query, setQuery] = useState('');
  const [downloadDir, setDownloadDir] = useState(config.downloadDir);

  useEffect(() => {
    if (config.downloadDir) {
      setDownloadDir(config.downloadDir);
    }
  }, [config.downloadDir]);

  const filtered = history.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.title || '').toLowerCase().includes(q) ||
      (item.artist || '').toLowerCase().includes(q) ||
      (item.fileName || '').toLowerCase().includes(q)
    );
  });

  const handleSaveConfig = async (nextConcurrent?: number, overrideDir?: string) => {
    try {
      const res = await api.updateConfig({
        downloadDir: overrideDir ?? (downloadDir || undefined),
        maxConcurrent: nextConcurrent ?? config.maxConcurrent
      });
      onConfigUpdated(res.config);
      onNotify('Configuración guardada.', 'success');
    } catch (err) {
      onNotify(formatApiError(err, 'Error guardando configuración'), 'error');
    }
  };

  const handleBrowseDefaultDir = async () => {
    try {
      const picked = await api.pickFolder(downloadDir || config.downloadDir);
      if (picked.selected) {
        setDownloadDir(picked.selected);
        await handleSaveConfig(undefined, picked.selected);
      }
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir el selector de carpeta'), 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteHistoryItem(id);
      onNotify('Elemento eliminado del historial.', 'info');
    } catch (err) {
      onNotify(formatApiError(err, 'Error eliminando elemento'), 'error');
    }
  };

  const handleClear = async () => {
    try {
      await api.clearHistory();
      onNotify('Historial limpiado.', 'info');
    } catch (err) {
      onNotify(formatApiError(err, 'Error limpiando historial'), 'error');
    }
  };

  const handleOpenFolder = async (p?: string) => {
    try {
      const res = await api.openFolder(p);
      if (res.message) onNotify(res.message, 'info');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir la ubicación del archivo'), 'error');
    }
  };

  const handlePlaySystem = async (filePath: string) => {
    try {
      await api.openFile(filePath);
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir en el reproductor de tu PC'), 'error');
    }
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-12 gap-4"
    >
      <BentoCard tone="light" className="col-span-12 lg:col-span-7 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-2">
              <Settings2 className="w-4 h-4" style={{ color: 'var(--brand)' }} />
              <span>Carpeta Raíz por Defecto y Concurrencia</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
              Cada menú crea su propia carpeta independiente (<span className="font-mono text-slate-300">YouTube</span>,{' '}
              <span className="font-mono text-slate-300">TikTok</span>,{' '}
              <span className="font-mono text-slate-300">Spotify</span>,{' '}
              <span className="font-mono text-slate-300">X (Twitter)</span>,{' '}
              <span className="font-mono text-slate-300">Facebook</span>,{' '}
              <span className="font-mono text-slate-300">Instagram</span>,{' '}
              <span className="font-mono text-slate-300">Web Universal</span>,{' '}
              <span className="font-mono text-slate-300">GIFs</span>,{' '}
              <span className="font-mono text-slate-300">Alune Studio</span>) o la ruta personalizada que elijas en cada pestaña.
            </p>
          </div>
          <motion.button
            type="button"
            whileTap={buttonTap}
            onClick={() => handleOpenFolder(config.downloadDir)}
            className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 transition cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
            <span>Abrir raíz</span>
          </motion.button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={downloadDir}
            onChange={(e) => setDownloadDir(e.target.value)}
            placeholder={config.downloadDir || 'Carpeta raíz de descargas'}
            className="flex-1 rounded-full brand-input px-4 py-2.5 text-xs font-mono"
          />
          <motion.button
            type="button"
            whileTap={buttonTap}
            onClick={handleBrowseDefaultDir}
            className="px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/10 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
            <span>Elegir</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={buttonTap}
            onClick={() => handleSaveConfig()}
            className="px-4 py-2.5 rounded-full brand-btn text-xs font-semibold transition cursor-pointer"
          >
            Guardar
          </motion.button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span>Descargas simultáneas en lotes:</span>
          <div className="inline-flex p-1 rounded-full bg-black/40 border border-white/10">
            {[1, 2, 3].map((n) => {
              const active = config.maxConcurrent === n;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => handleSaveConfig(n)}
                  className={`relative px-3.5 py-1 rounded-full font-mono text-xs font-semibold transition cursor-pointer ${
                    active ? '' : 'text-slate-300 hover:text-white'
                  }`}
                  style={active ? { color: 'var(--brand-text)' } : undefined}
                >
                  {active && (
                    <motion.span
                      layoutId="concurrency-pill"
                      transition={motionTokens.spring}
                      className="absolute inset-0 rounded-full brand-pill-active"
                    />
                  )}
                  <span className="relative z-10">{n}x</span>
                </button>
              );
            })}
          </div>
        </div>
      </BentoCard>

      <BentoCard tone="mint" className="col-span-12 lg:col-span-5 flex flex-col justify-between gap-3">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Archivos en historial
            </p>
            <p className="text-3xl font-semibold text-white mt-0.5 tracking-tight">
              <RollingNumber value={history.length} />
            </p>
          </div>
          <span
            className="px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold border"
            style={{
              backgroundColor: 'var(--brand-soft)',
              borderColor: 'var(--brand-border)',
              color: 'var(--brand)'
            }}
          >
            100% local
          </span>
        </div>
        <PlatformBreakdownChart history={history} />
      </BentoCard>

      <BentoCard tone="light" className="col-span-12 space-y-4">
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por título, artista o archivo..."
              className="w-full rounded-full brand-input pl-11 pr-4 py-2.5 text-sm placeholder-slate-500 focus:outline-none"
            />
          </div>

          {history.length > 0 && (
            <motion.button
              type="button"
              whileTap={buttonTap}
              onClick={handleClear}
              className="px-4 py-2.5 rounded-full bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/30 text-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpiar todo</span>
            </motion.button>
          )}
        </div>

        {filtered.length === 0 ? (
          <p className="text-center text-xs text-slate-400 py-10">
            No hay descargas registradas todavía.
          </p>
        ) : (
          <div className="space-y-2">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-black/30 hover:bg-white/[0.06] border border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3 transition"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {item.artist ? `${item.artist} — ${item.title}` : item.title || item.fileName}
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                    {item.format?.toUpperCase()} • {item.quality || 'HD'} • {item.fileSize || 'N/A'} •{' '}
                    {new Date(item.timestamp).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onOpenInAlune && /\.(mp4|mkv|mov|webm|avi|m4v|flv)$/i.test(item.filePath || '') && (
                    <motion.button
                      type="button"
                      whileTap={buttonTap}
                      onClick={() => onOpenInAlune(item.filePath, item.title || item.fileName, item.type)}
                      className="w-8 h-8 rounded-full bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/35 text-purple-200 flex items-center justify-center transition cursor-pointer"
                      title="Editar video en Alune Studio"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                    </motion.button>
                  )}
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={() => handlePlaySystem(item.filePath)}
                    className="w-8 h-8 rounded-full brand-btn flex items-center justify-center transition cursor-pointer"
                    title="Reproducir con el reproductor predeterminado de la PC"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={() => handleOpenFolder(item.filePath)}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition cursor-pointer"
                    title="Abrir ubicación del archivo"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={buttonTap}
                    onClick={() => handleDelete(item.id)}
                    className="w-8 h-8 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 flex items-center justify-center transition cursor-pointer"
                    title="Quitar del historial"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </motion.button>
                </div>
              </div>
            ))}
          </div>
        )}
      </BentoCard>
    </motion.div>
  );
}
