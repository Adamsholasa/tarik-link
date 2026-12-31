import type {
  AccentThemeId,
  AppSettings,
  AudioBitrate,
  AudioFormat,
  DefaultQuality,
  FilenameStyle,
  HistoryItem,
  MediaMode,
  ThemePreference,
} from '../types/api';

const SETTINGS_KEY = 'uld_settings_v1';
const ACCENT_THEME_KEY = 'sholix_accent_theme_v1';
const HISTORY_KEY = 'uld_history_v1';
const MAX_HISTORY_ITEMS = 50;

const VALID_MODES: readonly MediaMode[] = ['auto', 'video', 'audio', 'mute', 'gallery', 'direct'];
const VALID_QUALITIES: readonly DefaultQuality[] = [
  'best',
  '1080p',
  '720p',
  '480p',
  '360p',
  'audio_best',
  'audio_mp3',
  'audio_m4a',
  'audio_opus',
  'audio_wav',
];
const VALID_AUDIO_FORMATS: readonly AudioFormat[] = ['best', 'mp3', 'm4a', 'opus', 'wav'];
const VALID_AUDIO_BITRATES: readonly AudioBitrate[] = ['128', '192', '320'];
const VALID_FILENAME_STYLES: readonly FilenameStyle[] = ['classic', 'pretty', 'basic', 'nerdy'];
const VALID_THEMES: readonly ThemePreference[] = ['light', 'dark'];
const VALID_ACCENT_THEMES: readonly AccentThemeId[] = [
  'sholix',
  'terracotta',
  'emerald',
  'ocean',
  'coral',
];

export function getAccentTheme(): AccentThemeId {
  try {
    const raw = window.localStorage.getItem(ACCENT_THEME_KEY) as AccentThemeId | null;
    if (raw && VALID_ACCENT_THEMES.includes(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage read errors cleanly.
  }
  return 'sholix';
}

export function saveAccentTheme(accent: AccentThemeId): AccentThemeId {
  const safe = VALID_ACCENT_THEMES.includes(accent) ? accent : 'sholix';
  try {
    window.localStorage.setItem(ACCENT_THEME_KEY, safe);
  } catch {
    // Ignore storage write errors cleanly.
  }
  return safe;
}

export function normalizeBackendUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  return trimmed.replace(/\/+$/, '');
}

function getEnvFallbackBackendUrl(): string {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  return typeof envUrl === 'string' ? normalizeBackendUrl(envUrl) : '';
}

function getDefaultSettings(): AppSettings {
  return {
    backendUrl: getEnvFallbackBackendUrl(),
    apiKey: '',
    defaultQuality: 'best',
    defaultMode: 'auto',
    audioFormat: 'best',
    audioBitrate: '128',
    filenameStyle: 'pretty',
    forceProxy: false,
    theme: 'light',
    accentTheme: getAccentTheme(),
  };
}

export function getSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const storedUrl =
      typeof parsed.backendUrl === 'string' ? normalizeBackendUrl(parsed.backendUrl) : '';
    return {
      backendUrl: storedUrl || defaults.backendUrl,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      defaultQuality:
        parsed.defaultQuality && VALID_QUALITIES.includes(parsed.defaultQuality)
          ? parsed.defaultQuality
          : defaults.defaultQuality,
      defaultMode:
        parsed.defaultMode && VALID_MODES.includes(parsed.defaultMode)
          ? parsed.defaultMode
          : defaults.defaultMode,
      audioFormat:
        parsed.audioFormat && VALID_AUDIO_FORMATS.includes(parsed.audioFormat)
          ? parsed.audioFormat
          : defaults.audioFormat,
      audioBitrate:
        parsed.audioBitrate && VALID_AUDIO_BITRATES.includes(parsed.audioBitrate)
          ? parsed.audioBitrate
          : defaults.audioBitrate,
      filenameStyle:
        parsed.filenameStyle && VALID_FILENAME_STYLES.includes(parsed.filenameStyle)
          ? parsed.filenameStyle
          : defaults.filenameStyle,
      forceProxy: typeof parsed.forceProxy === 'boolean' ? parsed.forceProxy : defaults.forceProxy,
      theme:
        parsed.theme && VALID_THEMES.includes(parsed.theme) ? parsed.theme : defaults.theme,
      accentTheme:
        defaults.accentTheme !== 'sholix'
          ? defaults.accentTheme
          : parsed.accentTheme && VALID_ACCENT_THEMES.includes(parsed.accentTheme)
            ? parsed.accentTheme
            : 'sholix',
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const current = getSettings();
  const resolvedAccent =
    partial.accentTheme && VALID_ACCENT_THEMES.includes(partial.accentTheme)
      ? saveAccentTheme(partial.accentTheme)
      : current.accentTheme;
  const next: AppSettings = {
    ...current,
    ...partial,
    backendUrl:
      partial.backendUrl !== undefined
        ? normalizeBackendUrl(partial.backendUrl)
        : current.backendUrl,
    apiKey: partial.apiKey !== undefined ? partial.apiKey.trim() : current.apiKey,
    accentTheme: resolvedAccent,
  };
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode errors safely.
  }
  return next;
}

export function getHistory(): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is HistoryItem =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.url === 'string' &&
        typeof item.title === 'string',
    );
  } catch {
    return [];
  }
}

function persistHistory(items: HistoryItem[]): HistoryItem[] {
  const trimmed = items.slice(0, MAX_HISTORY_ITEMS);
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors cleanly.
  }
  return trimmed;
}

export function addHistoryItem(
  entry: Omit<HistoryItem, 'id' | 'downloadedAt'>,
): HistoryItem[] {
  const current = getHistory();
  const newItem: HistoryItem = {
    ...entry,
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    downloadedAt: new Date().toISOString(),
  };
  const deduped = current.filter(
    (item) => !(item.url === entry.url && item.formatLabel === entry.formatLabel),
  );
  return persistHistory([newItem, ...deduped]);
}

export function removeHistoryItem(id: string): HistoryItem[] {
  const next = getHistory().filter((item) => item.id !== id);
  return persistHistory(next);
}

export function clearHistory(): HistoryItem[] {
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore storage errors cleanly.
  }
  return [];
}
