import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import ScreenState from '@/components/ScreenState';
import Shelf, { CardGrid, type ShelfItem } from '@/components/Shelf';
import TrackShelf from '@/components/TrackShelf';
import WaveHero from '@/components/home/WaveHero';
import Shell, { useShellInset } from '@/components/shell/Shell';
import SectionHead from '@/components/ui/SectionHead';
import { Text } from '@/components/ui/Text';
import { useRefresh } from '@/hooks/useRefresh';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { toPlayable, usePlayerStore } from '@/store/playerStore';
import { DISPLAY, useThemedStyles, type Theme } from '@/theme';
import type {
  ArtistShelfCard,
  ExternalPlaylistCard,
  HomeFeedResponse,
  HomeForYouResponse,
  HomeReleasesResponse,
  InitResponse,
  ListeningHistoryResponse,
  PlaylistCard,
  Song,
} from '@/types';
import { greetingFor } from '@/utils/greeting';
import { pluralize } from '@/utils/format';

const MIX_POLL_MS = 12_000;
const MIX_POLLS = 15;

const tracksLabel = (count: number) => `${count} ${pluralize(count, 'трек', 'трека', 'треков')}`;
const openArtist = (name: string) => router.push({ pathname: '/artist', params: { name } });
const openPlaylist = (id: number) => router.push({ pathname: '/playlist/[id]', params: { id } });
const openVirtual = (id: string) => router.push({ pathname: '/virtual', params: { id } });
const isOwnPlaylist = (p: PlaylistCard | ExternalPlaylistCard): p is PlaylistCard => 'id' in p;

const playlistItem = (playlist: PlaylistCard): ShelfItem => ({
  key: String(playlist.id),
  title: playlist.name,
  subtitle: tracksLabel(playlist.song_count),
  artwork: playlist.cover_url,
  color: playlist.cover_color,
  outline: playlist.label_color,
});

const artistItem = (artist: ArtistShelfCard): ShelfItem => ({
  key: artist.slug || artist.name,
  title: artist.name,
  subtitle: artist.is_favorite ? 'в любимых' : 'исполнитель',
  artwork: artist.avatar,
  mark: artist.is_favorite ? 'heart-filled' : undefined,
});

function Greeting() {
  const styles = useThemedStyles(createStyles);
  const username = useAuthStore((s) => s.user?.username);
  const [{ title, subtitle }] = useState(() => greetingFor(new Date()));
  return (
    <View style={styles.greeting}>
      <Text style={styles.hello} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {title}
        {username ? (
          <>
            {', '}
            <Text style={styles.name}>{username}</Text>
          </>
        ) : null}
      </Text>
      <Text style={styles.sub}>{subtitle}</Text>
    </View>
  );
}

