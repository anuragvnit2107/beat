import { stripExtension } from './playbackLogic';

export interface ExtractedMetadata {
  title: string;
  artist: string;
  album: string;
  year?: number;
  trackNumber?: number;
  genre?: string;
  artworkBytes?: Uint8Array;
  artworkMime?: string;
  lyrics?: string;
}

export function parseMetadataFromFilename(fileName: string): {
  title: string;
  artist: string;
  album: string;
  trackNumber?: number;
} {
  const base = stripExtension(fileName).replace(/_/g, ' ').trim();
  // Match "01 - Artist - Title" or "01. Title"
  const numberedArtistTitle = base.match(/^(\d{1,3})\s*[-.]\s*(.+?)\s+-\s+(.+)$/);
  if (numberedArtistTitle) {
    return {
      trackNumber: parseInt(numberedArtistTitle[1], 10),
      artist: numberedArtistTitle[2].trim(),
      title: numberedArtistTitle[3].trim(),
      album: 'Unknown Album',
    };
  }
  const artistTitle = base.match(/^(.+?)\s+-\s+(.+)$/);
  if (artistTitle) {
    const maybeNum = parseInt(artistTitle[1].trim(), 10);
    if (Number.isFinite(maybeNum) && String(maybeNum).length <= 2 && artistTitle[1].trim().match(/^\d+$/)) {
      return {
        trackNumber: maybeNum,
        title: artistTitle[2].trim(),
        artist: 'Unknown Artist',
        album: 'Unknown Album',
      };
    }
    return {
      artist: artistTitle[1].trim(),
      title: artistTitle[2].trim(),
      album: 'Unknown Album',
    };
  }
  return {
    title: base || 'Untitled Track',
    artist: 'Unknown Artist',
    album: 'Unknown Album',
  };
}

function decodeSynchsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function decodeUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    ((bytes[offset + 1] << 16) >>> 0) +
    ((bytes[offset + 2] << 8) >>> 0) +
    (bytes[offset + 3] >>> 0)
  );
}

function decodeUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] >>> 0) +
    ((bytes[offset + 1] << 8) >>> 0) +
    ((bytes[offset + 2] << 16) >>> 0) +
    ((bytes[offset + 3] << 24) >>> 0)
  );
}

function decodeId3Text(frameData: Uint8Array): string {
  if (frameData.length < 2) return '';
  const encoding = frameData[0];
  const payload = frameData.subarray(1);
  try {
    if (encoding === 0) {
      return new TextDecoder('latin1').decode(payload).replace(/\0.*$/, '').trim();
    }
    if (encoding === 1) {
      return new TextDecoder('utf-16').decode(payload).replace(/\0.*$/, '').trim();
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(payload).replace(/\0.*$/, '').trim();
    }
    return new TextDecoder('utf-8').decode(payload).replace(/\0.*$/, '').trim();
  } catch {
    return new TextDecoder('utf-8').decode(payload).replace(/\0.*$/, '').trim();
  }
}

function decodeId3Lyrics(frameData: Uint8Array): string {
  // USLT layout: 1 byte encoding + 3 bytes language + null-terminated content descriptor + lyrics text
  if (frameData.length < 6) return '';
  const encoding = frameData[0];
  let p = 4; // skip encoding + 3-byte language code
  if (encoding === 1 || encoding === 2) {
    while (p + 1 < frameData.length && !(frameData[p] === 0 && frameData[p + 1] === 0)) p += 2;
    p += 2;
  } else {
    while (p < frameData.length && frameData[p] !== 0) p += 1;
    p += 1;
  }
  if (p >= frameData.length) return '';
  const payload = frameData.subarray(p);
  try {
    const codec = encoding === 0 ? 'latin1' : encoding === 1 ? 'utf-16' : encoding === 2 ? 'utf-16be' : 'utf-8';
    return new TextDecoder(codec).decode(payload).replace(/\0/g, '').trim();
  } catch {
    return new TextDecoder('utf-8').decode(payload).replace(/\0/g, '').trim();
  }
}

