import { useEventListener } from 'expo';
import { createVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import type { ClipSource } from '@/services/clips';
import { usePlayerStore } from '@/store/playerStore';
import { planMontage, type Cut } from '@/utils/montage';

const WEB = Platform.OS === 'web';
/** The picture is pulled back to the sound only when the gap can be seen. */
const DRIFT = 0.7;
/** A seek needs time to land before the gap is measured again. */
const SETTLE_MS = 1500;

/**
 * One muted decoder for every visit to the player. The video is only a picture:
 * the sound always belongs to the audio player.
 */
let shared: VideoPlayer | null = null;
const clip = (): VideoPlayer => {
  if (!shared) {
    shared = createVideoPlayer(null);
    shared.muted = true;
    shared.loop = false;
    shared.audioMixingMode = 'mixWithOthers';
    shared.timeUpdateEventInterval = 0.2;
  }
  return shared;
};

const seek = (seconds: number) => {
  const { duration } = clip();
  clip().currentTime = duration > 0 ? Math.min(seconds, duration - 0.1) : seconds;
};

interface Props {
  source: ClipSource;
  /** `montage` loops through short moments, `whole` follows the song. */
  mode: 'montage' | 'whole';
  playing: boolean;
  onReady: () => void;
  onError: () => void;
}

export default function ClipView({ source, mode, playing, onReady, onError }: Props) {
  const player = clip();
  /** The address the video player was last given. */
  const [given, setGiven] = useState<string | null>(null);
  const cuts = useRef<Cut[]>([]);
  const cut = useRef(0);
  const ready = useRef(false);
  const settled = useRef(0);

  const place = () => {
    settled.current = Date.now() + SETTLE_MS;
    if (mode === 'whole') {
      seek(usePlayerStore.getState().position);
      return;
    }
    cuts.current = planMontage(clip().duration);
    cut.current = 0;
    if (cuts.current.length) seek(cuts.current[0].start);
  };

  useEffect(() => {
    ready.current = false;
    cuts.current = [];
    let current = true;
    clip()
      .replaceAsync(source)
      .then(() => current && setGiven(source.uri))
      .catch(onError);
    return () => {
      current = false;
    };
    // The callbacks are only called, the source alone decides what is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  useEffect(
    () => () => {
      clip().pause();
      clip().replace(null);
    },
    [],
  );

  useEffect(() => {
    if (!playing) clip().pause();
    // A video that is still opening starts by itself once it is ready.
    else if (ready.current) clip().play();
  }, [playing]);

  useEffect(() => {
    if (ready.current) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const begin = () => {
    if (ready.current) return;
    ready.current = true;
    place();
    if (playing) clip().play();
    onReady();
  };

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') onError();
    if (status === 'readyToPlay') begin();
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (mode !== 'montage' || !ready.current || !cuts.current.length) return;
    const { end } = cuts.current[cut.current];
    // Time still reported from before the jump does not count.
    if (currentTime < end - 0.1 || (currentTime > end + 1 && Date.now() < settled.current)) return;
    cut.current = (cut.current + 1) % cuts.current.length;
    settled.current = Date.now() + SETTLE_MS;
    seek(cuts.current[cut.current].start);
  });

  useEffect(() => {
    if (mode !== 'whole') return;
    return usePlayerStore.subscribe(({ position, isPlaying }, previous) => {
      if (position === previous.position || !ready.current || Date.now() < settled.current) return;
      const { currentTime, duration } = clip();
      const target = duration > 0 ? Math.min(position, duration - 0.1) : position;
      if (Math.abs(currentTime - target) <= DRIFT) return;
      settled.current = Date.now() + SETTLE_MS;
      seek(target);
      // A clip shorter than the song stops at its end and has to be started again.
      if (isPlaying) clip().play();
    });
  }, [mode]);

  // The browser's element reloads whenever its address changes under it, so there
  // every source gets an element of its own.
  if (WEB && given !== source.uri) return null;
  return (
    <VideoView
      key={WEB ? source.uri : 'clip'}
      player={player}
      style={styles.video}
      contentFit={mode === 'whole' ? 'contain' : 'cover'}
      nativeControls={false}
      surfaceType="textureView"
      useExoShutter={false}
      onFirstFrameRender={begin}
    />
  );
}

// The browser's own video element keeps its natural size unless it is told both sides.
const styles = StyleSheet.create({ video: { width: '100%', height: '100%' } });
