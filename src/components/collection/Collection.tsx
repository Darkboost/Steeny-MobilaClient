import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Animated, FlatList, Platform, StyleSheet, View } from 'react-native';
import ChoiceSheet from '@/components/ChoiceSheet';
import ScreenState from '@/components/ScreenState';
import TrackRow from '@/components/TrackRow';
import Shell, { useShellInset } from '@/components/shell/Shell';
import Avatar from '@/components/ui/Avatar';
import BlurredCover from '@/components/ui/BlurredCover';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Gradient from '@/components/ui/Gradient';
import Icon, { type IconName } from '@/components/ui/Icon';
import MixCover from '@/components/ui/MixCover';
import Press from '@/components/ui/Press';
import { Text, TextInput } from '@/components/ui/Text';
import { useRefresh } from '@/hooks/useRefresh';
import { toPlayable, usePlayerStore, type WaveSeed } from '@/store/playerStore';
import { DISPLAY, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { MixCard, Song } from '@/types';
import { formatSeconds, pluralize } from '@/utils/format';

type Sort = 'default' | 'title' | 'artist' | 'duration';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'default', label: 'По умолчанию' },
  { value: 'title', label: 'Название' },
  { value: 'artist', label: 'Исполнитель' },
  { value: 'duration', label: 'Длительность' },
];

const COMPARE: Record<Exclude<Sort, 'default'>, (a: Song, b: Song) => number> = {
  title: (a, b) => a.title.localeCompare(b.title, 'ru'),
  artist: (a, b) => a.artist.localeCompare(b.artist, 'ru'),
  duration: (a, b) => a.duration - b.duration,
};

export interface CollectionAction {
  icon: IconName;
  label: string;
  count?: number;
  onPress: () => void;
}

interface Props {
  songs: Song[];
  loading: boolean;
  error: string | null;
  onReload: () => Promise<unknown>;
  /** What the page is: «Плейлист», «Микс», «Чарт». */
  kind: string;
  name: string;
  cover: { url?: string | null; color?: string | null; outline?: string | null; mix?: MixCard };
  isPublic?: boolean;
  owner?: { name: string; avatar?: string | null; onPress?: () => void };
  /** Extra facts after the track count. */
  details?: string[];
  description?: string | null;
  /** Adds the «Моя волна» button built around this seed. */
  waveSeed?: WaveSeed;
  onEditCover?: () => void;
  actions?: CollectionAction[];
  /** Wide button under the actions. */
  banner?: ReactNode;
  onRemove?: (songId: number) => void;
  /** Set while the owner rearranges the tracks. */
  reorder?: {
    saving: boolean;
    onMove: (index: number, direction: -1 | 1) => void;
    onSave: () => void;
    onCancel: () => void;
  } | null;
  /** Sheets that belong to the page. */
  children?: ReactNode;
}

