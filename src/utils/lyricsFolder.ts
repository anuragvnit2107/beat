import { LyricDocument, Track } from '../types/music';
import { parseLrc } from './lrcParser';
import { stripExtension } from './playbackLogic';

const WINDOWS_RESERVED_STEMS = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

export function sanitizeLyricsFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  if (!cleaned) return 'Untitled';
  if (WINDOWS_RESERVED_STEMS.has(cleaned.toUpperCase())) {
    return `${cleaned}_lyrics`;
  }
  return cleaned;
}

export function buildLyricsFileName(track: Pick<Track, 'title' | 'artist'>): string {
  const title = sanitizeLyricsFilename(track.title || 'Untitled');
  const artist = sanitizeLyricsFilename(track.artist || '');
  const hasRealArtist =
    artist &&
    artist.toLowerCase() !== 'unknown artist' &&
    artist.toLowerCase() !== 'untitled';
  return hasRealArtist ? `${artist} - ${title}.lrc` : `${title}.lrc`;
}

export function normalizeLyricsFolderPath(rawPath: string): string {
  let cleaned = (rawPath || '').trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned) return '';

  // Keep filesystem roots intact ("/" or "C:\")
  if (cleaned === '/' || /^[a-zA-Z]:[\\/]?$/.test(cleaned)) {
    return /^[a-zA-Z]:$/.test(cleaned) ? `${cleaned}\\` : cleaned;
  }

  return cleaned.replace(/[\\/]+$/, '');
}

export function getFolderNameFromPath(rawPath: string): string {
  const normalized = normalizeLyricsFolderPath(rawPath);
  if (!normalized) return '';
  if (normalized === '/' || /^[a-zA-Z]:\\$/.test(normalized)) {
    return normalized;
  }
  const parts = normalized.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] || normalized;
}

export function buildLyricsFolderStatusText(params: {
  connected: boolean;
  folderName?: string;
  folderPath?: string;
  matchedLyricsCount: number;
  hasDirectAccess: boolean;
}): string {
  const { connected, folderName, folderPath, matchedLyricsCount, hasDirectAccess } = params;
  if (!connected) {
    return 'Assign a folder path to store .LRC files and automatically match lyrics to your songs.';
  }
  const label = folderName || getFolderNameFromPath(folderPath || '') || 'Lyrics folder';
  if (hasDirectAccess) {
    return `Connected: ${label} · ${matchedLyricsCount} ${matchedLyricsCount === 1 ? 'song' : 'songs'} with lyrics`;
  }
  return `Destination set: ${label} · Re-select folder to sync or write .LRC files`;
}

export function normalizeLyricMatchKey(raw: string): string {
  return stripExtension(raw)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function doesLyricFileMatchTrack(
  fileName: string,
  track: Pick<Track, 'title' | 'artist' | 'fileName'>
): boolean {
  const fileKey = normalizeLyricMatchKey(fileName);
  if (!fileKey) return false;

  const trackFileKey = normalizeLyricMatchKey(track.fileName);
  const titleKey = normalizeLyricMatchKey(track.title);
  const artistTitleKey = normalizeLyricMatchKey(`${track.artist} ${track.title}`);
  const titleArtistKey = normalizeLyricMatchKey(`${track.title} ${track.artist}`);

  return (
    (trackFileKey.length > 0 && fileKey === trackFileKey) ||
    (titleKey.length > 0 && fileKey === titleKey) ||
    (artistTitleKey.length > 0 && fileKey === artistTitleKey) ||
    (titleArtistKey.length > 0 && fileKey === titleArtistKey)
  );
}

export function isLyricCandidateFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.lrc') || lower.endsWith('.txt');
}

export async function pickLyricsDirectory(): Promise<FileSystemDirectoryHandle | null> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: {
        mode?: 'read' | 'readwrite';
        id?: string;
      }) => Promise<FileSystemDirectoryHandle>;
    }
  ).showDirectoryPicker;
  if (!picker) {
    throw new Error('UNSUPPORTED_BROWSER');
  }

  try {
    return await picker({ mode: 'readwrite', id: 'beats-lyrics-folder' });
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name === 'AbortError') return null;
    if (name === 'SecurityError' || name === 'NotAllowedError') {
      throw new Error('PICKER_BLOCKED');
    }
    // Retry read-only in environments that deny write mode on the selected folder
    try {
      return await picker({ mode: 'read', id: 'beats-lyrics-folder' });
    } catch (readErr) {
      const readName = (readErr as DOMException)?.name;
      if (readName === 'AbortError') return null;
      if (readName === 'SecurityError' || readName === 'NotAllowedError') {
        throw new Error('PICKER_BLOCKED');
      }
      throw readErr;
    }
  }
}

export async function ensureLyricsFolderPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite',
  requestPrompt = true
): Promise<boolean> {
  try {
    const h = handle as unknown as {
      queryPermission?: (opts: { mode: string }) => Promise<PermissionState>;
      requestPermission?: (opts: { mode: string }) => Promise<PermissionState>;
    };
    if (!h.queryPermission) return true;
    const state = await h.queryPermission({ mode });
    if (state === 'granted') return true;
    if (!requestPrompt || !h.requestPermission) return false;
    const requested = await h.requestPermission({ mode });
    return requested === 'granted';
  } catch {
    return false;
  }
}

