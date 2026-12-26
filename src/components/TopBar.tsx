import {
  Copy,
  Disc3,
  FolderOpen,
  FolderPlus,
  ListMusic,
  Menu,
  Minus,
  Moon,
  Music,
  PictureInPicture2,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  Square,
  Sun,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveView,
  Playlist,
  RepeatMode,
  ThemeMode,
  Track,
} from '../types/music';
import { isWindowsDesktop } from '../utils/desktopBridge';
import { TrackArtwork } from './TrackArtwork';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  tracks: Track[];
  playlists: Playlist[];
  onPlayTrack: (track: Track) => void;
  onOpenAlbum: (album: string) => void;
  onOpenArtist: (artist: string) => void;
  onOpenPlaylist: (id: string) => void;
  shuffle: boolean;
  onToggleShuffle: () => void;
  repeatMode: RepeatMode;
  onCycleRepeat: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeView: ActiveView;
  onOpenSettings: () => void;
  onImportFolder: () => void;
  onImportFiles: () => void;
  onOpenMobileMenu: () => void;
  isMaximized: boolean;
  isDesktopApp?: boolean;
  onMinimizeToMini: () => void;
  onToggleMaximize: () => void;
  onCloseToDock: () => void;
}

export function TopBar({
  searchQuery,
  onSearchChange,
  searchInputRef,
  tracks,
  playlists,
  onPlayTrack,
  onOpenAlbum,
  onOpenArtist,
  onOpenPlaylist,
  shuffle,
  onToggleShuffle,
  repeatMode,
  onCycleRepeat,
  theme,
  onToggleTheme,
  activeView,
  onOpenSettings,
  onImportFolder,
  onImportFiles,
  onOpenMobileMenu,
  isMaximized,
  isDesktopApp = false,
  onMinimizeToMini,
  onToggleMaximize,
  onCloseToDock,
}: TopBarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const results = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const matchedTracks = tracks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q)
      )
      .slice(0, 6);
    const matchedAlbums = Array.from(new Set(tracks.map((t) => t.album)))
      .filter((a) => a.toLowerCase().includes(q))
      .slice(0, 4);
    const matchedArtists = Array.from(new Set(tracks.map((t) => t.artist)))
      .filter((a) => a.toLowerCase().includes(q))
      .slice(0, 4);
    const matchedPlaylists = playlists
      .filter((p) => p.name.toLowerCase().includes(q))
      .slice(0, 4);

    return {
      songs: matchedTracks,
      albums: matchedAlbums,
      artists: matchedArtists,
      playlists: matchedPlaylists,
      total: matchedTracks.length + matchedAlbums.length + matchedArtists.length + matchedPlaylists.length,
    };
  }, [searchQuery, tracks, playlists]);

  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat;
  const reserveWindowsTitlebar = isWindowsDesktop();

  return (
    <header
      className={`flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] backdrop-blur-xl shrink-0 relative z-20 ${
        reserveWindowsTitlebar ? 'pr-[148px] [-webkit-app-region:drag]' : ''
      }`}
    >
      <div
        className={`flex items-center gap-2.5 flex-1 min-w-0 max-w-md ${
          reserveWindowsTitlebar ? '[-webkit-app-region:no-drag]' : ''
        }`}
        ref={containerRef}
      >
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden glass-btn w-9 h-9 rounded-full flex items-center justify-center shrink-0"
        >
          <Menu size={17} />
        </button>

        <div className="relative flex-1 min-w-0">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setDropdownOpen(true);
            }}
            placeholder="Search music..."
            aria-label="Search your music"
            className="w-full h-9 pl-9 pr-8 rounded-full text-[13px] bg-[var(--bg-surface-strong)]/80 border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/45 transition-all shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X size={14} />
            </button>
          )}

          {dropdownOpen && results && (
            <div className="absolute left-0 right-0 top-11 rounded-2xl bg-[var(--bg-surface-strong)] backdrop-blur-2xl border border-[var(--border-subtle)] shadow-2xl p-2 max-h-[380px] overflow-y-auto beats-scroll z-50">
              {results.total === 0 ? (
                <div className="py-6 px-3 text-center text-[13px] text-[var(--text-secondary)]">
                  No results found for "{searchQuery}"
                </div>
              ) : (
                <div className="space-y-3">
                  {results.songs.length > 0 && (
                    <div>
                      <p className="px-2 pb-1 text-[11px] font-semibold text-[var(--text-muted)]">Songs</p>
                      {results.songs.map((track) => (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => {
                            onPlayTrack(track);
                            setDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left"
                        >
                          <TrackArtwork src={track.artworkUrl} alt={track.title} size="xs" rounded="rounded-lg" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">{track.title}</p>
                            <p className="text-[11px] text-[var(--text-secondary)] truncate">{track.artist} · {track.album}</p>
                          </div>
                          <Music size={13} className="text-[var(--text-muted)] shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}

                  {results.albums.length > 0 && (
                    <div>
                      <p className="px-2 pb-1 text-[11px] font-semibold text-[var(--text-muted)]">Albums</p>
                      {results.albums.map((album) => (
                        <button
                          key={album}
                          type="button"
                          onClick={() => {
                            onOpenAlbum(album);
                            setDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[12.5px] text-[var(--text-primary)]"
                        >
                          <Disc3 size={15} className="text-[var(--text-secondary)]" />
                          <span className="truncate">{album}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {results.artists.length > 0 && (
                    <div>
                      <p className="px-2 pb-1 text-[11px] font-semibold text-[var(--text-muted)]">Artists</p>
                      {results.artists.map((artist) => (
                        <button
                          key={artist}
                          type="button"
                          onClick={() => {
                            onOpenArtist(artist);
                            setDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[12.5px] text-[var(--text-primary)]"
                        >
                          <UserRound size={15} className="text-[var(--text-secondary)]" />
                          <span className="truncate">{artist}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {results.playlists.length > 0 && (
                    <div>
                      <p className="px-2 pb-1 text-[11px] font-semibold text-[var(--text-muted)]">Playlists</p>
                      {results.playlists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            onOpenPlaylist(pl.id);
                            setDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[12.5px] text-[var(--text-primary)]"
                        >
                          <ListMusic size={15} className="text-[var(--text-secondary)]" />
                          <span className="truncate">{pl.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right circular glass actions */}
      <div
        className={`flex items-center gap-1.5 sm:gap-2 shrink-0 ${
          reserveWindowsTitlebar ? '[-webkit-app-region:no-drag]' : ''
        }`}
      >
        <button
          type="button"
          onClick={onImportFolder}
          title="Select music folder from file explorer"
          aria-label="Select music folder"
          className="glass-btn h-9 px-2.5 lg:px-3 rounded-full hidden sm:flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0"
        >
          <FolderOpen size={14} className="text-accent" />
          <span className="hidden lg:inline">Folder</span>
        </button>

        <button
          type="button"
          onClick={onImportFiles}
          title="Add music files"
          aria-label="Add music files"
          className="glass-btn h-9 px-2.5 lg:px-3 rounded-full hidden sm:flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0"
        >
          <FolderPlus size={14} />
          <span className="hidden lg:inline">Import</span>
        </button>

        <button
          type="button"
          onClick={onToggleShuffle}
          title={shuffle ? 'Shuffle on' : 'Shuffle off'}
          aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
          aria-pressed={shuffle}
          className={`glass-btn w-9 h-9 rounded-full hidden lg:flex items-center justify-center ${
            shuffle ? 'glass-btn-active' : ''
          }`}
        >
          <Shuffle size={15} strokeWidth={1.9} />
        </button>

        <button
          type="button"
          onClick={onCycleRepeat}
          title={
            repeatMode === 'one'
              ? 'Loop current song'
              : repeatMode === 'all'
                ? 'Loop all songs'
                : 'Play 1 by 1'
          }
          aria-label={`Cycle loop mode (current: ${repeatMode})`}
          className={`glass-btn w-9 h-9 rounded-full hidden lg:flex items-center justify-center ${
            !shuffle && repeatMode !== 'off' ? 'glass-btn-active' : ''
          }`}
        >
          <RepeatIcon size={15} strokeWidth={1.9} />
        </button>

        <div className="hidden lg:block w-px h-5 bg-[var(--border-subtle)] mx-0.5" />

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to dark graphite theme' : 'Switch to white Liquid Glass theme'}
          aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          className="glass-btn w-9 h-9 rounded-full flex items-center justify-center"
        >
          {theme === 'light' ? <Moon size={15} strokeWidth={1.9} /> : <Sun size={15} strokeWidth={1.9} />}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Open settings"
          className={`glass-btn w-9 h-9 rounded-full flex items-center justify-center ${
            activeView === 'settings' ? 'glass-btn-active' : ''
          }`}
        >
          <Settings size={15} strokeWidth={1.9} />
        </button>

        {/* Desktop Mini Player widget toggle (native titlebar handles min/max/close) */}
        <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5 sm:mx-1" />

        {isDesktopApp ? (
          <button
            type="button"
            onClick={onMinimizeToMini}
            title="Open floating Mini Player widget (Alt+M)"
            aria-label="Open floating Mini Player widget"
            data-testid="open-mini-widget-btn"
            className="glass-btn h-9 px-2.5 lg:px-3 rounded-full flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0"
          >
            <PictureInPicture2 size={14} strokeWidth={2} />
            <span className="hidden lg:inline">Mini</span>
          </button>
        ) : (
          <div className="flex items-center gap-0.5 sm:gap-1" role="group" aria-label="Window controls">
            <button
              type="button"
              onClick={onMinimizeToMini}
              title="Minimize to mini player (Alt+M)"
              aria-label="Minimize to mini player"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-primary)] opacity-85 hover:opacity-100 hover:bg-black/8 dark:hover:bg-white/12 transition-all duration-150 hover:scale-105 active:scale-90"
            >
              <Minus size={15} strokeWidth={2.2} />
            </button>

            <button
              type="button"
              onClick={onToggleMaximize}
              title={isMaximized ? 'Restore window' : 'Maximize window'}
              aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
              aria-pressed={isMaximized}
              className="w-8 h-8 rounded-full hidden sm:flex items-center justify-center text-[var(--text-primary)] opacity-85 hover:opacity-100 hover:bg-black/8 dark:hover:bg-white/12 transition-all duration-150 hover:scale-105 active:scale-90"
            >
              {isMaximized ? (
                <Copy size={12.5} strokeWidth={2.2} className="-scale-x-100" />
              ) : (
                <Square size={12.5} strokeWidth={2.2} />
              )}
            </button>

            <button
              type="button"
              onClick={onCloseToDock}
              title="Close to floating dock"
              aria-label="Close window to dock"
              className="w-8 h-8 rounded-full hidden sm:flex items-center justify-center text-[var(--text-primary)] opacity-85 hover:opacity-100 hover:bg-[#e81123] hover:text-white transition-all duration-150 hover:scale-105 active:scale-90"
            >
              <X size={15} strokeWidth={2.2} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