/** The site's playlist page; charts and mixes use it as well. */
export default function Collection({
  songs,
  loading,
  error,
  onReload,
  kind,
  name,
  cover,
  isPublic,
  owner,
  details = [],
  description,
  waveSeed,
  onEditCover,
  actions = [],
  banner,
  onRemove,
  reorder,
  children,
}: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const inset = useShellInset();
  const refresh = useRefresh(onReload);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const startWave = usePlayerStore((s) => s.startWave);
  const waveLoading = usePlayerStore((s) => s.waveLoading);
  const [query, setQuery] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('default');
  const [sortOpen, setSortOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const pin = useMemo(() => new Animated.Value(0), []);

  useEffect(() => {
    Animated.timing(pin, {
      toValue: pinned ? 1 : 0,
      duration: 180,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [pin, pinned]);

  const shown = useMemo(() => {
    if (reorder) return songs;
    const needle = query?.trim().toLowerCase() ?? '';
    const found = needle
      ? songs.filter((song) => `${song.title} ${song.artist}`.toLowerCase().includes(needle))
      : songs;
    return sort === 'default' ? found : [...found].sort(COMPARE[sort]);
  }, [songs, query, sort, reorder]);

  const play = (start = 0) => setQueue(shown.map((song) => toPlayable(song)), start);
  const shuffle = () => {
    const player = usePlayerStore.getState();
    if (!player.shuffle) player.toggleShuffle();
    play(Math.floor(Math.random() * shown.length));
  };

  const duration = songs.reduce((total, song) => total + (song.duration || 0), 0);
  const facts = [
    `${songs.length} ${pluralize(songs.length, 'трек', 'трека', 'треков')}`,
    duration > 0 ? formatSeconds(duration) : '',
    ...details,
  ].filter(Boolean);

  const header = (
    <View>
      <View style={styles.hero}>
        <View style={styles.backdrop}>
          {cover.url ? (
            <BlurredCover url={cover.url} opacity={0.62} />
          ) : (
            <Gradient
              radial={{ cx: 0.34, cy: 0.48, rx: 0.62, ry: 0.6 }}
              stops={[
                [0, cover.color || theme.accentDeep, 0.6],
                [1, cover.color || theme.accentDeep, 0],
              ]}
            />
          )}
          <Gradient
            stops={[
              [0, theme.background, 0.25],
              [0.55, theme.background, 0.45],
              [1, theme.background, 1],
            ]}
          />
        </View>
        <Press accessibilityLabel="Назад" style={styles.back} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={theme.text} />
        </Press>
        <Press
          accessibilityLabel={onEditCover ? 'Изменить обложку' : name}
          style={styles.coverButton}
          onPress={onEditCover}
        >
          {cover.mix ? (
            <MixCover mix={cover.mix} size={176} radius={14} />
          ) : (
            <Cover
              url={cover.url}
              color={cover.color}
              outline={cover.outline}
              size={144}
              radius={14}
              icon="playlist"
            />
          )}
          {onEditCover ? (
            <View style={styles.coverEdit}>
              <Gradient
                stops={[
                  [0.45, '#000000', 0],
                  [1, '#000000', 0.5],
                ]}
              />
              <View>
                <Icon name="camera" size={22} color="#ffffff" />
              </View>
            </View>
          ) : null}
        </Press>
        <Text style={styles.kind}>{kind.toUpperCase()}</Text>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={3}>
            {name}
          </Text>
          {isPublic !== undefined ? (
            <Icon name={isPublic ? 'globe' : 'lock'} size={14} color={withAlpha(theme.text, 0.55)} />
          ) : null}
        </View>
        <View style={styles.facts}>
          {owner ? (
            <Press
              style={styles.owner}
              accessibilityLabel={`Автор: ${owner.name}`}
              onPress={owner.onPress}
            >
              <Avatar url={owner.avatar} name={owner.name} size={20} />
              <Text style={styles.ownerName}>{owner.name}</Text>
            </Press>
          ) : null}
          <Text style={styles.fact}>{(owner ? ['', ...facts] : facts).join('  •  ').trim()}</Text>
        </View>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>

      <View style={styles.tools}>
        {reorder ? (
          <>
            <Text style={styles.hint}>Меняйте порядок стрелками, затем сохраните список.</Text>
            <View style={styles.row}>
              <Button label="Сохранить" busy={reorder.saving} onPress={reorder.onSave} />
              <Button label="Отмена" kind="soft" disabled={reorder.saving} onPress={reorder.onCancel} />
            </View>
          </>
        ) : (
          <>
            <View style={styles.row}>
              <Button
                label="Слушать"
                icon="play"
                disabled={shown.length === 0}
                onPress={() => play()}
              />
              {waveSeed ? (
                <Press
                  disabled={waveLoading || songs.length === 0}
                  style={styles.pill}
                  onPress={() => startWave(waveSeed)}
                >
                  <Icon name="wave" size={17} color={theme.accent} />
                  <Text style={styles.pillText}>{waveLoading ? 'Собираем…' : 'Моя волна'}</Text>
                </Press>
              ) : null}
              <Press
                accessibilityLabel="Слушать вперемешку"
                disabled={shown.length === 0}
                style={[styles.pill, styles.round]}
                onPress={shuffle}
              >
                <Icon name="shuffle" size={18} color={theme.accent} />
              </Press>
            </View>
            {actions.length > 0 ? (
              <View style={styles.actions}>
                {actions.map((action) => (
                  <Press
                    key={action.label}
                    accessibilityLabel={action.label}
                    style={styles.action}
                    onPress={action.onPress}
                  >
                    <Icon name={action.icon} size={20} color={theme.muted} />
                    {action.count ? <Text style={styles.actionCount}>{action.count}</Text> : null}
                  </Press>
                ))}
              </View>
            ) : null}
            {banner}
            {songs.length > 1 ? (
              <View style={styles.toolbar}>
                <View style={[styles.search, query !== null && styles.searchOpen]}>
                  <Press
                    accessibilityLabel={query === null ? 'Искать в списке' : 'Закрыть поиск'}
                    style={styles.searchButton}
                    onPress={() => setQuery(query === null ? '' : null)}
                  >
                    <Icon name={query === null ? 'search' : 'close'} size={15} color={theme.muted} />
                  </Press>
                  {query !== null ? (
                    <TextInput
                      autoFocus
                      value={query}
                      onChangeText={setQuery}
                      placeholder="Найти в списке"
                      placeholderTextColor={theme.muted}
                      style={styles.searchInput}
                    />
                  ) : null}
                </View>
                <Press style={styles.sort} onPress={() => setSortOpen(true)}>
                  <Text style={styles.sortText}>
                    {SORTS.find((option) => option.value === sort)?.label}
                  </Text>
                  <Icon name="chevron-down" size={14} color={theme.muted} />
                </Press>
              </View>
            ) : null}
          </>
        )}
      </View>
    </View>
  );

  const ready = !loading && !error;

  return (
    <Shell refresh={refresh}>
      {ready ? (
        <FlatList
          data={shown}
          keyExtractor={(song, index) => `${song.id}:${index}`}
          onScroll={({ nativeEvent }) => setPinned(nativeEvent.contentOffset.y > 250)}
          scrollEventThrottle={32}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: inset }}
          refreshControl={refresh.control}
          ListHeaderComponent={header}
          renderItem={({ item, index }) => (
            <TrackRow
              row={item}
              queue={shown}
              index={index}
              number={index + 1}
              onPress={reorder ? () => {} : undefined}
              onRemove={onRemove && !reorder ? () => onRemove(item.id) : undefined}
              onMoveUp={reorder && index > 0 ? () => reorder.onMove(index, -1) : undefined}
              onMoveDown={
                reorder && index < shown.length - 1 ? () => reorder.onMove(index, 1) : undefined
              }
            />
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {query ? 'Ничего не найдено' : 'Здесь пока нет треков'}
            </Text>
          }
        />
      ) : (
        <View style={styles.state}>
          <ScreenState loading={loading} error={error} onRetry={onReload}>
            {null}
          </ScreenState>
        </View>
      )}

      {ready ? (
        <Animated.View
          style={[
            styles.sticky,
            {
              pointerEvents: pinned ? 'auto' : 'none',
              opacity: pin,
              transform: [
                { translateY: pin.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) },
              ],
            },
          ]}
        >
          <Gradient
            line={[0, 0, 1, 0]}
            stops={[
              [0, theme.accent, 0.14],
              [0.5, theme.accent, 0],
            ]}
          />
          <Cover url={cover.url} color={cover.color} size={42} radius={9} icon="playlist" />
          <Text style={styles.stickyName} numberOfLines={2}>
            {name}
          </Text>
          <Press
            accessibilityLabel="Слушать"
            disabled={shown.length === 0}
            style={styles.stickyPlay}
            onPress={() => play()}
          >
            <Icon name="play" size={19} color={theme.onAccent} />
          </Press>
        </Animated.View>
      ) : null}

      <ChoiceSheet
        visible={sortOpen}
        title="Сортировка"
        options={SORTS}
        value={sort}
        onChange={setSort}
        onClose={() => setSortOpen(false)}
      />
      {children}
    </Shell>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    state: { flex: 1, justifyContent: 'center' },
    hero: { alignItems: 'center', paddingHorizontal: 14, paddingTop: 34, paddingBottom: 16 },
    back: {
      position: 'absolute',
      left: 8,
      top: 8,
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(t.background, 0.35),
      zIndex: 2,
    },
    backdrop: { ...StyleSheet.absoluteFill, overflow: 'hidden', pointerEvents: 'none' },
    coverButton: {
      borderRadius: 14,
      boxShadow: '0px 18px 44px rgba(0, 0, 0, 0.45)',
    },
    coverEdit: {
      ...StyleSheet.absoluteFill,
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingBottom: 10,
      borderRadius: 14,
      overflow: 'hidden',
    },
    kind: {
      color: withAlpha(t.text, 0.65),
      fontSize: 11,
      lineHeight: 16,
      letterSpacing: 1.2,
      fontWeight: '800',
      marginTop: 16,
    },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
    name: {
      flexShrink: 1,
      color: t.text,
      fontFamily: DISPLAY,
      fontSize: 27,
      lineHeight: 34,
      letterSpacing: -0.4,
      textAlign: 'center',
    },
    facts: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      marginTop: 7,
    },
    owner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    ownerName: { color: t.text, fontSize: 13, lineHeight: 19 },
    fact: { color: withAlpha(t.text, 0.58), fontSize: 13, lineHeight: 19 },
    description: {
      color: withAlpha(t.text, 0.78),
      fontSize: 13,
      lineHeight: 19,
      textAlign: 'center',
      marginTop: 10,
    },
    tools: { paddingHorizontal: 12, paddingBottom: 6, gap: 8 },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    hint: { color: t.muted, fontSize: 13, lineHeight: 18 },
    pill: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      paddingHorizontal: 18,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    round: { width: 44, paddingHorizontal: 0 },
    pillText: { color: t.text, fontSize: 13, lineHeight: 18, fontWeight: '800' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    action: { width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
    actionCount: {
      position: 'absolute',
      top: 1,
      right: 0,
      minWidth: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      overflow: 'hidden',
      textAlign: 'center',
      backgroundColor: t.accent,
      color: t.onAccent,
      fontSize: 9.5,
      lineHeight: 16,
      fontWeight: '900',
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      height: 42,
    },
    search: {
      height: 34,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 9,
      backgroundColor: withAlpha(t.text, 0.075),
    },
    searchOpen: { flex: 1 },
    searchButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
    searchInput: { flex: 1, minWidth: 0, height: 34, paddingRight: 10, color: t.text, fontSize: 13 },
    sort: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 8 },
    sortText: { color: t.muted, fontSize: 12, fontWeight: '800' },
    empty: { color: t.muted, fontSize: 14, textAlign: 'center', marginVertical: 36 },
    sticky: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      overflow: 'hidden',
      borderBottomWidth: 1,
      borderBottomColor: t.border,
      backgroundColor: t.background,
    },
    stickyName: { flex: 1, color: t.text, fontSize: 14, lineHeight: 18, fontWeight: '900' },
    stickyPlay: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
  });
