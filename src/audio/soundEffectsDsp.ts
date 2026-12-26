import { AcousticSpaceMode, SoundEffectsSettings } from '../types/music';

export const REVERSE_STEREO_CROSSFADE_SEC = 0.015; // 15ms click-free crossfade

export const DEFAULT_SOUND_EFFECTS: SoundEffectsSettings = {
  stereoWidener: {
    enabled: false,
    widthPercent: 135,
    bassMonoCutoffHz: 135,
    haasDelayMs: 9,
    airShimmer: 0.45,
    mix: 0.75,
  },
  reverseStereo: {
    flipAmount: 0,
  },
  acousticSpace: {
    mode: 'off',
    mix: 0.55,
  },
};

export interface AcousticSpacePresetSpec {
  id: Exclude<AcousticSpaceMode, 'off'>;
  label: string;
  tagline: string;
  preDelayMs: number;
  rt60Sec: number;
  dampingHz: number;
  lowBoostHz?: number;
  lowBoostDb?: number;
  highShelfHz?: number;
  highShelfDb?: number;
  wetStereoWidth: number;
  midWetGain: number;
  sideWetGain: number;
  /** Prime-number early reflection tap delays in ms (for Cave Mode) */
  earlyTapMs: number[];
  /** LFO pitch/time modulation rate in Hz (0 if disabled) */
  lfoRateHz: number;
  /** LFO modulation depth in ms (0 if disabled) */
  lfoDepthMs: number;
}

export const ACOUSTIC_SPACE_PRESETS: Record<
  Exclude<AcousticSpaceMode, 'off'>,
  AcousticSpacePresetSpec
> = {
  'concert-arena': {
    id: 'concert-arena',
    label: 'Concert Arena',
    tagline: 'Open stadium scale, 56ms pre-delay & warm PA bass tail',
    preDelayMs: 56,
    rt60Sec: 3.4,
    dampingHz: 5000,
    lowBoostHz: 140,
    lowBoostDb: 2.0,
    wetStereoWidth: 1.3,
    midWetGain: 0.24,
    sideWetGain: 0.24 * 1.3,
    earlyTapMs: [31, 47, 67, 83],
    lfoRateHz: 0,
    lfoDepthMs: 0,
  },
  cave: {
    id: 'cave',
    label: 'Cave Mode',
    tagline: 'Bright rocky chamber, prime-number echoes & subtle shimmer',
    preDelayMs: 20,
    rt60Sec: 5.6,
    dampingHz: 11000,
    wetStereoWidth: 1.25,
    midWetGain: 0.22,
    sideWetGain: 0.28,
    // 7 prime-number-spaced jagged stone reflection taps between 20ms and 140ms
    earlyTapMs: [23, 37, 53, 71, 89, 107, 131],
    lfoRateHz: 0.2,
    lfoDepthMs: 0.45,
  },
  'cinema-hall': {
    id: 'cinema-hall',
    label: 'Cinema Hall',
    tagline: 'Dry center dialogue, wide damped surround & X-Curve EQ',
    preDelayMs: 20,
    rt60Sec: 1.1,
    dampingHz: 3500,
    lowBoostHz: 80,
    lowBoostDb: 3.0,
    highShelfHz: 4000,
    highShelfDb: -1.5,
    wetStereoWidth: 1.4,
    // Keep Mid crisp & dry (~10% wet) while Sides receive enveloping surround reflections (~25% wet)
    midWetGain: 0.1,
    sideWetGain: 0.25,
    earlyTapMs: [19, 29, 41, 59],
    lfoRateHz: 0,
    lfoDepthMs: 0,
  },
};

export const ACOUSTIC_SPACE_LIST: AcousticSpacePresetSpec[] = [
  ACOUSTIC_SPACE_PRESETS['concert-arena'],
  ACOUSTIC_SPACE_PRESETS.cave,
  ACOUSTIC_SPACE_PRESETS['cinema-hall'],
];

