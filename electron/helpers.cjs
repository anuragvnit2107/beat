'use strict';

const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const SUPPORTED_AUDIO_EXTS = new Set([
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
]);

const SUPPORTED_LYRIC_EXTS = new Set(['.lrc']);
const SUPPORTED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const SKIP_SCAN_DIRS = new Set([
  '.git',
  '.svn',
  '.hg',
  'node_modules',
  '__pycache__',
  '$RECYCLE.BIN',
  'System Volume Information',
  'AppData',
  '.Trash',
]);

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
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
  '.lrc': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const WINDOWS_RESERVED_BASENAMES = new Set([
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

function guessMime(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function makeStableId(prefix, absPath, length = 16) {
  const normalized = process.platform === 'win32' ? String(absPath).toLowerCase() : String(absPath);
  const hash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, length);
  return prefix ? `${prefix}_${hash}` : hash;
}

function sanitizeLyricFilename(rawName) {
  let input = String(rawName || '');
  if (
    /^[a-zA-Z]:[\\/]/.test(input) ||
    input.startsWith('/') ||
    input.includes('\\') ||
    input.includes('..')
  ) {
    input = path.win32.basename(path.posix.basename(input));
  }
  let cleaned = input
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');

  if (!cleaned) {
    return 'Untitled.lrc';
  }

  let ext = path.extname(cleaned);
  let stem = ext ? cleaned.slice(0, -ext.length) : cleaned;

  if (!ext || !['.lrc', '.txt'].includes(ext.toLowerCase())) {
    stem = cleaned;
    ext = '.lrc';
  }

  stem = stem.replace(/[. ]+$/, '').trim() || 'Untitled';

  if (WINDOWS_RESERVED_BASENAMES.has(stem.toUpperCase())) {
    stem = `${stem}_lyrics`;
  }

  return `${stem}${ext}`;
}

function expandUserPath(rawPath, env = process.env, homeDir = os.homedir()) {
  let cleaned = String(rawPath || '').trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned) return '';

  // Expand Windows environment variables such as %USERPROFILE%, %APPDATA%, %OneDrive%
  cleaned = cleaned.replace(/%([^%]+)%/g, (full, varName) => {
    const direct = env[varName];
    if (typeof direct === 'string' && direct.length > 0) return direct;
    const matchKey = Object.keys(env).find((k) => k.toLowerCase() === varName.toLowerCase());
    return matchKey && env[matchKey] ? env[matchKey] : full;
  });

  // Expand leading ~ or ~/ or ~\
  if (cleaned === '~') {
    cleaned = homeDir;
  } else if (cleaned.startsWith('~/') || cleaned.startsWith('~\\')) {
    const homePath =
      /^[a-zA-Z]:[\\/]/.test(homeDir) || homeDir.startsWith('\\') ? path.win32 : path.posix;
    cleaned = homePath.join(homeDir, cleaned.slice(2));
  }

  return cleaned;
}

function isAbsoluteAnyPlatform(targetPath) {
  if (!targetPath) return false;
  return (
    path.isAbsolute(targetPath) ||
    /^[a-zA-Z]:[\\/]/.test(targetPath) ||
    /^\\\\[^\\]+\\[^\\]+/.test(targetPath)
  );
}

function isPathInsideRoot(candidatePath, rootPath, caseInsensitive = process.platform === 'win32') {
  const norm = (p) => {
    const resolved = path.resolve(String(p || ''));
    return caseInsensitive ? resolved.toLowerCase() : resolved;
  };
  const cand = norm(candidatePath);
  const root = norm(rootPath);
  if (!cand || !root) return false;
  if (cand === root) return true;
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  return cand.startsWith(prefix);
}

function toPosixRelativePath(rootName, relativePath) {
  const rel = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const cleanRoot = String(rootName || '').replace(/[\\/]+$/, '');
  return rel ? `${cleanRoot}/${rel}` : cleanRoot;
}

function parseByteRange(rangeHeader, totalSize) {
  if (!rangeHeader || !Number.isFinite(totalSize) || totalSize <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader).trim());
  if (!match) return null;

  const [, startStr, endStr] = match;
  if (startStr === '' && endStr === '') return null;

  let start;
  let end;

  if (startStr === '') {
    const suffixLength = Number.parseInt(endStr, 10);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = Number.parseInt(startStr, 10);
    end = endStr === '' ? totalSize - 1 : Number.parseInt(endStr, 10);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  }

  if (start < 0 || start >= totalSize || end < start) return null;
  return {
    start,
    end: Math.min(end, totalSize - 1),
  };
}

function classifyMediaKind(fileName, includeTxt = false) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (SUPPORTED_AUDIO_EXTS.has(ext)) return 'audio';
  if (SUPPORTED_LYRIC_EXTS.has(ext) || (includeTxt && ext === '.txt')) return 'lrc';
  if (SUPPORTED_IMAGE_EXTS.has(ext)) return 'image';
  return null;
}

function shouldSkipScanDir(dirName) {
  const name = String(dirName || '');
  return SKIP_SCAN_DIRS.has(name) || name.startsWith('.Trash');
}

function extractCliMediaPaths(argv) {
  const results = [];
  for (const raw of Array.isArray(argv) ? argv : []) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('-')) continue;
    const kind = classifyMediaKind(trimmed, false);
    if (kind === 'audio' || kind === 'lrc') {
      results.push(trimmed);
    }
  }
  return results;
}

module.exports = {
  SUPPORTED_AUDIO_EXTS,
  SUPPORTED_LYRIC_EXTS,
  SUPPORTED_IMAGE_EXTS,
  guessMime,
  makeStableId,
  sanitizeLyricFilename,
  expandUserPath,
  isAbsoluteAnyPlatform,
  isPathInsideRoot,
  toPosixRelativePath,
  parseByteRange,
  classifyMediaKind,
  shouldSkipScanDir,
  extractCliMediaPaths,
};