function parseId3v2(bytes: Uint8Array): Partial<ExtractedMetadata> {
  const result: Partial<ExtractedMetadata> = {};
  if (bytes.length < 10) return result;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return result; // "ID3"

  const version = bytes[3];
  const tagSize = decodeSynchsafe(bytes, 6);
  const tagEnd = Math.min(bytes.length, 10 + tagSize);
  let offset = 10;

  // Skip extended header if flagged
  if ((bytes[5] & 0x40) !== 0 && offset + 4 <= tagEnd) {
    const extSize = version === 4 ? decodeSynchsafe(bytes, offset) : decodeUint32BE(bytes, offset);
    offset += version === 4 ? extSize : extSize + 4;
  }

  while (offset + 10 <= tagEnd) {
    const frameId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

    const frameSize = version === 4 ? decodeSynchsafe(bytes, offset + 4) : decodeUint32BE(bytes, offset + 4);
    if (frameSize <= 0 || offset + 10 + frameSize > tagEnd) break;

    const frameData = bytes.subarray(offset + 10, offset + 10 + frameSize);

    if (frameId === 'TIT2') {
      const val = decodeId3Text(frameData);
      if (val) result.title = val;
    } else if (frameId === 'TPE1') {
      const val = decodeId3Text(frameData);
      if (val) result.artist = val;
    } else if (frameId === 'TALB') {
      const val = decodeId3Text(frameData);
      if (val) result.album = val;
    } else if (frameId === 'TCON') {
      const val = decodeId3Text(frameData);
      if (val) result.genre = val.replace(/^\(\d+\)/, '').trim() || val;
    } else if (frameId === 'TYER' || frameId === 'TDRC') {
      const val = decodeId3Text(frameData);
      const yr = parseInt(val.slice(0, 4), 10);
      if (Number.isFinite(yr) && yr > 1800 && yr < 2200) result.year = yr;
    } else if (frameId === 'TRCK') {
      const val = decodeId3Text(frameData);
      const num = parseInt(val.split('/')[0], 10);
      if (Number.isFinite(num) && num > 0) result.trackNumber = num;
    } else if (frameId === 'APIC' && !result.artworkBytes) {
      const encoding = frameData[0];
      let p = 1;
      const mimeStart = p;
      while (p < frameData.length && frameData[p] !== 0) p++;
      const mime = new TextDecoder('latin1').decode(frameData.subarray(mimeStart, p)) || 'image/jpeg';
      p += 2; // skip null terminator + picture type byte
      if (encoding === 1 || encoding === 2) {
        while (p + 1 < frameData.length && !(frameData[p] === 0 && frameData[p + 1] === 0)) p += 2;
        p += 2;
      } else {
        while (p < frameData.length && frameData[p] !== 0) p++;
        p += 1;
      }
      if (p < frameData.length) {
        result.artworkMime = mime.startsWith('image/') ? mime : 'image/jpeg';
        result.artworkBytes = frameData.slice(p);
      }
    } else if (frameId === 'USLT' && !result.lyrics) {
      const val = decodeId3Lyrics(frameData);
      if (val) result.lyrics = val;
    }

    offset += 10 + frameSize;
  }

  return result;
}

function parseFlacMetadata(bytes: Uint8Array): Partial<ExtractedMetadata> {
  const result: Partial<ExtractedMetadata> = {};
  if (bytes.length < 8) return result;
  if (bytes[0] !== 0x66 || bytes[1] !== 0x4c || bytes[2] !== 0x61 || bytes[3] !== 0x43) return result; // "fLaC"

  let offset = 4;
  let isLast = false;

  while (!isLast && offset + 4 <= bytes.length) {
    const header = bytes[offset];
    isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const length = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    const start = offset + 4;
    const end = start + length;
    if (end > bytes.length) break;

    if (blockType === 4) {
      // VORBIS_COMMENT
      let p = start;
      if (p + 4 <= end) {
        const vendorLen = decodeUint32LE(bytes, p);
        p += 4 + vendorLen;
        if (p + 4 <= end) {
          const count = decodeUint32LE(bytes, p);
          p += 4;
          const decoder = new TextDecoder('utf-8');
          for (let i = 0; i < count && p + 4 <= end; i++) {
            const len = decodeUint32LE(bytes, p);
            p += 4;
            if (p + len > end) break;
            const entry = decoder.decode(bytes.subarray(p, p + len));
            p += len;
            const eq = entry.indexOf('=');
            if (eq > 0) {
              const key = entry.slice(0, eq).toUpperCase();
              const val = entry.slice(eq + 1).trim();
              if (key === 'TITLE' && val) result.title = val;
              else if (key === 'ARTIST' && val) result.artist = val;
              else if (key === 'ALBUM' && val) result.album = val;
              else if (key === 'GENRE' && val) result.genre = val;
              else if (key === 'DATE' && val) {
                const yr = parseInt(val.slice(0, 4), 10);
                if (Number.isFinite(yr) && yr > 1800 && yr < 2200) result.year = yr;
              } else if (key === 'TRACKNUMBER' && val) {
                const tn = parseInt(val.split('/')[0], 10);
                if (Number.isFinite(tn) && tn > 0) result.trackNumber = tn;
              } else if ((key === 'LYRICS' || key === 'UNSYNCEDLYRICS' || key === 'SYNCEDLYRICS') && val && !result.lyrics) {
                result.lyrics = val;
              }
            }
          }
        }
      }
    } else if (blockType === 6 && !result.artworkBytes) {
      // PICTURE
      let p = start + 4; // skip picture type
      if (p + 4 <= end) {
        const mimeLen = decodeUint32BE(bytes, p);
        p += 4;
        if (p + mimeLen + 4 <= end) {
          const mime = new TextDecoder('latin1').decode(bytes.subarray(p, p + mimeLen)) || 'image/jpeg';
          p += mimeLen;
          const descLen = decodeUint32BE(bytes, p);
          p += 4 + descLen + 16; // skip width, height, depth, colors
          if (p + 4 <= end) {
            const imgLen = decodeUint32BE(bytes, p);
            p += 4;
            if (p + imgLen <= end && imgLen > 0) {
              result.artworkMime = mime.startsWith('image/') ? mime : 'image/jpeg';
              result.artworkBytes = bytes.slice(p, p + imgLen);
            }
          }
        }
      }
    }

    offset = end;
  }

  return result;
}

