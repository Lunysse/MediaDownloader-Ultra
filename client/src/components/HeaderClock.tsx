import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

export function HeaderClock() {
  const [clock, setClock] = useState({ time: '--:--', date: '' });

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

  return (
    <div className="px-3.5 py-1.5 rounded-full liquid-surface-subtle text-xs text-slate-200 font-medium flex items-center gap-2 tabular-nums">
      <Clock className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
      <span className="font-semibold text-white">{clock.time}</span>
      <span className="text-slate-600">•</span>
      <span className="text-slate-400 capitalize">{clock.date}</span>
    </div>
  );
}
