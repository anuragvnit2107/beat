import { GripVertical, ListEnd, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Track } from '../types/music';
import { formatDuration } from '../utils/playbackLogic';
import { TrackArtwork } from './TrackArtwork';

interface QueuePanelProps {
  currentTrack: Track | null;
  queueTracks: Track[];
  onClose: () => void;
  onPlayTrack: (track: Track, queueIndex: number) => void;
  onRemoveFromQueue: (queueIndex: number) => void;
  onClearQueue: () => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
}

export function QueuePanel({
  currentTrack,
  queueTracks,
  onClose,
  onPlayTrack,
  onRemoveFromQueue,
  onClearQueue,
  onReorderQueue,
}: QueuePanelProps) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  return (
    <aside
      aria-label="Playback queue panel"
      className="w-[300px] lg:w-[320px] shrink-0 h-full flex flex-col glass-panel border-y-0 border-r-0 rounded-none max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:shadow-2xl max-lg:bg-[var(--bg-surface-strong)]"
    >
      <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <ListEnd size={16} className="text-[var(--text-primary)]" aria-hidden="true" />
          <h2 className="text-[15px] font-bold text-[var(--text-primary)]">Queue</h2>
        </div>
        <div className="flex items-center gap-1">
          {queueTracks.length > 0 && (
            <button
              type="button"
              onClick={onClearQueue}
              className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[var(--text-secondary)] hover:text-rose-500 hover:bg-rose-500/10"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close queue panel"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 beats-scroll space-y-4">
        {currentTrack && (
          <div>
            <p className="px-1.5 pb-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
              Now playing
            </p>
            <div className="flex items-center gap-2.5 p-2 rounded-xl active-nav-item">
              <TrackArtwork src={currentTrack.artworkUrl} alt={currentTrack.title} size="xs" rounded="rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold truncate">{currentTrack.title}</p>
                <p className="text-[11px] opacity-80 truncate">{currentTrack.artist}</p>
              </div>
              <span className="text-[11px] tabular-nums opacity-80 shrink-0">
                {formatDuration(currentTrack.duration)}
              </span>
            </div>
          </div>
        )}

        <div>
          <p className="px-1.5 pb-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
            Up next · {queueTracks.length} {queueTracks.length === 1 ? 'track' : 'tracks'}
          </p>

          {queueTracks.length === 0 ? (
            <div className="py-10 px-4 text-center text-[12.5px] text-[var(--text-muted)]">
              Your queue is empty. Right-click any song and choose "Add to queue" or "Play next".
            </div>
          ) : (
            <div className="space-y-1">
              {queueTracks.map((track, idx) => (
                <div
                  key={`${track.id}-q-${idx}`}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverIdx(idx);
                  }}
                  onDragLeave={() => setOverIdx(null)}
                  onDrop={() => {
                    if (dragIdx !== null && dragIdx !== idx) onReorderQueue(dragIdx, idx);
                    setDragIdx(null);
                    setOverIdx(null);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setOverIdx(null);
                  }}
                  className={`cursor-spotlight interactive-row group flex items-center gap-2 p-1.5 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.06] ${
                    overIdx === idx && dragIdx !== idx ? 'ring-2 ring-[var(--accent-primary)]/60' : ''
                  }`}
                >
                  <GripVertical size={13} className="text-[var(--text-muted)] cursor-grab shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, idx)}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                  >
                    <TrackArtwork src={track.artworkUrl} alt={track.title} size="xs" rounded="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">{track.title}</p>
                      <p className="text-[11px] text-[var(--text-secondary)] truncate">{track.artist}</p>
                    </div>
                  </button>
                  <span className="text-[11px] tabular-nums text-[var(--text-muted)] shrink-0">
                    {formatDuration(track.duration)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveFromQueue(idx)}
                    aria-label={`Remove ${track.title} from queue`}
                    className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
