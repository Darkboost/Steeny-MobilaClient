import { Platform } from 'react-native';

export const PUBLIC_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://music.steeny.xyz';
// The Flask backend sends no CORS headers, so the web build needs the local
// proxy from scripts/web-proxy.mjs. Native builds talk to the public server
// directly, which also works outside the home network and over VPN.
export const DEFAULT_BASE_URL = Platform.OS === 'web' ? 'http://localhost:8001' : PUBLIC_BASE_URL;

// Some mobile networks block the Cloudflare-fronted domain (or hijack its DNS),
// so the app can fall back to extra hosts supplied at build time through
// EXPO_PUBLIC_FALLBACK_URLS (comma-separated URLs). Private hosts stay out of
// the source tree so they are not exposed in the public repository.
const EXTRA_BASE_URLS = (process.env.EXPO_PUBLIC_FALLBACK_URLS ?? '')
  .split(',')
  .map((url: string) => url.trim())
  .filter(Boolean);
export const FALLBACK_BASE_URLS = Platform.OS === 'web' ? [] : EXTRA_BASE_URLS;

export const USER_AGENT = 'SteenyReactNative/1.0 (mobile)';

