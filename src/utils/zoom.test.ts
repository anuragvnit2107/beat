import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampZoomPercent,
  computeAutoZoomPercent,
  getDeviceProfile,
  resolveUiZoom,
} from './zoom.ts';

test('clampZoomPercent bounds and snaps to 5% increments', () => {
  assert.equal(clampZoomPercent(50), 75);
  assert.equal(clampZoomPercent(200), 150);
  assert.equal(clampZoomPercent(123), 125);
  assert.equal(clampZoomPercent(112), 110);
  assert.equal(clampZoomPercent(Number.NaN), 100);
});

test('getDeviceProfile classifies common screen widths', () => {
  assert.equal(getDeviceProfile(390), 'Mobile');
  assert.equal(getDeviceProfile(768), 'Tablet');
  assert.equal(getDeviceProfile(1100), 'Laptop');
  assert.equal(getDeviceProfile(1440), 'Desktop');
  assert.equal(getDeviceProfile(1920), 'Wide Desktop');
});

test('computeAutoZoomPercent adapts cleanly across mobile, tablet, laptop, and desktop', () => {
  assert.equal(computeAutoZoomPercent(390, 844), 100);
  assert.equal(computeAutoZoomPercent(768, 1024), 100);
  assert.equal(computeAutoZoomPercent(768, 600), 95);
  assert.equal(computeAutoZoomPercent(1100, 768), 105);
  assert.equal(computeAutoZoomPercent(1440, 900), 125);
  assert.equal(computeAutoZoomPercent(1440, 700), 100);
  assert.equal(computeAutoZoomPercent(1920, 1080), 130);
  assert.equal(computeAutoZoomPercent(2560, 1440), 140);
  assert.equal(computeAutoZoomPercent(0, 0), 100);
});

test('resolveUiZoom supports auto mode and manual override safely', () => {
  const auto = resolveUiZoom({ uiZoomMode: 'auto', uiZoomPercent: 100 }, 1440, 900);
  assert.equal(auto.mode, 'auto');
  assert.equal(auto.percent, 125);
  assert.equal(auto.scale, 1.25);
  assert.equal(auto.deviceProfile, 'Desktop');

  const manual = resolveUiZoom({ uiZoomMode: 'manual', uiZoomPercent: 110 }, 1440, 900);
  assert.equal(manual.mode, 'manual');
  assert.equal(manual.percent, 110);
  assert.equal(manual.scale, 1.1);
  assert.equal(manual.autoPercent, 125);
});
