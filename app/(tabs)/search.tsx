import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { CardGrid, type ShelfItem } from '@/components/Shelf';
import TrackRow from '@/components/TrackRow';
import Shell, { useShellInset } from '@/components/shell/Shell';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Icon, { ServiceIcon, type IconName } from '@/components/ui/Icon';
import ListRow from '@/components/ui/ListRow';
import Press from '@/components/ui/Press';
import SectionHead from '@/components/ui/SectionHead';
import Skeleton from '@/components/ui/Skeleton';
import Tabs, { type TabItem } from '@/components/ui/Tabs';
import { Text, TextInput } from '@/components/ui/Text';
import { useRefresh } from '@/hooks/useRefresh';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { toPlayable, usePlayerStore } from '@/store/playerStore';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { BlendedTrack, SearchAllResponse, UserSearchCard } from '@/types';
import { formatCount, pluralize } from '@/utils/format';
import { bestScore, normalize } from '@/utils/searchRank';

const DEBOUNCE_MS = 220;
const HISTORY_KEY = 'steeny_search_history_v1';

const TABS: TabItem<Tab>[] = [
  { key: 'all', label: 'Все', icon: 'search' },
  { key: 'tracks', label: 'Треки', icon: 'note' },
  { key: 'artists', label: 'Артисты', icon: 'user' },
  { key: 'playlists', label: 'Плейлисты', icon: 'playlist' },
  { key: 'users', label: 'Пользователи', icon: 'user' },
];

/** Catalogs on the rail above the results. */
const SOURCES = [
  { key: 'soundcloud', label: 'SoundCloud' },
  { key: 'youtube', label: 'YouTube Music' },
  { key: 'yandex', label: 'Яндекс Музыка' },
  { key: 'local', label: 'Библиотека Steeny' },
];

const SUGGESTION_ICONS: Record<string, IconName> = {
  track: 'note',
  artist: 'user',
  playlist: 'playlist',
  user: 'user',
  history: 'clock',
};

const openArtist = (name: string) => router.push({ pathname: '/artist', params: { name } });
const openPlaylist = (id: number) => router.push({ pathname: '/playlist/[id]', params: { id } });
const openUser = (id: number) => router.push({ pathname: '/user/[id]', params: { id } });

type Tab = 'all' | 'tracks' | 'artists' | 'playlists' | 'users';

/** A playlist link we can hand to the backend importer instead of searching. */
const IMPORT_LINK_RE = /https?:\/\/[^\s]*(soundcloud\.com|youtu\.be|youtube\.com)/i;

const errorOf = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;

interface ImportResult {
  link: string;
  playlistId: number;
  name: string;
  imported: number;
  total: number;
  skipped: number;
  already: boolean;
}

/** Backend catalog names, mapped onto the source keys the badges use. */
const PROVIDER_SOURCE: Record<string, string> = {
  local: 'local',
  soundcloud: 'soundcloud',
  ytmusic: 'youtube',
  yandex: 'yandex',
};

/** Distinct catalogs a blended row was found on, in display order. */
const trackSources = (track: BlendedTrack): string[] =>
  [...new Set(track.providers.map((p) => PROVIDER_SOURCE[p.provider] ?? p.provider))];

