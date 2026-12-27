import type { TextStyle } from 'react-native';

/**
 * The site's typefaces as static cuts: React Native picks a font by family name
 * and cannot drive a variable font's weight axis. «Steeny Display» is Comfortaa,
 * renamed because its licence reserves the original name for unmodified files.
 */
export const FONT_FILES = {
  'Nunito-Regular': require('../../assets/fonts/Nunito-Regular.ttf'),
  'Nunito-SemiBold': require('../../assets/fonts/Nunito-SemiBold.ttf'),
  'Nunito-Bold': require('../../assets/fonts/Nunito-Bold.ttf'),
  'Nunito-ExtraBold': require('../../assets/fonts/Nunito-ExtraBold.ttf'),
  'Nunito-Black': require('../../assets/fonts/Nunito-Black.ttf'),
  'SteenyDisplay-Medium': require('../../assets/fonts/SteenyDisplay-Medium.ttf'),
  'SteenyDisplay-Bold': require('../../assets/fonts/SteenyDisplay-Bold.ttf'),
};

export type FontFamily = keyof typeof FONT_FILES;

/** Greeting, section titles, playlist and artist names, player title. */
export const DISPLAY: FontFamily = 'SteenyDisplay-Bold';
export const DISPLAY_MEDIUM: FontFamily = 'SteenyDisplay-Medium';

/** The Nunito cut for a CSS-like weight; text without a weight is 600, as on the site. */
export function bodyFont(weight: TextStyle['fontWeight']): FontFamily {
  if (weight === undefined || weight === 'normal') return 'Nunito-SemiBold';
  if (weight === 'bold') return 'Nunito-Bold';
  const value = Number(weight);
  if (value <= 400) return 'Nunito-Regular';
  if (value <= 650) return 'Nunito-SemiBold';
  if (value <= 750) return 'Nunito-Bold';
  if (value <= 850) return 'Nunito-ExtraBold';
  return 'Nunito-Black';
}
