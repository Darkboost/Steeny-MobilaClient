import { Platform, type ViewStyle } from 'react-native';

/** React Native ignores Android blur filters below this radius (and on API < 31). */
const MIN_BLUR_RADIUS = 0.6;

const SUPPORTS_BLUR =
  Platform.OS !== 'android' || Number(Platform.Version) >= 31;

/** `filter: blur(...)` style for a radius that the platform can actually draw. */
export function blurStyle(radius: number): Pick<ViewStyle, 'filter'> | null {
  if (!SUPPORTS_BLUR || !(radius > 0.05)) return null;
  if (Platform.OS === 'web') {
    return { filter: `blur(${Math.max(0.3, radius)}px)` };
  }
  const value = Platform.OS === 'android' ? Math.max(MIN_BLUR_RADIUS, radius) : radius;
  return { filter: [{ blur: value }] };
}
