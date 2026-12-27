import { create } from 'zustand';
import { apiService } from '@/services/endpoints';

export type TabName = 'home' | 'search' | 'library' | 'profile';

interface ShellState {
  /** Tab that stays highlighted while a playlist or an artist is open above it. */
  tab: TabName;
  connectOpen: boolean;
  unread: number;
  supportUnread: number;
  setTab: (tab: TabName) => void;
  setConnectOpen: (open: boolean) => void;
  setUnread: (unread: number) => void;
  setBadges: (unread: number, supportUnread: number) => void;
  loadBadges: () => Promise<void>;
  clearBadges: () => void;
}

/** State of the frame around the pages: active tab, badges, device sheet. */
export const useShellStore = create<ShellState>((set) => ({
  tab: 'home',
  connectOpen: false,
  unread: 0,
  supportUnread: 0,
  setTab: (tab) => set({ tab }),
  setConnectOpen: (connectOpen) => set({ connectOpen }),
  setUnread: (unread) => set({ unread }),
  setBadges: (unread, supportUnread) => set({ unread, supportUnread }),
  loadBadges: async () => {
    const [notifications, support] = await Promise.allSettled([
      apiService.notifications(1),
      apiService.supportUnread(),
    ]);
    if (notifications.status === 'fulfilled') {
      set({ unread: notifications.value.data.unread_count ?? 0 });
    }
    if (support.status === 'fulfilled') set({ supportUnread: support.value.data.unread ?? 0 });
  },
  clearBadges: () => set({ unread: 0, supportUnread: 0, tab: 'home' }),
}));
