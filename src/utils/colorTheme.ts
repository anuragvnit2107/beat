import { AccentPresetId, SurfaceStyle, ThemeMode } from '../types/music';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface AlbumPalette {
  dominant: RgbColor;
  accent: RgbColor;
  secondary: RgbColor;
}

export interface AccentPreset {
  id: Exclude<AccentPresetId, 'custom'>;
  label: string;
  hex: string;
  secondaryHex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: 'orange', label: 'Orange', hex: '#ff7a1a', secondaryHex: '#ffb020' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b', secondaryHex: '#fb7185' },
  { id: 'coral', label: 'Coral', hex: '#ff5a5f', secondaryHex: '#ff9a62' },
  { id: 'crimson', label: 'Crimson', hex: '#ef4444', secondaryHex: '#f97316' },
  { id: 'rose', label: 'Rose', hex: '#ec4899', secondaryHex: '#a855f7' },
  { id: 'violet', label: 'Violet', hex: '#8b5cf6', secondaryHex: '#3b82f6' },
  { id: 'indigo', label: 'Indigo', hex: '#6366f1', secondaryHex: '#06b6d4' },
  { id: 'blue', label: 'Blue', hex: '#2589ff', secondaryHex: '#8b73f5' },
  { id: 'teal', label: 'Teal', hex: '#14b8a6', secondaryHex: '#38bdf8' },
  { id: 'emerald', label: 'Emerald', hex: '#10b981', secondaryHex: '#06b6d4' },
];

export function hexToRgb(hex: string): RgbColor {
  const cleaned = hex.trim().replace(/^#/, '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    return { r: 255, g: 122, b: 26 }; // Safe Sunset Orange default
  }
  const n = parseInt(expanded, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

export function rgbToHsl({ r, g, b }: RgbColor): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: h * 360, s, l };
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hh = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ln - c / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hh < 60) [rp, gp, bp] = [c, x, 0];
  else if (hh < 120) [rp, gp, bp] = [x, c, 0];
  else if (hh < 180) [rp, gp, bp] = [0, c, x];
  else if (hh < 240) [rp, gp, bp] = [0, x, c];
  else if (hh < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function toRgbString({ r, g, b }: RgbColor): string {
  return `rgb(${r}, ${g}, ${b})`;
}

export function toRgbaString({ r, g, b }: RgbColor, alpha: number): string {
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

/**
 * Generates a cohesive AlbumPalette from any chosen accent preset or custom hex color.
 */
export function buildPresetPalette(
  presetId: AccentPresetId,
  customHex = '#ff7a1a'
): AlbumPalette {
  if (presetId === 'custom') {
    const accent = hexToRgb(customHex);
    const hsl = rgbToHsl(accent);
    const secondary = hslToRgb(
      hsl.h + 36,
      Math.max(0.55, Math.min(0.92, hsl.s)),
      Math.max(0.45, Math.min(0.65, hsl.l + 0.06))
    );
    const dominant = hslToRgb(hsl.h, Math.min(0.68, hsl.s * 0.72), Math.max(0.28, Math.min(0.5, hsl.l)));
    return { dominant, accent, secondary };
  }

  const preset = ACCENT_PRESETS.find((p) => p.id === presetId) || ACCENT_PRESETS[0];
  const accent = hexToRgb(preset.hex);
  const secondary = hexToRgb(preset.secondaryHex);
  const accHsl = rgbToHsl(accent);
  const dominant = hslToRgb(accHsl.h, Math.min(0.7, accHsl.s * 0.7), 0.36);
  return { dominant, accent, secondary };
}

/**
 * Pure palette extractor from raw RGBA pixel buffer (e.g., from a 32x32 canvas).
 * Prefers rich, vibrant mid-tone colors so pure black/white frames never wash out the UI.
 */
export function extractPaletteFromRgba(pixels: Uint8ClampedArray | number[]): AlbumPalette {
  const buckets = new Map<
    string,
    { count: number; rSum: number; gSum: number; bSum: number; scoreSum: number }
  >();

  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const a = pixels[i + 3];
    if (a < 180) continue;
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];

    const { s, l } = rgbToHsl({ r, g, b });
    if (l < 0.06 || l > 0.94) continue;

    const rq = Math.floor(r / 24);
    const gq = Math.floor(g / 24);
    const bq = Math.floor(b / 24);
    const key = `${rq}:${gq}:${bq}`;

    const vibrancyWeight = 0.25 + s * 2.1 + (1 - Math.abs(l - 0.48) * 1.8);
    const entry = buckets.get(key) || { count: 0, rSum: 0, gSum: 0, bSum: 0, scoreSum: 0 };
    entry.count += 1;
    entry.rSum += r;
    entry.gSum += g;
    entry.bSum += b;
    entry.scoreSum += Math.max(0.1, vibrancyWeight);
    buckets.set(key, entry);
  }

  if (buckets.size === 0) {
    return buildPresetPalette('orange');
  }

  const rankedByCount = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  const rankedByScore = Array.from(buckets.values()).sort(
    (a, b) => b.scoreSum * Math.sqrt(b.count) - a.scoreSum * Math.sqrt(a.count)
  );

  const avg = (e: { count: number; rSum: number; gSum: number; bSum: number }): RgbColor => ({
    r: Math.round(e.rSum / e.count),
    g: Math.round(e.gSum / e.count),
    b: Math.round(e.bSum / e.count),
  });

  const dominant = avg(rankedByCount[0]);
  const accentRaw = avg(rankedByScore[0]);
  const accentHsl = rgbToHsl(accentRaw);

  let secondaryRaw: RgbColor | null = null;
  for (const candidate of rankedByScore.slice(1, 16)) {
    const c = avg(candidate);
    const hDiff = Math.abs(rgbToHsl(c).h - accentHsl.h);
    const wrapped = Math.min(hDiff, 360 - hDiff);
    if (wrapped >= 30) {
      secondaryRaw = c;
      break;
    }
  }
  const secondary = secondaryRaw
    ? secondaryRaw
    : hslToRgb(
        accentHsl.h + 42,
        Math.max(0.45, Math.min(0.88, accentHsl.s)),
        Math.max(0.4, Math.min(0.64, accentHsl.l))
      );

  return { dominant, accent: accentRaw, secondary };
}

