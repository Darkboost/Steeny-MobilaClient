import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  AlbumCard,
  ArtistShelfCard,
  ExternalPlaylistCard,
  HomeFeedResponse,
  HomeForYouResponse,
  HomeReleasesResponse,
  HomeWave,
  InitResponse,
  ListeningHistoryResponse,
  PlaylistCard,
  Song,
} from '@/types';
import { greetingFor } from '@/utils/greeting';
import { pluralize } from '@/utils/format';

const MIX_POLL_MS = 12_000;
const MIX_POLLS = 15;
/** Stable empty array so unchanged shelves keep the same props on re-render. */
const NO_ITEMS: never[] = [];

type Mix = HomeFeedResponse['mixes'][number];
type Community = HomeFeedResponse['community'][number];
type Station = HomeForYouResponse['stations'][number];
type FreshTracks = NonNullable<HomeForYouResponse['fresh']>['songs'];
type Release = HomeReleasesResponse['releases'][number];
type Track = Parameters<typeof toPlayable>[0];

const tracksLabel = (count: number) => `${count} ${pluralize(count, 'трек', 'трека', 'треков')}`;
const openArtist = (name: string) => router.push({ pathname: '/artist', params: { name } });
const openPlaylist = (id: number) => router.push({ pathname: '/playlist/[id]', params: { id } });
const openVirtual = (id: string) => router.push({ pathname: '/virtual', params: { id } });
const openWaveSettings = () => router.push('/wave-settings');
const openListeningHistory = () => router.push('/listening-history');
const RECENT_LINK = { label: 'Показать всё', onPress: openListeningHistory };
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

interface AlbumsProps {
  albums: AlbumCard[];
  loading: boolean;
}

const AlbumsShelf = memo(function AlbumsShelf({ albums, loading }: AlbumsProps) {
  const items = useMemo<ShelfItem[]>(
    () =>
      albums.map((album) => ({
        key: album.key,
        title: album.name,
        subtitle: [album.artist, album.year].filter(Boolean).join(' · '),
        artwork: album.cover_url,
        service: album.provider,
      })),
    [albums],
  );
  return (
    <Shelf
      head={<SectionHead title="Альбомы исполнителей" caption="YouTube Music и SoundCloud" />}
      loading={loading}
      items={items}
      onPressItem={(_item, i) => {
        const album = albums[i];
        if (album) openArtist(album.artist);
      }}
    />
  );
});

interface MixesProps {
  mixes: Mix[];
  loading: boolean;
}

const MixesShelf = memo(function MixesShelf({ mixes, loading }: MixesProps) {
  const items = useMemo<ShelfItem[]>(
    () =>
      mixes.map((mix) => ({
        key: mix.id,
        title: mix.name,
        subtitle: mix.building ? 'Собираем микс…' : mix.subtitle,
        mix,
      })),
    [mixes],
  );
  return (
    <Shelf
      head={
        <SectionHead
          title="Миксы для вас"
          caption="по исполнителям из медиатеки"
          gear={{ label: 'Настроить волну', onPress: openWaveSettings }}
        />
      }
      loading={loading}
      items={items}
      onPressItem={(_item, i) => {
        const mix = mixes[i];
        if (!mix) return;
        if (mix.needs_setup) openWaveSettings();
        else openVirtual(mix.id);
      }}
    />
  );
});

interface FreshProps {
  id: string | null;
  tracks: FreshTracks;
  loading: boolean;
}

const FreshShelf = memo(function FreshShelf({ id, tracks, loading }: FreshProps) {
  return (
    <TrackShelf
      head={
        <SectionHead
          title="Рекомендации для вас"
          caption="новое по вашему вкусу · каждый день"
          link={id ? { label: 'Открыть всё', onPress: () => openVirtual(id) } : undefined}
        />
      }
      loading={loading}
      tracks={tracks}
    />
  );
});

interface StationsProps {
  stations: Station[];
  loading: boolean;
}

const StationsShelf = memo(function StationsShelf({ stations, loading }: StationsProps) {
  const items = useMemo<ShelfItem[]>(
    () =>
      stations.map((station) => ({
        key: station.name,
        title: station.name,
        subtitle: station.favorite ? 'радио · в любимых' : 'радио',
        artwork: station.cover_url || station.avatar,
        mark: 'station',
      })),
    [stations],
  );
  return (
    <Shelf
      head={<SectionHead title="Радиостанции" caption="бесконечная волна по исполнителю" />}
      shape="circle"
      loading={loading}
      items={items}
      onPressItem={(_item, i) => {
        const station = stations[i];
        if (station) void usePlayerStore.getState().startWave({ artist: station.name });
      }}
    />
  );
});

