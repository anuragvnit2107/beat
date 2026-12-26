import { HistoryEntry, Playlist, RepeatMode, Track } from '../types/music';

export const SUPPORTED_AUDIO_EXTENSIONS = [
  '.mp3',
  '.mp2',
  '.flac',
  '.wav',
  '.ogg',
  '.oga',
  '.spx',
  '.opus',
  '.aac',
  '.m4a',
  '.m4b',
  '.m4r',
  '.mp4',
  '.aiff',
  '.aif',
  '.caf',
  '.webm',
  '.weba',
  '.wma',
  '.mka',
  '.alac',
  '.ape',
  '.wv',
  '.ac3',
  '.dts',
  '.amr',
  '.3gp',
];

export function isSupportedAudioFile(fileName: string, mimeType?: string): boolean {
  const lower = fileName.toLowerCase();
  if (SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return true;
  }
  const normMime = (mimeType || '').trim().toLowerCase();
  return normMime.startsWith('audio/');
}

export function isLrcFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.lrc');
}

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.mp2': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.spx': 'audio/ogg',
  '.opus': 'audio/opus',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.m4r': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.caf': 'audio/x-caf',
  '.webm': 'audio/webm',
  '.weba': 'audio/webm',
  '.wma': 'audio/x-ms-wma',
  '.mka': 'audio/x-matroska',
  '.alac': 'audio/mp4',
  '.ape': 'audio/x-ape',
  '.wv': 'audio/x-wavpack',
  '.ac3': 'audio/ac3',
  '.dts': 'audio/vnd.dts',
  '.amr': 'audio/amr',
  '.3gp': 'audio/3gpp',
};

export function getMimeTypeForFilename(fileName: string): string {
  const lower = fileName.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot >= 0) {
    const ext = lower.slice(dot);
    if (AUDIO_MIME_BY_EXT[ext]) return AUDIO_MIME_BY_EXT[ext];
  }
  return 'audio/mpeg';
}

export function normalizeAudioMimeType(fileName: string, reportedType?: string): string {
  const raw = (reportedType || '').trim().toLowerCase();
  if (raw === 'audio/mp3' || raw === 'audio/x-mpeg' || raw === 'audio/mpeg3') return 'audio/mpeg';
  if (raw === 'audio/x-flac') return 'audio/flac';
  if (raw === 'audio/x-wav' || raw === 'audio/wave') return 'audio/wav';
  if (raw === 'audio/x-m4a' || raw === 'audio/m4a' || raw === 'audio/mp4a-latm') return 'audio/mp4';
  if (raw === 'audio/x-aac') return 'audio/aac';
  if (raw === 'audio/x-vorbis+ogg') return 'audio/ogg';
  if (raw.startsWith('audio/') && raw !== 'audio/octet-stream') return raw;
  return getMimeTypeForFilename(fileName);
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  if (start + len > bytes.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) out += String.fromCharCode(bytes[start + i]);
  return out;
}

