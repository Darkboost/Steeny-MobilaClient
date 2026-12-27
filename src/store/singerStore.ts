import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  normalizeSingerSettings,
  SINGER_DEFAULTS,
  type SingerSettings,
} from '@/utils/singer';

const STORAGE_KEY = 'steeny_singer_settings';

interface SingerState {
  settings: SingerSettings;
  update: (patch: Partial<SingerSettings>) => void;
  toggleEnabled: () => void;
  reset: () => void;
  hydrate: () => Promise<void>;
}

/** Lyrica Singer v1's look, saved on this device like the web player's settings. */
export const useSingerStore = create<SingerState>((set, get) => {
  const write = (settings: SingerSettings) => {
    set({ settings });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(settings)).catch(() => {});
  };

  return {
    settings: SINGER_DEFAULTS,
    update: (patch) => write(normalizeSingerSettings({ ...get().settings, ...patch })),
    toggleEnabled: () => write({ ...get().settings, enabled: !get().settings.enabled }),
    reset: () => write(SINGER_DEFAULTS),
    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) set({ settings: normalizeSingerSettings(JSON.parse(raw)) });
      } catch {
        /* keep defaults */
      }
    },
  };
});
