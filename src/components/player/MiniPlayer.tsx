import { useMemo } from 'react';
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { MINI_GAP, MINI_HEIGHT, useNavOffset } from '@/components/shell/metrics';
import BlurredCover from '@/components/ui/BlurredCover';
import Cover from '@/components/ui/Cover';
import Gradient from '@/components/ui/Gradient';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useConnectStore } from '@/store/connectStore';
import { usePlayerStore } from '@/store/playerStore';
import { useShellStore } from '@/store/shellStore';
import { useTheme, useThemedStyles, type Theme } from '@/theme';

/** Kept apart so the once-a-tick position update redraws only this line. */
function Progress() {
  const styles = useThemedStyles(createStyles);
  const ratio = usePlayerStore((s) => {
    const total = s.duration > 0 ? s.duration : s.currentTrack?.duration || 0;
    return total > 0 ? Math.min(1, s.position / total) : 0;
  });
  return (
    <View style={styles.progress}>
      <View style={[styles.progressFill, { width: `${ratio * 100}%` }]} />
    </View>
  );
}

export default function MiniPlayer() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const navOffset = useNavOffset();
  const track = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const toggle = usePlayerStore((s) => s.toggle);
  const liked = usePlayerStore((s) => s.isFavorite(track?.songId, track?.key));
  const toggleFavorite = usePlayerStore((s) => s.toggleFavorite);
  const target = useConnectStore((s) => s.target?.name);
  const connectError = useConnectStore((s) => s.error);
  const available = useConnectStore((s) => s.devices.length > 0);
  const openDevices = useShellStore((s) => s.setConnectOpen);

  // A sideways swipe stands in for the skip buttons the compact bar has no room for.
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, { dx, dy }) =>
          Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5,
        onPanResponderRelease: (_event, { dx }) => {
          const player = usePlayerStore.getState();
          if (dx < -44) player.next();
          else if (dx > 44) player.previous();
        },
      }),
    [],
  );

  if (!track) return null;

  return (
    <View style={[styles.card, { bottom: navOffset + MINI_GAP }]} {...swipe.panHandlers}>
      <View style={styles.wash}>
        <BlurredCover url={track.artwork} opacity={0.3} />
        <Gradient
          line={[0, 0, 1, 0.2]}
          stops={[
            [0, theme.background, 0.35],
            [0.55, theme.background, 0.92],
            [0.8, theme.background, 1],
          ]}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Открыть плеер: ${track.title}, ${track.artist}`}
        style={styles.open}
        onPress={() => router.push('/player')}
      >
        <Cover url={track.artwork} size={46} radius={9} />
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {target ? `${track.title} · ${track.artist}` : track.title}
          </Text>
          {connectError ? (
            <Text style={[styles.artist, styles.error]} numberOfLines={1}>
              {connectError}
            </Text>
          ) : target ? (
            <View style={styles.target}>
              <Icon name="connect" size={12} color={theme.accent} />
              <Text style={styles.targetName} numberOfLines={1}>
                {target}
              </Text>
            </View>
          ) : (
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist}
            </Text>
          )}
        </View>
      </Pressable>

      <Press
        accessibilityLabel={liked ? 'Убрать из любимых' : 'В любимые'}
        style={styles.like}
        onPress={() => {
          toggleFavorite(track.songId, track.key).catch(() => {});
        }}
      >
        <Icon
          name={liked ? 'heart-filled' : 'heart'}
          size={18}
          color={liked ? theme.accent : theme.muted}
        />
      </Press>
      <Press accessibilityLabel="Устройства" style={styles.devices} onPress={() => openDevices(true)}>
        <Icon name="connect" size={18} color={target ? theme.accent : theme.muted} />
        {available ? <View style={styles.dot} /> : null}
      </Press>
      <Press
        accessibilityLabel={isPlaying ? 'Пауза' : 'Играть'}
        style={styles.play}
        onPress={toggle}
      >
        {isBuffering ? (
          <ActivityIndicator color={theme.onAccent} size="small" />
        ) : (
          <Icon name={isPlaying ? 'pause' : 'play'} size={18} color={theme.onAccent} />
        )}
      </Press>
      <Progress />
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      position: 'absolute',
      left: 10,
      right: 10,
      height: MINI_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.background,
      boxShadow: '0px 12px 36px rgba(0, 0, 0, 0.42)',
    },
    wash: { ...StyleSheet.absoluteFill, borderRadius: 16, overflow: 'hidden', pointerEvents: 'none' },
    open: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
    text: { flex: 1, minWidth: 0 },
    title: { color: t.text, fontSize: 13.75, lineHeight: 18, fontWeight: '800' },
    artist: { color: t.muted, fontSize: 11.25, lineHeight: 15, marginTop: 1 },
    error: { color: t.danger },
    target: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
    targetName: { flexShrink: 1, color: t.accent, fontSize: 11.25, lineHeight: 15, fontWeight: '800' },
    like: { width: 38, height: 44, alignItems: 'center', justifyContent: 'center' },
    devices: {
      width: 40,
      height: 42,
      borderRadius: 21,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dot: {
      position: 'absolute',
      right: 5,
      bottom: 6,
      width: 7,
      height: 7,
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: t.background,
      backgroundColor: t.success,
    },
    play: {
      width: 44,
      height: 44,
      borderRadius: 22,
      marginLeft: 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
    progress: {
      position: 'absolute',
      left: 10,
      right: 10,
      bottom: 2,
      height: 2.5,
      borderRadius: 2,
      overflow: 'hidden',
      backgroundColor: t.borderStrong,
    },
    progressFill: { height: 2.5, borderRadius: 2, backgroundColor: t.accent },
  });
