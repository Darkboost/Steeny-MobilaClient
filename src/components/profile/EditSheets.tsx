import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import { profileLinkLabel, resolveLinkKind } from '@/components/profile/ProfileLink';
import { Chips } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Field from '@/components/ui/Field';
import Icon, { BrandIcon } from '@/components/ui/Icon';
import ListRow from '@/components/ui/ListRow';
import Press from '@/components/ui/Press';
import Tabs from '@/components/ui/Tabs';
import { Text } from '@/components/ui/Text';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { useTheme, useThemedStyles, type Theme } from '@/theme';
import type { FavoriteSong, ProfileCardWithKinds, ProfileLink, UserStats } from '@/types';
import { errorText } from '@/utils/errors';
import { pickImageForm } from '@/utils/upload';
import { absoluteUrl } from '@/utils/url';

interface SheetProps {
  onClose: () => void;
  /** The page behind must be read again. */
  onSaved: () => void;
}

/** Runs one request at a time and keeps its error text for the sheet. */
function useSave({ onClose, onSaved }: SheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** `action` returns false when there was nothing to save. */
  const save = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      if ((await action()) === false) return;
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e, failure));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, save };
}

/* ---------- avatar and banner ---------- */

export function PictureSheet({ kind, ...props }: SheetProps & { kind: 'avatar' | 'banner' }) {
  const theme = useTheme();
  const sheet = useSheetStyles();
  const styles = useThemedStyles(createStyles);
  const user = useAuthStore((s) => s.user);
  const patchUser = useAuthStore((s) => s.patchUser);
  const { busy, error, save } = useSave(props);
  const avatar = kind === 'avatar';
  const uri = absoluteUrl(avatar ? user?.avatar_url : user?.banner_url);

  const upload = async () => {
    const form = await pickImageForm({ aspect: avatar ? [1, 1] : [10, 3], name: `${kind}.jpg` });
    if (!form) return false;
    const res = avatar ? await apiService.uploadAvatar(form) : await apiService.uploadBanner(form);
    const data = res.data as { avatar_url?: string; banner_url?: string };
    patchUser(avatar ? { avatar_url: data.avatar_url ?? null } : { banner_url: data.banner_url ?? null });
    return true;
  };

  const remove = async () => {
    await (avatar ? apiService.deleteAvatar() : apiService.deleteBanner());
    patchUser(avatar ? { avatar_url: null } : { banner_url: null });
  };

  return (
    <BottomSheet visible title={avatar ? 'Аватар' : 'Баннер'} onClose={props.onClose}>
      <View style={[styles.picture, avatar ? styles.avatar : styles.banner]}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <Icon name={avatar ? 'user' : 'image'} size={32} color={theme.muted} />
        )}
      </View>
      <Text style={[sheet.hint, styles.centered]}>
        Сервер обрежет изображение до {avatar ? '256×256' : '1600×480'}
      </Text>
      {error ? <Text style={sheet.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button
          label="Выбрать изображение"
          icon="image"
          busy={busy}
          onPress={() => save(upload, 'Не удалось загрузить изображение')}
        />
        {uri ? (
          <Button
            label="Удалить"
            icon="trash"
            kind="danger"
            disabled={busy}
            onPress={() => save(remove, 'Не удалось удалить изображение')}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

/* ---------- bio and links: both live in the profile card ---------- */

export function BioSheet({ card, ...props }: SheetProps & { card: ProfileCardWithKinds }) {
  const sheet = useSheetStyles();
  const styles = useThemedStyles(createStyles);
  const { busy, error, save } = useSave(props);
  const [bio, setBio] = useState(card.bio ?? '');
  return (
    <BottomSheet visible title="Описание" onClose={props.onClose}>
      <Field
        value={bio}
        onChangeText={setBio}
        placeholder="Расскажите о себе"
        maxLength={card.max_bio_length}
        multiline
        hint={`${bio.length} / ${card.max_bio_length}`}
      />
      {error ? <Text style={sheet.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button
          label="Сохранить"
          busy={busy}
          onPress={() =>
            save(() => apiService.updateProfileCard({ bio }), 'Не удалось сохранить описание')
          }
        />
      </View>
    </BottomSheet>
  );
}

const EMPTY_LINK = { index: null as number | null, kind: 'custom', label: '', value: '' };

export function LinksSheet({ card, ...props }: SheetProps & { card: ProfileCardWithKinds }) {
  const theme = useTheme();
  const sheet = useSheetStyles();
  const styles = useThemedStyles(createStyles);
  const { busy, error, setError, save } = useSave(props);
  const [links, setLinks] = useState<ProfileLink[]>(card.links ?? []);
  const [form, setForm] = useState(EMPTY_LINK);
  const full = form.index === null && links.length >= card.max_links;

  const commit = () => {
    const value = form.value.trim();
    if (!value) return setError('Введите ссылку или имя');
    const known = card.kinds.find((item) => item.kind === form.kind);
    const label = form.label.trim() || (form.kind !== 'custom' ? (known?.label ?? '') : '');
    const looksLikeUrl = /^[a-z][a-z0-9+.-]*:/i.test(value) || value.includes('.');
    if (!looksLikeUrl && form.kind === 'custom') return setError('Укажите полную ссылку');
    if (!looksLikeUrl && !label) return setError('Добавьте подпись или полную ссылку');
    const entry: ProfileLink = { kind: form.kind, label, value, url: '', copy: Boolean(known?.copy) };
    setLinks((prev) =>
      form.index === null ? [...prev, entry] : prev.map((item, i) => (i === form.index ? entry : item)),
    );
    setForm(EMPTY_LINK);
    return setError(null);
  };

  const move = (index: number, step: -1 | 1) =>
    setLinks((prev) => {
      const next = [...prev];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });

  return (
    <BottomSheet
      visible
      title="Ссылки"
      subtitle={`${links.length} из ${card.max_links}. Нажмите на ссылку, чтобы изменить её`}
      onClose={props.onClose}
    >
      {links.map((link, index) => (
        <ListRow
          key={`${link.kind}-${link.value}-${index}`}
          lead={<BrandIcon kind={resolveLinkKind(link)} size={22} color={theme.text} />}
          title={profileLinkLabel(link)}
          subtitle={link.value}
          onPress={() =>
            setForm({ index, kind: link.kind || 'custom', label: link.label ?? '', value: link.value })
          }
          trail={
            <View style={styles.linkActions}>
              <Press
                accessibilityLabel="Выше"
                disabled={index === 0}
                style={styles.linkAction}
                onPress={() => move(index, -1)}
              >
                <Icon name="chevron-up" size={17} color={theme.muted} />
              </Press>
              <Press
                accessibilityLabel="Ниже"
                disabled={index === links.length - 1}
                style={styles.linkAction}
                onPress={() => move(index, 1)}
              >
                <Icon name="chevron-down" size={17} color={theme.muted} />
              </Press>
              <Press
                accessibilityLabel={`Удалить ${profileLinkLabel(link)}`}
                style={styles.linkAction}
                onPress={() => {
                  setLinks((prev) => prev.filter((_, i) => i !== index));
                  setForm(EMPTY_LINK);
                }}
              >
                <Icon name="trash" size={16} color={theme.danger} />
              </Press>
            </View>
          }
        />
      ))}

      {full ? null : (
        <View style={styles.form}>
          <Chips
            options={card.kinds.map(({ kind, label }) => ({ id: kind, label }))}
            selected={[form.kind]}
            onPress={(kind) => setForm((prev) => ({ ...prev, kind }))}
          />
          <View style={styles.fields}>
            <Field
              value={form.value}
              onChangeText={(value) => setForm((prev) => ({ ...prev, value }))}
              placeholder={form.kind === 'discord' ? 'Имя в Discord' : 'https://…'}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Field
              value={form.label}
              onChangeText={(label) => setForm((prev) => ({ ...prev, label }))}
              placeholder="Подпись (необязательно)"
              maxLength={40}
            />
          </View>
          <View style={styles.formActions}>
            <Button
              label={form.index === null ? 'Добавить' : 'Изменить'}
              kind="soft"
              size="small"
              disabled={!form.value.trim()}
              onPress={commit}
            />
            {form.index !== null ? (
              <Button label="Отмена" kind="soft" size="small" onPress={() => setForm(EMPTY_LINK)} />
            ) : null}
          </View>
        </View>
      )}

      {error ? <Text style={sheet.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button
          label="Сохранить"
          busy={busy}
          onPress={() =>
            save(() => apiService.updateProfileCard({ links }), 'Не удалось сохранить ссылки')
          }
        />
      </View>
    </BottomSheet>
  );
}

/* ---------- favourite track ---------- */

export function FavoriteSheet(props: SheetProps) {
  const theme = useTheme();
  const sheet = useSheetStyles();
  const styles = useThemedStyles(createStyles);
  const { busy, error, save } = useSave(props);
  const [picked, setPicked] = useState<{ mode: 'auto' | 'manual'; song: number | null } | null>(null);
  const resource = useResource<{ stats: UserStats; songs: FavoriteSong[] }>(
    () =>
      Promise.all([apiService.stats(), apiService.favorites()]).then(([stats, songs]) => ({
        stats: stats.data,
        songs: songs.data,
      })),
    [],
    { errorMessage: 'Не удалось загрузить любимые треки' },
  );
  const { data } = resource;
  const mode = picked?.mode ?? data?.stats.favorite_track_mode ?? 'auto';
  const song = picked
    ? picked.song
    : (data?.stats.favorite_song_id ?? data?.stats.favorite_track?.id ?? null);

  return (
    <BottomSheet visible title="Любимый трек" onClose={props.onClose}>
      <Tabs
        look="segments"
        value={mode}
        onChange={(next) => setPicked({ mode: next, song })}
        items={[
          { key: 'auto', label: 'Автоматически' },
          { key: 'manual', label: 'Выбрать' },
        ]}
      />
      {mode === 'auto' ? (
        <Text style={sheet.hint}>В профиле будет трек, который вы слушали чаще всего.</Text>
      ) : resource.loading ? (
        <ActivityIndicator color={theme.accent} style={styles.spinner} />
      ) : !data?.songs.length ? (
        <Text style={sheet.hint}>{resource.error ?? 'Сначала добавьте треки в любимые.'}</Text>
      ) : (
        <View style={styles.songs}>
          {data.songs.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: item.id === song }}
              style={[styles.song, item.id === song && styles.songPicked]}
              onPress={() => setPicked({ mode: 'manual', song: item.id })}
            >
              <Cover url={item.cover_url} size={42} radius={8} />
              <View style={styles.songText}>
                <Text style={styles.songTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.songArtist} numberOfLines={1}>
                  {item.artist}
                </Text>
              </View>
              {item.id === song ? <Icon name="check" size={18} color={theme.accent} /> : null}
            </Pressable>
          ))}
        </View>
      )}
      {error ? <Text style={sheet.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button
          label="Сохранить"
          busy={busy}
          disabled={!data || (mode === 'manual' && !song)}
          onPress={() =>
            save(
              () => apiService.setFavoriteTrack(mode === 'manual' ? { mode, song_id: song } : { mode }),
              'Не удалось сохранить любимый трек',
            )
          }
        />
      </View>
    </BottomSheet>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    picture: {
      alignSelf: 'center',
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 8,
      backgroundColor: t.hover,
    },
    avatar: { width: 128, height: 128, borderRadius: 64 },
    banner: { width: '100%', aspectRatio: 10 / 3, borderRadius: 14 },
    centered: { textAlign: 'center' },
    actions: { gap: 8, marginTop: 14 },
    linkActions: { flexDirection: 'row' },
    linkAction: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
    form: { marginTop: 12 },
    fields: { marginTop: 12 },
    formActions: { flexDirection: 'row', gap: 8 },
    spinner: { marginVertical: 24 },
    songs: { gap: 4, marginTop: 12 },
    song: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 7, borderRadius: 11 },
    songPicked: { backgroundColor: t.hover },
    songText: { flex: 1, minWidth: 0 },
    songTitle: { color: t.text, fontSize: 13.5, lineHeight: 19, fontWeight: '800' },
    songArtist: { color: t.muted, fontSize: 12, lineHeight: 17 },
  });
