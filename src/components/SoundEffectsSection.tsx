import {
  ArrowLeftRight,
  Check,
  Maximize2,
  RotateCcw,
  Waves,
} from 'lucide-react';
import {
  ACOUSTIC_SPACE_LIST,
  DEFAULT_SOUND_EFFECTS,
} from '../audio/soundEffectsDsp';
import {
  AcousticSpaceMode,
  SoundEffectsSettings,
} from '../types/music';

interface SoundEffectsSectionProps {
  soundEffects: SoundEffectsSettings;
  isDark: boolean;
  onChange: (next: SoundEffectsSettings) => void;
  showWidener: boolean;
  showReverseStereo: boolean;
  showAcousticSpace: boolean;
  wrapSection?: (node: React.ReactNode) => React.ReactNode;
}

export function SoundEffectsSection({
  soundEffects,
  isDark,
  onChange,
  showWidener,
  showReverseStereo,
  showAcousticSpace,
  wrapSection,
}: SoundEffectsSectionProps) {
  const inactiveTrack = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(23,33,58,0.12)';
  const makeTrackBg = (val: number, min: number, max: number) => {
    const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
    return `linear-gradient(90deg, var(--accent-primary) ${pct}%, ${inactiveTrack} ${pct}%)`;
  };

  const sw = soundEffects.stereoWidener;
  const rs = soundEffects.reverseStereo;
  const as = soundEffects.acousticSpace;

  const updateSw = (patch: Partial<SoundEffectsSettings['stereoWidener']>) =>
    onChange({
      ...soundEffects,
      stereoWidener: { ...sw, ...patch },
    });

  const updateRs = (flipAmount: number) =>
    onChange({
      ...soundEffects,
      reverseStereo: { flipAmount },
    });

  const updateAs = (patch: Partial<SoundEffectsSettings['acousticSpace']>) =>
    onChange({
      ...soundEffects,
      acousticSpace: { ...as, ...patch },
    });

  const wrap = (node: React.ReactNode) => (wrapSection ? wrapSection(node) : node);

  const flipLabel =
    rs.flipAmount <= 0.02
      ? 'Normal Stereo'
      : rs.flipAmount >= 0.98
        ? 'Full Reverse'
        : Math.abs(rs.flipAmount - 0.5) <= 0.02
          ? 'Pure Mono'
          : `${Math.round(rs.flipAmount * 100)}% Flipped`;

  return (
    <>
      {/* Independent Effect 1: Premium Stereo Widener */}
      {showWidener &&
        wrap(
          <section className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Maximize2 size={15} className="text-accent" aria-hidden="true" />
                  <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                    Stereo Widener
                  </h2>
                </div>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                  Mid-Side matrix widening with Linkwitz-Riley bass mono-maker, modulated Haas delay, and side harmonic air shimmer.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => updateSw(DEFAULT_SOUND_EFFECTS.stereoWidener)}
                  title="Reset Stereo Widener defaults"
                  className="glass-btn px-2.5 py-1.5 rounded-full text-[11.5px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sw.enabled}
                  onClick={() => updateSw({ enabled: !sw.enabled })}
                  className={`cursor-spotlight px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 transition-all ${
                    sw.enabled ? 'accent-btn' : 'glass-btn text-[var(--text-secondary)]'
                  }`}
                >
                  {sw.enabled ? 'Widener On' : 'Widener Off'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 pt-2 border-t border-[var(--border-subtle)]">
              <label className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--text-primary)]">Width</span>
                  <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                    {Math.round(sw.widthPercent)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={sw.widthPercent}
                  aria-label="Stereo widener width percentage"
                  onChange={(e) => updateSw({ widthPercent: Number(e.target.value) })}
                  className="beats-slider w-full"
                  style={{
                    background: makeTrackBg(sw.widthPercent, 0, 200),
                    height: '4px',
                    borderRadius: '999px',
                  }}
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Bass Mono Cutoff
                  </span>
                  <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                    {Math.round(sw.bassMonoCutoffHz)} Hz
                  </span>
                </div>
                <input
                  type="range"
                  min={120}
                  max={150}
                  step={1}
                  value={sw.bassMonoCutoffHz}
                  aria-label="Stereo widener bass mono cutoff frequency"
                  onChange={(e) =>
                    updateSw({ bassMonoCutoffHz: Number(e.target.value) })
                  }
                  className="beats-slider w-full"
                  style={{
                    background: makeTrackBg(sw.bassMonoCutoffHz, 120, 150),
                    height: '4px',
                    borderRadius: '999px',
                  }}
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Haas Micro-Delay
                  </span>
                  <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                    {sw.haasDelayMs.toFixed(1)} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={18}
                  step={0.5}
                  value={sw.haasDelayMs}
                  aria-label="Stereo widener Haas micro-delay"
                  onChange={(e) => updateSw({ haasDelayMs: Number(e.target.value) })}
                  className="beats-slider w-full"
                  style={{
                    background: makeTrackBg(sw.haasDelayMs, 5, 18),
                    height: '4px',
                    borderRadius: '999px',
                  }}
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Air &amp; Shimmer
                  </span>
                  <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                    {Math.round(sw.airShimmer * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={sw.airShimmer}
                  aria-label="Stereo widener air and shimmer amount"
                  onChange={(e) => updateSw({ airShimmer: Number(e.target.value) })}
                  className="beats-slider w-full"
                  style={{
                    background: makeTrackBg(sw.airShimmer, 0, 1),
                    height: '4px',
                    borderRadius: '999px',
                  }}
                />
              </label>

              <label className="space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Dry / Wet Mix
                  </span>
                  <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                    {Math.round(sw.mix * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={sw.mix}
                  aria-label="Stereo widener dry wet mix"
                  onChange={(e) => updateSw({ mix: Number(e.target.value) })}
                  className="beats-slider w-full"
                  style={{
                    background: makeTrackBg(sw.mix, 0, 1),
                    height: '4px',
                    borderRadius: '999px',
                  }}
                />
              </label>
            </div>
          </section>
        )}

      {/* Independent Effect 2: Glitch-Free Reverse Stereo / Pan-Flip */}
      {showReverseStereo &&
        wrap(
          <section className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ArrowLeftRight size={15} className="text-accent" aria-hidden="true" />
                  <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                    Reverse Stereo
                  </h2>
                </div>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                  Click-free 15ms crossfaded channel swap and continuous pan-flip control (0.5 sums to pure mono).
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] shrink-0">
                {[
                  { label: 'Normal', value: 0 },
                  { label: 'Mono', value: 0.5 },
                  { label: 'Reverse', value: 1 },
                ].map((opt) => {
                  const active = Math.abs(rs.flipAmount - opt.value) <= 0.02;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => updateRs(opt.value)}
                      aria-pressed={active}
                      className={`cursor-spotlight px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-colors ${
                        active
                          ? 'active-nav-item shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[var(--text-primary)]">
                  Stereo Flip Amount
                </span>
                <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                  {flipLabel} ({rs.flipAmount.toFixed(2)})
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={rs.flipAmount}
                aria-label="Reverse stereo pan-flip amount"
                onChange={(e) => updateRs(Number(e.target.value))}
                className="beats-slider w-full"
                style={{
                  background: makeTrackBg(rs.flipAmount, 0, 1),
                  height: '4px',
                  borderRadius: '999px',
                }}
              />
            </label>
          </section>
        )}

      {/* Independent Effect 3: Acoustic Space Modes */}
      {showAcousticSpace &&
        wrap(
          <section className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Waves size={15} className="text-accent" aria-hidden="true" />
                  <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                    Acoustic Space Modes
                  </h2>
                </div>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                  Independent room reverb spaces with custom pre-delay, damping, early reflections, and Mid-Side separation.
                </p>
              </div>
              {as.mode !== 'off' && (
                <button
                  type="button"
                  onClick={() => updateAs({ mode: 'off' })}
                  className="glass-btn px-3 py-1.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap shrink-0"
                >
                  Turn off
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(
                [
                  {
                    id: 'off' as AcousticSpaceMode,
                    label: 'Off',
                    meta: 'Direct signal only',
                  },
                  ...ACOUSTIC_SPACE_LIST.map((preset) => ({
                    id: preset.id as AcousticSpaceMode,
                    label: preset.label,
                    meta: `${preset.preDelayMs}ms · ${preset.rt60Sec.toFixed(1)}s · ${(preset.dampingHz / 1000).toFixed(1)}kHz`,
                  })),
                ] as const
              ).map((item) => {
                const active = as.mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updateAs({ mode: item.id })}
                    aria-pressed={active}
                    className={`cursor-spotlight p-3 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-[0_0_16px_-8px_var(--accent-glow)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 hover:border-[var(--accent-border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                        {item.label}
                      </span>
                      {active && (
                        <Check size={12} strokeWidth={3} className="text-accent shrink-0" />
                      )}
                    </div>
                    <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5 tabular-nums truncate">
                      {item.meta}
                    </p>
                  </button>
                );
              })}
            </div>

            {as.mode !== 'off' && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Space Wet Mix
                    </span>
                    <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                      {Math.round(as.mix * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={as.mix}
                    aria-label="Acoustic space wet mix"
                    onChange={(e) => updateAs({ mix: Number(e.target.value) })}
                    className="beats-slider w-full"
                    style={{
                      background: makeTrackBg(as.mix, 0, 1),
                      height: '4px',
                      borderRadius: '999px',
                    }}
                  />
                </label>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {ACOUSTIC_SPACE_LIST.find((p) => p.id === as.mode)?.tagline}.
                </p>
              </div>
            )}
          </section>
        )}
    </>
  );
}
