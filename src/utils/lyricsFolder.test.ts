import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLyricsFileName,
  buildLyricsFolderStatusText,
  doesLyricFileMatchTrack,
  getFolderNameFromPath,
  isLyricCandidateFile,
  normalizeLyricMatchKey,
  normalizeLyricsFolderPath,
  sanitizeLyricsFilename,
} from './lyricsFolder';

test('sanitizeLyricsFilename strips unsafe filesystem characters cleanly', () => {
  assert.equal(sanitizeLyricsFilename('AC/DC: Back * In <Black>?'), 'AC DC Back In Black');
  assert.equal(sanitizeLyricsFilename('   '), 'Untitled');
  assert.equal(sanitizeLyricsFilename('Song Title...'), 'Song Title');
  assert.equal(sanitizeLyricsFilename('CON'), 'CON_lyrics');
  assert.equal(sanitizeLyricsFilename('nul'), 'nul_lyrics');
});

test('buildLyricsFileName creates Artist - Title.lrc or Title.lrc when artist unknown', () => {
  assert.equal(
    buildLyricsFileName({ artist: 'T-Series', title: 'Phir Se (Audio)' }),
    'T-Series - Phir Se (Audio).lrc'
  );
  assert.equal(
    buildLyricsFileName({ artist: 'Unknown Artist', title: 'Midnight Pulse' }),
    'Midnight Pulse.lrc'
  );
});

test('doesLyricFileMatchTrack matches by filename, title, or artist-title', () => {
  const track = {
    title: 'Main Aur Tu',
    artist: 'Jasmine Sandlas',
    fileName: 'Main Aur Tu - PagalNew.mp3',
  };

  assert.equal(doesLyricFileMatchTrack('Main Aur Tu - PagalNew.lrc', track), true);
  assert.equal(doesLyricFileMatchTrack('Main Aur Tu.lrc', track), true);
  assert.equal(doesLyricFileMatchTrack('Jasmine Sandlas - Main Aur Tu.lrc', track), true);
  assert.equal(doesLyricFileMatchTrack('main aur tu (synced).txt', track), true);
  assert.equal(doesLyricFileMatchTrack('Something Else Entirely.lrc', track), false);
});

test('isLyricCandidateFile and normalizeLyricMatchKey handle extensions & brackets', () => {
  assert.equal(isLyricCandidateFile('song.lrc'), true);
  assert.equal(isLyricCandidateFile('song.LRC'), true);
  assert.equal(isLyricCandidateFile('song.txt'), true);
  assert.equal(isLyricCandidateFile('song.mp3'), false);
  assert.equal(normalizeLyricMatchKey('Phir Se (Audio) [320kbps].lrc'), 'phir se');
});

test('normalizeLyricsFolderPath and getFolderNameFromPath handle Linux and Windows paths', () => {
  assert.equal(normalizeLyricsFolderPath('  "/home/user/Music/Lyrics/"  '), '/home/user/Music/Lyrics');
  assert.equal(normalizeLyricsFolderPath("  'C:\\Users\\me\\Lyrics\\\\'  "), 'C:\\Users\\me\\Lyrics');
  assert.equal(normalizeLyricsFolderPath('/'), '/');
  assert.equal(normalizeLyricsFolderPath('C:'), 'C:\\');
  assert.equal(normalizeLyricsFolderPath('   '), '');

  assert.equal(getFolderNameFromPath('/home/user/Music/Lyrics/'), 'Lyrics');
  assert.equal(getFolderNameFromPath('C:\\Users\\me\\Music\\My Lyrics'), 'My Lyrics');
  assert.equal(getFolderNameFromPath('~/Lyrics'), 'Lyrics');
});

test('buildLyricsFolderStatusText reflects disconnected, direct access, and path-only states', () => {
  assert.match(
    buildLyricsFolderStatusText({
      connected: false,
      matchedLyricsCount: 0,
      hasDirectAccess: false,
    }),
    /Assign a folder path/
  );
  assert.equal(
    buildLyricsFolderStatusText({
      connected: true,
      folderName: 'Lyrics',
      folderPath: '/home/user/Music/Lyrics',
      matchedLyricsCount: 3,
      hasDirectAccess: true,
    }),
    'Connected: Lyrics · 3 songs with lyrics'
  );
  assert.equal(
    buildLyricsFolderStatusText({
      connected: true,
      folderPath: 'D:\\Music\\Lyrics',
      matchedLyricsCount: 0,
      hasDirectAccess: false,
    }),
    'Destination set: Lyrics · Re-select folder to sync or write .LRC files'
  );
});