interface ReleasesProps {
  releases: Release[];
  loading: boolean;
}

const ReleasesShelf = memo(function ReleasesShelf({ releases, loading }: ReleasesProps) {
  const items = useMemo<ShelfItem[]>(
    () =>
      releases.map((release) => ({
        key: release.key,
        title: release.title,
        subtitle: [release.artist, release.year].filter(Boolean).join(' · '),
        artwork: release.cover_url,
        mark: 'disc',
      })),
    [releases],
  );
  return (
    <Shelf
      head={<SectionHead title="Новые релизы" caption="От любимых исполнителей" />}
      loading={loading}
      emptyText="Подпишитесь на исполнителей, чтобы видеть их релизы"
      items={items}
      onPressItem={(_item, i) => {
        const release = releases[i];
        if (release) openArtist(release.artist);
      }}
    />
  );
});

interface CommunityProps {
  community: Community[];
  loading: boolean;
  onRefresh: () => void;
}

const CommunityShelf = memo(function CommunityShelf({
  community,
  loading,
  onRefresh,
}: CommunityProps) {
  const items = useMemo<ShelfItem[]>(
    () =>
      community.map((playlist, i) => ({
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
      })),
    [community],
  );
  return (
    <Shelf
      head={
        <SectionHead
          title="Плейлисты пользователей"
          pill={{ label: 'Обновить', icon: 'refresh', onPress: onRefresh }}
        />
      }
      loading={loading}
      items={items}
      onPressItem={(_item, i) => {
        const playlist = community[i];
        if (!playlist) return;
        // External playlists have no screen of their own here: they open on the service.
        if (isOwnPlaylist(playlist)) openPlaylist(playlist.id);
        else Linking.openURL(playlist.url).catch(() => {});
      }}
    />
  );
});

interface ArtistsProps {
  artists: ArtistShelfCard[];
  loading: boolean;
}

const ArtistsShelf = memo(function ArtistsShelf({ artists, loading }: ArtistsProps) {
  const items = useMemo<ShelfItem[]>(() => artists.map(artistItem), [artists]);
  return (
    <Shelf
      head={
        <SectionHead
          title="Исполнители"
          caption="любимые и похожие на них"
          gear={{ label: 'Любимые исполнители', onPress: openWaveSettings }}
        />
      }
      shape="circle"
      loading={loading}
      items={items}
      onPressItem={(_item, i) => {
        const artist = artists[i];
        if (artist) openArtist(artist.name);
      }}
    />
  );
});

interface TrackSectionProps {
  title: string;
  caption?: string;
  link?: { label: string; onPress: () => void };
  tracks: Track[];
}

const TrackSection = memo(function TrackSection({ title, caption, link, tracks }: TrackSectionProps) {
  return (
    <TrackShelf
      head={<SectionHead title={title} caption={caption} link={link} />}
      tracks={tracks}
    />
  );
});

interface TopProps {
  top: Song[];
}

const TopShelf = memo(function TopShelf({ top }: TopProps) {
  const playTop = () => {
    usePlayerStore.getState().setQueue(top.map((song) => toPlayable(song)), 0);
  };
  return (
    <TrackShelf
      head={<SectionHead title="Топ треков" link={{ label: 'Слушать', onPress: playTop }} />}
      tracks={top}
    />
  );
});

interface ChartsProps {
  charts: HomeFeedResponse['charts'];
}

const ChartsSection = memo(function ChartsSection({ charts }: ChartsProps) {
  const styles = useThemedStyles(createStyles);
  const items = useMemo<ShelfItem[]>(
    () =>
      charts.map((chart) => ({
        key: chart.id,
        title: chart.name,
        subtitle: chart.subtitle,
        artwork: chart.cover_url || chart.cover_urls[0],
        collage: chart.cover_url ? undefined : chart.cover_urls,
      })),
    [charts],
  );
  if (charts.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHead title="Чарты Steeny" caption="популярное на площадке" />
      <CardGrid columns={2} items={items} onPressItem={(item) => openVirtual(item.key)} />
    </View>
  );
});

