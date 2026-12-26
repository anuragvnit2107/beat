import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findActiveLyricIndex,
  formatLrcTimestamp,
  parseLrc,
  serializeLrc,
} from './lrcParser';

test('parseLrc parses metadata, multi-timestamps, and sorts chronologically', () => {
  const raw = `
[ti:Uptown Funk]
[ar:Mark Ronson]
[al:Uptown Special]
[offset:100]
[00:10.00][00:25.50]Don't believe me just watch
[00:05.20]Come on!
`;
  const parsed = parseLrc(raw);
  assert.equal(parsed.isSynced, true);
  assert.equal(parsed.offsetMs, 100);
  assert.equal(parsed.metadata.title, 'Uptown Funk');
  assert.equal(parsed.metadata.artist, 'Mark Ronson');
  assert.equal(parsed.lines.length, 3);
  assert.equal(parsed.lines[0].text, 'Come on!');
  assert.equal(parsed.lines[0].timeMs, 5200);
  assert.equal(parsed.lines[1].text, "Don't believe me just watch");
  assert.equal(parsed.lines[1].timeMs, 10000);
  assert.equal(parsed.lines[2].timeMs, 25500);
});

test('parseLrc handles plain non-timestamped text lyrics', () => {
  const parsed = parseLrc('Line one\nLine two\n\nLine three');
  assert.equal(parsed.isSynced, false);
  assert.equal(parsed.lines.length, 3);
  assert.equal(parsed.lines[0].timeMs, null);
  assert.equal(parsed.lines[2].text, 'Line three');
});

test('findActiveLyricIndex tracks playback time with offset', () => {
  const parsed = parseLrc('[00:02.00]First\n[00:05.00]Second\n[00:10.00]Third');
  assert.equal(findActiveLyricIndex(parsed.lines, 1.5, 0), -1);
  assert.equal(findActiveLyricIndex(parsed.lines, 2.0, 0), 0);
  assert.equal(findActiveLyricIndex(parsed.lines, 6.2, 0), 1);
  assert.equal(findActiveLyricIndex(parsed.lines, 9.8, 300), 2);
});

test('serializeLrc round-trips formatted timestamps cleanly', () => {
  assert.equal(formatLrcTimestamp(65.45), '01:05.45');
  const text = serializeLrc(
    [
      { id: '1', timeMs: 2500, text: 'Hello' },
      { id: '2', timeMs: 75000, text: 'World' },
    ],
    { title: 'Sample', artist: 'Tester' }
  );
  assert.match(text, /\[ti:Sample\]/);
  assert.match(text, /\[00:02\.50\]Hello/);
  assert.match(text, /\[01:15\.00\]World/);
});