function bytesContainAscii(bytes: Uint8Array, needle: string, maxOffset = 128): boolean {
  const end = Math.min(bytes.length - needle.length, maxOffset);
  for (let i = 0; i <= end; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (bytes[i + j] !== needle.charCodeAt(j)) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * Detects the real audio container MIME type from leading file bytes.
 * Fixes mislabeled offline downloads (e.g. an M4A/WebM/AAC stream saved as .mp3).
 */
export function detectAudioMimeFromBytes(
  bytes: Uint8Array,
  fileName: string,
  reportedType?: string
): string {
  if (bytes.length >= 4) {
    const head4 = readAscii(bytes, 0, 4);
    if (head4 === 'fLaC') return 'audio/flac';
    if (head4 === 'OggS') {
      return bytesContainAscii(bytes, 'OpusHead', 96) ? 'audio/opus' : 'audio/ogg';
    }
    if (head4 === 'RIFF' && bytes.length >= 12 && readAscii(bytes, 8, 4) === 'WAVE') {
      return 'audio/wav';
    }
    if (head4 === 'FORM' && bytes.length >= 12) {
      const formType = readAscii(bytes, 8, 4);
      if (formType === 'AIFF' || formType === 'AIFC') return 'audio/aiff';
    }
    if (bytes.length >= 8 && readAscii(bytes, 4, 4) === 'ftyp') {
      return 'audio/mp4';
    }
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      return bytesContainAscii(bytes, 'webm', 64) ? 'audio/webm' : 'audio/x-matroska';
    }
    if (
      bytes.length >= 8 &&
      bytes[0] === 0x30 &&
      bytes[1] === 0x26 &&
      bytes[2] === 0xb2 &&
      bytes[3] === 0x75 &&
      bytes[4] === 0x8e &&
      bytes[5] === 0x66 &&
      bytes[6] === 0xcf &&
      bytes[7] === 0x11
    ) {
      return 'audio/x-ms-wma';
    }
    if (head4 === 'ID3') return 'audio/mpeg';
    if (head4 === 'wvpk') return 'audio/x-wavpack';
    if (head4 === 'MAC ') return 'audio/x-ape';
    if (bytes.length >= 6 && readAscii(bytes, 0, 6) === '#!AMR\n') return 'audio/amr';
    // Raw MPEG frame sync: distinguish ADTS AAC (layer === 0b00) from MP3 (layer !== 0b00)
    if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
      const layer = (bytes[1] >> 1) & 0x03;
      if (layer === 0) return 'audio/aac';
      return 'audio/mpeg';
    }
  }
  return normalizeAudioMimeType(fileName, reportedType);
}

export function stripExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatRemainingTime(currentSec: number, durationSec: number): string {
  const rem = Math.max(0, (durationSec || 0) - (currentSec || 0));
  return `-${formatDuration(rem)}`;
}

export function formatDurationWords(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0 minutes remaining';
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 1) return 'Under 1 minute remaining';
  if (totalMinutes === 1) return '1 minute remaining';
  if (totalMinutes < 60) return `${totalMinutes} minutes remaining`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (mins === 0) return `${hours} ${hours === 1 ? 'hour' : 'hours'} remaining`;
  return `${hours}h ${mins}m remaining`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function computeDuplicateKey(params: {
  title: string;
  artist: string;
  duration: number;
  fileSize: number;
}): string {
  const norm = (s: string) => s.toLowerCase().trim().replace(/\s+/g, ' ');
  const durBucket = Math.round(params.duration || 0);
  return `${norm(params.artist)}::${norm(params.title)}::${durBucket}::${params.fileSize}`;
}

export interface DuplicateCandidate {
  id?: string;
  title: string;
  artist: string;
  duration: number;
  fileSize: number;
  fileName: string;
  relativePath?: string;
  folderId?: string;
}

