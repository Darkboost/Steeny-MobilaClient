import { create } from 'zustand';

interface AddToPlaylistState {
  songId: number | null;
  visible: boolean;
  open: (songId: number) => void;
  close: () => void;
}

/**
 * Single shared sheet instance: hundreds of TrackRows can request it, but only
 * one native modal should exist.
 */
export const useAddToPlaylistStore = create<AddToPlaylistState>((set) => ({
  songId: null,
  visible: false,
  open: (songId) => set({ songId, visible: true }),
  close: () => set({ songId: null, visible: false }),
}));