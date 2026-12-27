/**
 * Colour presets of the Steeny website (`static/js/interface-customizer.js`).
 * Keep the ids, labels and values in step with it: the same names are shown in
 * «Настройки → Интерфейс» on both sides.
 */
export interface ThemeColors {
  root: string;
  background: string;
  sidebar: string;
  surface: string;
  card: string;
  text: string;
  muted: string;
  accent: string;
}

export type ThemeColorKey = keyof ThemeColors;

export type PresetId =
  | 'classic'
  | 'old'
  | 'midnight'
  | 'amethyst'
  | 'forest'
  | 'ocean'
  | 'rose'
  | 'oled'
  | 'daylight';

/** `custom` means a preset whose colours the listener changed by hand. */
export type ThemePreset = PresetId | 'custom';

const colors = (
  root: string,
  background: string,
  sidebar: string,
  surface: string,
  card: string,
  text: string,
  muted: string,
  accent: string,
): ThemeColors => ({ root, background, sidebar, surface, card, text, muted, accent });

export const THEME_PRESETS: Record<PresetId, { label: string; colors: ThemeColors }> = {
  classic: {
    label: 'Steeny Classic',
    colors: colors('#000000', '#000000', '#000000', '#000000', '#0e0e0e', '#f3ede4', '#b3a797', '#a78bfa'),
  },
  old: {
    label: 'Steeny Old',
    colors: colors('#0b0908', '#15110e', '#171310', '#211b16', '#1d1814', '#f3ede4', '#b3a797', '#a78bfa'),
  },
  midnight: {
    label: 'Midnight',
    colors: colors('#030712', '#08101f', '#0b1324', '#111c30', '#14213a', '#f3f7ff', '#94a3b8', '#73a7ff'),
  },
  amethyst: {
    label: 'Amethyst',
    colors: colors('#0d0614', '#160b20', '#1b0e27', '#281537', '#321b44', '#f9efff', '#c1a7cf', '#c274ff'),
  },
  forest: {
    label: 'Forest',
    colors: colors('#04100c', '#091a13', '#0b2118', '#123126', '#153a2c', '#ecfff5', '#9bbcad', '#55d99b'),
  },
  ocean: {
    label: 'Ocean',
    colors: colors('#031014', '#071b23', '#09242d', '#0d3440', '#103d4a', '#ecfbff', '#93b8c2', '#41cce1'),
  },
  rose: {
    label: 'Rose',
    colors: colors('#14070b', '#200c12', '#281017', '#381720', '#421c27', '#fff1f5', '#c7a0aa', '#ff7ea7'),
  },
  oled: {
    label: 'OLED',
    colors: colors('#000000', '#050505', '#090909', '#111111', '#151515', '#f7f7f7', '#a0a0a0', '#a78bfa'),
  },
  daylight: {
    label: 'Daylight',
    colors: colors('#dce2ec', '#f7f9fc', '#e9eef6', '#ffffff', '#eef2f8', '#182235', '#637087', '#5b5ee8'),
  },
};

export const DEFAULT_PRESET: PresetId = 'classic';
export const DEFAULT_THEME_COLORS = THEME_PRESETS[DEFAULT_PRESET].colors;

/** Colour fields in the order and wording of the site's constructor. */
export const THEME_COLOR_FIELDS: { key: ThemeColorKey; label: string }[] = [
  { key: 'root', label: 'Фон окна' },
  { key: 'background', label: 'Основной фон' },
  { key: 'sidebar', label: 'Панели' },
  { key: 'surface', label: 'Элементы' },
  { key: 'card', label: 'Карточки' },
  { key: 'text', label: 'Основной текст' },
  { key: 'muted', label: 'Вторичный текст' },
  { key: 'accent', label: 'Акцент' },
];
