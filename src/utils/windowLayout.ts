export interface WidgetPosition {
  x: number;
  y: number;
}

export interface WidgetDimensions {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export function getMiniPlayerDimensions(
  compact: boolean,
  viewportWidth: number
): WidgetDimensions {
  const maxWidth = Math.max(280, viewportWidth - 24);
  const targetWidth = viewportWidth < 600 ? maxWidth : 548;
  return {
    width: Math.min(targetWidth, maxWidth),
    height: compact ? 132 : 216,
  };
}

export function clampWidgetPosition(
  pos: WidgetPosition,
  size: WidgetDimensions,
  viewport: ViewportSize,
  margin = 12
): WidgetPosition {
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  return {
    x: Math.round(Math.min(Math.max(margin, pos.x), maxX)),
    y: Math.round(Math.min(Math.max(margin, pos.y), maxY)),
  };
}

export function getDefaultWidgetPosition(
  size: WidgetDimensions,
  viewport: ViewportSize,
  margin = 28
): WidgetPosition {
  const raw: WidgetPosition = {
    x: viewport.width - size.width - margin,
    y: viewport.height - size.height - margin,
  };
  return clampWidgetPosition(raw, size, viewport, 12);
}

export function parseStoredWidgetPosition(raw: string | null): WidgetPosition | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as WidgetPosition).x === 'number' &&
      typeof (parsed as WidgetPosition).y === 'number' &&
      Number.isFinite((parsed as WidgetPosition).x) &&
      Number.isFinite((parsed as WidgetPosition).y)
    ) {
      return { x: (parsed as WidgetPosition).x, y: (parsed as WidgetPosition).y };
    }
  } catch {
    return null;
  }
  return null;
}
