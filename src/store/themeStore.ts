import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_PRESET,
  DEFAULT_THEME_COLORS,
  THEME_COLOR_FIELDS,
  THEME_PRESETS,
  type PresetId,
  type ThemeColorKey,
  type ThemeColors,
  type ThemePreset,
} from '@/theme/palettes';

const STORAGE_KEY = 'steeny_appearance';
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export interface AppearanceState {
  preset: ThemePreset;
  colors: ThemeColors;
  /** Hide per-track play counts in lists. */
  hidePlayCounts: boolean;
  /** Denser list rows. */
  compactRows: boolean;
  setPreset: (preset: PresetId) => void;
  setColor: (key: ThemeColorKey, value: string) => void;
  resetTheme: () => void;
  setHidePlayCounts: (value: boolean) => void;
  setCompactRows: (value: boolean) => void;
  hydrate: () => Promise<void>;
}

type SavedAppearance = Pick<AppearanceState, 'preset' | 'colors' | 'hidePlayCounts' | 'compactRows'>;

const isPreset = (value: unknown): value is PresetId =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(THEME_PRESETS, value);

const hex = (value: unknown, fallback: string) =>
  typeof value === 'string' && HEX_COLOR.test(value) ? value.toLowerCase() : fallback;

/** Six flat colours and these presets were all that versions before the site's palette stored. */
const LEGACY_ACCENT = '#9a7bff';
const LEGACY_PRESETS: Record<string, PresetId> = { dark: 'classic', black: 'classic', light: 'daylight' };

function fromLegacy(raw: Record<string, unknown>): Pick<AppearanceState, 'preset' | 'colors'> {
  const preset = LEGACY_PRESETS[String(raw.preset)];
  const base = THEME_PRESETS[preset ?? DEFAULT_PRESET].colors;
  const accent = hex(raw.accent, LEGACY_ACCENT);
  // A chosen accent survives the move; the old default becomes the preset's own.
  const ownAccent = accent === LEGACY_ACCENT ? base.accent : accent;

  if (preset) {
    return {
      preset: ownAccent === base.accent ? preset : 'custom',
      colors: { ...base, accent: ownAccent },
    };
  }

  const background = hex(raw.background, base.background);
  const surface = hex(raw.surface, base.card);
  return {
    preset: 'custom',
    colors: {
      root: background,
      background,
      sidebar: background,
      surface,
      card: surface,
      text: hex(raw.textPrimary, base.text),
      muted: hex(raw.textSecondary, base.muted),
      accent: ownAccent,
    },
  };
}

function restore(raw: Record<string, unknown>): SavedAppearance {
  const flags = {
    hidePlayCounts: Boolean(raw.hidePlayCounts),
    compactRows: Boolean(raw.compactRows),
  };
  const saved = raw.colors;
  if (!saved || typeof saved !== 'object') return { ...fromLegacy(raw), ...flags };
  if (isPreset(raw.preset)) {
    // Presets are read from the app, so a corrected palette reaches everyone.
    return { preset: raw.preset, colors: THEME_PRESETS[raw.preset].colors, ...flags };
  }
  const colors = { ...DEFAULT_THEME_COLORS };
  for (const { key } of THEME_COLOR_FIELDS) {
    colors[key] = hex((saved as Record<string, unknown>)[key], colors[key]);
  }
  return { preset: 'custom', colors, ...flags };
}

export const useThemeStore = create<AppearanceState>((set, get) => {
  const update = (patch: Partial<SavedAppearance>) => {
    set(patch);
    const { preset, colors, hidePlayCounts, compactRows } = get();
    const saved: SavedAppearance = { preset, colors, hidePlayCounts, compactRows };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
  };

  return {
    preset: DEFAULT_PRESET,
    colors: DEFAULT_THEME_COLORS,
    hidePlayCounts: false,
    compactRows: false,
    setPreset: (preset) => update({ preset, colors: THEME_PRESETS[preset].colors }),
    setColor: (key, value) =>
      update({ preset: 'custom', colors: { ...get().colors, [key]: value.toLowerCase() } }),
    resetTheme: () => update({ preset: DEFAULT_PRESET, colors: DEFAULT_THEME_COLORS }),
    setHidePlayCounts: (hidePlayCounts) => update({ hidePlayCounts }),
    setCompactRows: (compactRows) => update({ compactRows }),
    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) set(restore(JSON.parse(raw) as Record<string, unknown>));
      } catch {
        /* keep defaults */
      }
    },
  };
});
