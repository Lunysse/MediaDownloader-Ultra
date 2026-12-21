const VIDEO_EXT_RE = /\.(mp4|mkv|mov|webm|avi|m4v|flv)$/i;

export interface InternalDragPayload {
  filePath: string;
  fileName: string;
  isVideo: boolean;
}

let activeInternalDrag: InternalDragPayload | null = null;
let dragChipEl: HTMLDivElement | null = null;
let hoveredTargetEl: HTMLElement | null = null;

function createOrUpdateChip(fileName: string, x: number, y: number) {
  if (!dragChipEl) {
    dragChipEl = document.createElement('div');
    dragChipEl.style.cssText =
      'position:fixed;top:0;left:0;z-index:99999;pointer-events:none;padding:6px 12px;border-radius:999px;background:rgba(15,23,42,0.92);border:1px solid rgba(168,85,247,0.65);color:#F8FAFC;font-size:11px;font-weight:600;box-shadow:0 10px 30px rgba(0,0,0,0.65);white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis;will-change:transform;';
    dragChipEl.textContent = `Clip: ${fileName}`;
    document.body.appendChild(dragChipEl);
  }
  dragChipEl.style.transform = `translate3d(${Math.round(x + 14)}px, ${Math.round(y + 14)}px, 0)`;
}

function clearHighlight() {
  if (hoveredTargetEl) {
    hoveredTargetEl.removeAttribute('data-internal-drag-over');
    hoveredTargetEl = null;
  }
}

export function cleanupInternalDrag() {
  activeInternalDrag = null;
  clearHighlight();
  if (dragChipEl) {
    dragChipEl.remove();
    dragChipEl = null;
  }
}

export function getActiveInternalDrag(): InternalDragPayload | null {
  return activeInternalDrag;
}

export function isVideoPath(path: string): boolean {
  return VIDEO_EXT_RE.test(path.trim());
}

/**
 * Arrastre inteligente dual:
 * - Dentro de la ventana permite soltar directamente sobre Editor Alune o Video a GIF.
 * - Al salir del borde de la ventana transfiere automáticamente el control a Windows OLE (Discord/Chrome/Escritorio).
 */
export function startSmartFileDrag(params: {
  filePath: string;
  fileName: string;
  startX: number;
  startY: number;
  onInternalDrop: (target: 'alune' | 'gif', filePath: string, fileName: string) => void;
  onLaunchNativeOleDrag: (filePath: string) => void;
}) {
  const isVideo = isVideoPath(params.filePath);
  activeInternalDrag = {
    filePath: params.filePath,
    fileName: params.fileName,
    isVideo
  };
  createOrUpdateChip(params.fileName, params.startX, params.startY);

  let finished = false;

  const findDropTarget = (x: number, y: number): { kind: 'alune' | 'gif'; el: HTMLElement } | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!el) return null;
    const zone = el.closest<HTMLElement>('[data-internal-drop-target]');
    if (!zone) return null;
    const kind = zone.getAttribute('data-internal-drop-target');
    if (kind === 'alune' || kind === 'gif') {
      return { kind, el: zone };
    }
    return null;
  };

  const cleanup = () => {
    if (finished) return;
    finished = true;
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onCancel, true);
    document.removeEventListener('mouseleave', onLeaveWindow);
    cleanupInternalDrag();
  };

  const escalateToOle = () => {
    cleanup();
    params.onLaunchNativeOleDrag(params.filePath);
  };

  const onMove = (ev: PointerEvent) => {
    if (finished) return;
    if ((ev.buttons & 1) === 0) {
      cleanup();
      return;
    }
    const edgeMargin = 4;
    if (
      ev.clientX <= edgeMargin ||
      ev.clientY <= edgeMargin ||
      ev.clientX >= window.innerWidth - edgeMargin ||
      ev.clientY >= window.innerHeight - edgeMargin
    ) {
      escalateToOle();
      return;
    }
    createOrUpdateChip(params.fileName, ev.clientX, ev.clientY);

    const found = findDropTarget(ev.clientX, ev.clientY);
    if (found?.el !== hoveredTargetEl) {
      clearHighlight();
      if (found) {
        hoveredTargetEl = found.el;
        hoveredTargetEl.setAttribute('data-internal-drag-over', 'true');
      }
    }
  };

  const onUp = (ev: PointerEvent) => {
    if (finished) return;
    const found = findDropTarget(ev.clientX, ev.clientY);
    const payload = activeInternalDrag;
    cleanup();
    if (found && payload) {
      params.onInternalDrop(found.kind, payload.filePath, payload.fileName);
    }
  };

  const onCancel = () => cleanup();
  const onLeaveWindow = () => {
    if (!finished) escalateToOle();
  };

  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onCancel, true);
  document.addEventListener('mouseleave', onLeaveWindow);
}
