export type UiZoomMode = 'auto' | 'manual';

export type DeviceProfile = 'Mobile' | 'Tablet' | 'Laptop' | 'Desktop' | 'Wide Desktop';

export const MIN_UI_ZOOM_PERCENT = 75;
export const MAX_UI_ZOOM_PERCENT = 150;
export const UI_ZOOM_STEP_PERCENT = 5;
export const UI_ZOOM_PRESETS = [90, 100, 115, 125, 135] as const;

export function clampZoomPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 100;
  const rounded = Math.round(percent / UI_ZOOM_STEP_PERCENT) * UI_ZOOM_STEP_PERCENT;
  return Math.max(MIN_UI_ZOOM_PERCENT, Math.min(MAX_UI_ZOOM_PERCENT, rounded));
}

export function getDeviceProfile(width: number): DeviceProfile {
  if (width < 640) return 'Mobile';
  if (width < 1024) return 'Tablet';
  if (width < 1280) return 'Laptop';
  if (width < 1800) return 'Desktop';
  return 'Wide Desktop';
}

/**
 * Computes an adaptive UI zoom percentage from the current viewport dimensions.
 * Keeps mobile/tablet crisp and unclipped while scaling desktop comfortably to 125%+.
 */
export function computeAutoZoomPercent(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 100;
  }

  // Mobile phones (portrait or compact landscape)
  if (width < 640) {
    return 100;
  }

  // Tablets (portrait & smaller landscape tablets)
  if (width < 1024) {
    return height >= 760 ? 100 : 95;
  }

  // Compact laptops / wide landscape tablets
  if (width < 1280) {
    return height >= 720 ? 105 : 95;
  }

  // Standard desktop displays (e.g. 1280x800, 1440x900, 1536x864)
  if (width < 1800) {
    if (height < 720) return 100;
    if (height < 820) return 115;
    return 125;
  }

  // Large / Full HD / QHD / 4K monitors
  if (width >= 2200 && height >= 1100) {
    return 140;
  }
  return height >= 900 ? 130 : 120;
}

export interface ResolvedUiZoom {
  mode: UiZoomMode;
  percent: number;
  scale: number;
  deviceProfile: DeviceProfile;
  autoPercent: number;
}

export function resolveUiZoom(
  settings: { uiZoomMode?: UiZoomMode; uiZoomPercent?: number },
  viewportWidth: number,
  viewportHeight: number
): ResolvedUiZoom {
  const mode: UiZoomMode = settings.uiZoomMode === 'manual' ? 'manual' : 'auto';
  const deviceProfile = getDeviceProfile(viewportWidth);
  const autoPercent = computeAutoZoomPercent(viewportWidth, viewportHeight);
  const percent =
    mode === 'manual' && typeof settings.uiZoomPercent === 'number'
      ? clampZoomPercent(settings.uiZoomPercent)
      : autoPercent;

  return {
    mode,
    percent,
    scale: Number((percent / 100).toFixed(3)),
    deviceProfile,
    autoPercent,
  };
}
