import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  PanResponder,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ClipView from '@/components/player/ClipView';
import LyricsView from '@/components/player/LyricsView';
import QueueSheet from '@/components/player/QueueSheet';
import SeekBar from '@/components/player/SeekBar';
import BlurredCover from '@/components/ui/BlurredCover';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Gradient from '@/components/ui/Gradient';
import Icon, { type IconName } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useClip, useOnScreen } from '@/hooks/useClip';
import { useFrameWidth } from '@/hooks/useFrameWidth';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useAddToPlaylistStore } from '@/store/addToPlaylistStore';
import { useConnectStore } from '@/store/connectStore';
import { usePlayerStore } from '@/store/playerStore';
import { useShellStore } from '@/store/shellStore';
import { DISPLAY, MEDIA_INK, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import { goBack } from '@/utils/navigation';

const NATIVE = Platform.OS !== 'web';

/** Keeps the controls readable over the picture, whatever it shows. */
const SCRIM = {
  cover: [
    [0, '#000000', 0.22],
    [0.45, '#000000', 0.34],
    [1, '#000000', 0.82],
  ],
  montage: [
    [0, '#000000', 0.4],
    [0.2, '#000000', 0],
    [0.5, '#000000', 0.06],
    [0.72, '#000000', 0.66],
    [1, '#000000', 0.9],
  ],
  lyrics: [
    [0, '#000000', 0.62],
    [1, '#000000', 0.84],
  ],
} satisfies Record<string, [number, string, number][]>;

export default function PlayerScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const frame = useFrameWidth();
  const { height } = useWindowDimensions();

  const insets = useSafeAreaInsets();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const playbackError = usePlayerStore((s) => s.playbackError);
  const toggle = usePlayerStore((s) => s.toggle);
  const next = usePlayerStore((s) => s.next);
  const previous = usePlayerStore((s) => s.previous);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const toggleFavorite = usePlayerStore((s) => s.toggleFavorite);
  const isFav = usePlayerStore((s) => {
    if (!currentTrack) return false;
    return s.isFavorite(currentTrack.songId, currentTrack.key);
  });
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const openAddToPlaylist = useAddToPlaylistStore((s) => s.open);

  const target = useConnectStore((s) => s.target);
  const openDevices = useShellStore((s) => s.setConnectOpen);

  const [showLyrics, setShowLyrics] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  /** The whole clip in its own frame instead of the montage behind the controls. */
  const [wholeClip, setWholeClip] = useState(false);
  /** Ids of the clips the video player has opened and the one it could not. */
  const [openedClip, setOpenedClip] = useState<string | null>(null);
  const [brokenClip, setBrokenClip] = useState<string | null>(null);
  const [stage, setStage] = useState({ y: 0, height: 0 });
  const appear = useMemo(() => new Animated.Value(0), []);
  const clipAppear = useMemo(() => new Animated.Value(0), []);
  const pull = useMemo(() => new Animated.Value(0), []);

  const onScreen = useOnScreen();
  const reducedMotion = useReducedMotion();
  const clipAllowed = wholeClip || !reducedMotion;
  const clip = useClip(currentTrack, onScreen && clipAllowed, wholeClip);
  const clipBroken = clip.failed || (clip.id !== null && brokenClip === clip.id);
  const clipSource = clipAllowed && !clipBroken ? clip.source : null;
  const clipVisible = clipSource !== null && openedClip === clip.id;
  const clipMode = wholeClip && !showLyrics ? 'whole' : 'montage';
  const clipWaiting = !clipVisible && !clipBroken && (clip.searching || clipSource !== null);

  const trackKey = currentTrack?.key;
  // The new cover swells into place whenever the track changes.
  useEffect(() => {
    appear.setValue(0);
    Animated.timing(appear, {
      toValue: 1,
      duration: 320,
      easing: Easing.bezier(0.22, 0.8, 0.3, 1),
      useNativeDriver: NATIVE,
    }).start();
  }, [trackKey, appear]);

  useEffect(() => {
    if (!clipVisible) {
      clipAppear.setValue(0);
      return;
    }
    Animated.timing(clipAppear, { toValue: 1, duration: 450, useNativeDriver: NATIVE }).start();
  }, [clipVisible, clipAppear]);

  // Gestures of the site's player: the cover goes down to close, up for the
  // queue and sideways for the neighbouring tracks.
  const coverPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, { dx, dy }) => Math.abs(dx) + Math.abs(dy) > 12,
        onPanResponderMove: (_e, { dx, dy }) => {
          if (Math.abs(dy) > Math.abs(dx)) pull.setValue(Math.max(-60, Math.min(140, dy)));
        },
        onPanResponderRelease: (_e, { dx, dy }) => {
          Animated.timing(pull, { toValue: 0, duration: 200, useNativeDriver: NATIVE }).start();
          const player = usePlayerStore.getState();
          if (Math.abs(dx) > Math.abs(dy)) {
            if (dx < -50) player.next();
            else if (dx > 50) player.previous();
          } else if (dy > 80) goBack();
          else if (dy < -50) setShowQueue(true);
        },
        onPanResponderTerminate: () => pull.setValue(0),
      }),
    [pull],
  );

  if (!currentTrack) {
    return (
      <View style={[styles.container, styles.nothing]}>
        <Icon name="note" size={34} color={theme.muted} />
        <Text style={{ color: theme.muted }}>Ничего не играет</Text>
        <Button label="Закрыть" kind="soft" onPress={() => goBack()} />
      </View>
    );
  }

  const artSize = Math.round(Math.min(frame - 64, 340, height * 0.36));

  const onClipButton = () => {
    if (clipBroken) {
      setBrokenClip(null);
      clip.retry();
      setWholeClip(true);
    } else {
      setWholeClip((on) => !on);
    }
    setShowLyrics(false);
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <View style={[styles.backdrop, clipVisible && styles.black]}>
        {clipVisible ? null : <BlurredCover url={currentTrack.artwork} opacity={0.82} />}
        {clipSource ? (
          <Animated.View
            style={[
              clipMode === 'whole' ? [styles.frame, { top: stage.y, height: stage.height }] : StyleSheet.absoluteFill,
              { opacity: clipAppear },
            ]}
          >
            <ClipView
              source={clipSource}
              mode={clipMode}
              playing={isPlaying && onScreen}
              onReady={() => setOpenedClip(clip.id)}
              onError={() => setBrokenClip(clip.id)}
            />
          </Animated.View>
        ) : null}
        {clipVisible && clipMode === 'whole' ? null : (
          <Gradient stops={SCRIM[!clipVisible ? 'cover' : showLyrics ? 'lyrics' : 'montage']} />
        )}
      </View>

      <View style={styles.top}>
        <Press accessibilityLabel="Свернуть плеер" style={styles.handleHit} onPress={() => goBack()}>
          <View style={styles.handle} />
        </Press>
        {clip.id || clipWaiting || clipBroken || reducedMotion ? (
          <Press
            accessibilityLabel={wholeClip ? 'Свернуть клип' : 'Смотреть клип целиком'}
            accessibilityState={{ selected: wholeClip, busy: clipWaiting }}
            style={[styles.clipButton, wholeClip && styles.clipButtonActive]}
            onPress={onClipButton}
          >
            {clipWaiting ? (
              <ActivityIndicator size={14} color={MEDIA_INK} />
            ) : (
              <Icon
                name={clipBroken ? 'refresh' : 'video'}
                size={16}
                color={wholeClip ? theme.accent : MEDIA_INK}
              />
            )}
            <Text style={[styles.clipLabel, wholeClip && { color: theme.accent }]}>Клип</Text>
          </Press>
        ) : null}
      </View>

      <View
        style={styles.stage}
        onLayout={({ nativeEvent: { layout } }) => setStage({ y: layout.y, height: layout.height })}
      >
        <LyricsView key={currentTrack.key} track={currentTrack} visible={showLyrics} />
        {showLyrics ? null : (
          <View style={styles.coverArea} {...coverPan.panHandlers}>
            {clipVisible ? null : (
              <Animated.View
                style={[
                  styles.cover,
                  {
                    opacity: appear,
                    transform: [
                      { translateY: pull },
                      { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
                      { rotate: '2deg' },
                    ],
                  },
                ]}
              >
                <Cover url={currentTrack.artwork} size={artSize} radius={22} icon="disc" />
              </Animated.View>
            )}
          </View>
        )}
      </View>

      <View style={styles.meta}>
        <View style={styles.grow}>
          <Text style={styles.title} numberOfLines={2}>
            {currentTrack.title}
          </Text>
          <Press
            hitSlop={6}
            style={styles.artistButton}
            onPress={
              currentTrack.artist
                ? () => router.push({ pathname: '/artist', params: { name: currentTrack.artist } })
                : undefined
            }
          >
            <Text style={styles.artist} numberOfLines={1}>
              {currentTrack.artist}
            </Text>
          </Press>
          {playbackError ? <Text style={styles.error}>{playbackError}</Text> : null}
        </View>
        {currentTrack.songId ? (
          <Press
            accessibilityLabel="Добавить в плейлист"
            style={styles.metaAction}
            onPress={() => openAddToPlaylist(currentTrack.songId!)}
          >
            <Icon name="playlist-add" size={23} color={MEDIA_INK} />
          </Press>
        ) : null}
        <Press
          accessibilityLabel={isFav ? 'Убрать из любимых' : 'В любимые'}
          style={styles.metaAction}
          onPress={() => {
            toggleFavorite(currentTrack.songId, currentTrack.key).catch(() => {});
          }}
        >
          <Icon
            name={isFav ? 'heart-filled' : 'heart'}
            size={26}
            color={isFav ? theme.accent : MEDIA_INK}
          />
        </Press>
      </View>

      <SeekBar onSeek={seekTo} />

      <View style={styles.controls}>
        <Press accessibilityLabel="Вперемешку" accessibilityState={{ selected: shuffle }} style={styles.control} onPress={toggleShuffle}>
          <Icon name="shuffle" size={19} color={shuffle ? theme.accent : withAlpha(MEDIA_INK, 0.6)} />
        </Press>
        <Press accessibilityLabel="Предыдущий трек" style={styles.control} onPress={previous}>
          <Icon name="rewind" size={25} color={MEDIA_INK} />
        </Press>
        <Press accessibilityLabel={isPlaying ? 'Пауза' : 'Играть'} style={styles.play} onPress={toggle}>
          {isBuffering ? (
            <ActivityIndicator color={theme.onAccent} />
          ) : (
            <Icon name={isPlaying ? 'pause' : 'play'} size={26} color={theme.onAccent} />
          )}
        </Press>
        <Press accessibilityLabel="Следующий трек" style={styles.control} onPress={next}>
          <Icon name="forward" size={25} color={MEDIA_INK} />
        </Press>
        <Press
          accessibilityLabel={
            { off: 'Повтор выключен', all: 'Повтор очереди', one: 'Повтор трека' }[repeat]
          }
          style={styles.control}
          onPress={cycleRepeat}
        >
          <Icon
            name={repeat === 'one' ? 'repeat-one' : 'repeat'}
            size={19}
            color={repeat !== 'off' ? theme.accent : withAlpha(MEDIA_INK, 0.6)}
          />
        </Press>
      </View>

      <View style={styles.tiles}>
        <Tile
          icon="connect"
          label={target?.name ?? 'Устройства'}
          active={target !== null}
          onPress={() => openDevices(true)}
        />
        <Tile icon="playlist" label="Очередь" onPress={() => setShowQueue(true)} />
        <Tile icon="mic" label="Текст" active={showLyrics} onPress={() => setShowLyrics((v) => !v)} />
      </View>
      {height > 700 ? (
        <Text style={styles.hint}>Свайп вверх — очередь · вниз — свернуть · вбок — другой трек</Text>
      ) : null}

      <QueueSheet visible={showQueue} onClose={() => setShowQueue(false)} />
    </View>
  );
}