export default function HomeScreen() {
  const styles = useThemedStyles(createStyles);
  const inset = useShellInset();
  const startWave = usePlayerStore((s) => s.startWave);
  const hydrateFavorites = usePlayerStore((s) => s.hydrateFavorites);

  const feed = useResource<HomeFeedResponse>(() => apiService.homeFeed().then((r) => r.data), [], {
    errorMessage: 'Не удалось загрузить главную',
  });
  // One round-trip for latest songs, playlists and the top chart.
  const init = useResource<InitResponse>(() => apiService.init(20).then((r) => r.data), [], {
    errorMessage: 'Не удалось загрузить библиотеку',
  });
  const forYou = useResource<HomeForYouResponse>(() => apiService.homeForYou().then((r) => r.data), []);
  const albums = useResource(() => apiService.homeAlbums().then((r) => r.data.albums), []);
  const releases = useResource<HomeReleasesResponse>(
    () => apiService.homeReleases().then((r) => r.data),
    [],
  );
  const history = useResource<ListeningHistoryResponse>(
    () => apiService.listeningHistory(30).then((r) => r.data),
    [],
  );

  const reload = useCallback(
    () =>
      Promise.all([
        ...[feed, init, forYou, albums, releases, history].map((resource) => resource.reload()),
        hydrateFavorites(),
      ]),
    [feed, init, forYou, albums, releases, history, hydrateFavorites],
  );

  const refresh = useRefresh(reload);

  // The day's mixes are put together on the server while the page is open.
  const building = feed.data?.auto_mixes?.some((mix) => mix.building) ?? false;
  const polls = useRef(0);
  const { setData: setFeed } = feed;
  useEffect(() => {
    if (!building) return;
    const timer = setInterval(() => {
      polls.current += 1;
      if (polls.current >= MIX_POLLS) clearInterval(timer);
      apiService
        .homeAutoMixes()
        .then(({ data }) => setFeed((prev) => prev && { ...prev, auto_mixes: data.auto_mixes }))
        .catch(() => {});
    }, MIX_POLL_MS);
    return () => clearInterval(timer);
  }, [building, setFeed]);

  const mixes = useMemo(
    () => [...(feed.data?.auto_mixes ?? []), ...(feed.data?.mixes ?? [])],
    [feed.data],
  );
  const artists = feed.data?.favorite_artists ?? [];
  const community = feed.data?.community ?? [];
  const charts = feed.data?.charts ?? [];
  const stations = forYou.data?.stations ?? [];
  const releaseRows = releases.data?.releases ?? [];
  const top = init.data?.top ?? [];

  // The log repeats a song every time it was played; the shelf shows it once.
  const recent = useMemo(() => {
    const songs = new Map<number, Song>();
    history.data?.items.forEach(({ song }) => {
      if (!songs.has(song.id)) songs.set(song.id, song);
    });
    return [...songs.values()].slice(0, 20);
  }, [history.data]);

  return (
    <Shell refresh={refresh}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: inset }}
        refreshControl={refresh.control}
      >
        <WaveHero
          wave={feed.data?.wave}
          onTuned={(patch) =>
            feed.setData((prev) => (prev?.wave ? { ...prev, wave: { ...prev.wave, ...patch } } : prev))
          }
        >
          <Greeting />
        </WaveHero>

        <ScreenState
          error={feed.data || init.data ? null : (feed.error ?? init.error)}
          onRetry={reload}
        >
          <Shelf
            head={<SectionHead title="Альбомы исполнителей" caption="YouTube Music и SoundCloud" />}
            loading={albums.loading}
            items={(albums.data ?? []).map((album) => ({
              key: album.key,
              title: album.name,
              subtitle: [album.artist, album.year].filter(Boolean).join(' · '),
              artwork: album.cover_url,
              service: album.provider,
            }))}
            onPressItem={(_item, i) => openArtist(albums.data![i].artist)}
          />
          <Shelf
            head={
              <SectionHead
                title="Миксы для вас"
                caption="по исполнителям из медиатеки"
                gear={{ label: 'Настроить волну', onPress: () => router.push('/wave-settings') }}
              />
            }
            loading={feed.loading}
            items={mixes.map((mix) => ({
              key: mix.id,
              title: mix.name,
              subtitle: mix.building ? 'Собираем микс…' : mix.subtitle,
              mix,
            }))}
            onPressItem={(_item, i) =>
              mixes[i].needs_setup ? router.push('/wave-settings') : openVirtual(mixes[i].id)
            }
          />
          <TrackShelf
            head={
              <SectionHead
                title="Рекомендации для вас"
                caption="новое по вашему вкусу · каждый день"
                link={
                  forYou.data?.fresh
                    ? { label: 'Открыть всё', onPress: () => openVirtual(forYou.data!.fresh!.id) }
                    : undefined
                }
              />
            }
            loading={forYou.loading}
            tracks={forYou.data?.fresh?.songs ?? []}
          />
          <Shelf
            head={<SectionHead title="Радиостанции" caption="бесконечная волна по исполнителю" />}
            shape="circle"
            loading={forYou.loading}
            items={stations.map((station) => ({
              key: station.name,
              title: station.name,
              subtitle: station.favorite ? 'радио · в любимых' : 'радио',
              artwork: station.cover_url || station.avatar,
              mark: 'station',
            }))}
            onPressItem={(_item, i) => startWave({ artist: stations[i].name })}
          />
          <Shelf
            head={<SectionHead title="Новые релизы" caption="От любимых исполнителей" />}
            loading={releases.loading}
            emptyText="Подпишитесь на исполнителей, чтобы видеть их релизы"
            items={releaseRows.map((release) => ({
              key: release.key,
              title: release.title,
              subtitle: [release.artist, release.year].filter(Boolean).join(' · '),
              artwork: release.cover_url,
              mark: 'disc',
            }))}
            onPressItem={(_item, i) => openArtist(releaseRows[i].artist)}
          />
          <Shelf
            head={
              <SectionHead
                title="Плейлисты пользователей"
                pill={{ label: 'Обновить', icon: 'refresh', onPress: feed.reload }}
              />
            }
            loading={feed.loading}
            items={community.map((playlist, i) => ({
              key: isOwnPlaylist(playlist) ? `pl-${playlist.id}` : `ext-${i}`,
              title: playlist.name,
              subtitle: tracksLabel(playlist.song_count),
              artwork: playlist.cover_url,
              service: isOwnPlaylist(playlist) ? undefined : playlist.provider,
              owner: playlist.owner_name
                ? {
                    name: playlist.owner_name,
                    avatar: (playlist as { owner_avatar_url?: string | null }).owner_avatar_url,
                  }
                : undefined,
            }))}
            onPressItem={(_item, i) => {
              const playlist = community[i];
              // External playlists have no screen of their own here: they open on the service.
              if (isOwnPlaylist(playlist)) openPlaylist(playlist.id);
              else Linking.openURL(playlist.url).catch(() => {});
            }}
          />
          <Shelf
            head={
              <SectionHead
                title="Исполнители"
                caption="любимые и похожие на них"
                gear={{ label: 'Любимые исполнители', onPress: () => router.push('/wave-settings') }}
              />
            }
            shape="circle"
            loading={feed.loading}
            items={artists.map(artistItem)}
            onPressItem={(_item, i) => openArtist(artists[i].name)}
          />
          <TrackShelf
            head={
              <SectionHead
                title="Недавние"
                link={{ label: 'Показать всё', onPress: () => router.push('/listening-history') }}
              />
            }
            tracks={recent}
          />
          <TrackShelf
            head={<SectionHead title="Часто слушаете" caption="ваше на повторе" />}
            tracks={forYou.data?.frequent ?? []}
          />
          <TrackShelf
            head={<SectionHead title="Новое в библиотеке" caption="недавно добавленные треки" />}
            tracks={forYou.data?.added ?? []}
          />
          {charts.length > 0 ? (
            <View style={styles.section}>
              <SectionHead title="Чарты Steeny" caption="популярное на площадке" />
              <CardGrid
                columns={2}
                items={charts.map((chart) => ({
                  key: chart.id,
                  title: chart.name,
                  subtitle: chart.subtitle,
                  artwork: chart.cover_url || chart.cover_urls[0],
                  collage: chart.cover_url ? undefined : chart.cover_urls,
                }))}
                onPressItem={(item) => openVirtual(item.key)}
              />
            </View>
          ) : null}
          <TrackShelf
            head={
              <SectionHead
                title="Топ треков"
                link={{
                  label: 'Слушать',
                  onPress: () =>
                    usePlayerStore.getState().setQueue(top.map((song) => toPlayable(song)), 0),
                }}
              />
            }
            tracks={top}
          />
          <TrackShelf
            head={<SectionHead title="Новые треки" caption="добавлены на площадку" />}
            tracks={init.data?.songs ?? []}
          />
          <Shelf
            head={<SectionHead title="Ваша библиотека" caption="плейлисты" />}
            loading={init.loading}
            items={(init.data?.playlists ?? []).map(playlistItem)}
            onPressItem={(item) => openPlaylist(Number(item.key))}
          />
        </ScreenState>
      </ScrollView>
    </Shell>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    greeting: { paddingHorizontal: 14, paddingTop: 14 },
    hello: { color: t.text, fontFamily: DISPLAY, fontSize: 34, lineHeight: 42, letterSpacing: -0.9 },
    name: { color: t.accent },
    sub: { color: t.muted, fontSize: 13.5, lineHeight: 20, marginTop: 5 },
    section: { marginTop: 30, paddingHorizontal: 14 },
  });
