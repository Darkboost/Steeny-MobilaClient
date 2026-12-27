import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import Cover from '@/components/ui/Cover';
import Button from '@/components/ui/Button';
import ListRow from '@/components/ui/ListRow';
import { Text, TextInput } from '@/components/ui/Text';
import { apiService } from '@/services/endpoints';
import { useTheme } from '@/theme';
import type { PlaylistCard } from '@/types';
import { showAlert } from '@/utils/dialog';
import { pluralize } from '@/utils/format';

interface Props {
  visible: boolean;
  songId: number | null;
  onClose: () => void;
}

/**
 * Pick one of your playlists for the track, or start a new one with it.
 */
export default function AddToPlaylistSheet({ visible, songId, onClose }: Props) {
  const theme = useTheme();
  const styles = useSheetStyles();
  const [playlists, setPlaylists] = useState<PlaylistCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiService.playlists();
      setPlaylists(res.data);
    } catch {
      setPlaylists([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    // Deferred so the effect body never sets state synchronously.
    const timer = setTimeout(() => {
      load().catch(() => {});
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, load]);

  const add = async (playlistId: number, playlistName: string) => {
    if (!songId) return;
    try {
      await apiService.addSongToPlaylist(playlistId, songId);
      showAlert('Готово', `Добавлено в «${playlistName}»`);
      onClose();
    } catch (e: any) {
      const msg = e?.response?.data?.error ?? 'Не удалось добавить';
      showAlert('Ошибка', msg);
    }
  };

  const createAndAdd = async () => {
    const name = newName.trim();
    if (!name || !songId) return;
    setCreating(true);
    let createdId = 0;
    try {
      const res = await apiService.createPlaylist(name);
      createdId = res.data.id;
    } catch (e: any) {
      showAlert('Ошибка', e?.response?.data?.error ?? 'Не удалось создать плейлист');
      setCreating(false);
      return;
    }
    if (!createdId) {
      setCreating(false);
      return;
    }

    try {
      await apiService.addSongToPlaylist(createdId, songId);
      setNewName('');
      showAlert('Готово', `Плейлист «${name}» создан, трек добавлен`);
      onClose();
    } catch (e: any) {
      // The playlist already exists now; retrying the whole action would
      // create a duplicate, so surface it in the list instead.
      const msg = e?.response?.data?.error ?? 'трек не добавлен';
      showAlert('Плейлист создан', `«${name}» создан, но ${msg.toLowerCase()}`);
      setNewName('');
      load().catch(() => {});
    } finally {
      setCreating(false);
    }
  };

  return (
    <BottomSheet visible={visible} title="Добавить в плейлист" onClose={onClose}>
      <View style={layout.create}>
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="Новый плейлист"
          placeholderTextColor={theme.muted}
          style={[styles.input, layout.name]}
          maxLength={100}
        />
        <Button
          label="Создать"
          busy={creating}
          disabled={!newName.trim() || !songId}
          onPress={createAndAdd}
        />
      </View>
      {loading ? (
        <ActivityIndicator color={theme.accent} style={layout.spinner} />
      ) : playlists.length === 0 ? (
        <Text style={styles.hint}>Плейлистов пока нет</Text>
      ) : (
        playlists.map((playlist) => (
          <ListRow
            key={playlist.id}
            lead={
              <Cover
                url={playlist.cover_url}
                color={playlist.cover_color}
                outline={playlist.label_color}
                size={44}
                icon={playlist.is_default ? 'heart-filled' : 'playlist'}
              />
            }
            title={playlist.name}
            subtitle={`${playlist.song_count} ${pluralize(playlist.song_count, 'трек', 'трека', 'треков')}`}
            onPress={() => add(playlist.id, playlist.name)}
          />
        ))
      )}
    </BottomSheet>
  );
}

const layout = StyleSheet.create({
  create: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  name: { flex: 1, minWidth: 0 },
  spinner: { marginVertical: 24 },
});
