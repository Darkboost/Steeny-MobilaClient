import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import BottomSheet from '@/components/BottomSheet';
import Button from '@/components/ui/Button';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import Tabs, { type TabItem } from '@/components/ui/Tabs';
import { Text, TextInput } from '@/components/ui/Text';
import type { Lyrics } from '@/hooks/useLyrics';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { LyricsSource, PlayableTrack } from '@/types';
import { formatDuration } from '@/utils/format';
import { isLyricsModelName, LYRICA_NAME, previewOf } from '@/utils/lyrics';

/** `source:<name>` keeps the texts of one service. */
type Filter = 'all' | 'synced' | 'plain' | 'chosen' | `source:${string}`;

const passes = (text: LyricsSource, filter: Filter, synced: boolean) => {
  if (filter === 'synced') return synced;
  if (filter === 'plain') return !synced;
  if (filter === 'chosen') return Boolean(text.chosen_count);
  return filter === 'all' || filter === `source:${text.source}`;
};

interface Props {
  visible: boolean;
  track: PlayableTrack;
  lyrics: Lyrics;
  onClose: () => void;
}

interface CardSync {
  synced: boolean;
  offered: boolean;
  outdated: boolean;
  regenerable: boolean;
  modelName: string;
  pending: boolean;
  blocked: boolean;
  progress?: number;
  error: string | null;
  onPress: () => void;
}

const progressLabel = (progress?: number) =>
  `Расставляем тайминги${progress ? ` · ${Math.round(progress)}%` : '…'}`;

