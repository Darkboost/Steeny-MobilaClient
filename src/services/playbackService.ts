import TrackPlayer, { Event } from 'react-native-track-player';
import { usePlayerStore } from '@/store/playerStore';

let registered = false;

export default async function playbackService() {
  if (registered) return;
  registered = true;

  const state = () => usePlayerStore.getState();

  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    state().setPlaying(true);
  });
  TrackPlayer.addEventListener(Event.RemotePause, () => {
    state().setPlaying(false);
  });
  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    state().setPlaying(false);
    state().seekTo(0);
  });
  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    state().next();
  });
  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    state().previous();
  });
  TrackPlayer.addEventListener(Event.RemoteSeek, ({ position }) => {
    state().seekTo(position);
  });
  TrackPlayer.addEventListener(Event.RemoteJumpForward, ({ interval }) => {
    const store = state();
    store.seekTo(Math.max(0, store.position + interval));
  });
  TrackPlayer.addEventListener(Event.RemoteJumpBackward, ({ interval }) => {
    const store = state();
    store.seekTo(Math.max(0, store.position - interval));
  });
  TrackPlayer.addEventListener(Event.RemoteDuck, ({ paused, permanent }) => {
    if (paused || permanent) state().setPlaying(false);
  });
}
