import { LyricDocument, ScanProgress, Track } from '../types/music';
import { extractMetadataFromBuffer, getId3v2TotalSize } from './audioMetadata';
import { parseLrc } from './lrcParser';
import {
  detectAudioMimeFromBytes,
  findMatchingDuplicateTrack,
  isLrcFile,
  isSupportedAudioFile,
  stripExtension,
} from './playbackLogic';

export function isImageFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp')
  );
}

const FOLDER_COVER_NAMES = new Set([
  'cover',
  'folder',
  'album',
  'albumart',
  'albumartsmall',
  'front',
  'artwork',
]);

function getDirPath(relPath: string): string {
  const norm = relPath.replace(/\\/g, '/');
  const slash = norm.lastIndexOf('/');
  return slash >= 0 ? norm.slice(0, slash).toLowerCase() : '';
}

export interface DiscoveredFile {
  file: File;
  relativePath: string;
}

export interface ScanResult {
  newTracks: Track[];
  updatedTracks: Track[];
  matchedLyrics: LyricDocument[];
  missingTrackIds: string[];
  skippedDuplicates: number;
}

function readAudioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const probe = new Audio();
    probe.preload = 'metadata';
    const done = (val: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    };
    const timer = window.setTimeout(() => done(0), 2500);
    probe.addEventListener('loadedmetadata', () => {
      window.clearTimeout(timer);
      done(probe.duration);
    });
    probe.addEventListener('error', () => {
      window.clearTimeout(timer);
      done(0);
    });
    probe.src = url;
  });
}