/** «Тексты песни»: every version of the words, and a search for the ones not found. */
export default function LyricsSheet({ visible, track, lyrics, onClose }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { texts, shown, found, sourcesLoading, pick, search, clearSearch, sync } = lyrics;
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState(() => [track.artist, track.title].filter(Boolean).join(' — '));
  const pending = sync.pending;
  const shownPending = pending && (!sync.targetId || sync.targetId === shown?.id);
  const shownError =
    sync.status === 'error' && (!sync.targetId || sync.targetId === shown?.id)
      ? sync.error ?? null
      : null;
  const shownOutdated = sync.isOutdated(shown);
  const shownRegenerable = sync.isRegenerable(shown);

  const syncFor = (text: LyricsSource): CardSync => {
    const synced = sync.isSynced(text);
    const active = pending && sync.targetId === text.id;
    return {
      synced,
      offered: sync.canSync(text),
      outdated: sync.isOutdated(text),
      regenerable: sync.isRegenerable(text),
      modelName: sync.modelName(text),
      pending: active,
      blocked: pending,
      progress: active ? sync.progress : undefined,
      error: sync.status === 'error' && sync.targetId === text.id ? sync.error ?? null : null,
      onPress: () => sync.startText(text),
    };
  };

  const services = [...new Set(texts.map((text) => text.source).filter((name): name is string => !!name))];
  const tabs: TabItem<Filter>[] = [
    { key: 'all', label: 'Все' },
    { key: 'synced', label: 'Синхронные' },
    { key: 'plain', label: 'Не синхронные' },
    { key: 'chosen', label: 'Выбор слушателей' },
    ...(services.length > 1
      ? services.map((name) => ({ key: `source:${name}` as const, label: name }))
      : []),
  ];
  const visibleTexts = texts.filter((text) => passes(text, filter, sync.isSynced(text)));
  if (filter === 'chosen') {
    visibleTexts.sort((a, b) => (b.chosen_count ?? 0) - (a.chosen_count ?? 0));
  }

  const choose = (text: LyricsSource) => {
    pick(text);
    onClose();
  };

  return (
    <BottomSheet visible={visible} title="Тексты песни" subtitle={`${track.artist} — ${track.title}`} onClose={onClose}>
      <View style={styles.search}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          accessibilityLabel="Найти текст"
          placeholder="Исполнитель и название"
          placeholderTextColor={theme.muted}
          returnKeyType="search"
          autoCorrect={false}
          style={styles.input}
          onSubmitEditing={() => search(query)}
        />
        <Press accessibilityLabel="Искать текст" style={styles.searchButton} onPress={() => search(query)}>
          {found?.loading ? (
            <ActivityIndicator color={theme.onAccent} size="small" />
          ) : (
            <Icon name="search" size={17} color={theme.onAccent} strokeWidth={2.3} />
          )}
        </Press>
      </View>

      {sync.offered ? (
        <View style={styles.topSync}>
          <Button
            label={
              shownPending
                ? progressLabel(sync.progress)
                : shownOutdated
                  ? `Пересинхронизировать в ${LYRICA_NAME}`
                  : shownRegenerable
                    ? 'Перегенерировать'
                    : 'Синхронизировать текст'
            }
            icon={shownOutdated || shownRegenerable ? 'refresh' : 'sparkle'}
            size="small"
            busy={shownPending}
            disabled={pending && !shownPending}
            onPress={() => sync.start()}
            style={styles.topSyncButton}
          />
          {shownError && !shownPending ? <Text style={styles.syncError}>{shownError}</Text> : null}
        </View>
      ) : null}

      {found ? (
        <>
          <View style={styles.head}>
            <Text style={styles.caption} numberOfLines={1}>
              По запросу «{found.query}»
            </Text>
            <Press hitSlop={10} onPress={clearSearch}>
              <Text style={styles.link}>Скрыть</Text>
            </Press>
          </View>
          {found.items.map((text) => (
            <Card
              key={text.id}
              text={text}
              selected={false}
              sync={syncFor(text)}
              onPress={() => choose(text)}
            />
          ))}
          {found.error ? <Text style={styles.note}>{found.error}</Text> : null}
          {!found.loading && !found.error && found.items.length === 0 ? (
            <Text style={styles.note}>Ничего не нашлось — попробуйте другое написание</Text>
          ) : null}
        </>
      ) : null}

      {texts.length > 1 ? (
        <View style={styles.tabs}>
          <Tabs items={tabs} value={filter} onChange={setFilter} />
        </View>
      ) : null}
      <View style={styles.head}>
        <Text style={styles.caption}>Тексты этого трека</Text>
        <Text style={styles.caption}>{visibleTexts.length}</Text>
      </View>
      {visibleTexts.map((text) => (
        <Card
          key={text.id}
          text={text}
          selected={text.id === shown?.id}
          sync={syncFor(text)}
          onPress={() => choose(text)}
        />
      ))}
      {sourcesLoading ? (
        <View style={styles.more}>
          <ActivityIndicator color={theme.accent} size="small" />
          <Text style={styles.note}>Ищем ещё тексты…</Text>
        </View>
      ) : visibleTexts.length === 0 ? (
        <Text style={styles.note}>
          {filter === 'chosen'
            ? 'Пока никто не выбрал текст — будьте первым'
            : texts.length
              ? 'С таким фильтром текстов нет'
              : 'Для этого трека ничего не нашлось. Попробуйте поиск выше.'}
        </Text>
      ) : null}
    </BottomSheet>
  );
}

interface CardProps {
  text: LyricsSource;
  selected: boolean;
  sync: CardSync;
  onPress: () => void;
}