function normalizeMatchText(value?: string): string {
  return (value || '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function normalizeTrackPath(value?: string): string {
  return (value || '').replace(/\\/g, '/').toLowerCase().trim().replace(/^\/+/, '');
}

function getBaseFileName(pathOrName?: string): string {
  const norm = normalizeTrackPath(pathOrName);
  if (!norm) return '';
  const slash = norm.lastIndexOf('/');
  return slash >= 0 ? norm.slice(slash + 1) : norm;
}

function isKnownArtistName(artist?: string): boolean {
  const norm = normalizeMatchText(artist);
  return norm.length > 0 && norm !== 'unknown artist' && norm !== 'unknown';
}

export function isDuplicateTrack(existing: Track, candidate: DuplicateCandidate): boolean {
  if (candidate.id && existing.id === candidate.id) return true;

  const exRel = normalizeTrackPath(existing.relativePath);
  const candRel = normalizeTrackPath(candidate.relativePath);

  // 1. Exact same folder + relative path
  if (
    exRel &&
    candRel &&
    (existing.folderId || '') === (candidate.folderId || '') &&
    exRel === candRel
  ) {
    return true;
  }

  const sameSize = existing.fileSize > 0 && candidate.fileSize > 0 && existing.fileSize === candidate.fileSize;

  // 2. Same normalized file name + exact file size
  //    Matches manual single-file import ("song.mp3") with folder scan ("Music/song.mp3"),
  //    even if tags were edited or duration probing failed on one import.
  const exFile = getBaseFileName(existing.fileName || exRel);
  const candFile = getBaseFileName(candidate.fileName || candRel);
  if (sameSize && exFile && candFile && exFile === candFile) {
    return true;
  }

  // 3. Relative path suffix match + exact file size
  if (
    sameSize &&
    exRel &&
    candRel &&
    (exRel === candRel || exRel.endsWith(`/${candRel}`) || candRel.endsWith(`/${exRel}`))
  ) {
    return true;
  }

  const exTitle = normalizeMatchText(existing.title);
  const candTitle = normalizeMatchText(candidate.title);
  const exArtist = normalizeMatchText(existing.artist);
  const candArtist = normalizeMatchText(candidate.artist);

  // 4. Same normalized artist + title + exact file size
  if (
    sameSize &&
    exTitle &&
    candTitle &&
    exTitle === candTitle &&
    exArtist &&
    candArtist &&
    exArtist === candArtist
  ) {
    return true;
  }

  // 5. Same known artist + title + duration within ±1.5s
  if (
    existing.duration > 0 &&
    candidate.duration > 0 &&
    exTitle &&
    candTitle &&
    exTitle === candTitle &&
    isKnownArtistName(existing.artist) &&
    isKnownArtistName(candidate.artist) &&
    exArtist === candArtist &&
    Math.abs(existing.duration - candidate.duration) <= 1.5
  ) {
    return true;
  }

  return false;
}

export function findMatchingDuplicateTrack(
  tracks: Track[],
  candidate: DuplicateCandidate
): Track | undefined {
  if (candidate.id) {
    const byId = tracks.find((t) => t.id === candidate.id);
    if (byId) return byId;
  }

  const candRel = normalizeTrackPath(candidate.relativePath);
  const candFolder = candidate.folderId || '';
  if (candRel) {
    const byExactPath = tracks.find(
      (t) =>
        normalizeTrackPath(t.relativePath) === candRel &&
        (t.folderId || '') === candFolder
    );
    if (byExactPath) return byExactPath;
  }

  return tracks.find((t) => isDuplicateTrack(t, candidate));
}

function scoreTrackForDedup(track: Track): number {
  let score = 0;
  if (!track.missing) score += 1000;
  if (track.folderId) score += 200;
  if (track.manualMetadata) score += 150;
  if (track.hasArtwork) score += 100;
  if (track.desktopMediaId) score += 60;
  if (track.fileBlob || track.audioUrl) score += 40;
  if (track.duration > 0) score += 30;
  if (track.favorite) score += 25;
  if (track.playCount > 0) score += Math.min(20, track.playCount);
  return score;
}

function mergeDuplicatePair(keeper: Track, loser: Track): Track {
  const preferLoserLocation = !keeper.folderId && Boolean(loser.folderId);
  return {
    ...keeper,
    missing: keeper.missing && loser.missing,
    folderId: keeper.folderId || loser.folderId,
    relativePath: preferLoserLocation
      ? loser.relativePath || keeper.relativePath
      : keeper.relativePath || loser.relativePath,
    duration: keeper.duration > 0 ? keeper.duration : loser.duration,
    favorite: keeper.favorite || loser.favorite,
    playCount: Math.max(keeper.playCount || 0, loser.playCount || 0),
    dateAdded:
      keeper.dateAdded > 0 && loser.dateAdded > 0
        ? Math.min(keeper.dateAdded, loser.dateAdded)
        : keeper.dateAdded || loser.dateAdded,
    lastPlayed: Math.max(keeper.lastPlayed || 0, loser.lastPlayed || 0) || undefined,
    hasArtwork: keeper.hasArtwork || loser.hasArtwork,
    artworkMime: keeper.artworkMime || loser.artworkMime,
    artworkBlob: keeper.artworkBlob || loser.artworkBlob,
    artworkUrl: keeper.artworkUrl || loser.artworkUrl,
    fileBlob: keeper.fileBlob || loser.fileBlob,
    audioUrl: keeper.audioUrl || loser.audioUrl,
    desktopMediaId: keeper.desktopMediaId || loser.desktopMediaId,
    album: keeper.album || loser.album,
    year: keeper.year ?? loser.year,
    trackNumber: keeper.trackNumber ?? loser.trackNumber,
    genre: keeper.genre || loser.genre,
  };
}

export interface DeduplicationResult {
  uniqueTracks: Track[];
  updatedTracks: Track[];
  removedTrackIds: string[];
  idRemap: Map<string, string>;
}

export function deduplicateTracks(tracks: Track[]): DeduplicationResult {
  const uniqueTracks: Track[] = [];
  const updatedIds = new Set<string>();
  const removedTrackIds: string[] = [];
  const idRemap = new Map<string, string>();

  for (const track of tracks) {
    const matchIndex = uniqueTracks.findIndex((existing) =>
      isDuplicateTrack(existing, {
        id: track.id,
        title: track.title,
        artist: track.artist,
        duration: track.duration,
        fileSize: track.fileSize,
        fileName: track.fileName,
        relativePath: track.relativePath,
        folderId: track.folderId,
      })
    );

    if (matchIndex === -1) {
      uniqueTracks.push(track);
      continue;
    }

    const existing = uniqueTracks[matchIndex];
    const existingScore = scoreTrackForDedup(existing);
    const candidateScore = scoreTrackForDedup(track);
    const keepCandidate =
      candidateScore > existingScore ||
      (candidateScore === existingScore && (track.dateAdded || 0) < (existing.dateAdded || 0));

    const rawKeeper = keepCandidate ? track : existing;
    const loser = keepCandidate ? existing : track;
    const merged = mergeDuplicatePair(rawKeeper, loser);

    uniqueTracks[matchIndex] = merged;
    if (loser.id !== merged.id) {
      removedTrackIds.push(loser.id);
      idRemap.set(loser.id, merged.id);
      // Point any previously remapped IDs targeting loser.id to merged.id
      for (const [oldId, targetId] of idRemap.entries()) {
        if (targetId === loser.id) {
          idRemap.set(oldId, merged.id);
        }
      }
    }

    if (
      merged.missing !== rawKeeper.missing ||
      merged.folderId !== rawKeeper.folderId ||
      merged.relativePath !== rawKeeper.relativePath ||
      merged.duration !== rawKeeper.duration ||
      merged.favorite !== rawKeeper.favorite ||
      merged.playCount !== rawKeeper.playCount ||
      merged.hasArtwork !== rawKeeper.hasArtwork ||
      merged.desktopMediaId !== rawKeeper.desktopMediaId ||
      merged.fileBlob !== rawKeeper.fileBlob ||
      merged.audioUrl !== rawKeeper.audioUrl
    ) {
      updatedIds.add(merged.id);
    }
  }

  const updatedTracks = uniqueTracks.filter((t) => updatedIds.has(t.id));
  return { uniqueTracks, updatedTracks, removedTrackIds, idRemap };
}

export function getActivePlaybackMode(repeatMode: RepeatMode, shuffle: boolean): 'sequential' | 'repeat-all' | 'repeat-one' | 'shuffle' {
  if (shuffle) return 'shuffle';
  if (repeatMode === 'one') return 'repeat-one';
  if (repeatMode === 'all') return 'repeat-all';
  return 'sequential';
}

export function getNextTrackIndex(params: {
  currentIndex: number;
  total: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  isAutoEnd?: boolean;
  playedIndices?: number[];
  randomValue?: number;
}): number {
  const {
    currentIndex,
    total,
    repeatMode,
    shuffle,
    isAutoEnd = false,
    playedIndices,
    randomValue,
  } = params;
  if (total <= 0) return -1;

  if (repeatMode === 'one' && isAutoEnd && !shuffle) {
    return currentIndex >= 0 && currentIndex < total ? currentIndex : 0;
  }

  if (shuffle && total > 1) {
    const rand =
      randomValue !== undefined
        ? Math.min(0.999999, Math.max(0, randomValue))
        : Math.random();

    if (playedIndices) {
      const playedSet = new Set(playedIndices);
      if (currentIndex >= 0 && currentIndex < total) {
        playedSet.add(currentIndex);
      }
      const unplayed: number[] = [];
      for (let i = 0; i < total; i++) {
        if (!playedSet.has(i)) unplayed.push(i);
      }
      if (unplayed.length > 0) {
        return unplayed[Math.floor(rand * unplayed.length)];
      }
      // Every song has been played once: start a fresh cycle excluding the current track
      const pool: number[] = [];
      for (let i = 0; i < total; i++) {
        if (i !== currentIndex) pool.push(i);
      }
      if (pool.length > 0) {
        return pool[Math.floor(rand * pool.length)];
      }
    }

    const offset = Math.floor(rand * (total - 1)) + 1;
    const base = currentIndex >= 0 ? currentIndex : 0;
    return (base + offset) % total;
  }

  const next = currentIndex + 1;
  if (next < total) return next;
  if (repeatMode === 'all' || repeatMode === 'one') return 0;
  return -1;
}

export function getPreviousTrackIndex(params: {
  currentIndex: number;
  total: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  shuffleHistory: number[];
}): { index: number; updatedHistory: number[] } {
  const { currentIndex, total, repeatMode, shuffle, shuffleHistory } = params;
  if (total <= 0) return { index: -1, updatedHistory: [] };

  if (shuffle && shuffleHistory.length > 0) {
    const copy = [...shuffleHistory];
    const prev = copy.pop()!;
    if (prev >= 0 && prev < total) {
      return { index: prev, updatedHistory: copy };
    }
  }

  const prev = currentIndex - 1;
  if (prev >= 0) return { index: prev, updatedHistory: shuffleHistory };
  if (repeatMode === 'all') return { index: total - 1, updatedHistory: shuffleHistory };
  return { index: 0, updatedHistory: shuffleHistory };
}

export function buildM3uContent(playlist: Playlist, tracksById: Map<string, Track>): string {
  const lines: string[] = ['#EXTM3U', `#PLAYLIST:${playlist.name}`];
  for (const id of playlist.trackIds) {
    const track = tracksById.get(id);
    if (!track) continue;
    const dur = Math.round(track.duration || -1);
    lines.push(`#EXTINF:${dur},${track.artist} - ${track.title}`);
    lines.push(track.relativePath || track.fileName);
  }
  return lines.join('\n') + '\n';
}

export function parseM3uContent(content: string): { name?: string; entries: string[] } {
  const lines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let name: string | undefined;
  const entries: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#PLAYLIST:')) {
      name = line.slice('#PLAYLIST:'.length).trim() || undefined;
    } else if (!line.startsWith('#')) {
      entries.push(line);
    }
  }

  return { name, entries };
}

export interface GroupedHistory {
  label: string;
  entries: HistoryEntry[];
}

export function groupHistoryByDate(entries: HistoryEntry[], nowMs = Date.now()): GroupedHistory[] {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - 86_400_000;
  const weekAgoMs = todayMs - 7 * 86_400_000;

  const groups: Record<string, HistoryEntry[]> = {
    Today: [],
    Yesterday: [],
    'Previous days': [],
    Earlier: [],
  };

  const sorted = [...entries].sort((a, b) => b.playedAt - a.playedAt);
  for (const entry of sorted) {
    if (entry.playedAt >= todayMs) groups.Today.push(entry);
    else if (entry.playedAt >= yesterdayMs) groups.Yesterday.push(entry);
    else if (entry.playedAt >= weekAgoMs) groups['Previous days'].push(entry);
    else groups.Earlier.push(entry);
  }

  return Object.entries(groups)
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => ({ label, entries: list }));
}

export function formatRelativeDate(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const d = new Date(timestampMs);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function reorderList<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) {
    return items;
  }
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}
