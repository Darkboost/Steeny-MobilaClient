import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import ScreenState from '@/components/ScreenState';
import Shell, { useShellInset } from '@/components/shell/Shell';
import Button from '@/components/ui/Button';
import Icon from '@/components/ui/Icon';
import ListRow from '@/components/ui/ListRow';
import Press from '@/components/ui/Press';
import { Text, TextInput } from '@/components/ui/Text';
import { useRefresh } from '@/hooks/useRefresh';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { DISPLAY, useTheme, useThemedStyles, type Theme } from '@/theme';
import type { Folder } from '@/types';
import { showAlert } from '@/utils/dialog';
import { pluralize } from '@/utils/format';

export default function FoldersScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const sheetStyles = useSheetStyles();
  const inset = useShellInset();
  const [renaming, setRenaming] = useState<Folder | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const folders = useResource<Folder[]>(
    () => apiService.folders().then((r) => r.data),
    [],
    { errorMessage: 'Не удалось загрузить папки' },
  );

  const data = folders.data ?? [];

  const refresh = useRefresh(folders.reload);

  const startRename = (folder: Folder) => {
    setRenaming(folder);
    setRenameDraft(folder.name);
  };

  const saveRename = async (folder: Folder) => {
    const name = renameDraft.trim();
    if (!name || name === folder.name) {
      setRenaming(null);
      return;
    }
    try {
      await apiService.updateFolder(folder.id, { name });
      setRenaming(null);
      folders.reload();
    } catch (e: any) {
      showAlert('Ошибка', e?.response?.data?.error || 'Не удалось переименовать папку');
    }
  };

  const deleteFolder = async (folder: Folder) => {
    showAlert(`Удалить папку «${folder.name}»?`, 'Все плейлисты в ней останутся, но потеряют группировку', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiService.deleteFolder(folder.id);
            folders.reload();
          } catch (e: any) {
            showAlert('Ошибка', e?.response?.data?.error || 'Не удалось удалить папку');
          }
        },
      },
    ]);
  };

  return (
    <Shell refresh={refresh}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 18, paddingBottom: inset }}
        refreshControl={refresh.control}
      >
        <Text style={styles.kicker}>МОЯ МЕДИАТЕКА</Text>
        <Text style={styles.title}>Папки</Text>
        <ScreenState
          loading={folders.loading}
          error={folders.error}
          onRetry={folders.reload}
          empty={data.length === 0}
          emptyIcon="folder"
          emptyText="Папок пока нет"
        >
          {data.map((folder) => (
            <ListRow
              key={folder.id}
              lead={
                <View style={styles.icon}>
                  <Icon name="folder" size={22} color={theme.accent} />
                </View>
              }
              title={folder.name}
              subtitle={`${folder.playlist_count} ${pluralize(folder.playlist_count, 'плейлист', 'плейлиста', 'плейлистов')}`}
              trail={
                <>
                  <Press
                    accessibilityLabel={`Переименовать папку ${folder.name}`}
                    style={styles.action}
                    onPress={() => startRename(folder)}
                  >
                    <Icon name="edit" size={18} color={theme.muted} />
                  </Press>
                  <Press
                    accessibilityLabel={`Удалить папку ${folder.name}`}
                    style={styles.action}
                    onPress={() => deleteFolder(folder)}
                  >
                    <Icon name="trash" size={18} color={theme.danger} />
                  </Press>
                </>
              }
              onPress={() =>
                router.push({
                  pathname: '/library',
                  params: { folderId: String(folder.id), folderName: folder.name },
                })
              }
            />
          ))}
        </ScreenState>
      </ScrollView>

      <BottomSheet
        visible={renaming !== null}
        title="Переименовать папку"
        onClose={() => setRenaming(null)}
      >
        <TextInput
          value={renameDraft}
          onChangeText={setRenameDraft}
          style={sheetStyles.input}
          placeholder="Название"
          placeholderTextColor={theme.muted}
          autoFocus
          maxLength={100}
        />
        <Button
          label="Сохранить"
          disabled={!renameDraft.trim()}
          style={styles.save}
          onPress={() => renaming && saveRename(renaming)}
        />
      </BottomSheet>
    </Shell>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    kicker: { color: t.accent, fontSize: 10, lineHeight: 15, letterSpacing: 1.1, fontWeight: '900' },
    title: {
      color: t.text,
      fontFamily: DISPLAY,
      fontSize: 34,
      lineHeight: 42,
      letterSpacing: -0.9,
      marginTop: 3,
      marginBottom: 16,
    },
    icon: {
      width: 50,
      height: 50,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.hover,
    },
    action: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
    save: { marginTop: 16 },
  });
