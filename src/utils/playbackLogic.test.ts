import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildM3uContent,
  computeDuplicateKey,
  computeTrackShuffleWeight,
  deduplicateTracks,
  detectAudioMimeFromBytes,
  findMatchingDuplicateTrack,
  formatDuration,
  formatDurationWords,
  formatRemainingTime,
  getActivePlaybackMode,
  getMimeTypeForFilename,
  getNextTrackIndex,
  getPreviousTrackIndex,
  groupHistoryByDate,
  isSupportedAudioFile,
  normalizeAudioMimeType,
  parseM3uContent,
  reorderList,
  sanitizeShuffleSettings,
  selectSmartShuffleTrackIndex,
  sortAlbumTracksInOrder,
} from './playbackLogic';
import { Track } from '../types/music';

test('formatDuration and formatRemainingTime render cleanly', () => {
  assert.equal(formatDuration(224), '3:44');
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(formatRemainingTime(224, 268), '-0:44');
  assert.equal(formatDurationWords(3120), '52 minutes remaining');
  assert.equal(formatDurationWords(0), '0 minutes remaining');
});

test('isSupportedAudioFile matches common formats only', () => {
  assert.equal(isSupportedAudioFile('song.MP3'), true);
  assert.equal(isSupportedAudioFile('track.flac'), true);
  assert.equal(isSupportedAudioFile('clip.opus'), true);
  assert.equal(isSupportedAudioFile('legacy.wma'), true);
  assert.equal(isSupportedAudioFile('archive.mka'), true);
  assert.equal(isSupportedAudioFile('lyrics.lrc'), false);
  assert.equal(isSupportedAudioFile('readme.txt'), false);
});

test('getMimeTypeForFilename and normalizeAudioMimeType standardize Linux audio MIME types', () => {
  assert.equal(getMimeTypeForFilename('song.MP3'), 'audio/mpeg');
  assert.equal(getMimeTypeForFilename('album.flac'), 'audio/flac');
  assert.equal(getMimeTypeForFilename('track.m4a'), 'audio/mp4');
  assert.equal(getMimeTypeForFilename('voice.opus'), 'audio/opus');
  assert.equal(normalizeAudioMimeType('song.mp3', ''), 'audio/mpeg');
  assert.equal(normalizeAudioMimeType('song.flac', 'audio/x-flac'), 'audio/flac');
  assert.equal(normalizeAudioMimeType('song.m4a', 'audio/x-m4a'), 'audio/mp4');
  assert.equal(normalizeAudioMimeType('song.wav', 'audio/x-wav'), 'audio/wav');
  assert.equal(normalizeAudioMimeType('song.ogg', 'audio/x-vorbis+ogg'), 'audio/ogg');
  assert.equal(normalizeAudioMimeType('song.mp3', 'audio/octet-stream'), 'audio/mpeg');
});

test('detectAudioMimeFromBytes identifies real container bytes even when extension lies', () => {
  const m4aBytes = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
  assert.equal(detectAudioMimeFromBytes(m4aBytes, 'gehra-hua.mp3', 'audio/mpeg'), 'audio/mp4');

  const flacBytes = new TextEncoder().encode('fLaC\x00\x00\x00\x22');
  assert.equal(detectAudioMimeFromBytes(flacBytes, 'song.bin'), 'audio/flac');

  const wavBytes = new TextEncoder().encode('RIFF\x24\x00\x00\x00WAVEfmt ');
  assert.equal(detectAudioMimeFromBytes(wavBytes, 'song.mp3'), 'audio/wav');

  const opusBytes = new TextEncoder().encode('OggS\x00\x02\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x01\x13OpusHead');
  assert.equal(detectAudioMimeFromBytes(opusBytes, 'track.ogg'), 'audio/opus');

  const oggBytes = new TextEncoder().encode('OggS\x00\x02\x00\x00\x00\x00\x00\x00\x00\x00vorbis');
  assert.equal(detectAudioMimeFromBytes(oggBytes, 'track.mp3'), 'audio/ogg');

  const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]);
  assert.equal(detectAudioMimeFromBytes(webmBytes, 'download.mp3'), 'audio/webm');

  const adtsAac = new Uint8Array([0xff, 0xf1, 0x50, 0x80]);
  assert.equal(detectAudioMimeFromBytes(adtsAac, 'stream.mp3'), 'audio/aac');

  const mp3Frame = new Uint8Array([0xff, 0xfb, 0x90, 0x64]);
  assert.equal(detectAudioMimeFromBytes(mp3Frame, 'track.mp3'), 'audio/mpeg');

  const id3 = new TextEncoder().encode('ID3\x04\x00\x00\x00\x00');
  assert.equal(detectAudioMimeFromBytes(id3, 'song.bin'), 'audio/mpeg');
});