function clamp(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function sanitizeSoundEffectsSettings(
  input?: Partial<SoundEffectsSettings> | null
): SoundEffectsSettings {
  const sw = input?.stereoWidener;
  const rs = input?.reverseStereo;
  const as = input?.acousticSpace;
  const validModes: AcousticSpaceMode[] = ['off', 'concert-arena', 'cave', 'cinema-hall'];
  const mode: AcousticSpaceMode =
    as?.mode && validModes.includes(as.mode) ? as.mode : DEFAULT_SOUND_EFFECTS.acousticSpace.mode;

  return {
    stereoWidener: {
      enabled: typeof sw?.enabled === 'boolean' ? sw.enabled : DEFAULT_SOUND_EFFECTS.stereoWidener.enabled,
      widthPercent: clamp(
        Number(sw?.widthPercent ?? DEFAULT_SOUND_EFFECTS.stereoWidener.widthPercent),
        0,
        200,
        DEFAULT_SOUND_EFFECTS.stereoWidener.widthPercent
      ),
      bassMonoCutoffHz: clamp(
        Number(sw?.bassMonoCutoffHz ?? DEFAULT_SOUND_EFFECTS.stereoWidener.bassMonoCutoffHz),
        120,
        150,
        DEFAULT_SOUND_EFFECTS.stereoWidener.bassMonoCutoffHz
      ),
      haasDelayMs: clamp(
        Number(sw?.haasDelayMs ?? DEFAULT_SOUND_EFFECTS.stereoWidener.haasDelayMs),
        5,
        18,
        DEFAULT_SOUND_EFFECTS.stereoWidener.haasDelayMs
      ),
      airShimmer: clamp(
        Number(sw?.airShimmer ?? DEFAULT_SOUND_EFFECTS.stereoWidener.airShimmer),
        0,
        1,
        DEFAULT_SOUND_EFFECTS.stereoWidener.airShimmer
      ),
      mix: clamp(
        Number(sw?.mix ?? DEFAULT_SOUND_EFFECTS.stereoWidener.mix),
        0,
        1,
        DEFAULT_SOUND_EFFECTS.stereoWidener.mix
      ),
    },
    reverseStereo: {
      flipAmount: clamp(
        Number(rs?.flipAmount ?? DEFAULT_SOUND_EFFECTS.reverseStereo.flipAmount),
        0,
        1,
        DEFAULT_SOUND_EFFECTS.reverseStereo.flipAmount
      ),
    },
    acousticSpace: {
      mode,
      mix: clamp(
        Number(as?.mix ?? DEFAULT_SOUND_EFFECTS.acousticSpace.mix),
        0,
        1,
        DEFAULT_SOUND_EFFECTS.acousticSpace.mix
      ),
    },
  };
}

/**
 * Computes continuous Reverse Stereo / Pan-Flip routing matrix gains:
 * L_out = L_in * (1 - flip) + R_in * flip
 * R_out = R_in * (1 - flip) + L_in * flip
 */
export function computeReverseStereoGains(flipAmount: number): {
  ll: number;
  rl: number;
  lr: number;
  rr: number;
} {
  const f = clamp(flipAmount, 0, 1, 0);
  return {
    ll: 1 - f,
    rl: f,
    lr: f,
    rr: 1 - f,
  };
}

/**
 * Mid-Side width factor helper keeping Mid invariant at 1.0.
 */
export function computeMidSideWidthGain(widthPercent: number): {
  midGain: number;
  sideGain: number;
} {
  const clamped = clamp(widthPercent, 0, 200, 100);
  return {
    midGain: 1,
    sideGain: clamped / 100,
  };
}

/**
 * Builds an odd-symmetric tanh soft-clipping exciter curve for harmonic polish
 * exclusively applied to the Side channel.
 */
export function makeTanhExciterCurve(drive = 1.6, samples = 1025): Float32Array<ArrayBuffer> {
  const safeDrive = Math.max(0.2, Math.min(4.0, drive));
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(safeDrive);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(safeDrive * x) / norm;
  }
  return curve;
}

