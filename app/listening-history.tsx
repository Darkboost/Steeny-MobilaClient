import { useMemo, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import ScreenState from '@/components/ScreenState';
import TrackRow from '@/components/TrackRow';
import Shell, { useShellInset } from '@/components/shell/Shell';
import Button from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useRefresh } from '@/hooks/useRefresh';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { toPlayable, usePlayerStore } from '@/store/playerStore';
import { DISPLAY, useThemedStyles, type Theme } from '@/theme';
import type { ListeningHistoryItem, ListeningHistoryResponse } from '@/types';

const PAGE = 50;

const dayOf = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Раньше';
  const days = Math.round(
    (new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000,
  );
  if (days <= 0) return 'Сегодня';
  if (days === 1) return 'Вчера';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
};

export default function ListeningHistoryScreen() {
  const styles = useThemedStyles(createStyles);
  const inset = useShellInset();
  const setQueue = usePlayerStore((s) => s.setQueue);
  const [loadingMore, setLoadingMore] = useState(false);
  const { data, loading, error, reload, setData } = useResource<ListeningHistoryResponse>(
    () => apiService.listeningHistory(PAGE).then((r) => r.data),
    [],
    { errorMessage: 'Не удалось загрузить историю' },
  );
  const refresh = useRefresh(reload);

  const items = useMemo(() => data?.items ?? [], [data]);
  const sections = useMemo(() => {
    const days: { title: string; data: ListeningHistoryItem[] }[] = [];
    items.forEach((item) => {
      const title = dayOf(item.played_at);
      const last = days[days.length - 1];
      if (last?.title === title) last.data.push(item);
      else days.push({ title, data: [item] });
    });
    return days;
  }, [items]);

  const loadMore = async () => {
    if (loadingMore || data?.next_cursor == null) return;
    setLoadingMore(true);
    try {
      const page = (await apiService.listeningHistory(PAGE, data.next_cursor)).data;
      setData((prev) => (prev ? { ...page, items: [...prev.items, ...page.items] } : page));
    } catch {
      /* the button stays for another attempt */
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Shell refresh={refresh}>
      <SectionList
        sections={items.length > 0 ? sections : []}
        keyExtractor={(item) => String(item.event_id)}
        contentContainerStyle={{ paddingBottom: inset }}
        stickySectionHeadersEnabled={false}
        refreshControl={refresh.control}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={styles.grow}>
              <Text style={styles.title}>История</Text>
              <Text style={styles.caption}>Треки, которые вы действительно слушали</Text>
            </View>
            {items.length > 0 ? (
              <Button
                label="Слушать"
                icon="play"
                size="small"
                onPress={() => setQueue(items.map(({ song }) => toPlayable(song)), 0)}
              />
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => <Text style={styles.day}>{section.title}</Text>}
        renderItem={({ item }) => <TrackRow row={item.song} />}
        ListEmptyComponent={
          <ScreenState
            loading={loading}
            error={error}
            onRetry={reload}
            empty
            emptyIcon="clock"
            emptyText="Здесь появятся треки, которые вы послушаете"
          >
            {null}
          </ScreenState>
        }
        ListFooterComponent={
          data?.next_cursor != null ? (
            <View style={styles.more}>
              <Button
                label="Загрузить ещё"
                kind="soft"
                size="small"
                busy={loadingMore}
                onPress={loadMore}
              />
            </View>
          ) : null
        }
      />
    </Shell>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 18 },
    grow: { flex: 1, minWidth: 0 },
    title: { color: t.text, fontFamily: DISPLAY, fontSize: 30, lineHeight: 38, letterSpacing: -0.8 },
    caption: { color: t.muted, fontSize: 12.5, lineHeight: 18, marginTop: 3 },
    day: {
      color: t.muted,
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '800',
      paddingHorizontal: 14,
      paddingTop: 20,
      paddingBottom: 6,
    },
    more: { alignItems: 'center', paddingVertical: 16 },
  });
