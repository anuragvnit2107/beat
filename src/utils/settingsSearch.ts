export type SettingsCategoryId =
  | 'general'
  | 'library'
  | 'appearance'
  | 'audio'
  | 'playback'
  | 'storage';

export interface SettingsCategoryMeta {
  id: SettingsCategoryId;
  label: string;
  description: string;
  keywords: string[];
}

export interface SettingsSectionMeta {
  id: string;
  category: SettingsCategoryId;
  title: string;
  keywords: string[];
}

export const SETTINGS_CATEGORIES: SettingsCategoryMeta[] = [
  {
    id: 'general',
    label: 'General',
    description: 'Session behavior, notifications, cursor responsivity, and display scaling.',
    keywords: [
      'general',
      'cursor',
      'responsivity',
      'performance',
      'linux',
      'zoom',
      'display',
      'scale',
      'dpi',
      'session',
      'restore',
      'notification',
      'notifications',
      'alert',
    ],
  },
  {
    id: 'library',
    label: 'Music Library & Folders',
    description: 'Manage local music folders, automatic scanning, and sync intervals.',
    keywords: [
      'music',
      'library',
      'folder',
      'folders',
      'sync',
      'synchronization',
      'scan',
      'auto-scan',
      'launch',
      'interval',
      'rescan',
      'import',
      'discover',
      'missing',
    ],
  },
  {
    id: 'appearance',
    label: 'Appearance & Themes',
    description: 'Choose surface styles, light or dark themes, and adaptive accent colors.',
    keywords: [
      'appearance',
      'theme',
      'themes',
      'surface',
      'pitch',
      'translucent',
      'liquid',
      'glass',
      'light',
      'dark',
      'oled',
      'accent',
      'color',
      'orange',
      'amber',
      'coral',
      'crimson',
      'rose',
      'violet',
      'indigo',
      'blue',
      'teal',
      'emerald',
      'custom',
      'adaptive',
      'album art',
      'match song art',
      'palette',
    ],
  },
  {
    id: 'audio',
    label: 'Audio & Equalizer',
    description: 'DeepField 3D surround shaping, presets, 5-band graphic EQ, and spatial tuning.',
    keywords: [
      'audio',
      'sound',
      'equalizer',
      'eq',
      'deepfield',
      '3d',
      'surround',
      'spatial',
      'preset',
      'flat',
      'vocal',
      'bass',
      'boost',
      'acoustic',
      'air',
      'late night',
      '60 hz',
      '250 hz',
      '1 khz',
      '4 khz',
      '12 khz',
      'side width',
      'mono',
      'cutoff',
      'early reflections',
      'decay',
      'crossfeed',
      'itd',
      'head-shadow',
      'sub-bass',
      'atmos',
      'limiter',
      'mid-side',
    ],
  },
  {
    id: 'playback',
    label: 'Playback & Lyrics',
    description: 'Control playback speed, loop modes, crossfade, sleep timer, and .LRC lyrics.',
    keywords: [
      'playback',
      'lyrics',
      'speed',
      'rate',
      'mode',
      'loop',
      'repeat',
      'shuffle',
      'no-repeat',
      'cycle',
      'artist spacing',
      'album shuffle',
      'skip awareness',
      'sequential',
      'crossfade',
      'sleep',
      'timer',
      'lrc',
      'font',
      'size',
      'auto-match',
      'dedicated',
      'lyrics folder',
      'sync now',
      'disconnect',
    ],
  },
  {
    id: 'storage',
    label: 'Storage & Cache',
    description: 'Review local library totals and clear cached artwork or playback history.',
    keywords: [
      'storage',
      'cache',
      'data',
      'local',
      'artwork',
      'clear',
      'history',
      'delete',
      'reset',
      'tracks',
      'songs',
      'cleanup',
    ],
  },
];

