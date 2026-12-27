import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Heights of the site's mobile shell, without the system insets. */
export const NAV_HEIGHT = 68;
export const MINI_HEIGHT = 70;
export const MINI_GAP = 6;

/** Distance from the bottom of the screen to the top of the navigation bar. */
export const useNavOffset = () => NAV_HEIGHT + useSafeAreaInsets().bottom;
