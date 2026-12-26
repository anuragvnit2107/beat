import { LyricLine } from '../types/music';

export interface ParsedLrc {
  lines: LyricLine[];
  isSynced: boolean;
  offsetMs: number;
  metadata: {
    title?: string;
    artist?: string;
    album?: string;
  };
}

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const META_REGEX = /^\[(ti|ar|al|offset|by|au|length|re|ve):(.*)\]$/i;

function makeId(index: number, timeMs: number | null): string {
  return `lyr-${index}-${timeMs ?? 'plain'}`;
}

export function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function parseTimestampToMs(minutes: string, seconds: string, fraction?: string): number {
  const m = parseInt(minutes, 10) || 0;
  const s = parseInt(seconds, 10) || 0;
  let ms = 0;
  if (fraction) {
    if (fraction.length === 1) ms = parseInt(fraction, 10) * 100;
    else if (fraction.length === 2) ms = parseInt(fraction, 10) * 10;
    else ms = parseInt(fraction.slice(0, 3), 10);
  }
  return (m * 60 + s) * 1000 + ms;
}

export function parseLrc(rawText: string): ParsedLrc {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const metadata: ParsedLrc['metadata'] = {};
  let offsetMs = 0;

  const timedEntries: Array<{ timeMs: number; text: string; order: number }> = [];
  const plainEntries: string[] = [];
  let order = 0;

  for (const originalLine of rawLines) {
    const trimmed = originalLine.trim();
    if (!trimmed) continue;

    // Check metadata header tags
    const metaMatch = trimmed.match(META_REGEX);
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (key === 'ti') metadata.title = val;
      else if (key === 'ar') metadata.artist = val;
      else if (key === 'al') metadata.album = val;
      else if (key === 'offset') {
        const parsed = parseInt(val, 10);
        if (Number.isFinite(parsed)) offsetMs = parsed;
      }
      continue;
    }

    // Check one or multiple timestamps on the line
    const matches = [...trimmed.matchAll(TIMESTAMP_REGEX)];
    if (matches.length > 0) {
      const text = trimmed.replace(TIMESTAMP_REGEX, '').trim();
      for (const match of matches) {
        const timeMs = parseTimestampToMs(match[1], match[2], match[3]);
        timedEntries.push({
          timeMs,
          text: text || '♪',
          order: order++,
        });
      }
    } else {
      plainEntries.push(trimmed);
    }
  }

  if (timedEntries.length > 0) {
    timedEntries.sort((a, b) => a.timeMs - b.timeMs || a.order - b.order);
    const lines: LyricLine[] = timedEntries.map((entry, idx) => ({
      id: makeId(idx, entry.timeMs),
      timeMs: entry.timeMs,
      text: entry.text,
    }));
    return {
      lines,
      isSynced: true,
      offsetMs,
      metadata,
    };
  }

  return {
    lines: plainEntries.map((text, idx) => ({
      id: makeId(idx, null),
      timeMs: null,
      text,
    })),
    isSynced: false,
    offsetMs: 0,
    metadata,
  };
}

export function findActiveLyricIndex(
  lines: LyricLine[],
  currentTimeSec: number,
  offsetMs = 0
): number {
  if (!lines.length) return -1;
  const targetMs = currentTimeSec * 1000 + offsetMs;
  let activeIndex = -1;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].timeMs;
    if (t === null) continue;
    if (t <= targetMs) {
      activeIndex = i;
    } else {
      break;
    }
  }

  return activeIndex;
}

export function serializeLrc(
  lines: LyricLine[],
  meta?: { title?: string; artist?: string; album?: string; offsetMs?: number }
): string {
  const output: string[] = [];
  if (meta?.title) output.push(`[ti:${meta.title}]`);
  if (meta?.artist) output.push(`[ar:${meta.artist}]`);
  if (meta?.album) output.push(`[al:${meta.album}]`);
  if (meta?.offsetMs && meta.offsetMs !== 0) output.push(`[offset:${Math.round(meta.offsetMs)}]`);
  if (output.length > 0 && lines.length > 0) output.push('');

  for (const line of lines) {
    const cleanText = line.text.trim();
    if (!cleanText) continue;
    if (line.timeMs !== null && Number.isFinite(line.timeMs)) {
      output.push(`[${formatLrcTimestamp(line.timeMs / 1000)}]${cleanText}`);
    } else {
      output.push(cleanText);
    }
  }

  return output.join('\n');
}
