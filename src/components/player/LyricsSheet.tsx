import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import BottomSheet from '@/components/BottomSheet';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import Tabs, { type TabItem } from '@/components/ui/Tabs';
import { Text, TextInput } from '@/components/ui/Text';
import type { Lyrics } from '@/hooks/useLyrics';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { LyricsSource, PlayableTrack } from '@/types';
import { formatDuration } from '@/utils/format';
import { previewOf } from '@/utils/lyrics';

/** `source:<name>` keeps the texts of one service. */
type Filter = 'all' | 'synced' | 'plain' | 'chosen' | `source:${string}`;

const passes = (text: LyricsSource, filter: Filter) => {
  if (filter === 'synced') return Boolean(text.synced?.length);
  if (filter === 'plain') return !text.synced?.length;
  if (filter === 'chosen') return Boolean(text.chosen_count);
  return filter === 'all' || filter === `source:${text.source}`;
};

interface Props {
  visible: boolean;
  track: PlayableTrack;
  lyrics: Lyrics;
  onClose: () => void;
}

/** «Тексты песни»: every version of the words, and a search for the ones not found. */
export default function LyricsSheet({ visible, track, lyrics, onClose }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { texts, shown, found, sourcesLoading, pick, search, clearSearch } = lyrics;
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState(() => [track.artist, track.title].filter(Boolean).join(' — '));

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
  const visibleTexts = texts.filter((text) => passes(text, filter));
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
            <Card key={text.id} text={text} selected={false} onPress={() => choose(text)} />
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
        <Card key={text.id} text={text} selected={text.id === shown?.id} onPress={() => choose(text)} />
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
  onPress: () => void;
}

function Card({ text, selected, onPress }: CardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const synced = Boolean(text.synced?.length);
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
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.card, selected && styles.selected, pressed && styles.pressed]}
      onPress={onPress}
    >
      <View style={styles.cardHead}>
        <Text style={styles.service} numberOfLines={1}>
          {text.source || 'Steeny Lyrics'}
        </Text>
        {chosen ? <Text style={[styles.badge, styles.chosen]}>{chosen}</Text> : null}
        <Text style={[styles.badge, synced && styles.synced]}>{synced ? 'Синхронный' : 'Не синхронный'}</Text>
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
      padding: 13,
      marginBottom: 8,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: withAlpha(t.text, 0.03),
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
