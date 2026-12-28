import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';

/**
 * GitHub repository whose Releases carry the built APK. Change this if the
 * project moves to another account or repository name.
 */
export const UPDATE_REPO = 'Darkboost/Steeny-MobilaClient';

export interface UpdateInfo {
  /** Normalized version from the release tag or title (`major.minor.patch`). */
  version: string;
  /** Direct download URL of the `.apk` release asset. */
  url: string;
  /** Release notes (markdown), if the release has any. */
  notes: string | null;
}

export interface UpdateCheckResult {
  update: UpdateInfo | null;
  /** The request itself failed; no update found is not the same as no connection. */
  error: boolean;
}

interface GitHubRelease {
  tag_name?: string | null;
  name?: string | null;
  body?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  assets?: { name?: string | null; browser_download_url?: string | null }[];
}

/** `Release 1.0`, `v2.1.3`, `1.2` → `[major, minor, patch]`, or `null`. */
export function parseVersion(value: unknown): [number, number, number] | null {
  if (typeof value !== 'string') return null;
  const match = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(value);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

/** The running build's version, from app config (`expo.version`). */
export function currentVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/** Numeric comparison of dotted versions: true when `candidate` > `base`. */
export function isNewerVersion(candidate: string, base: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(base);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function releaseVersion(release: GitHubRelease): string | null {
  // This repository names its releases «Release 1.0» while the tag itself is
  // just «Release», so look at the tag first and fall back to the title.
  const parsed = parseVersion(release.tag_name) ?? parseVersion(release.name);
  return parsed ? parsed.join('.') : null;
}

function apkUrl(release: GitHubRelease): string | null {
  const apks = (release.assets ?? []).filter(
    (asset): asset is { name?: string | null; browser_download_url: string } =>
      Boolean(asset.browser_download_url) && (asset.name ?? '').toLowerCase().endsWith('.apk'),
  );
  const preferred = apks.find((asset) => (asset.name ?? '').toLowerCase().includes('steeny'));
  return (preferred ?? apks[0])?.browser_download_url ?? null;
}

const RELEASES_API = `https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=10`;

/**
 * Asks GitHub for recent releases and picks the newest published APK that is
 * newer than the running build. Uses the releases list rather than
 * `releases/latest` so a release with a non-numeric tag still works via its
 * title and a release without an APK does not hide the previous one.
 */
export async function checkForUpdateDetailed(): Promise<UpdateCheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!res.ok) return { update: null, error: res.status !== 404 };
    const payload = (await res.json()) as unknown;
    if (!Array.isArray(payload)) return { update: null, error: true };
    let newest: UpdateInfo | null = null;
    for (const release of payload as GitHubRelease[]) {
      if (!release || release.draft || release.prerelease) continue;
      const version = releaseVersion(release);
      const url = apkUrl(release);
      if (!version || !url) continue;
      if (!isNewerVersion(version, currentVersion())) continue;
      if (newest && !isNewerVersion(version, newest.version)) continue;
      newest = { version, url, notes: release.body?.trim() || null };
    }
    return { update: newest, error: false };
  } catch {
    return { update: null, error: true };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks GitHub for the latest release and returns it only when it is newer than
 * the running build. Network/parse failures resolve to `null` — an update check
 * must never surface an error to the user.
 */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  return (await checkForUpdateDetailed()).update;
}

/**
 * Downloads the release APK and hands it to the system installer. Android only:
 * iOS cannot install a binary outside the App Store.
 */
export async function downloadAndInstallUpdate(
  url: string,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new Error('Установка обновлений доступна только на Android');
  }
  const destination = new File(Paths.cache, 'steeny-update.apk');
  if (destination.exists) destination.delete();

  const task = File.createDownloadTask(url, destination, {
    onProgress: ({ bytesWritten, totalBytes }) => {
      if (onProgress && totalBytes > 0) onProgress(bytesWritten / totalBytes);
    },
  });
  const file = await task.downloadAsync();
  if (!file) throw new Error('Загрузка обновления не завершена');

  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: file.contentUri,
    type: 'application/vnd.android.package-archive',
    flags: 1,
  });
}

const SKIP_KEY = 'steeny_update_skipped';

/** The version the user chose to ignore, so auto-check does not nag. */
export async function getSkippedVersion(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(SKIP_KEY);
  } catch {
    return null;
  }
}

export async function skipVersion(version: string): Promise<void> {
  try {
    await AsyncStorage.setItem(SKIP_KEY, version);
  } catch {
    /* best-effort */
  }
}
