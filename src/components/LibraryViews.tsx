import {
  ArrowLeft,
  ArrowUpDown,
  Clock,
  Disc3,
  Download,
  FolderOpen,
  Heart,
  ListMusic,
  MoreHorizontal,
  Play,
  Plus,
  Shuffle,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ActiveView, HistoryEntry, Playlist, Track } from '../types/music';
import {
  formatDuration,
  formatDurationWords,
  formatRelativeDate,
  groupHistoryByDate,
} from '../utils/playbackLogic';
import { TrackArtwork } from './TrackArtwork';

type SortKey = 'title' | 'artist' | 'album' | 'duration' | 'dateAdded';

interface LibraryViewsProps {
  view: Exclude<ActiveView, 'home' | 'settings'>;
  tracks: Track[];
  playlists: Playlist[];
  history: HistoryEntry[];
  currentTrackId: string | null;
  selectedAlbum: string | null;
  selectedArtist: string | null;
  selectedPlaylistId: string | null;
  onSelectAlbum: (album: string | null) => void;
  onSelectArtist: (artist: string | null) => void;
  onSelectPlaylist: (id: string | null) => void;
  onPlayTrack: (track: Track, contextTracks?: Track[]) => void;
  onShuffleTracks: (list: Track[]) => void;
  onToggleFavorite: (trackId: string) => void;
  onTrackContextMenu: (e: React.MouseEvent, track: Track) => void;
  onAddTracksToQueue: (trackIds: string[]) => void;
  onOpenAddToPlaylist: (trackIds: string[]) => void;
  onNewPlaylist: () => void;
  onRenamePlaylist: (playlist: Playlist) => void;
  onDeletePlaylist: (playlist: Playlist) => void;
  onExportPlaylist: (playlist: Playlist) => void;
  onImportM3u: (file: File) => void;
  onReorderPlaylistTracks: (playlistId: string, fromIdx: number, toIdx: number) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onClearHistory: () => void;
  onImportFolder: () => void;
  onImportFiles: () => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';
}

