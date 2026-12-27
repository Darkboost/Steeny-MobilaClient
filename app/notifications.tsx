import { useRef, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import ScreenState from '@/components/ScreenState';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Icon from '@/components/ui/Icon';
import Pane from '@/components/ui/Pane';
import Press from '@/components/ui/Press';
import Tabs from '@/components/ui/Tabs';
import { Text } from '@/components/ui/Text';
import { useOpenTab } from '@/hooks/useOpenTab';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useShellStore } from '@/store/shellStore';
import { DISPLAY, useTheme, useThemedStyles, type Theme } from '@/theme';
import type { NewsDetail, NewsItem, Notification } from '@/types';
import { formatRelative, htmlToPlainText } from '@/utils/format';
import { notificationAction } from '@/utils/notificationText';
import { absoluteUrl } from '@/utils/url';

const PAGE = 30;

interface Page<T> {
  items: T[];
  has_more: boolean;
}

export default function NotificationsScreen() {
  const styles = useThemedStyles(createStyles);
  const setBadge = useShellStore((s) => s.setUnread);
  const params = useLocalSearchParams<{ news?: string }>();
  const [tab, setTab] = useState<'all' | 'news'>('all');
  const routeNews = Number(params.news);
  const routeNewsId = Number.isFinite(routeNews) && routeNews > 0 ? routeNews : null;
  // News opened from the list remembers which route param was current when it
  // was tapped, so a new push tap with another `news=<id>` takes over.
  const [pickedNews, setPickedNews] = useState<{ id: number; route: number | null } | null>(null);
  const [dismissedRouteNews, setDismissedRouteNews] = useState<number | null>(null);
  const pickedNewsId = pickedNews && pickedNews.route === routeNewsId ? pickedNews.id : null;
  const newsId =
    pickedNewsId ?? (routeNewsId !== null && routeNewsId !== dismissedRouteNews ? routeNewsId : null);
  const loadingMore = useRef(false);

  const openTab = useOpenTab();
  const list = useResource(() => apiService.notifications(PAGE).then((r) => r.data), [], {
    errorMessage: 'Не удалось загрузить уведомления',
  });
  const news = useResource(() => apiService.news(PAGE).then((r) => r.data), [], {
    errorMessage: 'Не удалось загрузить новости',
  });

  const unread = list.data?.unread_count ?? 0;

  const loadMore = async <T extends { id: number }, P extends Page<T>>(
    page: P | null,
    fetch: (before: number) => Promise<{ data: Page<T> }>,
    apply: (items: T[], hasMore: boolean) => void,
  ) => {
    const last = page?.items[page.items.length - 1];
    if (!page?.has_more || !last || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const { data } = await fetch(last.id);
      apply(data.items, data.has_more);
    } catch {
      /* keep what we have; the button stays for the next attempt */
    } finally {
      loadingMore.current = false;
    }
  };

  const moreNotifications = () =>
    loadMore(
      list.data,
      (before) => apiService.notifications(PAGE, before),
      (items, has_more) =>
        list.setData((prev) => (prev ? { ...prev, items: [...prev.items, ...items], has_more } : prev)),
    );

  const moreNews = () =>
    loadMore(
      news.data,
      (before) => apiService.news(PAGE, before),
      (items, has_more) =>
        news.setData((prev) => (prev ? { ...prev, items: [...prev.items, ...items], has_more } : prev)),
    );

  /** Marks one notification read, or all of them without an id. */
  const markRead = async (id?: number) => {
    const before = list.data;
    if (!before) return;
    const count = id === undefined ? 0 : Math.max(0, unread - 1);
    const show = (items: Notification[], unread_count: number) => {
      list.setData((prev) => (prev ? { ...prev, items, unread_count } : prev));
      setBadge(unread_count);
    };
    show(
      before.items.map((item) => (id === undefined || item.id === id ? { ...item, read: true } : item)),
      count,
    );
    try {
      await apiService.markNotificationsRead(id === undefined ? undefined : [id]);
    } catch {
      show(before.items, unread);
    }
  };

  const open = (item: Notification) => {
    if (!item.read) markRead(item.id);
    if (item.type === 'news' && item.news_id) {
      setPickedNews({ id: item.news_id, route: routeNewsId });
    } else if (item.type === 'avatar_missing') {
      openTab('profile');
    } else if (item.playlist_id) {
      router.push({ pathname: '/playlist/[id]', params: { id: item.playlist_id } });
    } else if (item.profile_user_id) {
      router.push({ pathname: '/user/[id]', params: { id: item.profile_user_id } });
    }
  };

  if (newsId !== null) {
    return (
      <NewsPage
        id={newsId}
        onBack={() => {
          setPickedNews(null);
          setDismissedRouteNews(routeNewsId);
        }}
      />
    );
  }

  return (
    <Pane
      title={tab === 'all' ? 'Уведомления' : 'Новости'}
      scroll={false}
      action={
        tab === 'all' && unread > 0 ? (
          <Press hitSlop={10} style={styles.readAll} onPress={() => markRead()}>
            <Text style={styles.readAllText}>Прочитать всё</Text>
          </Press>
        ) : null
      }
    >
      <View style={styles.tabs}>
        <Tabs
          look="segments"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'all', label: 'Уведомления' },
            { key: 'news', label: 'Новости' },
          ]}
        />
      </View>
      {tab === 'all' ? (
        <ScreenState
          loading={list.loading && !list.data}
          error={list.data ? null : list.error}
          empty={!list.data?.items.length}
          emptyText="Уведомлений пока нет"
          emptyIcon="bell"
          onRetry={list.reload}
        >
          <FlatList
            data={list.data?.items}
            keyExtractor={(item) => String(item.id)}
            refreshing={list.loading}
            onRefresh={list.reload}
            onEndReachedThreshold={0.4}
            onEndReached={moreNotifications}
            renderItem={({ item }) => <Row item={item} onPress={() => open(item)} />}
            ListFooterComponent={
              list.data?.has_more ? (
                <Button
                  label="Показать ещё"
                  kind="soft"
                  size="small"
                  style={styles.more}
                  onPress={moreNotifications}
                />
              ) : null
            }
          />
        </ScreenState>
      ) : (
        <ScreenState
          loading={news.loading && !news.data}
          error={news.data ? null : news.error}
          empty={!news.data?.items.length}
          emptyText="Новостей пока нет"
          emptyIcon="news"
          onRetry={news.reload}
        >
          <FlatList
            data={news.data?.items}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.news}
            refreshing={news.loading}
            onRefresh={news.reload}
            onEndReachedThreshold={0.4}
            onEndReached={moreNews}
            renderItem={({ item, index }) => (
              <NewsCard
                item={item}
                lead={index === 0}
                onPress={() => setPickedNews({ id: item.id, route: routeNewsId })}
              />
            )}
            ListFooterComponent={
              news.data?.has_more ? (
                <Button
                  label="Показать ещё"
                  kind="soft"
                  size="small"
                  style={styles.more}
                  onPress={moreNews}
                />
              ) : null
            }
          />
        </ScreenState>
      )}
    </Pane>
  );
}

