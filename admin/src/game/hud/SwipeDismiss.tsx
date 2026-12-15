import { useRef, useState, type ReactNode, type PointerEvent as RPE } from 'react';

/**
 * Wraps any alert / toast / prompt so it can be dragged sideways to dismiss it.
 * Works with touch (mobile) and mouse (desktop). Buttons & inputs inside stay clickable.
 */
export function SwipeDismiss({
  children,
  onDismiss,
  threshold = 70,
  className = '',
}: {
  children: ReactNode;
  onDismiss: () => void;
  threshold?: number;
  className?: string;
}) {
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const startX = useRef<number | null>(null);
  const dxRef = useRef(0);

  const down = (e: RPE<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, a, select, textarea, [data-no-swipe]')) return;
    startX.current = e.clientX;
    setDragging(true);
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer: ignore */ }
  };
  const move = (e: RPE<HTMLDivElement>) => {
    if (startX.current === null) return;
    dxRef.current = e.clientX - startX.current;
    setDx(dxRef.current);
  };
  const up = () => {
    if (startX.current === null) return;
    startX.current = null;
    setDragging(false);
    const d = dxRef.current;
    dxRef.current = 0;
    if (Math.abs(d) > threshold) {
      setLeaving(true);
      setDx(d > 0 ? 520 : -520);
      window.setTimeout(onDismiss, 170);
    } else {
      setDx(0);
    }
  };

  return (
    <div
      className={`swipe-wrap ${className}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      title="Drag sideways to dismiss"
      style={{
        transform: dx ? `translateX(${dx}px)` : undefined,
        opacity: leaving ? 0 : 1 - Math.min(0.6, Math.abs(dx) / 360),
        transition: dragging ? 'none' : 'transform .17s ease, opacity .17s ease',
        touchAction: 'pan-y',
        cursor: dragging ? 'grabbing' : undefined,
      }}
    >
      {children}
    </div>
  );
}
