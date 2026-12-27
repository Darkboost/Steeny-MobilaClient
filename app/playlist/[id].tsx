import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import Comment, { CommentComposer } from '@/components/Comment';
import ListeningRoom from '@/components/ListeningRoom';
import Collection, { type CollectionAction } from '@/components/collection/Collection';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import Icon, { type IconName } from '@/components/ui/Icon';
import ListRow from '@/components/ui/ListRow';
import Press from '@/components/ui/Press';
import Toggle from '@/components/ui/Toggle';
import { Text, TextInput } from '@/components/ui/Text';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type {
  AccessLevel,
  CommentNode,
  Folder,
  PlaylistDetail,
  PlaylistInvite,
  PlaylistMember,
  PlaylistPrivacy,
} from '@/types';
import { showAlert } from '@/utils/dialog';
import { errorText } from '@/utils/errors';
import { pickImageForm } from '@/utils/upload';
import { formatCount, formatDate, pluralize } from '@/utils/format';
import { goBack } from '@/utils/navigation';

type SheetKind = 'menu' | 'rename' | 'access' | 'members' | 'info' | 'comments' | 'folder' | 'color' | null;

const LEVELS: { value: AccessLevel; label: string; hint: string }[] = [
  { value: 'public', label: 'Публичный', hint: 'Виден всем, можно найти через поиск' },
  { value: 'link', label: 'По ссылке', hint: 'Доступ только по скопированной ссылке' },
  { value: 'private', label: 'Приватный', hint: 'Виден только вам' },
];

const COLORS = ['#e53935', '#8e24aa', '#3949ab', '#1e88e5', '#00acc1', '#43a047', '#fdd835', '#fb8c00', '#6d4c41', '#546e7a'];

const roleLabel = (role: string) =>
  role === 'co_owner' ? 'Редактор' : role === 'viewer' ? 'Слушатель' : 'Владелец';