/**
 * Computes WCAG-safe CSS custom properties for all 6 theme combinations:
 * Pitch Light / Pitch Dark, Translucent Light / Translucent Dark, Liquid Glass Light / Liquid Glass Dark.
 * Automatically adjusts accent saturation and lightness for crisp legibility on both light and dark canvases.
 */
export function buildDynamicThemeVars(
  palette: AlbumPalette,
  theme: ThemeMode,
  surfaceStyle: SurfaceStyle = 'liquid-glass'
): Record<string, string> {
  const accHsl = rgbToHsl(palette.accent);
  const secHsl = rgbToHsl(palette.secondary);
  const domHsl = rgbToHsl(palette.dominant);

  if (theme === 'dark') {
    const accentSat = Math.min(0.94, Math.max(0.68, accHsl.s));
    const accentUi = hslToRgb(accHsl.h, accentSat, 0.58);
    const accentBright = hslToRgb(accHsl.h, Math.min(0.96, accentSat + 0.04), 0.68);
    const secondaryUi = hslToRgb(secHsl.h, Math.min(0.88, Math.max(0.56, secHsl.s)), 0.56);
    const navTint = hslToRgb(accHsl.h, Math.min(0.75, Math.max(0.4, accHsl.s)), 0.46);
    const lyricTint = hslToRgb(accHsl.h, Math.min(0.82, Math.max(0.46, accHsl.s)), 0.44);
    const btnStart = hslToRgb(accHsl.h, Math.min(0.92, Math.max(0.62, accHsl.s)), 0.52);
    const btnEnd = hslToRgb(secHsl.h, Math.min(0.88, Math.max(0.54, secHsl.s)), 0.44);

    if (surfaceStyle === 'pitch') {
      return {
        '--ambient-glow-1': 'transparent',
        '--ambient-glow-2': 'transparent',
        '--ambient-glow-3': 'transparent',
        '--ambient-base-a': '#000000',
        '--ambient-base-b': '#131313',
        '--bg-canvas': '#000000',
        '--bg-window': '#050505',
        '--bg-sidebar': '#000000',
        '--bg-surface': '#0a0a0a',
        '--bg-surface-strong': '#121212',
        '--bg-surface-muted': '#171717',
        '--border-glass': 'rgba(255, 255, 255, 0.08)',
        '--border-subtle': 'rgba(255, 255, 255, 0.08)',
        '--surface-blur': '0px',
        '--surface-saturate': '100%',
        '--accent-primary': toRgbString(accentUi),
        '--accent-blue': toRgbString(accentUi),
        '--accent-bright': toRgbString(accentBright),
        '--accent-violet': toRgbString(secondaryUi),
        '--accent-soft': toRgbaString(accentUi, 0.2),
        '--accent-glow': toRgbaString(accentUi, 0.55),
        '--accent-glow-strong': toRgbaString(accentBright, 0.78),
        '--accent-border': toRgbaString(accentUi, 0.52),
        '--accent-text': toRgbString(accentBright),
        '--accent-nav-bg': `linear-gradient(90deg, ${toRgbaString(navTint, 0.34)} 0%, ${toRgbaString(secondaryUi, 0.08)} 100%)`,
        '--accent-nav-text': '#ffffff',
        '--accent-lyric-bg': `linear-gradient(90deg, ${toRgbaString(lyricTint, 0.48)} 0%, ${toRgbaString(secondaryUi, 0.28)} 100%)`,
        '--accent-lyric-border': toRgbaString(accentUi, 0.5),
        '--accent-lyric-text': '#ffffff',
        '--accent-btn-bg': `linear-gradient(135deg, ${toRgbString(btnStart)} 0%, ${toRgbString(btnEnd)} 100%)`,
        '--accent-btn-shadow': `0 8px 24px -6px ${toRgbaString(accentUi, 0.45)}`,
        '--accent-artwork-shadow': `0 22px 54px -10px ${toRgbaString(accentUi, 0.34)}, 0 12px 30px -12px rgba(0,0,0,0.9)`,
        '--visualizer-bar-active': toRgbString(accentUi),
        '--visualizer-bar': toRgbaString(accentUi, 0.34),
        '--spotlight-color': toRgbaString(accentUi, 0.22),
      };
    }

    if (surfaceStyle === 'translucent') {
      const deepBase = hslToRgb(domHsl.h, Math.min(0.45, Math.max(0.22, domHsl.s * 0.65)), 0.08);
      const midBase = hslToRgb(secHsl.h, Math.min(0.4, Math.max(0.18, secHsl.s * 0.55)), 0.12);
      return {
        '--ambient-glow-1': toRgbaString(accentUi, 0.42),
        '--ambient-glow-2': toRgbaString(secondaryUi, 0.36),
        '--ambient-glow-3': toRgbaString(palette.dominant, 0.32),
        '--ambient-base-a': toRgbString(deepBase),
        '--ambient-base-b': toRgbString(midBase),
        '--bg-canvas': toRgbString(deepBase),
        '--bg-window': toRgbaString(deepBase, 0.54),
        '--bg-sidebar': toRgbaString(deepBase, 0.42),
        '--bg-surface': toRgbaString(midBase, 0.38),
        '--bg-surface-strong': toRgbaString(deepBase, 0.84),
        '--bg-surface-muted': toRgbaString(midBase, 0.48),
        '--border-glass': 'rgba(255, 255, 255, 0.14)',
        '--border-subtle': 'rgba(255, 255, 255, 0.11)',
        '--surface-blur': '30px',
        '--surface-saturate': '175%',
        '--accent-primary': toRgbString(accentUi),
        '--accent-blue': toRgbString(accentUi),
        '--accent-bright': toRgbString(accentBright),
        '--accent-violet': toRgbString(secondaryUi),
        '--accent-soft': toRgbaString(accentUi, 0.28),
        '--accent-glow': toRgbaString(accentUi, 0.62),
        '--accent-glow-strong': toRgbaString(accentBright, 0.84),
        '--accent-border': toRgbaString(accentUi, 0.58),
        '--accent-text': toRgbString(accentBright),
        '--accent-nav-bg': `linear-gradient(90deg, ${toRgbaString(navTint, 0.48)} 0%, ${toRgbaString(secondaryUi, 0.2)} 100%)`,
        '--accent-nav-text': '#ffffff',
        '--accent-lyric-bg': `linear-gradient(90deg, ${toRgbaString(lyricTint, 0.58)} 0%, ${toRgbaString(secondaryUi, 0.38)} 100%)`,
        '--accent-lyric-border': toRgbaString(accentUi, 0.55),
        '--accent-lyric-text': '#ffffff',
        '--accent-btn-bg': `linear-gradient(135deg, ${toRgbString(btnStart)} 0%, ${toRgbString(btnEnd)} 100%)`,
        '--accent-btn-shadow': `0 10px 28px -6px ${toRgbaString(accentUi, 0.5)}`,
        '--accent-artwork-shadow': `0 24px 60px -10px ${toRgbaString(accentUi, 0.5)}, 0 12px 30px -12px rgba(0,0,0,0.75)`,
        '--visualizer-bar-active': toRgbString(accentUi),
        '--visualizer-bar': toRgbaString(accentUi, 0.42),
        '--spotlight-color': toRgbaString(accentBright, 0.26),
      };
    }

    // Dark Liquid Glass: obsidian refractive glass with crisp specular top rims & vivid glow
    const glassBase = hslToRgb(domHsl.h, Math.min(0.28, domHsl.s * 0.32), 0.05);
    return {
      '--ambient-glow-1': toRgbaString(accentUi, 0.28),
      '--ambient-glow-2': toRgbaString(secondaryUi, 0.22),
      '--ambient-glow-3': toRgbaString(palette.dominant, 0.18),
      '--ambient-base-a': toRgbString(glassBase),
      '--ambient-base-b': '#121318',
      '--bg-canvas': toRgbString(glassBase),
      '--bg-window': 'rgba(14, 15, 20, 0.64)',
      '--bg-sidebar': 'rgba(10, 11, 15, 0.54)',
      '--bg-surface': 'rgba(26, 28, 36, 0.46)',
      '--bg-surface-strong': 'rgba(20, 22, 28, 0.88)',
      '--bg-surface-muted': 'rgba(42, 44, 54, 0.5)',
      '--border-glass': 'rgba(255, 255, 255, 0.18)',
      '--border-subtle': 'rgba(255, 255, 255, 0.12)',
      '--surface-blur': '34px',
      '--surface-saturate': '190%',
      '--accent-primary': toRgbString(accentUi),
      '--accent-blue': toRgbString(accentUi),
      '--accent-bright': toRgbString(accentBright),
      '--accent-violet': toRgbString(secondaryUi),
      '--accent-soft': toRgbaString(accentUi, 0.24),
      '--accent-glow': toRgbaString(accentUi, 0.66),
      '--accent-glow-strong': toRgbaString(accentBright, 0.88),
      '--accent-border': toRgbaString(accentUi, 0.6),
      '--accent-text': toRgbString(accentBright),
      '--accent-nav-bg': `linear-gradient(125deg, ${toRgbaString(accentUi, 0.38)} 0%, ${toRgbaString(secondaryUi, 0.16)} 100%)`,
      '--accent-nav-text': '#ffffff',
      '--accent-lyric-bg': `linear-gradient(125deg, ${toRgbaString(lyricTint, 0.56)} 0%, ${toRgbaString(secondaryUi, 0.32)} 100%)`,
      '--accent-lyric-border': toRgbaString(accentBright, 0.52),
      '--accent-lyric-text': '#ffffff',
      '--accent-btn-bg': `linear-gradient(135deg, ${toRgbString(btnStart)} 0%, ${toRgbString(btnEnd)} 100%)`,
      '--accent-btn-shadow': `0 10px 30px -6px ${toRgbaString(accentUi, 0.54)}`,
      '--accent-artwork-shadow': `0 24px 64px -10px ${toRgbaString(accentUi, 0.48)}, 0 12px 32px -12px rgba(0,0,0,0.85)`,
      '--visualizer-bar-active': toRgbString(accentUi),
      '--visualizer-bar': toRgbaString(accentUi, 0.38),
      '--spotlight-color': toRgbaString(accentBright, 0.24),
    };
  }

  // LIGHT MODE: contrast-adjusted deeper saturated accent for WCAG legibility on white & frosted glass
  const accentSat = Math.min(0.92, Math.max(0.68, accHsl.s));
  const accentUi = hslToRgb(accHsl.h, accentSat, 0.46);
  const accentBright = hslToRgb(accHsl.h, Math.min(0.95, accentSat + 0.04), 0.54);
  const accentText = hslToRgb(accHsl.h, Math.min(0.92, Math.max(0.7, accHsl.s)), 0.33);
  const secondaryUi = hslToRgb(secHsl.h, Math.min(0.86, Math.max(0.56, secHsl.s)), 0.49);

  if (surfaceStyle === 'pitch') {
    return {
      '--ambient-glow-1': 'transparent',
      '--ambient-glow-2': 'transparent',
      '--ambient-glow-3': 'transparent',
      '--ambient-base-a': '#ffffff',
      '--ambient-base-b': '#f7f8fa',
      '--bg-canvas': '#ffffff',
      '--bg-window': '#ffffff',
      '--bg-sidebar': '#fafafa',
      '--bg-surface': '#ffffff',
      '--bg-surface-strong': '#ffffff',
      '--bg-surface-muted': '#f2f3f5',
      '--border-glass': 'rgba(15, 23, 42, 0.1)',
      '--border-subtle': 'rgba(15, 23, 42, 0.09)',
      '--surface-blur': '0px',
      '--surface-saturate': '100%',
      '--accent-primary': toRgbString(accentUi),
      '--accent-blue': toRgbString(accentUi),
      '--accent-bright': toRgbString(accentBright),
      '--accent-violet': toRgbString(secondaryUi),
      '--accent-soft': toRgbaString(accentUi, 0.14),
      '--accent-glow': toRgbaString(accentUi, 0.42),
      '--accent-glow-strong': toRgbaString(accentBright, 0.65),
      '--accent-border': toRgbaString(accentUi, 0.45),
      '--accent-text': toRgbString(accentText),
      '--accent-nav-bg': `linear-gradient(90deg, ${toRgbaString(accentUi, 0.15)} 0%, ${toRgbaString(secondaryUi, 0.06)} 100%)`,
      '--accent-nav-text': toRgbString(accentText),
      '--accent-lyric-bg': `linear-gradient(90deg, ${toRgbaString(accentUi, 0.16)} 0%, ${toRgbaString(secondaryUi, 0.1)} 100%)`,
      '--accent-lyric-border': toRgbaString(accentUi, 0.34),
      '--accent-lyric-text': '#0f172a',
      '--accent-btn-bg': `linear-gradient(135deg, ${toRgbString(accentUi)} 0%, ${toRgbString(secondaryUi)} 100%)`,
      '--accent-btn-shadow': `0 8px 20px -6px ${toRgbaString(accentUi, 0.36)}`,
      '--accent-artwork-shadow': `0 20px 44px -12px ${toRgbaString(accentUi, 0.28)}, 0 8px 22px -10px rgba(15,23,42,0.14)`,
      '--visualizer-bar-active': toRgbString(accentUi),
      '--visualizer-bar': toRgbaString(accentUi, 0.32),
      '--spotlight-color': toRgbaString(accentUi, 0.16),
    };
  }

  if (surfaceStyle === 'translucent') {
    const tintBase = hslToRgb(domHsl.h, Math.min(0.45, Math.max(0.18, domHsl.s * 0.65)), 0.92);
    const tintSoft = hslToRgb(secHsl.h, Math.min(0.42, Math.max(0.15, secHsl.s * 0.55)), 0.94);
    return {
      '--ambient-glow-1': toRgbaString(accentUi, 0.34),
      '--ambient-glow-2': toRgbaString(secondaryUi, 0.32),
      '--ambient-glow-3': toRgbaString(palette.dominant, 0.26),
      '--ambient-base-a': toRgbString(tintBase),
      '--ambient-base-b': toRgbString(tintSoft),
      '--bg-canvas': toRgbString(tintBase),
      '--bg-window': toRgbaString(tintBase, 0.58),
      '--bg-sidebar': 'rgba(255, 255, 255, 0.44)',
      '--bg-surface': 'rgba(255, 255, 255, 0.42)',
      '--bg-surface-strong': 'rgba(255, 255, 255, 0.86)',
      '--bg-surface-muted': toRgbaString(tintBase, 0.56),
      '--border-glass': 'rgba(255, 255, 255, 0.78)',
      '--border-subtle': 'rgba(15, 23, 42, 0.09)',
      '--surface-blur': '30px',
      '--surface-saturate': '175%',
      '--accent-primary': toRgbString(accentUi),
      '--accent-blue': toRgbString(accentUi),
      '--accent-bright': toRgbString(accentBright),
      '--accent-violet': toRgbString(secondaryUi),
      '--accent-soft': toRgbaString(accentUi, 0.18),
      '--accent-glow': toRgbaString(accentUi, 0.48),
      '--accent-glow-strong': toRgbaString(accentBright, 0.72),
      '--accent-border': toRgbaString(accentUi, 0.48),
      '--accent-text': toRgbString(accentText),
      '--accent-nav-bg': `linear-gradient(90deg, ${toRgbaString(accentUi, 0.22)} 0%, ${toRgbaString(secondaryUi, 0.14)} 100%)`,
      '--accent-nav-text': toRgbString(accentText),
      '--accent-lyric-bg': `linear-gradient(90deg, ${toRgbaString(accentUi, 0.26)} 0%, ${toRgbaString(secondaryUi, 0.2)} 100%)`,
      '--accent-lyric-border': toRgbaString(accentUi, 0.42),
      '--accent-lyric-text': '#0f172a',
      '--accent-btn-bg': `linear-gradient(135deg, ${toRgbString(accentUi)} 0%, ${toRgbString(secondaryUi)} 100%)`,
      '--accent-btn-shadow': `0 10px 24px -6px ${toRgbaString(accentUi, 0.4)}`,
      '--accent-artwork-shadow': `0 22px 52px -12px ${toRgbaString(accentUi, 0.42)}, 0 10px 24px -10px rgba(15,23,42,0.16)`,
      '--visualizer-bar-active': toRgbString(accentUi),
      '--visualizer-bar': toRgbaString(accentUi, 0.36),
      '--spotlight-color': toRgbaString(accentUi, 0.2),
    };
  }

  // Light Liquid Glass: luminous frosted white with bright specular rim refraction
  const tintBase = hslToRgb(domHsl.h, Math.min(0.28, domHsl.s * 0.45), 0.96);
  return {
    '--ambient-glow-1': toRgbaString(accentUi, 0.24),
    '--ambient-glow-2': toRgbaString(secondaryUi, 0.22),
    '--ambient-glow-3': toRgbaString(palette.dominant, 0.16),
    '--ambient-base-a': toRgbString(tintBase),
    '--ambient-base-b': '#fcfdff',
    '--bg-canvas': toRgbString(tintBase),
    '--bg-window': 'rgba(255, 255, 255, 0.66)',
    '--bg-sidebar': 'rgba(255, 255, 255, 0.52)',
    '--bg-surface': 'rgba(255, 255, 255, 0.5)',
    '--bg-surface-strong': 'rgba(255, 255, 255, 0.9)',
    '--bg-surface-muted': 'rgba(241, 245, 255, 0.58)',
    '--border-glass': 'rgba(255, 255, 255, 0.94)',
    '--border-subtle': 'rgba(23, 33, 58, 0.09)',
    '--surface-blur': '34px',
    '--surface-saturate': '195%',
    '--accent-primary': toRgbString(accentUi),
    '--accent-blue': toRgbString(accentUi),
    '--accent-bright': toRgbString(accentBright),
    '--accent-violet': toRgbString(secondaryUi),
    '--accent-soft': toRgbaString(accentUi, 0.16),
    '--accent-glow': toRgbaString(accentUi, 0.5),
    '--accent-glow-strong': toRgbaString(accentBright, 0.74),
    '--accent-border': toRgbaString(accentUi, 0.48),
    '--accent-text': toRgbString(accentText),
    '--accent-nav-bg': `linear-gradient(125deg, ${toRgbaString(accentUi, 0.2)} 0%, ${toRgbaString(secondaryUi, 0.12)} 100%)`,
    '--accent-nav-text': toRgbString(accentText),
    '--accent-lyric-bg': `linear-gradient(125deg, ${toRgbaString(accentUi, 0.24)} 0%, ${toRgbaString(secondaryUi, 0.16)} 100%)`,
    '--accent-lyric-border': toRgbaString(accentUi, 0.38),
    '--accent-lyric-text': '#0f172a',
    '--accent-btn-bg': `linear-gradient(135deg, ${toRgbString(accentUi)} 0%, ${toRgbString(secondaryUi)} 100%)`,
    '--accent-btn-shadow': `0 10px 26px -6px ${toRgbaString(accentUi, 0.44)}`,
    '--accent-artwork-shadow': `0 22px 50px -12px ${toRgbaString(accentUi, 0.4)}, 0 10px 24px -10px rgba(23,33,58,0.16)`,
    '--visualizer-bar-active': toRgbString(accentUi),
    '--visualizer-bar': toRgbaString(accentUi, 0.34),
    '--spotlight-color': toRgbaString(accentUi, 0.2),
  };
}

/**
 * Samples an image URL on a tiny offscreen canvas and extracts a dominant/accent/secondary palette.
 */
export async function extractPaletteFromImageUrl(url: string): Promise<AlbumPalette | null> {
  if (typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        resolve(extractPaletteFromRgba(data));
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => resolve(null);
    img.src = url;
  });
}
