import {
  AudioLines,
  Bell,
  Check,
  CirclePlay,
  Database,
  FileText,
  Folder,
  FolderOpen,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Unlink,
  X,
  ZoomIn,
} from 'lucide-react';
import { type ComponentType, type ReactNode, useEffect, useMemo, useState } from 'react';
import {
  EQ_BAND_LABELS,
  EQ_PRESETS,
  getPresetSettings,
} from '../audio/deepFieldDsp';
import {
  AppSettings,
  AudioDspSettings,
  CursorResponsivity,
  EqPresetId,
  MusicFolder,
  PlaybackMode,
  ScanProgress,
  ShuffleMode,
  ShuffleNoRepeatScope,
  SurfaceStyle,
  ThemeMode,
} from '../types/music';
import { ACCENT_PRESETS } from '../utils/colorTheme';
import { buildLyricsFolderStatusText } from '../utils/lyricsFolder';
import { formatRelativeDate, getActivePlaybackMode } from '../utils/playbackLogic';
import { SoundEffectsSection } from './SoundEffectsSection';
import {
  getCategoryMeta,
  getMatchingCategoryIds,
  getMatchingSectionIds,
  normalizeQuery,
  SETTINGS_CATEGORIES,
  SettingsCategoryId,
} from '../utils/settingsSearch';
import {
  MAX_UI_ZOOM_PERCENT,
  MIN_UI_ZOOM_PERCENT,
  ResolvedUiZoom,
  UI_ZOOM_PRESETS,
  UI_ZOOM_STEP_PERCENT,
} from '../utils/zoom';

interface SettingsViewProps {
  settings: AppSettings;
  folders: MusicFolder[];
  totalTracks: number;
  missingTracks: number;
  matchedLyricsCount: number;
  lyricsFolderConnected: boolean;
  lyricsFolderHasDirectAccess: boolean;
  lyricsFolderSyncing: boolean;
  isDesktopApp?: boolean;
  scanProgress: ScanProgress;
  sleepMinutes: number | null;
  resolvedZoom: ResolvedUiZoom;
  shufflePlayedCount: number;
  shufflePoolCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetShuffleCycle: () => void;
  onAddFolder: () => void;
  onScanFolder: (folderId: string) => void;
  onRemoveFolder: (folderId: string) => void;
  onScanNow: () => void;
  onChooseLyricsFolder: () => void;
  onSetLyricsFolderPath: (path: string) => Promise<boolean> | boolean;
  onSyncLyricsFolder: () => void;
  onOpenLyricsFolder?: () => void;
  onDisconnectLyricsFolder: () => void;
  onSetSleepTimer: (minutes: number | null) => void;
  onClearHistory: () => void;
  onClearCache: () => void;
  onToggleNotifications: () => void;
}

interface ThemeCardDef {
  theme: ThemeMode;
  surface: SurfaceStyle;
  label: string;
  desc: string;
  previewClass: string;
}

const CATEGORY_ICONS: Record<
  SettingsCategoryId,
  ComponentType<{ size?: number; strokeWidth?: number; className?: string }>
> = {
  general: SlidersHorizontal,
  library: Folder,
  appearance: Palette,
  audio: AudioLines,
  playback: CirclePlay,
  storage: Database,
};

const LIGHT_THEME_CARDS: ThemeCardDef[] = [
  {
    theme: 'light',
    surface: 'pitch',
    label: 'Pitch Light',
    desc: 'Crisp pure white canvas',
    previewClass: 'bg-white border-slate-300/80',
  },
  {
    theme: 'light',
    surface: 'translucent',
    label: 'Translucent Light',
    desc: 'Adapts color from album art',
    previewClass: 'bg-gradient-to-br from-orange-100/90 via-white/75 to-amber-100/90 border-white',
  },
  {
    theme: 'light',
    surface: 'liquid-glass',
    label: 'Liquid Glass Light',
    desc: 'Luminous refractive glass',
    previewClass:
      'bg-gradient-to-br from-white via-sky-50/70 to-orange-50/80 border-white shadow-[inset_0_1px_0_rgba(255,255,255,1)]',
  },
];

const DARK_THEME_CARDS: ThemeCardDef[] = [
  {
    theme: 'dark',
    surface: 'pitch',
    label: 'Pitch Dark',
    desc: 'Pure OLED black canvas',
    previewClass: 'bg-black border-white/15',
  },
  {
    theme: 'dark',
    surface: 'translucent',
    label: 'Translucent Dark',
    desc: 'Adapts color from album art',
    previewClass: 'bg-gradient-to-br from-[#2b1810] via-[#131318] to-[#1f160e] border-white/20',
  },
  {
    theme: 'dark',
    surface: 'liquid-glass',
    label: 'Liquid Glass Dark',
    desc: 'Obsidian specular glass',
    previewClass:
      'bg-gradient-to-br from-[#1d2028] via-[#0d0e14] to-[#1f1916] border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
  },
];

