import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  classifyMediaKind,
  expandUserPath,
  extractCliMediaPaths,
  guessMime,
  isAbsoluteAnyPlatform,
  isPathInsideRoot,
  parseByteRange,
  sanitizeLyricFilename,
  shouldSkipScanDir,
  toPosixRelativePath,
} = require('./helpers.cjs');

test('sanitizeLyricFilename guards Windows illegal characters and reserved device names', () => {
  assert.equal(sanitizeLyricFilename('AC/DC: Back * In <Black>?.lrc'), 'AC DC Back In Black.lrc');
  assert.equal(sanitizeLyricFilename('CON.lrc'), 'CON_lyrics.lrc');
  assert.equal(sanitizeLyricFilename('nul'), 'nul_lyrics.lrc');
  assert.equal(sanitizeLyricFilename('COM1.txt'), 'COM1_lyrics.txt');
  assert.equal(sanitizeLyricFilename('   '), 'Untitled.lrc');
  assert.equal(sanitizeLyricFilename('My Song...'), 'My Song.lrc');
  assert.equal(sanitizeLyricFilename('C:\\fakepath\\Artist - Song.lrc'), 'Artist - Song.lrc');
});

test('expandUserPath expands Windows env vars, quotes, and tilde cleanly', () => {
  const env = {
    USERPROFILE: 'C:\\Users\\Anurag',
    OneDrive: 'C:\\Users\\Anurag\\OneDrive',
  };
  assert.equal(
    expandUserPath('"%USERPROFILE%\\Music\\Lyrics"', env, 'C:\\Users\\Anurag'),
    'C:\\Users\\Anurag\\Music\\Lyrics'
  );
  assert.equal(
    expandUserPath('%onedrive%\\Lyrics', env, 'C:\\Users\\Anurag'),
    'C:\\Users\\Anurag\\OneDrive\\Lyrics'
  );
  assert.equal(expandUserPath('~/Lyrics', env, '/home/anurag'), '/home/anurag/Lyrics');
  assert.equal(
    expandUserPath('~/Lyrics', env, 'C:\\Users\\Anurag'),
    'C:\\Users\\Anurag\\Lyrics'
  );
  assert.equal(expandUserPath('   ', env, '/home/anurag'), '');
});

test('isAbsoluteAnyPlatform recognizes Windows drive letters, UNC paths, and POSIX paths', () => {
  assert.equal(isAbsoluteAnyPlatform('C:\\Users\\Anurag\\Music'), true);
  assert.equal(isAbsoluteAnyPlatform('D:/Lyrics'), true);
  assert.equal(isAbsoluteAnyPlatform('\\\\NAS\\Music\\Lyrics'), true);
  assert.equal(isAbsoluteAnyPlatform('/home/anurag/Music'), true);
  assert.equal(isAbsoluteAnyPlatform('Music/Lyrics'), false);
  assert.equal(isAbsoluteAnyPlatform(''), false);
});

test('toPosixRelativePath normalizes Windows backslashes for library matching', () => {
  assert.equal(
    toPosixRelativePath('Music', 'Rock\\Album\\01 Song.mp3'),
    'Music/Rock/Album/01 Song.mp3'
  );
  assert.equal(toPosixRelativePath('Music', ''), 'Music');
});

test('isPathInsideRoot prevents traversal and handles Windows case-insensitivity', () => {
  assert.equal(isPathInsideRoot('/music/rock/song.mp3', '/music', false), true);
  assert.equal(isPathInsideRoot('/music2/song.mp3', '/music', false), false);
  assert.equal(isPathInsideRoot('/music/../etc/passwd', '/music', false), false);
});

test('parseByteRange supports full, open-ended, suffix, and rejects invalid ranges', () => {
  assert.deepEqual(parseByteRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseByteRange('bytes=500-', 1000), { start: 500, end: 999 });
  assert.deepEqual(parseByteRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.equal(parseByteRange('bytes=2000-3000', 1000), null);
  assert.equal(parseByteRange('bytes=500-100', 1000), null);
});

test('classifyMediaKind, guessMime, skip dirs, and CLI media path extraction work accurately', () => {
  assert.equal(classifyMediaKind('track.FLAC'), 'audio');
  assert.equal(classifyMediaKind('track.lrc'), 'lrc');
  assert.equal(classifyMediaKind('track.txt', false), null);
  assert.equal(classifyMediaKind('track.txt', true), 'lrc');
  assert.equal(classifyMediaKind('cover.webp'), 'image');
  assert.equal(guessMime('song.flac'), 'audio/flac');
  assert.equal(guessMime('lyrics.lrc'), 'text/plain; charset=utf-8');
  assert.equal(shouldSkipScanDir('$RECYCLE.BIN'), true);
  assert.equal(shouldSkipScanDir('System Volume Information'), true);
  assert.equal(shouldSkipScanDir('My Albums'), false);
  assert.deepEqual(
    extractCliMediaPaths(['--flag', 'C:\\Music\\song.mp3', 'notes.docx', 'C:\\Lyrics\\song.lrc']),
    ['C:\\Music\\song.mp3', 'C:\\Lyrics\\song.lrc']
  );
});