function Card({ text, selected, sync, onPress }: CardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const synced = Boolean(text.synced?.length) || sync.synced;
  const aiSource = Boolean(text.ai_synced) || isLyricsModelName(text.source);
  const service = aiSource && sync.modelName ? sync.modelName : text.source || 'Steeny Lyrics';
  const badge = synced
    ? !aiSource && sync.modelName
      ? `Синхронный · ${sync.modelName}`
      : 'Синхронный'
    : 'Не синхронный';
  const details = [
    [text.artist, text.title].filter(Boolean).join(' — '),
    text.album,
    text.duration ? formatDuration(text.duration) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const chosen = text.mine
    ? 'Ваш выбор'
    : text.chosen_count
      ? `Выбрали: ${text.chosen_count}`
      : '';
  return (
    <View style={[styles.card, selected && styles.selected]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        style={({ pressed }) => [styles.cardBody, pressed && styles.pressed]}
        onPress={onPress}
      >
        <View style={styles.cardHead}>
          <Text style={styles.service} numberOfLines={1}>
            {service}
          </Text>
          {chosen ? <Text style={[styles.badge, styles.chosen]}>{chosen}</Text> : null}
          <Text style={[styles.badge, synced && styles.synced]}>{badge}</Text>
          {selected ? <Icon name="check" size={16} color={theme.accent} /> : null}
        </View>
        {details ? (
          <Text style={styles.details} numberOfLines={1}>
            {details}
          </Text>
        ) : null}
        <Text style={styles.preview} numberOfLines={2}>
          {previewOf(text)}
        </Text>
      </Pressable>
      {sync.offered ? (
        <View style={styles.cardSync}>
          <Button
            label={
              sync.pending
                ? progressLabel(sync.progress)
                : sync.error
                  ? sync.outdated
                    ? 'Повторить пересинхронизацию'
                    : 'Повторить синхронизацию'
                  : sync.outdated
                    ? `Пересинхронизировать в ${LYRICA_NAME}`
                    : sync.regenerable
                      ? 'Перегенерировать'
                      : 'Синхронизировать'
            }
            icon={sync.outdated || sync.regenerable ? 'refresh' : 'sparkle'}
            kind="soft"
            size="small"
            busy={sync.pending}
            disabled={sync.blocked}
            onPress={sync.onPress}
          />
          {sync.error && !sync.pending ? (
            <Text style={styles.syncError}>{sync.error}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.card,
    },
    input: { flex: 1, minWidth: 0, height: 46, paddingHorizontal: 14, color: t.text, fontSize: 14.5 },
    searchButton: {
      width: 40,
      height: 38,
      marginRight: 4,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
    topSync: { marginTop: 10, alignItems: 'flex-start', gap: 6 },
    topSyncButton: { paddingHorizontal: 16 },
    syncError: { color: t.danger, fontSize: 12.5, lineHeight: 17 },
    tabs: { marginTop: 14, marginHorizontal: -18 },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      marginTop: 16,
      marginBottom: 8,
    },
    caption: { flexShrink: 1, color: t.muted, fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
    link: { color: t.accent, fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
    note: { color: t.muted, fontSize: 13, lineHeight: 19 },
    more: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
    card: {
      marginBottom: 8,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: withAlpha(t.text, 0.03),
      overflow: 'hidden',
    },
    cardBody: { padding: 13 },
    cardSync: {
      paddingHorizontal: 13,
      paddingBottom: 13,
      marginTop: -4,
      alignItems: 'flex-start',
      gap: 6,
    },
    selected: { borderColor: withAlpha(t.accent, 0.55), backgroundColor: withAlpha(t.accent, 0.1) },
    pressed: { backgroundColor: t.hover },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    service: { flex: 1, minWidth: 0, color: t.text, fontSize: 14, lineHeight: 19, fontWeight: '800' },
    badge: {
      paddingHorizontal: 8,
      borderRadius: 9,
      overflow: 'hidden',
      color: t.muted,
      backgroundColor: withAlpha(t.text, 0.07),
      fontSize: 10.5,
      lineHeight: 18,
      fontWeight: '800',
    },
    synced: { color: t.accentSoft, backgroundColor: withAlpha(t.accent, 0.16) },
    chosen: { color: t.text },
    details: { color: t.muted, fontSize: 11.5, lineHeight: 16, marginTop: 3 },
    preview: { color: withAlpha(t.text, 0.78), fontSize: 13, lineHeight: 19, marginTop: 7 },
  });
