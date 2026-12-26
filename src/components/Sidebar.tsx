import {
  ChevronDown,
  Clock,
  Disc3,
  Heart,
  Home,
  ListMusic,
  MoreVertical,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Sparkles,
  UserRound,
  AudioLines,
} from 'lucide-react';
import { useState } from 'react';
import { ActiveView, Playlist, ThemeMode, Track } from '../types/music';
import { formatDurationWords } from '../utils/playbackLogic';
import { TrackArtwork } from './TrackArtwork';

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  theme: ThemeMode;
  playlists: Playlist[];
  activePlaylistId: string | null;
  onSelectPlaylist: (id: string | null) => void;
  playlistTracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (track: Track) => void;
  onTrackContextMenu: (e: React.MouseEvent, track: Track) => void;
  onNewPlaylist: () => void;
  onManagePlaylistMenu: (e: React.MouseEvent) => void;
  onReorderPlaylist: (fromIndex: number, toIndex: number) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'songs', label: 'Songs', icon: Music },
  { id: 'albums', label: 'Albums', icon: Disc3 },
  { id: 'artists', label: 'Artists', icon: UserRound },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'favorites', label: 'Favorites', icon: Heart },
  { id: 'recently-played', label: 'Recently Played', icon: Clock },
  { id: 'recently-added', label: 'Recently Added', icon: Sparkles },
];