export type WriteLyricsResult =
  | { status: 'saved'; fileName: string }
  | { status: 'permission-denied' }
  | { status: 'failed' };

export async function writeLyricsFileToFolderWithStatus(
  handle: FileSystemDirectoryHandle,
  track: Pick<Track, 'title' | 'artist'>,
  rawText: string,
  requestPrompt = true
): Promise<WriteLyricsResult> {
  try {
    const writableOk = await ensureLyricsFolderPermission(handle, 'readwrite', requestPrompt);
    if (!writableOk) return { status: 'permission-denied' };
    const fileName = buildLyricsFileName(track);
    const fileHandle = await handle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(rawText);
    await writable.close();
    return { status: 'saved', fileName };
  } catch {
    return { status: 'failed' };
  }
}

export async function writeLyricsFileToFolder(
  handle: FileSystemDirectoryHandle,
  track: Pick<Track, 'title' | 'artist'>,
  rawText: string,
  requestPrompt = true
): Promise<string | null> {
  const result = await writeLyricsFileToFolderWithStatus(handle, track, rawText, requestPrompt);
  return result.status === 'saved' ? result.fileName : null;
}

async function listLyricFilesInFolder(
  handle: FileSystemDirectoryHandle
): Promise<Array<{ name: string; file: File }>> {
  const entries: Array<{ name: string; file: File }> = [];
  const iter = (
    handle as unknown as {
      entries?: () => AsyncIterable<[string, FileSystemHandle]>;
    }
  ).entries;
  if (!iter) return entries;

  for await (const [name, entry] of iter.call(handle)) {
    if (entry.kind === 'file' && isLyricCandidateFile(name)) {
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        entries.push({ name, file });
      } catch {
        // Skip unreadable entries
      }
    }
  }
  return entries;
}

export async function findMatchingLyricInFolder(
  handle: FileSystemDirectoryHandle,
  track: Track
): Promise<LyricDocument | null> {
  const readable = await ensureLyricsFolderPermission(handle, 'read', false);
  if (!readable) return null;

  try {
    const files = await listLyricFilesInFolder(handle);
    // Prefer .lrc over .txt when both exist
    const sorted = [...files].sort((a, b) => {
      const aLrc = a.name.toLowerCase().endsWith('.lrc') ? 0 : 1;
      const bLrc = b.name.toLowerCase().endsWith('.lrc') ? 0 : 1;
      return aLrc - bLrc;
    });

    const hit = sorted.find((entry) => doesLyricFileMatchTrack(entry.name, track));
    if (!hit) return null;

    const rawText = await hit.file.text();
    const parsed = parseLrc(rawText);
    if (parsed.lines.length === 0) return null;

    return {
      trackId: track.id,
      rawText,
      lines: parsed.lines,
      isSynced: parsed.isSynced,
      isManual: false,
      offsetMs: parsed.offsetMs,
      sourceName: hit.name,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function scanLyricsFolderForTracks(
  handle: FileSystemDirectoryHandle,
  tracks: Track[],
  existingLyrics: Record<string, LyricDocument>,
  requestPrompt = true
): Promise<LyricDocument[]> {
  const readable = await ensureLyricsFolderPermission(handle, 'read', requestPrompt);
  if (!readable) return [];

  const files = await listLyricFilesInFolder(handle);
  if (files.length === 0) return [];

  // Prefer .lrc over .txt when both match
  const sorted = [...files].sort((a, b) => {
    const aLrc = a.name.toLowerCase().endsWith('.lrc') ? 0 : 1;
    const bLrc = b.name.toLowerCase().endsWith('.lrc') ? 0 : 1;
    return aLrc - bLrc;
  });

  const matched: LyricDocument[] = [];
  for (const track of tracks) {
    if (existingLyrics[track.id]?.isManual) continue;
    const hit = sorted.find((entry) => doesLyricFileMatchTrack(entry.name, track));
    if (!hit) continue;
    try {
      const rawText = await hit.file.text();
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
      // Skip corrupt lyric file
    }
  }
  return matched;
}

export async function scanLyricsFileListForTracks(
  files: FileList | File[],
  tracks: Track[],
  existingLyrics: Record<string, LyricDocument>
): Promise<LyricDocument[]> {
  const candidates = Array.from(files).filter((file) => isLyricCandidateFile(file.name));
  if (candidates.length === 0) return [];

  // Prefer .lrc over .txt when both match
  const sorted = [...candidates].sort((a, b) => {
    const aLrc = a.name.toLowerCase().endsWith('.lrc') ? 0 : 1;
    const bLrc = b.name.toLowerCase().endsWith('.lrc') ? 0 : 1;
    return aLrc - bLrc;
  });

  const matched: LyricDocument[] = [];
  for (const track of tracks) {
    if (existingLyrics[track.id]?.isManual) continue;
    const hit = sorted.find((file) => doesLyricFileMatchTrack(file.name, track));
    if (!hit) continue;
    try {
      const rawText = await hit.text();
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
      // Skip corrupt lyric file
    }
  }
  return matched;
}
