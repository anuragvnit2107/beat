import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDeepFieldImpulseResponse,
  dbToLinear,
  DEEPFIELD_CONSTANTS,
  DEFAULT_AUDIO_DSP,
  EQ_PRESETS,
  getPresetSettings,
  sanitizeAudioDspSettings,
} from './deepFieldDsp';

test('dbToLinear converts decibels accurately', () => {
  assert.ok(Math.abs(dbToLinear(0) - 1) < 1e-6);
  assert.ok(Math.abs(dbToLinear(6.0206) - 2) < 0.002);
  assert.ok(Math.abs(dbToLinear(-6.0206) - 0.5) < 0.002);
  assert.ok(Math.abs(dbToLinear(3.2) - 1.4454) < 0.002);
});

test('DEFAULT_AUDIO_DSP matches DeepField 3D specification defaults', () => {
  assert.equal(DEFAULT_AUDIO_DSP.preset, 'deepfield');
  assert.equal(DEFAULT_AUDIO_DSP.deepFieldEnabled, true);
  assert.ok(DEFAULT_AUDIO_DSP.sideGainDb >= 2.0 && DEFAULT_AUDIO_DSP.sideGainDb <= 4.5);
  assert.ok(DEFAULT_AUDIO_DSP.monoBassCutoffHz >= 100 && DEFAULT_AUDIO_DSP.monoBassCutoffHz <= 120);
  assert.ok(DEFAULT_AUDIO_DSP.subBassGainDb >= 2.5 && DEFAULT_AUDIO_DSP.subBassGainDb <= 3.5);
  assert.equal(DEFAULT_AUDIO_DSP.mudCutDb, -2.0);
  assert.equal(DEFAULT_AUDIO_DSP.pinnaPresenceDb, 2.0);
  assert.equal(DEFAULT_AUDIO_DSP.airGainDb, 3.0);
  assert.ok(DEFAULT_AUDIO_DSP.crossfeedDelayMs >= 0.25 && DEFAULT_AUDIO_DSP.crossfeedDelayMs <= 0.6);
  assert.ok(DEFAULT_AUDIO_DSP.headShadowHz >= 4000 && DEFAULT_AUDIO_DSP.headShadowHz <= 6000);
  assert.ok(DEFAULT_AUDIO_DSP.earlyReflectionWet >= 0.08 && DEFAULT_AUDIO_DSP.earlyReflectionWet <= 0.15);
  assert.ok(DEFAULT_AUDIO_DSP.earlyReflectionDecayMs >= 15 && DEFAULT_AUDIO_DSP.earlyReflectionDecayMs <= 45);
  assert.equal(DEEPFIELD_CONSTANTS.earlyReflectionPreDelayMs, 12);
  assert.equal(DEEPFIELD_CONSTANTS.limiterThresholdDb, -1.0);
});

test('buildDeepFieldImpulseResponse respects 12ms pre-delay, decay bounds, and decorrelation', () => {
  const sr = 48000;
  const ir = buildDeepFieldImpulseResponse(sr, 32, 12);
  const expectedPreDelay = Math.round(0.012 * sr);
  const expectedDecay = Math.round(0.032 * sr);

  assert.equal(ir.preDelaySamples, expectedPreDelay);
  assert.equal(ir.totalSamples, expectedPreDelay + expectedDecay);
  assert.equal(ir.left.length, ir.totalSamples);
  assert.equal(ir.right.length, ir.totalSamples);

  // Entire 12ms pre-delay window must remain strictly silent
  for (let i = 0; i < expectedPreDelay; i++) {
    assert.equal(ir.left[i], 0);
    assert.equal(ir.right[i], 0);
  }

  // Left and Right early reflections must contain energy and be decorrelated
  let diffSum = 0;
  let energyL = 0;
  for (let i = expectedPreDelay; i < ir.totalSamples; i++) {
    energyL += ir.left[i] * ir.left[i];
    diffSum += Math.abs(ir.left[i] - ir.right[i]);
  }
  assert.ok(energyL > 0.05, 'Left IR should carry acoustic energy');
  assert.ok(diffSum > 0.5, 'Left and Right IRs should be decorrelated for stereo width');
});

test('EQ presets and sanitizer enforce safe numeric boundaries', () => {
  assert.ok(EQ_PRESETS.some((p) => p.id === 'deepfield'));
  assert.ok(EQ_PRESETS.some((p) => p.id === 'flat'));
  assert.ok(EQ_PRESETS.some((p) => p.id === 'studio-vocal'));
  assert.ok(EQ_PRESETS.some((p) => p.id === 'bass-boost'));
  assert.ok(EQ_PRESETS.some((p) => p.id === 'acoustic-air'));
  assert.ok(EQ_PRESETS.some((p) => p.id === 'late-night'));

  const flat = getPresetSettings('flat');
  assert.equal(flat.deepFieldEnabled, false);
  assert.deepEqual(flat.eqBands, [0, 0, 0, 0, 0]);

  const sanitized = sanitizeAudioDspSettings({
    sideGainDb: 99,
    monoBassCutoffHz: 5,
    earlyReflectionDecayMs: 500,
    eqBands: [40, -40, 2, 0, 1],
  });
  assert.equal(sanitized.sideGainDb, 5.5);
  assert.equal(sanitized.monoBassCutoffHz, 80);
  assert.equal(sanitized.earlyReflectionDecayMs, 45);
  assert.deepEqual(sanitized.eqBands, [12, -12, 2, 0, 1]);
});