export function SettingsView({
  settings,
  folders,
  totalTracks,
  missingTracks,
  matchedLyricsCount,
  lyricsFolderConnected,
  lyricsFolderHasDirectAccess,
  lyricsFolderSyncing,
  isDesktopApp = false,
  scanProgress,
  sleepMinutes,
  resolvedZoom,
  shufflePlayedCount,
  shufflePoolCount,
  onUpdateSettings,
  onResetShuffleCycle,
  onAddFolder,
  onScanFolder,
  onRemoveFolder,
  onScanNow,
  onChooseLyricsFolder,
  onSetLyricsFolderPath,
  onSyncLyricsFolder,
  onOpenLyricsFolder,
  onDisconnectLyricsFolder,
  onSetSleepTimer,
  onClearHistory,
  onClearCache,
  onToggleNotifications,
}: SettingsViewProps) {
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>('library');
  const [searchQuery, setSearchQuery] = useState('');
  const [lyricsPathDraft, setLyricsPathDraft] = useState(settings.lyricsFolderPath || '');
  const [savingLyricsPath, setSavingLyricsPath] = useState(false);

  useEffect(() => {
    setLyricsPathDraft(settings.lyricsFolderPath || '');
  }, [settings.lyricsFolderPath]);

  const dsp = settings.audioDsp;
  const isDark = settings.theme === 'dark';
  const inactiveTrack = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(23,33,58,0.12)';
  const makeTrackBg = (val: number, min: number, max: number) => {
    const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
    return `linear-gradient(90deg, var(--accent-primary) ${pct}%, ${inactiveTrack} ${pct}%)`;
  };

  const isSearching = normalizeQuery(searchQuery).length > 0;
  const matchedCategoryIds = useMemo(
    () => new Set(getMatchingCategoryIds(searchQuery)),
    [searchQuery]
  );
  const matchedSectionIds = useMemo(
    () => getMatchingSectionIds(searchQuery),
    [searchQuery]
  );
  const matchedSectionSet = useMemo(() => new Set(matchedSectionIds), [matchedSectionIds]);
  const activeMeta = getCategoryMeta(activeCategory);

  const shouldShowSection = (sectionId: string, categoryId: SettingsCategoryId) => {
    if (isSearching) {
      return matchedSectionSet.has(sectionId);
    }
    return activeCategory === categoryId;
  };

  const handleSelectCategory = (id: SettingsCategoryId) => {
    setActiveCategory(id);
    if (isSearching) {
      setSearchQuery('');
    }
  };

  const updateDsp = (patch: Partial<AudioDspSettings>, markCustom = true) => {
    onUpdateSettings({
      audioDsp: {
        ...dsp,
        ...patch,
        preset: markCustom ? 'custom' : (patch.preset ?? dsp.preset),
      },
    });
  };

  const handleSelectEqPreset = (presetId: Exclude<EqPresetId, 'custom'>) => {
    onUpdateSettings({ audioDsp: getPresetSettings(presetId) });
  };

  const handleEqBandChange = (idx: number, gainDb: number) => {
    const nextBands = [...dsp.eqBands] as [number, number, number, number, number];
    nextBands[idx] = gainDb;
    updateDsp({ eqBands: nextBands }, true);
  };

  const zoomRatio =
    (resolvedZoom.percent - MIN_UI_ZOOM_PERCENT) /
    (MAX_UI_ZOOM_PERCENT - MIN_UI_ZOOM_PERCENT);
  const zoomTrackBg = isDark
    ? `linear-gradient(90deg, var(--accent-primary) ${zoomRatio * 100}%, rgba(255,255,255,0.16) ${zoomRatio * 100}%)`
    : `linear-gradient(90deg, var(--accent-primary) ${zoomRatio * 100}%, rgba(23,33,58,0.12) ${zoomRatio * 100}%)`;

  const handleSelectThemeCard = (card: ThemeCardDef) => {
    const patch: Partial<AppSettings> = {
      theme: card.theme,
      surfaceStyle: card.surface,
    };
    // Translucent mode specifically showcases album-art color adaptation
    if (card.surface === 'translucent') {
      patch.adaptiveTheme = true;
    }
    onUpdateSettings(patch);
  };

  const renderThemeGrid = (cards: ThemeCardDef[]) => (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      {cards.map((card) => {
        const isActive =
          settings.theme === card.theme && settings.surfaceStyle === card.surface;
        return (
          <button
            key={`${card.theme}-${card.surface}`}
            type="button"
            onClick={() => handleSelectThemeCard(card)}
            aria-pressed={isActive}
            className={`cursor-spotlight group relative p-3 rounded-xl border text-left transition-all duration-150 ${
              isActive
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-[0_0_20px_-8px_var(--accent-glow)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 hover:border-[var(--accent-border)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div
                className={`w-full h-10 rounded-lg border relative overflow-hidden ${card.previewClass}`}
              >
                <div
                  className="absolute left-2 top-2 w-8 h-1.5 rounded-full"
                  style={{ background: 'var(--accent-primary)' }}
                />
                <div
                  className={`absolute left-2 bottom-2 w-12 h-1.5 rounded-full ${
                    card.theme === 'dark' ? 'bg-white/25' : 'bg-slate-900/18'
                  }`}
                />
                <div
                  className={`absolute right-2 top-2 w-4 h-4 rounded-full ${
                    card.theme === 'dark'
                      ? 'bg-white/16 border border-white/25'
                      : 'bg-white/90 border border-slate-300/60'
                  }`}
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-1.5">
              <p className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                {card.label}
              </p>
              {isActive && (
                <span
                  className="w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-white"
                  style={{ background: 'var(--accent-primary)' }}
                >
                  <Check size={10} strokeWidth={3} />
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
              {card.desc}
            </p>
          </button>
        );
      })}
    </div>
  );

  const renderSectionGroup = (categoryId: SettingsCategoryId, node: ReactNode) => {
    if (!isSearching) return node;
    const category = getCategoryMeta(categoryId);
    return (
      <div className="space-y-2">
        <p className="text-[11.5px] font-semibold text-[var(--text-muted)] px-1">
          {category.label}
        </p>
        {node}
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
      {/* Left Settings Navigation Sidebar */}
      <aside className="w-full md:w-[236px] lg:w-[252px] shrink-0 border-b md:border-b-0 md:border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/55 flex flex-col p-3 sm:p-4 gap-3.5">
        {/* Search Settings Input */}
        <div className="relative">
          <Search
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchQuery) {
                setSearchQuery('');
              }
            }}
            placeholder="Search settings..."
            aria-label="Search settings"
            className="w-full h-10 pl-10 pr-9 rounded-full bg-black/[0.045] dark:bg-white/[0.06] border border-[var(--border-subtle)] text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear settings search"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Settings Categories */}
        <nav
          aria-label="Settings categories"
          className="flex md:flex-col gap-1 overflow-x-auto md:overflow-x-visible pb-0.5 md:pb-0 beats-scroll"
        >
          {SETTINGS_CATEGORIES.map((category) => {
            const Icon = CATEGORY_ICONS[category.id];
            const isActive = !isSearching && activeCategory === category.id;
            const hasMatch = matchedCategoryIds.has(category.id);

            return (
              <button
                key={category.id}
                type="button"
                onClick={() => handleSelectCategory(category.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`cursor-spotlight flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left text-[13.5px] transition-all duration-150 whitespace-nowrap shrink-0 md:w-full ${
                  isActive
                    ? 'font-semibold text-[var(--text-primary)]'
                    : hasMatch
                      ? 'font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                      : 'font-medium text-[var(--text-muted)]/55 hover:text-[var(--text-secondary)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
                style={
                  isActive
                    ? {
                        background: 'var(--accent-nav-bg)',
                      }
                    : undefined
                }
              >
                <Icon
                  size={18}
                  strokeWidth={isActive ? 2.1 : 1.75}
                  className={
                    isActive
                      ? 'shrink-0 text-[var(--accent-primary)]'
                      : hasMatch
                        ? 'shrink-0 text-[var(--text-secondary)]'
                        : 'shrink-0 text-[var(--text-muted)]/55'
                  }
                />
                <span className="truncate">{category.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Settings Detail Pane */}
      <div className="flex-1 min-w-0 overflow-y-auto p-5 sm:p-6 lg:p-7 beats-scroll">
        <div className="max-w-4xl space-y-5 sm:space-y-6">
          {/* Category Header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-[22px] font-bold text-[var(--text-primary)]">
                {isSearching ? 'Search Results' : activeMeta.label}
              </h1>
              <p className="text-[13px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                {isSearching
                  ? matchedSectionIds.length > 0
                    ? `${matchedSectionIds.length} matching ${matchedSectionIds.length === 1 ? 'section' : 'sections'} for "${searchQuery.trim()}"`
                    : `No settings matched "${searchQuery.trim()}"`
                  : activeMeta.description}
              </p>
            </div>
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="glass-btn px-3 py-1.5 rounded-full text-[12px] font-semibold"
              >
                Clear search
              </button>
            )}
          </div>

          {/* Empty search state */}
          {isSearching && matchedSectionIds.length === 0 && (
            <section className="glass-panel rounded-2xl p-8 text-center space-y-3">
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                No matching settings found
              </p>
              <p className="text-[12.5px] text-[var(--text-secondary)]">
                Try searching for &ldquo;folder&rdquo;, &ldquo;theme&rdquo;, &ldquo;equalizer&rdquo;, &ldquo;lyrics&rdquo;, &ldquo;zoom&rdquo;, or &ldquo;cache&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="accent-btn px-4 py-2 rounded-full text-[12px] font-semibold"
              >
                Clear search
              </button>
            </section>
          )}

          {/* GENERAL: Cursor & Display Scale */}
          {shouldShowSection('cursor-display', 'general') &&
            renderSectionGroup(
              'general',
              <section className="glass-panel rounded-2xl p-5 space-y-4">
                <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                  Cursor &amp; Display Scale
                </h2>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-[13px] font-medium text-[var(--text-primary)]">
                      Cursor responsivity
                    </span>
                    <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                      Choose Off for peak performance on Linux laptops
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06]">
                    {(['off', 'subtle', 'balanced', 'high'] as CursorResponsivity[]).map(
                      (level) => (
                        <button
                          key={level}
                          type="button"
                          onClick={() => onUpdateSettings({ cursorResponsivity: level })}
                          aria-pressed={settings.cursorResponsivity === level}
                          className={`cursor-spotlight px-3 py-1.5 rounded-lg text-[12px] font-semibold capitalize transition-colors ${
                            settings.cursorResponsivity === level
                              ? 'active-nav-item shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {level}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <ZoomIn size={14} className="text-accent" aria-hidden="true" />
                        <span className="text-[13px] font-medium text-[var(--text-primary)]">
                          UI Zoom &amp; Display Scale
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                        {resolvedZoom.mode === 'auto'
                          ? `Auto-adapted to ${resolvedZoom.percent}% for ${resolvedZoom.deviceProfile} screen`
                          : `Manual ${resolvedZoom.percent}% · Auto recommends ${resolvedZoom.autoPercent}% (${resolvedZoom.deviceProfile})`}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ uiZoomMode: 'auto' })}
                        aria-pressed={resolvedZoom.mode === 'auto'}
                        className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${
                          resolvedZoom.mode === 'auto'
                            ? 'active-nav-item shadow-xs'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Auto
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            uiZoomMode: 'manual',
                            uiZoomPercent: resolvedZoom.percent,
                          })
                        }
                        aria-pressed={resolvedZoom.mode === 'manual'}
                        className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${
                          resolvedZoom.mode === 'manual'
                            ? 'active-nav-item shadow-xs'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Manual
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums w-9">
                      {MIN_UI_ZOOM_PERCENT}%
                    </span>
                    <input
                      type="range"
                      min={MIN_UI_ZOOM_PERCENT}
                      max={MAX_UI_ZOOM_PERCENT}
                      step={UI_ZOOM_STEP_PERCENT}
                      value={resolvedZoom.percent}
                      aria-label="UI zoom percentage"
                      data-testid="ui-zoom-slider"
                      onChange={(e) =>
                        onUpdateSettings({
                          uiZoomMode: 'manual',
                          uiZoomPercent: Number(e.target.value),
                        })
                      }
                      className="beats-slider flex-1"
                      style={{
                        background: zoomTrackBg,
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                    <span
                      data-testid="ui-zoom-value"
                      className="text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums w-11 text-right"
                    >
                      {resolvedZoom.percent}%
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {UI_ZOOM_PRESETS.map((preset) => {
                      const isActive =
                        resolvedZoom.mode === 'manual' && resolvedZoom.percent === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              uiZoomMode: 'manual',
                              uiZoomPercent: preset,
                            })
                          }
                          className={`cursor-spotlight px-2.5 py-1 rounded-lg text-[11.5px] font-semibold tabular-nums transition-colors ${
                            isActive
                              ? 'active-nav-item'
                              : 'bg-black/[0.04] dark:bg-white/[0.06] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {preset}%
                        </button>
                      );
                    })}
                    {resolvedZoom.mode === 'manual' && (
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ uiZoomMode: 'auto' })}
                        className="px-2.5 py-1 rounded-lg text-[11.5px] font-semibold text-accent hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                      >
                        Reset to Auto
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}

          {/* GENERAL: Session & Notifications */}
          {shouldShowSection('app-behavior', 'general') &&
            renderSectionGroup(
              'general',
              <section className="glass-panel rounded-2xl p-5 space-y-4">
                <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                  Session &amp; Notifications
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-[var(--text-primary)]">Restore last session</span>
                    <input
                      type="checkbox"
                      checked={settings.restoreLastSession}
                      onChange={(e) =>
                        onUpdateSettings({ restoreLastSession: e.target.checked })
                      }
                      className="w-4 h-4"
                    />
                  </label>

                  <div className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="flex items-center gap-1.5 text-[var(--text-primary)]">
                      <Bell size={14} aria-hidden="true" />
                      <span>Track notifications</span>
                    </span>
                    <button
                      type="button"
                      onClick={onToggleNotifications}
                      className={`cursor-spotlight px-3 py-1 rounded-lg text-[12px] font-semibold ${
                        settings.notificationsEnabled
                          ? 'active-nav-item'
                          : 'bg-black/[0.05] dark:bg-white/[0.08] text-[var(--text-secondary)]'
                      }`}
                    >
                      {settings.notificationsEnabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                </div>
              </section>
            )}

          {/* MUSIC LIBRARY & FOLDERS: Synchronization */}
          {shouldShowSection('music-folders', 'library') &&
            renderSectionGroup(
              'library',
              <section className="glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                      Music Folder Synchronization
                    </h2>
                    <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                      {totalTracks} discovered {totalTracks === 1 ? 'song' : 'songs'}
                      {missingTracks > 0 ? ` · ${missingTracks} missing` : ''}
                      {settings.lastScanTimestamp
                        ? ` · Last scanned ${formatRelativeDate(settings.lastScanTimestamp)}`
                        : ' · Not scanned yet'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={onScanNow}
                      disabled={scanProgress.active}
                      className="glass-btn px-3.5 py-2 rounded-full text-[12px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <RefreshCw
                        size={13}
                        className={scanProgress.active ? 'animate-spin' : ''}
                      />
                      <span>{scanProgress.active ? 'Scanning...' : 'Scan all'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onAddFolder}
                      className="accent-btn px-3.5 py-2 rounded-full text-[12px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <FolderOpen size={13} />
                      <span>Select folder</span>
                    </button>
                  </div>
                </div>

                {scanProgress.active && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                      <span className="truncate pr-2">
                        {scanProgress.total > 0
                          ? `Scanning: ${scanProgress.currentFile}`
                          : `Finding songs: ${scanProgress.currentFile || '...'}`}
                      </span>
                      <span>
                        {scanProgress.total > 0
                          ? `${scanProgress.scanned}/${scanProgress.total}`
                          : `${scanProgress.discovered} found`}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          background: 'var(--accent-btn-bg)',
                          width: `${
                            scanProgress.total > 0
                              ? (scanProgress.scanned / scanProgress.total) * 100
                              : 35
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {folders.length === 0 ? (
                  <p className="text-[12.5px] text-[var(--text-muted)] py-2">
                    No music folders selected yet. Click &ldquo;Select folder&rdquo; to pick any folder from your file explorer and automatically detect all songs inside its subfolders.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {folders.map((folder) => (
                      <div
                        key={folder.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                            {folder.name}
                          </p>
                          <p className="text-[11.5px] text-[var(--text-muted)] truncate tabular-nums">
                            {folder.pathLabel} · {folder.trackCount}{' '}
                            {folder.trackCount === 1 ? 'track' : 'tracks'}
                            {folder.lastScanned
                              ? ` · Scanned ${formatRelativeDate(folder.lastScanned)}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onScanFolder(folder.id)}
                            disabled={scanProgress.active}
                            title={`Rescan ${folder.name}`}
                            aria-label={`Rescan folder ${folder.name}`}
                            className="glass-btn h-8 px-2.5 rounded-full text-[11.5px] font-semibold flex items-center gap-1 disabled:opacity-45"
                          >
                            <RefreshCw size={11} />
                            <span>Scan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFolder(folder.id)}
                            aria-label={`Remove folder ${folder.name}`}
                            className="cursor-spotlight w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-[var(--border-subtle)]">
                  <label className="flex items-center justify-between gap-3 text-[13px] min-w-0">
                    <span className="text-[var(--text-primary)] whitespace-nowrap">Auto-scan on launch</span>
                    <input
                      type="checkbox"
                      checked={settings.autoScanOnStart}
                      onChange={(e) =>
                        onUpdateSettings({ autoScanOnStart: e.target.checked })
                      }
                      className="w-4 h-4 shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 text-[13px] min-w-0">
                    <span className="text-[var(--text-primary)] whitespace-nowrap">Scan interval</span>
                    <select
                      value={settings.scanIntervalMinutes}
                      onChange={(e) =>
                        onUpdateSettings({ scanIntervalMinutes: Number(e.target.value) })
                      }
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] shrink-0"
                    >
                      <option value={5}>Every 5 min</option>
                      <option value={15}>Every 15 min</option>
                      <option value={30}>Every 30 min</option>
                      <option value={60}>Every hour</option>
                    </select>
                  </label>
                </div>
              </section>
            )}

          {/* APPEARANCE & THEMES: Surface Styles */}
          {shouldShowSection('themes-surface', 'appearance') &&
            renderSectionGroup(
              'appearance',
              <section className="glass-panel rounded-2xl p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                      Themes &amp; Surface Style
                    </h2>
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                      Choose Pitch, Translucent (adaptive to album art), or Liquid Glass for either mode.
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                    <Sun size={13} aria-hidden="true" />
                    <span>Light Mode Themes</span>
                  </div>
                  {renderThemeGrid(LIGHT_THEME_CARDS)}
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                    <Moon size={13} aria-hidden="true" />
                    <span>Dark Mode Themes</span>
                  </div>
                  {renderThemeGrid(DARK_THEME_CARDS)}
                </div>
              </section>
            )}

          {/* APPEARANCE & THEMES: Accent Color */}
          {shouldShowSection('accent-color', 'appearance') &&
            renderSectionGroup(
              'appearance',
              <section className="glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Palette size={15} className="text-accent" aria-hidden="true" />
                      <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                        Accent Color
                      </h2>
                    </div>
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                      Follows the playing song automatically, or defaults to Orange (dark mode) and adjusts contrast for light mode.
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={settings.adaptiveTheme}
                      onChange={(e) =>
                        onUpdateSettings({ adaptiveTheme: e.target.checked })
                      }
                      className="w-4 h-4"
                    />
                    <span>Match song art</span>
                  </label>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {/* Match Song Art quick tile */}
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ adaptiveTheme: true })}
                    aria-pressed={settings.adaptiveTheme}
                    className={`cursor-spotlight flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-xl border transition-all ${
                      settings.adaptiveTheme
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-[0_0_16px_-6px_var(--accent-glow)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 hover:border-[var(--accent-border)]'
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center text-white shadow-sm"
                      style={{
                        background:
                          'conic-gradient(from 0deg, #ff7a1a, #ec4899, #8b5cf6, #2589ff, #10b981, #ff7a1a)',
                      }}
                    >
                      <Sparkles size={13} strokeWidth={2.2} />
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate w-full text-center">
                      Auto Song
                    </span>
                  </button>

                  {ACCENT_PRESETS.map((preset) => {
                    const selected =
                      !settings.adaptiveTheme && settings.accentColor === preset.id;
                    const isFallback =
                      settings.adaptiveTheme && settings.accentColor === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            accentColor: preset.id,
                            adaptiveTheme: false,
                          })
                        }
                        aria-pressed={selected}
                        title={preset.id === 'orange' ? 'Orange (default)' : preset.label}
                        className={`cursor-spotlight flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-xl border transition-all ${
                          selected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-[0_0_16px_-6px_var(--accent-glow)]'
                            : isFallback
                              ? 'border-[var(--accent-border)]/70 bg-[var(--bg-surface-muted)]/70'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 hover:border-[var(--accent-border)]'
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-full flex items-center justify-center text-white shadow-sm ring-1 ring-white/25"
                          style={{
                            background: `linear-gradient(135deg, ${preset.hex}, ${preset.secondaryHex})`,
                          }}
                        >
                          {selected && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate w-full text-center">
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}

                  {/* Custom color picker tile */}
                  <label
                    className={`cursor-spotlight flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-xl border transition-all cursor-pointer ${
                      !settings.adaptiveTheme && settings.accentColor === 'custom'
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-[0_0_16px_-6px_var(--accent-glow)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 hover:border-[var(--accent-border)]'
                    }`}
                    title="Pick custom accent color"
                  >
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center text-white shadow-sm ring-1 ring-white/30 relative overflow-hidden"
                      style={{ backgroundColor: settings.customAccentHex || '#ff7a1a' }}
                    >
                      <input
                        type="color"
                        value={settings.customAccentHex || '#ff7a1a'}
                        aria-label="Custom accent color"
                        onChange={(e) =>
                          onUpdateSettings({
                            accentColor: 'custom',
                            customAccentHex: e.target.value,
                            adaptiveTheme: false,
                          })
                        }
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                      {!settings.adaptiveTheme && settings.accentColor === 'custom' && (
                        <Check size={13} strokeWidth={3} className="pointer-events-none" />
                      )}
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate w-full text-center">
                      Custom
                    </span>
                  </label>
                </div>
              </section>
            )}

          {/* AUDIO & EQUALIZER: DeepField 3D */}
          {shouldShowSection('deepfield-eq', 'audio') &&
            renderSectionGroup(
              'audio',
              <section className="glass-panel rounded-2xl p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <AudioLines size={16} className="text-accent" aria-hidden="true" />
                      <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                        Sound &amp; DeepField 3D Equalizer
                      </h2>
                    </div>
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                      Mid-Side panoramic widening, mono-locked sub-bass, binaural Haas crossfeed, early reflections, and -1.0 dBFS limiter.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectEqPreset('deepfield')}
                      title="Reset to DeepField 3D defaults"
                      className="glass-btn px-2.5 py-1.5 rounded-full text-[11.5px] font-semibold flex items-center gap-1"
                    >
                      <RotateCcw size={12} />
                      <span>Reset</span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={dsp.deepFieldEnabled}
                      onClick={() =>
                        updateDsp({ deepFieldEnabled: !dsp.deepFieldEnabled }, false)
                      }
                      className={`cursor-spotlight px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-all ${
                        dsp.deepFieldEnabled
                          ? 'accent-btn'
                          : 'glass-btn text-[var(--text-secondary)]'
                      }`}
                    >
                      {dsp.deepFieldEnabled ? 'DeepField On' : 'DeepField Off'}
                    </button>
                  </div>
                </div>

                {/* Preset selector chips */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {EQ_PRESETS.map((preset) => {
                    const active = dsp.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectEqPreset(preset.id)}
                        aria-pressed={active}
                        className={`cursor-spotlight p-2.5 rounded-xl border text-left transition-all ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-[0_0_16px_-8px_var(--accent-glow)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 hover:border-[var(--accent-border)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                            {preset.label}
                          </span>
                          {active && (
                            <Check
                              size={12}
                              strokeWidth={3}
                              className="text-accent shrink-0"
                            />
                          )}
                        </div>
                        <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5 line-clamp-1">
                          {preset.tagline}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* 5-Band Graphic Equalizer */}
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      5-Band Graphic EQ
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {dsp.preset === 'custom'
                        ? 'Custom'
                        : EQ_PRESETS.find((p) => p.id === dsp.preset)?.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                    {EQ_BAND_LABELS.map((label, idx) => {
                      const value = dsp.eqBands[idx] ?? 0;
                      return (
                        <label
                          key={label}
                          className="flex sm:flex-col items-center justify-between gap-2 p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--border-subtle)]"
                        >
                          <span className="text-[11.5px] font-semibold text-[var(--text-secondary)] w-12 sm:w-auto text-left sm:text-center">
                            {label}
                          </span>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={value}
                            aria-label={`${label} equalizer gain`}
                            onChange={(e) => handleEqBandChange(idx, Number(e.target.value))}
                            className="beats-slider flex-1 sm:w-full"
                            style={{
                              background: makeTrackBg(value, -12, 12),
                              height: '4px',
                              borderRadius: '999px',
                            }}
                          />
                          <span className="text-[11.5px] font-semibold text-[var(--text-primary)] tabular-nums w-12 sm:w-auto text-right sm:text-center">
                            {value > 0 ? `+${value.toFixed(1)}` : value.toFixed(1)} dB
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* DeepField Spatial & Tonal Controls */}
                <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5">
                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Side Width Gain (M/S)
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        +{dsp.sideGainDb.toFixed(1)} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4.5}
                      step={0.1}
                      value={dsp.sideGainDb}
                      onChange={(e) => updateDsp({ sideGainDb: Number(e.target.value) })}
                      className="beats-slider w-full"
                      style={{
                        background: makeTrackBg(dsp.sideGainDb, 0, 4.5),
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Low-End Mono Cutoff
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        {Math.round(dsp.monoBassCutoffHz)} Hz
                      </span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={120}
                      step={1}
                      value={dsp.monoBassCutoffHz}
                      onChange={(e) =>
                        updateDsp({ monoBassCutoffHz: Number(e.target.value) })
                      }
                      className="beats-slider w-full"
                      style={{
                        background: makeTrackBg(dsp.monoBassCutoffHz, 100, 120),
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Early Reflections Mix
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        {Math.round(dsp.earlyReflectionWet * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.15}
                      step={0.01}
                      value={dsp.earlyReflectionWet}
                      onChange={(e) =>
                        updateDsp({ earlyReflectionWet: Number(e.target.value) })
                      }
                      className="beats-slider w-full"
                      style={{
                        background: makeTrackBg(dsp.earlyReflectionWet, 0, 0.15),
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Room Reflection Decay
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        {Math.round(dsp.earlyReflectionDecayMs)} ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={45}
                      step={1}
                      value={dsp.earlyReflectionDecayMs}
                      onChange={(e) =>
                        updateDsp({ earlyReflectionDecayMs: Number(e.target.value) })
                      }
                      className="beats-slider w-full"
                      style={{
                        background: makeTrackBg(dsp.earlyReflectionDecayMs, 15, 45),
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Binaural ITD Cross-Delay
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        {dsp.crossfeedDelayMs.toFixed(2)} ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={0.6}
                      step={0.01}
                      value={dsp.crossfeedDelayMs}
                      onChange={(e) =>
                        updateDsp({ crossfeedDelayMs: Number(e.target.value) })
                      }
                      className="beats-slider w-full"
                      style={{
                        background: makeTrackBg(dsp.crossfeedDelayMs, 0.25, 0.6),
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Head-Shadow Filter
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        {(dsp.headShadowHz / 1000).toFixed(1)} kHz
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4000}
                      max={6000}
                      step={100}
                      value={dsp.headShadowHz}
                      onChange={(e) => updateDsp({ headShadowHz: Number(e.target.value) })}
                      className="beats-slider w-full"
                      style={{
                        background: makeTrackBg(dsp.headShadowHz, 4000, 6000),
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Mid Sub-Bass Shelf (60 Hz)
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        +{dsp.subBassGainDb.toFixed(1)} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3.5}
                      step={0.1}
                      value={dsp.subBassGainDb}
                      onChange={(e) => updateDsp({ subBassGainDb: Number(e.target.value) })}
                      className="beats-slider w-full"
                      style={{
                        background: makeTrackBg(dsp.subBassGainDb, 0, 3.5),
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Atmos Air Shelf (11 kHz)
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        +{dsp.airGainDb.toFixed(1)} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4.0}
                      step={0.1}
                      value={dsp.airGainDb}
                      onChange={(e) => updateDsp({ airGainDb: Number(e.target.value) })}
                      className="beats-slider w-full"
                      style={{
                        background: makeTrackBg(dsp.airGainDb, 0, 4.0),
                        height: '4px',
                        borderRadius: '999px',
                      }}
                    />
                  </label>
                </div>

                <p className="text-[11px] text-[var(--text-muted)] pt-1">
                  DeepField curve automatically keeps center vocals anchored (+1.5 dB @ 2 kHz Mid), clears boxiness ({dsp.mudCutDb.toFixed(1)} dB @ 300 Hz), lifts spatial pinna cues (+{dsp.pinnaPresenceDb.toFixed(1)} dB @ 3.4 kHz Side), and protects peaks with a -1.0 dBFS limiter.
                </p>
              </section>
            )}

          {/* AUDIO & EQUALIZER: Independent Sound Effects */}
          <SoundEffectsSection
            soundEffects={settings.soundEffects}
            isDark={isDark}
            onChange={(soundEffects) => onUpdateSettings({ soundEffects })}
            showWidener={shouldShowSection('stereo-widener', 'audio')}
            showReverseStereo={shouldShowSection('reverse-stereo', 'audio')}
            showAcousticSpace={shouldShowSection('acoustic-space', 'audio')}
            wrapSection={(node) => renderSectionGroup('audio', node)}
          />

          {/* PLAYBACK & LYRICS: Controls */}
          {shouldShowSection('playback-controls', 'playback') &&
            renderSectionGroup(
              'playback',
              <section className="glass-panel rounded-2xl p-5 space-y-4">
                <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                  Playback &amp; Lyrics
                </h2>

                <div className="grid grid-cols-1 2xl:grid-cols-2 gap-x-6 gap-y-3.5">
                  <label className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-[var(--text-primary)]">Playback speed</span>
                    <select
                      value={settings.playbackRate}
                      onChange={(e) =>
                        onUpdateSettings({ playbackRate: Number(e.target.value) })
                      }
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px] tabular-nums"
                    >
                      <option value={0.75}>0.75x</option>
                      <option value={1}>1.0x</option>
                      <option value={1.25}>1.25x</option>
                      <option value={1.5}>1.5x</option>
                      <option value={2}>2.0x</option>
                    </select>
                  </label>

                  <label className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-[var(--text-primary)]">Playback mode</span>
                    <select
                      value={getActivePlaybackMode(settings.repeatMode, settings.shuffle)}
                      onChange={(e) => {
                        const next = e.target.value as PlaybackMode;
                        if (next === 'shuffle') {
                          onUpdateSettings({ shuffle: true, repeatMode: 'off' });
                        } else if (next === 'repeat-one') {
                          onUpdateSettings({ shuffle: false, repeatMode: 'one' });
                        } else if (next === 'repeat-all') {
                          onUpdateSettings({ shuffle: false, repeatMode: 'all' });
                        } else {
                          onUpdateSettings({ shuffle: false, repeatMode: 'off' });
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px]"
                    >
                      <option value="sequential">1 by 1 (normal)</option>
                      <option value="repeat-all">Loop all</option>
                      <option value="repeat-one">Loop one</option>
                      <option value="shuffle">Smart shuffle</option>
                    </select>
                  </label>

                  <label className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-[var(--text-primary)]">Crossfade (seconds)</span>
                    <input
                      type="number"
                      min={0}
                      max={8}
                      step={0.5}
                      value={settings.crossfadeSeconds}
                      onChange={(e) =>
                        onUpdateSettings({ crossfadeSeconds: Number(e.target.value) })
                      }
                      className="w-20 px-2.5 py-1 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px] tabular-nums text-right"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-[var(--text-primary)]">Lyrics font size</span>
                    <select
                      value={settings.lyricsFontSize}
                      onChange={(e) =>
                        onUpdateSettings({
                          lyricsFontSize: e.target.value as AppSettings['lyricsFontSize'],
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px]"
                    >
                      <option value="sm">Small</option>
                      <option value="md">Medium</option>
                      <option value="lg">Large</option>
                    </select>
                  </label>

                  <label className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-[var(--text-primary)]">Auto-match .LRC files</span>
                    <input
                      type="checkbox"
                      checked={settings.autoMatchLrc}
                      onChange={(e) =>
                        onUpdateSettings({ autoMatchLrc: e.target.checked })
                      }
                      className="w-4 h-4"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="flex items-center gap-1.5 text-[var(--text-primary)]">
                      <Timer size={14} aria-hidden="true" />
                      <span>Sleep timer</span>
                    </span>
                    <select
                      value={sleepMinutes ?? 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onSetSleepTimer(val > 0 ? val : null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px]"
                    >
                      <option value={0}>Off</option>
                      <option value={15}>15 min</option>
                      <option value={30}>30 min</option>
                      <option value={45}>45 min</option>
                      <option value={60}>60 min</option>
                    </select>
                  </label>
                </div>

                {/* Smart Shuffle & Flow */}
                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Shuffle size={14} className="text-accent shrink-0" aria-hidden="true" />
                      <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        Smart Shuffle &amp; Flow
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11.5px] font-medium text-[var(--text-secondary)] tabular-nums">
                        {shufflePlayedCount} / {shufflePoolCount} played
                      </span>
                      <button
                        type="button"
                        onClick={onResetShuffleCycle}
                        disabled={shufflePoolCount === 0}
                        className="glass-btn px-2.5 py-1 rounded-full text-[11.5px] font-semibold flex items-center gap-1.5 disabled:opacity-45"
                      >
                        <RotateCcw size={12} />
                        <span>Reset cycle</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                    Plays every song once before repeating, spreads out same-artist tracks (or keeps whole albums in order), and adapts weights using favorites, play counts, finishes, and skips.
                  </p>

                  <div className="grid grid-cols-1 2xl:grid-cols-2 gap-x-6 gap-y-3.5">
                    <label className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="text-[var(--text-primary)] whitespace-nowrap">Shuffle style</span>
                      <select
                        value={settings.shuffleSettings.mode}
                        onChange={(e) =>
                          onUpdateSettings({
                            shuffleSettings: {
                              ...settings.shuffleSettings,
                              mode: e.target.value as ShuffleMode,
                            },
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px] shrink-0"
                      >
                        <option value="smart">Smart balanced</option>
                        <option value="artist-spaced">Artist-spaced</option>
                        <option value="album">Whole albums</option>
                      </select>
                    </label>

                    <label className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="text-[var(--text-primary)] whitespace-nowrap">No-repeat scope</span>
                      <select
                        value={settings.shuffleSettings.noRepeatScope}
                        onChange={(e) =>
                          onUpdateSettings({
                            shuffleSettings: {
                              ...settings.shuffleSettings,
                              noRepeatScope: e.target.value as ShuffleNoRepeatScope,
                            },
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px] shrink-0"
                      >
                        <option value="queue">Current queue</option>
                        <option value="library">Entire library</option>
                      </select>
                    </label>

                    <label className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="text-[var(--text-primary)]">Artist spacing</span>
                      <input
                        type="checkbox"
                        checked={settings.shuffleSettings.artistSpacing}
                        onChange={(e) =>
                          onUpdateSettings({
                            shuffleSettings: {
                              ...settings.shuffleSettings,
                              artistSpacing: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4 shrink-0"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="text-[var(--text-primary)]">Skip &amp; play awareness</span>
                      <input
                        type="checkbox"
                        checked={settings.shuffleSettings.skipPlayAware}
                        onChange={(e) =>
                          onUpdateSettings({
                            shuffleSettings: {
                              ...settings.shuffleSettings,
                              skipPlayAware: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4 shrink-0"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 text-[13px] 2xl:col-span-2">
                      <span className="text-[var(--text-primary)]">
                        Auto-reset cycle when every song has played
                      </span>
                      <input
                        type="checkbox"
                        checked={settings.shuffleSettings.autoResetCycle}
                        onChange={(e) =>
                          onUpdateSettings({
                            shuffleSettings: {
                              ...settings.shuffleSettings,
                              autoResetCycle: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4"
                      />
                    </label>
                  </div>
                </div>
              </section>
            )}

          {/* PLAYBACK & LYRICS: Dedicated Lyrics Folder */}
          {shouldShowSection('lyrics-folder', 'playback') &&
            renderSectionGroup(
              'playback',
              <section className="glass-panel rounded-2xl p-5 space-y-4">
                <div className="space-y-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileText size={15} className="text-accent shrink-0" aria-hidden="true" />
                      <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                        Dedicated Lyrics Folder
                      </h2>
                    </div>
                    <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 tabular-nums">
                      {buildLyricsFolderStatusText({
                        connected: lyricsFolderConnected,
                        folderName: settings.lyricsFolderName,
                        folderPath: settings.lyricsFolderPath,
                        matchedLyricsCount,
                        hasDirectAccess: lyricsFolderHasDirectAccess,
                      })}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onChooseLyricsFolder}
                      className="accent-btn px-3.5 py-1.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <FolderOpen size={13} />
                      <span>
                        {lyricsFolderConnected ? 'Change folder' : 'Choose folder'}
                      </span>
                    </button>
                    {lyricsFolderConnected && (
                      <>
                        <button
                          type="button"
                          onClick={onSyncLyricsFolder}
                          disabled={lyricsFolderSyncing}
                          className="glass-btn px-3 py-1.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <RefreshCw
                            size={12}
                            className={lyricsFolderSyncing ? 'animate-spin' : ''}
                          />
                          <span>{lyricsFolderSyncing ? 'Syncing...' : 'Sync now'}</span>
                        </button>
                        {isDesktopApp && lyricsFolderHasDirectAccess && onOpenLyricsFolder && (
                          <button
                            type="button"
                            onClick={onOpenLyricsFolder}
                            className="glass-btn px-3 py-1.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Folder size={12} />
                            <span>Open folder</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onDisconnectLyricsFolder}
                          title="Disconnect lyrics folder"
                          className="glass-btn px-3 py-1.5 rounded-full text-[12px] font-semibold text-rose-500 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Unlink size={12} />
                          <span>Disconnect</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!lyricsPathDraft.trim() || savingLyricsPath) return;
                    setSavingLyricsPath(true);
                    try {
                      await onSetLyricsFolderPath(lyricsPathDraft);
                    } finally {
                      setSavingLyricsPath(false);
                    }
                  }}
                  className="pt-3 border-t border-[var(--border-subtle)] space-y-2"
                >
                  <label
                    htmlFor="lyrics-folder-path-input"
                    className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Destination path
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      id="lyrics-folder-path-input"
                      type="text"
                      value={lyricsPathDraft}
                      onChange={(e) => setLyricsPathDraft(e.target.value)}
                      placeholder="C:\Users\You\Music\Lyrics or ~/Music/Lyrics"
                      title={settings.lyricsFolderPath || 'Enter a folder path on your PC'}
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-surface-strong)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                    />
                    <button
                      type="submit"
                      disabled={!lyricsPathDraft.trim() || savingLyricsPath}
                      className="glass-btn px-3.5 py-2 rounded-xl text-[12px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      {savingLyricsPath ? 'Saving...' : 'Save path'}
                    </button>
                  </div>
                </form>
              </section>
            )}

          {/* STORAGE & CACHE: Local Data */}
          {shouldShowSection('local-data', 'storage') &&
            renderSectionGroup(
              'storage',
              <section className="glass-panel rounded-2xl p-5 space-y-5">
                <div className="space-y-2">
                  <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                    Library Summary
                  </h2>
                  <p className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                    {totalTracks} {totalTracks === 1 ? 'song' : 'songs'}
                    <span aria-hidden="true"> · </span>
                    {folders.length} {folders.length === 1 ? 'folder' : 'folders'}
                    <span aria-hidden="true"> · </span>
                    {matchedLyricsCount} synced lyrics
                    {missingTracks > 0 ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        {missingTracks} missing
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                      Local Data
                    </h2>
                    <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                      Removing cache or history never deletes your audio files or custom lyrics.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onClearCache}
                      className="glass-btn px-3.5 py-2 rounded-full text-[12px] font-semibold"
                    >
                      Clear artwork cache
                    </button>
                    <button
                      type="button"
                      onClick={onClearHistory}
                      className="glass-btn px-3.5 py-2 rounded-full text-[12px] font-semibold text-rose-500"
                    >
                      Clear history
                    </button>
                  </div>
                </div>
              </section>
            )}
        </div>
      </div>
    </div>
  );
}
