import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  getPushPermission,
  requestPushPermission,
  type PushPermission,
} from '@/services/push';

const STORAGE_KEY = 'steeny_push_settings';

export interface PushSettingsState {
  hydrated: boolean;
  /** Master switch: poll for events and show local notifications. */
  enabled: boolean;
  /** Regular account notifications (comments, replies, news, etc.). */
  messages: boolean;
  /** Staff replies in support tickets. */
  support: boolean;
  permission: PushPermission;
  hydrate: () => Promise<void>;
  refreshPermission: () => Promise<PushPermission>;
  requestPermission: () => Promise<PushPermission>;
  setEnabled: (value: boolean) => void;
  setMessages: (value: boolean) => void;
  setSupport: (value: boolean) => void;
}

type SavedPushSettings = Pick<PushSettingsState, 'enabled' | 'messages' | 'support'>;

let hydrating: Promise<void> | null = null;

export const usePushStore = create<PushSettingsState>((set, get) => {
  const persist = () => {
    const { enabled, messages, support } = get();
    const saved: SavedPushSettings = { enabled, messages, support };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
  };

  return {
    hydrated: false,
    enabled: true,
    messages: true,
    support: true,
    permission: 'undetermined',

    hydrate: () => {
      if (get().hydrated) return Promise.resolve();
      if (hydrating) return hydrating;
      hydrating = (async () => {
        try {
          const raw = await AsyncStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as Partial<SavedPushSettings> | null;
            if (parsed && typeof parsed === 'object') {
              set({
                enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
                messages: typeof parsed.messages === 'boolean' ? parsed.messages : true,
                support: typeof parsed.support === 'boolean' ? parsed.support : true,
              });
            }
          }
        } catch {
          /* corrupted settings fall back to defaults */
        }
        set({ hydrated: true });
        await get().refreshPermission().catch(() => {});
      })().finally(() => {
        hydrating = null;
      });
      return hydrating;
    },

    refreshPermission: async () => {
      let permission: PushPermission = 'unavailable';
      if (Platform.OS !== 'web') {
        permission = await getPushPermission();
      }
      set({ permission });
      return permission;
    },

    requestPermission: async () => {
      let permission: PushPermission = 'unavailable';
      if (Platform.OS !== 'web') {
        permission = await requestPushPermission();
      }
      set({ permission });
      return permission;
    },

    setEnabled: (enabled) => {
      set({ enabled });
      persist();
    },
    setMessages: (messages) => {
      set({ messages });
      persist();
    },
    setSupport: (support) => {
      set({ support });
      persist();
    },
  };
});
