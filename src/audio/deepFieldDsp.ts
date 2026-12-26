import { AudioDspSettings, EqPresetId } from '../types/music';

export const EQ_BAND_LABELS = ['60 Hz', '250 Hz', '1 kHz', '4 kHz', '12 kHz'] as const;
export const EQ_BAND_FREQUENCIES = [60, 250, 1000, 4000, 12000] as const;

export const DEEPFIELD_CONSTANTS = {
  subBassFreqHz: 60,
  subBassQ: 0.7,
  vocalPresenceFreqHz: 2000,
  vocalPresenceGainDb: 1.5,
  vocalPresenceQ: 1.5,
  mudCutFreqHz: 300,
  mudCutQ: 1.4,
  pinnaPresenceFreqHz: 3400,
  pinnaPresenceQ: 1.2,
  airFreqHz: 11000,
  airQ: 0.7,
  earlyReflectionPreDelayMs: 12,
  limiterThresholdDb: -1.0,
  limiterKnee: 0,
  limiterRatio: 20,
  limiterAttackSec: 0.001,
  limiterReleaseSec: 0.06,
} as const;

export interface EqPresetDefinition {
  id: Exclude<EqPresetId, 'custom'>;
  label: string;
  tagline: string;
  settings: Omit<AudioDspSettings, 'preset'>;
}

export const DEFAULT_AUDIO_DSP: AudioDspSettings = {
  preset: 'deepfield',
  deepFieldEnabled: true,
  sideGainDb: 3.2,
  monoBassCutoffHz: 110,
  subBassGainDb: 3.0,
  mudCutDb: -2.0,
  pinnaPresenceDb: 2.0,
  airGainDb: 3.0,
  crossfeedDelayMs: 0.4,
  headShadowHz: 5000,
  crossfeedMix: 0.16,
  earlyReflectionWet: 0.11,
  earlyReflectionDecayMs: 32,
  eqBands: [0, 0, 0, 0, 0],
};

export const EQ_PRESETS: EqPresetDefinition[] = [
  {
    id: 'deepfield',
    label: 'DeepField 3D',
    tagline: 'Panoramic M/S soundstage & theater air',
    settings: {
      deepFieldEnabled: true,
      sideGainDb: 3.2,
      monoBassCutoffHz: 110,
      subBassGainDb: 3.0,
      mudCutDb: -2.0,
      pinnaPresenceDb: 2.0,
      airGainDb: 3.0,
      crossfeedDelayMs: 0.4,
      headShadowHz: 5000,
      crossfeedMix: 0.16,
      earlyReflectionWet: 0.11,
      earlyReflectionDecayMs: 32,
      eqBands: [0, 0, 0, 0, 0],
    },
  },
  {
    id: 'flat',
    label: 'Flat',
    tagline: 'Unprocessed studio reference playback',
    settings: {
      deepFieldEnabled: false,
      sideGainDb: 0,
      monoBassCutoffHz: 110,
      subBassGainDb: 0,
      mudCutDb: 0,
      pinnaPresenceDb: 0,
      airGainDb: 0,
      crossfeedDelayMs: 0.4,
      headShadowHz: 5000,
      crossfeedMix: 0,
      earlyReflectionWet: 0,
      earlyReflectionDecayMs: 28,
      eqBands: [0, 0, 0, 0, 0],
    },
  },
  {
    id: 'studio-vocal',
    label: 'Studio Vocal',
    tagline: 'Forward lead vocals with clean low end',
    settings: {
      deepFieldEnabled: true,
      sideGainDb: 2.2,
      monoBassCutoffHz: 115,
      subBassGainDb: 1.5,
      mudCutDb: -2.5,
      pinnaPresenceDb: 1.8,
      airGainDb: 2.2,
      crossfeedDelayMs: 0.32,
      headShadowHz: 5200,
      crossfeedMix: 0.12,
      earlyReflectionWet: 0.08,
      earlyReflectionDecayMs: 22,
      eqBands: [-1, -1.5, 2.5, 3, 1.5],
    },
  },
  {
    id: 'bass-boost',
    label: 'Bass Boost',
    tagline: 'Mono-locked sub punch with wide tops',
    settings: {
      deepFieldEnabled: true,
      sideGainDb: 3.0,
      monoBassCutoffHz: 120,
      subBassGainDb: 3.5,
      mudCutDb: -2.2,
      pinnaPresenceDb: 1.6,
      airGainDb: 2.4,
      crossfeedDelayMs: 0.42,
      headShadowHz: 4800,
      crossfeedMix: 0.14,
      earlyReflectionWet: 0.1,
      earlyReflectionDecayMs: 30,
      eqBands: [5.5, 2, -0.5, 1, 2],
    },
  },
  {
    id: 'acoustic-air',
    label: 'Acoustic Air',
    tagline: 'Open room shimmer for strings & keys',
    settings: {
      deepFieldEnabled: true,
      sideGainDb: 4.0,
      monoBassCutoffHz: 105,
      subBassGainDb: 1.8,
      mudCutDb: -2.0,
      pinnaPresenceDb: 2.6,
      airGainDb: 3.5,
      crossfeedDelayMs: 0.48,
      headShadowHz: 5400,
      crossfeedMix: 0.18,
      earlyReflectionWet: 0.14,
      earlyReflectionDecayMs: 40,
      eqBands: [0.5, -1, 1, 2.5, 4.5],
    },
  },
  {
    id: 'late-night',
    label: 'Late Night',
    tagline: 'Soft, intimate room cue for headphones',
    settings: {
      deepFieldEnabled: true,
      sideGainDb: 2.4,
      monoBassCutoffHz: 100,
      subBassGainDb: 2.2,
      mudCutDb: -1.8,
      pinnaPresenceDb: 1.2,
      airGainDb: 1.2,
      crossfeedDelayMs: 0.52,
      headShadowHz: 4200,
      crossfeedMix: 0.22,
      earlyReflectionWet: 0.09,
      earlyReflectionDecayMs: 26,
      eqBands: [2.5, 1, 0, -1, -2],
    },
  },
];

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

