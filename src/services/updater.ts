import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';

/**
 * GitHub repository whose Releases carry the built APK. Change this if the
 * project moves to another account or repository name.
 */
export const UPDATE_REPO = 'Darkboost/steenymobila';

export interface UpdateInfo {
  /** Version from the release tag, without a leading `v`. */
  version: string;
  /** Direct download URL of the `.apk` release asset. */
  url: string;
  /** Release notes (markdown), if the release has any. */
  notes: string | null;
}

/** The running build's version, from app config (`expo.version`). */
export function currentVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/** Numeric comparison of dotted versions: true when `candidate` > `base`. */
export function isNewerVersion(candidate: string, base: string): boolean {
  const parse = (v: string) => v.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const a = parse(candidate);
  const b = parse(base);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/**
 * Asks GitHub for the latest release and returns it only when it is newer than
 * the running build. Network/parse failures resolve to `null` — an update check
 * must never surface an error to the user.
 */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      body?: string | null;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const tag = data.tag_name;
    if (!tag || !isNewerVersion(tag, currentVersion())) return null;
    const apk = (data.assets ?? []).find((a) => (a.name ?? '').toLowerCase().endsWith('.apk'));
    if (!apk?.browser_download_url) return null;
    return {
      version: tag.replace(/^v/i, ''),
      url: apk.browser_download_url,
      notes: data.body ?? null,
    };
  } catch {
    return null;
  }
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
