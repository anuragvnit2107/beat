import test from 'node:test';
import assert from 'node:assert/strict';
import { extractMetadataFromBuffer, parseMetadataFromFilename } from './audioMetadata';

function makeId3Frame(id: string, text: string): Uint8Array {
  const encoded = new TextEncoder().encode(text);
  const frame = new Uint8Array(10 + 1 + encoded.length);
  for (let i = 0; i < 4; i++) frame[i] = id.charCodeAt(i);
  const size = 1 + encoded.length;
  frame[4] = (size >>> 24) & 0xff;
  frame[5] = (size >>> 16) & 0xff;
  frame[6] = (size >>> 8) & 0xff;
  frame[7] = size & 0xff;
  frame[10] = 3; // UTF-8
  frame.set(encoded, 11);
  return frame;
}

test('parseMetadataFromFilename extracts track number, artist, and title', () => {
  const meta = parseMetadataFromFilename('02 - Daft Punk - Digital Love.mp3');
  assert.equal(meta.trackNumber, 2);
  assert.equal(meta.artist, 'Daft Punk');
  assert.equal(meta.title, 'Digital Love');
});

test('extractMetadataFromBuffer reads ID3v2.3 tags safely', () => {
  const frames = [
    makeId3Frame('TIT2', 'Starlight'),
    makeId3Frame('TPE1', 'Muse'),
    makeId3Frame('TALB', 'Black Holes'),
    makeId3Frame('TYER', '2006'),
    makeId3Frame('TRCK', '2/11'),
  ];
  const bodyLen = frames.reduce((sum, f) => sum + f.length, 0);
  const buf = new Uint8Array(10 + bodyLen);
  buf[0] = 0x49; buf[1] = 0x44; buf[2] = 0x33; // ID3
  buf[3] = 3; // v2.3
  buf[6] = (bodyLen >>> 21) & 0x7f;
  buf[7] = (bodyLen >>> 14) & 0x7f;
  buf[8] = (bodyLen >>> 7) & 0x7f;
  buf[9] = bodyLen & 0x7f;
  let offset = 10;
  for (const f of frames) {
    buf.set(f, offset);
    offset += f.length;
  }

  const parsed = extractMetadataFromBuffer(buf.buffer, 'fallback.mp3');
  assert.equal(parsed.title, 'Starlight');
  assert.equal(parsed.artist, 'Muse');
  assert.equal(parsed.album, 'Black Holes');
  assert.equal(parsed.year, 2006);
  assert.equal(parsed.trackNumber, 2);
});

test('extractMetadataFromBuffer handles malformed data without crashing', () => {
  const garbage = new Uint8Array([1, 2, 3, 4, 5]).buffer;
  const parsed = parseMetadataFromFilename('Solo Track.wav');
  const res = extractMetadataFromBuffer(garbage, 'Solo Track.wav');
  assert.equal(res.title, parsed.title);
});