export function sanitizeAudioDspSettings(raw?: Partial<AudioDspSettings> | null): AudioDspSettings {
  const base = { ...DEFAULT_AUDIO_DSP };
  if (!raw || typeof raw !== 'object') return base;

  const eq = Array.isArray(raw.eqBands) && raw.eqBands.length === 5
    ? ([
        clamp(Number(raw.eqBands[0]), -12, 12),
        clamp(Number(raw.eqBands[1]), -12, 12),
        clamp(Number(raw.eqBands[2]), -12, 12),
        clamp(Number(raw.eqBands[3]), -12, 12),
        clamp(Number(raw.eqBands[4]), -12, 12),
      ] as [number, number, number, number, number])
    : ([...base.eqBands] as [number, number, number, number, number]);

  const validPresets: EqPresetId[] = [
    'deepfield',
    'flat',
    'studio-vocal',
    'bass-boost',
    'acoustic-air',
    'late-night',
    'custom',
  ];
  const preset = validPresets.includes(raw.preset as EqPresetId)
    ? (raw.preset as EqPresetId)
    : base.preset;

  return {
    preset,
    deepFieldEnabled: typeof raw.deepFieldEnabled === 'boolean' ? raw.deepFieldEnabled : base.deepFieldEnabled,
    sideGainDb: clamp(Number(raw.sideGainDb ?? base.sideGainDb), 0, 5.5),
    monoBassCutoffHz: clamp(Number(raw.monoBassCutoffHz ?? base.monoBassCutoffHz), 80, 140),
    subBassGainDb: clamp(Number(raw.subBassGainDb ?? base.subBassGainDb), 0, 4.5),
    mudCutDb: clamp(Number(raw.mudCutDb ?? base.mudCutDb), -6, 0),
    pinnaPresenceDb: clamp(Number(raw.pinnaPresenceDb ?? base.pinnaPresenceDb), 0, 4.0),
    airGainDb: clamp(Number(raw.airGainDb ?? base.airGainDb), 0, 5.0),
    crossfeedDelayMs: clamp(Number(raw.crossfeedDelayMs ?? base.crossfeedDelayMs), 0.15, 0.8),
    headShadowHz: clamp(Number(raw.headShadowHz ?? base.headShadowHz), 3000, 7500),
    crossfeedMix: clamp(Number(raw.crossfeedMix ?? base.crossfeedMix), 0, 0.35),
    earlyReflectionWet: clamp(Number(raw.earlyReflectionWet ?? base.earlyReflectionWet), 0, 0.2),
    earlyReflectionDecayMs: clamp(Number(raw.earlyReflectionDecayMs ?? base.earlyReflectionDecayMs), 15, 45),
    eqBands: eq,
  };
}

