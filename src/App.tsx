/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Disc3,
  Heart,
  Info,
  ListEnd,
  ListPlus,
  Play,
  SkipForward,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from './audio/audioEngine';
import { LibraryViews } from './components/LibraryViews';
import { LyricsPanel } from './components/LyricsPanel';
import {
  AddToPlaylistModal,
  ConfirmModal,
  MetadataModal,
  PlaylistModal,
} from './components/Modals';
import { MiniPlayer, MinimizedDockPill } from './components/MiniPlayer';
import { PlayerView } from './components/PlayerView';
import { QueuePanel } from './components/QueuePanel';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import {
  addHistoryEntry,
  clearArtworkCache,
  clearHistoryDb,
  clearLyricsFolderHandle,
  DEFAULT_SETTINGS,
  deleteFolderFromDb,
  deletePlaylistFromDb,
  loadAllFolders,
  loadAllHistory,
  loadAllLyrics,
  loadAllPlaylists,
  loadAllTracks,
  loadLyricsFolderHandle,
  loadSettings,
  removeTrackFromDb,
  saveFolder,
  saveLyricsDoc,
  saveLyricsFolderHandle,
  savePlaylist,
  saveSettings,
  saveTrack,
  saveTrackMetadataOnly,
} from './storage/db';
import {
  ActiveView,
  AppSettings,
  HistoryEntry,
  LyricDocument,
  MusicFolder,
  Playlist,
  RepeatMode,
  RightPanelMode,
  ScanProgress,
  ToastMessage,
  Track,
} from './types/music';
import {
  AlbumPalette,
  buildDynamicThemeVars,
  buildPresetPalette,
  extractPaletteFromImageUrl,
} from './utils/colorTheme';
import { parseLrc } from './utils/lrcParser';
import {
  buildM3uContent,
  deduplicateTracks,
  getNextTrackIndex,
  getPreviousTrackIndex,
  isLrcFile,
  isSupportedAudioFile,
  parseM3uContent,
  reorderList,
  selectSmartShuffleTrackIndex,
  stripExtension,
} from './utils/playbackLogic';
import {
  collectFilesFromDataTransfer,
  collectFilesFromDirectoryHandle,
  collectFilesFromFileList,
  DesktopFolderEntry,
  DesktopFolderInfo,
  DiscoveredFile,
  ensureDirectoryReadPermission,
  scanDesktopFolderEntries,
  scanDiscoveredFiles,
} from './utils/scanner';
import {
  buildLyricsFileName,
  doesLyricFileMatchTrack,
  findMatchingLyricInFolder,
  getFolderNameFromPath,
  normalizeLyricsFolderPath,
  pickLyricsDirectory,
  scanLyricsFileListForTracks,
  scanLyricsFolderForTracks,
  writeLyricsFileToFolderWithStatus,
} from './utils/lyricsFolder';
import {
  isDesktopWindow,
  setNativeWindowMode,
  setNativeWindowTheme,
} from './utils/desktopBridge';
import { resolveUiZoom } from './utils/zoom';

const IDLE_SCAN: ScanProgress = {
  active: false,
  currentFile: '',
  scanned: 0,
  total: 0,
  discovered: 0,
  updated: 0,
  skippedDuplicates: 0,
  missingFound: 0,
};

