export type ThemeMode = 'light' | 'dark';

export type SurfaceStyle = 'pitch' | 'translucent' | 'liquid-glass';

export type AccentPresetId =
  | 'orange'
  | 'amber'
  | 'coral'
  | 'rose'
  | 'violet'
  | 'indigo'
  | 'blue'
  | 'teal'
  | 'emerald'
  | 'crimson'
  | 'custom';

export type RepeatMode = 'off' | 'all' | 'one';

export type PlaybackMode = 'sequential' | 'repeat-all' | 'repeat-one' | 'shuffle';

export type ShuffleMode = 'smart' | 'artist-spaced' | 'album';

export type ShuffleNoRepeatScope = 'queue' | 'library';

export interface ShuffleSettings {
  mode: ShuffleMode;
  artistSpacing: boolean;
  skipPlayAware: boolean;
  noRepeatScope: ShuffleNoRepeatScope;
  autoResetCycle: boolean;
}

export type CursorResponsivity = 'off' | 'subtle' | 'balanced' | 'high';

export type VisualizerMode = 'waveform' | 'spectrum' | 'minimal';

export type ActiveView =
  | 'home'
  | 'songs'
  | 'albums'
  | 'artists'
  | 'playlists'
  | 'favorites'
  | 'recently-played'
  | 'recently-added'
  | 'settings';

export type RightPanelMode = 'lyrics' | 'queue' | null;

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  year?: number;
  trackNumber?: number;
  genre?: string;
  duration: number; // seconds
  fileName: string;
  relativePath: string;
  folderId?: string;
  fileSize: number;
  mimeType: string;
  lastModified: number;
  dateAdded: number;
  playCount: number;
  skipCount?: number;
  finishCount?: number;
  rating?: number; // optional 1-5 user rating
  lastPlayed?: number;
  favorite: boolean;
  missing?: boolean;
  manualMetadata?: boolean;
  hasArtwork: boolean;
  artworkMime?: string;
  // Stored in IndexedDB (separate blobs or inline)
  fileBlob?: Blob;
  artworkBlob?: Blob;
  // Transient object URLs created in memory
  audioUrl?: string;
  artworkUrl?: string;
  // Transient ID when registered with the local desktop launcher server
  desktopMediaId?: string;
}

export interface MusicFolder {
  id: string;
  name: string;
  pathLabel: string;
  desktopPath?: string;
  dateAdded: number;
  lastScanned?: number;
  trackCount: number;
  missingCount: number;
  handle?: FileSystemDirectoryHandle;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  id: string;
  trackId: string;
  playedAt: number;
}

export interface LyricLine {
  id: string;
  timeMs: number | null; // null for plain/untimed text
  text: string;
}

export interface LyricDocument {
  trackId: string;
  rawText: string;
  lines: LyricLine[];
  isSynced: boolean;
  isManual: boolean; // Never overwritten by folder rescan when true
  offsetMs: number;
  sourceName?: string;
  updatedAt: number;
}

export type EqPresetId =
  | 'deepfield'
  | 'flat'
  | 'studio-vocal'
  | 'bass-boost'
  | 'acoustic-air'
  | 'late-night'
  | 'custom';

export interface AudioDspSettings {
  preset: EqPresetId;
  deepFieldEnabled: boolean;
  /** Side channel boost in dB (+2.0 to +4.5 dB recommended, default +3.2 dB) */
  sideGainDb: number;
  /** Low-end mono maker high-pass frequency on Side channel (100–120 Hz) */
  monoBassCutoffHz: number;
  /** Sub-bass low-shelf boost on Mid channel (40–80 Hz, +2.5 to +3.5 dB) */
  subBassGainDb: number;
  /** Mud cut attenuation on Master (250–350 Hz, default -2.0 dB) */
  mudCutDb: number;
  /** Spatial presence / pinna cue boost on Side channel (2.5–4.5 kHz, default +2.0 dB) */
  pinnaPresenceDb: number;
  /** Atmos air & brilliance high-shelf boost on Master (10–14 kHz, default +3.0 dB) */
  airGainDb: number;
  /** Binaural crossfeed ITD delay in milliseconds (0.25–0.6 ms, default 0.4 ms) */
  crossfeedDelayMs: number;
  /** Head-shadow low-pass filter frequency on crossfed branches (4000–6000 Hz) */
  headShadowHz: number;
  /** Crossfeed blend amount (0 to 0.35, default 0.16) */
  crossfeedMix: number;
  /** Early-reflection room wet mix (0.08 to 0.15 typical, default 0.11) */
  earlyReflectionWet: number;
  /** Early-reflection decay window in milliseconds (15–45 ms, default 32 ms) */
  earlyReflectionDecayMs: number;
  /** 5-band graphic EQ gains in dB: [60Hz, 250Hz, 1kHz, 4kHz, 12kHz] */
  eqBands: [number, number, number, number, number];
}

export type AcousticSpaceMode = 'off' | 'concert-arena' | 'cave' | 'cinema-hall';

export interface StereoWidenerSettings {
  enabled: boolean;
  /** Stereo width percentage (0% = pure mono, 100% = normal, 200% = double side) */
  widthPercent: number;
  /** Linkwitz-Riley bass mono-maker crossover frequency on Side channel (120–150 Hz) */
  bassMonoCutoffHz: number;
  /** Subtle modulated Haas micro-delay on Side channel (5–18 ms) */
  haasDelayMs: number;
  /** Side-only harmonic exciter (tanh saturation) + high-shelf air shimmer (0 to 1) */
  airShimmer: number;
  /** Dry/Wet mix (0 to 1) */
  mix: number;
}

export interface ReverseStereoSettings {
  /** Continuous pan-flip control (0.0 = Normal, 0.5 = Pure Mono, 1.0 = Full Reverse) */
  flipAmount: number;
}

export interface AcousticSpaceSettings {
  mode: AcousticSpaceMode;
  /** Wet mix amount for the active acoustic space preset (0 to 1) */
  mix: number;
}

export interface SoundEffectsSettings {
  stereoWidener: StereoWidenerSettings;
  reverseStereo: ReverseStereoSettings;
  acousticSpace: AcousticSpaceSettings;
}

export interface AppSettings {
  theme: ThemeMode;
  surfaceStyle: SurfaceStyle;
  accentColor: AccentPresetId;
  customAccentHex: string;
  adaptiveTheme: boolean;
  volume: number; // 0 to 1
  muted: boolean;
  repeatMode: RepeatMode;
  shuffle: boolean;
  shuffleSettings: ShuffleSettings;
  visualizerMode: VisualizerMode;
  cursorResponsivity: CursorResponsivity;
  playbackRate: number;
  crossfadeSeconds: number;
  gaplessPlayback: boolean;
  autoScanOnStart: boolean;
  scanIntervalMinutes: number;
  autoMatchLrc: boolean;
  lyricsFontSize: 'sm' | 'md' | 'lg';
  lyricsFolderName?: string;
  lyricsFolderPath?: string;
  audioDsp: AudioDspSettings;
  soundEffects: SoundEffectsSettings;
  notificationsEnabled: boolean;
  sidebarCollapsed: boolean;
  uiZoomMode: 'auto' | 'manual';
  uiZoomPercent: number;
  restoreLastSession: boolean;
  lastTrackId?: string;
  lastPositionSec?: number;
  activePlaylistId?: string;
  lastScanTimestamp?: number;
}

export interface ScanProgress {
  active: boolean;
  currentFile: string;
  scanned: number;
  total: number;
  discovered: number;
  updated: number;
  skippedDuplicates: number;
  missingFound: number;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}