/**
 * Pearson phase correlation meter helper:
 * +1 = pure mono / identical phase, 0 = uncorrelated stereo, -1 = inverted phase.
 */
export function computeStereoPhaseCorrelation(
  left: ArrayLike<number>,
  right: ArrayLike<number>
): number {
  const len = Math.min(left.length, right.length);
  if (len === 0) return 1;
  let sumLR = 0;
  let sumLL = 0;
  let sumRR = 0;
  for (let i = 0; i < len; i++) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    sumLR += l * r;
    sumLL += l * l;
    sumRR += r * r;
  }
  const denom = Math.sqrt(sumLL * sumRR);
  if (denom <= 1e-12) return 1;
  return Math.max(-1, Math.min(1, sumLR / denom));
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

/**
 * Generates deterministic stereo impulse response buffers implementing each
 * Acoustic Space Mode's pre-delay, prime-number early reflection taps,
 * exponential RT60 decay envelope, and simple one-pole HF damping.
 */
export function generateAcousticImpulseResponseData(
  mode: Exclude<AcousticSpaceMode, 'off'>,
  sampleRate: number
): { left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer> } {
  const spec = ACOUSTIC_SPACE_PRESETS[mode];
  const sr = Math.max(8000, Math.round(sampleRate));
  // Cap IR length at 6.5s so memory & CPU stay responsive while preserving full Cave tail
  const durationSec = Math.min(6.5, spec.preDelayMs / 1000 + spec.rt60Sec * 1.05);
  const length = Math.max(128, Math.floor(sr * durationSec));
  const left = new Float32Array(new ArrayBuffer(length * 4));
  const right = new Float32Array(new ArrayBuffer(length * 4));

  const rand = createSeededRandom(
    mode === 'concert-arena' ? 0x1a9e7a : mode === 'cave' ? 0xca7e01 : 0xc19e3a
  );

  const preDelaySamples = Math.floor((spec.preDelayMs / 1000) * sr);
  // One-pole low-pass damping coefficient derived from target dampingHz
  const omega = (2 * Math.PI * Math.min(spec.dampingHz, sr * 0.45)) / sr;
  const alpha = Math.max(0.05, Math.min(0.99, omega / (omega + 1)));

  // Inject crisp early reflection taps panned across L/R for spatial geometry
  spec.earlyTapMs.forEach((tapMs, idx) => {
    const sampleIdx = Math.floor((tapMs / 1000) * sr);
    if (sampleIdx >= preDelaySamples && sampleIdx < length) {
      const amp = 0.65 * Math.pow(0.84, idx);
      if (idx % 2 === 0) {
        left[sampleIdx] += amp;
        right[sampleIdx] += amp * 0.25;
      } else {
        right[sampleIdx] += amp;
        left[sampleIdx] += amp * 0.25;
      }
    }
  });

  // Diffuse stereo late-reverb tail (exponential RT60 decay = -60 dB at rt60Sec => 1e-3 amplitude)
  const decayRate = Math.log(1000) / spec.rt60Sec;
  let lpL = 0;
  let lpR = 0;
  const fadeInSamples = Math.floor(0.008 * sr);

  for (let i = preDelaySamples; i < length; i++) {
    const t = (i - preDelaySamples) / sr;
    const attack = i - preDelaySamples < fadeInSamples ? (i - preDelaySamples) / fadeInSamples : 1;
    const env = Math.exp(-decayRate * t) * attack;

    // Slight decorrelated stereo noise + progressive darkening over time
    const nL = (rand() * 2 - 1) * env;
    const nR = (rand() * 2 - 1) * env;
    const timeAlpha = Math.max(0.03, alpha * Math.exp(-0.22 * t * (5000 / Math.max(3000, spec.dampingHz))));
    lpL += timeAlpha * (nL - lpL);
    lpR += timeAlpha * (nR - lpR);

    left[i] += lpL * 0.38;
    right[i] += lpR * 0.38;
  }

  // Normalize peak to -3 dBFS (0.707) so presets stay level-matched and never clip
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const aL = Math.abs(left[i]);
    const aR = Math.abs(right[i]);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }
  if (peak > 1e-6) {
    const norm = 0.707 / peak;
    for (let i = 0; i < length; i++) {
      left[i] *= norm;
      right[i] *= norm;
    }
  }

  return { left, right };
}