interface LibraryProps {
  playlists: PlaylistCard[];
  loading: boolean;
}

const LibraryShelf = memo(function LibraryShelf({ playlists, loading }: LibraryProps) {
  const items = useMemo<ShelfItem[]>(() => playlists.map(playlistItem), [playlists]);
  return (
    <Shelf
      head={<SectionHead title="Ваша библиотека" caption="плейлисты" />}
      loading={loading}
      items={items}
      onPressItem={(item) => openPlaylist(Number(item.key))}
    />
  );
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
  const inset = useShellInset();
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

  const reloadFeed = feed.reload;
  const reloadInit = init.reload;
  const reloadForYou = forYou.reload;
  const reloadAlbums = albums.reload;
  const reloadReleases = releases.reload;
  const reloadHistory = history.reload;
  const reload = useCallback(
    () =>
      Promise.all([
        reloadFeed(),
        reloadInit(),
        reloadForYou(),
        reloadAlbums(),
        reloadReleases(),
        reloadHistory(),
        hydrateFavorites(),
      ]),
    [
      reloadFeed,
      reloadInit,
      reloadForYou,
      reloadAlbums,
      reloadReleases,
      reloadHistory,
      hydrateFavorites,
    ],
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
    () => [...(feed.data?.auto_mixes ?? NO_ITEMS), ...(feed.data?.mixes ?? NO_ITEMS)],
    [feed.data],
  );
  const artists = feed.data?.favorite_artists ?? NO_ITEMS;
  const community = feed.data?.community ?? NO_ITEMS;
  const charts = feed.data?.charts ?? NO_ITEMS;
  const stations = forYou.data?.stations ?? NO_ITEMS;
  const releaseRows = releases.data?.releases ?? NO_ITEMS;
  const top = init.data?.top ?? NO_ITEMS;
  const albumList = albums.data ?? NO_ITEMS;

  // The log repeats a song every time it was played; the shelf shows it once.
  const recent = useMemo(() => {
    const songs = new Map<number, Song>();
    history.data?.items.forEach(({ song }) => {
      if (!songs.has(song.id)) songs.set(song.id, song);
    });
    return [...songs.values()].slice(0, 20);
  }, [history.data]);

  const greeting = useMemo(() => <Greeting />, []);
  const onTuned = useCallback(
    (patch: Partial<HomeWave>) =>
      setFeed((prev) => (prev?.wave ? { ...prev, wave: { ...prev.wave, ...patch } } : prev)),
    [setFeed],
  );

  return (
    <Shell refresh={refresh}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: inset }}
        refreshControl={refresh.control}
      >
        <WaveHero wave={feed.data?.wave} onTuned={onTuned}>
          {greeting}
        </WaveHero>

        <ScreenState
          error={feed.data || init.data ? null : (feed.error ?? init.error)}
          onRetry={reload}
        >
          <AlbumsShelf albums={albumList} loading={albums.loading} />
          <MixesShelf mixes={mixes} loading={feed.loading} />
          <FreshShelf
            id={forYou.data?.fresh?.id ?? null}
            tracks={forYou.data?.fresh?.songs ?? NO_ITEMS}
            loading={forYou.loading}
          />
          <StationsShelf stations={stations} loading={forYou.loading} />
          <ReleasesShelf releases={releaseRows} loading={releases.loading} />
          <CommunityShelf community={community} loading={feed.loading} onRefresh={feed.reload} />
          <ArtistsShelf artists={artists} loading={feed.loading} />
          <TrackSection title="Недавние" link={RECENT_LINK} tracks={recent} />
          <TrackSection
            title="Часто слушаете"
            caption="ваше на повторе"
            tracks={forYou.data?.frequent ?? NO_ITEMS}
          />
          <TrackSection
            title="Новое в библиотеке"
            caption="недавно добавленные треки"
            tracks={forYou.data?.added ?? NO_ITEMS}
          />
          <ChartsSection charts={charts} />
          <TopShelf top={top} />
          <TrackSection
            title="Новые треки"
            caption="добавлены на площадку"
            tracks={init.data?.songs ?? NO_ITEMS}
          />
          <LibraryShelf
            playlists={init.data?.playlists ?? NO_ITEMS}
            loading={init.loading}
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