test('playback progression handles repeat-one, repeat-all, off, and shuffle without immediate repeat', () => {
  assert.equal(getNextTrackIndex({ currentIndex: 1, total: 3, repeatMode: 'one', shuffle: false, isAutoEnd: true }), 1);
  assert.equal(getNextTrackIndex({ currentIndex: 2, total: 3, repeatMode: 'off', shuffle: false, isAutoEnd: true }), -1);
  assert.equal(getNextTrackIndex({ currentIndex: 2, total: 3, repeatMode: 'all', shuffle: false, isAutoEnd: true }), 0);

  for (let i = 0; i < 4; i++) {
    const next = getNextTrackIndex({
      currentIndex: i,
      total: 4,
      repeatMode: 'all',
      shuffle: true,
      randomValue: 0,
    });
    assert.notEqual(next, i);
  }
});

test('getPreviousTrackIndex uses shuffle history stack', () => {
  const res = getPreviousTrackIndex({
    currentIndex: 3,
    total: 5,
    repeatMode: 'off',
    shuffle: true,
    shuffleHistory: [0, 4],
  });
  assert.equal(res.index, 4);
  assert.deepEqual(res.updatedHistory, [0]);
});

test('smart shuffle never repeats played songs until cycle completes and getActivePlaybackMode is exclusive', () => {
  assert.equal(getActivePlaybackMode('off', false), 'sequential');
  assert.equal(getActivePlaybackMode('all', false), 'repeat-all');
  assert.equal(getActivePlaybackMode('one', false), 'repeat-one');
  assert.equal(getActivePlaybackMode('all', true), 'shuffle');
  assert.equal(getActivePlaybackMode('one', true), 'shuffle');

  // Simulate playing 0 -> 2 -> Back to 0 -> Next (must NOT repeat 2!)
  const nextAfterBack = getNextTrackIndex({
    currentIndex: 0,
    total: 4,
    repeatMode: 'off',
    shuffle: true,
    playedIndices: [0, 2],
    randomValue: 0,
  });
  assert.equal(nextAfterBack, 1);

  // When 0, 1, 2 are played out of 4, only 3 remains
  const lastUnplayed = getNextTrackIndex({
    currentIndex: 1,
    total: 4,
    repeatMode: 'off',
    shuffle: true,
    playedIndices: [0, 1, 2],
    randomValue: 0.9,
  });
  assert.equal(lastUnplayed, 3);

  // When all 4 have been played, cycle resets excluding currentIndex (3)
  const freshCycle = getNextTrackIndex({
    currentIndex: 3,
    total: 4,
    repeatMode: 'off',
    shuffle: true,
    playedIndices: [0, 1, 2, 3],
    randomValue: 0,
  });
  assert.notEqual(freshCycle, 3);
});

test('M3U export and import round-trip playlist entries', () => {
  const track: Track = {
    id: 't1',
    title: 'Midnight',
    artist: 'Aria',
    album: 'Nocturne',
    duration: 210,
    fileName: 'Midnight.mp3',
    relativePath: 'Aria/Midnight.mp3',
    fileSize: 5000000,
    mimeType: 'audio/mpeg',
    lastModified: 1,
    dateAdded: 1,
    playCount: 0,
    favorite: false,
    hasArtwork: false,
  };
  const m3u = buildM3uContent(
    { id: 'p1', name: 'Favorites Mix', trackIds: ['t1'], createdAt: 1, updatedAt: 1 },
    new Map([['t1', track]])
  );
  const parsed = parseM3uContent(m3u);
  assert.equal(parsed.name, 'Favorites Mix');
  assert.deepEqual(parsed.entries, ['Aria/Midnight.mp3']);
});

test('groupHistoryByDate groups entries into Today, Yesterday, Previous days, Earlier', () => {
  const now = new Date('2026-12-26T15:00:00Z').getTime();
  const groups = groupHistoryByDate(
    [
      { id: '1', trackId: 'a', playedAt: now - 1000 },
      { id: '2', trackId: 'b', playedAt: now - 30 * 3600 * 1000 },
      { id: '3', trackId: 'c', playedAt: now - 4 * 86400 * 1000 },
      { id: '4', trackId: 'd', playedAt: now - 14 * 86400 * 1000 },
    ],
    now
  );
  assert.deepEqual(
    groups.map((g) => g.label),
    ['Today', 'Yesterday', 'Previous days', 'Earlier']
  );
});

