import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampWidgetPosition,
  getDefaultWidgetPosition,
  getMiniPlayerDimensions,
  parseStoredWidgetPosition,
} from './windowLayout';

test('getMiniPlayerDimensions returns expected desktop and compact sizes', () => {
  const desktop = getMiniPlayerDimensions(false, 1440);
  const compact = getMiniPlayerDimensions(true, 1440);
  assert.equal(desktop.width, 548);
  assert.ok(compact.height < desktop.height);

  const mobile = getMiniPlayerDimensions(false, 390);
  assert.equal(mobile.width, 366);
});

test('clampWidgetPosition keeps widget inside viewport bounds', () => {
  const size = { width: 548, height: 216 };
  const viewport = { width: 1280, height: 720 };

  assert.deepEqual(clampWidgetPosition({ x: -120, y: -50 }, size, viewport), {
    x: 12,
    y: 12,
  });
  assert.deepEqual(clampWidgetPosition({ x: 2000, y: 1500 }, size, viewport), {
    x: 720,
    y: 492,
  });
  assert.deepEqual(clampWidgetPosition({ x: 300, y: 200 }, size, viewport), {
    x: 300,
    y: 200,
  });
});

test('getDefaultWidgetPosition docks cleanly in bottom-right corner', () => {
  const size = { width: 548, height: 216 };
  const viewport = { width: 1440, height: 900 };
  const pos = getDefaultWidgetPosition(size, viewport);
  assert.equal(pos.x, 1440 - 548 - 28);
  assert.equal(pos.y, 900 - 216 - 28);
});

test('parseStoredWidgetPosition validates stored JSON safely', () => {
  assert.deepEqual(parseStoredWidgetPosition('{"x":120,"y":84}'), { x: 120, y: 84 });
  assert.equal(parseStoredWidgetPosition('{"x":"bad","y":84}'), null);
  assert.equal(parseStoredWidgetPosition('not-json'), null);
  assert.equal(parseStoredWidgetPosition(null), null);
});
