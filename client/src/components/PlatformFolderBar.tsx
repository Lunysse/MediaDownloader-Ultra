import { useState } from 'react';
import { motion } from 'framer-motion';
import { FolderOpen, Loader2, RefreshCw } from 'lucide-react';
import { buttonTap } from '../design/motionTokens';
import { api, formatApiError } from '../services/api';
import type { AppConfig, PlatformKey } from '../types/media';

interface PlatformFolderBarProps {
  platform: PlatformKey;
  label: string;
  config: AppConfig;
  onConfigUpdated: (cfg: AppConfig) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function PlatformFolderBar({
  platform,
  label,
  config,
  onConfigUpdated,
  onNotify
}: PlatformFolderBarProps) {
  const [picking, setPicking] = useState(false);

  const customDir = config.customPlatformDirs?.[platform];
  const effectiveDir = config.platformDirs?.[platform] || config.downloadDir || 'Carpeta dedicada';
  const isCustom = Boolean(customDir);

  const handlePickFolder = async () => {
    setPicking(true);
    try {
      const picked = await api.pickFolder(effectiveDir);
      if (picked.selected) {
        const updated = await api.updatePlatformDir(platform, picked.selected);
        onConfigUpdated(updated.config);
        onNotify(`Carpeta independiente de ${label} guardada.`, 'success');
      }
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo seleccionar la carpeta'), 'error');
    } finally {
      setPicking(false);
    }
  };

  const handleReset = async () => {
    try {
      const updated = await api.updatePlatformDir(platform, null);
      onConfigUpdated(updated.config);
      onNotify(`Carpeta de ${label} restablecida a su carpeta dedicada por defecto.`, 'info');
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo restablecer la carpeta'), 'error');
    }
  };

  const handleOpen = async () => {
    try {
      await api.openFolder(effectiveDir);
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir la carpeta'), 'error');
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3.5 border-t border-white/[0.08]">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="w-7 h-7 rounded-full border flex items-center justify-center shrink-0"
          style={{
            backgroundColor: 'var(--brand-soft)',
            borderColor: 'var(--brand-border)',
            color: 'var(--brand)'
          }}
        >
          <FolderOpen className="w-3.5 h-3.5" />
        </span>
        <span className="text-[11px] font-medium text-slate-400 shrink-0">Destino {label}:</span>
        <span
          title={effectiveDir}
          className="text-[11px] font-mono text-slate-200 truncate bg-black/35 border border-white/[0.09] rounded-full px-3 py-1"
        >
          {effectiveDir}
        </span>
        {isCustom && (
          <span
            className="hidden lg:inline-block shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border"
            style={{
              backgroundColor: 'var(--brand-soft)',
              borderColor: 'var(--brand-border)',
              color: 'var(--brand)'
            }}
          >
            Personalizada
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <motion.button
          type="button"
          whileTap={buttonTap}
          disabled={picking}
          onClick={handlePickFolder}
          className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-60 border border-white/[0.1] text-xs font-semibold text-white flex items-center gap-1.5 transition cursor-pointer"
        >
          {picking ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--brand)' }} />
          ) : (
            <FolderOpen className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
          )}
          <span>{picking ? 'Abriendo...' : 'Elegir carpeta'}</span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={buttonTap}
          onClick={handleOpen}
          title="Abrir esta carpeta en el Explorador"
          className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.16] border border-white/[0.09] text-slate-200 hover:text-white flex items-center justify-center transition cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5" />
        </motion.button>

        {isCustom && (
          <motion.button
            type="button"
            whileTap={buttonTap}
            onClick={handleReset}
            title="Volver a la subcarpeta dedicada por defecto"
            className="w-8 h-8 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 text-rose-200 flex items-center justify-center transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </motion.button>
        )}
      </div>
    </div>
  );
}
