import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_BASE_URL, FALLBACK_BASE_URLS } from '@/constants/config';

const STORAGE_KEY = 'steeny_base_url';
const PROBE_TIMEOUT_MS = 5000;
// Failed requests can arrive in bursts (screen fires several calls at once);
// without a cooldown each one would re-run the full candidate sweep.
const PROBE_COOLDOWN_MS = 10000;

const normalize = (url: string): string => url.replace(/\/+$/, '');

let currentBaseUrl = normalize(DEFAULT_BASE_URL);
let loaded = false;
let lastResolved: string | null = null;
let lastProbeAt = 0;
let inFlight: Promise<string> | null = null;

/** Synchronous view of the active host; every request reads it fresh. */
export const getBaseUrl = (): string => currentBaseUrl;

/**
 * Restores the host that worked last time. Purely local and instant, so it is
 * safe to await on the cold-start path before the first request goes out.
 */
export const loadCachedBaseUrl = async (): Promise<string> => {
  if (loaded) return currentBaseUrl;
  loaded = true;
  try {
    const cached = await AsyncStorage.getItem(STORAGE_KEY);
    if (cached) {
      currentBaseUrl = normalize(cached);
      lastResolved = currentBaseUrl;
    }
  } catch {
    /* AsyncStorage is best-effort; a miss just means probing again. */
  }
  return currentBaseUrl;
};

const probe = async (url: string): Promise<boolean> => {
  if (Platform.OS === 'web') return url === normalize(DEFAULT_BASE_URL);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/api/init`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    // `/api/init` answers 200 (session) or 401 (no session) on a host that
    // actually serves the API. Anything else — 400 "Host not trusted", a
    // Cloudflare challenge, 5xx — is reachable but useless, so keep looking.
    return res.status === 200 || res.status === 401;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Picks the first reachable candidate (cached host → public domain →
 * fallback host) and remembers it. Without `force` it short-circuits when the
 * current host was already confirmed, so callers can safely await it often.
 */
export const resolveBaseUrl = async (force = false): Promise<string> => {
  await loadCachedBaseUrl();
  if (!force && lastResolved === currentBaseUrl) return currentBaseUrl;
  if (force && Date.now() - lastProbeAt < PROBE_COOLDOWN_MS) return currentBaseUrl;
  if (inFlight) return inFlight;

  lastProbeAt = Date.now();
  inFlight = (async () => {
    const candidates = [DEFAULT_BASE_URL, ...FALLBACK_BASE_URLS].map(normalize);
    const others = candidates.filter((c) => c !== currentBaseUrl);
    // A forced re-probe follows a failed request, so the current host is known
    // bad — try the alternates first and only fall back to it as a last resort.
    const ordered = force ? [...others, currentBaseUrl] : [currentBaseUrl, ...others];

    for (const candidate of ordered) {
      if (await probe(candidate)) {
        currentBaseUrl = candidate;
        lastResolved = candidate;
        try {
          await AsyncStorage.setItem(STORAGE_KEY, candidate);
        } catch {
          /* persistence is best-effort */
        }
        return candidate;
      }
    }

    lastResolved = currentBaseUrl;
    return currentBaseUrl;
  })().finally(() => {
    inFlight = null;
  });

  return inFlight;
};
