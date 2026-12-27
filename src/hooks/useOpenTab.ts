import { router, useSegments } from 'expo-router';
import type { TabName } from '@/store/shellStore';

/**
 * Opens a tab from anywhere. Between tabs it is a plain switch; from a playlist
 * or settings everything above the tabs has to close first, and `dismissTo`
 * alone does nothing when a tab is already on top.
 */
export function useOpenTab() {
  const [root] = useSegments();
  return (name: TabName) => {
    if (root === '(tabs)') router.navigate(`/(tabs)/${name}`);
    else router.dismissTo(`/(tabs)/${name}`);
  };
}
