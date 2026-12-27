import { router } from 'expo-router';

/**
 * `router.back()` throws "GO_BACK was not handled" in dev when the screen was
 * opened directly (deep link, refresh on web). Fall back to the tab root so
 * the button always does something.
 */
export const goBack = () => {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
};