function Row({ item, onPress }: { item: Notification; onPress: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={onPress}
    >
      {item.type === 'news' ? (
        <Cover url={item.news_cover_url} size={42} radius={21} icon="news" />
      ) : (
        <Avatar url={item.actor_avatar_url} name={item.actor_name || 'Steeny'} size={42} />
      )}
      <View style={styles.rowText}>
        <Text style={[styles.action, !item.read && styles.actionUnread]}>
          <Text style={styles.actor}>{item.actor_name || 'Steeny'}</Text>
          {notificationAction(item)}
        </Text>
        {item.preview ? (
          <Text style={styles.preview} numberOfLines={3}>
            {item.preview}
          </Text>
        ) : null}
        <Text style={styles.time}>{formatRelative(item.created_at)}</Text>
      </View>
      {item.read ? null : (
        <View accessibilityLabel="Не прочитано" style={[styles.dot, { backgroundColor: theme.accent }]} />
      )}
    </Pressable>
  );
}

function NewsCard({ item, lead, onPress }: { item: NewsItem; lead: boolean; onPress: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const cover = absoluteUrl(item.cover_url);
  return (
    <Press
      scale={0.985}
      accessibilityRole="link"
      accessibilityLabel={item.title}
      style={[styles.card, !lead && styles.cardRow]}
      onPress={onPress}
    >
      {lead ? (
        cover ? (
          <Image source={{ uri: cover }} style={styles.leadCover} />
        ) : null
      ) : (
        <Cover url={item.cover_url} size={68} radius={10} icon="news" />
      )}
      <View style={[styles.cardText, lead && styles.leadText]}>
        <Text style={[styles.cardTitle, lead && styles.leadTitle]}>{item.title}</Text>
        <Text style={styles.preview} numberOfLines={3}>
          {item.summary}
        </Text>
        <View style={styles.cardFoot}>
          <Text style={styles.time}>{formatRelative(item.published_at)}</Text>
          <Icon name="external" size={13} color={theme.muted} />
        </View>
      </View>
    </Press>
  );
}

function NewsPage({ id, onBack }: { id: number; onBack: () => void }) {
  const styles = useThemedStyles(createStyles);
  const page = useResource<NewsDetail>(() => apiService.newsDetail(id).then((r) => r.data), [id], {
    errorMessage: 'Не удалось загрузить новость',
  });
  const item = page.data;
  const cover = absoluteUrl(item?.cover_url);
  return (
    <Pane title="Новость" scroll={false} onBack={onBack}>
      <ScreenState loading={page.loading} error={page.error} onRetry={page.reload}>
        {item ? (
          <ScrollView contentContainerStyle={styles.article}>
            {cover ? <Image source={{ uri: cover }} style={styles.articleCover} /> : null}
            <View style={styles.articleText}>
              <Text accessibilityRole="header" style={styles.articleTitle}>
                {item.title}
              </Text>
              {item.summary ? <Text style={styles.summary}>{item.summary}</Text> : null}
              <Text style={styles.time}>{formatRelative(item.published_at)}</Text>
              <View style={styles.divider} />
              <Text selectable style={styles.body}>
                {htmlToPlainText(item.body_html)}
              </Text>
            </View>
          </ScrollView>
        ) : null}
      </ScreenState>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    readAll: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 6 },
    readAllText: { color: t.muted, fontSize: 12.5, fontWeight: '800' },
    tabs: { paddingHorizontal: 14, paddingBottom: 12 },
    more: { alignSelf: 'center', marginVertical: 16 },
    row: {
      flexDirection: 'row',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
    pressed: { backgroundColor: t.hover },
    rowText: { flex: 1, minWidth: 0, gap: 4 },
    action: { color: t.text, fontSize: 13, lineHeight: 18.5, fontWeight: '600' },
    actionUnread: { fontWeight: '800' },
    actor: { fontWeight: '800' },
    preview: { color: t.muted, fontSize: 12.5, lineHeight: 18 },
    time: { color: t.muted, fontSize: 11, lineHeight: 16, fontWeight: '700' },
    dot: { width: 7, height: 7, borderRadius: 4, marginTop: 7 },
    news: { paddingHorizontal: 10, paddingBottom: 10, gap: 9 },
    card: {
      overflow: 'hidden',
      borderRadius: 15,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: t.background,
    },
    cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
    cardText: { flex: 1, minWidth: 0, gap: 4 },
    leadText: { padding: 16, gap: 6 },
    leadCover: { width: '100%', aspectRatio: 2.72 },
    cardTitle: { color: t.text, fontSize: 14.5, lineHeight: 20, fontWeight: '800' },
    leadTitle: { fontSize: 18.5, lineHeight: 26 },
    cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    article: { paddingBottom: 32 },
    articleCover: { width: '100%', aspectRatio: 2.4 },
    articleText: { paddingHorizontal: 18, paddingTop: 18, gap: 12 },
    articleTitle: { color: t.text, fontFamily: DISPLAY, fontSize: 23, lineHeight: 30, letterSpacing: -0.5 },
    summary: { color: t.muted, fontSize: 14, lineHeight: 21 },
    divider: { height: 1, backgroundColor: t.border, marginVertical: 4 },
    body: { color: t.text, fontSize: 14.5, lineHeight: 25 },
  });
