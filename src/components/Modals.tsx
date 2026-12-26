import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Playlist, Track } from '../types/music';
import { formatDuration, formatFileSize } from '../utils/playbackLogic';

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

function ModalShell({ title, onClose, children }: ModalShellProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/35 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface-strong)] backdrop-blur-2xl border border-[var(--border-subtle)] shadow-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[16px] font-bold text-[var(--text-primary)]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PlaylistModal({
  mode,
  initialName = '',
  initialDescription = '',
  onSave,
  onClose,
}: {
  mode: 'create' | 'rename';
  initialName?: string;
  initialDescription?: string;
  onSave: (name: string, description: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed, description.trim());
  };

  return (
    <ModalShell title={mode === 'create' ? 'New Playlist' : 'Rename Playlist'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label htmlFor="playlist-name-input" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
            Playlist name
          </label>
          <input
            id="playlist-name-input"
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Late Night Focus"
            required
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/50"
          />
        </div>
        <div>
          <label htmlFor="playlist-desc-input" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
            Description (optional)
          </label>
          <input
            id="playlist-desc-input"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mood or notes"
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/50"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="glass-btn px-4 py-2 rounded-full text-[12.5px] font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="accent-btn px-4 py-2 rounded-full text-[12.5px] font-semibold"
          >
            {mode === 'create' ? 'Create' : 'Save'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function MetadataModal({
  track,
  onSave,
  onClose,
}: {
  track: Track;
  onSave: (patch: Partial<Track>) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist);
  const [album, setAlbum] = useState(track.album);
  const [year, setYear] = useState(track.year ? String(track.year) : '');
  const [genre, setGenre] = useState(track.genre || '');
  const [trackNumber, setTrackNumber] = useState(track.trackNumber ? String(track.trackNumber) : '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      title: title.trim(),
      artist: artist.trim() || 'Unknown Artist',
      album: album.trim() || 'Unknown Album',
      year: year ? parseInt(year, 10) || undefined : undefined,
      trackNumber: trackNumber ? parseInt(trackNumber, 10) || undefined : undefined,
      genre: genre.trim() || undefined,
      manualMetadata: true,
    });
  };

  return (
    <ModalShell title="Song Info & Metadata" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] text-[11.5px] text-[var(--text-secondary)] space-y-0.5 tabular-nums">
          <p className="truncate"><strong className="text-[var(--text-primary)]">File:</strong> {track.relativePath || track.fileName}</p>
          <p><strong className="text-[var(--text-primary)]">Duration:</strong> {formatDuration(track.duration)} · <strong className="text-[var(--text-primary)]">Size:</strong> {formatFileSize(track.fileSize)}</p>
          <p><strong className="text-[var(--text-primary)]">Plays:</strong> {track.playCount}</p>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            aria-label="Track title"
            required
            className="w-full px-3 py-2 rounded-xl bg-white/80 dark:bg-[#0d0d0d] border border-[var(--border-subtle)] text-[13px]"
          />
          <input
            type="text"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            placeholder="Artist"
            aria-label="Track artist"
            className="w-full px-3 py-2 rounded-xl bg-white/80 dark:bg-[#0d0d0d] border border-[var(--border-subtle)] text-[13px]"
          />
          <input
            type="text"
            value={album}
            onChange={(e) => setAlbum(e.target.value)}
            placeholder="Album"
            aria-label="Track album"
            className="w-full px-3 py-2 rounded-xl bg-white/80 dark:bg-[#0d0d0d] border border-[var(--border-subtle)] text-[13px]"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="Year"
              aria-label="Release year"
              className="px-3 py-2 rounded-xl bg-white/80 dark:bg-[#0d0d0d] border border-[var(--border-subtle)] text-[13px] tabular-nums"
            />
            <input
              type="number"
              value={trackNumber}
              onChange={(e) => setTrackNumber(e.target.value)}
              placeholder="Track #"
              aria-label="Track number"
              className="px-3 py-2 rounded-xl bg-white/80 dark:bg-[#0d0d0d] border border-[var(--border-subtle)] text-[13px] tabular-nums"
            />
            <input
              type="text"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              placeholder="Genre"
              aria-label="Genre"
              className="px-3 py-2 rounded-xl bg-white/80 dark:bg-[#0d0d0d] border border-[var(--border-subtle)] text-[13px]"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="glass-btn px-4 py-2 rounded-full text-[12.5px] font-semibold">
            Cancel
          </button>
          <button
            type="submit"
            className="accent-btn px-4 py-2 rounded-full text-[12.5px] font-semibold"
          >
            Save changes
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function AddToPlaylistModal({
  playlists,
  trackCount,
  onSelect,
  onCreateNew,
  onClose,
}: {
  playlists: Playlist[];
  trackCount: number;
  onSelect: (playlistId: string) => void;
  onCreateNew: () => void;
  onClose: () => void;
}) {
  return (
    <ModalShell title={`Add ${trackCount === 1 ? 'song' : `${trackCount} songs`} to playlist`} onClose={onClose}>
      <div className="space-y-1.5 max-h-60 overflow-y-auto beats-scroll mb-4">
        {playlists.length === 0 ? (
          <p className="text-[13px] text-[var(--text-secondary)] py-4 text-center">
            No custom playlists yet. Create one below.
          </p>
        ) : (
          playlists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              onClick={() => onSelect(pl.id)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left"
            >
              <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">{pl.name}</span>
              <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">{pl.trackIds.length} tracks</span>
            </button>
          ))
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="glass-btn px-4 py-2 rounded-full text-[12.5px] font-semibold">
          Cancel
        </button>
        <button
          type="button"
          onClick={onCreateNew}
          className="accent-btn px-4 py-2 rounded-full text-[12.5px] font-semibold"
        >
          New playlist
        </button>
      </div>
    </ModalShell>
  );
}

export function ConfirmModal({
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <ModalShell title={title} onClose={onClose}>
      <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed mb-5">{message}</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="glass-btn px-4 py-2 rounded-full text-[12.5px] font-semibold">
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`px-4 py-2 rounded-full text-[12.5px] font-semibold ${
            destructive
              ? 'bg-rose-500 hover:bg-rose-600 text-white'
              : 'accent-btn'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}
