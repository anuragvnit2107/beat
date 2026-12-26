import { DEFAULT_AUDIO_DSP, sanitizeAudioDspSettings } from '../audio/deepFieldDsp';
import { DEFAULT_SOUND_EFFECTS, sanitizeSoundEffectsSettings } from '../audio/soundEffectsDsp';
import {
  DEFAULT_SHUFFLE_SETTINGS,
  detectAudioMimeFromBytes,
  normalizeAudioMimeType,
  sanitizeShuffleSettings,
} from '../utils/playbackLogic';
import {
  AppSettings,
  HistoryEntry,
  LyricDocument,
  MusicFolder,
  Playlist,
  Track,
} from '../types/music';

const DB_NAME = 'beats-music-library';
const DB_VERSION = 1;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  surfaceStyle: 'liquid-glass',
  accentColor: 'orange',
  customAccentHex: '#ff7a1a',
  adaptiveTheme: true,
  volume: 0.78,
  muted: false,
  repeatMode: 'off',
  shuffle: false,
  shuffleSettings: { ...DEFAULT_SHUFFLE_SETTINGS },
  visualizerMode: 'minimal',
  cursorResponsivity: 'balanced',
  playbackRate: 1,
  crossfadeSeconds: 0,
  gaplessPlayback: true,
  autoScanOnStart: false,
  scanIntervalMinutes: 15,
  autoMatchLrc: true,
  lyricsFontSize: 'md',
  audioDsp: { ...DEFAULT_AUDIO_DSP, eqBands: [...DEFAULT_AUDIO_DSP.eqBands] as [number, number, number, number, number] },
  soundEffects: sanitizeSoundEffectsSettings(DEFAULT_SOUND_EFFECTS),
  notificationsEnabled: false,
  sidebarCollapsed: false,
  uiZoomMode: 'auto',
  uiZoomPercent: 125,
  restoreLastSession: true,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tracks')) {
        db.createObjectStore('tracks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('trackFiles')) {
        db.createObjectStore('trackFiles', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('folders')) {
        db.createObjectStore('folders', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('playlists')) {
        db.createObjectStore('playlists', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('history')) {
        db.createObjectStore('history', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('lyrics')) {
        db.createObjectStore('lyrics', { keyPath: 'trackId' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open local library database'));
    };
  });
  return dbPromise;
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: string, value: T): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function deleteFromStore(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function clearStore(storeName: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

interface StoredTrackFiles {
  id: string;
  fileBlob?: Blob;
  artworkBlob?: Blob;
}

export async function loadAllTracks(): Promise<Track[]> {
  const [tracks, fileRecords] = await Promise.all([
    getAllFromStore<Track>('tracks'),
    getAllFromStore<StoredTrackFiles>('trackFiles'),
  ]);
  const filesById = new Map<string, StoredTrackFiles>();
  for (const rec of fileRecords) filesById.set(rec.id, rec);

  return Promise.all(
    tracks.map(async (track) => {
      const files = filesById.get(track.id);
      let mime = normalizeAudioMimeType(track.fileName || '', track.mimeType || files?.fileBlob?.type);
      if (files?.fileBlob && files.fileBlob.size >= 4) {
        try {
          const head = new Uint8Array(await files.fileBlob.slice(0, 128).arrayBuffer());
          mime = detectAudioMimeFromBytes(head, track.fileName || '', track.mimeType || files.fileBlob.type);
        } catch {
          // Keep extension/reported mime fallback
        }
      }
      const audioBlob = files?.fileBlob
        ? files.fileBlob.type === mime
          ? files.fileBlob
          : new Blob([files.fileBlob], { type: mime })
        : undefined;
      const desktopUrl =
        !audioBlob && track.desktopMediaId
          ? `/api/desktop/media/${encodeURIComponent(track.desktopMediaId)}`
          : undefined;
      return {
        ...track,
        mimeType: mime,
        fileBlob: audioBlob,
        artworkBlob: files?.artworkBlob,
        audioUrl: audioBlob ? URL.createObjectURL(audioBlob) : desktopUrl,
        artworkUrl: files?.artworkBlob ? URL.createObjectURL(files.artworkBlob) : undefined,
      };
    })
  );
}

export async function saveTrack(track: Track): Promise<void> {
  const { fileBlob, artworkBlob, audioUrl: _au, artworkUrl: _aw, ...metadataOnly } = track;
  await putInStore('tracks', metadataOnly);
  if (fileBlob || artworkBlob) {
    await putInStore<StoredTrackFiles>('trackFiles', {
      id: track.id,
      fileBlob,
      artworkBlob,
    });
  }
}

export async function saveTrackMetadataOnly(track: Track): Promise<void> {
  const { fileBlob: _fb, artworkBlob: _ab, audioUrl: _au, artworkUrl: _aw, ...metadataOnly } = track;
  await putInStore('tracks', metadataOnly);
}

export async function removeTrackFromDb(trackId: string): Promise<void> {
  await Promise.all([
    deleteFromStore('tracks', trackId),
    deleteFromStore('trackFiles', trackId),
  ]);
}

export async function loadAllFolders(): Promise<MusicFolder[]> {
  return getAllFromStore<MusicFolder>('folders');
}

export async function saveFolder(folder: MusicFolder): Promise<void> {
  await putInStore('folders', folder);
}

export async function deleteFolderFromDb(folderId: string): Promise<void> {
  await deleteFromStore('folders', folderId);
}

export async function loadAllPlaylists(): Promise<Playlist[]> {
  const list = await getAllFromStore<Playlist>('playlists');
  return list.sort((a, b) => a.createdAt - b.createdAt);
}

export async function savePlaylist(playlist: Playlist): Promise<void> {
  await putInStore('playlists', playlist);
}

export async function deletePlaylistFromDb(playlistId: string): Promise<void> {
  await deleteFromStore('playlists', playlistId);
}

export async function loadAllHistory(): Promise<HistoryEntry[]> {
  const list = await getAllFromStore<HistoryEntry>('history');
  return list.sort((a, b) => b.playedAt - a.playedAt);
}

export async function addHistoryEntry(entry: HistoryEntry): Promise<void> {
  await putInStore('history', entry);
}

export async function clearHistoryDb(): Promise<void> {
  await clearStore('history');
}

export async function loadAllLyrics(): Promise<Record<string, LyricDocument>> {
  const docs = await getAllFromStore<LyricDocument>('lyrics');
  const map: Record<string, LyricDocument> = {};
  for (const doc of docs) map[doc.trackId] = doc;
  return map;
}

export async function saveLyricsDoc(doc: LyricDocument): Promise<void> {
  await putInStore('lyrics', doc);
}

export async function deleteLyricsDoc(trackId: string): Promise<void> {
  await deleteFromStore('lyrics', trackId);
}

export async function loadSettings(): Promise<AppSettings> {
  const rows = await getAllFromStore<{ key: string; value: Partial<AppSettings> }>('settings');
  const row = rows.find((r) => r.key === 'app');
  if (!row) {
    return {
      ...DEFAULT_SETTINGS,
      shuffleSettings: sanitizeShuffleSettings(DEFAULT_SHUFFLE_SETTINGS),
      audioDsp: sanitizeAudioDspSettings(DEFAULT_AUDIO_DSP),
      soundEffects: sanitizeSoundEffectsSettings(DEFAULT_SOUND_EFFECTS),
    };
  }
  const merged = {
    ...DEFAULT_SETTINGS,
    ...row.value,
    shuffleSettings: sanitizeShuffleSettings(row.value?.shuffleSettings),
    audioDsp: sanitizeAudioDspSettings(row.value?.audioDsp),
    soundEffects: sanitizeSoundEffectsSettings(row.value?.soundEffects),
  };
  // Enforce strictly one playback mode at a time (shuffle excludes repeat)
  if (merged.shuffle && merged.repeatMode !== 'off') {
    merged.repeatMode = 'off';
  }
  const validCursor = ['off', 'subtle', 'balanced', 'high'] as const;
  if (!validCursor.includes(merged.cursorResponsivity)) {
    merged.cursorResponsivity = 'balanced';
  }
  return merged;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await putInStore('settings', { key: 'app', value: settings });
}

interface StoredLyricsFolderRecord {
  key: 'lyricsFolder';
  handle: FileSystemDirectoryHandle;
  name: string;
}

export async function saveLyricsFolderHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const rec: StoredLyricsFolderRecord = {
    key: 'lyricsFolder',
    handle,
    name: handle.name,
  };
  await putInStore('settings', rec);
}

export async function loadLyricsFolderHandle(): Promise<{
  handle: FileSystemDirectoryHandle;
  name: string;
} | null> {
  try {
    const rows = await getAllFromStore<{
      key: string;
      handle?: FileSystemDirectoryHandle;
      name?: string;
    }>('settings');
    const row = rows.find((r) => r.key === 'lyricsFolder');
    if (row?.handle) {
      return { handle: row.handle, name: row.name || row.handle.name };
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearLyricsFolderHandle(): Promise<void> {
  await deleteFromStore('settings', 'lyricsFolder');
}

export async function clearArtworkCache(): Promise<void> {
  const fileRecords = await getAllFromStore<StoredTrackFiles>('trackFiles');
  for (const rec of fileRecords) {
    if (rec.artworkBlob) {
      await putInStore<StoredTrackFiles>('trackFiles', {
        id: rec.id,
        fileBlob: rec.fileBlob,
        artworkBlob: undefined,
      });
    }
  }
}