export const SETTINGS_SECTIONS: SettingsSectionMeta[] = [
  {
    id: 'cursor-display',
    category: 'general',
    title: 'Cursor & Display Scale',
    keywords: [
      'cursor',
      'responsivity',
      'off',
      'subtle',
      'balanced',
      'high',
      'zoom',
      'scale',
      'auto',
      'manual',
      'display',
      'screen',
      'laptop',
      'linux',
      'percent',
    ],
  },
  {
    id: 'app-behavior',
    category: 'general',
    title: 'Session & Notifications',
    keywords: [
      'restore',
      'last session',
      'session',
      'notifications',
      'track notifications',
      'enabled',
      'disabled',
      'startup',
      'behavior',
      'general',
    ],
  },
  {
    id: 'music-folders',
    category: 'library',
    title: 'Music Folder Synchronization',
    keywords: [
      'music',
      'folder',
      'folders',
      'synchronization',
      'sync',
      'scan',
      'scan all',
      'select folder',
      'auto-scan',
      'launch',
      'interval',
      'library',
      'missing',
      'rescan',
    ],
  },
  {
    id: 'themes-surface',
    category: 'appearance',
    title: 'Themes & Surface Style',
    keywords: [
      'theme',
      'themes',
      'surface',
      'style',
      'pitch light',
      'translucent light',
      'liquid glass light',
      'pitch dark',
      'translucent dark',
      'liquid glass dark',
      'light mode',
      'dark mode',
      'oled',
      'glass',
      'appearance',
    ],
  },
  {
    id: 'accent-color',
    category: 'appearance',
    title: 'Accent Color',
    keywords: [
      'accent',
      'color',
      'match song art',
      'adaptive',
      'auto song',
      'orange',
      'amber',
      'coral',
      'crimson',
      'rose',
      'violet',
      'indigo',
      'blue',
      'teal',
      'emerald',
      'custom',
      'picker',
      'hex',
      'appearance',
    ],
  },
  {
    id: 'deepfield-eq',
    category: 'audio',
    title: 'Sound & DeepField 3D Equalizer',
    keywords: [
      'sound',
      'audio',
      'equalizer',
      'eq',
      'deepfield',
      '3d',
      'surround',
      'preset',
      'flat',
      'studio vocal',
      'bass boost',
      'acoustic air',
      'late night',
      'graphic eq',
      '60 hz',
      '250 hz',
      '1 khz',
      '4 khz',
      '12 khz',
      'side width',
      'mono',
      'cutoff',
      'early reflections',
      'room reflection',
      'decay',
      'binaural',
      'itd',
      'crossfeed',
      'head-shadow',
      'sub-bass',
      'atmos air',
      'limiter',
    ],
  },
  {
    id: 'stereo-widener',
    category: 'audio',
    title: 'Stereo Widener',
    keywords: [
      'stereo',
      'widener',
      'width',
      'mid-side',
      'linkwitz-riley',
      'bass mono',
      'haas',
      'micro-delay',
      'harmonic exciter',
      'tanh',
      'air',
      'shimmer',
      'dry',
      'wet',
      'phase',
      'sound effect',
    ],
  },
  {
    id: 'reverse-stereo',
    category: 'audio',
    title: 'Reverse Stereo',
    keywords: [
      'reverse',
      'stereo',
      'swap',
      'flip',
      'pan-flip',
      'rotation',
      'mono',
      'left',
      'right',
      'click-free',
      'channel',
      'sound effect',
    ],
  },
  {
    id: 'acoustic-space',
    category: 'audio',
    title: 'Acoustic Space Modes',
    keywords: [
      'acoustic',
      'space',
      'reverb',
      'concert',
      'arena',
      'stadium',
      'cave',
      'echo',
      'cinema',
      'hall',
      'theater',
      'x-curve',
      'surround',
      'pre-delay',
      'rt60',
      'damping',
      'sound effect',
    ],
  },
  {
    id: 'playback-controls',
    category: 'playback',
    title: 'Playback & Lyrics',
    keywords: [
      'playback',
      'speed',
      'mode',
      'loop',
      'repeat',
      'shuffle',
      'smart shuffle',
      'no-repeat',
      'cycle',
      'reset cycle',
      'artist spacing',
      'album shuffle',
      'whole albums',
      'skip',
      'rating',
      'play count',
      'sequential',
      'crossfade',
      'sleep',
      'timer',
      'lyrics',
      'font size',
      'auto-match',
      'lrc',
    ],
  },
  {
    id: 'lyrics-folder',
    category: 'playback',
    title: 'Dedicated Lyrics Folder',
    keywords: [
      'dedicated',
      'lyrics',
      'folder',
      'lrc',
      'auto-save',
      'auto-match',
      'sync',
      'disconnect',
      'choose folder',
      'change folder',
      'path',
      'destination',
      'location',
      'directory',
      'save',
      'storage',
    ],
  },
  {
    id: 'local-data',
    category: 'storage',
    title: 'Local Data & Cache',
    keywords: [
      'local',
      'data',
      'storage',
      'cache',
      'artwork',
      'clear artwork cache',
      'history',
      'clear history',
      'library',
      'summary',
      'songs',
      'tracks',
    ],
  },
];

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getMatchingSectionIds(query: string): string[] {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return SETTINGS_SECTIONS.map((s) => s.id);
  }
  const tokens = normalized.split(' ');
  return SETTINGS_SECTIONS.filter((section) => {
    const category = SETTINGS_CATEGORIES.find((c) => c.id === section.category);
    const haystack = [
      section.title,
      ...section.keywords,
      category?.label ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  }).map((s) => s.id);
}

export function getMatchingCategoryIds(query: string): SettingsCategoryId[] {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return SETTINGS_CATEGORIES.map((c) => c.id);
  }
  const matchedSectionIds = new Set(getMatchingSectionIds(normalized));
  const matchedFromSections = new Set(
    SETTINGS_SECTIONS.filter((s) => matchedSectionIds.has(s.id)).map((s) => s.category)
  );
  const tokens = normalized.split(' ');
  return SETTINGS_CATEGORIES.filter((category) => {
    if (matchedFromSections.has(category.id)) return true;
    const haystack = [category.label, category.description, ...category.keywords]
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  }).map((c) => c.id);
}

export function getCategoryMeta(id: SettingsCategoryId): SettingsCategoryMeta {
  return (
    SETTINGS_CATEGORIES.find((category) => category.id === id) ?? SETTINGS_CATEGORIES[0]
  );
}
