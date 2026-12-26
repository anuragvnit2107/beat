import { useEffect, useRef, useState } from 'react';
import { CursorResponsivity } from '../types/music';
import { formatDuration } from '../utils/playbackLogic';

interface ProximityTimelineProps {
  currentTime: number;
  duration: number;
  disabled?: boolean;
  ariaLabel?: string;
  proximityRadius?: number;
  cursorResponsivity?: CursorResponsivity;
  compact?: boolean;
  variant?: 'default' | 'widget';
  onSeek: (seconds: number) => void;
}

/**
 * Interactive song timeline that smoothly blooms with an accent glow
 * as the cursor approaches (scaled or disabled by cursorResponsivity).
 */
export function ProximityTimeline({
  currentTime,
  duration,
  disabled = false,
  ariaLabel = 'Playback seek bar',
  proximityRadius = 130,
  cursorResponsivity = 'balanced',
  compact = false,
  variant = 'default',
  onSeek,
}: ProximityTimelineProps) {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number>(0);

  const safeDuration = Math.max(0, duration || 0);
  const progressPct = safeDuration > 0 ? Math.min(100, Math.max(0, (currentTime / safeDuration) * 100)) : 0;

  // Global proximity sensor: updates CSS custom properties directly for zero-rerender 60fps glow
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const zone = zoneRef.current;
    if (!zone) return;

    if (cursorResponsivity === 'off') {
      zone.style.setProperty('--tl-prox', '0');
      return;
    }

    const radiusScale =
      cursorResponsivity === 'subtle' ? 0.65 : cursorResponsivity === 'high' ? 1.45 : 1.0;
    const glowScale =
      cursorResponsivity === 'subtle' ? 0.55 : cursorResponsivity === 'high' ? 1.25 : 1.0;
    const effectiveRadius = Math.max(40, proximityRadius * radiusScale);

    let rafId = 0;
    let lastEvent: PointerEvent | null = null;

    const update = () => {
      rafId = 0;
      const e = lastEvent;
      if (!e || disabled) {
        zone.style.setProperty('--tl-prox', '0');
        return;
      }

      const rect = zone.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      // Distance from pointer to the timeline bounding box
      const dx = e.clientX < rect.left ? rect.left - e.clientX : e.clientX > rect.right ? e.clientX - rect.right : 0;
      const dy = e.clientY < rect.top ? rect.top - e.clientY : e.clientY > rect.bottom ? e.clientY - rect.bottom : 0;
      const dist = Math.hypot(dx, dy);

      const prox = draggingRef.current ? 1 : Math.max(0, Math.min(1, 1 - dist / effectiveRadius));
      // Smooth ease-out curve for organic glow bloom
      const eased = Math.min(1, (1 - Math.pow(1 - prox, 2.2)) * glowScale);
      const hx = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));

      zone.style.setProperty('--tl-prox', eased.toFixed(3));
      zone.style.setProperty('--tl-hx', `${hx.toFixed(2)}%`);
    };

    const onPointerMove = (e: PointerEvent) => {
      lastEvent = e;
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    const onPointerLeave = () => {
      if (!draggingRef.current) {
        zone.style.setProperty('--tl-prox', '0');
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [disabled, proximityRadius, cursorResponsivity]);

  const computeRatioFromClientX = (clientX: number): number => {
    const zone = zoneRef.current;
    if (!zone) return 0;
    const rect = zone.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || safeDuration <= 0) return;
    e.preventDefault();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ratio = computeRatioFromClientX(e.clientX);
    setHoverPct(ratio * 100);
    setHoverTime(ratio * safeDuration);
    onSeek(ratio * safeDuration);
  };

  const handlePointerMoveLocal = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || safeDuration <= 0) return;
    const ratio = computeRatioFromClientX(e.clientX);
    setHoverPct(ratio * 100);
    setHoverTime(ratio * safeDuration);
    if (draggingRef.current) {
      onSeek(ratio * safeDuration);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || safeDuration <= 0) return;
    const step = e.shiftKey ? 15 : 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onSeek(Math.min(safeDuration, currentTime + step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onSeek(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onSeek(safeDuration);
    }
  };

  return (
    <div
      ref={zoneRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeDuration)}
      aria-valuenow={Math.round(Math.min(currentTime, safeDuration))}
      aria-valuetext={`${formatDuration(currentTime)} of ${formatDuration(safeDuration)}`}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMoveLocal}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        if (!draggingRef.current) setHoverTime(null);
      }}
      onKeyDown={handleKeyDown}
      className={`timeline-proximity-zone ${variant === 'widget' ? 'timeline-widget' : ''} w-full select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] rounded-full ${
        disabled ? 'opacity-45 cursor-not-allowed' : ''
      } ${compact ? 'py-2 -my-1' : ''}`}
      style={{ '--tl-progress': `${progressPct.toFixed(2)}%` } as React.CSSProperties}
    >
      {/* Floating scrub timestamp tooltip on direct hover/drag */}
      {hoverTime !== null && !disabled && safeDuration > 0 && (
        <div
          className="timeline-tooltip"
          style={{ left: `${Math.max(6, Math.min(94, hoverPct))}%` }}
        >
          {formatDuration(hoverTime)}
        </div>
      )}

      {/* Ambient proximity bloom halo beneath the track */}
      <div className="timeline-glow-halo" aria-hidden="true" />

      {/* Main track rail */}
      <div className="timeline-rail">
        <div className="timeline-fill" style={{ width: `${progressPct}%` }} />
        <div className="timeline-cursor-sheen" aria-hidden="true" />
        <div className="timeline-thumb" style={{ left: `${progressPct}%` }} />
      </div>
    </div>
  );
}