export function getPresetSettings(presetId: Exclude<EqPresetId, 'custom'>): AudioDspSettings {
  const found = EQ_PRESETS.find((p) => p.id === presetId) ?? EQ_PRESETS[0];
  return {
    preset: found.id,
    ...found.settings,
    eqBands: [...found.settings.eqBands] as [number, number, number, number, number],
  };
}

/** Deterministic PRNG (Mulberry32) so early-reflection impulse responses stay identical across runs. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface EarlyReflectionBuffers {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  preDelaySamples: number;
  totalSamples: number;
}

/**
 * Generates a pure-JS stereo Early Reflections impulse response:
 * - 12 ms silent pre-delay (keeps transient vocals/kick crisp & upfront)
 * - Dense exponential decay window of 15–45 ms (no muddy concert-hall tail)
 * - Decorrelated Left/Right reflection taps for outward panoramic width
 */
export function buildDeepFieldImpulseResponse(
  sampleRate: number,
  decayMs: number,
  preDelayMs: number = DEEPFIELD_CONSTANTS.earlyReflectionPreDelayMs
): EarlyReflectionBuffers {
  const sr = Math.max(8000, Math.round(sampleRate));
  const clampedPreDelayMs = clamp(preDelayMs, 0, 25);
  const clampedDecayMs = clamp(decayMs, 15, 45);
  const preDelaySamples = Math.round((clampedPreDelayMs / 1000) * sr);
  const decaySamples = Math.max(16, Math.round((clampedDecayMs / 1000) * sr));
  const totalSamples = preDelaySamples + decaySamples;

  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const randL = mulberry32(0xdf3d101);
  const randR = mulberry32(0xdf3d202);

  // Sparse prominent theater wall reflections first, then smooth dense micro-reflections
  const earlyTapMs = [0.8, 3.1, 5.4, 8.7, 11.9, 15.6, 20.4, 25.8, 31.2];
  for (let i = 0; i < earlyTapMs.length; i++) {
    const ms = earlyTapMs[i];
    if (ms > clampedDecayMs) break;
    const idxL = preDelaySamples + Math.round((ms / 1000) * sr);
    const idxR = preDelaySamples + Math.round(((ms + (i % 2 === 0 ? 0.55 : -0.45)) / 1000) * sr);
    const amp = Math.exp((-3.1 * ms) / clampedDecayMs) * (0.48 + (i % 3) * 0.08);
    const signL = i % 2 === 0 ? 1 : -1;
    const signR = i % 3 === 0 ? -1 : 1;
    if (idxL >= preDelaySamples && idxL < totalSamples) left[idxL] += signL * amp;
    if (idxR >= preDelaySamples && idxR < totalSamples) right[idxR] += signR * amp;
  }

  // Dense early-reflection wash tapered cleanly to zero at decay end
  for (let i = 0; i < decaySamples; i++) {
    const progress = i / decaySamples;
    const env = Math.exp(-4.2 * progress) * (1 - Math.pow(progress, 3));
    const idx = preDelaySamples + i;
    left[idx] += (randL() * 2 - 1) * env * 0.22;
    right[idx] += (randR() * 2 - 1) * env * 0.22;
  }

  // Normalize RMS energy so wet mix percentage stays predictable across decay lengths
  let energy = 0;
  for (let i = preDelaySamples; i < totalSamples; i++) {
    energy += left[i] * left[i] + right[i] * right[i];
  }
  const norm = energy > 0 ? 1 / Math.sqrt(energy * 0.5) : 1;
  const targetScale = Math.min(norm, 1.0);
  for (let i = preDelaySamples; i < totalSamples; i++) {
    left[i] *= targetScale;
    right[i] *= targetScale;
  }

  return { left, right, sampleRate: sr, preDelaySamples, totalSamples };
}

/**
 * Full Web Audio DSP Graph replicating Vivo DeepField 3D Surround / Panoramic Audio:
 * A. Mid-Side (M/S) Matrix + 100–120 Hz Side high-pass mono maker + Side boost (+2 to +4.5 dB)
 * B. DeepField EQ curve (Mid sub-bass shelf, Mid vocal presence, Master mud cut,
 *    Side pinna cue, Master air shelf) + 5-band graphic EQ
 * C. Binaural Crossfeed with ITD Haas micro-delays (0.25–0.6 ms) + ILD head-shadow LPF
 * D. Early-Reflection Room Convolver (12 ms pre-delay, 15–45 ms decay, 8–15% wet)
 * Safety brickwall limiter at -1.0 dBFS.
 */
