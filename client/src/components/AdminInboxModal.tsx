import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { KeyRound, RefreshCw, X } from 'lucide-react';
import { buttonTap, modalTransition } from '../design/motionTokens';
import { api } from '../services/api';
import type { SuggestionItem } from '../types/media';

interface AdminInboxModalProps {
  open: boolean;
  onClose: () => void;
}

export function AdminInboxModal({ open, onClose }: AdminInboxModalProps) {
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem('lunysse_admin_key') || '');
  const [inputKey, setInputKey] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState<SuggestionItem[]>([]);

  const load = async (key: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getSuggestions(key);
      setItems(res.suggestions || []);
      setUnlocked(true);
      sessionStorage.setItem('lunysse_admin_key', key);
      setAdminKey(key);
    } catch (err) {
      sessionStorage.removeItem('lunysse_admin_key');
      setAdminKey('');
      setUnlocked(false);
      setError(err instanceof Error ? err.message : 'Clave incorrecta');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && adminKey) {
      load(adminKey);
    }
  }, [open]);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!inputKey.trim()) return;
    await load(inputKey.trim());
    setInputKey('');
  };

  const handleLogout = () => {
    sessionStorage.removeItem('lunysse_admin_key');
    setAdminKey('');
    setUnlocked(false);
    setItems([]);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={modalTransition}
            className="liquid-surface-hero rounded-[26px] max-w-lg w-full p-6 space-y-4 max-h-[82vh] flex flex-col text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                Buzón{' '}
                <span
                  className="font-editorial text-lg bg-clip-text text-transparent"
                  style={{ backgroundImage: 'var(--brand-gradient)' }}
                >
                  Privado
                </span>
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!unlocked ? (
              <form onSubmit={handleUnlock} className="space-y-3 py-3">
                <input
                  type="password"
                  value={inputKey}
                  onChange={(e) => setInputKey(e.target.value)}
                  placeholder="Clave de administrador"
                  className="w-full rounded-full brand-input px-4 py-2.5 text-sm text-center font-mono focus:outline-none"
                />
                {error && <p className="text-xs text-rose-400 text-center font-semibold">{error}</p>}
                <motion.button
                  type="submit"
                  whileTap={buttonTap}
                  disabled={loading}
                  className="w-full py-3 rounded-full brand-btn font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loading ? 'Verificando...' : 'Desbloquear Buzón'}</span>
                </motion.button>
              </form>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2.5 pr-1">
                  {items.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 py-10">Aún no hay recomendaciones.</p>
                  ) : (
                    items.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-white">
                            {item.name}
                            {item.contact && (
                              <span
                                className="ml-2 text-[10px] font-mono px-2 py-0.5 rounded-full border"
                                style={{
                                  backgroundColor: 'var(--brand-soft)',
                                  borderColor: 'var(--brand-border)',
                                  color: 'var(--brand)'
                                }}
                              >
                                {item.contact}
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {new Date(item.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 bg-black/35 p-2.5 rounded-xl">
                          {item.message}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs text-slate-400">
                  <span>{items.length} sugerencias</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => load(adminKey)}
                      className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Actualizar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="px-3 py-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 font-semibold cursor-pointer"
                    >
                      Salir
                    </button>
                  </div>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
