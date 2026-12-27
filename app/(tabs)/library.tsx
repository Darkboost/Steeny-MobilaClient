import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import ScreenState from '@/components/ScreenState';
import TrackRow from '@/components/TrackRow';
import Shell, { useShellInset } from '@/components/shell/Shell';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Gradient from '@/components/ui/Gradient';
import Icon from '@/components/ui/Icon';
import ListRow from '@/components/ui/ListRow';
import Press from '@/components/ui/Press';
import Tabs, { type TabItem } from '@/components/ui/Tabs';
import { Text, TextInput } from '@/components/ui/Text';
import { useRefresh } from '@/hooks/useRefresh';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { usePlayerStore } from '@/store/playerStore';
import { DISPLAY, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { Folder, PlaylistCard } from '@/types';
import { pluralize } from '@/utils/format';

type Tab = 'mine' | 'fresh' | 'queue';

const TABS: TabItem<Tab>[] = [
  { key: 'mine', label: 'Моё' },
  { key: 'fresh', label: 'Рекомендации' },
  { key: 'queue', label: 'Очередь' },
];

const playlistMeta = (playlist: PlaylistCard) => {
  const count = `${playlist.song_count} ${pluralize(playlist.song_count, 'трек', 'трека', 'треков')}`;
  const kind =
    playlist.member_count > 1
      ? `Совместный · ${playlist.member_count} ${pluralize(playlist.member_count, 'участник', 'участника', 'участников')}`
      : playlist.is_owner || !playlist.owner_name
        ? 'Плейлист'
        : `Плейлист · ${playlist.owner_name}`;
  return [kind, count, playlist.is_public ? '' : 'приватный'].filter(Boolean).join(' · ');
};

export default function LibraryScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const sheetStyles = useSheetStyles();
  const inset = useShellInset();
  const params = useLocalSearchParams<{ folderId?: string; folderName?: string }>();
  const folderId = params.folderId ? Number(params.folderId) : null;
  const inFolder = folderId !== null && Number.isFinite(folderId);

  const [tab, setTab] = useState<Tab>('mine');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const waveActive = usePlayerStore((s) => s.waveActive);
  const waveLoading = usePlayerStore((s) => s.waveLoading);
  const startWave = usePlayerStore((s) => s.startWave);
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.index);
  const playAt = usePlayerStore((s) => s.playAt);

  const library = useResource<PlaylistCard[]>(() => apiService.playlists().then((r) => r.data), [], {
    errorMessage: 'Не удалось загрузить библиотеку',
  });
  const folders = useResource<Folder[]>(() => apiService.folders().then((r) => r.data), []);
  const forYou = useResource(() => apiService.homeForYou().then((r) => r.data), [], {
    errorMessage: 'Не удалось загрузить рекомендации',
  });

  const all = library.data ?? [];
  const knownFolders = new Set((folders.data ?? []).map((folder) => folder.id));
  // The backend has no folder-contents endpoint, but every playlist carries
  // `folder_id`, so a folder is a client-side filter of the library.
  const inside = (id: number) => all.filter((p) => p.folder_id === id);
  const playlists = inFolder
    ? inside(folderId)
    : all.filter((p) => p.folder_id === null || !knownFolders.has(p.folder_id));
  const fresh = forYou.data?.fresh?.songs ?? [];

  const reload = useCallback(
    () => Promise.all([library.reload(), folders.reload(), forYou.reload()]),
    [library, folders, forYou],
  );
  const refresh = useRefresh(reload);

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    setSaving(true);
    setCreateError(null);
    try {
      await apiService.createPlaylist(name);
      setNewName('');
      setCreating(false);
      library.reload();
    } catch (e: any) {
      // Keep the sheet open so the name is not lost, but say why it failed.
      setCreateError(e?.response?.data?.error || 'Не удалось создать плейлист');
    } finally {
      setSaving(false);
    }
  };

  const renderMine = () => (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        {inFolder ? (
          <Press
            accessibilityLabel="Показать все плейлисты"
            hitSlop={10}
            style={styles.folderBack}
            onPress={() => router.setParams({ folderId: '', folderName: '' })}
          >
            <Icon name="chevron-left" size={15} color={theme.accent} />
            <Text style={styles.cardLink}>Все плейлисты</Text>
          </Press>
        ) : (
          <Text style={styles.cardTitle}>МОЯ МЕДИАТЕКА</Text>
        )}
        {!inFolder && (folders.data ?? []).length > 0 ? (
          <Press hitSlop={10} onPress={() => router.push('/folders')}>
            <Text style={styles.cardLink}>Папки</Text>
          </Press>
        ) : null}
      </View>
      {inFolder ? null : (
        <Pressable
          accessibilityLabel="Включить мою волну"
          style={({ pressed }) => [styles.wave, pressed && styles.pressed]}
          disabled={waveLoading}
          onPress={() => startWave()}
        >
          <Gradient
            line={[0, 0, 1, 0]}
            stops={[
              [0, theme.accent, 0.16],
              [0.8, theme.accent, 0],
            ]}
          />
          <View style={styles.waveIcon}>
            <Icon name="wave" size={26} color={theme.accentSoft} />
          </View>
          <View style={styles.waveText}>
            <Text style={styles.waveTitle}>Моя волна</Text>
            <Text style={styles.waveSub}>
              {waveLoading ? 'Собираем волну…' : waveActive ? 'Сейчас играет' : 'Нажмите, чтобы начать'}
            </Text>
          </View>
        </Pressable>
      )}
      <ScreenState
        loading={library.loading}
        error={library.error}
        onRetry={library.reload}
        empty={playlists.length === 0 && (inFolder || knownFolders.size === 0)}
        emptyText={inFolder ? 'В этой папке пока нет плейлистов' : 'Плейлистов пока нет'}
      >
        {playlists.map((playlist) => (
          <ListRow
            key={playlist.id}
            lead={
              <Cover
                url={playlist.cover_url}
                size={50}
                icon={playlist.is_default ? 'heart-filled' : 'playlist'}
                color={playlist.cover_color}
                outline={playlist.label_color}
              />
            }
            title={playlist.name}
            subtitle={playlistMeta(playlist)}
            underline={playlist.label_color}
            onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: playlist.id } })}
          />
        ))}
        {inFolder
          ? null
          : (folders.data ?? []).map((folder) => (
              <ListRow
                key={`folder-${folder.id}`}
                lead={<FolderIcon covers={inside(folder.id).map((p) => p.cover_url)} />}
                title={folder.name}
                subtitle={`Папка · ${folder.playlist_count} ${pluralize(folder.playlist_count, 'плейлист', 'плейлиста', 'плейлистов')}`}
                trail={<Icon name="chevron-right" size={17} color={theme.muted} />}
                onPress={() =>
                  router.setParams({ folderId: String(folder.id), folderName: folder.name })
                }
                onLongPress={() => router.push('/folders')}
              />
            ))}
      </ScreenState>
    </View>
  );

  return (
    <Shell refresh={refresh}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: inset }}
        refreshControl={refresh.control}
      >
        <View style={styles.head}>
          <View style={styles.headText}>
            <Text style={styles.kicker}>{inFolder ? 'ПАПКА' : 'ВСЁ СОХРАНЁННОЕ'}</Text>
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {inFolder ? params.folderName || 'Папка' : 'Моя медиатека'}
            </Text>
          </View>
          <Press
            accessibilityLabel="Новый плейлист"
            style={styles.add}
            onPress={() => setCreating(true)}
          >
            <Icon name="plus" size={16} color={theme.accent} />
          </Press>
        </View>
        <Tabs look="line" items={TABS} value={tab} onChange={setTab} />

        {tab === 'mine' ? renderMine() : null}
        {tab === 'fresh' ? (
          <View style={styles.tracks}>
            <ScreenState
              loading={forYou.loading}
              error={forYou.error}
              onRetry={forYou.reload}
              empty={fresh.length === 0}
              emptyIcon="sparkle"
              emptyText="Рекомендации появятся, когда вы послушаете больше музыки"
            >
              {fresh.map((song, i) => (
                <TrackRow key={`${song.id}:${i}`} row={song} queue={fresh} index={i} />
              ))}
            </ScreenState>
          </View>
        ) : null}
        {tab === 'queue' ? (
          <View style={styles.tracks}>
            <ScreenState empty={queue.length === 0} emptyText="Очередь пуста. Включите любой трек">
              {queue.map((track, i) => (
                <ListRow
                  key={`${track.key}:${i}`}
                  lead={<Cover url={track.artwork} size={46} radius={9} />}
                  title={track.title}
                  subtitle={track.artist}
                  trail={
                    i === queueIndex ? <Icon name="audio" size={17} color={theme.accent} /> : null
                  }
                  onPress={() => playAt(i)}
                />
              ))}
            </ScreenState>
          </View>
        ) : null}
      </ScrollView>

      <BottomSheet visible={creating} title="Новый плейлист" onClose={() => setCreating(false)}>
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="Название"
          placeholderTextColor={theme.muted}
          style={sheetStyles.input}
          autoFocus
          maxLength={100}
          returnKeyType="done"
          onSubmitEditing={create}
        />
        {createError ? <Text style={sheetStyles.error}>{createError}</Text> : null}
        <Button
          label="Создать"
          busy={saving}
          disabled={!newName.trim()}
          style={styles.create}
          onPress={create}
        />
      </BottomSheet>
    </Shell>
  );
}