export class DeepFieldDspGraph {
  private ctx: AudioContext;
  public readonly input: GainNode;
  public readonly output: DynamicsCompressorNode;

  // Clean bypass vs DeepField M/S spatial routing
  private dryBypassGain: GainNode;
  private wetSpatialGain: GainNode;

  // A. Mid-Side Matrix
  private msSplitter: ChannelSplitterNode;
  private midFromL: GainNode;
  private midFromR: GainNode;
  private sideFromL: GainNode;
  private sideFromR: GainNode;
  private midBus: GainNode;
  private sideBus: GainNode;
  private sideMonoHp: BiquadFilterNode;
  private midSubShelf: BiquadFilterNode;
  private midVocalPeak: BiquadFilterNode;
  private sidePinnaPeak: BiquadFilterNode;
  private sideBoostGain: GainNode;
  private msL: GainNode;
  private msR: GainNode;
  private sideNegToR: GainNode;

  // C. Binaural Crossfeed & Haas Micro-Delays
  private crossLToRFilter: BiquadFilterNode;
  private crossRToLFilter: BiquadFilterNode;
  private crossLToRDelay: DelayNode;
  private crossRToLDelay: DelayNode;
  private crossLToRGain: GainNode;
  private crossRToLGain: GainNode;
  private spatialMerger: ChannelMergerNode;

  // B. Master Tonal Profile + 5-Band EQ
  private masterMudCut: BiquadFilterNode;
  private masterAirShelf: BiquadFilterNode;
  private eqNodes: BiquadFilterNode[] = [];

  // D. Early Reflections Convolver
  private erDryGain: GainNode;
  private erWetGain: GainNode;
  private erConvolver: ConvolverNode;
  private lastDecayMs = -1;

  constructor(ctx: AudioContext, initialSettings: AudioDspSettings) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.input.gain.value = 1;

    // Clean bypass branch (zero phase shift when DeepField is toggled off)
    this.dryBypassGain = ctx.createGain();
    this.wetSpatialGain = ctx.createGain();

    // A. M/S split
    this.msSplitter = ctx.createChannelSplitter(2);
    this.midFromL = ctx.createGain();
    this.midFromR = ctx.createGain();
    this.sideFromL = ctx.createGain();
    this.sideFromR = ctx.createGain();
    this.midFromL.gain.value = 0.5;
    this.midFromR.gain.value = 0.5;
    this.sideFromL.gain.value = 0.5;
    this.sideFromR.gain.value = -0.5;

    this.midBus = ctx.createGain();
    this.sideBus = ctx.createGain();

    // Mid anchor filters
    this.midSubShelf = ctx.createBiquadFilter();
    this.midSubShelf.type = 'lowshelf';
    this.midSubShelf.frequency.value = DEEPFIELD_CONSTANTS.subBassFreqHz;
    this.midSubShelf.Q.value = DEEPFIELD_CONSTANTS.subBassQ;

    this.midVocalPeak = ctx.createBiquadFilter();
    this.midVocalPeak.type = 'peaking';
    this.midVocalPeak.frequency.value = DEEPFIELD_CONSTANTS.vocalPresenceFreqHz;
    this.midVocalPeak.Q.value = DEEPFIELD_CONSTANTS.vocalPresenceQ;
    this.midVocalPeak.gain.value = DEEPFIELD_CONSTANTS.vocalPresenceGainDb;

    // Side mono-bass high-pass + pinna cue + gain boost
    this.sideMonoHp = ctx.createBiquadFilter();
    this.sideMonoHp.type = 'highpass';
    this.sideMonoHp.frequency.value = initialSettings.monoBassCutoffHz;
    this.sideMonoHp.Q.value = 0.707;

    this.sidePinnaPeak = ctx.createBiquadFilter();
    this.sidePinnaPeak.type = 'peaking';
    this.sidePinnaPeak.frequency.value = DEEPFIELD_CONSTANTS.pinnaPresenceFreqHz;
    this.sidePinnaPeak.Q.value = DEEPFIELD_CONSTANTS.pinnaPresenceQ;

    this.sideBoostGain = ctx.createGain();

    // Recombine L = M + S, R = M - S
    this.msL = ctx.createGain();
    this.msR = ctx.createGain();
    this.sideNegToR = ctx.createGain();
    this.sideNegToR.gain.value = -1;

