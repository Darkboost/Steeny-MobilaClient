import { Platform } from 'react-native';

/**
 * Cookies live in the platform store that React Native networking writes to
 * (Android WebView CookieManager / iOS NSHTTPCookieStorage). Native media
 * players (expo-audio, expo-video) do not share that jar, so authenticated
 * stream routes need the cookie as an explicit request header.
 */
export const mediaHeadersFor = async (
  uri: string,
): Promise<Record<string, string> | undefined> => {
  if (Platform.OS === 'web') return undefined;
  try {
    const { default: CookieManager } = await import(
      '@preeternal/react-native-cookie-manager'
    );
    const cookie = await CookieManager.getCookieHeader(uri);
    return cookie ? { Cookie: cookie } : undefined;
  } catch {
    return undefined;
  }
};