/**
 * Real-time Web Audio API Sound Effects Graph (completely independent of DeepField 3D):
 *   input
 *     -> [Stage 1: Premium Stereo Widener (Dry/Wet)]
 *        - M/S encode -> Mid untouched, Side -> Linkwitz-Riley HPF (120–150Hz)
 *        - Side -> modulated Haas micro-delay (5–18ms) + All-pass diffuser
 *        - Side -> tanh harmonic exciter + 8.5kHz high-shelf air shimmer
 *        - Width gain (0%–200%) -> M/S decode -> Dry/Wet mix
 *     -> [Stage 2: Glitch-Free Reverse Stereo / Pan-Flip]
 *        - Continuous L/R matrix crossfade (15ms click-free ramp)
 *     -> [Stage 3: Acoustic Space Modes (Concert Arena / Cave / Cinema Hall)]
 *        - Pre-delay -> Stereo Convolver (deterministic IR) -> Damping LPF -> Optional LFO shimmer
 *        - M/S wet separation (dry center for Cinema Hall, 130% wide tail for Arena)
 *        - Mode EQ (Arena PA 140Hz warmth, Cinema 80Hz rumble + 4kHz X-Curve)
 *     -> [Safety Soft Limiter (-1.0 dBFS)]
 *   output
 */
export class SoundEffectsDspGraph {
  public readonly input: GainNode;
  public readonly output: GainNode;

  private ctx: AudioContext;
  private settings: SoundEffectsSettings;

  // Stage 1: Premium Stereo Widener
  private swDryGain: GainNode;
  private swWetGain: GainNode;
  private swSideGain: GainNode;
  private swBassMonoHp1: BiquadFilterNode;
  private swBassMonoHp2: BiquadFilterNode;
  private swHaasDelay: DelayNode;
  private swHaasLfo: OscillatorNode;
  private swHaasLfoGain: GainNode;
  private swAllpass: BiquadFilterNode;
  private swExciter: WaveShaperNode;
  private swExciterDry: GainNode;
  private swExciterWet: GainNode;
  private swAirShelf: BiquadFilterNode;
  private swOutSum: GainNode;

  // Stage 2: Glitch-Free Reverse Stereo
  private revLL: GainNode;
  private revRL: GainNode;
  private revLR: GainNode;
  private revRR: GainNode;
  private revMerge: ChannelMergerNode;

  // Stage 3: Acoustic Space Mode
  private spDryGain: GainNode;
  private spWetMaster: GainNode;
  private spPreDelay: DelayNode;
  private spConvolver: ConvolverNode;
  private spDampFilter: BiquadFilterNode;
  private spLfoDelay: DelayNode;
  private spLfo: OscillatorNode;
  private spLfoGain: GainNode;
  private spMidWetGain: GainNode;
  private spSideWetGain: GainNode;
  private spLowEq: BiquadFilterNode;
  private spHighEq: BiquadFilterNode;
  private spLimiter: DynamicsCompressorNode;
  private irCache = new Map<Exclude<AcousticSpaceMode, 'off'>, AudioBuffer>();
  private activeIrMode: AcousticSpaceMode = 'off';