export default function SearchScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const inset = useShellInset();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [history, setHistory] = useState<string[]>([]);
  // Results are tagged with the query that produced them and only rendered
  // while that query is still the current one. That keeps clearing the box a
  // pure render-time decision, so no setState is needed inside the effect.
  const [state, setState] = useState<{
    q: string;
    data: SearchAllResponse | null;
    loading: boolean;
    error: string | null;
  }>({ q: '', data: null, loading: false, error: null });

  // Empty selection means every catalog.
  const [selectedSources, setSelectedSources] = useState<Set<string>>(new Set());
  const [allUsers, setAllUsers] = useState<UserSearchCard[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<{ link: string; message: string } | null>(null);

  const setQueue = usePlayerStore((s) => s.setQueue);
  const feed = useResource(() => apiService.homeFeed().then((r) => r.data), []);
  const charts = feed.data?.charts ?? [];
  const shelfArtists = feed.data?.favorite_artists ?? [];

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(HISTORY_KEY)
      .then((raw) => {
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setHistory(parsed.filter((v) => typeof v === 'string').slice(0, 12));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const pushHistory = useCallback((value: string) => {
    const q = value.trim();
    if (!q || IMPORT_LINK_RE.test(q)) return;
    setHistory((prev) => {
      const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 12);
      AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void apiService
      .searchUsers(100)
      .then((res) => {
        if (!cancelled) setAllUsers(res.data.users ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setUsersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const run = useCallback((q: string) => {
    const id = ++requestId.current;
    pushHistory(q);
    setState((prev) => ({ q, data: prev.data, loading: true, error: null }));
    return apiService
      .searchAll(q)
      .then((res) => {
        if (id === requestId.current) {
          setState({ q, data: res.data, loading: false, error: null });
        }
      })
      .catch(() => {
        if (id === requestId.current) {
          setState((prev) => ({ q, data: prev.data, loading: false, error: 'Поиск недоступен' }));
        }
      });
  }, [pushHistory]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);

    const q = query.trim();
    if (!q) return;
    // A playlist link is an import action, not a search query.
    if (IMPORT_LINK_RE.test(q)) return;

    timer.current = setTimeout(() => run(q), DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [query, run]);

  const active = query.trim();
  const fresh = active.length > 0 && state.q === active;
  const data = fresh ? state.data : null;
  const loading = fresh && state.loading;
  const error = fresh ? state.error : null;
  const lower = active.toLowerCase();

  // A pasted playlist link turns the screen into an import action.
  const importLink = IMPORT_LINK_RE.test(active) ? active : null;
  const refresh = useRefresh(active && !importLink ? () => run(active) : feed.reload);
  const shownImport = importResult && importResult.link === active ? importResult : null;
  const shownImportError =
    importError && importError.link === active ? importError.message : null;

  const runImport = async () => {
    if (!importLink || importing) return;
    const link = importLink;
    setImporting(true);
    setImportError(null);
    setImportResult(null);
    try {
      const res = await apiService.externalPlaylistImport({ url: link });
      setImportResult({
        link,
        playlistId: res.data.playlist_id,
        name: res.data.name,
        imported: res.data.imported,
        total: res.data.total,
        skipped: res.data.skipped ?? 0,
        already: Boolean(res.data.already_imported),
      });
    } catch (e) {
      setImportError({ link, message: errorOf(e, 'Не удалось импортировать плейлист') });
    } finally {
      setImporting(false);
    }
  };

  const allTracks = useMemo(() => data?.tracks ?? [], [data]);
  const tracks = useMemo(() => {
    const filtered =
      selectedSources.size === 0
        ? allTracks
        : allTracks.filter((t) => trackSources(t).some((s) => selectedSources.has(s)));
    if (!active) return filtered;
    return [...filtered].sort((a, b) => {
      const sa = bestScore(active, [a.title, a.artist, `${a.artist} ${a.title}`]);
      const sb = bestScore(active, [b.title, b.artist, `${b.artist} ${b.title}`]);
      return sb - sa;
    });
  }, [allTracks, selectedSources, active]);
  const artists = useMemo(() => {
    const list = data?.artists ?? [];
    if (!active) return list;
    return [...list].sort((a, b) => bestScore(active, [b.name]) - bestScore(active, [a.name]) || (b.followers ?? 0) - (a.followers ?? 0));
  }, [data, active]);
  const playlists = useMemo(() => {
    const list = data?.playlists ?? [];
    if (!active) return list;
    return [...list].sort((a, b) => bestScore(active, [b.name, b.owner_name, b.username]) - bestScore(active, [a.name, a.owner_name, a.username]));
  }, [data, active]);
  const users = useMemo(() => {
    if (!lower) return allUsers;
    const fromSearch = data?.users ?? [];
    const merged = [...fromSearch, ...allUsers];
    const seen = new Set<number>();
    return merged
      .filter((user) => {
        if (seen.has(user.id)) return false;
        seen.add(user.id);
        return user.username.toLowerCase().includes(lower) || String(user.id).includes(lower) || bestScore(active, [user.username]) > 0;
      })
      .sort((a, b) => bestScore(active, [b.username, String(b.id)]) - bestScore(active, [a.username, String(a.id)]));
  }, [data, lower, allUsers, active]);

  const suggestions = useMemo(() => {
    if (!active || IMPORT_LINK_RE.test(active)) return [] as { key: string; label: string; sub: string; kind: 'track' | 'artist' | 'playlist' | 'user' | 'history' }[];
    const items: { key: string; label: string; sub: string; kind: 'track' | 'artist' | 'playlist' | 'user' | 'history'; score: number }[] = [];
    for (const h of history) {
      const score = bestScore(active, [h]);
      if (score > 0) items.push({ key: `h:${h}`, label: h, sub: 'Из истории', kind: 'history', score: score + 40 });
    }
    for (const u of allUsers) {
      const score = bestScore(active, [u.username, String(u.id)]);
      if (score > 0) items.push({ key: `u:${u.id}`, label: u.username, sub: 'Пользователь', kind: 'user', score: score + 20 });
    }
    for (const t of (data?.tracks ?? []).slice(0, 20)) {
      const score = bestScore(active, [t.title, t.artist, `${t.artist} ${t.title}`]);
      if (score > 0) items.push({ key: `t:${t.key}`, label: t.title, sub: t.artist || 'Трек', kind: 'track', score });
    }
    for (const a of (data?.artists ?? []).slice(0, 10)) {
      const score = bestScore(active, [a.name]);
      if (score > 0) items.push({ key: `a:${a.provider}-${a.id}`, label: a.name, sub: 'Исполнитель', kind: 'artist', score });
    }
    for (const p of (data?.playlists ?? []).slice(0, 10)) {
      const score = bestScore(active, [p.name, p.owner_name, p.username]);
      if (score > 0) items.push({ key: `p:${p.id}`, label: p.name, sub: 'Плейлист', kind: 'playlist', score });
    }
    const seen = new Set<string>();
    return items
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
      .filter((item) => {
        const k = `${item.kind}:${normalize(item.label)}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 7)
      .map(({ score: _score, ...item }) => item);
  }, [active, data, history, allUsers]);

  const best = useMemo(() => {
    if (!active) return null as null | { kind: 'track' | 'artist' | 'playlist' | 'user'; score: number; item: any };
    const candidates: { kind: 'track' | 'artist' | 'playlist' | 'user'; score: number; item: any }[] = [];
    if (tracks[0]) candidates.push({ kind: 'track', score: bestScore(active, [tracks[0].title, tracks[0].artist, `${tracks[0].artist} ${tracks[0].title}`]) + 120, item: tracks[0] });
    if (artists[0]) candidates.push({ kind: 'artist', score: bestScore(active, [artists[0].name]) + 100, item: artists[0] });
    if (playlists[0]) candidates.push({ kind: 'playlist', score: bestScore(active, [playlists[0].name]) + 90, item: playlists[0] });
    if (users[0]) candidates.push({ kind: 'user', score: bestScore(active, [users[0].username]) + 80, item: users[0] });
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0] && candidates[0].score > 0 ? candidates[0] : null;
  }, [active, tracks, artists, playlists, users]);

  const sourceCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    allTracks.forEach((track) =>
      trackSources(track).forEach((source) => {
        counts[source] = (counts[source] ?? 0) + 1;
      }),
    );
    return counts;
  }, [allTracks]);

  const toggleSource = (source: string) =>
    setSelectedSources((prev) => {
      const next = new Set(prev);
      if (!next.delete(source)) next.add(source);
      return next;
    });

  const openSuggestion = (item: (typeof suggestions)[number]) => {
    if (item.kind === 'artist') return openArtist(item.label);
    if (item.kind === 'playlist') {
      const playlist = playlists.find((p) => p.name === item.label);
      if (playlist) return openPlaylist(playlist.id);
    }
    if (item.kind === 'user') {
      const user = [...allUsers, ...users].find((u) => u.username === item.label);
      if (user) return openUser(user.id);
    }
    setQuery(item.label);
  };

  const clearHistory = () => {
    setHistory([]);
    AsyncStorage.removeItem(HISTORY_KEY).catch(() => {});
  };

  const show = (key: Tab) => tab === 'all' || tab === key;
  const nothing =
    !!data && ![tracks, artists, playlists, users].some((list) => list.length > 0);

  const artistItems: ShelfItem[] = artists.map((artist) => ({
    key: `${artist.provider}-${artist.id}`,
    title: artist.name,
    subtitle: artist.followers > 0 ? `${formatCount(artist.followers)} подписчиков` : undefined,
    artwork: artist.avatar,
    service: artist.provider,
  }));
  const playlistItems: ShelfItem[] = playlists.map((playlist) => ({
    key: String(playlist.id),
    title: playlist.name,
    subtitle: `${playlist.owner_name || playlist.username} · ${playlist.song_count} ${pluralize(playlist.song_count, 'трек', 'трека', 'треков')}`,
    artwork: playlist.cover_url,
    color: playlist.cover_color,
  }));
  const userItems: ShelfItem[] = users.map((user) => ({
    key: String(user.id),
    title: user.username,
    subtitle: `UID ${user.id}`,
    artwork: user.avatar_url,
  }));

  const renderBest = () => {
    if (!best) return null;
    const { kind, item } = best;
    if (kind === 'track') {
      return <TrackRow row={item} queue={tracks} showPlays sources={trackSources(item)} />;
    }
    if (kind === 'artist') {
      return (
        <ListRow
          lead={<Avatar url={item.avatar} name={item.name} size={50} />}
          title={item.name}
          subtitle="Исполнитель"
          trail={item.verified ? <Icon name="check-circle" size={17} color={theme.accent} /> : null}
          onPress={() => openArtist(item.name)}
        />
      );
    }
    if (kind === 'playlist') {
      return (
        <ListRow
          lead={<Cover url={item.cover_url} size={50} icon="playlist" color={item.cover_color} />}
          title={item.name}
          subtitle={`Плейлист · ${item.owner_name || item.username}`}
          onPress={() => openPlaylist(item.id)}
        />
      );
    }
    return (
      <ListRow
        lead={<Avatar url={item.avatar_url} name={item.username} size={50} />}
        title={item.username}
        subtitle={`Пользователь · UID ${item.id}`}
        onPress={() => openUser(item.id)}
      />
    );
  };

  const renderLanding = () => (
    <>
      {history.length > 0 && tab === 'all' ? (
        <View style={styles.section}>
          <SectionHead title="История поиска" link={{ label: 'Очистить', onPress: clearHistory }} />
          <View style={styles.chips}>
            {history.map((item) => (
              <Press key={item} style={styles.chip} onPress={() => setQuery(item)}>
                <Icon name="clock" size={13} color={theme.muted} />
                <Text style={styles.chipText} numberOfLines={1}>
                  {item}
                </Text>
              </Press>
            ))}
          </View>
        </View>
      ) : null}
      {(show('tracks') || tab === 'playlists') && charts.length > 0 ? (
        <View style={styles.section}>
          <SectionHead title="Чарты Steeny" count="обновляются автоматически" />
          <CardGrid
            columns={3}
            items={charts.map((chart) => ({
              key: chart.id,
              title: chart.name,
              subtitle: chart.subtitle,
              artwork: chart.cover_url || chart.cover_urls[0],
            }))}
            onPressItem={(item) =>
              router.push({ pathname: '/virtual', params: { id: item.key } })
            }
          />
        </View>
      ) : null}
      {show('artists')
        ? [
            { title: 'Вы подписаны', list: shelfArtists.filter((a) => a.is_favorite) },
            { title: 'Рекомендуем артистов', list: shelfArtists.filter((a) => !a.is_favorite) },
          ].map(({ title, list }) =>
            list.length > 0 ? (
              <View key={title} style={styles.section}>
                <SectionHead title={title} count={list.length} />
                <CardGrid
                  columns={3}
                  shape="circle"
                  items={list.map((artist) => ({
                    key: artist.slug || artist.name,
                    title: artist.name,
                    artwork: artist.avatar,
                  }))}
                  onPressItem={(item) => openArtist(item.title)}
                />
              </View>
            ) : null,
          )
        : null}
      {show('users') ? (
        <View style={styles.section}>
          <SectionHead title="Пользователи" count={userItems.length || undefined} />
          {usersLoading && userItems.length === 0 ? (
            <ActivityIndicator color={theme.accent} />
          ) : (
            <CardGrid
              columns={3}
              shape="circle"
              items={userItems}
              onPressItem={(item) => openUser(Number(item.key))}
            />
          )}
        </View>
      ) : null}
    </>
  );

  const renderImport = () => (
    <View style={styles.import}>
      <Icon name="playlist-add" size={28} color={theme.accent} />
      <Text style={styles.importTitle}>{shownImport?.name || 'Импорт плейлиста'}</Text>
      <Text style={styles.importText} numberOfLines={3}>
        {shownImport
          ? [
              shownImport.already
                ? 'Плейлист уже импортирован'
                : `Добавлено треков: ${shownImport.imported}`,
              shownImport.skipped > 0 ? `пропущено ${shownImport.skipped}` : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : importLink}
      </Text>
      {shownImport ? (
        <Button label="Открыть плейлист" onPress={() => openPlaylist(shownImport.playlistId)} />
      ) : (
        <Button label="Импортировать" icon="download" busy={importing} onPress={runImport} />
      )}
      {shownImportError ? <Text style={styles.error}>{shownImportError}</Text> : null}
      <Text style={styles.importText}>
        Поддерживаются ссылки SoundCloud и YouTube Music. Треки будут собраны в новый плейлист с
        названием и обложкой источника.
      </Text>
    </View>
  );

  const renderResults = () => (
    <>
      <View style={styles.rail}>
        <RailButton
          label="Все сервисы"
          active={selectedSources.size === 0}
          count={allTracks.length}
          onPress={() => setSelectedSources(new Set())}
        />
        <View style={styles.railDivider} />
        {SOURCES.map(({ key, label }) => (
          <RailButton
            key={key}
            source={key}
            label={label}
            active={selectedSources.has(key)}
            count={sourceCounts[key] ?? 0}
            onPress={() => toggleSource(key)}
          />
        ))}
      </View>

      {tab === 'all' && suggestions.length > 0 ? (
        <View style={styles.section}>
          <SectionHead title="Возможно, вы ищете" />
          {suggestions.map((item) => (
            <Pressable
              key={item.key}
              style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}
              onPress={() => openSuggestion(item)}
            >
              <Icon name={SUGGESTION_ICONS[item.kind]} size={16} color={theme.muted} />
              <Text style={styles.suggestionText} numberOfLines={1}>
                {item.label}
              </Text>
              <Text style={styles.suggestionKind} numberOfLines={1}>
                {item.sub}
              </Text>
              <Icon name="arrow-up-left" size={15} color={theme.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {tab === 'all' && best ? (
        <View style={styles.section}>
          <SectionHead title="Лучший вариант" />
          <View style={styles.best}>{renderBest()}</View>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {nothing ? <Text style={styles.empty}>Ничего не найдено</Text> : null}
      {loading && !data ? (
        <View style={styles.section}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={styles.rowSkeleton}>
              <Skeleton style={styles.coverSkeleton} />
              <View style={styles.linesSkeleton}>
                <Skeleton style={{ height: 12, width: '62%' }} />
                <Skeleton style={{ height: 10, width: '38%' }} />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {show('tracks') && tracks.length > 0 ? (
        <View style={styles.section}>
          <SectionHead
            title="Треки"
            count={tracks.length}
            link={{
              label: 'Слушать все',
              onPress: () => setQueue(tracks.map((item) => toPlayable(item)), 0),
            }}
          />
          <View style={styles.tracks}>
            {tracks.map((item, i) => (
              <TrackRow
                key={item.key}
                row={item}
                queue={tracks}
                index={i}
                showPlays
                sources={trackSources(item)}
              />
            ))}
          </View>
        </View>
      ) : null}
      {show('artists') && artists.length > 0 ? (
        <View style={styles.section}>
          <SectionHead title="Артисты" count={artists.length} />
          <CardGrid
            columns={3}
            shape="circle"
            items={artistItems}
            onPressItem={(item) => openArtist(item.title)}
          />
        </View>
      ) : null}
      {show('playlists') && playlists.length > 0 ? (
        <View style={styles.section}>
          <SectionHead title="Плейлисты" count={playlists.length} />
          <CardGrid
            columns={3}
            items={playlistItems}
            onPressItem={(item) => openPlaylist(Number(item.key))}
          />
        </View>
      ) : null}
      {show('users') && users.length > 0 ? (
        <View style={styles.section}>
          <SectionHead title="Пользователи" count={users.length} />
          <CardGrid
            columns={3}
            shape="circle"
            items={userItems}
            onPressItem={(item) => openUser(Number(item.key))}
          />
        </View>
      ) : null}
      {data?.failed_sources?.length ? (
        <Text style={styles.empty}>Не удалось опросить: {data.failed_sources.join(', ')}</Text>
      ) : null}
    </>
  );

  return (
    <Shell refresh={refresh}>
      <View style={styles.barHost}>
        <View style={styles.bar}>
          <Icon name="search" size={19} color={theme.background} strokeWidth={2.4} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Поиск"
            accessibilityLabel="Поиск"
            placeholderTextColor={withAlpha(theme.background, 0.36)}
            selectionColor={theme.accent}
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => {
              if (active && !importLink) pushHistory(active);
              Keyboard.dismiss();
            }}
          />
          {loading ? <ActivityIndicator color={theme.background} size="small" /> : null}
          {query ? (
            <Press accessibilityLabel="Очистить поиск" hitSlop={10} onPress={() => setQuery('')}>
              <Icon name="close" size={19} color={theme.background} strokeWidth={2.4} />
            </Press>
          ) : null}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: inset }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={refresh.control}
      >
        <View style={styles.heading}>
          {active ? null : <Icon name="search" size={19} color={theme.text} strokeWidth={2.4} />}
          <Text style={styles.headingText} numberOfLines={1}>
            {importLink ? 'Импорт по ссылке' : active ? `Результаты: «${active}»` : 'Поиск'}
          </Text>
        </View>
        {importLink ? (
          renderImport()
        ) : (
          <>
            <Tabs items={TABS} value={tab} onChange={setTab} />
            {active ? renderResults() : renderLanding()}
          </>
        )}
      </ScrollView>
    </Shell>
  );
}

interface RailButtonProps {
  /** Catalog key; without it the button stands for all of them. */
  source?: string;
  label: string;
  active: boolean;
  count: number;
  onPress: () => void;
}

function RailButton({ source, label, active, count, onPress }: RailButtonProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const color = active ? theme.text : theme.muted;
  return (
    <Press
      accessibilityLabel={`${label}: ${count}`}
      accessibilityState={{ selected: active }}
      style={[styles.railButton, active && styles.railActive]}
      onPress={onPress}
    >
      <View style={active ? null : styles.railDim}>
        {!source ? (
          <Icon name="globe" size={20} color={color} />
        ) : source === 'local' ? (
          <Icon name="note" size={20} color={color} />
        ) : (
          <ServiceIcon name={source} size={22} />
        )}
      </View>
      {count > 0 ? <Text style={styles.railCount}>{count}</Text> : null}
    </Press>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    barHost: { paddingHorizontal: 14, paddingVertical: 12 },
    bar: {
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      borderRadius: 14,
      backgroundColor: t.text,
    },
    input: { flex: 1, minWidth: 0, height: 48, color: t.background, fontSize: 16, fontWeight: '800' },
    heading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 14,
      paddingTop: 18,
      paddingBottom: 14,
    },
    headingText: { flexShrink: 1, color: t.accent, fontSize: 20, lineHeight: 27, fontWeight: '800' },
    section: { marginTop: 22, paddingHorizontal: 14 },
    tracks: { marginHorizontal: -14 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      maxWidth: '100%',
      height: 36,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 13,
      borderRadius: 18,
      backgroundColor: t.hover,
    },
    chipText: { flexShrink: 1, color: t.text, fontSize: 12.5, fontWeight: '700' },
    rail: {
      alignSelf: 'center',
      height: 60,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      marginTop: 18,
      paddingHorizontal: 8,
      borderRadius: 30,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: t.card,
    },
    railDivider: { width: 1, height: 30, marginHorizontal: 6, backgroundColor: t.borderStrong },
    railButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    railActive: { backgroundColor: t.hoverStrong },
    railDim: { opacity: 0.6 },
    railCount: {
      position: 'absolute',
      right: 1,
      bottom: 1,
      minWidth: 15,
      paddingHorizontal: 4,
      borderRadius: 7,
      overflow: 'hidden',
      backgroundColor: t.card,
      color: t.muted,
      fontSize: 9,
      lineHeight: 13,
      fontWeight: '800',
      textAlign: 'center',
    },
    suggestion: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 8,
      marginHorizontal: -8,
      borderRadius: 12,
    },
    pressed: { backgroundColor: t.hover },
    suggestionText: { flex: 1, color: t.text, fontSize: 14, fontWeight: '700' },
    suggestionKind: { maxWidth: 130, color: t.muted, fontSize: 11.5 },
    best: { padding: 6, borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.card },
    rowSkeleton: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 62 },
    coverSkeleton: { width: 48, height: 48 },
    linesSkeleton: { flex: 1, gap: 9 },
    import: { alignItems: 'center', gap: 14, marginHorizontal: 14, padding: 22, borderRadius: 18, borderWidth: 1, borderColor: t.border, backgroundColor: t.card },
    importTitle: { color: t.text, fontSize: 16, lineHeight: 22, fontWeight: '800', textAlign: 'center' },
    importText: { color: t.muted, fontSize: 12.5, lineHeight: 18, textAlign: 'center' },
    error: { color: t.danger, fontSize: 13, textAlign: 'center', marginTop: 18 },
    empty: { color: t.muted, fontSize: 13.5, textAlign: 'center', marginTop: 28, paddingHorizontal: 20 },
  });