function makeTrackId(): string {
  return `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Ensures read permission on a persisted FileSystemDirectoryHandle before scanning.
 */
export async function ensureDirectoryReadPermission(
  handle: FileSystemDirectoryHandle,
  requestIfNeeded = true
): Promise<boolean> {
  const permHandle = handle as unknown as {
    queryPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
    requestPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
  };
  try {
    if (typeof permHandle.queryPermission === 'function') {
      const state = await permHandle.queryPermission({ mode: 'read' });
      if (state === 'granted') return true;
      if (!requestIfNeeded) return false;
      if (typeof permHandle.requestPermission === 'function') {
        const requested = await permHandle.requestPermission({ mode: 'read' });
        return requested === 'granted';
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function collectFilesFromDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  prefix = '',
  onFound?: (count: number, latestPath: string) => void,
  counter?: { count: number }
): Promise<DiscoveredFile[]> {
  const results: DiscoveredFile[] = [];
  const state = counter || { count: 0 };
  const iter = (handle as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();
  for await (const entry of iter) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'file') {
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        if (isSupportedAudioFile(file.name, file.type) || isLrcFile(file.name) || isImageFile(file.name)) {
          results.push({ file, relativePath: rel });
          if (isSupportedAudioFile(file.name, file.type)) {
            state.count += 1;
            onFound?.(state.count, rel);
          }
        }
      } catch {
        // Skip unreadable files gracefully
      }
    } else if (entry.kind === 'directory') {
      try {
        const nested = await collectFilesFromDirectoryHandle(
          entry as FileSystemDirectoryHandle,
          rel,
          onFound,
          state
        );
        results.push(...nested);
      } catch {
        // Skip inaccessible subdirectories
      }
    }
  }
  return results;
}

export function collectFilesFromFileList(files: FileList | File[]): DiscoveredFile[] {
  const results: DiscoveredFile[] = [];
  for (const file of Array.from(files)) {
    if (isSupportedAudioFile(file.name, file.type) || isLrcFile(file.name) || isImageFile(file.name)) {
      const webkitRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      results.push({
        file,
        relativePath: (webkitRel || file.name).replace(/\\/g, '/'),
      });
    }
  }
  return results;
}

// Type guard for Chromium/WebKit FileSystemEntry API used in drag-and-drop folder traversal
interface WebKitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebKitEntry[]) => void, err?: (e: unknown) => void) => void;
  };
}

function readAllDirectoryEntries(reader: NonNullable<WebKitEntry['createReader']> extends () => infer R ? R : never): Promise<WebKitEntry[]> {
  return new Promise((resolve) => {
    const collected: WebKitEntry[] = [];
    const readBatch = () => {
      reader.readEntries(
        (entries) => {
          if (!entries.length) {
            resolve(collected);
          } else {
            collected.push(...entries);
            readBatch();
          }
        },
        () => resolve(collected)
      );
    };
    readBatch();
  });
}

async function traverseWebKitEntry(
  entry: WebKitEntry,
  prefix = '',
  onFound?: (count: number, latestPath: string) => void,
  counter?: { count: number }
): Promise<DiscoveredFile[]> {
  const state = counter || { count: 0 };
  const rel = prefix ? `${prefix}/${entry.name}` : entry.name;

  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (file) => {
          if (isSupportedAudioFile(file.name, file.type) || isLrcFile(file.name) || isImageFile(file.name)) {
            if (isSupportedAudioFile(file.name, file.type)) {
              state.count += 1;
              onFound?.(state.count, rel);
            }
            resolve([{ file, relativePath: rel }]);
          } else {
            resolve([]);
          }
        },
        () => resolve([])
      );
    });
  }

  if (entry.isDirectory && entry.createReader) {
    const entries = await readAllDirectoryEntries(entry.createReader());
    const nested: DiscoveredFile[] = [];
    for (const child of entries) {
      const childFiles = await traverseWebKitEntry(child, rel, onFound, state);
      nested.push(...childFiles);
    }
    return nested;
  }

  return [];
}

/**
 * Recursively collects all supported audio, .LRC, and cover image files from a drag-and-drop DataTransfer,
 * including entire nested folder trees dragged from the OS file explorer.
 */
export async function collectFilesFromDataTransfer(
  dataTransfer: DataTransfer,
  onFound?: (count: number, latestPath: string) => void
): Promise<{ files: DiscoveredFile[]; rootFolderName?: string }> {
  const items = Array.from(dataTransfer.items || []);
  const entries: WebKitEntry[] = [];
  for (const item of items) {
    const getter = (item as DataTransferItem & { webkitGetAsEntry?: () => WebKitEntry | null })
      .webkitGetAsEntry;
    if (typeof getter === 'function') {
      const entry = getter.call(item);
      if (entry) entries.push(entry);
    }
  }

  if (entries.length === 0) {
    return { files: collectFilesFromFileList(dataTransfer.files) };
  }

  const counter = { count: 0 };
  const collected: DiscoveredFile[] = [];
  let rootFolderName: string | undefined;

  for (const entry of entries) {
    if (entry.isDirectory && !rootFolderName) {
      rootFolderName = entry.name;
    }
    const found = await traverseWebKitEntry(entry, '', onFound, counter);
    collected.push(...found);
  }

  return { files: collected, rootFolderName };
}

async function readMetadataHeaderBuffer(file: File): Promise<ArrayBuffer> {
  const MAX_TAG_READ = 8 * 1024 * 1024; // 8 MB safety ceiling for large embedded covers
  const initialSize = Math.min(file.size, 524288);
  const firstSlice = await file.slice(0, initialSize).arrayBuffer();
  const firstBytes = new Uint8Array(firstSlice);

  const id3Size = getId3v2TotalSize(firstBytes);
  if (id3Size > initialSize && id3Size <= MAX_TAG_READ) {
    return file.slice(0, Math.min(file.size, id3Size)).arrayBuffer();
  }

  const isFlac =
    firstBytes.length >= 4 &&
    firstBytes[0] === 0x66 &&
    firstBytes[1] === 0x4c &&
    firstBytes[2] === 0x61 &&
    firstBytes[3] === 0x43;
  const isMp4 =
    firstBytes.length >= 12 &&
    String.fromCharCode(firstBytes[4], firstBytes[5], firstBytes[6], firstBytes[7]) === 'ftyp';

  if ((isFlac || isMp4) && file.size > initialSize) {
    return file.slice(0, Math.min(file.size, 4 * 1024 * 1024)).arrayBuffer();
  }

  return firstSlice;
}

export async function scanDiscoveredFiles(params: {
  files: DiscoveredFile[];
  existingTracks: Track[];
  existingLyrics: Record<string, LyricDocument>;
  folderId?: string;
  markMissingForFolder?: boolean;
  autoMatchLrc: boolean;
  onProgress?: (progress: ScanProgress) => void;
}): Promise<ScanResult> {
  const {
    files,
    existingTracks,
    existingLyrics,
    folderId,
    markMissingForFolder = false,
    autoMatchLrc,
    onProgress,
  } = params;

  const audioFiles = files.filter((f) => isSupportedAudioFile(f.file.name, f.file.type));
  const lrcFiles = files.filter((f) => isLrcFile(f.file.name));
  const imageFiles = files.filter((f) => isImageFile(f.file.name));

  // Index LRC files by lowercase base name & directory-stripped base name
  const lrcMap = new Map<string, DiscoveredFile>();
  for (const lrc of lrcFiles) {
    const baseKey = stripExtension(lrc.file.name).toLowerCase().trim();
    const relKey = stripExtension(lrc.relativePath).toLowerCase().trim();
    lrcMap.set(relKey, lrc);
    if (!lrcMap.has(baseKey)) lrcMap.set(baseKey, lrc);
  }

  // Index sidecar album cover images by exact track name and by folder cover name (cover.jpg, folder.jpg, etc.)
  const imageByRelBase = new Map<string, DiscoveredFile>();
  const imageByFolder = new Map<string, DiscoveredFile>();
  for (const img of imageFiles) {
    const relBase = stripExtension(img.relativePath).toLowerCase().trim();
    const nameBase = stripExtension(img.file.name).toLowerCase().trim();
    const dir = getDirPath(img.relativePath);
    imageByRelBase.set(relBase, img);
    if (FOLDER_COVER_NAMES.has(nameBase) && !imageByFolder.has(dir)) {
      imageByFolder.set(dir, img);
    } else if (!imageByFolder.has(dir) && imageFiles.length === 1) {
      imageByFolder.set(dir, img);
    }
  }

  const existingByPath = new Map<string, Track>();
  const existingIdSet = new Set<string>();
  for (const t of existingTracks) {
    existingIdSet.add(t.id);
    if (t.relativePath) existingByPath.set(`${t.folderId || ''}::${t.relativePath.replace(/\\/g, '/').toLowerCase()}`, t);
  }

  const newTracks: Track[] = [];
  const updatedById = new Map<string, Track>();
  const matchedLyrics: LyricDocument[] = [];
  const seenExistingIds = new Set<string>();
  let skippedDuplicates = 0;

  for (let i = 0; i < audioFiles.length; i++) {
    const { file, relativePath } = audioFiles[i];
    onProgress?.({
      active: true,
      currentFile: file.name,
      scanned: i + 1,
      total: audioFiles.length,
      discovered: newTracks.length,
      updated: updatedById.size,
      skippedDuplicates,
      missingFound: 0,
    });

    const pathKey = `${folderId || ''}::${relativePath.replace(/\\/g, '/').toLowerCase()}`;
    const existingByRel = existingByPath.get(pathKey);

    if (existingByRel) {
      seenExistingIds.add(existingByRel.id);
      const current = updatedById.get(existingByRel.id) ?? existingByRel;
      if (current.missing) {
        let revivedMime = current.mimeType;
        try {
          const head = new Uint8Array(await file.slice(0, 128).arrayBuffer());
          revivedMime = detectAudioMimeFromBytes(head, file.name, file.type);
        } catch {
          // Keep existing mime on slice error
        }
        const revivedBlob = file.type === revivedMime ? file : new Blob([file], { type: revivedMime });
        const revived: Track = {
          ...current,
          missing: false,
          mimeType: revivedMime,
          fileBlob: revivedBlob,
          audioUrl: URL.createObjectURL(revivedBlob),
        };
        updatedById.set(revived.id, revived);
      }
      if (autoMatchLrc) {
        const lrcDoc = await tryMatchLrc(current.id, relativePath, file.name, lrcMap, existingLyrics, current.title);
        if (lrcDoc) matchedLyrics.push(lrcDoc);
      }
      continue;
    }

    let headerBuffer: ArrayBuffer;
    try {
      headerBuffer = await readMetadataHeaderBuffer(file);
    } catch {
      headerBuffer = new ArrayBuffer(0);
    }

    const meta = extractMetadataFromBuffer(headerBuffer, file.name);
    const duration = await readAudioDuration(file);
    const duplicateMatch = findMatchingDuplicateTrack(
      [...existingTracks, ...newTracks],
      {
        title: meta.title,
        artist: meta.artist,
        duration,
        fileSize: file.size,
        fileName: file.name,
        relativePath,
        folderId,
      }
    );

    if (duplicateMatch) {
      skippedDuplicates++;
      if (existingIdSet.has(duplicateMatch.id)) {
        seenExistingIds.add(duplicateMatch.id);
        const current = updatedById.get(duplicateMatch.id) ?? duplicateMatch;
        let nextTrack = current;
        let changed = false;

        if (current.missing || (!current.fileBlob && !current.audioUrl)) {
          const headBytes = new Uint8Array(headerBuffer, 0, Math.min(128, headerBuffer.byteLength));
          const revivedMime = detectAudioMimeFromBytes(headBytes, file.name, file.type);
          const revivedBlob = file.type === revivedMime ? file : new Blob([file], { type: revivedMime });
          nextTrack = {
            ...nextTrack,
            missing: false,
            mimeType: revivedMime,
            fileBlob: revivedBlob,
            audioUrl: URL.createObjectURL(revivedBlob),
          };
          changed = true;
        }
        if (!current.folderId && folderId) {
          nextTrack = {
            ...nextTrack,
            folderId,
            relativePath,
          };
          changed = true;
        }
        if (current.duration <= 0 && duration > 0) {
          nextTrack = {
            ...nextTrack,
            duration,
          };
          changed = true;
        }
        if (!current.hasArtwork) {
          if (meta.artworkBytes && meta.artworkBytes.byteLength > 0) {
            const safeBytes = new Uint8Array(meta.artworkBytes.byteLength);
            safeBytes.set(meta.artworkBytes);
            const artMime = meta.artworkMime || 'image/jpeg';
            const artBlob = new Blob([safeBytes], { type: artMime });
            nextTrack = {
              ...nextTrack,
              hasArtwork: true,
              artworkMime: artMime,
              artworkBlob: artBlob,
              artworkUrl: URL.createObjectURL(artBlob),
            };
            changed = true;
          } else {
            const relBase = stripExtension(relativePath).toLowerCase().trim();
            const dir = getDirPath(relativePath);
            const sidecar = imageByRelBase.get(relBase) || imageByFolder.get(dir);
            if (sidecar) {
              nextTrack = {
                ...nextTrack,
                hasArtwork: true,
                artworkMime: sidecar.file.type || 'image/jpeg',
                artworkBlob: sidecar.file,
                artworkUrl: URL.createObjectURL(sidecar.file),
              };
              changed = true;
            }
          }
        }

        if (changed) {
          updatedById.set(nextTrack.id, nextTrack);
        }
        if (autoMatchLrc) {
          const lrcDoc = await tryMatchLrc(nextTrack.id, relativePath, file.name, lrcMap, existingLyrics, nextTrack.title);
          if (lrcDoc) matchedLyrics.push(lrcDoc);
        }
      }
      continue;
    }

    let artworkBlob: Blob | undefined;
    let artworkMime: string | undefined;
    let artworkUrl: string | undefined;
    if (meta.artworkBytes && meta.artworkBytes.byteLength > 0) {
      const safeBytes = new Uint8Array(meta.artworkBytes.byteLength);
      safeBytes.set(meta.artworkBytes);
      artworkMime = meta.artworkMime || 'image/jpeg';
      artworkBlob = new Blob([safeBytes], { type: artworkMime });
      artworkUrl = URL.createObjectURL(artworkBlob);
    } else {
      const relBase = stripExtension(relativePath).toLowerCase().trim();
      const dir = getDirPath(relativePath);
      const sidecar = imageByRelBase.get(relBase) || imageByFolder.get(dir);
      if (sidecar) {
        artworkMime = sidecar.file.type || 'image/jpeg';
        artworkBlob = sidecar.file;
        artworkUrl = URL.createObjectURL(sidecar.file);
      }
    }

    const headBytes = new Uint8Array(headerBuffer, 0, Math.min(128, headerBuffer.byteLength));
    const normalizedMime = detectAudioMimeFromBytes(headBytes, file.name, file.type);
    const audioBlob = file.type === normalizedMime ? file : new Blob([file], { type: normalizedMime });

    const track: Track = {
      id: makeTrackId(),
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      year: meta.year,
      trackNumber: meta.trackNumber,
      genre: meta.genre,
      duration,
      fileName: file.name,
      relativePath,
      folderId,
      fileSize: file.size,
      mimeType: normalizedMime,
      lastModified: file.lastModified || Date.now(),
      dateAdded: Date.now(),
      playCount: 0,
      favorite: false,
      missing: false,
      hasArtwork: Boolean(artworkBlob),
      artworkMime,
      fileBlob: audioBlob,
      artworkBlob,
      audioUrl: URL.createObjectURL(audioBlob),
      artworkUrl,
    };

    newTracks.push(track);

    if (autoMatchLrc) {
      const lrcDoc = await tryMatchLrc(track.id, relativePath, file.name, lrcMap, existingLyrics, meta.title);
      if (lrcDoc) {
        matchedLyrics.push(lrcDoc);
      } else if (meta.lyrics && !existingLyrics[track.id]?.isManual) {
        const parsed = parseLrc(meta.lyrics);
        if (parsed.lines.length > 0) {
          matchedLyrics.push({
            trackId: track.id,
            rawText: meta.lyrics,
            lines: parsed.lines,
            isSynced: parsed.isSynced,
            isManual: false,
            offsetMs: parsed.offsetMs,
            sourceName: 'Embedded lyrics',
            updatedAt: Date.now(),
          });
        }
      }
    } else if (meta.lyrics && !existingLyrics[track.id]?.isManual) {
      const parsed = parseLrc(meta.lyrics);
      if (parsed.lines.length > 0) {
        matchedLyrics.push({
          trackId: track.id,
          rawText: meta.lyrics,
          lines: parsed.lines,
          isSynced: parsed.isSynced,
          isManual: false,
          offsetMs: parsed.offsetMs,
          sourceName: 'Embedded lyrics',
          updatedAt: Date.now(),
        });
      }
    }
  }

  const missingTrackIds: string[] = [];
  if (markMissingForFolder && folderId) {
    for (const existing of existingTracks) {
      if (existing.folderId === folderId && !seenExistingIds.has(existing.id)) {
        missingTrackIds.push(existing.id);
      }
    }
  }

  return {
    newTracks,
    updatedTracks: Array.from(updatedById.values()),
    matchedLyrics,
    missingTrackIds,
    skippedDuplicates,
  };
}

async function tryMatchLrc(
  trackId: string,
  relativePath: string,
  fileName: string,
  lrcMap: Map<string, DiscoveredFile>,
  existingLyrics: Record<string, LyricDocument>,
  title?: string
): Promise<LyricDocument | null> {
  if (existingLyrics[trackId]?.isManual) return null;
  const relKey = stripExtension(relativePath).toLowerCase().trim();
  const baseKey = stripExtension(fileName).toLowerCase().trim();
  const titleKey = (title || '').toLowerCase().trim();
  const found = lrcMap.get(relKey) || lrcMap.get(baseKey) || (titleKey ? lrcMap.get(titleKey) : undefined);
  if (!found) return null;

  try {
    const rawText = await found.file.text();
    const parsed = parseLrc(rawText);
    if (parsed.lines.length === 0) return null;
    return {
      trackId,
      rawText,
      lines: parsed.lines,
      isSynced: parsed.isSynced,
      isManual: false,
      offsetMs: parsed.offsetMs,
      sourceName: found.file.name,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export interface DesktopFolderInfo {
  id: string;
  name: string;
  path: string;
}

export interface DesktopFolderEntry {
  id: string;
  name: string;
  relativePath: string;
  size: number;
  lastModified: number;
  mimeType: string;
  kind: 'audio' | 'lrc' | 'image';
}

async function fetchDesktopHeaderBuffer(entry: DesktopFolderEntry): Promise<ArrayBuffer> {
  const url = `/api/desktop/media/${encodeURIComponent(entry.id)}`;
  const initialEnd = Math.min(Math.max(0, entry.size - 1), 524287);
  try {
    const res = await fetch(url, {
      headers: entry.size > 0 ? { Range: `bytes=0-${initialEnd}` } : undefined,
      cache: 'no-store',
    });
    if (!res.ok) return new ArrayBuffer(0);
    const firstSlice = await res.arrayBuffer();
    const firstBytes = new Uint8Array(firstSlice);

    const MAX_TAG_READ = 4 * 1024 * 1024;
    const id3Size = getId3v2TotalSize(firstBytes);
    if (id3Size > firstSlice.byteLength && id3Size <= MAX_TAG_READ && entry.size > firstSlice.byteLength) {
      const end = Math.min(entry.size - 1, id3Size - 1);
      const extRes = await fetch(url, {
        headers: { Range: `bytes=0-${end}` },
        cache: 'no-store',
      });
      if (extRes.ok) return extRes.arrayBuffer();
    }

    const isFlac =
      firstBytes.length >= 4 &&
      firstBytes[0] === 0x66 &&
      firstBytes[1] === 0x4c &&
      firstBytes[2] === 0x61 &&
      firstBytes[3] === 0x43;
    const isMp4 =
      firstBytes.length >= 12 &&
      String.fromCharCode(firstBytes[4], firstBytes[5], firstBytes[6], firstBytes[7]) === 'ftyp';
    if ((isFlac || isMp4) && entry.size > firstSlice.byteLength) {
      const end = Math.min(entry.size - 1, MAX_TAG_READ - 1);
      const extRes = await fetch(url, {
        headers: { Range: `bytes=0-${end}` },
        cache: 'no-store',
      });
      if (extRes.ok) return extRes.arrayBuffer();
    }

    return firstSlice;
  } catch {
    return new ArrayBuffer(0);
  }
}

function readAudioDurationFromUrl(url: string): Promise<number> {
  return new Promise((resolve) => {
    const probe = new Audio();
    probe.preload = 'metadata';
    const done = (val: number) => {
      probe.removeAttribute('src');
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    };
    const timer = window.setTimeout(() => done(0), 2200);
    probe.addEventListener('loadedmetadata', () => {
      window.clearTimeout(timer);
      done(probe.duration);
    });
    probe.addEventListener('error', () => {
      window.clearTimeout(timer);
      done(0);
    });
    probe.src = url;
  });
}

async function tryMatchDesktopLrc(
  trackId: string,
  relativePath: string,
  fileName: string,
  lrcMap: Map<string, DesktopFolderEntry>,
  existingLyrics: Record<string, LyricDocument>,
  title?: string
): Promise<LyricDocument | null> {
  if (existingLyrics[trackId]?.isManual) return null;
  const relKey = stripExtension(relativePath).toLowerCase().trim();
  const baseKey = stripExtension(fileName).toLowerCase().trim();
  const titleKey = (title || '').toLowerCase().trim();
  const found =
    lrcMap.get(relKey) || lrcMap.get(baseKey) || (titleKey ? lrcMap.get(titleKey) : undefined);
  if (!found) return null;

  try {
    const res = await fetch(`/api/desktop/media/${encodeURIComponent(found.id)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const rawText = await res.text();
    const parsed = parseLrc(rawText);
    if (parsed.lines.length === 0) return null;
    return {
      trackId,
      rawText,
      lines: parsed.lines,
      isSynced: parsed.isSynced,
      isManual: false,
      offsetMs: parsed.offsetMs,
      sourceName: found.name,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Scans files returned by the native Ubuntu desktop recursive folder scanner.
 * Streams audio directly from disk via /api/desktop/media/<id> (no huge blobs duplicated in IndexedDB).
 */
export async function scanDesktopFolderEntries(params: {
  entries: DesktopFolderEntry[];
  existingTracks: Track[];
  existingLyrics: Record<string, LyricDocument>;
  folderId: string;
  autoMatchLrc: boolean;
  onProgress?: (progress: ScanProgress) => void;
}): Promise<ScanResult> {
  const { entries, existingTracks, existingLyrics, folderId, autoMatchLrc, onProgress } = params;

  const audioEntries = entries.filter((e) => e.kind === 'audio');
  const lrcEntries = entries.filter((e) => e.kind === 'lrc');
  const imageEntries = entries.filter((e) => e.kind === 'image');

  const lrcMap = new Map<string, DesktopFolderEntry>();
  for (const lrc of lrcEntries) {
    const baseKey = stripExtension(lrc.name).toLowerCase().trim();
    const relKey = stripExtension(lrc.relativePath).toLowerCase().trim();
    lrcMap.set(relKey, lrc);
    if (!lrcMap.has(baseKey)) lrcMap.set(baseKey, lrc);
  }

  const imageByRelBase = new Map<string, DesktopFolderEntry>();
  const imageByFolder = new Map<string, DesktopFolderEntry>();
  for (const img of imageEntries) {
    const relBase = stripExtension(img.relativePath).toLowerCase().trim();
    const nameBase = stripExtension(img.name).toLowerCase().trim();
    const dir = getDirPath(img.relativePath);
    imageByRelBase.set(relBase, img);
    if (FOLDER_COVER_NAMES.has(nameBase) && !imageByFolder.has(dir)) {
      imageByFolder.set(dir, img);
    }
  }

  const existingByPath = new Map<string, Track>();
  const existingIdSet = new Set<string>();
  for (const t of existingTracks) {
    existingIdSet.add(t.id);
    if (t.relativePath) {
      existingByPath.set(`${t.folderId || ''}::${t.relativePath.replace(/\\/g, '/').toLowerCase()}`, t);
    }
  }

  const newTracks: Track[] = [];
  const updatedById = new Map<string, Track>();
  const matchedLyrics: LyricDocument[] = [];
  const seenExistingIds = new Set<string>();
  let skippedDuplicates = 0;

  for (let i = 0; i < audioEntries.length; i++) {
    const entry = audioEntries[i];
    const mediaUrl = `/api/desktop/media/${encodeURIComponent(entry.id)}`;

    onProgress?.({
      active: true,
      currentFile: entry.relativePath || entry.name,
      scanned: i + 1,
      total: audioEntries.length,
      discovered: newTracks.length,
      updated: updatedById.size,
      skippedDuplicates,
      missingFound: 0,
    });

    const pathKey = `${folderId}::${entry.relativePath.replace(/\\/g, '/').toLowerCase()}`;
    const existingByRel = existingByPath.get(pathKey);
    if (existingByRel) {
      seenExistingIds.add(existingByRel.id);
      const current = updatedById.get(existingByRel.id) ?? existingByRel;
      if (current.missing || current.desktopMediaId !== entry.id || !current.audioUrl) {
        updatedById.set(current.id, {
          ...current,
          missing: false,
          desktopMediaId: entry.id,
          audioUrl: mediaUrl,
        });
      }
      if (autoMatchLrc) {
        const lrcDoc = await tryMatchDesktopLrc(
          current.id,
          entry.relativePath,
          entry.name,
          lrcMap,
          existingLyrics,
          current.title
        );
        if (lrcDoc) matchedLyrics.push(lrcDoc);
      }
      continue;
    }

    const headerBuffer = await fetchDesktopHeaderBuffer(entry);
    const meta = extractMetadataFromBuffer(headerBuffer, entry.name);
    const duration = await readAudioDurationFromUrl(mediaUrl);

    const duplicateMatch = findMatchingDuplicateTrack(
      [...existingTracks, ...newTracks],
      {
        title: meta.title,
        artist: meta.artist,
        duration,
        fileSize: entry.size,
        fileName: entry.name,
        relativePath: entry.relativePath,
        folderId,
      }
    );

    if (duplicateMatch) {
      skippedDuplicates++;
      if (existingIdSet.has(duplicateMatch.id)) {
        seenExistingIds.add(duplicateMatch.id);
        const current = updatedById.get(duplicateMatch.id) ?? duplicateMatch;
        let nextTrack = current;
        let changed = false;

        if (current.missing || current.desktopMediaId !== entry.id || !current.audioUrl) {
          nextTrack = {
            ...nextTrack,
            missing: false,
            desktopMediaId: entry.id,
            audioUrl: mediaUrl,
          };
          changed = true;
        }
        if (!current.folderId && folderId) {
          nextTrack = {
            ...nextTrack,
            folderId,
            relativePath: entry.relativePath,
          };
          changed = true;
        }
        if (current.duration <= 0 && duration > 0) {
          nextTrack = {
            ...nextTrack,
            duration,
          };
          changed = true;
        }
        if (!current.hasArtwork) {
          if (meta.artworkBytes && meta.artworkBytes.byteLength > 0) {
            const safeBytes = new Uint8Array(meta.artworkBytes.byteLength);
            safeBytes.set(meta.artworkBytes);
            const artMime = meta.artworkMime || 'image/jpeg';
            const artBlob = new Blob([safeBytes], { type: artMime });
            nextTrack = {
              ...nextTrack,
              hasArtwork: true,
              artworkMime: artMime,
              artworkBlob: artBlob,
              artworkUrl: URL.createObjectURL(artBlob),
            };
            changed = true;
          } else {
            const relBase = stripExtension(entry.relativePath).toLowerCase().trim();
            const dir = getDirPath(entry.relativePath);
            const sidecar = imageByRelBase.get(relBase) || imageByFolder.get(dir);
            if (sidecar) {
              try {
                const imgRes = await fetch(`/api/desktop/media/${encodeURIComponent(sidecar.id)}`, {
                  cache: 'no-store',
                });
                if (imgRes.ok) {
                  const imgBlob = await imgRes.blob();
                  nextTrack = {
                    ...nextTrack,
                    hasArtwork: true,
                    artworkMime: sidecar.mimeType || imgBlob.type || 'image/jpeg',
                    artworkBlob: imgBlob,
                    artworkUrl: URL.createObjectURL(imgBlob),
                  };
                  changed = true;
                }
              } catch {
                // Ignore sidecar cover read error
              }
            }
          }
        }

        if (changed) {
          updatedById.set(nextTrack.id, nextTrack);
        }
        if (autoMatchLrc) {
          const lrcDoc = await tryMatchDesktopLrc(
            nextTrack.id,
            entry.relativePath,
            entry.name,
            lrcMap,
            existingLyrics,
            nextTrack.title
          );
          if (lrcDoc) matchedLyrics.push(lrcDoc);
        }
      }
      continue;
    }

    let artworkBlob: Blob | undefined;
    let artworkMime: string | undefined;
    let artworkUrl: string | undefined;
    if (meta.artworkBytes && meta.artworkBytes.byteLength > 0) {
      const safeBytes = new Uint8Array(meta.artworkBytes.byteLength);
      safeBytes.set(meta.artworkBytes);
      artworkMime = meta.artworkMime || 'image/jpeg';
      artworkBlob = new Blob([safeBytes], { type: artworkMime });
      artworkUrl = URL.createObjectURL(artworkBlob);
    } else {
      const relBase = stripExtension(entry.relativePath).toLowerCase().trim();
      const dir = getDirPath(entry.relativePath);
      const sidecar = imageByRelBase.get(relBase) || imageByFolder.get(dir);
      if (sidecar) {
        try {
          const imgRes = await fetch(`/api/desktop/media/${encodeURIComponent(sidecar.id)}`, {
            cache: 'no-store',
          });
          if (imgRes.ok) {
            const imgBlob = await imgRes.blob();
            artworkMime = sidecar.mimeType || imgBlob.type || 'image/jpeg';
            artworkBlob = imgBlob;
            artworkUrl = URL.createObjectURL(imgBlob);
          }
        } catch {
          // Ignore sidecar cover read error
        }
      }
    }

    const headBytes = new Uint8Array(headerBuffer, 0, Math.min(128, headerBuffer.byteLength));
    const normalizedMime = detectAudioMimeFromBytes(headBytes, entry.name, entry.mimeType);

    const track: Track = {
      id: makeTrackId(),
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      year: meta.year,
      trackNumber: meta.trackNumber,
      genre: meta.genre,
      duration,
      fileName: entry.name,
      relativePath: entry.relativePath,
      folderId,
      fileSize: entry.size,
      mimeType: normalizedMime,
      lastModified: entry.lastModified || Date.now(),
      dateAdded: Date.now(),
      playCount: 0,
      favorite: false,
      missing: false,
      hasArtwork: Boolean(artworkBlob),
      artworkMime,
      artworkBlob,
      artworkUrl,
      desktopMediaId: entry.id,
      audioUrl: mediaUrl,
    };

    newTracks.push(track);

    if (autoMatchLrc) {
      const lrcDoc = await tryMatchDesktopLrc(
        track.id,
        entry.relativePath,
        entry.name,
        lrcMap,
        existingLyrics,
        meta.title
      );
      if (lrcDoc) {
        matchedLyrics.push(lrcDoc);
      } else if (meta.lyrics && !existingLyrics[track.id]?.isManual) {
        const parsed = parseLrc(meta.lyrics);
        if (parsed.lines.length > 0) {
          matchedLyrics.push({
            trackId: track.id,
            rawText: meta.lyrics,
            lines: parsed.lines,
            isSynced: parsed.isSynced,
            isManual: false,
            offsetMs: parsed.offsetMs,
            sourceName: 'Embedded lyrics',
            updatedAt: Date.now(),
          });
        }
      }
    } else if (meta.lyrics && !existingLyrics[track.id]?.isManual) {
      const parsed = parseLrc(meta.lyrics);
      if (parsed.lines.length > 0) {
        matchedLyrics.push({
          trackId: track.id,
          rawText: meta.lyrics,
          lines: parsed.lines,
          isSynced: parsed.isSynced,
          isManual: false,
          offsetMs: parsed.offsetMs,
          sourceName: 'Embedded lyrics',
          updatedAt: Date.now(),
        });
      }
    }
  }

  const missingTrackIds: string[] = [];
  for (const existing of existingTracks) {
    if (existing.folderId === folderId && !seenExistingIds.has(existing.id)) {
      missingTrackIds.push(existing.id);
    }
  }

  return {
    newTracks,
    updatedTracks: Array.from(updatedById.values()),
    matchedLyrics,
    missingTrackIds,
    skippedDuplicates,
  };
}
