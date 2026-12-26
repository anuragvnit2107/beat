export type DesktopWindowMode = 'normal' | 'mini' | 'mini-compact' | 'dock';

interface WebKitMessageHandler {
  postMessage: (message: string) => void;
}

interface ElectronBeatsDesktopBridge {
  platform?: string;
  isElectron?: boolean;
  postMessage?: (message: string | Record<string, unknown>) => void;
  setMode?: (mode: DesktopWindowMode) => void;
  setTheme?: (theme: 'light' | 'dark') => void;
  beginDrag?: () => void;
  minimize?: () => void;
  toggleMaximize?: () => void;
  close?: () => void;
  quit?: () => void;
  onWindowMaximized?: (callback: (isMaximized: boolean) => void) => () => void;
}

interface BeatsWindowGlobal {
  beatsDesktop?: ElectronBeatsDesktopBridge;
  webkit?: {
    messageHandlers?: {
      beatsDesktop?: WebKitMessageHandler;
    };
  };
}

function getGlobal(): BeatsWindowGlobal | null {
  if (typeof window === 'undefined') return null;
  return window as unknown as BeatsWindowGlobal;
}

export function isElectronDesktop(): boolean {
  return Boolean(getGlobal()?.beatsDesktop?.isElectron);
}

export function isWindowsDesktop(): boolean {
  return isElectronDesktop() && getGlobal()?.beatsDesktop?.platform === 'win32';
}

export function isDesktopWindow(): boolean {
  if (typeof window === 'undefined') return false;
  if (isElectronDesktop()) return true;
  return new URLSearchParams(window.location.search).get('desktop') === '1';
}

export function hasNativeWindowBridge(): boolean {
  const g = getGlobal();
  if (!g) return false;
  return (
    typeof g.beatsDesktop?.postMessage === 'function' ||
    typeof g.webkit?.messageHandlers?.beatsDesktop?.postMessage === 'function'
  );
}

function postDesktopMessage(payload: Record<string, unknown>): boolean {
  const g = getGlobal();
  if (!g) return false;

  if (typeof g.beatsDesktop?.postMessage === 'function') {
    try {
      g.beatsDesktop.postMessage(payload);
      return true;
    } catch {
      return false;
    }
  }

  if (typeof g.webkit?.messageHandlers?.beatsDesktop?.postMessage === 'function') {
    try {
      g.webkit.messageHandlers.beatsDesktop.postMessage(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function setNativeWindowMode(mode: DesktopWindowMode): boolean {
  const bridge = getGlobal()?.beatsDesktop;
  if (typeof bridge?.setMode === 'function') {
    bridge.setMode(mode);
    return true;
  }
  return postDesktopMessage({ action: 'setMode', mode });
}

export function beginNativeWindowDrag(): boolean {
  const bridge = getGlobal()?.beatsDesktop;
  if (typeof bridge?.beginDrag === 'function') {
    bridge.beginDrag();
    return true;
  }
  return postDesktopMessage({ action: 'beginDrag' });
}

export function setNativeWindowTheme(theme: 'light' | 'dark'): boolean {
  const bridge = getGlobal()?.beatsDesktop;
  if (typeof bridge?.setTheme === 'function') {
    bridge.setTheme(theme);
    return true;
  }
  return postDesktopMessage({ action: 'setTheme', theme });
}

export function minimizeNativeWindow(): boolean {
  const bridge = getGlobal()?.beatsDesktop;
  if (typeof bridge?.minimize === 'function') {
    bridge.minimize();
    return true;
  }
  return postDesktopMessage({ action: 'minimize' });
}

export function toggleMaximizeNativeWindow(): boolean {
  const bridge = getGlobal()?.beatsDesktop;
  if (typeof bridge?.toggleMaximize === 'function') {
    bridge.toggleMaximize();
    return true;
  }
  return postDesktopMessage({ action: 'toggleMaximize' });
}

export function closeNativeWindow(): boolean {
  const bridge = getGlobal()?.beatsDesktop;
  if (typeof bridge?.close === 'function') {
    bridge.close();
    return true;
  }
  return postDesktopMessage({ action: 'close' });
}

export function requestNativeWindowQuit(): boolean {
  const bridge = getGlobal()?.beatsDesktop;
  if (typeof bridge?.quit === 'function') {
    bridge.quit();
    return true;
  }
  return postDesktopMessage({ action: 'quit' });
}
