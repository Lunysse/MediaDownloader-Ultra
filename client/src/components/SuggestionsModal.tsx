import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe, Send, X } from 'lucide-react';
import { buttonTap, modalTransition } from '../design/motionTokens';
import { api, formatApiError } from '../services/api';

interface SuggestionsModalProps {
  open: boolean;
  githubIssuesUrl?: string | null;
  onClose: () => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function SuggestionsModal({
  open,
  githubIssuesUrl,
  onClose,
  onNotify
}: SuggestionsModalProps) {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleOpenGitHubIssues = async () => {
    if (!githubIssuesUrl) {
      onNotify(
        'GitHub Issues se activará automáticamente en cuanto vincules tu repositorio en updater.rs.',
        'info'
      );
      return;
    }
    try {
      await api.openTrustedReleaseUrl(githubIssuesUrl);
    } catch (err) {
      onNotify(formatApiError(err, 'No se pudo abrir GitHub Issues'), 'error');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      onNotify('Escribe tu sugerencia antes de enviar.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.submitSuggestion({ name, contact, message });
      onNotify('¡Recomendación enviada con éxito!', 'success');
      setName('');
      setContact('');
      setMessage('');
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al enviar sugerencia', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={modalTransition}
            className="liquid-surface-hero rounded-[26px] max-w-md w-full p-6 space-y-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">
                  Enviar{' '}
                  <span
                    className="font-editorial text-lg bg-clip-text text-transparent"
                    style={{ backgroundImage: 'var(--brand-gradient)' }}
                  >
                    Sugerencia
                  </span>
                </h3>
                <p className="text-xs text-slate-400">¿Qué plataforma o mejora te gustaría ver?</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">¿Encontraste un error o enlace roto?</p>
                <p className="text-[11px] text-slate-400">
                  {githubIssuesUrl
                    ? 'Repórtalo directamente en GitHub Issues para seguimiento público.'
                    : 'Se enlazará a GitHub Issues al vincular tu repositorio.'}
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={buttonTap}
                onClick={handleOpenGitHubIssues}
                className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-[11px] font-semibold text-white flex items-center gap-1.5 shrink-0 cursor-pointer transition"
              >
                <Globe className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
                <span>GitHub Issues</span>
              </motion.button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tu nombre o alias (opcional)"
                className="w-full rounded-2xl brand-input px-4 py-2.5 text-sm placeholder-slate-500 focus:outline-none"
              />
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Contacto opcional (Discord, IG, Email)"
                className="w-full rounded-2xl brand-input px-4 py-2.5 text-sm placeholder-slate-500 focus:outline-none"
              />
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Cuéntanos tu idea o mejora..."
                className="w-full rounded-2xl brand-input px-4 py-2.5 text-sm placeholder-slate-500 focus:outline-none resize-none"
              />
              <motion.button
                type="submit"
                whileTap={buttonTap}
                disabled={submitting}
                className="w-full py-3 rounded-full brand-btn disabled:opacity-50 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Enviando...' : 'Enviar recomendación'}</span>
              </motion.button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