test('duplicate key normalization and list reordering', () => {
  const k1 = computeDuplicateKey({ title: 'Hello  World', artist: 'Artist', duration: 180.2, fileSize: 100 });
  const k2 = computeDuplicateKey({ title: 'hello world', artist: ' artist ', duration: 180.4, fileSize: 100 });
  assert.equal(k1, k2);
  assert.deepEqual(reorderList(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
});

function makeTestTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id ?? 't1',
    title: overrides.title ?? 'Song Title',
    artist: overrides.artist ?? 'Known Artist',
    album: overrides.album ?? 'Album',
    duration: overrides.duration ?? 214,
    fileName: overrides.fileName ?? 'Song.mp3',
    relativePath: overrides.relativePath ?? 'Song.mp3',
    folderId: overrides.folderId,
    fileSize: overrides.fileSize ?? 4_500_000,
    mimeType: overrides.mimeType ?? 'audio/mpeg',
    lastModified: overrides.lastModified ?? 1000,
    dateAdded: overrides.dateAdded ?? 1000,
    playCount: overrides.playCount ?? 0,
    skipCount: overrides.skipCount,
    finishCount: overrides.finishCount,
    rating: overrides.rating,
    trackNumber: overrides.trackNumber,
    favorite: overrides.favorite ?? false,
    missing: overrides.missing ?? false,
    hasArtwork: overrides.hasArtwork ?? false,
    manualMetadata: overrides.manualMetadata ?? false,
    desktopMediaId: overrides.desktopMediaId,
    audioUrl: overrides.audioUrl,
  };
}

test('findMatchingDuplicateTrack matches manual import with folder scan even after tag edits or missing duration', () => {
  const manual = makeTestTrack({
    id: 'manual_1',
    title: 'My Custom Title',
    artist: 'Edited Artist',
    duration: 0,
    fileName: 'Song.mp3',
    relativePath: 'Song.mp3',
    folderId: undefined,
    fileSize: 4_500_000,
    manualMetadata: true,
  });

  const matched = findMatchingDuplicateTrack([manual], {
    title: 'Original Tag Title',
    artist: 'Original Artist',
    duration: 214.6,
    fileSize: 4_500_000,
    fileName: 'song.mp3',
    relativePath: 'Music/Subfolder/song.mp3',
    folderId: 'fld_1',
  });

  assert.equal(matched?.id, 'manual_1');
});

test('findMatchingDuplicateTrack matches within duration tolerance for known artists without colliding Unknown Artist tracks', () => {
  const known = makeTestTrack({
    id: 'k1',
    title: 'Midnight Drive',
    artist: 'Aria',
    duration: 214.4,
    fileName: 'midnight-a.mp3',
    fileSize: 4_100_000,
  });
  const unknown = makeTestTrack({
    id: 'u1',
    title: 'Track 1',
    artist: 'Unknown Artist',
    duration: 180,
    fileName: 'voice-memo-1.mp3',
    fileSize: 1_200_000,
  });

  assert.equal(
    findMatchingDuplicateTrack([known, unknown], {
      title: 'midnight  drive',
      artist: ' aria ',
      duration: 215.2,
      fileSize: 4_250_000,
      fileName: 'midnight-b.flac',
      relativePath: 'Music/midnight-b.flac',
      folderId: 'fld_1',
    })?.id,
    'k1'
  );

  assert.equal(
    findMatchingDuplicateTrack([known, unknown], {
      title: 'Track 1',
      artist: 'Unknown Artist',
      duration: 180,
      fileSize: 2_300_000,
      fileName: 'voice-memo-2.mp3',
      relativePath: 'Music/voice-memo-2.mp3',
      folderId: 'fld_1',
    }),
    undefined
  );
});

