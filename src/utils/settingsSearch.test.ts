import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCategoryMeta,
  getMatchingCategoryIds,
  getMatchingSectionIds,
  SETTINGS_CATEGORIES,
  SETTINGS_SECTIONS,
} from './settingsSearch';

test('defines the 6 settings categories in the expected order', () => {
  assert.deepEqual(
    SETTINGS_CATEGORIES.map((c) => c.label),
    [
      'General',
      'Music Library & Folders',
      'Appearance & Themes',
      'Audio & Equalizer',
      'Playback & Lyrics',
      'Storage & Cache',
    ]
  );
});

test('empty or whitespace query returns all categories and sections', () => {
  assert.equal(getMatchingCategoryIds('').length, SETTINGS_CATEGORIES.length);
  assert.equal(getMatchingCategoryIds('   ').length, SETTINGS_CATEGORIES.length);
  assert.equal(getMatchingSectionIds('').length, SETTINGS_SECTIONS.length);
});

test('filters specific controls accurately across categories', () => {
  assert.deepEqual(getMatchingSectionIds('zoom'), ['cursor-display']);
  assert.deepEqual(getMatchingCategoryIds('zoom'), ['general']);

  assert.deepEqual(getMatchingSectionIds('liquid glass'), ['themes-surface']);
  assert.deepEqual(getMatchingCategoryIds('liquid glass'), ['appearance']);

  assert.deepEqual(getMatchingSectionIds('deepfield'), ['deepfield-eq']);
  assert.deepEqual(getMatchingCategoryIds('deepfield'), ['audio']);

  assert.deepEqual(getMatchingSectionIds('crossfade'), ['playback-controls']);
  assert.deepEqual(getMatchingCategoryIds('lrc'), ['playback']);

  assert.deepEqual(getMatchingSectionIds('artwork cache'), ['local-data']);
  assert.deepEqual(getMatchingCategoryIds('history'), ['storage']);
});

test('returns empty arrays for unmatched queries', () => {
  assert.deepEqual(getMatchingSectionIds('xyznonexistent'), []);
  assert.deepEqual(getMatchingCategoryIds('xyznonexistent'), []);
});

test('supports case-insensitive multi-token search', () => {
  assert.deepEqual(getMatchingSectionIds('AUTO   SCAN'), ['music-folders']);
  assert.deepEqual(getMatchingSectionIds('orange accent'), ['accent-color']);
});

test('getCategoryMeta returns requested category metadata', () => {
  const meta = getCategoryMeta('library');
  assert.equal(meta.label, 'Music Library & Folders');
});

test('matches independent sound effects sections accurately', () => {
  assert.deepEqual(getMatchingSectionIds('haas'), ['stereo-widener']);
  assert.deepEqual(getMatchingSectionIds('pan-flip'), ['reverse-stereo']);
  assert.deepEqual(getMatchingSectionIds('concert arena'), ['acoustic-space']);
  assert.deepEqual(getMatchingSectionIds('cave'), ['acoustic-space']);
  assert.deepEqual(getMatchingSectionIds('cinema hall'), ['acoustic-space']);
  assert.deepEqual(getMatchingCategoryIds('reverse stereo'), ['audio']);
});
