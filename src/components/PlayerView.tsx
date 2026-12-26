import {
  AlignLeft,
  FileMusic,
  FolderOpen,
  Heart,
  ListEnd,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CursorResponsivity,
  LyricDocument,
  RepeatMode,
  RightPanelMode,
  ThemeMode,
  Track,
} from '../types/music';
import { findActiveLyricIndex } from '../utils/lrcParser';
import { formatDuration, formatRemainingTime } from '../utils/playbackLogic';
import { ProximityTimeline } from './ProximityTimeline';
import { TrackArtwork } from './TrackArtwork';

interface PlayerViewProps {
  currentTrack: Track | null;
  lyricDoc: LyricDocument | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  showVolumeHud: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  cursorResponsivity: CursorResponsivity;
  rightPanel: RightPanelMode;
  theme: ThemeMode;
  hasTracks: boolean;
  dynamicAccent?: string;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: (trackId: string) => void;
  onTogglePanel: (panel: 'lyrics' | 'queue') => void;
  onOpenArtist: (artist: string) => void;
  onOpenAlbum: (album: string) => void;
  onImportFolder: () => void;
  onImportFiles: () => void;
}

export function PlayerView({
  currentTrack,
  lyricDoc,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  showVolumeHud,
  shuffle,
  repeatMode,
  cursorResponsivity,
  rightPanel,
  theme,
  hasTracks,
  dynamicAccent,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onTogglePanel,
  onOpenArtist,
  onOpenAlbum,
  onImportFolder,
  onImportFiles,
}: PlayerViewProps) {
  const effectiveDuration = duration > 0 ? duration : currentTrack?.duration || 0;
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const volumeBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showVolumePopover) return;
    const onOutside = (e: MouseEvent) => {
      if (volumeBtnRef.current && !volumeBtnRef.current.contains(e.target as Node)) {
        setShowVolumePopover(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [showVolumePopover]);

  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat;
  const volumeDisplay = muted ? 0 : volume;
  const activeSliderColor = dynamicAccent || (theme === 'dark' ? '#ff7a1a' : '#e05d00');

  const volTrackBg =
    theme === 'dark'
      ? `linear-gradient(90deg, ${activeSliderColor} ${volumeDisplay * 100}%, rgba(255,255,255,0.18) ${volumeDisplay * 100}%)`
      : `linear-gradient(90deg, ${activeSliderColor} ${volumeDisplay * 100}%, rgba(23,33,58,0.12) ${volumeDisplay * 100}%)`;

  // Compute exactly 3 lines (previous, active, next) when the Lyrics tab is closed
  const inlineLyrics = useMemo(() => {
    if (rightPanel === 'lyrics' || !currentTrack || !lyricDoc || lyricDoc.lines.length === 0) {
      return null;
    }
    if (lyricDoc.isSynced) {
      const idx = findActiveLyricIndex(lyricDoc.lines, currentTime, lyricDoc.offsetMs || 0);
      const activeIdx = idx >= 0 ? idx : 0;
      return {
        prev: activeIdx > 0 ? lyricDoc.lines[activeIdx - 1]?.text || '' : '',
        active: lyricDoc.lines[activeIdx]?.text || '',
        next: activeIdx + 1 < lyricDoc.lines.length ? lyricDoc.lines[activeIdx + 1]?.text || '' : '',
        key: `${currentTrack.id}-${activeIdx}`,
      };
    }
    return {
      prev: '',
      active: lyricDoc.lines[0]?.text || '',
      next: lyricDoc.lines[1]?.text || '',
      key: `${currentTrack.id}-plain`,
    };
  }, [rightPanel, currentTrack, lyricDoc, currentTime]);

  const showInlineLyricsArea = rightPanel !== 'lyrics';

  return (
    <section
      aria-label="Main audio player"
      className="flex-1 flex flex-col items-center px-6 py-3 overflow-y-auto beats-scroll min-w-0 relative"
    >
      {/* Ambient glow behind artwork (disabled on desktop-app-mode or when cursor responsivity is off for peak Linux speed) */}
      {currentTrack?.artworkUrl && dynamicAccent && cursorResponsivity !== 'off' && (
        <div
          aria-hidden="true"
          className="ambient-player-glow pointer-events-none absolute top-[18%] left-1/2 -translate-x-1/2 w-[320px] h-[320px] sm:w-[390px] sm:h-[390px] rounded-full blur-[72px] opacity-30 dark:opacity-40"
          style={{
            background: `radial-gradient(circle, ${dynamicAccent} 0%, transparent 70%)`,
          }}
        />
      )}

      <div className="w-full max-w-[400px] my-auto py-1 flex flex-col items-center relative z-10">
        {/* Crisp centered opaque album artwork */}
        {currentTrack ? (
          <div
            className="artwork-interactive relative rounded-2xl overflow-hidden cursor-pointer"
            style={{
              boxShadow: 'var(--accent-artwork-shadow, var(--shadow-artwork))',
            }}
            onClick={onTogglePlay}
            role="button"
            tabIndex={0}
            aria-label={isPlaying ? 'Pause current song' : 'Play current song'}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onTogglePlay();
              }
            }}
          >
            <TrackArtwork
              src={currentTrack.artworkUrl}
              alt={`${currentTrack.album} cover art`}
              size="xl"
              rounded="rounded-2xl"
              className={
                isPlaying
                  ? 'transition-transform duration-300'
                  : 'transition-transform duration-300 scale-[0.985]'
              }
            />
          </div>
        ) : (
          <div
            className="glass-panel w-full max-w-[290px] py-4 px-5 rounded-2xl flex flex-col items-center justify-center text-center"
            style={{ boxShadow: 'var(--shadow-artwork)' }}
          >
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center mb-2.5 shrink-0 text-white shadow-sm"
              style={{ background: 'var(--accent-btn-bg)' }}
            >
              <Music size={24} strokeWidth={1.7} aria-hidden="true" />
            </div>
            <p className="text-[14.5px] font-semibold text-[var(--text-primary)]">
              {hasTracks ? 'Select a track to play' : 'No music yet'}
            </p>
            <p className="text-[12px] text-[var(--text-secondary)] mt-1 leading-snug max-w-[230px]">
              {hasTracks
                ? 'Choose any song from your library or playlist.'
                : 'Select a music folder or add local audio files to begin.'}
            </p>
            {!hasTracks && (
              <div className="flex flex-wrap items-center justify-center gap-2 mt-3.5">
                <button
                  type="button"
                  onClick={onImportFolder}
                  className="accent-btn px-3.5 py-1.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FolderOpen size={13} />
                  <span>Select Folder</span>
                </button>
                <button
                  type="button"
                  onClick={onImportFiles}
                  className="glass-btn px-3.5 py-1.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileMusic size={13} />
                  <span>Add Files</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Track Title, Artist, Album, Favorite */}
        <div className="w-full mt-3.5 flex items-start justify-center relative min-h-[60px]">
          <div className="text-center px-10 max-w-full">
            <h1 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-[var(--text-primary)] truncate">
              {currentTrack ? currentTrack.title : 'Ready to listen'}
            </h1>
            {currentTrack ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenArtist(currentTrack.artist)}
                  className="block mx-auto text-[14px] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] transition-colors truncate max-w-full mt-0.5"
                >
                  {currentTrack.artist}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAlbum(currentTrack.album)}
                  className="block mx-auto text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors truncate max-w-full"
                >
                  {currentTrack.album}
                </button>
              </>
            ) : (
              <p className="text-[13px] text-[var(--text-secondary)] mt-1">
                Drop MP3, FLAC, WAV, OGG, M4A, or .LRC files anywhere
              </p>
            )}
          </div>

          {currentTrack && (
            <button
              type="button"
              onClick={() => onToggleFavorite(currentTrack.id)}
              title={currentTrack.favorite ? 'Remove from favorites' : 'Add to favorites'}
              aria-label={currentTrack.favorite ? 'Remove from favorites' : 'Add to favorites'}
              aria-pressed={currentTrack.favorite}
              className="absolute right-0 top-1.5 w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-rose-500 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <Heart
                size={18}
                className={currentTrack.favorite ? 'fill-rose-500 text-rose-500' : ''}
              />
            </button>
          )}
        </div>

        {/* 3-Line Lyrics Preview (shown ONLY when Lyrics side tab is closed/minimized; replaces waveform visualizer) */}
        {showInlineLyricsArea && (
          <div className="w-full mt-3 px-2 min-h-[78px] flex flex-col items-center justify-center text-center">
            {inlineLyrics ? (
              <button
                type="button"
                onClick={() => onTogglePanel('lyrics')}
                title="Open full lyrics panel"
                data-testid="inline-lyrics-preview"
                className="w-full flex flex-col items-center gap-1 rounded-xl py-1 px-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
              >
                <span className="text-[12.5px] leading-snug text-[var(--text-muted)] opacity-55 truncate max-w-full min-h-[18px]">
                  {inlineLyrics.prev || '\u00A0'}
                </span>
                <span
                  key={inlineLyrics.key}
                  className="beats-lyric-fade text-[15px] sm:text-[15.5px] font-bold leading-snug text-[var(--text-primary)] line-clamp-2 max-w-full"
                >
                  {inlineLyrics.active}
                </span>
                <span className="text-[12.5px] leading-snug text-[var(--text-muted)] opacity-60 truncate max-w-full min-h-[18px]">
                  {inlineLyrics.next || '\u00A0'}
                </span>
              </button>
            ) : currentTrack ? (
              <button
                type="button"
                onClick={() => onTogglePanel('lyrics')}
                className="text-[12px] text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition-colors py-2 px-3 rounded-full"
              >
                No lyrics yet — click to add .LRC lyrics
              </button>
            ) : null}
          </div>
        )}

        {/* Proximity-Glow Song Timeline with Elapsed & Remaining Time */}
        <div className="w-full mt-2">
          <div className="flex items-center justify-between text-[11.5px] font-medium tabular-nums text-[var(--text-secondary)] mb-1.5">
            <span data-testid="elapsed-time">{formatDuration(currentTime)}</span>
            <span data-testid="remaining-time">
              {formatRemainingTime(currentTime, effectiveDuration)}
            </span>
          </div>
          <ProximityTimeline
            currentTime={currentTime}
            duration={effectiveDuration}
            disabled={!currentTrack}
            cursorResponsivity={cursorResponsivity}
            ariaLabel="Playback seek bar"
            onSeek={onSeek}
          />
        </div>

        {/* Circular Glass Transport Controls */}
        <div className="flex items-center justify-center gap-5 mt-4">
          <button
            type="button"
            onClick={onPrev}
            disabled={!currentTrack}
            title="Previous track"
            aria-label="Previous track"
            className="glass-btn w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-45"
          >
            <SkipBack size={18} fill="currentColor" strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!currentTrack && !hasTracks}
            title={isPlaying ? 'Pause' : 'Play'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            data-testid="play-pause-btn"
            className="glass-btn w-14 h-14 rounded-full flex items-center justify-center disabled:opacity-45"
          >
            {isPlaying ? (
              <Pause size={24} fill="currentColor" strokeWidth={1.6} />
            ) : (
              <Play size={24} fill="currentColor" strokeWidth={1.6} className="translate-x-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!currentTrack}
            title="Next track"
            aria-label="Next track"
            className="glass-btn w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-45"
          >
            <SkipForward size={18} fill="currentColor" strokeWidth={1.6} />
          </button>
        </div>

        {/* Bottom Utility Controls (Volume slider shown when clicking this icon or pressing volume keys) */}
        <div className="w-full mt-4 flex items-center justify-center gap-2.5">
          <div className="relative" ref={volumeBtnRef}>
            <button
              type="button"
              onClick={() => setShowVolumePopover((v) => !v)}
              onDoubleClick={onToggleMute}
              title={muted ? 'Unmute (click to adjust volume)' : 'Adjust volume (double-click to mute)'}
              aria-label="Adjust volume"
              aria-expanded={showVolumePopover}
              className={`glass-btn w-9 h-9 rounded-full flex items-center justify-center ${
                showVolumePopover || muted ? 'glass-btn-active' : ''
              }`}
            >
              {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>

            {showVolumePopover && (
              <div
                data-testid="volume-popover"
                className="absolute bottom-12 left-1/2 -translate-x-1/2 z-40 px-3.5 py-2.5 rounded-full bg-[var(--bg-surface-strong)] border border-[var(--accent-border)] shadow-2xl flex items-center gap-2.5 w-[210px] beats-lyric-fade"
              >
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="text-[var(--text-primary)] hover:text-[var(--accent-primary)] transition-colors shrink-0"
                >
                  {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volumeDisplay}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  aria-label="Volume"
                  className="beats-slider flex-1"
                  style={{ background: volTrackBg, height: '4px', borderRadius: '999px' }}
                />
                <span className="text-[11px] font-semibold tabular-nums text-[var(--text-secondary)] w-8 text-right shrink-0">
                  {Math.round(volumeDisplay * 100)}%
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onCycleRepeat}
            title={
              repeatMode === 'one'
                ? 'Loop current song (active)'
                : repeatMode === 'all'
                  ? 'Loop all songs (active)'
                  : 'Play 1 by 1 (click to loop)'
            }
            aria-label={`Playback loop mode: ${repeatMode}`}
            aria-pressed={!shuffle && repeatMode !== 'off'}
            className={`glass-btn w-9 h-9 rounded-full flex items-center justify-center ${
              !shuffle && repeatMode !== 'off' ? 'glass-btn-active' : ''
            }`}
          >
            <RepeatIcon size={15} />
          </button>

          <button
            type="button"
            onClick={onToggleShuffle}
            title={shuffle ? 'Smart Shuffle on (no repeats until all played)' : 'Smart Shuffle off'}
            aria-label="Toggle smart shuffle"
            aria-pressed={shuffle}
            className={`glass-btn w-9 h-9 rounded-full flex items-center justify-center ${
              shuffle ? 'glass-btn-active' : ''
            }`}
          >
            <Shuffle size={15} />
          </button>

          <button
            type="button"
            onClick={() => onTogglePanel('lyrics')}
            title="Toggle lyrics panel (Ctrl+L)"
            aria-label="Toggle lyrics panel"
            aria-pressed={rightPanel === 'lyrics'}
            className={`glass-btn w-9 h-9 rounded-full flex items-center justify-center ${
              rightPanel === 'lyrics' ? 'glass-btn-active' : ''
            }`}
          >
            <AlignLeft size={15} />
          </button>

          <button
            type="button"
            onClick={() => onTogglePanel('queue')}
            title="Toggle queue panel (Ctrl+J)"
            aria-label="Toggle queue panel"
            aria-pressed={rightPanel === 'queue'}
            className={`glass-btn w-9 h-9 rounded-full flex items-center justify-center ${
              rightPanel === 'queue' ? 'glass-btn-active' : ''
            }`}
          >
            <ListEnd size={15} />
          </button>
        </div>
      </div>

      {/* Transient Volume HUD — appears when a volume key is pressed */}
      {showVolumeHud && !showVolumePopover && (
        <div
          role="status"
          aria-live="polite"
          data-testid="volume-hud"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-full bg-[var(--bg-surface-strong)] border border-[var(--accent-border)] shadow-2xl flex items-center gap-3 w-[240px] max-w-[88vw] beats-lyric-fade"
        >
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="text-[var(--text-primary)] hover:text-[var(--accent-primary)] transition-colors shrink-0"
          >
            {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volumeDisplay}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            aria-label="Volume"
            className="beats-slider flex-1"
            style={{ background: volTrackBg, height: '4px', borderRadius: '999px' }}
          />
          <span className="text-[11.5px] font-semibold tabular-nums text-[var(--text-secondary)] w-9 text-right shrink-0">
            {Math.round(volumeDisplay * 100)}%
          </span>
        </div>
      )}
    </section>
  );
}
