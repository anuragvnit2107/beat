import {
  ChevronUp,
  Heart,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CursorResponsivity,
  LyricDocument,
  RepeatMode,
  SurfaceStyle,
  ThemeMode,
  Track,
} from '../types/music';
import { findActiveLyricIndex } from '../utils/lrcParser';
import { formatDuration } from '../utils/playbackLogic';
import { beginNativeWindowDrag } from '../utils/desktopBridge';
import {
  clampWidgetPosition,
  getDefaultWidgetPosition,
  getMiniPlayerDimensions,
  parseStoredWidgetPosition,
  WidgetPosition,
} from '../utils/windowLayout';
import { ProximityTimeline } from './ProximityTimeline';
import { TrackArtwork } from './TrackArtwork';

const STORAGE_KEY = 'beats-mini-player-pos';

interface MiniPlayerProps {
  track: Track | null;
  lyricDoc: LyricDocument | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  theme: ThemeMode;
  surfaceStyle?: SurfaceStyle;
  cursorResponsivity?: CursorResponsivity;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: (id: string) => void;
  onExpandToApp: (openLyrics?: boolean) => void;
  onMinimizeToDock: () => void;
  isDesktopWidget?: boolean;
  onCompactChange?: (compact: boolean) => void;
}

/** Three-bar solid accent equalizer tucked inside the album artwork corner. */
function ArtworkEqualizer({ playing, size = 'md' }: { playing: boolean; size?: 'sm' | 'md' }) {
  const height = size === 'sm' ? 'h-3.5' : 'h-4';
  const barW = size === 'sm' ? 'w-[3.5px]' : 'w-[4.5px]';
  const baseHeights = ['55%', '92%', '70%'];
  const durations = ['0.68s', '0.54s', '0.78s'];
  const delays = ['0s', '0.16s', '0.32s'];

  return (
    <span
      className={`inline-flex items-end gap-[2.5px] ${height} shrink-0`}
      aria-hidden="true"
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={`${barW} rounded-[2px] transition-all ${playing ? 'beats-eq-bar' : ''}`}
          style={{
            height: baseHeights[i],
            backgroundColor: 'var(--accent-primary)',
            boxShadow: '0 0 8px var(--accent-glow)',
            animationDuration: durations[i],
            animationDelay: delays[i],
          }}
        />
      ))}
    </span>
  );
}