export function getId3v2TotalSize(bytes: Uint8Array): number {
  if (bytes.length < 10) return 0;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  return 10 + decodeSynchsafe(bytes, 6);
}

function parseMp4Metadata(bytes: Uint8Array): Partial<ExtractedMetadata> {
  const result: Partial<ExtractedMetadata> = {};
  if (bytes.length < 16) return result;
  // Confirm ftyp box near start
  const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  if (ftyp !== 'ftyp') return result;

  const decoder = new TextDecoder('utf-8');

  const readTextData = (start: number, end: number): string => {
    let p = start;
    while (p + 8 <= end) {
      const sz = decodeUint32BE(bytes, p);
      if (sz < 8 || p + sz > end) break;
      const type = String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]);
      if (type === 'data' && sz > 16) {
        return decoder.decode(bytes.subarray(p + 16, p + sz)).replace(/\0.*$/, '').trim();
      }
      p += sz;
    }
    return '';
  };

  const scanContainer = (start: number, end: number, depth: number) => {
    if (depth > 6) return;
    let p = start;
    while (p + 8 <= end) {
      const sz = decodeUint32BE(bytes, p);
      if (sz < 8 || p + sz > end) break;
      const boxType = String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]);
      const innerStart = boxType === 'meta' ? p + 12 : p + 8;
      const innerEnd = p + sz;

      if (boxType === 'moov' || boxType === 'udta' || boxType === 'meta' || boxType === 'ilst') {
        scanContainer(innerStart, innerEnd, depth + 1);
      } else if (boxType === '\u00a9nam') {
        const val = readTextData(innerStart, innerEnd);
        if (val) result.title = val;
      } else if (boxType === '\u00a9ART') {
        const val = readTextData(innerStart, innerEnd);
        if (val) result.artist = val;
      } else if (boxType === '\u00a9alb') {
        const val = readTextData(innerStart, innerEnd);
        if (val) result.album = val;
      } else if (boxType === '\u00a9day') {
        const val = readTextData(innerStart, innerEnd);
        const yr = parseInt(val.slice(0, 4), 10);
        if (Number.isFinite(yr) && yr > 1800 && yr < 2200) result.year = yr;
      } else if (boxType === '\u00a9lyr' && !result.lyrics) {
        const val = readTextData(innerStart, innerEnd);
        if (val) result.lyrics = val;
      } else if (boxType === 'covr' && !result.artworkBytes) {
        let dp = innerStart;
        while (dp + 8 <= innerEnd) {
          const dsz = decodeUint32BE(bytes, dp);
          if (dsz < 8 || dp + dsz > innerEnd) break;
          const dt = String.fromCharCode(bytes[dp + 4], bytes[dp + 5], bytes[dp + 6], bytes[dp + 7]);
          if (dt === 'data' && dsz > 16) {
            const indicator = decodeUint32BE(bytes, dp + 8);
            const mime = indicator === 14 ? 'image/png' : 'image/jpeg';
            result.artworkMime = mime;
            result.artworkBytes = bytes.slice(dp + 16, dp + dsz);
            break;
          }
          dp += dsz;
        }
      }
      p += sz;
    }
  };

  scanContainer(0, bytes.length, 0);
  return result;
}

export function extractMetadataFromBuffer(buffer: ArrayBuffer, fileName: string): ExtractedMetadata {
  const fallback = parseMetadataFromFilename(fileName);
  let parsed: Partial<ExtractedMetadata> = {};

  try {
    const bytes = new Uint8Array(buffer);
    if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      parsed = parseId3v2(bytes);
    } else if (bytes.length >= 8 && bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      parsed = parseFlacMetadata(bytes);
    } else if (bytes.length >= 12 && String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) === 'ftyp') {
      parsed = parseMp4Metadata(bytes);
    }
  } catch {
    // Gracefully fall back to filename metadata on malformed audio headers
  }

  return {
    title: parsed.title || fallback.title,
    artist: parsed.artist || fallback.artist,
    album: parsed.album || fallback.album,
    year: parsed.year,
    trackNumber: parsed.trackNumber ?? fallback.trackNumber,
    genre: parsed.genre,
    artworkBytes: parsed.artworkBytes,
    artworkMime: parsed.artworkMime,
    lyrics: parsed.lyrics,
  };
}