test('deduplicateTracks keeps richest copy, merges user state, and remaps removed IDs', () => {
  const manual = makeTestTrack({
    id: 'manual_dup',
    title: 'Skyline',
    artist: 'Nova',
    duration: 0,
    fileName: 'Skyline.mp3',
    relativePath: 'Skyline.mp3',
    folderId: undefined,
    fileSize: 5_000_000,
    favorite: true,
    playCount: 4,
    hasArtwork: false,
    dateAdded: 100,
  });

  const folderCopy = makeTestTrack({
    id: 'folder_dup',
    title: 'Skyline',
    artist: 'Nova',
    duration: 205,
    fileName: 'Skyline.mp3',
    relativePath: 'Music/Skyline.mp3',
    folderId: 'fld_1',
    fileSize: 5_000_000,
    favorite: false,
    playCount: 1,
    hasArtwork: true,
    desktopMediaId: 'dm_1',
    audioUrl: '/api/desktop/media/dm_1',
    dateAdded: 200,
  });

  const other = makeTestTrack({
    id: 'other_1',
    title: 'Horizon',
    artist: 'Nova',
    duration: 190,
    fileName: 'Horizon.mp3',
    relativePath: 'Music/Horizon.mp3',
    folderId: 'fld_1',
    fileSize: 3_900_000,
    dateAdded: 300,
  });

  const res = deduplicateTracks([manual, other, folderCopy]);
  assert.equal(res.uniqueTracks.length, 2);
  assert.deepEqual(res.removedTrackIds, ['manual_dup']);
  assert.equal(res.idRemap.get('manual_dup'), 'folder_dup');

  const kept = res.uniqueTracks[0];
  assert.equal(kept.id, 'folder_dup');
  assert.equal(kept.folderId, 'fld_1');
  assert.equal(kept.relativePath, 'Music/Skyline.mp3');
  assert.equal(kept.favorite, true);
  assert.equal(kept.playCount, 4);
  assert.equal(kept.hasArtwork, true);
  assert.equal(kept.duration, 205);
  assert.equal(kept.dateAdded, 100);
  assert.equal(res.updatedTracks.length, 1);
  assert.equal(res.updatedTracks[0].id, 'folder_dup');
});

test('sanitizeShuffleSettings preserves valid values and falls back safely', () => {
  assert.deepEqual(sanitizeShuffleSettings(undefined), {
    mode: 'smart',
    artistSpacing: true,
    skipPlayAware: true,
    noRepeatScope: 'queue',
    autoResetCycle: true,
  });
  assert.deepEqual(
    sanitizeShuffleSettings({
      mode: 'album',
      artistSpacing: false,
      skipPlayAware: true,
      noRepeatScope: 'library',
      autoResetCycle: false,
    }),
    {
      mode: 'album',
      artistSpacing: false,
      skipPlayAware: true,
      noRepeatScope: 'library',
      autoResetCycle: false,
    }
  );
  assert.equal(sanitizeShuffleSettings({ mode: 'invalid' as never }).mode, 'smart');
});

test('computeTrackShuffleWeight rewards favorites/finishes and dampens skipped tracks without starving', () => {
  const skipped = makeTestTrack({
    id: 'skip_me',
    favorite: false,
    playCount: 5,
    skipCount: 10,
    finishCount: 0,
    rating: 1,
  });
  const loved = makeTestTrack({
    id: 'love_me',
    favorite: true,
    playCount: 12,
    skipCount: 0,
    finishCount: 10,
    rating: 5,
  });

  const skipW = computeTrackShuffleWeight(skipped, true);
  const loveW = computeTrackShuffleWeight(loved, true);
  assert.ok(skipW >= 0.25, 'Skipped tracks retain positive weight for no-repeat cycles');
  assert.ok(loveW > skipW * 3, 'Loved/finished tracks get strongly higher weight than frequently skipped tracks');
  assert.equal(computeTrackShuffleWeight(skipped, false), 1);
  assert.equal(computeTrackShuffleWeight(loved, false), 1);
});

test('selectSmartShuffleTrackIndex enforces no-repeat cycles and respects autoResetCycle', () => {
  const list = [
    makeTestTrack({ id: 'a', artist: 'A1' }),
    makeTestTrack({ id: 'b', artist: 'A2' }),
    makeTestTrack({ id: 'c', artist: 'A3' }),
  ];

  // Stop when all played and autoResetCycle = false
  const stopped = selectSmartShuffleTrackIndex({
    tracks: list,
    currentIndex: 2,
    playedIds: new Set(['a', 'b', 'c']),
    settings: { autoResetCycle: false },
    randomValue: 0,
  });
  assert.equal(stopped.index, -1);
  assert.equal(stopped.cycleComplete, true);
  assert.equal(stopped.cycleReset, false);

  // Reset cycle excluding current track when autoResetCycle = true
  const reset = selectSmartShuffleTrackIndex({
    tracks: list,
    currentIndex: 2,
    playedIds: new Set(['a', 'b', 'c']),
    settings: { autoResetCycle: true },
    randomValue: 0,
  });
  assert.notEqual(reset.index, 2);
  assert.equal(reset.cycleReset, true);
});