interface TileProps {
  icon: IconName;
  label: string;
  active?: boolean;
  onPress: () => void;
}

function Tile({ icon, label, active, onPress }: TileProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const color = active ? theme.accent : MEDIA_INK;
  return (
    <Press
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={[styles.tile, active && styles.tileActive]}
      onPress={onPress}
    >
      <Icon name={icon} size={17} color={color} />
      <Text style={[styles.tileText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, paddingHorizontal: 20, overflow: 'hidden', backgroundColor: t.root },
    nothing: { alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: t.background },
    backdrop: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
    grow: { flex: 1, minWidth: 0 },
    black: { backgroundColor: '#000000' },
    frame: { position: 'absolute', left: 0, right: 0 },
    top: { height: 44, justifyContent: 'center' },
    handleHit: { alignSelf: 'center', height: 44, paddingHorizontal: 40, justifyContent: 'center' },
    handle: { width: 38, height: 4, borderRadius: 2, backgroundColor: withAlpha(MEDIA_INK, 0.42) },
    clipButton: {
      position: 'absolute',
      right: 0,
      height: 36,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 13,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: withAlpha(MEDIA_INK, 0.14),
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
    },
    clipButtonActive: { borderColor: withAlpha(t.accent, 0.5) },
    clipLabel: { color: MEDIA_INK, fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
    stage: { flex: 1, minHeight: 0 },
    coverArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    cover: { borderRadius: 22, boxShadow: '0px 26px 60px rgba(0, 0, 0, 0.45)' },
    error: { color: t.danger, fontSize: 12.5, lineHeight: 17, marginTop: 4 },
    meta: { flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: 6 },
    title: { color: MEDIA_INK, fontFamily: DISPLAY, fontSize: 22, lineHeight: 29, letterSpacing: -0.4 },
    artistButton: { alignSelf: 'flex-start', maxWidth: '100%' },
    artist: { color: withAlpha(MEDIA_INK, 0.74), fontSize: 14, lineHeight: 20, fontWeight: '700' },
    metaAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    controls: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginVertical: 12,
    },
    control: { width: 48, height: 52, alignItems: 'center', justifyContent: 'center' },
    play: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
    tiles: { flexDirection: 'row', gap: 8 },
    tile: {
      flex: 1,
      minWidth: 0,
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: withAlpha(MEDIA_INK, 0.08),
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
    },
    tileActive: { borderColor: withAlpha(t.accent, 0.5) },
    tileText: { fontSize: 11, lineHeight: 14, fontWeight: '800' },
    hint: {
      color: withAlpha(MEDIA_INK, 0.5),
      fontSize: 10,
      lineHeight: 14,
      fontWeight: '700',
      textAlign: 'center',
      marginTop: 12,
    },
  });
