import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';
import { useThemeStore } from '@/store/themeStore';
import { mixHex, withAlpha } from '@/utils/color';
import type { ThemeColors, ThemePreset } from '@/theme/palettes';

export * from '@/theme/palettes';
export { DISPLAY, DISPLAY_MEDIUM } from '@/theme/fonts';
export { withAlpha, mixHex };

/** The palette plus the shades the site derives from it. */
export interface Theme extends ThemeColors {
  /** Active theme preset, or `custom` after a colour override. */
  preset: ThemePreset;
  isLight: boolean;
  /** Readable foreground for text/icons drawn on top of the accent. */
  onAccent: string;
  accentSoft: string;
  accentDeep: string;
  textSoft: string;
  border: string;
  borderStrong: string;
  hover: string;
  hoverStrong: string;
  danger: string;
  success: string;
}

/** Text on top of artwork: the scrim under it is dark in light themes too. */
export const MEDIA_INK = '#f7f3ee';

const channelLuminance = (channel: number) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const value = parseInt(hex.slice(1), 16) || 0;
  return (
    0.2126 * channelLuminance((value >> 16) & 255) +
    0.7152 * channelLuminance((value >> 8) & 255) +
    0.0722 * channelLuminance(value & 255)
  );
};

/** `#111111` or `#ffffff`, whichever has the higher WCAG contrast on `hex`. */
export function contrastColor(hex: string): string {
  const base = luminance(hex) + 0.05;
  return base / (luminance('#111111') + 0.05) >= 1.05 / base ? '#111111' : '#ffffff';
}

function buildTheme(colors: ThemeColors, preset: ThemePreset): Theme {
  const { root, background, text, muted, accent } = colors;
  return {
    ...colors,
    preset,
    isLight: contrastColor(background) === '#111111',
    onAccent: contrastColor(accent),
    accentSoft: mixHex(accent, text, 0.28),
    accentDeep: mixHex(accent, root, 0.24),
    textSoft: mixHex(text, muted, 0.34),
    border: withAlpha(text, 0.08),
    borderStrong: withAlpha(text, 0.14),
    hover: withAlpha(text, 0.07),
    hoverStrong: withAlpha(text, 0.12),
    danger: '#f87171',
    success: '#62d394',
  };
}

// The store replaces `colors` on every change, so one theme object per palette
// keeps `useTheme` results and the style sheets below shared by all components.
const themes = new WeakMap<ThemeColors, Theme>();

function themeFor(colors: ThemeColors, preset: ThemePreset): Theme {
  const cached = themes.get(colors);
  if (cached && cached.preset === preset) return cached;
  const theme = buildTheme(colors, preset);
  themes.set(colors, theme);
  return theme;
}

const OwnColors = createContext<ThemeColors | null>(null);

/** Repaints everything inside it, for pages whose owner picked the colours. */
export function ThemeColorsProvider({ colors, children }: { colors: ThemeColors; children: ReactNode }) {
  return createElement(OwnColors.Provider, { value: colors }, children);
}

/** Returns the live palette. Re-renders consumers when any colour changes. */
export function useTheme(): Theme {
  const own = useContext(OwnColors);
  const colors = useThemeStore((s) => s.colors);
  const preset = useThemeStore((s) => s.preset);
  return own ? themeFor(own, 'custom') : themeFor(colors, preset);
}

const sheets = new WeakMap<(theme: Theme) => unknown, WeakMap<Theme, unknown>>();

/**
 * Builds a `StyleSheet` from the live theme. `factory` must be stable
 * (declare it at module scope): the sheet is rebuilt only when the palette
 * changes and is shared by every instance of the component.
 */
export function useThemedStyles<T>(factory: (theme: Theme) => T): T {
  const theme = useTheme();
  return useMemo(() => {
    const byTheme = sheets.get(factory) ?? new WeakMap<Theme, unknown>();
    sheets.set(factory, byTheme);
    if (!byTheme.has(theme)) byTheme.set(theme, factory(theme));
    return byTheme.get(theme) as T;
  }, [factory, theme]);
}