export function LibraryViews(props: LibraryViewsProps) {
  const {
    view,
    tracks,
    playlists,
    history,
    currentTrackId,
    selectedAlbum,
    selectedArtist,
    selectedPlaylistId,
    onSelectAlbum,
    onSelectArtist,
    onSelectPlaylist,
    onPlayTrack,
    onShuffleTracks,
    onToggleFavorite,
    onTrackContextMenu,
    onAddTracksToQueue,
    onOpenAddToPlaylist,
    onNewPlaylist,
    onRenamePlaylist,
    onDeletePlaylist,
    onExportPlaylist,
    onImportM3u,
    onReorderPlaylistTracks,
    onRemoveTrackFromPlaylist,
    onClearHistory,
    onImportFolder,
    onImportFiles,
  } = props;

  const [sortKey, setSortKey] = useState<SortKey>('title');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const m3uInputRef = useRef<HTMLInputElement | null>(null);

  const tracksById = useMemo(() => {
    const m = new Map<string, Track>();
    for (const t of tracks) m.set(t.id, t);
    return m;
  }, [tracks]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((p) => !p);
    else {
      setSortKey(key);
      setSortAsc(key !== 'dateAdded');
    }
  };

  const sortTracks = (list: Track[]): Track[] => {
    const copy = [...list];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'title') cmp = a.title.localeCompare(b.title);
      else if (sortKey === 'artist') cmp = a.artist.localeCompare(b.artist);
      else if (sortKey === 'album') cmp = a.album.localeCompare(b.album);
      else if (sortKey === 'duration') cmp = (a.duration || 0) - (b.duration || 0);
      else if (sortKey === 'dateAdded') cmp = a.dateAdded - b.dateAdded;
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  };

  const emptyLibraryCard = (title: string, subtitle: string) => (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4 text-accent border border-[var(--accent-border)]"
        style={{ background: 'var(--accent-soft)' }}
      >
        <Disc3 size={30} strokeWidth={1.6} />
      </div>
      <h2 className="text-[18px] font-bold text-[var(--text-primary)]">{title}</h2>
      <p className="text-[13.5px] text-[var(--text-secondary)] mt-1 max-w-sm">{subtitle}</p>
      <div className="flex items-center gap-2.5 mt-5">
        <button
          type="button"
          onClick={onImportFolder}
          className="accent-btn px-4 py-2 rounded-full text-[13px] font-semibold flex items-center gap-2"
        >
          <FolderOpen size={15} />
          <span>Select Music Folder</span>
        </button>
        <button
          type="button"
          onClick={onImportFiles}
          className="glass-btn px-4 py-2 rounded-full text-[13px] font-semibold flex items-center gap-2"
        >
          <Plus size={15} />
          <span>Add Audio Files</span>
        </button>
      </div>
    </div>
  );

  // ALBUMS VIEW / DETAIL
  if (view === 'albums') {
    const albumGroups = new Map<string, Track[]>();
    for (const t of tracks) {
      const key = t.album || 'Unknown Album';
      const arr = albumGroups.get(key) || [];
      arr.push(t);
      albumGroups.set(key, arr);
    }

    if (selectedAlbum && albumGroups.has(selectedAlbum)) {
      const albumTracks = [...(albumGroups.get(selectedAlbum) || [])].sort(
        (a, b) => (a.trackNumber || 999) - (b.trackNumber || 999) || a.title.localeCompare(b.title)
      );
      const first = albumTracks[0];
      const totalDur = albumTracks.reduce((s, t) => s + (t.duration || 0), 0);
      return (
        <div className="flex-1 overflow-y-auto p-6 beats-scroll">
          <button
            type="button"
            onClick={() => onSelectAlbum(null)}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-5"
          >
            <ArrowLeft size={15} />
            <span>Back to Albums</span>
          </button>

          <div className="flex flex-col sm:flex-row gap-6 items-start sm:items-end mb-7">
            <TrackArtwork
              src={first?.artworkUrl}
              alt={selectedAlbum}
              size="lg"
              rounded="rounded-2xl"
              variant="album"
              className="shadow-lg"
            />
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-[var(--text-muted)]">Album</p>
              <h1 className="text-[28px] font-bold text-[var(--text-primary)] tracking-tight leading-tight">
                {selectedAlbum}
              </h1>
              <p className="text-[13.5px] text-[var(--text-secondary)] mt-1">
                {first?.artist || 'Unknown Artist'}
                {first?.year ? ` · ${first.year}` : ''}
                {` · ${albumTracks.length} tracks · ${formatDuration(totalDur)}`}
              </p>
              <div className="flex items-center gap-2.5 mt-4">
                <button
                  type="button"
                  onClick={() => onPlayTrack(albumTracks[0], albumTracks)}
                  className="accent-btn px-4 py-2 rounded-full text-[13px] font-semibold flex items-center gap-1.5"
                >
                  <Play size={14} fill="currentColor" />
                  <span>Play album</span>
                </button>
                <button
                  type="button"
                  onClick={() => onShuffleTracks(albumTracks)}
                  className="glass-btn px-4 py-2 rounded-full text-[13px] font-semibold flex items-center gap-1.5"
                >
                  <Shuffle size={14} />
                  <span>Shuffle</span>
                </button>
              </div>
            </div>
          </div>

          <TrackTable
            tracks={albumTracks}
            currentTrackId={currentTrackId}
            onPlay={(t) => onPlayTrack(t, albumTracks)}
            onToggleFavorite={onToggleFavorite}
            onContextMenu={onTrackContextMenu}
          />
        </div>
      );
    }

    const albums = Array.from(albumGroups.entries()).sort(([a], [b]) => a.localeCompare(b));
    return (
      <div className="flex-1 overflow-y-auto p-6 beats-scroll">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h1 className="text-[22px] font-bold text-[var(--text-primary)]">Albums</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">{albums.length} albums in your library</p>
          </div>
        </div>
        {albums.length === 0 ? (
          emptyLibraryCard('No albums found', 'Import a music folder to browse albums with embedded artwork.')
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-5">
            {albums.map(([albumName, albumTracks]) => {
              const first = albumTracks[0];
              return (
                <div
                  key={albumName}
                  className="cursor-spotlight interactive-card group p-3 rounded-2xl glass-panel"
                >
                  <div className="relative mb-3">
                    <button
                      type="button"
                      onClick={() => onSelectAlbum(albumName)}
                      className="block w-full rounded-xl overflow-hidden text-left"
                    >
                      <TrackArtwork
                        src={first.artworkUrl}
                        alt={albumName}
                        size="fill"
                        rounded="rounded-xl"
                        variant="album"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlayTrack(albumTracks[0], albumTracks)}
                      title={`Play ${albumName}`}
                      aria-label={`Play album ${albumName}`}
                      className="accent-btn absolute right-2 bottom-2 w-9 h-9 rounded-full shadow-lg flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                    >
                      <Play size={15} fill="currentColor" className="translate-x-0.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectAlbum(albumName)}
                    className="block w-full text-left"
                  >
                    <p className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">{albumName}</p>
                    <p className="text-[12px] text-[var(--text-secondary)] truncate">{first.artist}</p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                      {first.year ? `${first.year} · ` : ''}{albumTracks.length} {albumTracks.length === 1 ? 'track' : 'tracks'}
                    </p>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ARTISTS VIEW / DETAIL
  if (view === 'artists') {
    const artistGroups = new Map<string, Track[]>();
    for (const t of tracks) {
      const key = t.artist || 'Unknown Artist';
      const arr = artistGroups.get(key) || [];
      arr.push(t);
      artistGroups.set(key, arr);
    }

    if (selectedArtist && artistGroups.has(selectedArtist)) {
      const artistTracks = artistGroups.get(selectedArtist) || [];
      const albums = Array.from(new Set(artistTracks.map((t) => t.album)));
      const firstArt = artistTracks.find((t) => t.artworkUrl)?.artworkUrl;
      return (
        <div className="flex-1 overflow-y-auto p-6 beats-scroll">
          <button
            type="button"
            onClick={() => onSelectArtist(null)}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-5"
          >
            <ArrowLeft size={15} />
            <span>Back to Artists</span>
          </button>

          <div className="flex items-center gap-5 mb-7">
            {firstArt ? (
              <TrackArtwork src={firstArt} alt={selectedArtist} size="lg" rounded="rounded-full" />
            ) : (
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center text-[28px] font-bold text-accent border border-[var(--accent-border)] shrink-0"
                style={{ background: 'var(--accent-soft)' }}
              >
                {getInitials(selectedArtist)}
              </div>
            )}
            <div>
              <p className="text-[12px] text-[var(--text-muted)]">Artist</p>
              <h1 className="text-[28px] font-bold text-[var(--text-primary)]">{selectedArtist}</h1>
              <p className="text-[13px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                {albums.length} {albums.length === 1 ? 'album' : 'albums'} · {artistTracks.length} {artistTracks.length === 1 ? 'song' : 'songs'}
              </p>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => onPlayTrack(artistTracks[0], artistTracks)}
                  className="accent-btn px-4 py-1.5 rounded-full text-[12.5px] font-semibold"
                >
                  Play all
                </button>
                <button
                  type="button"
                  onClick={() => onShuffleTracks(artistTracks)}
                  className="glass-btn px-4 py-1.5 rounded-full text-[12.5px] font-semibold"
                >
                  Shuffle
                </button>
              </div>
            </div>
          </div>

          <TrackTable
            tracks={artistTracks}
            currentTrackId={currentTrackId}
            onPlay={(t) => onPlayTrack(t, artistTracks)}
            onToggleFavorite={onToggleFavorite}
            onContextMenu={onTrackContextMenu}
          />
        </div>
      );
    }

    const artists = Array.from(artistGroups.entries()).sort(([a], [b]) => a.localeCompare(b));
    return (
      <div className="flex-1 overflow-y-auto p-6 beats-scroll">
        <h1 className="text-[22px] font-bold text-[var(--text-primary)] mb-1">Artists</h1>
        <p className="text-[13px] text-[var(--text-secondary)] mb-5">{artists.length} artists discovered</p>
        {artists.length === 0 ? (
          emptyLibraryCard('No artists found', 'Add local audio files to organize your collection by artist.')
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
            {artists.map(([name, list]) => {
              const albCount = new Set(list.map((t) => t.album)).size;
              const art = list.find((t) => t.artworkUrl)?.artworkUrl;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => onSelectArtist(name)}
                  className="cursor-spotlight interactive-card glass-panel rounded-2xl p-4 flex flex-col items-center text-center"
                >
                  {art ? (
                    <TrackArtwork src={art} alt={name} size="lg" rounded="rounded-full" className="w-20 h-20 mb-3" />
                  ) : (
                    <div
                      className="w-20 h-20 rounded-full mb-3 flex items-center justify-center text-[22px] font-bold text-accent border border-[var(--accent-border)]"
                      style={{ background: 'var(--accent-soft)' }}
                    >
                      {getInitials(name)}
                    </div>
                  )}
                  <p className="text-[14px] font-semibold text-[var(--text-primary)] truncate w-full">{name}</p>
                  <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                    {albCount} {albCount === 1 ? 'album' : 'albums'} · {list.length} {list.length === 1 ? 'song' : 'songs'}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // PLAYLISTS VIEW / DETAIL
  if (view === 'playlists') {
    const activePl = selectedPlaylistId ? playlists.find((p) => p.id === selectedPlaylistId) : null;
    if (activePl) {
      const plTracks = activePl.trackIds.map((id) => tracksById.get(id)).filter((t): t is Track => Boolean(t));
      const totalDur = plTracks.reduce((s, t) => s + (t.duration || 0), 0);
      return (
        <div className="flex-1 overflow-y-auto p-6 beats-scroll">
          <button
            type="button"
            onClick={() => onSelectPlaylist(null)}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-5"
          >
            <ArrowLeft size={15} />
            <span>Back to Playlists</span>
          </button>

          <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
            <div>
              <p className="text-[12px] text-[var(--text-muted)]">Playlist</p>
              <h1 className="text-[28px] font-bold text-[var(--text-primary)]">{activePl.name}</h1>
              {activePl.description && (
                <p className="text-[13px] text-[var(--text-secondary)] mt-1">{activePl.description}</p>
              )}
              <p className="text-[12.5px] text-[var(--text-muted)] mt-1 tabular-nums">
                {plTracks.length} {plTracks.length === 1 ? 'track' : 'tracks'} · {formatDurationWords(totalDur).replace(' remaining', '')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {plTracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onPlayTrack(plTracks[0], plTracks)}
                    className="accent-btn px-4 py-2 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5"
                  >
                    <Play size={14} fill="currentColor" />
                    <span>Play all</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onShuffleTracks(plTracks)}
                    className="glass-btn px-3.5 py-2 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5"
                  >
                    <Shuffle size={14} />
                    <span>Shuffle</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onRenamePlaylist(activePl)}
                className="glass-btn px-3.5 py-2 rounded-full text-[12.5px] font-semibold"
              >
                Rename
              </button>
              <button
                type="button"
                onClick={() => onExportPlaylist(activePl)}
                className="glass-btn px-3.5 py-2 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5"
              >
                <Download size={13} />
                <span>Export M3U</span>
              </button>
              <button
                type="button"
                onClick={() => onDeletePlaylist(activePl)}
                className="glass-btn px-3.5 py-2 rounded-full text-[12.5px] font-semibold text-rose-500"
              >
                Delete
              </button>
            </div>
          </div>

          {plTracks.length === 0 ? (
            <div className="glass-panel rounded-2xl p-10 text-center text-[13px] text-[var(--text-secondary)]">
              This playlist is empty. Go to Songs and add tracks to it.
            </div>
          ) : (
            <div className="space-y-1">
              {plTracks.map((track, idx) => (
                <div
                  key={`${track.id}-${idx}`}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null && dragIdx !== idx) {
                      onReorderPlaylistTracks(activePl.id, dragIdx, idx);
                    }
                    setDragIdx(null);
                  }}
                  className={`cursor-spotlight interactive-row flex items-center gap-3 px-3 py-2 rounded-xl transition-colors ${
                    track.id === currentTrackId
                      ? 'active-nav-item'
                      : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="w-6 text-[12px] tabular-nums text-[var(--text-muted)] text-center">{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, plTracks)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    <TrackArtwork src={track.artworkUrl} alt={track.title} size="xs" rounded="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-[var(--text-primary)] truncate">{track.title}</p>
                      <p className="text-[11.5px] text-[var(--text-secondary)] truncate">{track.artist} · {track.album}</p>
                    </div>
                  </button>
                  <span className="text-[12px] tabular-nums text-[var(--text-muted)]">{formatDuration(track.duration)}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveTrackFromPlaylist(activePl.id, track.id)}
                    aria-label={`Remove ${track.title} from ${activePl.name}`}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="flex-1 overflow-y-auto p-6 beats-scroll">
        <input
          ref={m3uInputRef}
          type="file"
          accept=".m3u,.m3u8"
          className="sr-only"
          aria-label="Import M3U playlist file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onImportM3u(file);
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-[22px] font-bold text-[var(--text-primary)]">Playlists</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">Create, reorder, and export M3U playlists</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => m3uInputRef.current?.click()}
              className="glass-btn px-3.5 py-2 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5"
            >
              <Upload size={14} />
              <span>Import M3U</span>
            </button>
            <button
              type="button"
              onClick={onNewPlaylist}
              className="accent-btn px-4 py-2 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>New Playlist</span>
            </button>
          </div>
        </div>

        {playlists.length === 0 ? (
          <div className="glass-panel rounded-2xl p-14 text-center">
            <ListMusic size={34} className="mx-auto text-[var(--text-muted)] mb-3" strokeWidth={1.6} />
            <h2 className="text-[16px] font-bold text-[var(--text-primary)]">No playlists yet</h2>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1">
              Create your first custom playlist or import an existing M3U file.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {playlists.map((pl) => {
              const plTracks = pl.trackIds.map((id) => tracksById.get(id)).filter((t): t is Track => Boolean(t));
              const totalDur = plTracks.reduce((s, t) => s + (t.duration || 0), 0);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onSelectPlaylist(pl.id)}
                  className="cursor-spotlight interactive-card glass-panel rounded-2xl p-4 text-left flex items-center gap-3.5"
                >
                  <TrackArtwork
                    src={plTracks.find((t) => t.artworkUrl)?.artworkUrl}
                    alt={pl.name}
                    size="md"
                    rounded="rounded-xl"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-semibold text-[var(--text-primary)] truncate">{pl.name}</p>
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                      {plTracks.length} {plTracks.length === 1 ? 'track' : 'tracks'} · {formatDuration(totalDur)}
                    </p>
                    {pl.description && (
                      <p className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">{pl.description}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // RECENTLY PLAYED VIEW
  if (view === 'recently-played') {
    const grouped = groupHistoryByDate(history);
    return (
      <div className="flex-1 overflow-y-auto p-6 beats-scroll">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-[22px] font-bold text-[var(--text-primary)]">Recently Played</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">Your local listening history</p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="glass-btn px-3.5 py-1.5 rounded-full text-[12px] font-semibold text-rose-500"
            >
              Clear history
            </button>
          )}
        </div>

        {grouped.length === 0 ? (
          <div className="glass-panel rounded-2xl p-14 text-center">
            <Clock size={34} className="mx-auto text-[var(--text-muted)] mb-3" strokeWidth={1.6} />
            <h2 className="text-[16px] font-bold text-[var(--text-primary)]">No playback history yet</h2>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1">
              Songs you play will appear here grouped by date.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map((group) => (
              <div key={group.label}>
                <h2 className="text-[12.5px] font-semibold text-[var(--text-muted)] mb-2 px-1">
                  {group.label}
                </h2>
                <div className="space-y-1">
                  {group.entries.map((entry) => {
                    const track = tracksById.get(entry.trackId);
                    if (!track) return null;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onPlayTrack(track)}
                        className="cursor-spotlight interactive-row w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-left"
                      >
                        <TrackArtwork src={track.artworkUrl} alt={track.title} size="xs" rounded="rounded-lg" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold text-[var(--text-primary)] truncate">{track.title}</p>
                          <p className="text-[11.5px] text-[var(--text-secondary)] truncate">{track.artist} · {track.album}</p>
                        </div>
                        <span className="text-[11.5px] text-[var(--text-muted)] shrink-0">
                          {formatRelativeDate(entry.playedAt)}
                        </span>
                        <span className="text-[11.5px] tabular-nums text-[var(--text-muted)] w-11 text-right shrink-0">
                          {formatDuration(track.duration)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // SONGS / FAVORITES / RECENTLY ADDED
  const baseList =
    view === 'favorites'
      ? tracks.filter((t) => t.favorite)
      : view === 'recently-added'
        ? [...tracks].sort((a, b) => b.dateAdded - a.dateAdded)
        : sortTracks(tracks);

  const heading =
    view === 'favorites'
      ? 'Favorites'
      : view === 'recently-added'
        ? 'Recently Added'
        : 'Songs';

  const subtitle =
    view === 'favorites'
      ? `${baseList.length} favorite ${baseList.length === 1 ? 'song' : 'songs'}`
      : view === 'recently-added'
        ? 'Newest music added to your library'
        : `${baseList.length} ${baseList.length === 1 ? 'song' : 'songs'} in your collection`;

  return (
    <div className="flex-1 overflow-y-auto p-6 beats-scroll">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-[22px] font-bold text-[var(--text-primary)]">{heading}</h1>
          <p className="text-[13px] text-[var(--text-secondary)] tabular-nums">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  onOpenAddToPlaylist(selectedIds);
                  setSelectedIds([]);
                }}
                className="glass-btn px-3 py-1.5 rounded-full text-[12px] font-semibold"
              >
                Add {selectedIds.length} to playlist
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddTracksToQueue(selectedIds);
                  setSelectedIds([]);
                }}
                className="glass-btn px-3 py-1.5 rounded-full text-[12px] font-semibold"
              >
                Queue {selectedIds.length}
              </button>
            </>
          )}
          {baseList.length > 0 && (
            <button
              type="button"
              onClick={() => onShuffleTracks(baseList)}
              className="glass-btn px-3.5 py-2 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5"
            >
              <Shuffle size={14} />
              <span>Shuffle</span>
            </button>
          )}
          <button
            type="button"
            onClick={onImportFiles}
            className="accent-btn px-3.5 py-2 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span>Add Files</span>
          </button>
        </div>
      </div>

      {baseList.length === 0 ? (
        view === 'favorites' ? (
          <div className="glass-panel rounded-2xl p-14 text-center">
            <Heart size={34} className="mx-auto text-[var(--text-muted)] mb-3" strokeWidth={1.6} />
            <h2 className="text-[16px] font-bold text-[var(--text-primary)]">No favorites yet</h2>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1">
              Click the heart icon on any playing song to save it here.
            </p>
          </div>
        ) : (
          emptyLibraryCard('No music yet', 'Select a folder or add local audio files to populate your song library.')
        )
      ) : (
        <TrackTable
          tracks={baseList}
          currentTrackId={currentTrackId}
          sortKey={view === 'songs' ? sortKey : undefined}
          sortAsc={sortAsc}
          onSort={view === 'songs' ? toggleSort : undefined}
          selectedIds={selectedIds}
          onToggleSelect={(id) =>
            setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
          }
          onPlay={(t) => onPlayTrack(t, baseList)}
          onToggleFavorite={onToggleFavorite}
          onContextMenu={onTrackContextMenu}
        />
      )}
    </div>
  );
}

interface TrackTableProps {
  tracks: Track[];
  currentTrackId: string | null;
  sortKey?: SortKey;
  sortAsc?: boolean;
  onSort?: (key: SortKey) => void;
  selectedIds?: string[];
  onToggleSelect?: (id: string) => void;
  onPlay: (track: Track) => void;
  onToggleFavorite: (trackId: string) => void;
  onContextMenu: (e: React.MouseEvent, track: Track) => void;
}

function TrackTable({
  tracks,
  currentTrackId,
  sortKey,
  onSort,
  selectedIds = [],
  onToggleSelect,
  onPlay,
  onToggleFavorite,
  onContextMenu,
}: TrackTableProps) {
  const renderSortBtn = (key: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => onSort?.(key)}
      className={`inline-flex items-center gap-1 text-[11.5px] font-semibold transition-colors ${
        sortKey === key ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
      }`}
    >
      <span>{label}</span>
      {onSort && <ArrowUpDown size={11} className="opacity-60" />}
    </button>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left min-w-[540px]">
        <thead>
          <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
            {onToggleSelect && <th className="w-8 py-2 pl-2" />}
            <th className="w-9 py-2 text-[11.5px] font-semibold">#</th>
            <th className="py-2 pr-3">{renderSortBtn('title', 'Title')}</th>
            <th className="py-2 pr-3 hidden sm:table-cell">{renderSortBtn('artist', 'Artist')}</th>
            <th className="py-2 pr-3 hidden lg:table-cell">{renderSortBtn('album', 'Album')}</th>
            <th className="py-2 pr-3 text-right w-20">{renderSortBtn('duration', 'Time')}</th>
            <th className="py-2 w-16 text-right pr-2" />
          </tr>
        </thead>
        <tbody>
          {tracks.map((track, idx) => {
            const isCurrent = track.id === currentTrackId;
            return (
              <tr
                key={track.id}
                onContextMenu={(e) => onContextMenu(e, track)}
                className={`cursor-spotlight interactive-row group border-b border-[var(--border-subtle)]/60 transition-colors ${
                  isCurrent
                    ? 'bg-[var(--accent-soft)]'
                    : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                {onToggleSelect && (
                  <td className="py-2 pl-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(track.id)}
                      onChange={() => onToggleSelect(track.id)}
                      aria-label={`Select ${track.title}`}
                      className="rounded accent-[var(--accent-primary)]"
                    />
                  </td>
                )}
                <td className="py-2 text-[12px] tabular-nums text-[var(--text-muted)]">
                  {idx + 1}
                </td>
                <td className="py-2 pr-3">
                  <button
                    type="button"
                    onClick={() => onPlay(track)}
                    className="flex items-center gap-2.5 text-left min-w-0 max-w-[260px]"
                  >
                    <TrackArtwork src={track.artworkUrl} alt={track.title} size="xs" rounded="rounded-lg" />
                    <div className="min-w-0">
                      <p className={`text-[13px] font-semibold truncate ${isCurrent ? 'text-accent' : 'text-[var(--text-primary)]'}`}>
                        {track.title}
                        {track.missing && (
                          <span className="ml-2 text-[10.5px] font-normal text-amber-600 dark:text-amber-400">
                            Missing file
                          </span>
                        )}
                      </p>
                      <p className="text-[11.5px] text-[var(--text-secondary)] truncate sm:hidden">{track.artist}</p>
                    </div>
                  </button>
                </td>
                <td className="py-2 pr-3 text-[12.5px] text-[var(--text-secondary)] hidden sm:table-cell truncate max-w-[160px]">
                  {track.artist}
                </td>
                <td className="py-2 pr-3 text-[12.5px] text-[var(--text-muted)] hidden lg:table-cell truncate max-w-[160px]">
                  {track.album}
                </td>
                <td className="py-2 pr-3 text-right text-[12px] tabular-nums text-[var(--text-muted)]">
                  {formatDuration(track.duration)}
                </td>
                <td className="py-2 pr-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(track.id)}
                      aria-label={track.favorite ? `Unfavorite ${track.title}` : `Favorite ${track.title}`}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500"
                    >
                      <Heart size={13} className={track.favorite ? 'fill-rose-500 text-rose-500' : ''} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => onContextMenu(e, track)}
                      aria-label={`More actions for ${track.title}`}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