  constructor(ctx: AudioContext, initialSettings: SoundEffectsSettings) {
    this.ctx = ctx;
    this.settings = sanitizeSoundEffectsSettings(initialSettings);

    this.input = ctx.createGain();
    this.output = ctx.createGain();

    // --- Stage 1: Premium Stereo Widener ---
    this.swDryGain = ctx.createGain();
    this.swWetGain = ctx.createGain();
    this.swOutSum = ctx.createGain();

    this.input.connect(this.swDryGain);
    this.swDryGain.connect(this.swOutSum);

    const swSplit = ctx.createChannelSplitter(2);
    this.input.connect(swSplit);

    // M = 0.5*(L+R), S = 0.5*(L-R)
    const midBus = ctx.createGain();
    const lToMid = ctx.createGain();
    lToMid.gain.value = 0.5;
    const rToMid = ctx.createGain();
    rToMid.gain.value = 0.5;
    swSplit.connect(lToMid, 0);
    swSplit.connect(rToMid, 1);
    lToMid.connect(midBus);
    rToMid.connect(midBus);

    const sideIn = ctx.createGain();
    const lToSide = ctx.createGain();
    lToSide.gain.value = 0.5;
    const rToSide = ctx.createGain();
    rToSide.gain.value = -0.5;
    swSplit.connect(lToSide, 0);
    swSplit.connect(rToSide, 1);
    lToSide.connect(sideIn);
    rToSide.connect(sideIn);

    // 4th-order Linkwitz-Riley HPF (two cascaded 2nd-order Butterworth Q=0.7071)
    this.swBassMonoHp1 = ctx.createBiquadFilter();
    this.swBassMonoHp1.type = 'highpass';
    this.swBassMonoHp1.Q.value = Math.SQRT1_2;
    this.swBassMonoHp2 = ctx.createBiquadFilter();
    this.swBassMonoHp2.type = 'highpass';
    this.swBassMonoHp2.Q.value = Math.SQRT1_2;

    // Subtle modulated Haas micro-delay (5–18 ms) + all-pass phase diffuser on Side
    this.swHaasDelay = ctx.createDelay(0.05);
    this.swHaasLfo = ctx.createOscillator();
    this.swHaasLfo.type = 'sine';
    this.swHaasLfo.frequency.value = 0.28;
    this.swHaasLfoGain = ctx.createGain();
    this.swHaasLfoGain.gain.value = 0.00035; // ±0.35ms gentle motion
    this.swHaasLfo.connect(this.swHaasLfoGain);
    this.swHaasLfoGain.connect(this.swHaasDelay.delayTime);
    this.swHaasLfo.start();

    this.swAllpass = ctx.createBiquadFilter();
    this.swAllpass.type = 'allpass';
    this.swAllpass.frequency.value = 1400;
    this.swAllpass.Q.value = 0.7;

    // Harmonic exciter (tanh soft-clipping) + high-shelf shimmer exclusively on Side
    this.swExciterDry = ctx.createGain();
    this.swExciterWet = ctx.createGain();
    const exciterSum = ctx.createGain();
    this.swExciter = ctx.createWaveShaper();
    this.swExciter.curve = makeTanhExciterCurve(1.6);
    this.swExciter.oversample = '2x';

    this.swAirShelf = ctx.createBiquadFilter();
    this.swAirShelf.type = 'highshelf';
    this.swAirShelf.frequency.value = 8500;

    this.swSideGain = ctx.createGain();

    sideIn.connect(this.swBassMonoHp1);
    this.swBassMonoHp1.connect(this.swBassMonoHp2);
    this.swBassMonoHp2.connect(this.swHaasDelay);
    this.swHaasDelay.connect(this.swAllpass);

    this.swAllpass.connect(this.swExciterDry);
    this.swExciterDry.connect(exciterSum);
    this.swAllpass.connect(this.swExciter);
    this.swExciter.connect(this.swExciterWet);
    this.swExciterWet.connect(exciterSum);

    exciterSum.connect(this.swAirShelf);
    this.swAirShelf.connect(this.swSideGain);

    // M/S decode: L = M + S, R = M - S
    const swMerge = ctx.createChannelMerger(2);
    const invSide = ctx.createGain();
    invSide.gain.value = -1;
    midBus.connect(swMerge, 0, 0);
    midBus.connect(swMerge, 0, 1);
    this.swSideGain.connect(swMerge, 0, 0);
    this.swSideGain.connect(invSide);
    invSide.connect(swMerge, 0, 1);

    swMerge.connect(this.swWetGain);
    this.swWetGain.connect(this.swOutSum);

    // --- Stage 2: Glitch-Free Reverse Stereo / Continuous Pan-Flip ---
    const revSplit = ctx.createChannelSplitter(2);
    this.revMerge = ctx.createChannelMerger(2);
    this.revLL = ctx.createGain();
    this.revRL = ctx.createGain();
    this.revLR = ctx.createGain();
    this.revRR = ctx.createGain();

    this.swOutSum.connect(revSplit);
    revSplit.connect(this.revLL, 0);
    revSplit.connect(this.revRL, 1);
    this.revLL.connect(this.revMerge, 0, 0);
    this.revRL.connect(this.revMerge, 0, 0);

    revSplit.connect(this.revLR, 0);
    revSplit.connect(this.revRR, 1);
    this.revLR.connect(this.revMerge, 0, 1);
    this.revRR.connect(this.revMerge, 0, 1);

    // --- Stage 3: Acoustic Space Mode (Arena / Cave / Cinema) ---
    this.spDryGain = ctx.createGain();
    this.spWetMaster = ctx.createGain();
    this.spPreDelay = ctx.createDelay(0.15);
    this.spConvolver = ctx.createConvolver();
    this.spConvolver.normalize = false;
    this.spDampFilter = ctx.createBiquadFilter();
    this.spDampFilter.type = 'lowpass';
    this.spDampFilter.Q.value = 0.707;

    this.spLfoDelay = ctx.createDelay(0.02);
    this.spLfoDelay.delayTime.value = 0.004;
    this.spLfo = ctx.createOscillator();
    this.spLfo.type = 'sine';
    this.spLfo.frequency.value = 0.2;
    this.spLfoGain = ctx.createGain();
    this.spLfoGain.gain.value = 0;
    this.spLfo.connect(this.spLfoGain);
    this.spLfoGain.connect(this.spLfoDelay.delayTime);
    this.spLfo.start();

    // Wet tail M/S separation (dry center for Cinema Hall, wide tail for Arena/Cave)
    const wetSplit = ctx.createChannelSplitter(2);
    const wetMidSum = ctx.createGain();
    const wL2M = ctx.createGain();
    wL2M.gain.value = 0.5;
    const wR2M = ctx.createGain();
    wR2M.gain.value = 0.5;
    wetSplit.connect(wL2M, 0);
    wetSplit.connect(wR2M, 1);
    wL2M.connect(wetMidSum);
    wR2M.connect(wetMidSum);

    const wetSideSum = ctx.createGain();
    const wL2S = ctx.createGain();
    wL2S.gain.value = 0.5;
    const wR2S = ctx.createGain();
    wR2S.gain.value = -0.5;
    wetSplit.connect(wL2S, 0);
    wetSplit.connect(wR2S, 1);
    wL2S.connect(wetSideSum);
    wR2S.connect(wetSideSum);

    this.spMidWetGain = ctx.createGain();
    this.spSideWetGain = ctx.createGain();
    wetMidSum.connect(this.spMidWetGain);
    wetSideSum.connect(this.spSideWetGain);

    const wetMerge = ctx.createChannelMerger(2);
    const wetInvSide = ctx.createGain();
    wetInvSide.gain.value = -1;
    this.spMidWetGain.connect(wetMerge, 0, 0);
    this.spMidWetGain.connect(wetMerge, 0, 1);
    this.spSideWetGain.connect(wetMerge, 0, 0);
    this.spSideWetGain.connect(wetInvSide);
    wetInvSide.connect(wetMerge, 0, 1);

    // Acoustic Space Mode tonal EQ (Arena PA sub warmth / Cinema X-Curve)
    this.spLowEq = ctx.createBiquadFilter();
    this.spLowEq.type = 'lowshelf';
    this.spLowEq.frequency.value = 80;
    this.spLowEq.gain.value = 0;

    this.spHighEq = ctx.createBiquadFilter();
    this.spHighEq.type = 'highshelf';
    this.spHighEq.frequency.value = 4000;
    this.spHighEq.gain.value = 0;

    const spSum = ctx.createGain();
    this.revMerge.connect(this.spDryGain);
    this.spDryGain.connect(this.spLowEq);

    this.revMerge.connect(this.spPreDelay);
    this.spPreDelay.connect(this.spLfoDelay);
    this.spLfoDelay.connect(this.spConvolver);
    this.spConvolver.connect(this.spDampFilter);
    this.spDampFilter.connect(wetSplit);
    wetMerge.connect(this.spWetMaster);
    this.spWetMaster.connect(spSum);
    spSum.connect(this.spLowEq);

    // Safety soft-limiter to prevent clipping when width or reverb is pushed high
    this.spLimiter = ctx.createDynamicsCompressor();
    this.spLimiter.threshold.value = -1.0;
    this.spLimiter.knee.value = 6;
    this.spLimiter.ratio.value = 16;
    this.spLimiter.attack.value = 0.001;
    this.spLimiter.release.value = 0.08;

    this.spLowEq.connect(this.spHighEq);
    this.spHighEq.connect(this.spLimiter);
    this.spLimiter.connect(this.output);

    this.applySettings(this.settings);
  }