    // C. Crossfeed & Haas Micro-Delays
    this.crossLToRFilter = ctx.createBiquadFilter();
    this.crossLToRFilter.type = 'lowpass';
    this.crossLToRFilter.Q.value = 0.707;

    this.crossRToLFilter = ctx.createBiquadFilter();
    this.crossRToLFilter.type = 'lowpass';
    this.crossRToLFilter.Q.value = 0.707;

    this.crossLToRDelay = ctx.createDelay(0.01);
    this.crossRToLDelay = ctx.createDelay(0.01);

    this.crossLToRGain = ctx.createGain();
    this.crossRToLGain = ctx.createGain();

    this.spatialMerger = ctx.createChannelMerger(2);

    // B. Master DeepField EQ
    this.masterMudCut = ctx.createBiquadFilter();
    this.masterMudCut.type = 'peaking';
    this.masterMudCut.frequency.value = DEEPFIELD_CONSTANTS.mudCutFreqHz;
    this.masterMudCut.Q.value = DEEPFIELD_CONSTANTS.mudCutQ;

    this.masterAirShelf = ctx.createBiquadFilter();
    this.masterAirShelf.type = 'highshelf';
    this.masterAirShelf.frequency.value = DEEPFIELD_CONSTANTS.airFreqHz;
    this.masterAirShelf.Q.value = DEEPFIELD_CONSTANTS.airQ;

