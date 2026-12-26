import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDynamicThemeVars,
  buildPresetPalette,
  extractPaletteFromRgba,
  hslToRgb,
  rgbToHsl,
} from './colorTheme';

test('rgbToHsl and hslToRgb round-trip accurately', () => {
  const sample = { r: 220, g: 58, b: 92 };
  const hsl = rgbToHsl(sample);
  const back = hslToRgb(hsl.h, hsl.s, hsl.l);
  assert.ok(Math.abs(back.r - sample.r) <= 2);
  assert.ok(Math.abs(back.g - sample.g) <= 2);
  assert.ok(Math.abs(back.b - sample.b) <= 2);
});

test('extractPaletteFromRgba picks vibrant midtone over black/white background pixels', () => {
  const pixels: number[] = [];
  // Add 10 near-black pixels
  for (let i = 0; i < 10; i++) pixels.push(6, 6, 6, 255);
  // Add 10 vibrant warm crimson pixels
  for (let i = 0; i < 10; i++) pixels.push(215, 45, 78, 255);
  // Add 6 vibrant amber/gold pixels
  for (let i = 0; i < 6; i++) pixels.push(240, 175, 40, 255);

  const palette = extractPaletteFromRgba(pixels);
  assert.ok(palette.accent.r > 180, 'expected warm red accent');
  assert.ok(palette.secondary.g > 100, 'expected distinct amber secondary');
});

test('extractPaletteFromRgba returns orange fallback for empty/transparent pixels', () => {
  const palette = extractPaletteFromRgba([0, 0, 0, 0, 255, 255, 255, 0]);
  assert.ok(palette.accent.r > palette.accent.b, 'expected warm orange fallback');
  assert.ok(palette.dominant.r >= 0);
});

test('buildPresetPalette supports orange default and custom hex colors', () => {
  const orange = buildPresetPalette('orange');
  assert.ok(orange.accent.r > orange.accent.g && orange.accent.g > orange.accent.b);

  const custom = buildPresetPalette('custom', '#00ff88');
  assert.ok(custom.accent.g > 220);
  assert.ok(custom.accent.b > 100);
});

test('buildDynamicThemeVars produces complete light and dark theme token sets', () => {
  const palette = {
    dominant: { r: 165, g: 38, b: 68 },
    accent: { r: 230, g: 64, b: 95 },
    secondary: { r: 255, g: 168, b: 70 },
  };
  const darkVars = buildDynamicThemeVars(palette, 'dark');
  const lightVars = buildDynamicThemeVars(palette, 'light');

  assert.ok(darkVars['--ambient-glow-1'].startsWith('rgba('));
  assert.ok(darkVars['--bg-canvas'].startsWith('rgb('));
  assert.ok(darkVars['--ambient-base-a'].startsWith('rgb('));
  assert.equal(darkVars['--ambient-base-b'], '#121318');
  assert.ok(darkVars['--accent-lyric-bg'].includes('linear-gradient'));
  assert.equal(darkVars['--accent-lyric-text'], '#ffffff');
  assert.ok(lightVars['--accent-nav-bg'].includes('linear-gradient'));
  assert.ok(lightVars['--accent-artwork-shadow'].includes('rgba('));
  assert.notEqual(
    darkVars['--accent-primary'],
    lightVars['--accent-primary'],
    'light and dark themes should adjust accent contrast independently'
  );
});

test('buildDynamicThemeVars differentiates pitch, translucent, and liquid-glass surfaces', () => {
  const palette = buildPresetPalette('orange');

  const pitchLight = buildDynamicThemeVars(palette, 'light', 'pitch');
  const pitchDark = buildDynamicThemeVars(palette, 'dark', 'pitch');
  const transLight = buildDynamicThemeVars(palette, 'light', 'translucent');
  const transDark = buildDynamicThemeVars(palette, 'dark', 'translucent');
  const glassLight = buildDynamicThemeVars(palette, 'light', 'liquid-glass');
  const glassDark = buildDynamicThemeVars(palette, 'dark', 'liquid-glass');

  assert.equal(pitchLight['--bg-canvas'], '#ffffff');
  assert.equal(pitchDark['--bg-canvas'], '#000000');
  assert.equal(pitchDark['--ambient-glow-1'], 'transparent');
  assert.ok(transLight['--ambient-glow-1'].startsWith('rgba('));
  assert.ok(transDark['--ambient-glow-1'].startsWith('rgba('));
  assert.ok(transLight['--bg-window'].startsWith('rgba('));
  assert.ok(transDark['--bg-window'].startsWith('rgba('));
  assert.ok(glassLight['--surface-blur'].includes('px'));
  assert.ok(glassDark['--surface-saturate'].includes('%'));
});
