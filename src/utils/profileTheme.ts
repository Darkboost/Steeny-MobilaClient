import { mixHex, withAlpha, type ThemeColors } from '@/theme';
import type {
  ProfileBlockLayout,
  ProfileCustomization,
  ProfileElements,
  ProfileLayout,
} from '@/types';

const HEX = /^#[0-9a-fA-F]{6}$/;

export const PROFILE_ELEMENT_KEYS: (keyof ProfileElements)[] = [
  'about',
  'stats',
  'favorite_track',
  'playlists',
  'comments',
];

export const PROFILE_ELEMENT_LABELS: Record<keyof ProfileElements, string> = {
  about: 'Описание и ссылки',
  stats: 'Статистика',
  favorite_track: 'Любимый трек',
  playlists: 'Плейлисты',
  comments: 'Комментарии',
};

export const PROFILE_THEME_DEFAULTS: ProfileCustomization = {
  background_color: '#080706',
  card_color: null,
  border_color: null,
  accent_color: '#9b7af7',
  text_color: '#f4efe9',
  muted_text_color: '#aa9f94',
  content_opacity: 88,
  elements: {
    about: true,
    stats: true,
    favorite_track: true,
    playlists: true,
    comments: true,
  },
  layout: {
    width: 960,
    scale: 100,
    banner_height: 0,
    avatar_size: 104,
    font_size: 14,
    radius: 22,
    gap: 16,
    mode: 'flow',
    align: 'left',
    banner_name: 'below',
    favorite_track_frame: true,
    comments_mode: 'element',
    groups: {},
    effects: {},
    blocks: {},
  },
  background_url: null,
};

const LAYOUT_NUMBERS: Record<string, [number, number, number]> = {
  width: [480, 1440, 960],
  scale: [50, 150, 100],
  banner_height: [0, 480, 0],
  avatar_size: [48, 160, 104],
  font_size: [11, 22, 14],
  radius: [0, 40, 22],
  gap: [0, 40, 16],
};

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, Math.round(value)));
}

function normalizeHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback;
}

function normalizeNullableHex(value: unknown): string | null {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : null;
}

function normalizeElements(value: unknown): ProfileElements {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const result = { ...PROFILE_THEME_DEFAULTS.elements };
  for (const key of PROFILE_ELEMENT_KEYS) {
    if (typeof raw[key] === 'boolean') result[key] = raw[key] as boolean;
  }
  return result;
}

function normalizeBlocks(value: unknown): Record<string, ProfileBlockLayout> {
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, ProfileBlockLayout> = {};
  for (const [key, block] of Object.entries(value as Record<string, unknown>)) {
    if (!block || typeof block !== 'object') continue;
    result[key] = { ...(block as ProfileBlockLayout) };
  }
  return result;
}

export function normalizeProfileLayout(value: unknown): ProfileLayout {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const layout: ProfileLayout = { ...PROFILE_THEME_DEFAULTS.layout };
  for (const [key, [low, high, fallback]] of Object.entries(LAYOUT_NUMBERS)) {
    const candidate = raw[key];
    layout[key as 'width'] =
      typeof candidate === 'number' && Number.isFinite(candidate)
        ? clamp(candidate, low, high)
        : fallback;
  }
  if (raw.mode === 'flow' || raw.mode === 'canvas') layout.mode = raw.mode;
  if (raw.align === 'left' || raw.align === 'center' || raw.align === 'right') {
    layout.align = raw.align;
  }
  if (typeof raw.banner_name === 'string') layout.banner_name = raw.banner_name;
  if (typeof raw.favorite_track_frame === 'boolean') {
    layout.favorite_track_frame = raw.favorite_track_frame;
  }
  if (raw.comments_mode === 'element' || raw.comments_mode === 'drawer') {
    layout.comments_mode = raw.comments_mode;
  }
  layout.groups = raw.groups && typeof raw.groups === 'object'
    ? { ...(raw.groups as Record<string, unknown>) }
    : {};
  layout.effects = raw.effects && typeof raw.effects === 'object'
    ? { ...(raw.effects as Record<string, unknown>) }
    : {};
  layout.blocks = normalizeBlocks(raw.blocks);
  return layout;
}

export function normalizeProfileCustomization(value: unknown): ProfileCustomization {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const opacity = raw.content_opacity;
  return {
    background_color: normalizeHex(
      raw.background_color,
      PROFILE_THEME_DEFAULTS.background_color,
    ),
    card_color: normalizeNullableHex(raw.card_color),
    border_color: normalizeNullableHex(raw.border_color),
    accent_color: normalizeHex(raw.accent_color, PROFILE_THEME_DEFAULTS.accent_color),
    text_color: normalizeHex(raw.text_color, PROFILE_THEME_DEFAULTS.text_color),
    muted_text_color: normalizeHex(
      raw.muted_text_color,
      PROFILE_THEME_DEFAULTS.muted_text_color,
    ),
    content_opacity:
      typeof opacity === 'number' && Number.isFinite(opacity)
        ? clamp(opacity, 0, 100)
        : PROFILE_THEME_DEFAULTS.content_opacity,
    elements: normalizeElements(raw.elements),
    layout: normalizeProfileLayout(raw.layout),
    background_url:
      typeof raw.background_url === 'string' && raw.background_url.length > 0
        ? raw.background_url
        : null,
  };
}

/** Look of a block: the page background shows through as much as the owner chose. */
export const profileBlock = (design: ProfileCustomization) => ({
  borderRadius: design.layout.radius,
  borderColor: withAlpha(design.border_color ?? design.text_color, design.border_color ? 0.4 : 0.14),
  backgroundColor: withAlpha(profileColors(design).surface, design.content_opacity / 100),
});

/** The owner's palette as an app theme, so every component inside follows it. */
export function profileColors(design: ProfileCustomization): ThemeColors {
  const { background_color: background, accent_color: accent } = design;
  const card = design.card_color ?? mixHex(background, accent, 0.07);
  return {
    root: background,
    background,
    sidebar: card,
    surface: card,
    card: mixHex(card, design.text_color, 0.04),
    text: design.text_color,
    muted: design.muted_text_color,
    accent,
  };
}