export default function PlaylistScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const sheetStyles = useSheetStyles();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);
  const me = useAuthStore((s) => s.user);

  const resource = useResource<PlaylistDetail>(
    () => {
      if (!Number.isFinite(id)) return Promise.reject(new Error('bad id'));
      return apiService.playlist(id).then((r) => r.data);
    },
    [id],
    { errorMessage: 'Плейлист не найден или недоступен' },
  );
  const playlist = resource.data;

  const [sheet, setSheet] = useState<SheetKind>(null);
  const [renameName, setRenameName] = useState('');
  const [renameDescription, setRenameDescription] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);

  const [privacy, setPrivacy] = useState<PlaylistPrivacy | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessSaving, setAccessSaving] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [members, setMembers] = useState<PlaylistMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [invite, setInvite] = useState<PlaylistInvite | null>(null);
  const [inviting, setInviting] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [comments, setComments] = useState<CommentNode[]>([]);
  const [commentsTotal, setCommentsTotal] = useState(0);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentPosting, setCommentPosting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentsCanPost, setCommentsCanPost] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [folderMoving, setFolderMoving] = useState(false);
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [orderMode, setOrderMode] = useState(false);
  const [orderSaving, setOrderSaving] = useState(false);
  const [colorTarget, setColorTarget] = useState<'cover' | 'label'>('cover');
  const [colorSaving, setColorSaving] = useState(false);
  const [colorError, setColorError] = useState<string | null>(null);
  const [listeningOpen, setListeningOpen] = useState(false);

  const editable = Boolean(playlist && (playlist.is_owner || playlist.can_edit));
  const isOwner = Boolean(playlist?.is_owner);

  const openRename = () => {
    if (!playlist) return;
    setRenameName(playlist.name);
    setRenameDescription(playlist.description ?? '');
    setRenameError(null);
    setSheet('rename');
  };

  const openAccess = async () => {
    setSheet('access');
    setAccessLoading(true);
    setAccessError(null);
    try {
      const res = await apiService.playlistPrivacy(id);
      setPrivacy(res.data);
    } catch (e) {
      setAccessError(errorText(e, 'Не удалось загрузить настройки доступа'));
    } finally {
      setAccessLoading(false);
    }
  };

  const openMembers = async () => {
    setSheet('members');
    setMembersLoading(true);
    setMembersError(null);
    setInvite(null);
    setInviteCopied(false);
    try {
      const res = await apiService.playlistMembers(id);
      setMembers(res.data.members);
    } catch (e) {
      setMembersError(errorText(e, 'Не удалось загрузить участников'));
    } finally {
      setMembersLoading(false);
    }
  };

  const saveRename = async () => {
    const name = renameName.trim();
    if (!name) return;
    setRenameSaving(true);
    setRenameError(null);
    try {
      await apiService.updatePlaylist(id, { name, description: renameDescription });
      setSheet(null);
      await resource.reload();
    } catch (e) {
      setRenameError(errorText(e, 'Не удалось сохранить плейлист'));
    } finally {
      setRenameSaving(false);
    }
  };

  const savePrivacy = async (body: Partial<PlaylistPrivacy>) => {
    setAccessSaving(true);
    setAccessError(null);
    try {
      const res = await apiService.updatePlaylistPrivacy(id, body);
      setPrivacy(res.data);
      resource.setData((prev) =>
        prev ? { ...prev, is_public: res.data.is_public, access_level: res.data.access_level } : prev,
      );
    } catch (e) {
      setAccessError(errorText(e, 'Не удалось сохранить настройки доступа'));
    } finally {
      setAccessSaving(false);
    }
  };

  const copyLink = async () => {
    try {
      const res = await apiService.playlistShare(id);
      const url = res.data.url;
      if (!url) throw new Error('no url');
      // React Native's Share sheet has no web implementation.
      if (Platform.OS === 'web') {
        await Clipboard.setStringAsync(url);
      } else {
        await Share.share({ message: url, url });
      }
    } catch (e) {
      showAlert('Ошибка', errorText(e, 'Не удалось получить ссылку'));
    }
  };

  const pickCover = async () => {
    if (coverBusy || !playlist) return;
    setCoverBusy(true);
    try {
      const form = await pickImageForm({ aspect: [1, 1], name: 'cover.jpg' });
      if (!form) return;
      const res = await apiService.uploadPlaylistCover(id, form);
      const url = res.data.cover_url;
      resource.setData((prev) => (prev ? { ...prev, cover_url: url } : prev));
    } catch (e) {
      showAlert('Ошибка', errorText(e, 'Не удалось загрузить обложку'));
    } finally {
      setCoverBusy(false);
    }
  };

  const removeCover = () => {
    if (!playlist) return;
    showAlert('Убрать обложку?', undefined, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Убрать',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiService.deletePlaylistCover(playlist.id);
            resource.setData((prev) => (prev ? { ...prev, cover_url: null } : prev));
          } catch (e) {
            showAlert('Ошибка', errorText(e, 'Не удалось удалить обложку'));
          }
        },
      },
    ]);
  };

  const confirmDelete = () => {
    if (!playlist) return;
    showAlert(
      'Удалить плейлист?',
      `«${playlist.name}» будет удалён без возможности восстановления.`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiService.deletePlaylist(playlist.id);
              goBack();
            } catch (e) {
              showAlert('Ошибка', errorText(e, 'Не удалось удалить плейлист'));
            }
          },
        },
      ],
    );
  };

  const removeSong = async (songId: number) => {
    if (!playlist) return;
    try {
      await apiService.removeSongFromPlaylist(id, songId);
      resource.setData((prev) =>
        prev ? { ...prev, songs: prev.songs.filter((s) => s.id !== songId) } : prev,
      );
    } catch (e) {
      showAlert('Ошибка', errorText(e, 'Не удалось удалить трек из плейлиста'));
    }
  };

  const removeMember = (member: PlaylistMember) => {
    showAlert('Удалить участника?', member.username, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiService.removePlaylistMember(id, member.id);
            setMembers((prev) => prev.filter((m) => m.id !== member.id));
            resource.setData((prev) =>
              prev ? { ...prev, member_count: Math.max(0, prev.member_count - 1) } : prev,
            );
          } catch (e) {
            setMembersError(errorText(e, 'Не удалось удалить участника'));
          }
        },
      },
    ]);
  };

  const createInvite = async () => {
    setInviting(true);
    setMembersError(null);
    try {
      const res = await apiService.createPlaylistInvite(id);
      setInvite(res.data);
    } catch (e) {
      setMembersError(errorText(e, 'Не удалось создать ссылку-приглашение'));
    } finally {
      setInviting(false);
    }
  };

  const openComments = async () => {
    setSheet('comments');
    setCommentError(null);
    setComments([]);
    setCommentsTotal(0);
    setCommentsLoading(true);
    try {
      const res = await apiService.playlistComments(id);
      setComments(res.data.items);
      setCommentsTotal(res.data.total);
      setCommentsCanPost(res.data.can_post);
    } catch (e) {
      setCommentError(errorText(e, 'Не удалось загрузить комментарии'));
    } finally {
      setCommentsLoading(false);
    }
  };

  const postComment = async () => {
    const body = commentDraft.trim();
    if (!body || commentPosting) return;
    setCommentPosting(true);
    setCommentError(null);
    try {
      const res = await apiService.postPlaylistComment(id, body);
      const created = res.data;
      setComments((prev) => [created, ...prev]);
      setCommentsTotal((prev) => prev + 1);
      setCommentDraft('');
    } catch (e) {
      setCommentError(errorText(e, 'Не удалось отправить комментарий'));
    } finally {
      setCommentPosting(false);
    }
  };

  const deleteComment = async (commentId: number) => {
    try {
      await apiService.deletePlaylistComment(id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setCommentsTotal((prev) => Math.max(0, prev - 1));
    } catch (e) {
      setCommentError(errorText(e, 'Не удалось удалить комментарий'));
    }
  };

  const openFolderSheet = async () => {
    setFolderError(null);
    setSheet('folder');
    try {
      setFolders((await apiService.folders()).data);
    } catch (e) {
      setFolderError(errorText(e, 'Не удалось загрузить папки'));
    }
  };

  const moveToFolder = async (folderId: number | null) => {
    setFolderError(null);
    setFolderMoving(true);
    try {
      await apiService.setPlaylistFolder(id, { folder_id: folderId });
      setSheet(null);
      await resource.reload();
    } catch (e) {
      setFolderError(errorText(e, 'Не удалось переместить плейлист'));
    } finally {
      setFolderMoving(false);
    }
  };

  const openOrder = () => {
    setSheet(null);
    setOrderMode(true);
  };

  const moveSong = (index: number, direction: -1 | 1) => {
    const songs = playlist?.songs;
    if (!songs) return;
    const target = index + direction;
    if (target < 0 || target >= songs.length) return;
    const next = [...songs];
    [next[index], next[target]] = [next[target], next[index]];
    resource.setData((prev) => (prev ? { ...prev, songs: next } : prev));
  };

  const saveOrder = async () => {
    const songs = playlist?.songs;
    if (!songs || orderSaving) return;
    setOrderSaving(true);
    try {
      await apiService.reorderPlaylist(id, songs.map((song) => song.id));
      setOrderMode(false);
    } catch (e) {
      showAlert('Ошибка', errorText(e, 'Не удалось сохранить порядок'));
    } finally {
      setOrderSaving(false);
    }
  };

  const openColor = (target: 'cover' | 'label') => {
    setColorTarget(target);
    setColorError(null);
    setSheet('color');
  };

  const saveColor = async (color: string | null) => {
    if (colorSaving) return;
    setColorSaving(true);
    setColorError(null);
    try {
      if (colorTarget === 'cover') {
        await apiService.setPlaylistCoverColor(id, color);
        resource.setData((prev) => (prev ? { ...prev, cover_color: color } : prev));
      } else {
        await apiService.setPlaylistLabelColor(id, color);
        resource.setData((prev) => (prev ? { ...prev, label_color: color } : prev));
      }
    } catch (e) {
      setColorError(errorText(e, 'Не удалось сохранить цвет'));
    } finally {
      setColorSaving(false);
    }
  };

  const row = (
    icon: IconName,
    label: string,
    onPress: () => void,
    options?: { danger?: boolean; disabled?: boolean },
  ) => (
    <Pressable
      accessibilityRole="button"
      style={[sheetStyles.row, options?.disabled && styles.disabled]}
      disabled={options?.disabled}
      onPress={onPress}
    >
      <Icon name={icon} size={19} color={options?.danger ? theme.danger : theme.muted} />
      <Text style={options?.danger ? sheetStyles.rowDanger : sheetStyles.rowLabel}>{label}</Text>
    </Pressable>
  );

  const actions: CollectionAction[] = playlist
    ? [
        { icon: 'dots', label: 'Действия с плейлистом', onPress: () => setSheet('menu') },
        ...(isOwner
          ? [{ icon: 'user-plus', label: 'Участники', onPress: openMembers } as const]
          : []),
        { icon: 'info', label: 'Информация', onPress: () => setSheet('info') },
        { icon: 'link', label: 'Скопировать ссылку', onPress: copyLink },
        { icon: 'comment', label: 'Комментарии', onPress: openComments },
      ]
    : [];

  return (
    <>
      <Collection
        songs={playlist?.songs ?? []}
        loading={resource.loading}
        error={resource.error}
        onReload={resource.reload}
        kind="Плейлист"
        name={playlist?.name ?? ''}
        cover={{
          url: playlist?.cover_url,
          color: playlist?.cover_color,
          outline: playlist?.label_color,
        }}
        isPublic={playlist?.is_public}
        owner={
          playlist?.owner_name
            ? {
                name: playlist.owner_name,
                avatar: playlist.owner_avatar_url,
                onPress: () =>
                  router.push({ pathname: '/user/[id]', params: { id: playlist.owner_id } }),
              }
            : undefined
        }
        details={
          playlist && playlist.saves_count > 0
            ? [
                `${formatCount(playlist.saves_count)} ${pluralize(playlist.saves_count, 'сохранение', 'сохранения', 'сохранений')}`,
              ]
            : []
        }
        description={playlist?.description}
        waveSeed={{ playlist_id: id }}
        onEditCover={isOwner && !coverBusy ? pickCover : undefined}
        actions={actions}
        banner={
          playlist && editable && !playlist.is_default && playlist.songs.length > 0 ? (
            <Press style={styles.together} onPress={() => setListeningOpen(true)}>
              <View style={styles.togetherIcon}>
                <Icon name="together" size={14} color={theme.accentSoft} />
              </View>
              <Text style={styles.togetherText}>Слушать вместе</Text>
            </Press>
          ) : null
        }
        onRemove={editable ? removeSong : undefined}
        reorder={
          orderMode
            ? {
                saving: orderSaving,
                onMove: moveSong,
                onSave: saveOrder,
                onCancel: () => {
                  setOrderMode(false);
                  resource.reload();
                },
              }
            : null
        }
      />

      <BottomSheet
        visible={sheet === 'menu'}
        title={playlist?.name ?? 'Плейлист'}
        onClose={() => setSheet(null)}
      >
        {playlist ? (
          <>
            {row('edit', 'Название и описание', openRename, { disabled: !editable })}
            {editable && playlist.songs.length > 1
              ? row('sliders', 'Изменить порядок', openOrder)
              : null}
            {isOwner ? row('lock', 'Доступ', openAccess) : null}
            {isOwner ? row('user-plus', 'Участники', openMembers) : null}
            {isOwner ? row('folder', 'Переместить в папку', openFolderSheet) : null}
            {isOwner
              ? row('image', coverBusy ? 'Загрузка…' : 'Изменить обложку', pickCover, {
                  disabled: coverBusy,
                })
              : null}
            {isOwner && playlist.cover_url ? row('close', 'Убрать обложку', removeCover) : null}
            {isOwner ? row('palette', 'Цвет обложки', () => openColor('cover')) : null}
            {row('pin', 'Цвет метки', () => openColor('label'))}
            {isOwner && !playlist.is_default ? (
              <>
                <View style={sheetStyles.divider} />
                {row('trash', 'Удалить плейлист', confirmDelete, { danger: true })}
              </>
            ) : null}
          </>
        ) : null}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'rename'}
        title="Название и описание"
        onClose={() => setSheet(null)}
      >
        <Text style={styles.label}>Название</Text>
        <TextInput
          value={renameName}
          onChangeText={setRenameName}
          style={sheetStyles.input}
          placeholder="Название"
          placeholderTextColor={theme.muted}
          maxLength={100}
        />
        <Text style={styles.label}>Описание</Text>
        <TextInput
          value={renameDescription}
          onChangeText={setRenameDescription}
          style={[sheetStyles.input, styles.multiline]}
          placeholder="Необязательно"
          placeholderTextColor={theme.muted}
          multiline
          maxLength={500}
        />
        {renameError ? <Text style={sheetStyles.error}>{renameError}</Text> : null}
        <Button
          label="Сохранить"
          busy={renameSaving}
          disabled={!renameName.trim()}
          style={styles.submit}
          onPress={saveRename}
        />
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'comments'}
        title={commentsTotal > 0 ? `Комментарии · ${commentsTotal}` : 'Комментарии'}
        onClose={() => setSheet(null)}
      >
        {commentsCanPost ? (
          <CommentComposer
            value={commentDraft}
            maxLength={1000}
            busy={commentPosting}
            onChange={setCommentDraft}
            onSend={postComment}
          />
        ) : null}
        {commentError ? <Text style={sheetStyles.error}>{commentError}</Text> : null}
        {commentsLoading ? (
          <ActivityIndicator color={theme.accent} style={styles.spinner} />
        ) : comments.length > 0 ? (
          comments.map((comment) => (
            <Comment
              key={comment.id}
              comment={comment}
              onDelete={comment.can_delete ? () => deleteComment(comment.id) : undefined}
            />
          ))
        ) : !commentError ? (
          <Text style={sheetStyles.hint}>
            {commentsCanPost
              ? 'Пока нет комментариев. Будьте первым!'
              : 'Комментарии отключены для этого плейлиста'}
          </Text>
        ) : null}
      </BottomSheet>

      <BottomSheet visible={sheet === 'folder'} title="Папка" onClose={() => setSheet(null)}>
        {folders === null && !folderError ? (
          <ActivityIndicator color={theme.accent} style={styles.spinner} />
        ) : null}
        {[{ id: null, name: 'Без папки' }, ...(folders ?? [])].map((folder) => {
          const selected = (playlist?.folder_id ?? null) === folder.id;
          return (
            <Pressable
              key={folder.id ?? 'none'}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              disabled={folderMoving || folders === null}
              style={[sheetStyles.row, folderMoving && styles.disabled]}
              onPress={() => moveToFolder(folder.id)}
            >
              <Icon name="folder" size={19} color={selected ? theme.accent : theme.muted} />
              <Text style={sheetStyles.rowLabel}>{folder.name}</Text>
              {selected ? <Icon name="check" size={18} color={theme.accent} /> : null}
            </Pressable>
          );
        })}
        {folderError ? <Text style={sheetStyles.error}>{folderError}</Text> : null}
      </BottomSheet>

      <BottomSheet visible={sheet === 'access'} title="Доступ" onClose={() => setSheet(null)}>
        {accessLoading ? (
          <ActivityIndicator color={theme.accent} style={styles.spinner} />
        ) : (
          <>
            {LEVELS.map((option) => {
              const selected = (privacy?.access_level ?? playlist?.access_level) === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={sheetStyles.row}
                  disabled={accessSaving}
                  onPress={() => savePrivacy({ access_level: option.value })}
                >
                  <View style={styles.grow}>
                    <Text style={[styles.optionLabel, selected && { color: theme.accent }]}>
                      {option.label}
                    </Text>
                    <Text style={styles.optionHint}>{option.hint}</Text>
                  </View>
                  {selected ? <Icon name="check" size={18} color={theme.accent} /> : null}
                </Pressable>
              );
            })}
            <View style={sheetStyles.divider} />
            <View style={sheetStyles.row}>
              <View style={styles.grow}>
                <Text style={styles.optionLabel}>Комментарии</Text>
                <Text style={styles.optionHint}>Разрешить комментарии под плейлистом</Text>
              </View>
              <Toggle
                label="Комментарии"
                value={privacy?.allow_comments ?? false}
                disabled={accessSaving || !privacy}
                onChange={(value) => savePrivacy({ allow_comments: value })}
              />
            </View>
            {accessError ? <Text style={sheetStyles.error}>{accessError}</Text> : null}
          </>
        )}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'members'}
        title={members.length > 0 ? `Участники · ${members.length}` : 'Участники'}
        onClose={() => setSheet(null)}
      >
        {membersLoading ? (
          <ActivityIndicator color={theme.accent} style={styles.spinner} />
        ) : (
          <>
            {members.length === 0 && !membersError ? (
              <Text style={styles.optionHint}>Участников пока нет</Text>
            ) : null}
            {members.map((member) => (
              <ListRow
                key={member.id}
                lead={<Avatar url={member.avatar_url} name={member.username} size={42} />}
                title={`${member.username}${me && member.id === me.id ? ' (вы)' : ''}`}
                subtitle={roleLabel(member.role)}
                trail={
                  member.role !== 'owner' && isOwner ? (
                    <Press
                      accessibilityLabel={`Удалить участника ${member.username}`}
                      hitSlop={10}
                      onPress={() => removeMember(member)}
                    >
                      <Icon name="trash" size={18} color={theme.danger} />
                    </Press>
                  ) : null
                }
              />
            ))}
            <View style={sheetStyles.divider} />
            {!invite ? (
              <Button
                label="Создать ссылку-приглашение"
                icon="link"
                busy={inviting}
                onPress={createInvite}
              />
            ) : (
              <>
                <Text selectable style={styles.invite}>
                  {invite.invite_url}
                </Text>
                <Button
                  label={inviteCopied ? 'Скопировано' : 'Скопировать'}
                  icon={inviteCopied ? 'check' : 'copy'}
                  onPress={async () => {
                    await Clipboard.setStringAsync(invite.invite_url);
                    setInviteCopied(true);
                  }}
                />
              </>
            )}
            <Text style={sheetStyles.hint}>
              Ссылка одноразовая и действует 7 дней. Новая ссылка отключает предыдущую.
            </Text>
            {membersError ? <Text style={sheetStyles.error}>{membersError}</Text> : null}
          </>
        )}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'color'}
        title={colorTarget === 'cover' ? 'Цвет обложки' : 'Цвет метки'}
        subtitle={
          colorTarget === 'cover'
            ? 'Виден, пока у плейлиста нет картинки'
            : 'Рамка обложки и подчёркивание названия в медиатеке'
        }
        onClose={() => setSheet(null)}
      >
        <View style={styles.swatches}>
          {[null, ...COLORS].map((color) => {
            const current = colorTarget === 'cover' ? playlist?.cover_color : playlist?.label_color;
            const selected = (current?.toLowerCase() ?? null) === color;
            return (
              <Press
                key={color ?? 'none'}
                accessibilityLabel={color ? `Цвет ${color}` : 'Без цвета'}
                accessibilityState={{ selected }}
                disabled={colorSaving}
                style={[
                  styles.swatch,
                  { backgroundColor: color ?? theme.hover },
                  selected && styles.swatchSelected,
                ]}
                onPress={() => saveColor(color)}
              >
                {selected || !color ? (
                  <Icon
                    name={selected ? 'check' : 'block'}
                    size={19}
                    color={color ? '#ffffff' : theme.muted}
                  />
                ) : null}
              </Press>
            );
          })}
        </View>
        {colorError ? <Text style={sheetStyles.error}>{colorError}</Text> : null}
      </BottomSheet>

      {playlist ? (
        <ListeningRoom
          visible={listeningOpen}
          playlist={playlist}
          onClose={() => setListeningOpen(false)}
        />
      ) : null}

      <BottomSheet visible={sheet === 'info'} title="Информация" onClose={() => setSheet(null)}>
        {playlist
          ? [
              ['Название', playlist.name],
              ['Владелец', playlist.owner_name || '—'],
              ['Дата создания', formatDate(playlist.created_at) || '—'],
              ['Треков', playlist.songs.length],
              ['Участников', playlist.member_count + 1],
              ['Доступ', LEVELS.find((l) => l.value === playlist.access_level)?.label ?? '—'],
            ].map(([label, value]) => (
              <View key={label} style={styles.fact}>
                <Text style={styles.factLabel}>{label}</Text>
                <Text style={styles.factValue} numberOfLines={2}>
                  {value}
                </Text>
              </View>
            ))
          : null}
      </BottomSheet>
    </>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    together: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: withAlpha(t.accent, 0.34),
      backgroundColor: withAlpha(t.accent, 0.1),
    },
    togetherIcon: {
      width: 25,
      height: 25,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.hoverStrong,
    },
    togetherText: { color: t.accentSoft, fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
    disabled: { opacity: 0.4 },
    grow: { flex: 1, minWidth: 0 },
    label: { color: t.muted, fontSize: 12.5, fontWeight: '700', marginTop: 10, marginBottom: 7 },
    multiline: { minHeight: 96, textAlignVertical: 'top' },
    submit: { marginTop: 16 },
    spinner: { marginVertical: 24 },
    optionLabel: { color: t.text, fontSize: 14, lineHeight: 19, fontWeight: '800' },
    optionHint: { color: t.muted, fontSize: 12.5, lineHeight: 17, marginTop: 1 },
    invite: {
      color: t.text,
      fontSize: 13,
      lineHeight: 19,
      padding: 12,
      marginVertical: 10,
      borderRadius: 11,
      backgroundColor: t.hover,
    },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 8 },
    swatch: {
      width: 46,
      height: 46,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchSelected: { borderWidth: 2, borderColor: t.text },
    fact: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 16,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    factLabel: { color: t.muted, fontSize: 13 },
    factValue: { flexShrink: 1, color: t.text, fontSize: 13.5, fontWeight: '700', textAlign: 'right' },
  });