export function MiniPlayer({
  track,
  lyricDoc,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeatMode,
  theme,
  surfaceStyle = 'liquid-glass',
  cursorResponsivity = 'balanced',
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onExpandToApp,
  isDesktopWidget = false,
}: MiniPlayerProps) {
  const [showVolume, setShowVolume] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  const dimensions = useMemo(() => getMiniPlayerDimensions(false, viewport.width), [viewport.width]);

  const [position, setPosition] = useState<WidgetPosition>(() => {
    const vp = {
      width: typeof window !== 'undefined' ? window.innerWidth : 1440,
      height: typeof window !== 'undefined' ? window.innerHeight : 900,
    };
    const size = getMiniPlayerDimensions(false, vp.width);
    const stored =
      typeof window !== 'undefined'
        ? parseStoredWidgetPosition(window.localStorage.getItem(STORAGE_KEY))
        : null;
    if (stored) {
      return clampWidgetPosition(stored, size, vp, 12);
    }
    return getDefaultWidgetPosition(size, vp, 28);
  });

  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);
  const pendingNativeDragRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastExpandRef = useRef<number>(0);
  const posRef = useRef<WidgetPosition>(position);
  const volumeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    posRef.current = position;
  }, [position]);

  // Keep widget inside viewport on resize
  useEffect(() => {
    const handleResize = () => {
      const nextVp = { width: window.innerWidth, height: window.innerHeight };
      const nextSize = getMiniPlayerDimensions(false, nextVp.width);
      setViewport(nextVp);
      setPosition((prev) => clampWidgetPosition(prev, nextSize, nextVp, 12));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    setPosition((prev) => clampWidgetPosition(prev, dimensions, viewport, 12));
  }, [dimensions, viewport]);

  const triggerExpandToApp = () => {
    const now = Date.now();
    if (now - lastExpandRef.current < 350) return;
    lastExpandRef.current = now;
    lastTapRef.current = null;
    pendingNativeDragRef.current = null;
    dragOffsetRef.current = null;
    setDragging(false);
    onExpandToApp(false);
  };

  // Global drag tracking so users can drag smoothly from anywhere on the widget background
  // while keeping stationary double-clicks 100% responsive on GTK4/Wayland and browsers.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (pendingNativeDragRef.current) {
        const dist = Math.hypot(
          e.clientX - pendingNativeDragRef.current.x,
          e.clientY - pendingNativeDragRef.current.y
        );
        if (dist >= 6) {
          pendingNativeDragRef.current = null;
          lastTapRef.current = null;
          beginNativeWindowDrag();
        }
        return;
      }
      if (!dragOffsetRef.current) return;
      const nextRaw: WidgetPosition = {
        x: e.clientX - dragOffsetRef.current.dx,
        y: e.clientY - dragOffsetRef.current.dy,
      };
      const clamped = clampWidgetPosition(nextRaw, dimensions, viewport, 12);
      posRef.current = clamped;
      setPosition(clamped);
    };
    const onUp = () => {
      pendingNativeDragRef.current = null;
      if (!dragOffsetRef.current) return;
      dragOffsetRef.current = null;
      setDragging(false);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(posRef.current));
      } catch {
        // Ignore storage quota errors
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dimensions, viewport]);

  // Close volume bar when clicking outside or pressing Escape
  useEffect(() => {
    if (!showVolume) return;
    const onOutside = (e: MouseEvent) => {
      if (volumeRef.current && !volumeRef.current.contains(e.target as Node)) {
        setShowVolume(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowVolume(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showVolume]);

  const handleDragStart = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    if (
      (e.target as HTMLElement).closest('button, input, [role="slider"], [data-no-drag="true"]')
    ) {
      return;
    }

    // Detect double-click / rapid double-tap directly before initiating any drag grab
    const now = Date.now();
    const prev = lastTapRef.current;
    if (
      prev &&
      now - prev.time < 380 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 14
    ) {
      e.preventDefault();
      triggerExpandToApp();
      return;
    }
    lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };

    if (isDesktopWidget) {
      // Defer GTK begin_move until the pointer actually moves >= 6px
      pendingNativeDragRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    e.preventDefault();
    dragOffsetRef.current = {
      dx: e.clientX - posRef.current.x,
      dy: e.clientY - posRef.current.y,
    };
    setDragging(true);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    if (
      (e.target as HTMLElement).closest('button, input, [role="slider"], [data-no-drag="true"]')
    ) {
      return;
    }
    e.preventDefault();
    triggerExpandToApp();
  };

  // Compute single current playing lyric line only (wraps up to 2 lines, pure opacity fade)
  const { activeLine, lyricKey } = useMemo(() => {
    if (!track) {
      return {
        activeLine: 'Ready when you are',
        lyricKey: 'idle-none',
      };
    }

    if (!lyricDoc || lyricDoc.lines.length === 0) {
      return {
        activeLine: track.title,
        lyricKey: `meta-${track.id}`,
      };
    }

    if (lyricDoc.isSynced) {
      const idx = findActiveLyricIndex(lyricDoc.lines, currentTime, lyricDoc.offsetMs || 0);
      const safeIdx = idx >= 0 ? idx : 0;
      return {
        activeLine: lyricDoc.lines[safeIdx]?.text || track.title,
        lyricKey: `${track.id}-sync-${safeIdx}`,
      };
    }

    return {
      activeLine: lyricDoc.lines[0]?.text || track.title,
      lyricKey: `${track.id}-unsync`,
    };
  }, [lyricDoc, currentTime, track]);

  const blurState: 'idle' | 'paused' | 'playing' = !track
    ? 'idle'
    : isPlaying
      ? 'playing'
      : 'paused';

  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat;
  const effectiveVolume = muted ? 0 : volume;
  const isDark = theme === 'dark';

  return (
    <section
      aria-label="Floating mini music player"
      data-testid="mini-player-widget"
      data-surface={surfaceStyle}
      data-idle={!track ? 'true' : undefined}
      title="Drag to move • Double-click to open full player"
      onPointerDown={handleDragStart}
      onDoubleClick={handleDoubleClick}
      style={
        isDesktopWidget
          ? undefined
          : {
              position: 'fixed',
              left: `${position.x}px`,
              top: `${position.y}px`,
              width: `${dimensions.width}px`,
              height: 'auto',
            }
      }
      className={`mini-widget-shell group ${
        isDesktopWidget
          ? 'fixed inset-0 w-full h-full flex flex-col justify-center rounded-[30px]'
          : 'fixed z-50 rounded-[34px]'
      } select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'} ${
        isDark ? 'text-white' : 'text-[#141722]'
      }`}
    >
      {/* Album-art reactive blurred backdrop (or atmospheric mist when idle) clipped to the rounded shell */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden"
      >
        {track?.artworkUrl ? (
          <img
            key={track.artworkUrl}
            src={track.artworkUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="mini-widget-art-bg absolute -inset-6 w-[calc(100%+3rem)] h-[calc(100%+3rem)] object-cover"
          />
        ) : (
          <div className="mini-widget-idle-bg absolute inset-0" />
        )}
        <div className="mini-widget-art-veil absolute inset-0" />
        <div className="mini-widget-art-bloom absolute inset-0" />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 px-4 pt-4 pb-3.5 sm:px-5 sm:pt-4.5 sm:pb-4">
        {/* Top Row: Glowing bordered album artwork left + single current lyric line & timeline right */}
        <div className="flex items-center gap-4">
          {/* Album Artwork with crisp glowing accent border */}
          <div
            className="relative shrink-0 overflow-hidden w-[86px] h-[86px] sm:w-[98px] sm:h-[98px] rounded-[20px] transition-transform duration-200 group-hover:scale-[1.015]"
            style={{
              border: '1.75px solid var(--accent-primary)',
              boxShadow:
                '0 12px 30px -6px var(--accent-glow), 0 0 24px -4px var(--accent-soft)',
            }}
          >
            <TrackArtwork
              src={track?.artworkUrl}
              alt={track ? `${track.album} cover art` : 'No track selected'}
              size="fill"
              rounded="rounded-none"
              className="!w-full !h-full pointer-events-none"
            />
            {isPlaying && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-8"
                  style={{
                    background:
                      'linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.52) 100%)',
                  }}
                />
                <div className="absolute right-2 bottom-2 z-10 pointer-events-none">
                  <ArtworkEqualizer playing size="sm" />
                </div>
              </>
            )}
          </div>

          {/* Right column: left-aligned single current lyric line (up to 2 lines, fade-only) + timeline */}
          <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[86px] sm:min-h-[98px] py-0.5">
            <div
              data-blur-state={blurState}
              className="mini-widget-lyrics-stack flex-1 flex items-center text-left min-w-0"
            >
              <p
                key={lyricKey}
                className="beats-lyric-fade mini-widget-lyric-active text-[18px] sm:text-[21px] line-clamp-2 max-w-full"
              >
                {activeLine || (track ? track.title : 'Ready when you are')}
              </p>
            </div>

            <div className="w-full pt-2">
              <ProximityTimeline
                currentTime={currentTime}
                duration={duration}
                disabled={!track}
                ariaLabel="Mini player seek bar"
                proximityRadius={105}
                cursorResponsivity={cursorResponsivity}
                variant="widget"
                compact
                onSeek={onSeek}
              />
              <div className="flex items-center justify-between text-[11px] sm:text-[12px] font-semibold tabular-nums text-[var(--text-secondary)] opacity-85 mt-1">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Row: Full-width symmetric transport controls OR inline non-overlapping volume bar */}
        <div ref={volumeRef} data-no-drag="true" className="pt-3.5 sm:pt-4">
          {showVolume ? (
            <div
              role="group"
              aria-label="Volume control"
              className={`w-full h-11 sm:h-[54px] px-2.5 sm:px-3.5 rounded-full border flex items-center gap-2.5 overflow-hidden backdrop-blur-xl shadow-lg ${
                isDark
                  ? 'bg-black/45 border-white/15 text-white'
                  : 'bg-white/75 border-black/10 text-[#141722]'
              }`}
            >
              <button
                type="button"
                onClick={onToggleMute}
                title={muted || volume === 0 ? 'Unmute' : 'Mute'}
                aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                className="cursor-spotlight mini-widget-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shrink-0"
              >
                {muted || volume === 0 ? (
                  <VolumeX size={15} strokeWidth={2.2} />
                ) : (
                  <Volume2 size={15} strokeWidth={2.2} />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={effectiveVolume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Mini player volume"
                className="beats-slider flex-1 min-w-0 w-full"
                style={{
                  background: `linear-gradient(to right, var(--accent-primary) ${
                    effectiveVolume * 100
                  }%, ${
                    isDark ? 'rgba(255,255,255,0.22)' : 'rgba(23,33,58,0.16)'
                  } ${effectiveVolume * 100}%)`,
                  height: '4px',
                  borderRadius: '999px',
                }}
              />

              <span className="text-[11.5px] sm:text-[12px] font-semibold tabular-nums text-[var(--text-secondary)] w-9 text-right shrink-0">
                {Math.round(effectiveVolume * 100)}%
              </span>

              <button
                type="button"
                onClick={() => setShowVolume(false)}
                title="Close volume control"
                aria-label="Close volume control"
                className="cursor-spotlight mini-widget-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shrink-0"
              >
                <X size={15} strokeWidth={2.2} />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-1.5 sm:gap-2 min-h-[44px] sm:min-h-[54px]">
              {/* 1. Repeat */}
              <button
                type="button"
                onClick={onCycleRepeat}
                title={`Repeat: ${repeatMode}`}
                aria-label={`Repeat mode: ${repeatMode}`}
                className={`cursor-spotlight w-9 h-9 sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center ${
                  !shuffle && repeatMode !== 'off'
                    ? 'glass-btn-active'
                    : 'mini-widget-btn'
                }`}
              >
                <RepeatIcon size={16} strokeWidth={2.2} />
              </button>

              {/* 2. Volume toggle (opens inline bar inside this row) */}
              <button
                type="button"
                onClick={() => setShowVolume(true)}
                onDoubleClick={onToggleMute}
                title={muted || volume === 0 ? 'Unmute' : `Volume: ${Math.round(effectiveVolume * 100)}%`}
                aria-label="Adjust volume"
                aria-expanded={showVolume}
                className="cursor-spotlight mini-widget-btn w-9 h-9 sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center"
              >
                {muted || volume === 0 ? (
                  <VolumeX size={16} strokeWidth={2.2} />
                ) : (
                  <Volume2 size={16} strokeWidth={2.2} />
                )}
              </button>

              {/* 3. Previous */}
              <button
                type="button"
                onClick={onPrev}
                disabled={!track}
                title="Previous track"
                aria-label="Previous track"
                className="cursor-spotlight mini-widget-btn w-9 h-9 sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center disabled:opacity-40"
              >
                <SkipBack size={16} fill="currentColor" strokeWidth={1.8} />
              </button>

              {/* 4. Prominent glowing solid accent Play/Pause circle */}
              <button
                type="button"
                onClick={onTogglePlay}
                disabled={!track}
                title={isPlaying ? 'Pause' : 'Play'}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                style={{
                  background: 'var(--accent-primary)',
                  boxShadow:
                    '0 0 28px -2px var(--accent-glow-strong), 0 8px 22px -4px var(--accent-glow), inset 0 1.5px 0 rgba(255, 255, 255, 0.35)',
                }}
                className="cursor-spotlight w-11 h-11 sm:w-[54px] sm:h-[54px] rounded-full flex items-center justify-center text-white transition-all duration-150 hover:scale-105 hover:brightness-105 active:scale-95 disabled:opacity-45 shrink-0"
              >
                {isPlaying ? (
                  <Pause size={22} fill="currentColor" strokeWidth={0} />
                ) : (
                  <Play size={22} fill="currentColor" strokeWidth={0} className="translate-x-0.5" />
                )}
              </button>

              {/* 5. Next */}
              <button
                type="button"
                onClick={onNext}
                disabled={!track}
                title="Next track"
                aria-label="Next track"
                className="cursor-spotlight mini-widget-btn w-9 h-9 sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center disabled:opacity-40"
              >
                <SkipForward size={16} fill="currentColor" strokeWidth={1.8} />
              </button>

              {/* 6. Favorite */}
              <button
                type="button"
                onClick={() => track && onToggleFavorite(track.id)}
                disabled={!track}
                title={track?.favorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-label={track?.favorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={Boolean(track?.favorite)}
                className={`cursor-spotlight w-9 h-9 sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center disabled:opacity-40 ${
                  track?.favorite
                    ? 'mini-widget-btn text-accent !border-[var(--accent-primary)]'
                    : 'mini-widget-btn'
                }`}
              >
                <Heart
                  size={16}
                  strokeWidth={2.2}
                  fill={track?.favorite ? 'currentColor' : 'none'}
                />
              </button>

              {/* 7. Shuffle */}
              <button
                type="button"
                onClick={onToggleShuffle}
                title={shuffle ? 'Shuffle on' : 'Shuffle off'}
                aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                aria-pressed={shuffle}
                className={`cursor-spotlight w-9 h-9 sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center ${
                  shuffle ? 'glass-btn-active' : 'mini-widget-btn'
                }`}
              >
                <Shuffle size={16} strokeWidth={2.2} />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

interface MinimizedDockPillProps {
  track: Track | null;
  isPlaying: boolean;
  theme: ThemeMode;
  surfaceStyle?: SurfaceStyle;
  onTogglePlay: () => void;
  onOpenMiniPlayer: () => void;
  onOpenFullApp: () => void;
  isDesktopWidget?: boolean;
}

export function MinimizedDockPill({
  track,
  isPlaying,
  theme,
  surfaceStyle = 'liquid-glass',
  onTogglePlay,
  onOpenMiniPlayer,
  onOpenFullApp,
  isDesktopWidget = false,
}: MinimizedDockPillProps) {
  const isDark = theme === 'dark';

  return (
    <div
      data-testid="minimized-dock-pill"
      data-surface={surfaceStyle}
      onPointerDown={(e) => {
        if (!isDesktopWidget) return;
        if ((e.target as HTMLElement).closest('button')) return;
        beginNativeWindowDrag();
      }}
      className={`mini-widget-shell overflow-hidden ${
        isDesktopWidget
          ? 'fixed inset-0 w-full h-full justify-between px-3 cursor-grab'
          : 'fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pl-2 pr-2.5 py-2'
      } flex items-center gap-3 rounded-full ${isDark ? 'text-white' : 'text-[#141722]'}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden"
      >
        {track?.artworkUrl ? (
          <img
            key={track.artworkUrl}
            src={track.artworkUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="mini-widget-art-bg absolute -inset-4 w-[calc(100%+2rem)] h-[calc(100%+2rem)] object-cover"
          />
        ) : (
          <div className="mini-widget-idle-bg absolute inset-0" />
        )}
        <div className="mini-widget-art-veil absolute inset-0" />
        <div className="mini-widget-art-bloom absolute inset-0" />
      </div>
      <button
        type="button"
        onClick={onOpenFullApp}
        className="relative z-10 flex items-center gap-2.5 pr-2 text-left rounded-full focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] transition-transform duration-150 hover:scale-[1.01] active:scale-[0.98]"
        aria-label="Open Beats player"
      >
        <div
          className="w-9 h-9 rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-[var(--bg-surface-strong)]"
          style={{
            border: '1.5px solid var(--accent-primary)',
            boxShadow: '0 0 12px -2px var(--accent-glow)',
          }}
        >
          {track?.artworkUrl ? (
            <img
              src={track.artworkUrl}
              alt={track.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <span
              className="text-[15px] font-black tracking-tight bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary, var(--accent-primary)))',
              }}
            >
              B
            </span>
          )}
        </div>
        <div className="min-w-0 max-w-[180px]">
          <p className="text-[13px] font-bold leading-tight truncate">
            {track ? track.title : 'Beats'}
          </p>
          <p className="text-[11px] truncate flex items-center gap-1.5 text-[var(--text-secondary)]">
            {isPlaying && <ArtworkEqualizer playing size="sm" />}
            <span>{track ? (isPlaying ? 'Playing' : 'Paused') : 'Click to open'}</span>
          </p>
        </div>
      </button>

      {track && (
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          style={{
            background: 'var(--accent-primary)',
            boxShadow: '0 4px 14px -4px var(--accent-glow)',
          }}
          className="cursor-spotlight relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-white transition-transform hover:scale-105 active:scale-95"
        >
          {isPlaying ? (
            <Pause size={14} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={14} fill="currentColor" strokeWidth={0} className="translate-x-0.5" />
          )}
        </button>
      )}

      <button
        type="button"
        onClick={onOpenMiniPlayer}
        title="Open mini player"
        aria-label="Open mini player"
        className="cursor-spotlight mini-widget-btn relative z-10 w-8 h-8 rounded-full flex items-center justify-center"
      >
        <ChevronUp size={15} strokeWidth={2.3} />
      </button>

      <button
        type="button"
        onClick={onOpenFullApp}
        title="Restore full window"
        aria-label="Restore full window"
        className="cursor-spotlight mini-widget-btn relative z-10 w-8 h-8 rounded-full flex items-center justify-center"
      >
        <Maximize2 size={13} strokeWidth={2.2} />
      </button>
    </div>
  );
}
