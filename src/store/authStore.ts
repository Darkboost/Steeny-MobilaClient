import { create } from 'zustand';
import { apiService } from '@/services/endpoints';
import { authService } from '@/services/auth';
import type { User } from '@/types';

interface AuthState {
  user: User | null;
  initialized: boolean;
  init: () => Promise<void>;
  /** The browser confirmed the sign-in and the session cookie is in place. */
  completeLogin: (user: User) => void;
  logout: () => Promise<void>;
  /** Drops the cached user without calling the backend (used on server change). */
  clearSession: () => void;
  /** Optimistic local profile update (avatar/banner/username changed). */
  patchUser: (partial: Partial<User>) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  initialized: false,

  init: async () => {
    // The root layout bootstraps on mount; screens must not trigger a second
    // /me round-trip when they also want the session resolved.
    if (get().initialized) return;
    try {
      const res = await apiService.me();
      set({ user: res.data, initialized: true });
    } catch {
      set({ user: null, initialized: true });
    }
  },

  completeLogin: (user) => set({ user, initialized: true }),

  logout: async () => {
    await authService.logout();
    set({ user: null });
  },

  // `initialized: true` matters: the auth guard returns early until the
  // session is resolved, so leaving it false here would strand a signed-out
  // user on the current screen instead of redirecting to /auth.
  clearSession: () => set({ user: null, initialized: true }),

  patchUser: (partial) =>
    set((state) => (state.user ? { user: { ...state.user, ...partial } } : {})),
}));
