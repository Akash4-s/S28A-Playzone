import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Icon } from '../../../shared/icons';

export interface LeverControlProps {
  kind: 'thr' | 'brk';
  label: string;
  pct: number;
  disabled?: boolean;
  compact?: boolean;
  /** Desktop layout: slim horizontal slider instead of the vertical lever. */
  horizontal?: boolean;
  title: string;
  ariaLabel: string;
  onChange: (pct: number) => void;
}

/**
 * Interactive vertical glassmorphism lever control for Throttle & Service Brake.
 * Supports direct vertical pointer drag/tap on the track, press-and-hold ^ / v stepping,
 * mouse wheel fine control, double-click quick zero, and keyboard arrow keys.
 */
export function LeverControl({
  kind,
  label,
  pct,
  disabled = false,
  compact = false,
  horizontal = false,
  title,
  ariaLabel,
  onChange,
}: LeverControlProps) {
  const clamped = Math.min(100, Math.max(0, Math.round(pct)));
  const pctRef = useRef(clamped);
  pctRef.current = clamped;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const holdTimerRef = useRef<number | null>(null);

  const stopHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => stopHold, []);

  const startHold = (delta: number) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    stopHold();
    const applyStep = (step: number) => {
      onChangeRef.current(Math.min(100, Math.max(0, pctRef.current + step)));
    };
    applyStep(delta > 0 ? 5 : -5);
    holdTimerRef.current = window.setInterval(() => applyStep(delta), 55);
  };

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = trackRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    if (horizontal) {
      if (rect.width <= 0) return;
      onChangeRef.current(Math.min(100, Math.max(0, Math.round(((clientX - rect.left) / rect.width) * 100))));
      return;
    }
    if (rect.height <= 0) return;
    const raw = (1 - (clientY - rect.top) / rect.height) * 100;
    const next = Math.min(100, Math.max(0, Math.round(raw)));
    onChangeRef.current(next);
  };

  const onTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const onTrackPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || disabled) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const onTrackPointerEnd = () => {
    draggingRef.current = false;
  };

  const onWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 5 : -5;
    onChangeRef.current(Math.min(100, Math.max(0, pctRef.current + step)));
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChangeRef.current(Math.min(100, pctRef.current + 5));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChangeRef.current(Math.max(0, pctRef.current - 5));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChangeRef.current(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChangeRef.current(100);
    }
  };

  if (horizontal) {
    return (
      <div className={`rf-hlever ${kind} ${clamped > 0 ? 'active' : ''} ${disabled ? 'is-disabled' : ''}`} title={title} onWheel={onWheel}>
        <button type="button" className="rf-hlever-readout" disabled={disabled} title="Double-tap to reset to 0%" onDoubleClick={() => !disabled && onChangeRef.current(0)}>
          <Icon name={kind === 'thr' ? 'throttle' : 'brake'} size={20} />
          <strong>{clamped}%</strong>
        </button>
        <button type="button" className="rf-hlever-step" disabled={disabled || clamped <= 0} aria-label={`Decrease ${ariaLabel}`}
          onPointerDown={startHold(-5)} onPointerUp={stopHold} onPointerCancel={stopHold} onPointerLeave={stopHold}>
          <Icon name="minus" size={14} />
        </button>
        <div
          ref={trackRef}
          className="rf-hlever-track"
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={ariaLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clamped}
          aria-disabled={disabled}
          onPointerDown={onTrackPointerDown}
          onPointerMove={onTrackPointerMove}
          onPointerUp={onTrackPointerEnd}
          onPointerCancel={onTrackPointerEnd}
          onKeyDown={onKeyDown}
        >
          <div className="rf-hlever-slot"><div className="rf-hlever-fill" style={{ width: `${clamped}%` }} /></div>
          <div className="rf-hlever-knob" style={{ left: `${clamped}%` }} />
        </div>
        <button type="button" className="rf-hlever-step" disabled={disabled || clamped >= 100} aria-label={`Increase ${ariaLabel}`}
          onPointerDown={startHold(4)} onPointerUp={stopHold} onPointerCancel={stopHold} onPointerLeave={stopHold}>
          <Icon name="plus" size={14} />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`rf-lever-card ${kind} ${compact ? 'compact' : ''} ${clamped > 0 ? 'active' : ''} ${disabled ? 'is-disabled' : ''}`}
      title={title}
      onWheel={onWheel}
    >
      <button
        type="button"
        className="rf-lever-step up"
        disabled={disabled || clamped >= 100}
        aria-label={`Increase ${ariaLabel}`}
        onPointerDown={startHold(4)}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onPointerLeave={stopHold}
      >
        <Icon name="chevUp" size={compact ? 13 : 14} />
      </button>

      <div
        ref={trackRef}
        className="rf-lever-track"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        aria-disabled={disabled}
        onPointerDown={onTrackPointerDown}
        onPointerMove={onTrackPointerMove}
        onPointerUp={onTrackPointerEnd}
        onPointerCancel={onTrackPointerEnd}
        onKeyDown={onKeyDown}
      >
        <div className="rf-lever-rail">
          <div className="rf-lever-slot">
            <div className="rf-lever-fill" style={{ height: `${clamped}%` }} />
          </div>
          <div className="rf-lever-knob" style={{ bottom: `${clamped}%` }}>
            <i />
          </div>
        </div>
      </div>

      <button
        type="button"
        className="rf-lever-readout"
        disabled={disabled}
        title="Double-tap to reset to 0%"
        onDoubleClick={() => !disabled && onChangeRef.current(0)}
      >
        <span>{label}</span>
        <strong>{clamped}%</strong>
      </button>

      <button
        type="button"
        className="rf-lever-step down"
        disabled={disabled || clamped <= 0}
        aria-label={`Decrease ${ariaLabel}`}
        onPointerDown={startHold(-5)}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onPointerLeave={stopHold}
      >
        <Icon name="chevDown" size={compact ? 13 : 14} />
      </button>
    </div>
  );
}