export function Sidebar({
  activeView,
  onSelectView,
  collapsed,
  onToggleCollapse,
  theme,
  playlists,
  activePlaylistId,
  onSelectPlaylist,
  playlistTracks,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onTrackContextMenu,
  onNewPlaylist,
  onManagePlaylistMenu,
  onReorderPlaylist,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) || null;
  const currentIdx = playlistTracks.findIndex((t) => t.id === currentTrackId);
  const remainingSec = playlistTracks
    .slice(currentIdx >= 0 ? currentIdx : 0)
    .reduce((sum, t) => sum + (t.duration || 0), 0);

  const handleNavClick = (view: ActiveView) => {
    onSelectView(view);
    onCloseMobile?.();
  };

  return (
    <aside
      aria-label="Library navigation and playlist"
      className={`glass-sidebar flex flex-col h-full shrink-0 transition-all duration-200 z-30 ${
        collapsed ? 'w-[72px]' : 'w-[258px] xl:w-[274px]'
      } ${
        mobileOpen
          ? 'fixed inset-y-0 left-0 shadow-2xl w-[274px]'
          : 'hidden md:flex relative'
      }`}
    >
      {/* Brand header — text-only Beats wordmark */}
      <div className={`flex items-center ${collapsed && !mobileOpen ? 'justify-center px-2' : 'justify-between px-4'} pt-4 pb-3`}>
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] rounded-xl"
          aria-label="Beats home"
        >
          <span
            className={`font-extrabold tracking-tight bg-clip-text text-transparent whitespace-nowrap transition-transform duration-200 hover:scale-[1.03] ${
              collapsed && !mobileOpen ? 'text-[22px]' : 'text-[24px]'
            }`}
            style={{
              backgroundImage: 'linear-gradient(135deg, var(--accent-primary), var(--accent-violet))',
            }}
          >
            {collapsed && !mobileOpen ? 'B' : 'Beats'}
          </span>
        </button>

        {(!collapsed || mobileOpen) && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="hidden md:flex items-center justify-center w-8 h-8 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            <PanelLeftClose size={17} strokeWidth={1.7} />
          </button>
        )}
      </div>

      {collapsed && !mobileOpen && (
        <div className="flex justify-center pb-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="flex items-center justify-center w-9 h-9 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            <PanelLeftOpen size={17} strokeWidth={1.7} />
          </button>
        </div>
      )}

      {/* Navigation items */}
      <nav className={`px-2.5 space-y-0.5 ${collapsed && !mobileOpen ? 'flex flex-col items-center' : ''}`}>
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavClick(id)}
              title={label}
              aria-current={active ? 'page' : undefined}
              className={`cursor-spotlight group flex items-center gap-3 rounded-xl text-[13.5px] font-medium transition-all duration-150 active:scale-[0.98] whitespace-nowrap ${
                collapsed && !mobileOpen ? 'w-11 h-10 justify-center px-0' : 'w-full px-3 py-2'
              } ${
                active
                  ? 'active-nav-item font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] hover:translate-x-[2px]'
              }`}
            >
              <Icon
                size={17}
                strokeWidth={active ? 2.1 : 1.7}
                className={active ? 'text-[var(--accent-primary)]' : 'opacity-80 group-hover:opacity-100'}
                aria-hidden="true"
              />
              {(!collapsed || mobileOpen) && <span>{label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Playlist section matching reference screenshot */}
      {(!collapsed || mobileOpen) && (
        <>
          <div className="mx-4 my-3 h-px bg-[var(--border-subtle)]" />

          <div className="flex items-start justify-between px-4 pb-2 gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[14px] font-bold text-[var(--text-primary)] truncate">
                  {activePlaylist ? activePlaylist.name : 'Playlist'}
                </h2>
              </div>
              <p className="text-[11.5px] text-[var(--text-secondary)] tabular-nums truncate">
                {formatDurationWords(remainingSec)}
              </p>
            </div>
            <button
              type="button"
              onClick={onManagePlaylistMenu}
              title="Playlist options"
              aria-label="Playlist options"
              className="glass-btn w-7 h-7 rounded-full flex items-center justify-center shrink-0"
            >
              <ChevronDown size={14} />
            </button>
          </div>

          {/* Playlist quick selector pills when user has custom playlists */}
          {playlists.length > 0 && (
            <div className="px-3 pb-2 flex items-center gap-1 overflow-x-auto beats-scroll">
              <button
                type="button"
                onClick={() => onSelectPlaylist(null)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  activePlaylistId === null
                    ? 'active-nav-item'
                    : 'text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                All Songs
              </button>
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onSelectPlaylist(pl.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors max-w-[110px] truncate ${
                    activePlaylistId === pl.id
                      ? 'active-nav-item'
                      : 'text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  {pl.name}
                </button>
              ))}
            </div>
          )}

          {/* Track list */}
          <div className="flex-1 overflow-y-auto px-2.5 pb-2 space-y-1 beats-scroll">
            {playlistTracks.length === 0 ? (
              <div className="px-3 py-6 text-center text-[12px] text-[var(--text-muted)]">
                {activePlaylist
                  ? 'No tracks in this playlist yet.'
                  : 'Import audio files or a music folder to start listening.'}
              </div>
            ) : (
              playlistTracks.map((track, idx) => {
                const isCurrent = track.id === currentTrackId;
                const isDragOver = dragOverIndex === idx && dragIndex !== idx;
                return (
                  <div
                    key={`${track.id}-${idx}`}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIndex(idx);
                    }}
                    onDragLeave={() => setDragOverIndex(null)}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        onReorderPlaylist(dragIndex, idx);
                      }
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onContextMenu={(e) => onTrackContextMenu(e, track)}
                    className={`cursor-spotlight group flex items-center gap-2.5 p-1.5 rounded-xl transition-all duration-150 cursor-pointer active:scale-[0.985] ${
                      isCurrent
                        ? 'active-nav-item shadow-xs'
                        : 'hover:bg-black/[0.045] dark:hover:bg-white/[0.07] hover:translate-x-[2px]'
                    } ${isDragOver ? 'ring-2 ring-[var(--accent-primary)]/70' : ''}`}
                    onDoubleClick={() => onPlayTrack(track)}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track)}
                      aria-label={`Play ${track.title} by ${track.artist}`}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <TrackArtwork
                        src={track.artworkUrl}
                        alt={track.album || track.title}
                        size="xs"
                        rounded="rounded-lg"
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[12.5px] font-semibold truncate ${
                            isCurrent ? 'text-[var(--accent-nav-text)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p
                          className={`text-[11px] truncate ${
                            isCurrent ? 'opacity-85 text-[var(--accent-nav-text)]' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {track.artist}
                        </p>
                      </div>
                    </button>

                    {isCurrent && (
                      <AudioLines
                        size={14}
                        className={`shrink-0 ${
                          isPlaying ? 'text-[var(--accent-primary)] animate-pulse' : 'text-[var(--text-secondary)]'
                        }`}
                        aria-hidden="true"
                      />
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTrackContextMenu(e, track);
                      }}
                      title={`Options for ${track.title}`}
                      aria-label={`Options for ${track.title}`}
                      className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[var(--text-secondary)] opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <MoreVertical size={14} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onNewPlaylist}
              className="glass-btn w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-[12.5px] font-semibold"
            >
              <Plus size={14} strokeWidth={2.2} />
              <span>New Playlist</span>
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