type ContextMenuState = {
  x: number;
  y: number;
  track: Track;
} | null;

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [folders, setFolders] = useState<MusicFolder[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [lyricsMap, setLyricsMap] = useState<Record<string, LyricDocument>>({});

  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [rightPanel, setRightPanel] = useState<RightPanelMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'lyrics' : null
  );
  const [viewport, setViewport] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [selectedPlaylistDetailId, setSelectedPlaylistDetailId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const isDesktopApp = useMemo(() => isDesktopWindow(), []);
  const [miniCompact, setMiniCompact] = useState(false);
  const [windowMode, setWindowMode] = useState<'normal' | 'maximized' | 'mini' | 'dock'>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mini') === '1'
      ? 'mini'
      : 'normal'
  );

  // Playback state
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [playbackOrderIds, setPlaybackOrderIds] = useState<string[]>([]);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [shuffleHistory, setShuffleHistory] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null);
  const [showVolumeHud, setShowVolumeHud] = useState(false);

  // Import/scan state
  const [scanProgress, setScanProgress] = useState<ScanProgress>(IDLE_SCAN);
  const [dragHover, setDragHover] = useState(false);
  const [lyricsFolderHandle, setLyricsFolderHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [desktopLyricsFolder, setDesktopLyricsFolder] = useState<DesktopFolderInfo | null>(null);
  const [lyricsFolderSyncing, setLyricsFolderSyncing] = useState(false);

  // Overlays & modals
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [playlistModal, setPlaylistModal] = useState<
    | { mode: 'create' }
    | { mode: 'rename'; playlist: Playlist }
    | null
  >(null);
  const [metadataTrack, setMetadataTrack] = useState<Track | null>(null);
  const [addToPlaylistTrackIds, setAddToPlaylistTrackIds] = useState<string[] | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const lyricsFolderInputRef = useRef<HTMLInputElement | null>(null);
  const relinkFolderIdRef = useRef<string | null>(null);
  const cursorAuraRef = useRef<HTMLDivElement | null>(null);
  const lastSavedPosRef = useRef(0);
  const volumeHudTimerRef = useRef<number | null>(null);
  const shufflePlayedIdsRef = useRef<Set<string>>(new Set());
  const recentArtistKeysRef = useRef<string[]>([]);
  const [shufflePlayedVersion, setShufflePlayedVersion] = useState(0);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);

  // Mutable refs for audio callbacks so we avoid stale closures
  const stateRef = useRef({
    tracks,
    currentTrackId,
    playbackOrderIds,
    queueIds,
    shuffleHistory,
    settings,
    lyricsMap,
    lyricsFolderHandle,
    desktopLyricsFolder,
  });
  useEffect(() => {
    stateRef.current = {
      tracks,
      currentTrackId,
      playbackOrderIds,
      queueIds,
      shuffleHistory,
      settings,
      lyricsMap,
      lyricsFolderHandle,
      desktopLyricsFolder,
    };
  }, [tracks, currentTrackId, playbackOrderIds, queueIds, shuffleHistory, settings, lyricsMap, lyricsFolderHandle, desktopLyricsFolder]);

  const notify = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => {
      if (prev.some((t) => t.message === message)) return prev;
      return [...prev.slice(-1), { id, message, tone }];
    });
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, tone === 'error' ? 5200 : 3400);
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  // Apply theme class & surface style to document root and sync native GTK window background
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    document.documentElement.dataset.surface = settings.surfaceStyle;
    document.documentElement.dataset.cursor = settings.cursorResponsivity || 'balanced';
    document.documentElement.classList.toggle('desktop-app-mode', isDesktopApp);
    // Keep favicon and theme-color synced with dark/light app icon
    const iconHref =
      settings.theme === 'light' ? '/icons/beats-light-192.png' : '/icons/beats-dark-192.png';
    const appleHref =
      settings.theme === 'light' ? '/icons/beats-light-180.png' : '/icons/beats-dark-180.png';
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((link) => {
      link.href = iconHref;
    });
    const appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleLink) appleLink.href = appleHref;
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) themeMeta.content = settings.theme === 'light' ? '#f4f6fb' : '#000000';
    if (isDesktopApp) {
      setNativeWindowTheme(settings.theme);
    }
  }, [settings.theme, settings.surfaceStyle, settings.cursorResponsivity, isDesktopApp]);

  // Keep native desktop OS window synchronized with normal / mini / compact / dock mode
  const isWidgetWindow = isDesktopApp && (windowMode === 'mini' || windowMode === 'dock');
  useEffect(() => {
    document.documentElement.classList.toggle('desktop-widget-mode', isWidgetWindow);
    if (!isDesktopApp) return;
    if (windowMode === 'mini') {
      setNativeWindowMode(miniCompact ? 'mini-compact' : 'mini');
    } else if (windowMode === 'dock') {
      setNativeWindowMode('dock');
    } else {
      setNativeWindowMode('normal');
    }
  }, [isDesktopApp, isWidgetWindow, windowMode, miniCompact]);

  // Keep audio engine parameters synced
  useEffect(() => {
    audioEngine.setVolume(settings.volume, settings.muted);
  }, [settings.volume, settings.muted]);

  useEffect(() => {
    audioEngine.setPlaybackRate(settings.playbackRate);
  }, [settings.playbackRate]);

  useEffect(() => {
    audioEngine.setCrossfade(settings.crossfadeSeconds);
  }, [settings.crossfadeSeconds]);

  useEffect(() => {
    audioEngine.applyDspSettings(settings.audioDsp);
  }, [settings.audioDsp]);

  useEffect(() => {
    audioEngine.applySoundEffects(settings.soundEffects);
  }, [settings.soundEffects]);

  // Hydrate everything from IndexedDB on boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [
          loadedSettings,
          loadedTracks,
          loadedFolders,
          loadedPlaylists,
          loadedHistory,
          loadedLyrics,
          storedLyricsFolder,
        ] = await Promise.all([
          loadSettings(),
          loadAllTracks(),
          loadAllFolders(),
          loadAllPlaylists(),
          loadAllHistory(),
          loadAllLyrics(),
          loadLyricsFolderHandle(),
        ]);

        if (!active) return;
        if (storedLyricsFolder) {
          setLyricsFolderHandle(storedLyricsFolder.handle);
          if (!loadedSettings.lyricsFolderName) {
            loadedSettings.lyricsFolderName = storedLyricsFolder.name;
          }
        }
        const {
          uniqueTracks,
          updatedTracks: dedupUpdatedTracks,
          removedTrackIds,
          idRemap,
        } = deduplicateTracks(loadedTracks);

        let nextPlaylists = loadedPlaylists;
        let nextHistory = loadedHistory;
        let nextSettings = loadedSettings;

        if (removedTrackIds.length > 0 || dedupUpdatedTracks.length > 0) {
          if (idRemap.size > 0) {
            const changedPlaylists: Playlist[] = [];
            nextPlaylists = loadedPlaylists.map((playlist) => {
              let changed = false;
              const seenIds = new Set<string>();
              const remappedIds: string[] = [];
              for (const id of playlist.trackIds) {
                const target = idRemap.get(id) || id;
                if (target !== id) changed = true;
                if (seenIds.has(target)) {
                  changed = true;
                  continue;
                }
                seenIds.add(target);
                remappedIds.push(target);
              }
              if (!changed) return playlist;
              const updatedPlaylist: Playlist = {
                ...playlist,
                trackIds: remappedIds,
                updatedAt: Date.now(),
              };
              changedPlaylists.push(updatedPlaylist);
              return updatedPlaylist;
            });

            nextHistory = loadedHistory.map((entry) => {
              const target = idRemap.get(entry.trackId);
              return target ? { ...entry, trackId: target } : entry;
            });

            if (loadedSettings.lastTrackId && idRemap.has(loadedSettings.lastTrackId)) {
              nextSettings = {
                ...loadedSettings,
                lastTrackId: idRemap.get(loadedSettings.lastTrackId),
              };
              void saveSettings(nextSettings);
            }

            if (changedPlaylists.length > 0) {
              void Promise.all(changedPlaylists.map((p) => savePlaylist(p)));
            }
          }

          void Promise.all([
            ...dedupUpdatedTracks.map((t) => saveTrack(t)),
            ...removedTrackIds.map((id) => removeTrackFromDb(id)),
          ]);
        }

        setSettings(nextSettings);
        setTracks(uniqueTracks);
        setFolders(loadedFolders);
        setPlaylists(nextPlaylists);
        setHistory(nextHistory);
        setLyricsMap(loadedLyrics);
        setActivePlaylistId(nextSettings.activePlaylistId || null);

        if (nextSettings.restoreLastSession && nextSettings.lastTrackId) {
          const restored = uniqueTracks.find((t) => t.id === nextSettings.lastTrackId);
          if (restored) {
            setCurrentTrackId(restored.id);
            setDuration(restored.duration || 0);
            const pos = nextSettings.lastPositionSec || 0;
            setCurrentTime(pos);
            void audioEngine.loadAndPlay(restored, pos, false);
          }
        }
      } catch {
        // Proceed with clean defaults if IndexedDB fails
      } finally {
        if (active) setHydrated(true);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Dismiss right-click menu on outside click/scroll
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [contextMenu]);

  const tracksById = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks]);

  const sidebarPlaylistTracks = useMemo(() => {
    if (activePlaylistId) {
      const pl = playlists.find((p) => p.id === activePlaylistId);
      if (pl) {
        return pl.trackIds
          .map((id) => tracksById.get(id))
          .filter((t): t is Track => Boolean(t));
      }
    }
    return tracks;
  }, [activePlaylistId, playlists, tracks, tracksById]);

  const currentTrack = useMemo(
    () => (currentTrackId ? tracksById.get(currentTrackId) || null : null),
    [currentTrackId, tracksById]
  );

  // Dynamic YouTube Music–style album art palette extraction
  const paletteCacheRef = useRef<Map<string, AlbumPalette>>(new Map());
  const [albumPalette, setAlbumPalette] = useState<AlbumPalette | null>(null);

  useEffect(() => {
    const artUrl = currentTrack?.artworkUrl;
    const trackId = currentTrack?.id;
    if (!settings.adaptiveTheme || !artUrl || !trackId) {
      setAlbumPalette(null);
      return;
    }

    const cached = paletteCacheRef.current.get(artUrl);
    if (cached) {
      setAlbumPalette(cached);
      return;
    }

    let cancelled = false;
    void extractPaletteFromImageUrl(artUrl).then((palette) => {
      if (cancelled) return;
      if (palette) {
        paletteCacheRef.current.set(artUrl, palette);
        setAlbumPalette(palette);
      } else {
        setAlbumPalette(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.artworkUrl, settings.adaptiveTheme]);

  const dynamicThemeVars = useMemo(() => {
    const activePalette =
      settings.adaptiveTheme && albumPalette
        ? albumPalette
        : buildPresetPalette(settings.accentColor, settings.customAccentHex);
    return buildDynamicThemeVars(activePalette, settings.theme, settings.surfaceStyle);
  }, [
    settings.adaptiveTheme,
    albumPalette,
    settings.accentColor,
    settings.customAccentHex,
    settings.theme,
    settings.surfaceStyle,
  ]);

  const resolvedZoom = useMemo(
    () => resolveUiZoom(settings, viewport.width, viewport.height),
    [settings.uiZoomMode, settings.uiZoomPercent, viewport.width, viewport.height]
  );

  // Track viewport size for auto-adaptive zoom & tablet/mobile responsiveness
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let prevWidth = window.innerWidth;
    const handleResize = () => {
      const nextWidth = window.innerWidth;
      const nextHeight = window.innerHeight;
      setViewport({ width: nextWidth, height: nextHeight });
      // Auto-dismiss docked right drawer when shrinking into tablet/mobile width
      if (prevWidth >= 1024 && nextWidth < 1024) {
        setRightPanel(null);
      }
      prevWidth = nextWidth;
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Smooth cursor-tracking spotlight & ambient cursor aura (zero React re-renders; completely disabled when cursor responsivity is 'off')
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (settings.cursorResponsivity === 'off') {
      if (cursorAuraRef.current) {
        cursorAuraRef.current.dataset.active = 'false';
      }
      return;
    }

    let rafId = 0;
    let lastEvent: PointerEvent | null = null;

    const flush = () => {
      rafId = 0;
      const e = lastEvent;
      if (!e) return;

      const aura = cursorAuraRef.current;
      if (aura) {
        aura.style.setProperty('--cursor-x', `${e.clientX}px`);
        aura.style.setProperty('--cursor-y', `${e.clientY}px`);
        aura.dataset.active = 'true';
      }

      const target = e.target as HTMLElement | null;
      const el = target?.closest(
        '.glass-btn, .cursor-spotlight, .interactive-card, .interactive-row, .accent-btn, .active-lyric-pill'
      ) as HTMLElement | null;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      el.style.setProperty('--mx', `${x.toFixed(1)}%`);
      el.style.setProperty('--my', `${y.toFixed(1)}%`);
    };

    const handlePointerMove = (e: PointerEvent) => {
      lastEvent = e;
      if (!rafId) rafId = window.requestAnimationFrame(flush);
    };

    const handlePointerLeave = () => {
      if (cursorAuraRef.current) {
        cursorAuraRef.current.dataset.active = 'false';
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [settings.cursorResponsivity]);

  const queueTracks = useMemo(
    () => queueIds.map((id) => tracksById.get(id)).filter((t): t is Track => Boolean(t)),
    [queueIds, tracksById]
  );

  const showTrackNotification = useCallback((track: Track) => {
    if (!stateRef.current.settings.notificationsEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      new Notification(track.title, {
        body: `${track.artist} · ${track.album}`,
        icon:
          track.artworkUrl ||
          (stateRef.current.settings.theme === 'light'
            ? '/icons/beats-light-192.png'
            : '/icons/beats-dark-192.png'),
        silent: true,
      });
    } catch {
      // Ignore notification restrictions
    }
  }, []);

  const recordHistory = useCallback((track: Track) => {
    const entry: HistoryEntry = {
      id: `his_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      trackId: track.id,
      playedAt: Date.now(),
    };
    setHistory((prev) => [entry, ...prev].slice(0, 500));
    void addHistoryEntry(entry);

    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== track.id) return t;
        const updated = { ...t, playCount: t.playCount + 1, lastPlayed: entry.playedAt };
        void saveTrackMetadataOnly(updated);
        return updated;
      })
    );
  }, []);

  const playTrack = useCallback(
    async (track: Track, contextList?: Track[], startAtSec = 0) => {
      if (contextList && contextList.length > 0) {
        setPlaybackOrderIds(contextList.map((t) => t.id));
      } else if (stateRef.current.playbackOrderIds.length === 0) {
        setPlaybackOrderIds(stateRef.current.tracks.map((t) => t.id));
      }

      setCurrentTrackId(track.id);
      setCurrentTime(startAtSec);
      currentTimeRef.current = startAtSec;
      setDuration(track.duration || 0);
      durationRef.current = track.duration || 0;
      const artistNorm = (track.artist || '').toLowerCase().trim().replace(/\s+/g, ' ');
      if (artistNorm && artistNorm !== 'unknown artist' && artistNorm !== 'unknown') {
        recentArtistKeysRef.current = [...recentArtistKeysRef.current.slice(-5), artistNorm];
      }
      if (stateRef.current.settings.shuffle) {
        shufflePlayedIdsRef.current.add(track.id);
        setShufflePlayedVersion((v) => v + 1);
      }
      updateSettings({ lastTrackId: track.id, lastPositionSec: startAtSec });

      // Auto-match lyric from dedicated lyrics folder if song doesn't have lyrics yet
      const lfHandle = stateRef.current.lyricsFolderHandle;
      if (lfHandle && !stateRef.current.lyricsMap[track.id] && stateRef.current.settings.autoMatchLrc) {
        void findMatchingLyricInFolder(lfHandle, track).then(async (doc) => {
          if (!doc || stateRef.current.lyricsMap[track.id]) return;
          await saveLyricsDoc(doc);
          setLyricsMap((prev) => ({ ...prev, [track.id]: doc }));
        });
      }

      const ok = await audioEngine.loadAndPlay(track, startAtSec, true);
      if (ok) {
        recordHistory(track);
        showTrackNotification(track);
      }
    },
    [recordHistory, showTrackNotification, updateSettings]
  );

  const handleNextTrack = useCallback(
    (isAutoEnd = false) => {
      const {
        tracks: allTracks,
        currentTrackId: currId,
        playbackOrderIds: orderIds,
        queueIds: qIds,
        settings: curSettings,
      } = stateRef.current;

      if (allTracks.length === 0) return;

      // Record finish or early skip awareness metrics on the outgoing track
      if (currId) {
        const playedSec = currentTimeRef.current;
        const durSec = durationRef.current || allTracks.find((t) => t.id === currId)?.duration || 0;
        const isEarlySkip =
          !isAutoEnd && playedSec >= 1 && (playedSec < 30 || (durSec > 0 && playedSec / durSec < 0.25));
        if (isAutoEnd || isEarlySkip) {
          setTracks((prev) =>
            prev.map((t) => {
              if (t.id !== currId) return t;
              const updated: Track = isAutoEnd
                ? { ...t, finishCount: (t.finishCount || 0) + 1 }
                : { ...t, skipCount: (t.skipCount || 0) + 1 };
              void saveTrackMetadataOnly(updated);
              return updated;
            })
          );
        }
      }

      // Queue takes priority over normal playback sequence (unless Repeat One auto-loops)
      if (!(!curSettings.shuffle && curSettings.repeatMode === 'one' && isAutoEnd) && qIds.length > 0) {
        const [nextId, ...rest] = qIds;
        setQueueIds(rest);
        const queuedTrack = allTracks.find((t) => t.id === nextId);
        if (queuedTrack) {
          void playTrack(queuedTrack);
          return;
        }
      }

      const useLibraryScope =
        curSettings.shuffle && curSettings.shuffleSettings?.noRepeatScope === 'library';
      const activeIds =
        !useLibraryScope && orderIds.length > 0
          ? orderIds.filter((id) => allTracks.some((t) => t.id === id))
          : allTracks.map((t) => t.id);
      if (activeIds.length === 0) return;

      const currentIdx = currId ? activeIds.indexOf(currId) : -1;

      if (curSettings.shuffle) {
        const tracksByIdMap = new Map(allTracks.map((t) => [t.id, t]));
        const poolTracks = activeIds
          .map((id) => tracksByIdMap.get(id))
          .filter((t): t is Track => Boolean(t));
        const mappedCurrentIdx = currId ? poolTracks.findIndex((t) => t.id === currId) : -1;

        const result = selectSmartShuffleTrackIndex({
          tracks: poolTracks,
          currentIndex: mappedCurrentIdx,
          playedIds: shufflePlayedIdsRef.current,
          recentArtistKeys: recentArtistKeysRef.current,
          settings: curSettings.shuffleSettings,
        });

        if (result.cycleReset) {
          shufflePlayedIdsRef.current = new Set(currId ? [currId] : []);
          setShufflePlayedVersion((v) => v + 1);
          notify('Shuffle cycle completed — starting a fresh round.', 'info');
        }

        if (result.index === -1 || !poolTracks[result.index]) {
          setIsPlaying(false);
          if (result.cycleComplete && !curSettings.shuffleSettings?.autoResetCycle) {
            notify('All songs in this shuffle cycle have played.', 'info');
          }
          return;
        }

        const nextTrack = poolTracks[result.index];
        const nextActiveIdx = activeIds.indexOf(nextTrack.id);
        if (currentIdx >= 0 && nextActiveIdx >= 0 && nextActiveIdx !== currentIdx) {
          setShuffleHistory((prev) => [...prev.slice(-99), currentIdx]);
        }
        shufflePlayedIdsRef.current.add(nextTrack.id);
        setShufflePlayedVersion((v) => v + 1);
        void playTrack(nextTrack);
        return;
      }

      const nextIdx = getNextTrackIndex({
        currentIndex: currentIdx,
        total: activeIds.length,
        repeatMode: curSettings.repeatMode,
        shuffle: false,
        isAutoEnd,
      });

      if (nextIdx === -1) {
        setIsPlaying(false);
        return;
      }

      const nextTrack = allTracks.find((t) => t.id === activeIds[nextIdx]);
      if (nextTrack) {
        void playTrack(nextTrack);
      }
    },
    [notify, playTrack]
  );

  const handlePrevTrack = useCallback(() => {
    const {
      tracks: allTracks,
      currentTrackId: currId,
      playbackOrderIds: orderIds,
      shuffleHistory: hist,
      settings: curSettings,
    } = stateRef.current;

    if (allTracks.length === 0) return;

    // Restart current track if past 3 seconds
    if (currentTime > 3) {
      audioEngine.seek(0);
      return;
    }

    const activeIds =
      orderIds.length > 0
        ? orderIds.filter((id) => allTracks.some((t) => t.id === id))
        : allTracks.map((t) => t.id);
    if (activeIds.length === 0) return;

    const currentIdx = currId ? activeIds.indexOf(currId) : 0;
    const { index: prevIdx, updatedHistory } = getPreviousTrackIndex({
      currentIndex: currentIdx,
      total: activeIds.length,
      repeatMode: curSettings.repeatMode,
      shuffle: curSettings.shuffle,
      shuffleHistory: hist,
    });
    setShuffleHistory(updatedHistory);
    const prevTrack = allTracks.find((t) => t.id === activeIds[prevIdx]);
    if (prevTrack) {
      void playTrack(prevTrack);
    }
  }, [currentTime, playTrack]);

  const handleTogglePlay = useCallback(() => {
    if (!stateRef.current.currentTrackId) {
      const first = sidebarPlaylistTracks[0] || stateRef.current.tracks[0];
      if (first) void playTrack(first, sidebarPlaylistTracks.length > 0 ? sidebarPlaylistTracks : stateRef.current.tracks);
      return;
    }
    if (audioEngine.isPaused()) {
      void audioEngine.play();
    } else {
      audioEngine.pause();
    }
  }, [playTrack, sidebarPlaylistTracks]);

  // Wire audio engine events
  useEffect(() => {
    audioEngine.setCallbacks({
      onTimeUpdate: (pos, dur) => {
        setCurrentTime(pos);
        currentTimeRef.current = pos;
        if (dur > 0) {
          setDuration(dur);
          durationRef.current = dur;
        }
        if (Math.abs(pos - lastSavedPosRef.current) >= 4) {
          lastSavedPosRef.current = pos;
          const id = stateRef.current.currentTrackId;
          if (id) {
            void saveSettings({
              ...stateRef.current.settings,
              lastTrackId: id,
              lastPositionSec: pos,
            });
          }
        }
      },
      onEnded: () => handleNextTrack(true),
      onPlayStateChange: (playing) => setIsPlaying(playing),
      onError: (msg) => notify(msg, 'error'),
      onMediaNext: () => handleNextTrack(false),
      onMediaPrev: () => handlePrevTrack(),
      onMediaPlayPause: (shouldPlay) => {
        if (shouldPlay) void audioEngine.play();
        else audioEngine.pause();
      },
    });
  }, [handleNextTrack, handlePrevTrack, notify]);

  // Import & scan pipeline
  const processDiscoveredFiles = useCallback(
    async (
      files: DiscoveredFile[],
      folderId?: string,
      markMissingForFolder = false,
      autoSelectFirst = true
    ): Promise<Track[]> => {
      if (files.length === 0) {
        notify('No supported audio or .LRC files found.', 'info');
        return [];
      }

      // Check standalone LRC files
      const audioFiles = files.filter((f) => isSupportedAudioFile(f.file.name, f.file.type));
      const lrcFiles = files.filter((f) => isLrcFile(f.file.name));

      if (audioFiles.length === 0 && lrcFiles.length > 0) {
        let matched = 0;
        for (const lrc of lrcFiles) {
          const base = stripExtension(lrc.file.name).toLowerCase().trim();
          const target = stateRef.current.tracks.find(
            (t) =>
              stripExtension(t.fileName).toLowerCase().trim() === base ||
              t.title.toLowerCase().trim() === base
          );
          if (target && !stateRef.current.lyricsMap[target.id]?.isManual) {
            const rawText = await lrc.file.text();
            const parsed = parseLrc(rawText);
            if (parsed.lines.length > 0) {
              const doc: LyricDocument = {
                trackId: target.id,
                rawText,
                lines: parsed.lines,
                isSynced: parsed.isSynced,
                isManual: false,
                offsetMs: parsed.offsetMs,
                sourceName: lrc.file.name,
                updatedAt: Date.now(),
              };
              await saveLyricsDoc(doc);
              setLyricsMap((prev) => ({ ...prev, [target.id]: doc }));
              matched++;
            }
          }
        }
        notify(
          matched > 0
            ? `Matched ${matched} .LRC lyrics ${matched === 1 ? 'file' : 'files'}.`
            : 'No matching tracks found for dropped .LRC files.',
          matched > 0 ? 'success' : 'info'
        );
        return [];
      }

      setScanProgress({
        ...IDLE_SCAN,
        active: true,
        total: audioFiles.length,
        currentFile: audioFiles[0]?.file.name || '',
      });

      try {
        const result = await scanDiscoveredFiles({
          files,
          existingTracks: stateRef.current.tracks,
          existingLyrics: stateRef.current.lyricsMap,
          folderId,
          markMissingForFolder,
          autoMatchLrc: stateRef.current.settings.autoMatchLrc,
          onProgress: setScanProgress,
        });

        // Persist new tracks & updated tracks
        await Promise.all([
          ...result.newTracks.map((t) => saveTrack(t)),
          ...result.updatedTracks.map((t) => saveTrack(t)),
          ...result.matchedLyrics.map((d) => saveLyricsDoc(d)),
        ]);

        if (result.matchedLyrics.length > 0) {
          setLyricsMap((prev) => {
            const next = { ...prev };
            for (const doc of result.matchedLyrics) next[doc.trackId] = doc;
            return next;
          });
        }

        const missingSet = new Set(result.missingTrackIds);
        const updatedById = new Map(result.updatedTracks.map((t) => [t.id, t]));

        setTracks((prev) => {
          const merged = prev.map((t) => {
            if (updatedById.has(t.id)) return updatedById.get(t.id)!;
            if (missingSet.has(t.id)) {
              const marked = { ...t, missing: true };
              void saveTrackMetadataOnly(marked);
              return marked;
            }
            return t;
          });
          return deduplicateTracks([...merged, ...result.newTracks]).uniqueTracks;
        });

        const now = Date.now();
        updateSettings({ lastScanTimestamp: now });

        if (folderId) {
          const folderTrackIds = new Set<string>();
          for (const t of stateRef.current.tracks) {
            if (t.folderId === folderId) folderTrackIds.add(t.id);
          }
          for (const t of result.updatedTracks) {
            if (t.folderId === folderId) folderTrackIds.add(t.id);
          }
          for (const t of result.newTracks) {
            folderTrackIds.add(t.id);
          }
          const exactTrackCount = folderTrackIds.size;

          setFolders((prev) =>
            prev.map((f) => {
              if (f.id !== folderId) return f;
              const nextFolder: MusicFolder = {
                ...f,
                lastScanned: now,
                trackCount: exactTrackCount,
                missingCount: result.missingTrackIds.length,
              };
              void saveFolder(nextFolder);
              return nextFolder;
            })
          );
        }

        // Auto-select first newly imported track if nothing is loaded yet
        if (autoSelectFirst && !stateRef.current.currentTrackId && result.newTracks.length > 0) {
          const first = result.newTracks[0];
          setCurrentTrackId(first.id);
          setDuration(first.duration || 0);
          setPlaybackOrderIds(result.newTracks.map((t) => t.id));
          updateSettings({ lastTrackId: first.id, lastPositionSec: 0 });
          void audioEngine.loadAndPlay(first, 0, false);
        }

        // Also check dedicated lyrics folder for newly discovered tracks
        const lfHandle = stateRef.current.lyricsFolderHandle;
        let folderLyricsMatched = 0;
        if (lfHandle && stateRef.current.settings.autoMatchLrc && result.newTracks.length > 0) {
          const combinedLyrics: Record<string, LyricDocument> = { ...stateRef.current.lyricsMap };
          for (const d of result.matchedLyrics) combinedLyrics[d.trackId] = d;
          const extra = await scanLyricsFolderForTracks(lfHandle, result.newTracks, combinedLyrics, false);
          if (extra.length > 0) {
            await Promise.all(extra.map((d) => saveLyricsDoc(d)));
            setLyricsMap((prev) => {
              const next = { ...prev };
              for (const doc of extra) next[doc.trackId] = doc;
              return next;
            });
            folderLyricsMatched = extra.length;
          }
        }

        const totalMatchedLyrics = result.matchedLyrics.length + folderLyricsMatched;
        const parts: string[] = [];
        if (result.newTracks.length > 0) parts.push(`Added ${result.newTracks.length} tracks`);
        if (totalMatchedLyrics > 0) parts.push(`${totalMatchedLyrics} lyrics matched`);
        if (result.skippedDuplicates > 0) parts.push(`${result.skippedDuplicates} duplicates skipped`);
        if (result.missingTrackIds.length > 0) parts.push(`${result.missingTrackIds.length} missing`);
        notify(parts.length > 0 ? parts.join(' · ') : 'Library is already up to date.', 'success');

        return [...result.updatedTracks, ...result.newTracks];
      } catch {
        notify('Some files could not be scanned.', 'error');
        return [];
      } finally {
        setScanProgress(IDLE_SCAN);
      }
    },
    [notify, updateSettings]
  );

  // Ubuntu Desktop Launcher bridge: auto-import & play files passed via default music player association
  useEffect(() => {
    if (!hydrated || typeof window === 'undefined') return;
    const isDesktopApp = new URLSearchParams(window.location.search).get('desktop') === '1';
    if (!isDesktopApp) return;

    let cancelled = false;
    let inFlight = false;

    const drainOpenedFiles = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const res = await fetch('/api/desktop/open-files', { cache: 'no-store' });
        if (!res.ok) return;
        const payload = (await res.json()) as {
          files?: Array<{ id: string; name: string; size: number; mimeType: string }>;
        };
        const items = payload.files || [];
        if (items.length === 0 || cancelled) return;

        const fetched: File[] = [];
        const mediaIdByName = new Map<string, string>();
        for (const item of items) {
          const fRes = await fetch(`/api/desktop/file/${encodeURIComponent(item.id)}`, {
            cache: 'no-store',
          });
          if (!fRes.ok) continue;
          const blob = await fRes.blob();
          fetched.push(new File([blob], item.name, { type: item.mimeType || blob.type }));
          mediaIdByName.set(item.name.toLowerCase(), item.id);
        }
        if (fetched.length === 0 || cancelled) return;

        const importedTracks = await processDiscoveredFiles(
          collectFilesFromFileList(fetched),
          undefined,
          false,
          false
        );
        const firstAudio = fetched.find((f) => isSupportedAudioFile(f.name, f.type));
        if (firstAudio && !cancelled) {
          const targetName = firstAudio.name.toLowerCase();
          const baseMatch =
            importedTracks.find((t) => t.fileName.toLowerCase() === targetName) ||
            stateRef.current.tracks.find((t) => t.fileName.toLowerCase() === targetName);
          if (baseMatch) {
            const match: Track = {
              ...baseMatch,
              desktopMediaId: mediaIdByName.get(targetName) || baseMatch.desktopMediaId,
            };
            void playTrack(match, importedTracks.length > 0 ? importedTracks : undefined);
          }
        }
      } catch {
        // Ignore transient launcher poll errors
      } finally {
        inFlight = false;
      }
    };

    void drainOpenedFiles();
    const timer = window.setInterval(() => void drainOpenedFiles(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hydrated, playTrack, processDiscoveredFiles]);

  const runDesktopScanForFolder = useCallback(
    async (folderInfo: DesktopFolderInfo, autoSelectFirst = true) => {
      setScanProgress({
        ...IDLE_SCAN,
        active: true,
        currentFile: `Scanning ${folderInfo.name} and subfolders...`,
      });

      try {
        const res = await fetch('/api/desktop/scan-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: folderInfo.path, id: folderInfo.id }),
        });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || 'Could not scan folder.');
        }

        const data = (await res.json()) as {
          folder: DesktopFolderInfo;
          files: DesktopFolderEntry[];
        };

        const audioCount = data.files.filter((f) => f.kind === 'audio').length;
        if (audioCount === 0) {
          setScanProgress(IDLE_SCAN);
          notify(`No supported audio files found inside "${data.folder.name}" or its subfolders.`, 'info');
          return;
        }

        const folderRecord: MusicFolder = {
          id: data.folder.id,
          name: data.folder.name,
          pathLabel: data.folder.path,
          desktopPath: data.folder.path,
          dateAdded: Date.now(),
          lastScanned: Date.now(),
          trackCount: audioCount,
          missingCount: 0,
        };
        await saveFolder(folderRecord);
        setFolders((prev) => {
          const exists = prev.some((f) => f.id === folderRecord.id || f.desktopPath === folderRecord.desktopPath);
          if (exists) {
            return prev.map((f) =>
              f.id === folderRecord.id || f.desktopPath === folderRecord.desktopPath
                ? { ...f, ...folderRecord }
                : f
            );
          }
          return [...prev, folderRecord];
        });

        const result = await scanDesktopFolderEntries({
          entries: data.files,
          existingTracks: stateRef.current.tracks,
          existingLyrics: stateRef.current.lyricsMap,
          folderId: data.folder.id,
          autoMatchLrc: stateRef.current.settings.autoMatchLrc,
          onProgress: setScanProgress,
        });

        await Promise.all([
          ...result.newTracks.map((t) => saveTrack(t)),
          ...result.updatedTracks.map((t) => saveTrack(t)),
          ...result.matchedLyrics.map((d) => saveLyricsDoc(d)),
        ]);

        if (result.matchedLyrics.length > 0) {
          setLyricsMap((prev) => {
            const next = { ...prev };
            for (const doc of result.matchedLyrics) next[doc.trackId] = doc;
            return next;
          });
        }

        const missingSet = new Set(result.missingTrackIds);
        const updatedById = new Map(result.updatedTracks.map((t) => [t.id, t]));
        setTracks((prev) => {
          const merged = prev.map((t) => {
            if (updatedById.has(t.id)) return updatedById.get(t.id)!;
            if (missingSet.has(t.id)) {
              const marked = { ...t, missing: true };
              void saveTrackMetadataOnly(marked);
              return marked;
            }
            return t;
          });
          return deduplicateTracks([...merged, ...result.newTracks]).uniqueTracks;
        });

        const now = Date.now();
        updateSettings({ lastScanTimestamp: now });
        const folderTrackIds = new Set<string>();
        for (const t of stateRef.current.tracks) {
          if (t.folderId === data.folder.id) folderTrackIds.add(t.id);
        }
        for (const t of result.updatedTracks) {
          if (t.folderId === data.folder.id) folderTrackIds.add(t.id);
        }
        for (const t of result.newTracks) {
          folderTrackIds.add(t.id);
        }
        setFolders((prev) =>
          prev.map((f) => {
            if (f.id !== data.folder.id) return f;
            const nextF: MusicFolder = {
              ...f,
              lastScanned: now,
              trackCount: folderTrackIds.size,
              missingCount: result.missingTrackIds.length,
            };
            void saveFolder(nextF);
            return nextF;
          })
        );

        if (autoSelectFirst && !stateRef.current.currentTrackId && result.newTracks.length > 0) {
          const first = result.newTracks[0];
          setCurrentTrackId(first.id);
          setDuration(first.duration || 0);
          setPlaybackOrderIds(result.newTracks.map((t) => t.id));
          updateSettings({ lastTrackId: first.id, lastPositionSec: 0 });
          void audioEngine.loadAndPlay(first, 0, false);
        }

        const parts: string[] = [];
        if (result.newTracks.length > 0) parts.push(`Added ${result.newTracks.length} songs`);
        if (result.matchedLyrics.length > 0) parts.push(`${result.matchedLyrics.length} lyrics matched`);
        if (result.skippedDuplicates > 0) parts.push(`${result.skippedDuplicates} duplicates skipped`);
        if (result.missingTrackIds.length > 0) parts.push(`${result.missingTrackIds.length} missing`);
        notify(parts.length > 0 ? parts.join(' · ') : 'Folder is already up to date.', 'success');
      } catch (err) {
        notify((err as Error)?.message || 'Failed to scan folder.', 'error');
      } finally {
        setScanProgress(IDLE_SCAN);
      }
    },
    [notify, updateSettings]
  );

  // Restore saved native Ubuntu folders (and silently re-register media files for playback after restart)
  useEffect(() => {
    if (!hydrated || !isDesktopApp) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/desktop/folders', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const store = (await res.json()) as {
          music?: DesktopFolderInfo[];
          lyrics?: DesktopFolderInfo | null;
        };
        if (cancelled) return;
        if (store.lyrics && store.lyrics.path) {
          setDesktopLyricsFolder(store.lyrics);
          updateSettings({
            lyricsFolderName: store.lyrics.name,
            lyricsFolderPath: store.lyrics.path,
          });
        }
        const savedMusic = Array.isArray(store.music) ? store.music : [];
        if (savedMusic.length > 0) {
          // Ensure all desktop folder paths are re-indexed in the local media server for instant playback
          for (const folder of savedMusic) {
            if (cancelled) break;
            try {
              await fetch('/api/desktop/scan-folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: folder.path, id: folder.id }),
              });
            } catch {
              // Skip unreachable folder silently on boot
            }
          }
          setFolders((prev) => {
            const next = [...prev];
            for (const sf of savedMusic) {
              if (!next.some((f) => f.id === sf.id || f.desktopPath === sf.path)) {
                next.push({
                  id: sf.id,
                  name: sf.name,
                  pathLabel: sf.path,
                  desktopPath: sf.path,
                  dateAdded: Date.now(),
                  trackCount: stateRef.current.tracks.filter((t) => t.folderId === sf.id).length,
                  missingCount: 0,
                });
              }
            }
            return next;
          });
        }
      } catch {
        // Ignore desktop folder bootstrap failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, isDesktopApp, updateSettings]);

  const handleAddFolder = useCallback(async () => {
    // Installed Ubuntu desktop app: use native OS folder dialog + recursive nested folder scan
    if (isDesktopApp) {
      try {
        const res = await fetch('/api/desktop/pick-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ purpose: 'music', title: 'Select Music Folder', save: true }),
        });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          notify(errPayload.error || 'Could not open folder chooser.', 'error');
          return;
        }
        const data = (await res.json()) as {
          cancelled?: boolean;
          folder?: DesktopFolderInfo;
        };
        if (data.cancelled || !data.folder) return;
        await runDesktopScanForFolder(data.folder, true);
        return;
      } catch {
        notify('Could not open native folder picker.', 'error');
        return;
      }
    }

    const picker = (window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;

    if (picker) {
      try {
        const handle = await picker({ mode: 'read' });
        const folderId = `fld_${Date.now().toString(36)}`;
        const folder: MusicFolder = {
          id: folderId,
          name: handle.name,
          pathLabel: `Local folder / ${handle.name}`,
          dateAdded: Date.now(),
          trackCount: 0,
          missingCount: 0,
          handle,
        };
        await saveFolder(folder);
        setFolders((prev) => [...prev, folder]);

        setScanProgress({
          ...IDLE_SCAN,
          active: true,
          currentFile: `Scanning ${handle.name}...`,
        });

        const discovered = await collectFilesFromDirectoryHandle(handle, '', (count, latest) => {
          setScanProgress((prev) => ({
            ...prev,
            active: true,
            discovered: count,
            currentFile: latest,
          }));
        });
        await processDiscoveredFiles(discovered, folderId, true);
        return;
      } catch (err) {
        setScanProgress(IDLE_SCAN);
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    // Fallback for browsers / iframes without showDirectoryPicker
    relinkFolderIdRef.current = null;
    folderInputRef.current?.click();
  }, [isDesktopApp, notify, processDiscoveredFiles, runDesktopScanForFolder]);

  const handleScanFolder = useCallback(
    async (folderId: string) => {
      const folder = folders.find((f) => f.id === folderId);
      if (!folder) return;
      if (isDesktopApp && folder.desktopPath) {
        await runDesktopScanForFolder(
          { id: folder.id, name: folder.name, path: folder.desktopPath },
          false
        );
        return;
      }
      if (!folder.handle) {
        if (isDesktopApp) {
          await handleAddFolder();
          return;
        }
        relinkFolderIdRef.current = folder.id;
        notify(`Select "${folder.name}" to re-scan its songs.`, 'info');
        folderInputRef.current?.click();
        return;
      }
      const allowed = await ensureDirectoryReadPermission(folder.handle, true);
      if (!allowed) {
        relinkFolderIdRef.current = folder.id;
        notify(`Permission needed for "${folder.name}". Re-select it to scan.`, 'error');
        folderInputRef.current?.click();
        return;
      }
      try {
        setScanProgress({
          ...IDLE_SCAN,
          active: true,
          currentFile: `Scanning ${folder.name}...`,
        });
        const discovered = await collectFilesFromDirectoryHandle(folder.handle, '', (count, latest) => {
          setScanProgress((prev) => ({
            ...prev,
            active: true,
            discovered: count,
            currentFile: latest,
          }));
        });
        await processDiscoveredFiles(discovered, folder.id, true);
      } catch {
        setScanProgress(IDLE_SCAN);
        notify(`Could not access "${folder.name}". Re-select it to grant permission.`, 'error');
      }
    },
    [folders, handleAddFolder, isDesktopApp, notify, processDiscoveredFiles, runDesktopScanForFolder]
  );

  const handleScanNow = useCallback(async () => {
    if (isDesktopApp) {
      const desktopFolders = folders.filter((f) => Boolean(f.desktopPath));
      if (desktopFolders.length === 0) {
        await handleAddFolder();
        return;
      }
      for (const f of desktopFolders) {
        await runDesktopScanForFolder(
          { id: f.id, name: f.name, path: f.desktopPath! },
          false
        );
      }
      return;
    }

    const withHandles = folders.filter((f) => Boolean(f.handle));
    if (withHandles.length === 0) {
      notify('Add a folder to scan for changes.', 'info');
      relinkFolderIdRef.current = null;
      folderInputRef.current?.click();
      return;
    }
    for (const folder of withHandles) {
      if (!folder.handle) continue;
      const allowed = await ensureDirectoryReadPermission(folder.handle, true);
      if (!allowed) {
        notify(`Permission needed for "${folder.name}". Click Scan on that folder to re-grant access.`, 'error');
        continue;
      }
      try {
        setScanProgress({
          ...IDLE_SCAN,
          active: true,
          currentFile: `Scanning ${folder.name}...`,
        });
        const discovered = await collectFilesFromDirectoryHandle(folder.handle, '', (count, latest) => {
          setScanProgress((prev) => ({
            ...prev,
            active: true,
            discovered: count,
            currentFile: latest,
          }));
        });
        await processDiscoveredFiles(discovered, folder.id, true);
      } catch {
        setScanProgress(IDLE_SCAN);
        notify(`Could not access "${folder.name}". Re-select it to grant permission.`, 'error');
      }
    }
  }, [folders, handleAddFolder, isDesktopApp, notify, processDiscoveredFiles, runDesktopScanForFolder]);

  // Periodic background rescan for folders with persisted handles
  useEffect(() => {
    if (!hydrated || folders.every((f) => !f.handle)) return;
    const ms = Math.max(5, settings.scanIntervalMinutes) * 60 * 1000;
    const id = window.setInterval(() => {
      void handleScanNow();
    }, ms);
    return () => window.clearInterval(id);
  }, [hydrated, folders, settings.scanIntervalMinutes, handleScanNow]);

  // Keyboard shortcuts (ignored while typing inside inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setRightPanel((p) => (p === 'lyrics' ? null : 'lyrics'));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setRightPanel((p) => (p === 'queue' ? null : 'queue'));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setPlaylistModal({ mode: 'create' });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setWindowMode((m) => (m === 'mini' ? 'normal' : 'mini'));
        return;
      }

      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowRight' && currentTrackId) {
        e.preventDefault();
        audioEngine.seek(currentTime + 5);
      } else if (e.key === 'ArrowLeft' && currentTrackId) {
        e.preventDefault();
        audioEngine.seek(Math.max(0, currentTime - 5));
      } else if (e.key === 'AudioVolumeUp' || e.key === 'ArrowUp') {
        e.preventDefault();
        const nextVol = Math.min(1, +(settings.volume + 0.05).toFixed(2));
        updateSettings({ volume: nextVol, muted: false });
        setShowVolumeHud(true);
        if (volumeHudTimerRef.current !== null) window.clearTimeout(volumeHudTimerRef.current);
        volumeHudTimerRef.current = window.setTimeout(() => {
          volumeHudTimerRef.current = null;
          setShowVolumeHud(false);
        }, 2400);
      } else if (e.key === 'AudioVolumeDown' || e.key === 'ArrowDown') {
        e.preventDefault();
        const nextVol = Math.max(0, +(settings.volume - 0.05).toFixed(2));
        updateSettings({ volume: nextVol });
        setShowVolumeHud(true);
        if (volumeHudTimerRef.current !== null) window.clearTimeout(volumeHudTimerRef.current);
        volumeHudTimerRef.current = window.setTimeout(() => {
          volumeHudTimerRef.current = null;
          setShowVolumeHud(false);
        }, 2400);
      } else if (e.key === 'AudioVolumeMute') {
        e.preventDefault();
        updateSettings({ muted: !settings.muted });
        setShowVolumeHud(true);
        if (volumeHudTimerRef.current !== null) window.clearTimeout(volumeHudTimerRef.current);
        volumeHudTimerRef.current = window.setTimeout(() => {
          volumeHudTimerRef.current = null;
          setShowVolumeHud(false);
        }, 2400);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTime, currentTrackId, handleTogglePlay, settings.muted, settings.volume, updateSettings]);

  // Actions
  const handleToggleFavorite = (trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        const updated = { ...t, favorite: !t.favorite };
        void saveTrackMetadataOnly(updated);
        return updated;
      })
    );
  };

  const handleSaveLyrics = async (trackId: string, doc: LyricDocument) => {
    await saveLyricsDoc(doc);
    setLyricsMap((prev) => ({ ...prev, [trackId]: doc }));
    // Mirror saved/edited/imported lyrics into the dedicated lyrics folder if connected
    const track = stateRef.current.tracks.find((t) => t.id === trackId);
    if (!track || !doc.rawText.trim()) return;

    const dlf = stateRef.current.desktopLyricsFolder;
    if (isDesktopApp && dlf) {
      const fileName = buildLyricsFileName(track);
      try {
        const res = await fetch('/api/desktop/write-lyric', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName, content: doc.rawText }),
        });
        if (res.ok) {
          const out = (await res.json()) as { fileName?: string; fullPath?: string };
          notify(`Saved "${out.fileName || fileName}" to ${dlf.path || dlf.name}.`, 'success');
        } else {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          notify(
            errBody?.error || `Could not save "${fileName}" to ${dlf.name}. Re-select your lyrics folder in Settings.`,
            'error'
          );
        }
      } catch {
        notify(`Could not reach ${dlf.name}. Lyrics are still saved inside Beats.`, 'error');
      }
      return;
    }

    const lfHandle = stateRef.current.lyricsFolderHandle;
    if (lfHandle) {
      const res = await writeLyricsFileToFolderWithStatus(lfHandle, track, doc.rawText, true);
      const folderLabel = stateRef.current.settings.lyricsFolderName || lfHandle.name || 'lyrics folder';
      if (res.status === 'saved') {
        notify(`Saved "${res.fileName}" to ${folderLabel}.`, 'success');
      } else if (res.status === 'permission-denied') {
        notify(
          `Write permission needed for "${folderLabel}". Click Change folder in Settings to re-authorize.`,
          'error'
        );
      } else {
        notify(`Could not write lyric file to "${folderLabel}". Lyrics are still saved in Beats.`, 'error');
      }
    }
  };

  const handleSyncDesktopLyricsFolder = useCallback(
    async (folder: DesktopFolderInfo) => {
      setLyricsFolderSyncing(true);
      try {
        const res = await fetch('/api/desktop/scan-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: folder.path, id: folder.id, includeTxt: true }),
        });
        if (!res.ok) throw new Error('Could not read lyrics folder.');
        const data = (await res.json()) as { files: DesktopFolderEntry[] };
        const lyricEntries = data.files
          .filter((f) => f.kind === 'lrc')
          .sort((a, b) => (a.name.toLowerCase().endsWith('.lrc') ? -1 : 1) - (b.name.toLowerCase().endsWith('.lrc') ? -1 : 1));

        const matched: LyricDocument[] = [];
        for (const track of stateRef.current.tracks) {
          if (stateRef.current.lyricsMap[track.id]?.isManual) continue;
          const hit = lyricEntries.find((entry) => doesLyricFileMatchTrack(entry.name, track));
          if (!hit) continue;
          try {
            const fRes = await fetch(`/api/desktop/media/${encodeURIComponent(hit.id)}`, {
              cache: 'no-store',
            });
            if (!fRes.ok) continue;
            const rawText = await fRes.text();
            const parsed = parseLrc(rawText);
            if (parsed.lines.length === 0) continue;
            matched.push({
              trackId: track.id,
              rawText,
              lines: parsed.lines,
              isSynced: parsed.isSynced,
              isManual: false,
              offsetMs: parsed.offsetMs,
              sourceName: hit.name,
              updatedAt: Date.now(),
            });
          } catch {
            // Skip unreadable lyric entry
          }
        }
        if (matched.length > 0) {
          await Promise.all(matched.map((d) => saveLyricsDoc(d)));
          setLyricsMap((prev) => {
            const next = { ...prev };
            for (const doc of matched) next[doc.trackId] = doc;
            return next;
          });
          notify(
            `Matched ${matched.length} ${matched.length === 1 ? 'lyric file' : 'lyric files'} from "${folder.name}".`,
            'success'
          );
        } else {
          notify(`Scanned "${folder.name}". No new matching lyric files found.`, 'info');
        }
      } catch {
        notify(`Could not read lyrics folder "${folder.name}".`, 'error');
      } finally {
        setLyricsFolderSyncing(false);
      }
    },
    [notify]
  );

  const handleSyncLyricsFolderWithHandle = useCallback(
    async (handle: FileSystemDirectoryHandle, folderName: string) => {
      setLyricsFolderSyncing(true);
      try {
        const matched = await scanLyricsFolderForTracks(
          handle,
          stateRef.current.tracks,
          stateRef.current.lyricsMap,
          true
        );
        if (matched.length > 0) {
          await Promise.all(matched.map((d) => saveLyricsDoc(d)));
          setLyricsMap((prev) => {
            const next = { ...prev };
            for (const doc of matched) next[doc.trackId] = doc;
            return next;
          });
          notify(
            `Matched ${matched.length} ${matched.length === 1 ? 'lyric file' : 'lyric files'} from "${folderName}".`,
            'success'
          );
        } else {
          notify(`Scanned "${folderName}". No new matching lyric files found.`, 'info');
        }
      } catch {
        notify(`Could not read lyrics folder "${folderName}".`, 'error');
      } finally {
        setLyricsFolderSyncing(false);
      }
    },
    [notify]
  );

  const handleSetLyricsFolderPath = useCallback(
    async (rawPath: string) => {
      const normalized = normalizeLyricsFolderPath(rawPath);
      if (!normalized) {
        notify('Enter a valid folder path first.', 'error');
        return false;
      }

      if (isDesktopApp) {
        try {
          const res = await fetch('/api/desktop/set-folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              purpose: 'lyrics',
              path: normalized,
              createIfMissing: true,
            }),
          });
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            created?: boolean;
            folder?: DesktopFolderInfo;
            error?: string;
          } | null;
          if (!res.ok || !data?.folder) {
            notify(data?.error || 'Could not assign that lyrics folder path.', 'error');
            return false;
          }
          setDesktopLyricsFolder(data.folder);
          updateSettings({
            lyricsFolderName: data.folder.name,
            lyricsFolderPath: data.folder.path,
          });
          notify(
            data.created
              ? `Created and set lyrics folder to "${data.folder.path}".`
              : `Lyrics folder set to "${data.folder.path}".`,
            'success'
          );
          if (stateRef.current.tracks.length > 0) {
            await handleSyncDesktopLyricsFolder(data.folder);
          }
          return true;
        } catch {
          notify('Could not reach the desktop app to save that folder path.', 'error');
          return false;
        }
      }

      const folderName = getFolderNameFromPath(normalized);
      updateSettings({
        lyricsFolderName: folderName || normalized,
        lyricsFolderPath: normalized,
      });
      notify(
        `Saved lyrics destination "${normalized}". Use Choose folder to sync .LRC files directly from disk.`,
        'success'
      );
      return true;
    },
    [handleSyncDesktopLyricsFolder, isDesktopApp, notify, updateSettings]
  );

  const handleChooseLyricsFolder = useCallback(async () => {
    if (isDesktopApp) {
      try {
        const res = await fetch('/api/desktop/pick-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            purpose: 'lyrics',
            title: 'Select Lyrics Folder',
            save: true,
            initialDir: stateRef.current.desktopLyricsFolder?.path || stateRef.current.settings.lyricsFolderPath,
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          notify(
            errBody?.error || 'Could not open native picker. You can enter the folder path below instead.',
            'error'
          );
          return;
        }
        const data = (await res.json()) as {
          cancelled?: boolean;
          folder?: DesktopFolderInfo;
        };
        if (data.cancelled || !data.folder) return;
        setDesktopLyricsFolder(data.folder);
        updateSettings({
          lyricsFolderName: data.folder.name,
          lyricsFolderPath: data.folder.path,
        });
        notify(`Lyrics folder set to "${data.folder.path || data.folder.name}".`, 'success');
        if (stateRef.current.tracks.length > 0) {
          await handleSyncDesktopLyricsFolder(data.folder);
        }
        return;
      } catch {
        notify('Could not open native picker. You can enter the folder path below instead.', 'error');
        return;
      }
    }

    try {
      const handle = await pickLyricsDirectory();
      if (!handle) return;
      await saveLyricsFolderHandle(handle);
      setLyricsFolderHandle(handle);
      updateSettings({
        lyricsFolderName: handle.name,
        lyricsFolderPath:
          stateRef.current.settings.lyricsFolderPath &&
          getFolderNameFromPath(stateRef.current.settings.lyricsFolderPath) === handle.name
            ? stateRef.current.settings.lyricsFolderPath
            : undefined,
      });
      notify(`Lyrics folder set to "${handle.name}".`, 'success');
      if (stateRef.current.tracks.length > 0) {
        await handleSyncLyricsFolderWithHandle(handle, handle.name);
      }
    } catch (err) {
      const code = (err as Error)?.message;
      if (code === 'UNSUPPORTED_BROWSER' || code === 'PICKER_BLOCKED') {
        notify('Opening standard folder selector to match lyrics from your PC.', 'info');
        lyricsFolderInputRef.current?.click();
      } else {
        notify('Could not open that lyrics folder. You can enter a folder path below instead.', 'error');
      }
    }
  }, [handleSyncDesktopLyricsFolder, handleSyncLyricsFolderWithHandle, isDesktopApp, notify, updateSettings]);

  const handleDisconnectLyricsFolder = useCallback(async () => {
    if (isDesktopApp) {
      try {
        await fetch('/api/desktop/remove-folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ purpose: 'lyrics' }),
        });
      } catch {
        // Ignore cleanup failure
      }
      setDesktopLyricsFolder(null);
    }
    await clearLyricsFolderHandle();
    setLyricsFolderHandle(null);
    updateSettings({ lyricsFolderName: undefined, lyricsFolderPath: undefined });
    notify('Dedicated lyrics folder disconnected. Your saved lyrics stay in Beats.', 'info');
  }, [isDesktopApp, notify, updateSettings]);

  const handleImportLrcFile = async (track: Track, file: File) => {
    try {
      const rawText = await file.text();
      const parsed = parseLrc(rawText);
      if (parsed.lines.length === 0) {
        notify('That file does not contain any lyric lines.', 'error');
        return;
      }
      const doc: LyricDocument = {
        trackId: track.id,
        rawText,
        lines: parsed.lines,
        isSynced: parsed.isSynced,
        isManual: true,
        offsetMs: parsed.offsetMs,
        sourceName: file.name,
        updatedAt: Date.now(),
      };
      await handleSaveLyrics(track.id, doc);
      notify(`Imported lyrics from ${file.name}.`, 'success');
    } catch {
      notify('Failed to read the .LRC file.', 'error');
    }
  };

  const handleResetShuffleCycle = useCallback(() => {
    shufflePlayedIdsRef.current = new Set(currentTrackId ? [currentTrackId] : []);
    recentArtistKeysRef.current = [];
    setShuffleHistory([]);
    setShufflePlayedVersion((v) => v + 1);
    notify('Shuffle cycle reset — every song is back in rotation.', 'info');
  }, [currentTrackId, notify]);

  const shuffleCycleStats = useMemo(() => {
    const useLibrary = settings.shuffleSettings?.noRepeatScope === 'library';
    const validIds = new Set(tracks.map((t) => t.id));
    const poolIds =
      !useLibrary && playbackOrderIds.length > 0
        ? playbackOrderIds.filter((id) => validIds.has(id))
        : tracks.map((t) => t.id);
    const poolSet = new Set(poolIds);
    let playedCount = 0;
    for (const id of shufflePlayedIdsRef.current) {
      if (poolSet.has(id)) playedCount += 1;
    }
    return { playedCount, poolCount: poolIds.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracks, playbackOrderIds, settings.shuffleSettings?.noRepeatScope, shufflePlayedVersion]);

  const handleToggleShuffle = () => {
    const nextShuffle = !settings.shuffle;
    if (nextShuffle) {
      shufflePlayedIdsRef.current = new Set(currentTrackId ? [currentTrackId] : []);
      setShuffleHistory([]);
      setShufflePlayedVersion((v) => v + 1);
      updateSettings({ shuffle: true, repeatMode: 'off' });
      notify('Smart shuffle on (loop turned off)', 'info');
    } else {
      updateSettings({ shuffle: false, repeatMode: 'off' });
      notify('Playback mode: 1 by 1', 'info');
    }
  };

  const handleCycleRepeat = () => {
    const currentRepeat: RepeatMode = settings.shuffle ? 'off' : settings.repeatMode;
    const order: RepeatMode[] = ['off', 'all', 'one'];
    const next = order[(order.indexOf(currentRepeat) + 1) % order.length];
    updateSettings({ repeatMode: next, shuffle: false });
    notify(
      next === 'off'
        ? 'Playback mode: 1 by 1'
        : next === 'all'
          ? 'Loop all songs (shuffle turned off)'
          : 'Loop current song (shuffle turned off)',
      'info'
    );
  };

  const handleCreateOrRenamePlaylist = (name: string, description: string) => {
    if (!playlistModal) return;
    if (playlistModal.mode === 'create') {
      const pl: Playlist = {
        id: `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        description: description || undefined,
        trackIds: addToPlaylistTrackIds ? [...addToPlaylistTrackIds] : [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setPlaylists((prev) => [...prev, pl]);
      void savePlaylist(pl);
      setActivePlaylistId(pl.id);
      updateSettings({ activePlaylistId: pl.id });
      setAddToPlaylistTrackIds(null);
      notify(`Created playlist "${name}".`, 'success');
    } else {
      const updated: Playlist = {
        ...playlistModal.playlist,
        name,
        description: description || undefined,
        updatedAt: Date.now(),
      };
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      void savePlaylist(updated);
      notify(`Renamed playlist to "${name}".`, 'success');
    }
    setPlaylistModal(null);
  };

  const handleAddTracksToPlaylist = (playlistId: string, ids: string[]) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const nextIds = [...pl.trackIds];
        let added = 0;
        for (const id of ids) {
          if (!nextIds.includes(id)) {
            nextIds.push(id);
            added++;
          }
        }
        const updated = { ...pl, trackIds: nextIds, updatedAt: Date.now() };
        void savePlaylist(updated);
        notify(
          added > 0
            ? `Added ${added} ${added === 1 ? 'song' : 'songs'} to "${pl.name}".`
            : `Already in "${pl.name}".`,
          added > 0 ? 'success' : 'info'
        );
        return updated;
      })
    );
    setAddToPlaylistTrackIds(null);
  };

  const handleRemoveTrackFromPlaylist = (playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const updated = {
          ...pl,
          trackIds: pl.trackIds.filter((id) => id !== trackId),
          updatedAt: Date.now(),
        };
        void savePlaylist(updated);
        return updated;
      })
    );
  };

  const handleReorderPlaylistTracks = (playlistId: string, fromIdx: number, toIdx: number) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const updated = {
          ...pl,
          trackIds: reorderList(pl.trackIds, fromIdx, toIdx),
          updatedAt: Date.now(),
        };
        void savePlaylist(updated);
        return updated;
      })
    );
  };

  const handleDeletePlaylist = (playlist: Playlist) => {
    setConfirmState({
      title: 'Delete playlist',
      message: `Delete "${playlist.name}"? Your actual audio files will not be deleted.`,
      confirmLabel: 'Delete playlist',
      destructive: true,
      onConfirm: () => {
        setPlaylists((prev) => prev.filter((p) => p.id !== playlist.id));
        void deletePlaylistFromDb(playlist.id);
        if (activePlaylistId === playlist.id) {
          setActivePlaylistId(null);
          updateSettings({ activePlaylistId: undefined });
        }
        if (selectedPlaylistDetailId === playlist.id) setSelectedPlaylistDetailId(null);
        setConfirmState(null);
        notify(`Deleted playlist "${playlist.name}".`, 'info');
      },
    });
  };

  const handleExportPlaylist = (playlist: Playlist) => {
    const content = buildM3uContent(playlist, tracksById);
    const blob = new Blob([content], { type: 'audio/x-mpegurl;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${playlist.name.replace(/[\\/:*?"<>|]/g, '_')}.m3u`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify(`Exported "${playlist.name}.m3u".`, 'success');
  };

  const handleImportM3u = async (file: File) => {
    try {
      const content = await file.text();
      const { name, entries } = parseM3uContent(content);
      const matchedIds: string[] = [];
      for (const entry of entries) {
        const lower = entry.toLowerCase();
        const fileName = lower.split(/[\\/]/).pop() || lower;
        const found = tracks.find(
          (t) =>
            t.relativePath.toLowerCase() === lower ||
            t.fileName.toLowerCase() === fileName
        );
        if (found && !matchedIds.includes(found.id)) matchedIds.push(found.id);
      }
      const pl: Playlist = {
        id: `pl_${Date.now().toString(36)}`,
        name: name || stripExtension(file.name),
        trackIds: matchedIds,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setPlaylists((prev) => [...prev, pl]);
      void savePlaylist(pl);
      notify(`Imported "${pl.name}" (${matchedIds.length} matched tracks).`, 'success');
    } catch {
      notify('Could not parse that M3U playlist file.', 'error');
    }
  };

  const handleRemoveTrackFromLibrary = (track: Track) => {
    setConfirmState({
      title: 'Remove from library',
      message: `Remove "${track.title}" from beats? The original file on your computer is never deleted.`,
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: () => {
        if (track.audioUrl && track.audioUrl.startsWith('blob:')) URL.revokeObjectURL(track.audioUrl);
        if (track.artworkUrl && track.artworkUrl.startsWith('blob:')) URL.revokeObjectURL(track.artworkUrl);
        if (currentTrackId === track.id) {
          audioEngine.stop();
          setCurrentTrackId(null);
        }
        setTracks((prev) => prev.filter((t) => t.id !== track.id));
        setQueueIds((prev) => prev.filter((id) => id !== track.id));
        void removeTrackFromDb(track.id);
        setConfirmState(null);
        notify(`Removed "${track.title}" from library.`, 'info');
      },
    });
  };

  const handleDeleteTrackFileFromDisk = (track: Track) => {
    if (!isDesktopApp || !track.desktopMediaId) return;
    setConfirmState({
      title: 'Delete audio file',
      message: `Move "${track.relativePath || track.fileName}" to Ubuntu Trash and remove it from Beats?`,
      confirmLabel: 'Move to Trash',
      destructive: true,
      onConfirm: () => {
        setConfirmState(null);
        void (async () => {
          try {
            const res = await fetch('/api/desktop/delete-file', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ mediaId: track.desktopMediaId }),
            });
            const data = (await res.json().catch(() => ({}))) as {
              ok?: boolean;
              trashed?: boolean;
              error?: string;
            };
            if (!res.ok || !data.ok) {
              notify(data.error || 'Could not delete the audio file.', 'error');
              return;
            }
            if (currentTrackId === track.id) {
              audioEngine.stop();
              setCurrentTrackId(null);
            }
            if (track.audioUrl && track.audioUrl.startsWith('blob:')) URL.revokeObjectURL(track.audioUrl);
            if (track.artworkUrl && track.artworkUrl.startsWith('blob:')) URL.revokeObjectURL(track.artworkUrl);
            setTracks((prev) => prev.filter((t) => t.id !== track.id));
            setQueueIds((prev) => prev.filter((id) => id !== track.id));
            void removeTrackFromDb(track.id);
            notify(
              data.trashed
                ? `Moved "${track.fileName}" to Trash.`
                : `Deleted "${track.fileName}".`,
              'success'
            );
          } catch {
            notify('Could not delete the audio file.', 'error');
          }
        })();
      },
    });
  };

  const handleToggleNotifications = async () => {
    if (settings.notificationsEnabled) {
      updateSettings({ notificationsEnabled: false });
      return;
    }
    if (typeof Notification === 'undefined') {
      notify('Desktop notifications are not supported in this browser.', 'info');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      updateSettings({ notificationsEnabled: true });
      notify('Desktop notifications enabled.', 'success');
    } else {
      notify('Notification permission was declined.', 'info');
    }
  };

  const handleToggleMaximize = useCallback(() => {
    setWindowMode((prev) => {
      const next = prev === 'maximized' ? 'normal' : 'maximized';
      if (typeof document !== 'undefined') {
        if (next === 'maximized' && !document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else if (next === 'normal' && document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
      return next;
    });
  }, []);

  const missingCount = useMemo(() => tracks.filter((t) => t.missing).length, [tracks]);

  return (
    <div
      className={`h-full w-full flex items-stretch justify-center overflow-hidden select-none ${
        isWidgetWindow
          ? 'bg-transparent p-0'
          : isDesktopApp || windowMode === 'maximized'
            ? 'beats-backdrop-light p-0'
            : 'beats-backdrop-light md:p-3 lg:p-4'
      }`}
      style={dynamicThemeVars as React.CSSProperties}
      onDragOver={(e) => {
        e.preventDefault();
        setDragHover(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragHover(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setDragHover(false);
        if (!e.dataTransfer) return;

        setScanProgress({
          ...IDLE_SCAN,
          active: true,
          currentFile: 'Reading dropped items...',
        });
        try {
          const { files: discovered, rootFolderName } = await collectFilesFromDataTransfer(
            e.dataTransfer,
            (count, latest) => {
              setScanProgress((prev) => ({
                ...prev,
                active: true,
                discovered: count,
                currentFile: latest,
              }));
            }
          );

          if (discovered.length === 0) {
            setScanProgress(IDLE_SCAN);
            notify('No supported audio or .LRC files found.', 'info');
            return;
          }

          let folderId: string | undefined;
          if (rootFolderName) {
            folderId = `fld_${Date.now().toString(36)}`;
            const folder: MusicFolder = {
              id: folderId,
              name: rootFolderName,
              pathLabel: `Dropped / ${rootFolderName}`,
              dateAdded: Date.now(),
              trackCount: 0,
              missingCount: 0,
            };
            await saveFolder(folder);
            setFolders((prev) => [...prev, folder]);
          }

          await processDiscoveredFiles(discovered, folderId, false);
        } catch {
          setScanProgress(IDLE_SCAN);
          notify('Could not read dropped files or folder.', 'error');
        }
      }}
    >
      {/* Subtle global cursor-following ambient aura */}
      {!isWidgetWindow && (
        <div ref={cursorAuraRef} className="cursor-aura" aria-hidden="true" />
      )}

      {/* Hidden native file & folder pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".mp3,.mp2,.flac,.wav,.ogg,.oga,.opus,.spx,.aac,.m4a,.m4b,.m4r,.mp4,.aiff,.aif,.caf,.ac3,.dts,.webm,.weba,.wma,.mka,.alac,.ape,.wv,.amr,.3gp,.lrc,.jpg,.jpeg,.png,.webp"
        className="sr-only"
        aria-label="Select audio files"
        onChange={async (e) => {
          const selected = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (selected.length > 0) {
            await processDiscoveredFiles(collectFilesFromFileList(selected));
          }
        }}
      />
      <input
        ref={lyricsFolderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        accept=".lrc,.txt"
        className="sr-only"
        aria-label="Select lyrics folder"
        onChange={async (e) => {
          const selected = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (selected.length === 0) return;
          const firstRel = (selected[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
          const folderName = firstRel.split('/')[0] || 'Lyrics Folder';
          setLyricsFolderSyncing(true);
          try {
            updateSettings({
              lyricsFolderName: folderName,
              lyricsFolderPath:
                stateRef.current.settings.lyricsFolderPath &&
                getFolderNameFromPath(stateRef.current.settings.lyricsFolderPath) === folderName
                  ? stateRef.current.settings.lyricsFolderPath
                  : undefined,
            });
            const matched = await scanLyricsFileListForTracks(
              selected,
              stateRef.current.tracks,
              stateRef.current.lyricsMap
            );
            if (matched.length > 0) {
              await Promise.all(matched.map((d) => saveLyricsDoc(d)));
              setLyricsMap((prev) => {
                const next = { ...prev };
                for (const doc of matched) next[doc.trackId] = doc;
                return next;
              });
              notify(
                `Matched ${matched.length} ${matched.length === 1 ? 'lyric file' : 'lyric files'} from "${folderName}".`,
                'success'
              );
            } else {
              notify(`Selected "${folderName}". No new matching .LRC or .TXT files found.`, 'info');
            }
          } catch {
            notify(`Could not read lyric files from "${folderName}".`, 'error');
          } finally {
            setLyricsFolderSyncing(false);
          }
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="sr-only"
        aria-label="Select music folder"
        onChange={async (e) => {
          const selected = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          const relinkId = relinkFolderIdRef.current;
          relinkFolderIdRef.current = null;

          if (selected.length > 0) {
            const firstRel = (selected[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
            const folderName = firstRel.split('/')[0] || 'Imported Folder';
            let targetFolderId = relinkId || '';

            if (!targetFolderId) {
              targetFolderId = `fld_${Date.now().toString(36)}`;
              const folder: MusicFolder = {
                id: targetFolderId,
                name: folderName,
                pathLabel: `Imported / ${folderName}`,
                dateAdded: Date.now(),
                trackCount: 0,
                missingCount: 0,
              };
              await saveFolder(folder);
              setFolders((prev) => [...prev, folder]);
            }

            setScanProgress({
              ...IDLE_SCAN,
              active: true,
              currentFile: `Scanning ${folderName}...`,
            });
            await processDiscoveredFiles(
              collectFilesFromFileList(selected),
              targetFolderId,
              Boolean(relinkId)
            );
          }
        }}
      />

      {/* Main desktop/tablet/mobile window shell (auto-adaptive or manual zoom) */}
      <div
        className={`app-zoom-shell relative w-full h-full overflow-hidden border-[var(--border-glass)] bg-[var(--bg-window)] backdrop-blur-2xl ${
          windowMode === 'mini' || windowMode === 'dock' ? 'hidden' : 'flex'
        } ${
          isDesktopApp || windowMode === 'maximized'
            ? 'max-w-none rounded-none border-0'
            : 'max-w-[1440px] md:rounded-[26px] md:border border-0'
        }`}
        style={{
          boxShadow: isDesktopApp || windowMode === 'maximized' ? 'none' : 'var(--shadow-window)',
          zoom: resolvedZoom.scale,
        }}
      >
        {/* Mobile sidebar backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 bg-slate-950/35 z-20 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <Sidebar
          activeView={activeView}
          onSelectView={(v) => {
            setActiveView(v);
            if (v === 'albums') setSelectedAlbum(null);
            if (v === 'artists') setSelectedArtist(null);
          }}
          collapsed={settings.sidebarCollapsed}
          onToggleCollapse={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
          theme={settings.theme}
          playlists={playlists}
          activePlaylistId={activePlaylistId}
          onSelectPlaylist={(id) => {
            setActivePlaylistId(id);
            updateSettings({ activePlaylistId: id || undefined });
          }}
          playlistTracks={sidebarPlaylistTracks}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          onPlayTrack={(track) => void playTrack(track, sidebarPlaylistTracks)}
          onTrackContextMenu={(e, track) => {
            e.preventDefault();
            setContextMenu({
              x: Math.min(e.clientX, window.innerWidth - 220),
              y: Math.min(e.clientY, window.innerHeight - 310),
              track,
            });
          }}
          onNewPlaylist={() => setPlaylistModal({ mode: 'create' })}
          onManagePlaylistMenu={() => setActiveView('playlists')}
          onReorderPlaylist={(fromIdx, toIdx) => {
            if (activePlaylistId) {
              handleReorderPlaylistTracks(activePlaylistId, fromIdx, toIdx);
            } else {
              setTracks((prev) => reorderList(prev, fromIdx, toIdx));
            }
          }}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {/* Main Right Area: TopBar + Center Content + Optional Contextual Panel */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <TopBar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchInputRef={searchInputRef}
            tracks={tracks}
            playlists={playlists}
            onPlayTrack={(t) => void playTrack(t)}
            onOpenAlbum={(album) => {
              setSelectedAlbum(album);
              setActiveView('albums');
            }}
            onOpenArtist={(artist) => {
              setSelectedArtist(artist);
              setActiveView('artists');
            }}
            onOpenPlaylist={(id) => {
              setSelectedPlaylistDetailId(id);
              setActiveView('playlists');
            }}
            shuffle={settings.shuffle}
            onToggleShuffle={handleToggleShuffle}
            repeatMode={settings.repeatMode}
            onCycleRepeat={handleCycleRepeat}
            theme={settings.theme}
            onToggleTheme={() =>
              updateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })
            }
            activeView={activeView}
            onOpenSettings={() => setActiveView((v) => (v === 'settings' ? 'home' : 'settings'))}
            onImportFolder={() => void handleAddFolder()}
            onImportFiles={() => fileInputRef.current?.click()}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            isMaximized={windowMode === 'maximized'}
            isDesktopApp={isDesktopApp}
            onMinimizeToMini={() => setWindowMode('mini')}
            onToggleMaximize={handleToggleMaximize}
            onCloseToDock={() => setWindowMode('dock')}
          />

          <div className="flex-1 flex min-h-0 overflow-hidden relative">
            <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
              {activeView === 'home' ? (
                <PlayerView
                  currentTrack={currentTrack}
                  lyricDoc={currentTrack ? lyricsMap[currentTrack.id] || null : null}
                  isPlaying={isPlaying}
                  currentTime={currentTime}
                  duration={duration}
                  volume={settings.volume}
                  muted={settings.muted}
                  showVolumeHud={showVolumeHud}
                  shuffle={settings.shuffle}
                  repeatMode={settings.repeatMode}
                  cursorResponsivity={settings.cursorResponsivity}
                  rightPanel={rightPanel}
                  theme={settings.theme}
                  hasTracks={tracks.length > 0}
                  dynamicAccent={dynamicThemeVars['--accent-primary']}
                  onTogglePlay={handleTogglePlay}
                  onPrev={handlePrevTrack}
                  onNext={() => handleNextTrack(false)}
                  onSeek={(sec) => audioEngine.seek(sec)}
                  onVolumeChange={(v) => updateSettings({ volume: v, muted: v === 0 })}
                  onToggleMute={() => updateSettings({ muted: !settings.muted })}
                  onToggleShuffle={handleToggleShuffle}
                  onCycleRepeat={handleCycleRepeat}
                  onToggleFavorite={handleToggleFavorite}
                  onTogglePanel={(panel) => setRightPanel((p) => (p === panel ? null : panel))}
                  onOpenArtist={(artist) => {
                    setSelectedArtist(artist);
                    setActiveView('artists');
                  }}
                  onOpenAlbum={(album) => {
                    setSelectedAlbum(album);
                    setActiveView('albums');
                  }}
                  onImportFolder={handleAddFolder}
                  onImportFiles={() => fileInputRef.current?.click()}
                />
              ) : activeView === 'settings' ? (
                <SettingsView
                  settings={settings}
                  folders={folders}
                  totalTracks={tracks.length}
                  missingTracks={missingCount}
                  matchedLyricsCount={Object.keys(lyricsMap).length}
                  lyricsFolderConnected={Boolean(
                    lyricsFolderHandle || desktopLyricsFolder || settings.lyricsFolderPath
                  )}
                  lyricsFolderHasDirectAccess={Boolean(lyricsFolderHandle || desktopLyricsFolder)}
                  lyricsFolderSyncing={lyricsFolderSyncing}
                  isDesktopApp={isDesktopApp}
                  scanProgress={scanProgress}
                  sleepMinutes={sleepMinutes}
                  resolvedZoom={resolvedZoom}
                  shufflePlayedCount={shuffleCycleStats.playedCount}
                  shufflePoolCount={shuffleCycleStats.poolCount}
                  onUpdateSettings={updateSettings}
                  onResetShuffleCycle={handleResetShuffleCycle}
                  onAddFolder={handleAddFolder}
                  onRemoveFolder={(id) => {
                    const target = folders.find((f) => f.id === id);
                    setFolders((prev) => prev.filter((f) => f.id !== id));
                    void deleteFolderFromDb(id);
                    if (isDesktopApp) {
                      void fetch('/api/desktop/remove-folder', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ purpose: 'music', id, path: target?.desktopPath }),
                      }).catch(() => {});
                    }
                    notify('Folder removed from sync list. Audio files were not deleted.', 'info');
                  }}
                  onScanFolder={(id) => void handleScanFolder(id)}
                  onScanNow={() => void handleScanNow()}
                  onChooseLyricsFolder={() => void handleChooseLyricsFolder()}
                  onSetLyricsFolderPath={handleSetLyricsFolderPath}
                  onSyncLyricsFolder={() => {
                    if (isDesktopApp && desktopLyricsFolder) {
                      void handleSyncDesktopLyricsFolder(desktopLyricsFolder);
                    } else if (lyricsFolderHandle) {
                      void handleSyncLyricsFolderWithHandle(
                        lyricsFolderHandle,
                        settings.lyricsFolderName || lyricsFolderHandle.name
                      );
                    } else {
                      lyricsFolderInputRef.current?.click();
                    }
                  }}
                  onOpenLyricsFolder={() => {
                    if (!isDesktopApp) return;
                    void fetch('/api/desktop/open-folder', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        purpose: 'lyrics',
                        path: desktopLyricsFolder?.path || settings.lyricsFolderPath,
                      }),
                    })
                      .then(async (res) => {
                        if (!res.ok) {
                          const data = (await res.json().catch(() => null)) as { error?: string } | null;
                          notify(data?.error || 'Could not open lyrics folder in Explorer.', 'error');
                        }
                      })
                      .catch(() => {
                        notify('Could not open lyrics folder in Explorer.', 'error');
                      });
                  }}
                  onDisconnectLyricsFolder={() => void handleDisconnectLyricsFolder()}
                  onSetSleepTimer={(mins) => {
                    setSleepMinutes(mins);
                    audioEngine.scheduleSleepTimer(mins, () => {
                      setSleepMinutes(null);
                      notify('Sleep timer paused playback.', 'info');
                    });
                    notify(mins ? `Sleep timer set for ${mins} minutes.` : 'Sleep timer turned off.', 'info');
                  }}
                  onClearHistory={() => {
                    setHistory([]);
                    void clearHistoryDb();
                    notify('Recently played history cleared.', 'info');
                  }}
                  onClearCache={() => {
                    void clearArtworkCache().then(() => {
                      setTracks((prev) =>
                        prev.map((t) => {
                          if (t.artworkUrl) URL.revokeObjectURL(t.artworkUrl);
                          return { ...t, artworkBlob: undefined, artworkUrl: undefined, hasArtwork: false };
                        })
                      );
                      notify('Artwork cache cleared.', 'info');
                    });
                  }}
                  onToggleNotifications={() => void handleToggleNotifications()}
                />
              ) : (
                <LibraryViews
                  view={activeView}
                  tracks={tracks}
                  playlists={playlists}
                  history={history}
                  currentTrackId={currentTrackId}
                  selectedAlbum={selectedAlbum}
                  selectedArtist={selectedArtist}
                  selectedPlaylistId={selectedPlaylistDetailId}
                  onSelectAlbum={setSelectedAlbum}
                  onSelectArtist={setSelectedArtist}
                  onSelectPlaylist={setSelectedPlaylistDetailId}
                  onPlayTrack={(t, list) => void playTrack(t, list)}
                  onShuffleTracks={(list) => {
                    if (list.length === 0) return;
                    const picked = selectSmartShuffleTrackIndex({
                      tracks: list,
                      currentIndex: -1,
                      playedIds: new Set(),
                      recentArtistKeys: recentArtistKeysRef.current,
                      settings: settings.shuffleSettings,
                    });
                    const idx = picked.index >= 0 ? picked.index : 0;
                    shufflePlayedIdsRef.current = new Set([list[idx].id]);
                    setShuffleHistory([]);
                    setShufflePlayedVersion((v) => v + 1);
                    updateSettings({ shuffle: true, repeatMode: 'off' });
                    void playTrack(list[idx], list);
                  }}
                  onToggleFavorite={handleToggleFavorite}
                  onTrackContextMenu={(e, track) => {
                    e.preventDefault();
                    setContextMenu({
                      x: Math.min(e.clientX, window.innerWidth - 220),
                      y: Math.min(e.clientY, window.innerHeight - 310),
                      track,
                    });
                  }}
                  onAddTracksToQueue={(ids) => {
                    setQueueIds((prev) => [...prev, ...ids]);
                    notify(`Added ${ids.length} ${ids.length === 1 ? 'song' : 'songs'} to queue.`, 'success');
                  }}
                  onOpenAddToPlaylist={(ids) => setAddToPlaylistTrackIds(ids)}
                  onNewPlaylist={() => setPlaylistModal({ mode: 'create' })}
                  onRenamePlaylist={(pl) => setPlaylistModal({ mode: 'rename', playlist: pl })}
                  onDeletePlaylist={handleDeletePlaylist}
                  onExportPlaylist={handleExportPlaylist}
                  onImportM3u={(file) => void handleImportM3u(file)}
                  onReorderPlaylistTracks={handleReorderPlaylistTracks}
                  onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                  onClearHistory={() => {
                    setHistory([]);
                    void clearHistoryDb();
                    notify('Recently played history cleared.', 'info');
                  }}
                  onImportFolder={handleAddFolder}
                  onImportFiles={() => fileInputRef.current?.click()}
                />
              )}
            </main>

            {activeView !== 'settings' && rightPanel && (
              <div
                className="fixed inset-0 bg-slate-950/35 z-30 lg:hidden"
                onClick={() => setRightPanel(null)}
                aria-hidden="true"
              />
            )}

            {activeView !== 'settings' && rightPanel === 'lyrics' && (
              <LyricsPanel
                track={currentTrack}
                lyricDoc={currentTrack ? lyricsMap[currentTrack.id] || null : null}
                currentTime={currentTime}
                fontSize={settings.lyricsFontSize}
                onClose={() => setRightPanel(null)}
                onSeek={(sec) => audioEngine.seek(sec)}
                onSaveLyrics={handleSaveLyrics}
                onImportLrcFile={handleImportLrcFile}
                onNotify={notify}
              />
            )}

            {activeView !== 'settings' && rightPanel === 'queue' && (
              <QueuePanel
                currentTrack={currentTrack}
                queueTracks={queueTracks}
                onClose={() => setRightPanel(null)}
                onPlayTrack={(track, qIdx) => {
                  setQueueIds((prev) => prev.filter((_, i) => i !== qIdx));
                  void playTrack(track);
                }}
                onRemoveFromQueue={(qIdx) =>
                  setQueueIds((prev) => prev.filter((_, i) => i !== qIdx))
                }
                onClearQueue={() => setQueueIds([])}
                onReorderQueue={(fromIdx, toIdx) =>
                  setQueueIds((prev) => reorderList(prev, fromIdx, toIdx))
                }
              />
            )}
          </div>
        </div>
      </div>

      {/* Drag-and-drop overlay (outside zoomed shell so fixed viewport coordinates stay exact) */}
      {dragHover && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm pointer-events-none"
            style={{ background: 'var(--accent-soft)' }}
          >
            <div className="px-8 py-6 rounded-3xl bg-[var(--bg-surface-strong)] border-2 border-dashed border-[var(--accent-primary)] shadow-2xl text-center">
              <p className="text-[16px] font-bold text-[var(--text-primary)]">Drop audio files, folders, or .LRC lyrics</p>
              <p className="text-[12.5px] text-[var(--text-secondary)] mt-1">
                Scans nested folders automatically · MP3, FLAC, WAV, OGG, OPUS, M4A, AAC, and lyrics supported
              </p>
            </div>
          </div>
        )}

        {/* Track Context Menu */}
        {contextMenu && (
          <div
            className="fixed z-50 w-52 rounded-2xl p-1.5 bg-[var(--bg-surface-strong)] backdrop-blur-2xl border border-[var(--border-subtle)] shadow-2xl text-[12.5px]"
            style={{ top: contextMenu.y, left: contextMenu.x }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                void playTrack(contextMenu.track);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[var(--text-primary)]"
            >
              <Play size={13} /> <span>Play now</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setQueueIds((prev) => [contextMenu.track.id, ...prev]);
                notify(`Queued "${contextMenu.track.title}" next.`, 'success');
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[var(--text-primary)]"
            >
              <SkipForward size={13} /> <span>Play next</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setQueueIds((prev) => [...prev, contextMenu.track.id]);
                notify(`Added "${contextMenu.track.title}" to queue.`, 'success');
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[var(--text-primary)]"
            >
              <ListEnd size={13} /> <span>Add to queue</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAddToPlaylistTrackIds([contextMenu.track.id]);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[var(--text-primary)]"
            >
              <ListPlus size={13} /> <span>Add to playlist</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleToggleFavorite(contextMenu.track.id);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[var(--text-primary)]"
            >
              <Heart size={13} /> <span>{contextMenu.track.favorite ? 'Remove favorite' : 'Add to favorites'}</span>
            </button>
            <div className="my-1 h-px bg-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => {
                setSelectedAlbum(contextMenu.track.album);
                setActiveView('albums');
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[var(--text-primary)]"
            >
              <Disc3 size={13} /> <span>View album</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedArtist(contextMenu.track.artist);
                setActiveView('artists');
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[var(--text-primary)]"
            >
              <UserRound size={13} /> <span>View artist</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMetadataTrack(contextMenu.track);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left text-[var(--text-primary)]"
            >
              <Info size={13} /> <span>Edit metadata</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleRemoveTrackFromLibrary(contextMenu.track);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-rose-500/10 text-left text-rose-500"
            >
              <Trash2 size={13} /> <span>Remove from library</span>
            </button>
            {isDesktopApp && contextMenu.track.desktopMediaId && (
              <button
                type="button"
                onClick={() => {
                  handleDeleteTrackFileFromDisk(contextMenu.track);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-rose-500/15 text-left text-rose-500 font-semibold"
              >
                <Trash2 size={13} /> <span>Delete file (Trash)</span>
              </button>
            )}
          </div>
        )}

        {/* Modals */}
        {playlistModal && (
          <PlaylistModal
            mode={playlistModal.mode}
            initialName={playlistModal.mode === 'rename' ? playlistModal.playlist.name : ''}
            initialDescription={
              playlistModal.mode === 'rename' ? playlistModal.playlist.description || '' : ''
            }
            onSave={handleCreateOrRenamePlaylist}
            onClose={() => setPlaylistModal(null)}
          />
        )}

        {metadataTrack && (
          <MetadataModal
            track={metadataTrack}
            onSave={(patch) => {
              const updated: Track = { ...metadataTrack, ...patch };
              setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
              void saveTrackMetadataOnly(updated);
              setMetadataTrack(null);
              notify('Song metadata updated.', 'success');
            }}
            onClose={() => setMetadataTrack(null)}
          />
        )}

        {addToPlaylistTrackIds && (
          <AddToPlaylistModal
            playlists={playlists}
            trackCount={addToPlaylistTrackIds.length}
            onSelect={(plId) => handleAddTracksToPlaylist(plId, addToPlaylistTrackIds)}
            onCreateNew={() => setPlaylistModal({ mode: 'create' })}
            onClose={() => setAddToPlaylistTrackIds(null)}
          />
        )}

        {confirmState && (
          <ConfirmModal
            title={confirmState.title}
            message={confirmState.message}
            confirmLabel={confirmState.confirmLabel}
            destructive={confirmState.destructive}
            onConfirm={confirmState.onConfirm}
            onClose={() => setConfirmState(null)}
          />
        )}

        {/* Toast stack */}
        <div
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`max-w-[min(92vw,520px)] px-4 py-2.5 rounded-2xl text-center text-[12.5px] leading-snug font-semibold shadow-lg backdrop-blur-xl border ${
                toast.tone === 'error'
                  ? 'bg-rose-500/95 text-white border-rose-400/50'
                  : toast.tone === 'success'
                    ? 'bg-[var(--bg-surface-strong)] text-[var(--text-primary)] border-[var(--accent-border)]'
                    : 'bg-[var(--bg-surface-strong)] text-[var(--text-primary)] border-[var(--border-subtle)]'
              }`}
            >
              {toast.message}
            </div>
          ))}
        </div>

      {/* Draggable Floating Mini Player Widget */}
      {windowMode === 'mini' && (
        <MiniPlayer
          track={currentTrack}
          lyricDoc={currentTrack ? lyricsMap[currentTrack.id] || null : null}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          volume={settings.volume}
          muted={settings.muted}
          shuffle={settings.shuffle}
          repeatMode={settings.repeatMode}
          theme={settings.theme}
          surfaceStyle={settings.surfaceStyle}
          cursorResponsivity={settings.cursorResponsivity}
          isDesktopWidget={isDesktopApp}
          onCompactChange={setMiniCompact}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrevTrack}
          onNext={() => handleNextTrack(false)}
          onSeek={(sec) => audioEngine.seek(sec)}
          onVolumeChange={(v) => updateSettings({ volume: v, muted: v === 0 })}
          onToggleMute={() => updateSettings({ muted: !settings.muted })}
          onToggleShuffle={handleToggleShuffle}
          onCycleRepeat={handleCycleRepeat}
          onToggleFavorite={handleToggleFavorite}
          onExpandToApp={(openLyrics) => {
            setMiniCompact(false);
            setWindowMode('normal');
            if (openLyrics) {
              setActiveView('home');
              setRightPanel('lyrics');
            }
          }}
          onMinimizeToDock={() => setWindowMode('dock')}
        />
      )}

      {/* Minimized Floating Dock Pill (when window is closed to tray/dock) */}
      {windowMode === 'dock' && (
        <MinimizedDockPill
          track={currentTrack}
          isPlaying={isPlaying}
          theme={settings.theme}
          surfaceStyle={settings.surfaceStyle}
          isDesktopWidget={isDesktopApp}
          onTogglePlay={handleTogglePlay}
          onOpenMiniPlayer={() => setWindowMode('mini')}
          onOpenFullApp={() => setWindowMode('normal')}
        />
      )}
    </div>
  );
}