test('selectSmartShuffleTrackIndex spaces out same-artist tracks when alternatives exist', () => {
  const list = [
    makeTestTrack({ id: 'a1', artist: 'Artist A' }),
    makeTestTrack({ id: 'a2', artist: 'Artist A' }),
    makeTestTrack({ id: 'b1', artist: 'Artist B' }),
  ];

  const picked = selectSmartShuffleTrackIndex({
    tracks: list,
    currentIndex: 0,
    playedIds: new Set(['a1']),
    recentArtistKeys: ['artist a'],
    settings: { mode: 'artist-spaced', artistSpacing: true, skipPlayAware: false },
    randomValue: 0,
  });
  assert.equal(list[picked.index].id, 'b1');

  // Falls back gracefully when only same-artist tracks remain unplayed
  const fallback = selectSmartShuffleTrackIndex({
    tracks: list,
    currentIndex: 2,
    playedIds: new Set(['a1', 'b1']),
    recentArtistKeys: ['artist a', 'artist b'],
    settings: { mode: 'artist-spaced', artistSpacing: true, skipPlayAware: false },
    randomValue: 0,
  });
  assert.equal(list[fallback.index].id, 'a2');
});

test('selectSmartShuffleTrackIndex plays whole albums in intended track order', () => {
  const list = [
    makeTestTrack({ id: 'alb1_t3', artist: 'Nova', album: 'Stars', trackNumber: 3 }),
    makeTestTrack({ id: 'alb1_t1', artist: 'Nova', album: 'Stars', trackNumber: 1 }),
    makeTestTrack({ id: 'alb1_t2', artist: 'Nova', album: 'Stars', trackNumber: 2 }),
    makeTestTrack({ id: 'alb2_t1', artist: 'Echo', album: 'Waves', trackNumber: 1 }),
    makeTestTrack({ id: 'alb2_t2', artist: 'Echo', album: 'Waves', trackNumber: 2 }),
  ];

  const ordered = sortAlbumTracksInOrder(list.slice(0, 3));
  assert.deepEqual(
    ordered.map((t) => t.id),
    ['alb1_t1', 'alb1_t2', 'alb1_t3']
  );

  // Starting on alb1_t1 must advance to alb1_t2, then alb1_t3, then alb2_t1
  const step1 = selectSmartShuffleTrackIndex({
    tracks: list,
    currentIndex: 1, // alb1_t1
    playedIds: new Set(['alb1_t1']),
    settings: { mode: 'album', artistSpacing: true, skipPlayAware: false },
    randomValue: 0,
  });
  assert.equal(list[step1.index].id, 'alb1_t2');

  const step2 = selectSmartShuffleTrackIndex({
    tracks: list,
    currentIndex: 2, // alb1_t2
    playedIds: new Set(['alb1_t1', 'alb1_t2']),
    settings: { mode: 'album', artistSpacing: true, skipPlayAware: false },
    randomValue: 0,
  });
  assert.equal(list[step2.index].id, 'alb1_t3');

  const step3 = selectSmartShuffleTrackIndex({
    tracks: list,
    currentIndex: 0, // alb1_t3
    playedIds: new Set(['alb1_t1', 'alb1_t2', 'alb1_t3']),
    settings: { mode: 'album', artistSpacing: true, skipPlayAware: false },
    randomValue: 0,
  });
  assert.equal(list[step3.index].id, 'alb2_t1');
});

test('selectSmartShuffleTrackIndex weights picks toward favored tracks over skipped ones', () => {
  const list = [
    makeTestTrack({ id: 'cur', artist: 'X' }),
    makeTestTrack({ id: 'skipped', artist: 'Y', skipCount: 12, finishCount: 0, rating: 1 }),
    makeTestTrack({ id: 'fav', artist: 'Z', favorite: true, finishCount: 10, skipCount: 0, rating: 5 }),
  ];

  // With randomValue=0.5, the heavier favorite track occupies the majority of the weight interval
  const picked = selectSmartShuffleTrackIndex({
    tracks: list,
    currentIndex: 0,
    playedIds: new Set(['cur']),
    settings: { mode: 'smart', artistSpacing: false, skipPlayAware: true },
    randomValue: 0.5,
  });
  assert.equal(list[picked.index].id, 'fav');
});


