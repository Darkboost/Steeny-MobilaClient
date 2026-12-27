import { Platform, useWindowDimensions } from 'react-native';

/** Widest the phone layout gets in a desktop browser window. */
export const MAX_FRAME = 560;

/** Width the app itself occupies, which in a browser can be less than the window's. */
export function useFrameWidth(): number {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' ? Math.min(width, MAX_FRAME) : width;
}