/** Four little covers of what is inside, as on the site. */
export function FolderIcon({ covers }: { covers: (string | null)[] }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  if (covers.length === 0) {
    return (
      <View style={[styles.folder, styles.folderEmpty]}>
        <Icon name="folder" size={22} color={theme.muted} />
      </View>
    );
  }
  return (
    <View style={styles.folder}>
      {[0, 1, 2, 3].map((i) =>
        i < covers.length ? (
          <Cover key={i} url={covers[i]} size={21} radius={5} icon="playlist" />
        ) : (
          <View key={i} style={styles.folderSlot} />
        ),
      )}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    head: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 14,
      paddingHorizontal: 14,
      paddingTop: 18,
      paddingBottom: 18,
    },
    headText: { flex: 1, minWidth: 0 },
    kicker: { color: t.accent, fontSize: 10, lineHeight: 15, letterSpacing: 1.1, fontWeight: '900' },
    title: {
      color: t.text,
      fontFamily: DISPLAY,
      fontSize: 34,
      lineHeight: 42,
      letterSpacing: -0.9,
      marginTop: 3,
    },
    add: {
      width: 40,
      height: 42,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(t.accent, 0.12),
    },
    card: {
      marginTop: 16,
      marginHorizontal: 14,
      paddingHorizontal: 5,
      paddingTop: 9,
      paddingBottom: 7,
      borderRadius: 14,
      backgroundColor: withAlpha(t.card, 0.54),
    },
    cardHead: {
      minHeight: 28,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 8,
      paddingBottom: 6,
    },
    cardTitle: {
      color: withAlpha(t.muted, 0.78),
      fontSize: 11.5,
      lineHeight: 17,
      letterSpacing: 0.6,
      fontWeight: '800',
    },
    cardLink: { color: t.accent, fontSize: 12, fontWeight: '800' },
    folderBack: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    wave: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 6,
      borderRadius: 12,
      overflow: 'hidden',
    },
    waveIcon: {
      width: 50,
      height: 50,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.root,
    },
    waveText: { flex: 1, gap: 2 },
    waveTitle: { color: t.text, fontSize: 14, lineHeight: 19, fontWeight: '800' },
    waveSub: { color: t.muted, fontSize: 12, lineHeight: 17 },
    pressed: { backgroundColor: t.hover },
    tracks: { marginTop: 10, paddingHorizontal: 8 },
    folder: {
      width: 50,
      height: 50,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 4,
      padding: 2,
      borderRadius: 11,
    },
    folderEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: t.hover },
    folderSlot: { width: 21, height: 21, borderRadius: 5, backgroundColor: t.hover },
    create: { marginTop: 16 },
  });
