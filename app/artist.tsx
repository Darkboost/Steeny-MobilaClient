import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import ChoiceSheet from '@/components/ChoiceSheet';
import ScreenState from '@/components/ScreenState';
import Shelf from '@/components/Shelf';
import TrackRow from '@/components/TrackRow';
import Shell, { useShellInset } from '@/components/shell/Shell';
import Avatar from '@/components/ui/Avatar';
import BlurredCover from '@/components/ui/BlurredCover';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Gradient from '@/components/ui/Gradient';
import Icon, { ServiceIcon } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import SectionHead from '@/components/ui/SectionHead';
import { Text } from '@/components/ui/Text';
import { useRefresh } from '@/hooks/useRefresh';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { toPlayable, usePlayerStore } from '@/store/playerStore';
import { DISPLAY, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type {
  ArtistCatalog,
  ArtistInfo,
  ArtistPlaylistsResponse,
  ArtistReleasesResponse,
  ArtistSuggestResponse,
} from '@/types';
import { formatCount, formatSeconds, htmlToPlainText, pluralize } from '@/utils/format';

/** Tracks shown before «Ещё N». */
const PREVIEW = 5;

const PROVIDER_LABELS: Record<string, string> = {
  ytmusic: 'YouTube Music',
  soundcloud: 'SoundCloud',
  yandex: 'Яндекс Музыка',
  local: 'Steeny',
};

const providerLabel = (key: string) => PROVIDER_LABELS[key] ?? key;

const openExternal = (url?: string | null) => {
  if (url) Linking.openURL(url).catch(() => {});
};

const openArtist = (name: string) => router.push({ pathname: '/artist', params: { name } });

export default function ArtistScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const inset = useShellInset();
  const [sourceOpen, setSourceOpen] = useState(false);
  const params = useLocalSearchParams<{ name: string }>();
  const name = params.name ?? '';

  const setQueue = usePlayerStore((s) => s.setQueue);
  const [showAllTracks, setShowAllTracks] = useState(false);
  const [selectedSource, setSelectedSource] = useState<string | null>(null);

  const catalog = useResource<ArtistCatalog | null>(
    () => {
      if (!name.trim()) return Promise.resolve(null);
      return apiService
        .artistCatalog({ name, limit: 50 })
        .then((r) => r.data);
    },
    [name],
    { errorMessage: 'Каталог исполнителя недоступен' },
  );

  const info = useResource<ArtistInfo | null>(
    () => {
      if (!name.trim()) return Promise.resolve(null);
      return apiService.artistInfo({ name }).then((r) => r.data);
    },
    [name],
    { initialData: null, errorMessage: 'Информация об исполнителе недоступна' },
  );

  const similar = useResource<ArtistSuggestResponse | null>(
    () => {
      if (!name.trim()) return Promise.resolve(null);
      return apiService.artistSuggest(name).then((r) => r.data);
    },
    [name],
    { initialData: null, errorMessage: 'Похожие исполнители недоступны' },
  );

  const playlists = useResource<ArtistPlaylistsResponse | null>(
    () => {
      if (!name.trim()) return Promise.resolve(null);
      return apiService.artistPlaylists(name).then((r) => r.data);
    },
    [name],
    { initialData: null, errorMessage: 'Плейлисты недоступны' },
  );

  const releases = useResource<ArtistReleasesResponse | null>(
    () => {
      if (!name.trim()) return Promise.resolve(null);
      return apiService.artistReleases(name).then((r) => r.data);
    },
    [name],
    { initialData: null, errorMessage: 'Релизы недоступны' },
  );

  // Tagged with the artist name so switching artists hides the previous
  // artist's follow state until the new answer arrives.
  const [followState, setFollowState] = useState<{ name: string; value: boolean | null }>({
    name: '',
    value: null,
  });
  const isFollowing = followState.name === name ? followState.value : null;
  const [followBusy, setFollowBusy] = useState(false);
  const toggleFollow = async () => {
    if (isFollowing === null || followBusy) return;
    setFollowBusy(true);
    try {
      const res = await apiService.toggleFavoriteArtist({ name, sources: [] });
      setFollowState({ name, value: res.data.following });
    } catch {
      /* keep the previous state; the button stays for another attempt */
    } finally {
      setFollowBusy(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    apiService
      .favoriteArtists()
      .then((r) => {
        if (!mounted) return;
        const names = (r.data.artists ?? []).map((a) => a.name);
        setFollowState({ name, value: names.includes(name) });
      })
      .catch(() => {
        if (mounted) setFollowState({ name, value: false });
      });
    return () => {
      mounted = false;
    };
  }, [name]);

  const data = catalog.data;
  const infoData = info.data;
  const tracks = data?.tracks ?? [];
  const albums = data?.albums ?? [];
  const tags = data?.tags ?? [];
  const stats = data?.stats;
  const catalogs = Array.isArray(stats?.catalogs) ? stats.catalogs : [];
  const cover =
    infoData?.avatar ?? tracks[0]?.artwork ?? albums[0]?.cover_url ?? null;
  const bio = infoData?.bio ? htmlToPlainText(infoData.bio) : '';
  const platforms = (infoData?.platforms ?? []).filter((p) => p.available);
  const facts = (infoData?.facts ?? []).slice(0, 6);
  const activeSource =
    selectedSource && catalogs.includes(selectedSource) ? selectedSource : null;
  const sourceTracks = activeSource
    ? tracks.filter((track) =>
        track.providers.some((provider) => provider.provider === activeSource),
      )
    : tracks;
  const visibleTracks = showAllTracks ? sourceTracks : sourceTracks.slice(0, PREVIEW);

  const trackCount = stats?.tracks ?? tracks.length;
  const albumCount = stats?.albums ?? albums.length;
  const tracksWord = pluralize(trackCount, 'трек', 'трека', 'треков');
  const albumsWord = pluralize(albumCount, 'альбом', 'альбома', 'альбомов');
  const listeners = infoData?.monthly_listeners ?? infoData?.monthly_audience;
  const followers = infoData?.subscribers ?? infoData?.followers;
  const audience = listeners
    ? `${formatCount(listeners)} слушателей за месяц`
    : followers
      ? `${formatCount(followers)} подписчиков`
      : '';

  const similarItems =
    (similar.data?.similar_cards ?? []).length > 0
      ? similar.data!.similar_cards.map((card) => ({
          key: card.name,
          title: card.name,
          subtitle: card.subscribers || undefined,
          artwork: card.avatar,
        }))
      : (similar.data?.similar ?? []).map((title) => ({ key: title, title }));
  const playlistRows = playlists.data?.playlists ?? [];
  const releaseRows = releases.data?.releases ?? [];
  const latest = releaseRows[0];

  const playAll = () => {
    if (sourceTracks.length === 0) return;
    setQueue(
      sourceTracks.map((track) => toPlayable(track, activeSource ?? undefined)),
      0,
    );
  };

  const refresh = useRefresh(() =>
    Promise.all([catalog, info, similar, playlists, releases].map((resource) => resource.reload())),
  );

  return (
    <Shell refresh={refresh}>
      <View style={styles.backdrop}>
        <BlurredCover url={cover} opacity={0.34} />
        <Gradient
          stops={[
            [0, theme.background, 0.2],
            [1, theme.background, 0.62],
          ]}
        />
      </View>
      <ScrollView
        contentContainerStyle={{ paddingTop: 26, paddingBottom: inset }}
        refreshControl={refresh.control}
      >
        <View style={styles.hero}>
          <Avatar url={cover} name={name} size={92} />
          <Text style={styles.name} numberOfLines={3}>
            {(data?.name ?? infoData?.name ?? name).toUpperCase()}
          </Text>
          {audience ? (
            <View style={styles.audience}>
              <Text style={styles.audienceText}>{audience}</Text>
              {infoData?.verification?.verified ? (
                <Icon name="check-circle" size={15} color={theme.accent} />
              ) : null}
            </View>
          ) : null}
          {data ? (
            <Text style={styles.found}>
              В каталоге найдено: {trackCount} {tracksWord}
              {albumCount ? ` · ${albumCount} ${albumsWord}` : ''}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            <Button
              label="Слушать всё"
              icon="play"
              disabled={sourceTracks.length === 0}
              style={styles.listen}
              onPress={playAll}
            />
            <Press
              accessibilityLabel={isFollowing ? 'Убрать из любимых' : 'Добавить в любимые'}
              disabled={isFollowing === null || followBusy}
              style={styles.follow}
              onPress={toggleFollow}
            >
              <Icon
                name={isFollowing ? 'following' : 'follow'}
                size={22}
                color={isFollowing ? theme.accent : theme.text}
              />
            </Press>
          </View>
          {tags.length > 0 ? (
            <View style={styles.tags}>
              {tags.slice(0, 8).map((tag) => (
                <Text key={tag} style={styles.tag}>
                  #{tag}
                </Text>
              ))}
            </View>
          ) : null}
        </View>

        <ScreenState loading={catalog.loading} error={catalog.error} onRetry={catalog.reload}>
          <View style={styles.section}>
            <View style={styles.tracksHead}>
              <View style={styles.grow}>
                <SectionHead title="Популярные треки" />
              </View>
              {catalogs.length > 1 ? (
                <Press style={styles.source} onPress={() => setSourceOpen(true)}>
                  <Text style={styles.sourceText} numberOfLines={1}>
                    {activeSource ? providerLabel(activeSource) : 'Все сервисы'}
                  </Text>
                  <Icon name="chevron-down" size={13} color={theme.muted} />
                </Press>
              ) : null}
            </View>
            <View style={styles.tracks}>
              {visibleTracks.map((track, i) => (
                <TrackRow
                  key={`${track.key ?? track.title}-${i}`}
                  row={track}
                  queue={sourceTracks}
                  index={i}
                  number={i + 1}
                  preferredProvider={activeSource ?? undefined}
                />
              ))}
            </View>
            {sourceTracks.length === 0 ? (
              <Text style={styles.note}>Треков не найдено</Text>
            ) : null}
            {sourceTracks.length > PREVIEW ? (
              <Button
                label={showAllTracks ? 'Свернуть' : `Ещё ${sourceTracks.length - PREVIEW}`}
                icon={showAllTracks ? 'chevron-up' : 'chevron-down'}
                kind="soft"
                size="small"
                style={styles.more}
                onPress={() => setShowAllTracks((value) => !value)}
              />
            ) : null}
            {data?.failed_sources?.length ? (
              <Text style={styles.note}>
                Не опрошено: {data.failed_sources.map(providerLabel).join(', ')}
              </Text>
            ) : null}
          </View>

          {latest ? (
            <View style={styles.section}>
              <SectionHead title="Последний релиз" />
              <Press
                style={styles.latest}
                onPress={latest.url ? () => openExternal(latest.url) : undefined}
              >
                <Cover url={latest.cover_url} size={120} radius={12} icon="disc" />
                <View style={styles.grow}>
                  <Text style={styles.latestTitle} numberOfLines={3}>
                    {latest.title}
                  </Text>
                  <Text style={styles.latestMeta}>
                    {[latest.artist, latest.year].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </Press>
            </View>
          ) : null}
          <Shelf
            head={<SectionHead title="Новые релизы" caption="Треки, альбомы и плейлисты" />}
            items={releaseRows.slice(1).map((release) => ({
              key: release.key,
              title: release.title,
              subtitle: [release.artist, release.year].filter(Boolean).join(' · '),
              artwork: release.cover_url,
              mark: 'disc',
            }))}
            onPressItem={(_item, i) => openExternal(releaseRows[i + 1].url)}
          />
          <Shelf
            head={<SectionHead title="Альбомы" />}
            items={albums.map((album, i) => ({
              key: album.key || `${album.name}-${i}`,
              title: album.name,
              subtitle: album.year || album.artist,
              artwork: album.cover_url,
              service: album.provider,
            }))}
            onPressItem={(_item, i) => openExternal(albums[i].url)}
          />

          {bio || platforms.length > 0 || facts.length > 0 || data ? (
            <View style={styles.section}>
              <SectionHead title="Об артисте" />
              {bio ? <Text style={styles.bio}>{bio}</Text> : null}
              {platforms.map((platform) => (
                <Press
                  key={platform.key}
                  scale={0.985}
                  style={styles.platform}
                  onPress={platform.url ? () => openExternal(platform.url) : undefined}
                >
                  <View style={styles.platformIcon}>
                    <ServiceIcon name={platform.key} size={16} />
                  </View>
                  <Text style={styles.platformName} numberOfLines={1}>
                    {platform.name}
                  </Text>
                  {platform.metric ? (
                    <Text style={styles.platformMetric} numberOfLines={1}>
                      {formatCount(platform.metric)} {platform.metric_label}
                    </Text>
                  ) : null}
                </Press>
              ))}
              {facts.map((fact) => (
                <View key={fact.label} style={styles.fact}>
                  <Text style={styles.factLabel}>{fact.label}</Text>
                  <Text style={styles.factValue} numberOfLines={3}>
                    {fact.value}
                  </Text>
                </View>
              ))}
              {data ? (
                <View style={styles.stats}>
                  <Stat value={trackCount} label={tracksWord} />
                  {albumCount ? <Stat value={albumCount} label={albumsWord} /> : null}
                  {stats?.plays ? (
                    <Stat value={formatCount(stats.plays)} label="прослушиваний" />
                  ) : null}
                  {stats?.total_duration ? (
                    <Stat value={formatSeconds(stats.total_duration)} label="звучания" />
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}

          <Shelf
            head={<SectionHead title="Похожие артисты" />}
            shape="circle"
            items={similarItems}
            onPressItem={(item) => openArtist(item.title)}
          />
          <Shelf
            head={<SectionHead title="В плейлистах и альбомах" />}
            items={playlistRows.map((playlist) => ({
              key: playlist.key || playlist.url,
              title: playlist.name,
              subtitle:
                playlist.owner_name ||
                `${playlist.song_count} ${pluralize(playlist.song_count, 'трек', 'трека', 'треков')}`,
              artwork: playlist.cover_url,
              service: playlist.provider,
            }))}
            onPressItem={(_item, i) => openExternal(playlistRows[i].url)}
          />
        </ScreenState>
      </ScrollView>

      <ChoiceSheet
        visible={sourceOpen}
        title="Откуда брать треки"
        options={[
          { value: null as string | null, label: 'Все сервисы' },
          ...catalogs.map((source) => ({ value: source, label: providerLabel(source) })),
        ]}
        value={activeSource}
        onChange={setSelectedSource}
        onClose={() => setSourceOpen(false)}
      />
    </Shell>
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
    hero: { alignItems: 'flex-start', paddingHorizontal: 16 },
    name: {
      color: t.text,
      fontFamily: DISPLAY,
      fontSize: 31,
      lineHeight: 38,
      letterSpacing: -1,
      marginTop: 12,
    },
    audience: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 5 },
    audienceText: { color: withAlpha(t.text, 0.74), fontSize: 14, lineHeight: 20, fontWeight: '800' },
    found: { color: withAlpha(t.text, 0.68), fontSize: 12.5, lineHeight: 18, fontWeight: '800', marginTop: 8 },
    buttons: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
    listen: { minHeight: 40 },
    follow: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 14 },
    tag: {
      overflow: 'hidden',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 11,
      backgroundColor: withAlpha(t.text, 0.09),
      color: t.text,
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '800',
    },
    section: { marginTop: 30, paddingHorizontal: 16 },
    grow: { flex: 1, minWidth: 0 },
    tracksHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    source: {
      maxWidth: 150,
      height: 36,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: withAlpha(t.text, 0.06),
    },
    sourceText: { flexShrink: 1, color: t.textSoft, fontSize: 12, fontWeight: '700' },
    tracks: { marginHorizontal: -10 },
    note: { color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 10 },
    more: { alignSelf: 'flex-start', marginTop: 12 },
    latest: { flexDirection: 'row', alignItems: 'center', gap: 18 },
    latestTitle: { color: t.text, fontSize: 18, lineHeight: 24, fontWeight: '800' },
    latestMeta: { color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
    bio: { color: withAlpha(t.text, 0.72), fontSize: 14, lineHeight: 21, marginBottom: 14 },
    platform: {
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 9,
      marginBottom: 7,
      borderRadius: 10,
      backgroundColor: withAlpha(t.text, 0.08),
    },
    platformIcon: {
      width: 25,
      height: 25,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(t.background, 0.4),
    },
    platformName: { flex: 1, color: t.text, fontSize: 13.5, fontWeight: '800' },
    platformMetric: { flexShrink: 1, color: t.muted, fontSize: 12 },
    fact: {
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 16,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    factLabel: { color: t.muted, fontSize: 13 },
    factValue: { flexShrink: 1, color: t.text, fontSize: 13, fontWeight: '700', textAlign: 'right' },
    stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
    stat: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: withAlpha(t.text, 0.04),
    },
    statValue: { color: t.text, fontSize: 13, lineHeight: 19, fontWeight: '800' },
    statLabel: { color: t.muted, fontSize: 11, lineHeight: 16, fontWeight: '700' },
  });