  private getOrCreateImpulseBuffer(mode: Exclude<AcousticSpaceMode, 'off'>): AudioBuffer {
    const existing = this.irCache.get(mode);
    if (existing) return existing;
    const { left, right } = generateAcousticImpulseResponseData(mode, this.ctx.sampleRate);
    const buf = this.ctx.createBuffer(2, left.length, this.ctx.sampleRate);
    buf.getChannelData(0).set(left);
    buf.getChannelData(1).set(right);
    this.irCache.set(mode, buf);
    return buf;
  }

  public applySettings(next: SoundEffectsSettings) {
    this.settings = sanitizeSoundEffectsSettings(next);
    const now = this.ctx.currentTime;
    const rampTau = 0.025;

    // 1. Stereo Widener
    const sw = this.settings.stereoWidener;
    const wet = sw.enabled ? sw.mix : 0;
    this.swDryGain.gain.setTargetAtTime(1 - wet, now, rampTau);
    this.swWetGain.gain.setTargetAtTime(wet, now, rampTau);

    const { sideGain } = computeMidSideWidthGain(sw.widthPercent);
    this.swSideGain.gain.setTargetAtTime(sideGain, now, rampTau);

    this.swBassMonoHp1.frequency.setTargetAtTime(sw.bassMonoCutoffHz, now, rampTau);
    this.swBassMonoHp2.frequency.setTargetAtTime(sw.bassMonoCutoffHz, now, rampTau);

    this.swHaasDelay.delayTime.setTargetAtTime(sw.haasDelayMs / 1000, now, 0.04);
    this.swExciterDry.gain.setTargetAtTime(1 - sw.airShimmer * 0.35, now, rampTau);
    this.swExciterWet.gain.setTargetAtTime(sw.airShimmer * 0.35, now, rampTau);
    // Air high-shelf boost: +1.5dB to +3.0dB scaled by airShimmer
    const airBoostDb = sw.airShimmer > 0.01 ? 1.5 + sw.airShimmer * 1.5 : 0;
    this.swAirShelf.gain.setTargetAtTime(airBoostDb, now, rampTau);

    // 2. Glitch-Free Reverse Stereo / Continuous Pan-Flip (exact 15ms linear crossfade)
    const revGains = computeReverseStereoGains(this.settings.reverseStereo.flipAmount);
    const endAt = now + REVERSE_STEREO_CROSSFADE_SEC;
    this.revLL.gain.cancelScheduledValues(now);
    this.revRL.gain.cancelScheduledValues(now);
    this.revLR.gain.cancelScheduledValues(now);
    this.revRR.gain.cancelScheduledValues(now);
    this.revLL.gain.setValueAtTime(this.revLL.gain.value, now);
    this.revRL.gain.setValueAtTime(this.revRL.gain.value, now);
    this.revLR.gain.setValueAtTime(this.revLR.gain.value, now);
    this.revRR.gain.setValueAtTime(this.revRR.gain.value, now);
    this.revLL.gain.linearRampToValueAtTime(revGains.ll, endAt);
    this.revRL.gain.linearRampToValueAtTime(revGains.rl, endAt);
    this.revLR.gain.linearRampToValueAtTime(revGains.lr, endAt);
    this.revRR.gain.linearRampToValueAtTime(revGains.rr, endAt);

    // 3. Acoustic Space Mode
    const as = this.settings.acousticSpace;
    if (as.mode === 'off') {
      this.spDryGain.gain.setTargetAtTime(1, now, 0.04);
      this.spWetMaster.gain.setTargetAtTime(0, now, 0.04);
      this.spLowEq.gain.setTargetAtTime(0, now, 0.04);
      this.spHighEq.gain.setTargetAtTime(0, now, 0.04);
      this.spLfoGain.gain.setTargetAtTime(0, now, 0.04);
      this.activeIrMode = 'off';
    } else {
      const spec = ACOUSTIC_SPACE_PRESETS[as.mode];
      if (this.activeIrMode !== as.mode) {
        this.spConvolver.buffer = this.getOrCreateImpulseBuffer(as.mode);
        this.activeIrMode = as.mode;
      }
      this.spPreDelay.delayTime.setTargetAtTime(spec.preDelayMs / 1000, now, 0.04);
      this.spDampFilter.frequency.setTargetAtTime(spec.dampingHz, now, 0.04);
      this.spMidWetGain.gain.setTargetAtTime(spec.midWetGain, now, 0.04);
      this.spSideWetGain.gain.setTargetAtTime(spec.sideWetGain, now, 0.04);

      this.spDryGain.gain.setTargetAtTime(1 - as.mix * 0.14, now, 0.04);
      this.spWetMaster.gain.setTargetAtTime(as.mix * 1.15, now, 0.04);

      this.spLfo.frequency.setTargetAtTime(spec.lfoRateHz || 0.2, now, 0.04);
      this.spLfoGain.gain.setTargetAtTime(spec.lfoDepthMs / 1000, now, 0.04);

      if (spec.lowBoostHz && spec.lowBoostDb) {
        this.spLowEq.type = as.mode === 'concert-arena' ? 'peaking' : 'lowshelf';
        this.spLowEq.frequency.setTargetAtTime(spec.lowBoostHz, now, 0.04);
        this.spLowEq.Q.setTargetAtTime(0.9, now, 0.04);
        this.spLowEq.gain.setTargetAtTime(spec.lowBoostDb * (0.4 + 0.6 * as.mix), now, 0.04);
      } else {
        this.spLowEq.gain.setTargetAtTime(0, now, 0.04);
      }

      if (spec.highShelfHz && spec.highShelfDb) {
        this.spHighEq.frequency.setTargetAtTime(spec.highShelfHz, now, 0.04);
        this.spHighEq.gain.setTargetAtTime(spec.highShelfDb * (0.4 + 0.6 * as.mix), now, 0.04);
      } else {
        this.spHighEq.gain.setTargetAtTime(0, now, 0.04);
      }
    }
  }
}
