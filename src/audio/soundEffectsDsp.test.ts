import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACOUSTIC_SPACE_PRESETS,
  computeMidSideWidthGain,
  computeReverseStereoGains,
  computeStereoPhaseCorrelation,
  DEFAULT_SOUND_EFFECTS,
  generateAcousticImpulseResponseData,
  makeTanhExciterCurve,
  sanitizeSoundEffectsSettings,
} from './soundEffectsDsp';

test('sanitizeSoundEffectsSettings clamps parameters safely and defaults missing fields', () => {
  const sanitized = sanitizeSoundEffectsSettings({
    stereoWidener: {
      enabled: true,
      widthPercent: 500,
      bassMonoCutoffHz: 60,
      haasDelayMs: 42,
      airShimmer: 3,
      mix: -2,
    },
    reverseStereo: { flipAmount: 1.8 },
    acousticSpace: { mode: 'invalid' as unknown as 'off', mix: 9 },
  });

  assert.equal(sanitized.stereoWidener.enabled, true);
  assert.equal(sanitized.stereoWidener.widthPercent, 200);
  assert.equal(sanitized.stereoWidener.bassMonoCutoffHz, 120);
  assert.equal(sanitized.stereoWidener.haasDelayMs, 18);
  assert.equal(sanitized.stereoWidener.airShimmer, 1);
  assert.equal(sanitized.stereoWidener.mix, 0);
  assert.equal(sanitized.reverseStereo.flipAmount, 1);
  assert.equal(sanitized.acousticSpace.mode, 'off');
  assert.equal(sanitized.acousticSpace.mix, 1);

  assert.deepEqual(sanitizeSoundEffectsSettings(null), DEFAULT_SOUND_EFFECTS);
});

test('computeReverseStereoGains matches normal, pure mono, and full swap math', () => {
  assert.deepEqual(computeReverseStereoGains(0), { ll: 1, rl: 0, lr: 0, rr: 1 });
  assert.deepEqual(computeReverseStereoGains(0.5), { ll: 0.5, rl: 0.5, lr: 0.5, rr: 0.5 });
  assert.deepEqual(computeReverseStereoGains(1), { ll: 0, rl: 1, lr: 1, rr: 0 });
  assert.deepEqual(computeReverseStereoGains(-0.2), { ll: 1, rl: 0, lr: 0, rr: 1 });
  assert.deepEqual(computeReverseStereoGains(1.5), { ll: 0, rl: 1, lr: 1, rr: 0 });
});

test('computeMidSideWidthGain keeps Mid untouched at 1.0 and scales Side', () => {
  assert.deepEqual(computeMidSideWidthGain(0), { midGain: 1, sideGain: 0 });
  assert.deepEqual(computeMidSideWidthGain(100), { midGain: 1, sideGain: 1 });
  assert.deepEqual(computeMidSideWidthGain(200), { midGain: 1, sideGain: 2 });
});

test('makeTanhExciterCurve is odd-symmetric and bounded within [-1, 1]', () => {
  const curve = makeTanhExciterCurve(1.8, 1025);
  assert.equal(curve.length, 1025);
  assert.ok(Math.abs(curve[512]) < 1e-6);
  assert.ok(Math.abs(curve[0] + 1) < 1e-6);
  assert.ok(Math.abs(curve[1024] - 1) < 1e-6);
  assert.ok(Math.abs(curve[256] + curve[768]) < 1e-6);
});

test('computeStereoPhaseCorrelation reports +1 mono, 0 orthogonal, -1 inverted', () => {
  const a = [1, 0, -1, 0];
  const b = [0, 1, 0, -1];
  const inv = [-1, 0, 1, 0];
  assert.ok(Math.abs(computeStereoPhaseCorrelation(a, a) - 1) < 1e-6);
  assert.ok(Math.abs(computeStereoPhaseCorrelation(a, b)) < 1e-6);
  assert.ok(Math.abs(computeStereoPhaseCorrelation(a, inv) + 1) < 1e-6);
});

test('ACOUSTIC_SPACE_PRESETS satisfy exact DSP design ranges', () => {
  const arena = ACOUSTIC_SPACE_PRESETS['concert-arena'];
  assert.ok(arena.preDelayMs >= 45 && arena.preDelayMs <= 70);
  assert.ok(arena.rt60Sec >= 2.8 && arena.rt60Sec <= 4.2);
  assert.equal(arena.dampingHz, 5000);
  assert.equal(arena.wetStereoWidth, 1.3);

  const cave = ACOUSTIC_SPACE_PRESETS.cave;
  assert.ok(cave.preDelayMs >= 15 && cave.preDelayMs <= 25);
  assert.ok(cave.earlyTapMs.length >= 6 && cave.earlyTapMs.length <= 8);
  assert.ok(cave.earlyTapMs.every((ms) => ms >= 20 && ms <= 140));
  assert.ok(cave.rt60Sec >= 4.5 && cave.rt60Sec <= 7.0);
  assert.equal(cave.lfoRateHz, 0.2);

  const cinema = ACOUSTIC_SPACE_PRESETS['cinema-hall'];
  assert.ok(cinema.preDelayMs >= 15 && cinema.preDelayMs <= 25);
  assert.ok(cinema.rt60Sec >= 0.9 && cinema.rt60Sec <= 1.3);
  assert.equal(cinema.dampingHz, 3500);
  assert.equal(cinema.midWetGain, 0.1);
  assert.equal(cinema.sideWetGain, 0.25);
  assert.equal(cinema.lowBoostDb, 3.0);
  assert.equal(cinema.highShelfDb, -1.5);
});

test('generateAcousticImpulseResponseData yields deterministic bounded stereo buffers with pre-delay', () => {
  const sr = 24000;
  const ir1 = generateAcousticImpulseResponseData('concert-arena', sr);
  const ir2 = generateAcousticImpulseResponseData('concert-arena', sr);
  assert.equal(ir1.left.length, ir2.left.length);
  assert.equal(ir1.left[0], 0);
  assert.equal(ir1.left[100], 0);
  let maxVal = 0;
  for (let i = 0; i < ir1.left.length; i++) {
    assert.ok(Number.isFinite(ir1.left[i]) && Number.isFinite(ir1.right[i]));
    assert.equal(ir1.left[i], ir2.left[i]);
    maxVal = Math.max(maxVal, Math.abs(ir1.left[i]), Math.abs(ir1.right[i]));
  }
  assert.ok(maxVal > 0.65 && maxVal <= 0.72);
});
