import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import Cover from '@/components/ui/Cover';
import Icon, { ServiceIcon } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useAddToPlaylistStore } from '@/store/addToPlaylistStore';
import { toPlayable, usePlayerStore } from '@/store/playerStore';
import { useThemeStore } from '@/store/themeStore';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { PlayableTrack } from '@/types';
import { formatCount, formatDuration } from '@/utils/format';
import { hasVideo } from '@/utils/url';

type Row = Parameters<typeof toPlayable>[0];

interface Props {
  row: Row;
  queue?: Row[];
  index?: number;
  /** Position in the list, drawn left of the cover in place of the duration on the right. */
  number?: number;
  showPlays?: boolean;
  /** Catalogs the track was found on, e.g. `['soundcloud', 'youtube']`. */
  sources?: string[];
  /** Prefer this catalog when the row exists on several services. */
  preferredProvider?: string;
  onPress?: () => void;
  /** Removes the track from the playlist it belongs to (playlist screen only). */
  onRemove?: () => void;
  /** Reorder controls shown while the playlist is in edit-order mode. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

const BARS = [
  { height: 0.45, duration: 420 },
  { height: 1, duration: 560 },
  { height: 0.65, duration: 480 },
];

/** Dancing bars over the cover of the track that is playing. */
function PlayingBars({ moving }: { moving: boolean }) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const values = useMemo(() => BARS.map(() => new Animated.Value(0)), []);
  const run = moving && !reduced;