    // 5-band graphic EQ
    this.eqNodes = EQ_BAND_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      if (idx === 0) {
        filter.type = 'lowshelf';
        filter.Q.value = 0.7;
      } else if (idx === EQ_BAND_FREQUENCIES.length - 1) {
        filter.type = 'highshelf';
        filter.Q.value = 0.7;
      } else {
        filter.type = 'peaking';
        filter.Q.value = 1.2;
      }
      filter.frequency.value = freq;
      filter.gain.value = 0;
      return filter;
    });

    // D. Early reflections room convolver
    this.erDryGain = ctx.createGain();
    this.erWetGain = ctx.createGain();
    this.erConvolver = ctx.createConvolver();
    this.erConvolver.normalize = false;

    // Safety brickwall limiter at -1.0 dBFS
    this.output = ctx.createDynamicsCompressor();
    this.output.threshold.value = DEEPFIELD_CONSTANTS.limiterThresholdDb;
    this.output.knee.value = DEEPFIELD_CONSTANTS.limiterKnee;
    this.output.ratio.value = DEEPFIELD_CONSTANTS.limiterRatio;
    this.output.attack.value = DEEPFIELD_CONSTANTS.limiterAttackSec;
    this.output.release.value = DEEPFIELD_CONSTANTS.limiterReleaseSec;

    // Wire A: Split -> Mid & Side
    this.input.connect(this.dryBypassGain);
    this.input.connect(this.msSplitter);

    this.msSplitter.connect(this.midFromL, 0);
    this.msSplitter.connect(this.midFromR, 1);
    this.midFromL.connect(this.midBus);
    this.midFromR.connect(this.midBus);

    this.msSplitter.connect(this.sideFromL, 0);
    this.msSplitter.connect(this.sideFromR, 1);
    this.sideFromL.connect(this.sideBus);
    this.sideFromR.connect(this.sideBus);

    // Mid chain
    this.midBus.connect(this.midSubShelf);
    this.midSubShelf.connect(this.midVocalPeak);

    // Side chain
    this.sideBus.connect(this.sideMonoHp);
    this.sideMonoHp.connect(this.sidePinnaPeak);
    this.sidePinnaPeak.connect(this.sideBoostGain);

    // Recombine M/S
    this.midVocalPeak.connect(this.msL);
    this.sideBoostGain.connect(this.msL);
    this.midVocalPeak.connect(this.msR);
    this.sideBoostGain.connect(this.sideNegToR);
    this.sideNegToR.connect(this.msR);

    // Wire C: Dry L/R + Crossfed Haas L/R -> Merger
    this.msL.connect(this.spatialMerger, 0, 0);
    this.msR.connect(this.spatialMerger, 0, 1);

    this.msL.connect(this.crossLToRFilter);
    this.crossLToRFilter.connect(this.crossLToRDelay);
    this.crossLToRDelay.connect(this.crossLToRGain);
    this.crossLToRGain.connect(this.spatialMerger, 0, 1);

    this.msR.connect(this.crossRToLFilter);
    this.crossRToLFilter.connect(this.crossRToLDelay);
    this.crossRToLDelay.connect(this.crossRToLGain);
    this.crossRToLGain.connect(this.spatialMerger, 0, 0);

    this.spatialMerger.connect(this.wetSpatialGain);

    // Wire B: Both bypass & spatial merge into Master EQ -> 5-band EQ
    this.dryBypassGain.connect(this.masterMudCut);
    this.wetSpatialGain.connect(this.masterMudCut);
    this.masterMudCut.connect(this.masterAirShelf);

    let prevNode: AudioNode = this.masterAirShelf;
    for (const eqNode of this.eqNodes) {
      prevNode.connect(eqNode);
      prevNode = eqNode;
    }

    // Wire D: Parallel Early Reflections -> Limiter
    prevNode.connect(this.erDryGain);
    this.erDryGain.connect(this.output);

    prevNode.connect(this.erConvolver);
    this.erConvolver.connect(this.erWetGain);
    this.erWetGain.connect(this.output);

    this.applySettings(initialSettings, true);
  }

  private ensureImpulseResponse(decayMs: number) {
    const rounded = Math.round(clamp(decayMs, 15, 45));
    if (this.lastDecayMs === rounded) return;
    this.lastDecayMs = rounded;

    const ir = buildDeepFieldImpulseResponse(this.ctx.sampleRate, rounded);
    const buffer = this.ctx.createBuffer(2, ir.totalSamples, ir.sampleRate);
    buffer.copyToChannel(new Float32Array(ir.left), 0);
    buffer.copyToChannel(new Float32Array(ir.right), 1);
    this.erConvolver.buffer = buffer;
  }

  public applySettings(raw: AudioDspSettings, immediate = false) {
    const s = sanitizeAudioDspSettings(raw);
    const now = this.ctx.currentTime;
    const tc = immediate ? 0.001 : 0.025;

    const setParam = (param: AudioParam, value: number) => {
      if (immediate) {
        param.setValueAtTime(value, now);
      } else {
        param.setTargetAtTime(value, now, tc);
      }
    };

    const enabled = s.deepFieldEnabled;

    // Smooth clean bypass vs full DeepField M/S + binaural stage
    setParam(this.wetSpatialGain.gain, enabled ? 1 : 0);
    setParam(this.dryBypassGain.gain, enabled ? 0 : 1);

    // A. M/S widening + mono maker
    setParam(this.sideMonoHp.frequency, s.monoBassCutoffHz);
    setParam(this.sideBoostGain.gain, enabled ? dbToLinear(s.sideGainDb) : 1);

    // B. DeepField tonal profile
    setParam(this.midSubShelf.gain, enabled ? s.subBassGainDb : 0);
    setParam(
      this.midVocalPeak.gain,
      enabled ? DEEPFIELD_CONSTANTS.vocalPresenceGainDb : 0
    );
    setParam(this.sidePinnaPeak.gain, enabled ? s.pinnaPresenceDb : 0);
    setParam(this.masterMudCut.gain, enabled ? s.mudCutDb : 0);
    setParam(this.masterAirShelf.gain, enabled ? s.airGainDb : 0);

    // C. Binaural Crossfeed & Haas Micro-Delays
    const delaySec = s.crossfeedDelayMs / 1000;
    setParam(this.crossLToRDelay.delayTime, delaySec);
    setParam(this.crossRToLDelay.delayTime, delaySec);
    setParam(this.crossLToRFilter.frequency, s.headShadowHz);
    setParam(this.crossRToLFilter.frequency, s.headShadowHz);
    setParam(this.crossLToRGain.gain, enabled ? s.crossfeedMix : 0);
    setParam(this.crossRToLGain.gain, enabled ? s.crossfeedMix : 0);

    // D. Early Reflections Convolver
    this.ensureImpulseResponse(s.earlyReflectionDecayMs);
    const wet = enabled ? s.earlyReflectionWet : 0;
    setParam(this.erDryGain.gain, 1 - wet * 0.35);
    setParam(this.erWetGain.gain, wet);

    // 5-band graphic EQ
    for (let i = 0; i < this.eqNodes.length; i++) {
      setParam(this.eqNodes[i].gain, s.eqBands[i] ?? 0);
    }
  }

  public disconnect() {
    try {
      this.input.disconnect();
      this.output.disconnect();
    } catch {
      // Ignore already disconnected nodes
    }
  }
}