  useEffect(() => {
    if (!run) return;
    const loops = values.map((value, i) => {
      const step = (toValue: number) =>
        Animated.timing(value, {
          toValue,
          duration: BARS[i].duration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        });
      return Animated.loop(Animated.sequence([step(1), step(0)]));
    });
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [run, values]);

  return (
    <View style={styles.bars}>
      {values.map((value, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            { height: 16 * BARS[i].height, backgroundColor: theme.accent },
            {
              transform: [
                { scaleY: value.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

export default function TrackRow({
  row,
  queue,
  index = 0,
  number,
  showPlays = false,
  sources,
  preferredProvider,
  onPress,
  onRemove,
  onMoveUp,
  onMoveDown,
}: Props) {
  const theme = useTheme();
  const themed = useThemedStyles(createStyles);
  const sheetStyles = useSheetStyles();
  const [menuOpen, setMenuOpen] = useState(false);
  const hidePlayCounts = useThemeStore((s) => s.hidePlayCounts);
  const compactRows = useThemeStore((s) => s.compactRows);
  const playable: PlayableTrack = toPlayable(row, preferredProvider);
  const isCurrent = usePlayerStore((s) => s.currentTrack?.key === playable.key);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const songId = playable.songId;
  const isFavorite = usePlayerStore((s) => s.isFavorite(songId, playable.key));
  const toggleFavorite = usePlayerStore((s) => s.toggleFavorite);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const openAddToPlaylist = useAddToPlaylistStore((s) => s.open);
  const size = compactRows ? 40 : 48;
  const reordering = Boolean(onMoveUp || onMoveDown);

  const play = () => {
    if (onPress) {
      onPress();
      return;
    }
    const source = queue ?? [row];
    setQueue(
      source.map((item) => toPlayable(item, preferredProvider)),
      Math.min(index, source.length - 1),
    );
  };

  const meta = [
    playable.artist,
    showPlays && !hidePlayCounts && playable.plays > 0 ? formatCount(playable.plays) : '',
  ].filter(Boolean);

  const choose = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <View>
      <Pressable
        onPress={play}
        onLongPress={() => setMenuOpen(true)}
        delayLongPress={350}
        accessibilityLabel={`${playable.title}, ${playable.artist}`}
        style={({ pressed }) => [
          styles.row,
          compactRows && styles.rowCompact,
          isCurrent && themed.rowCurrent,
          pressed && themed.pressed,
        ]}
      >
        {number !== undefined ? (
          <Text style={themed.number} numberOfLines={1}>
            {number}
          </Text>
        ) : null}
        <View>
          <Cover url={playable.artwork} size={size} radius={9} />
          {isCurrent ? <PlayingBars moving={isPlaying} /> : null}
        </View>

        <View style={styles.info}>
          <View style={styles.line}>
            <Text style={[themed.title, isCurrent && themed.active]} numberOfLines={1}>
              {playable.title}
            </Text>
            {hasVideo(playable) ? <Icon name="video" size={13} color={theme.muted} /> : null}
          </View>
          <View style={styles.line}>
            <Text style={themed.artist} numberOfLines={1}>
              {meta.join(' · ')}
            </Text>
            {(sources ?? []).map((source) => (
              <ServiceIcon key={source} name={source} size={12} />
            ))}
          </View>
        </View>

        {reordering ? (
          <>
            <Press
              accessibilityLabel="Переместить выше"
              disabled={!onMoveUp}
              style={styles.action}
              onPress={onMoveUp}
            >
              <Icon name="chevron-up" size={20} color={theme.muted} />
            </Press>
            <Press
              accessibilityLabel="Переместить ниже"
              disabled={!onMoveDown}
              style={styles.action}
              onPress={onMoveDown}
            >
              <Icon name="chevron-down" size={20} color={theme.muted} />
            </Press>
          </>
        ) : (
          <>
            {number === undefined && playable.duration > 0 ? (
              <Text style={themed.duration}>{formatDuration(playable.duration)}</Text>
            ) : null}
            <Press
              accessibilityLabel={isFavorite ? 'Убрать из любимых' : 'В любимые'}
              style={styles.action}
              onPress={() => {
                toggleFavorite(songId, playable.key).catch(() => {});
              }}
            >
              <Icon
                name={isFavorite ? 'heart-filled' : 'heart'}
                size={17}
                color={isFavorite ? theme.accent : theme.muted}
              />
            </Press>
            <Press
              accessibilityLabel="Действия с треком"
              style={styles.action}
              onPress={() => setMenuOpen(true)}
            >
              <Icon name="dots" size={18} color={theme.muted} />
            </Press>
          </>
        )}
      </Pressable>

      {menuOpen ? (
        <BottomSheet
          visible
          title={playable.title}
          subtitle={playable.artist}
          onClose={() => setMenuOpen(false)}
        >
          {songId ? (
            <Pressable style={sheetStyles.row} onPress={choose(() => openAddToPlaylist(songId))}>
              <Icon name="playlist-add" size={20} color={theme.muted} />
              <Text style={sheetStyles.rowLabel}>Добавить в плейлист</Text>
            </Pressable>
          ) : null}
          {playable.artist ? (
            <Pressable
              style={sheetStyles.row}
              onPress={choose(() =>
                router.push({ pathname: '/artist', params: { name: playable.artist } }),
              )}
            >
              <Icon name="user" size={20} color={theme.muted} />
              <Text style={sheetStyles.rowLabel}>Открыть исполнителя</Text>
            </Pressable>
          ) : null}
          {onRemove ? (
            <Pressable style={sheetStyles.row} onPress={choose(onRemove)}>
              <Icon name="trash" size={20} color={theme.danger} />
              <Text style={sheetStyles.rowDanger}>Удалить из плейлиста</Text>
            </Pressable>
          ) : null}
        </BottomSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: 12,
  },
  rowCompact: { minHeight: 50 },
  info: { flex: 1, minWidth: 0, gap: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  action: { width: 34, height: 44, alignItems: 'center', justifyContent: 'center' },
  bars: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 9,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  bar: { width: 3, borderRadius: 2 },
});

const createStyles = (t: Theme) =>
  StyleSheet.create({
    rowCurrent: { backgroundColor: withAlpha(t.accent, 0.08) },
    pressed: { backgroundColor: t.hover },
    number: {
      width: 20,
      color: t.muted,
      fontSize: 12.5,
      fontWeight: '700',
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    title: { flexShrink: 1, color: t.text, fontSize: 13.5, lineHeight: 18, fontWeight: '800' },
    active: { color: t.accent },
    artist: {
      flexShrink: 1,
      color: withAlpha(t.muted, 0.85),
      fontSize: 11.5,
      lineHeight: 16,
      fontWeight: '700',
    },
    duration: {
      color: withAlpha(t.muted, 0.8),
      fontSize: 11.5,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
  });
