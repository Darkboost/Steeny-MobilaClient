import { useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import ScreenState from '@/components/ScreenState';
import UserComments from '@/components/UserComments';
import { BioSheet, FavoriteSheet, LinksSheet, PictureSheet } from '@/components/profile/EditSheets';
import ProfileCard from '@/components/profile/ProfileCard';
import Shell, { useShellInset } from '@/components/shell/Shell';
import Badge from '@/components/ui/Badge';
import BlurredCover from '@/components/ui/BlurredCover';
import Cover from '@/components/ui/Cover';
import Gradient from '@/components/ui/Gradient';
import Icon, { type IconName } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useRefresh } from '@/hooks/useRefresh';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { toPlayable, usePlayerStore } from '@/store/playerStore';
import { MEDIA_INK, ThemeColorsProvider, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { ProfileCardWithKinds, UserProfile } from '@/types';
import { showAlert } from '@/utils/dialog';
import { pluralize } from '@/utils/format';
import { normalizeProfileCustomization, profileBlock, profileColors } from '@/utils/profileTheme';
import { absoluteUrl } from '@/utils/url';

type Dialog = 'menu' | 'avatar' | 'banner' | 'bio' | 'links' | 'favorite';

interface Props {
  userId: number;
}

/** A listener's page in the colours its owner picked; the own page is editable. */
export default function ProfilePage({ userId }: Props) {
  const theme = useTheme();
  const sheet = useSheetStyles();
  const inset = useShellInset();
  const me = useAuthStore((s) => s.user);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const own = userId === me?.id;

  const resource = useResource<UserProfile>(
    () =>
      Number.isFinite(userId)
        ? apiService.userProfile(userId).then((r) => r.data)
        : Promise.reject(new Error('bad id')),
    [userId],
    { errorMessage: 'Профиль недоступен' },
  );
  const card = useResource<ProfileCardWithKinds | null>(
    () => (own ? apiService.profileCard().then((r) => r.data) : Promise.resolve(null)),
    [own],
  );

  const [dialog, setDialog] = useState<Dialog | null>(null);
  const scroll = useRef<ScrollView | null>(null);
  const commentsY = useRef(0);

  // The own pictures come from the session: they change there first.
  const profile = resource.data
    ? own && me
      ? { ...resource.data, avatar_url: me.avatar_url, banner_url: me.banner_url }
      : resource.data
    : null;
  const design = useMemo(
    () => normalizeProfileCustomization(resource.data?.customization),
    [resource.data?.customization],
  );
  const colors = useMemo(() => profileColors(design), [design]);
  const look = profileBlock(design);

  const reload = () => Promise.all([resource.reload(), card.reload()]);
  const refresh = useRefresh(reload);
  const close = () => setDialog(null);
  const saved = () => {
    reload().catch(() => {});
  };
  const openCard = (kind: 'bio' | 'links') => {
    if (card.data) setDialog(kind);
    else showAlert('Описание ещё не загрузилось', 'Обновите страницу и попробуйте ещё раз.');
  };

  const menu: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'edit', label: 'Описание', onPress: () => openCard('bio') },
    { icon: 'link', label: 'Ссылки', onPress: () => openCard('links') },
    { icon: 'heart', label: 'Любимый трек', onPress: () => setDialog('favorite') },
    { icon: 'camera', label: 'Аватар', onPress: () => setDialog('avatar') },
    { icon: 'image', label: 'Баннер', onPress: () => setDialog('banner') },
    {
      icon: 'palette',
      label: 'Цвета и блоки',
      onPress: () => {
        close();
        router.push('/settings/profile-design');
      },
    },
  ];

  const favorite = profile?.stats?.favorite_track;
  const playFavorite = () => {
    if (favorite) setQueue([toPlayable(favorite)]);
  };

  return (
    <Shell refresh={refresh}>
      <ThemeColorsProvider colors={colors}>
        <Backdrop
          picture={design.background_url}
          fallback={profile?.banner_url || profile?.avatar_url}
        />
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: inset }}
          keyboardShouldPersistTaps="handled"
          refreshControl={refresh.control}
        >
          <TopPills
            own={own}
            comments={design.elements.comments ? (profile?.comments?.total ?? 0) : null}
            onEdit={() => setDialog('menu')}
            onComments={() => scroll.current?.scrollTo({ y: commentsY.current, animated: true })}
          />
          <ScreenState
            loading={resource.loading && !profile}
            error={profile ? null : resource.error}
            onRetry={reload}
          >
            {profile ? (
              <>
                <ProfileCard
                  profile={profile}
                  design={design}
                  onEditAvatar={own ? () => setDialog('avatar') : undefined}
                  onEditBanner={own ? () => setDialog('banner') : undefined}
                  onEditFavorite={own ? () => setDialog('favorite') : undefined}
                  onPlayFavorite={playFavorite}
                />
                {profile.visibility.playlists && profile.playlists.length > 0 ? (
                  <Playlists profile={profile} look={look} />
                ) : null}
                {!profile.is_private && profile.visibility.comments ? (
                  <Section
                    look={look}
                    onLayout={(y) => {
                      commentsY.current = y;
                    }}
                  >
                    <UserComments userId={userId} />
                  </Section>
                ) : null}
              </>
            ) : null}
          </ScreenState>
        </ScrollView>
      </ThemeColorsProvider>

      <BottomSheet visible={dialog === 'menu'} title="Изменить профиль" onClose={close}>
        {menu.map(({ icon, label, onPress }) => (
          <Pressable key={label} accessibilityRole="button" style={sheet.row} onPress={onPress}>
            <Icon name={icon} size={19} color={theme.muted} />
            <Text style={sheet.rowLabel}>{label}</Text>
          </Pressable>
        ))}
      </BottomSheet>
      {dialog === 'avatar' || dialog === 'banner' ? (
        <PictureSheet kind={dialog} onClose={close} onSaved={saved} />
      ) : null}
      {dialog === 'bio' && card.data ? (
        <BioSheet card={card.data} onClose={close} onSaved={saved} />
      ) : null}
      {dialog === 'links' && card.data ? (
        <LinksSheet card={card.data} onClose={close} onSaved={saved} />
      ) : null}
      {dialog === 'favorite' ? <FavoriteSheet onClose={close} onSaved={saved} /> : null}
    </Shell>
  );
}

/** The owner's background picture, or a wash of the banner's colours. */
function Backdrop({ picture, fallback }: { picture: string | null; fallback?: string | null }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const uri = absoluteUrl(picture);
  return (
    <View style={styles.backdrop}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <BlurredCover url={fallback} opacity={0.3} />
      )}
      <Gradient
        stops={[
          [0, theme.background, uri ? 0.3 : 0.5],
          [1, theme.background, uri ? 0.5 : 0.86],
        ]}
      />
    </View>
  );
}

interface PillsProps {
  own: boolean;
  /** `null` hides the button together with the wall. */
  comments: number | null;
  onEdit: () => void;
  onComments: () => void;
}

function TopPills({ own, comments, onEdit, onComments }: PillsProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.pills}>
      {own ? (
        <Press accessibilityLabel="Изменить профиль" style={styles.pill} onPress={onEdit}>
          <Icon name="edit" size={17} color={MEDIA_INK} />
        </Press>
      ) : null}
      {comments !== null ? (
        <Press accessibilityLabel={`Комментарии: ${comments}`} style={styles.pill} onPress={onComments}>
          <Icon name="comment" size={17} color={MEDIA_INK} />
          <Badge count={comments} style={styles.badge} />
        </Press>
      ) : null}
      {own ? (
        <Press accessibilityLabel="Настройки" style={styles.pill} onPress={() => router.push('/settings')}>
          <Icon name="gear" size={17} color={MEDIA_INK} />
        </Press>
      ) : null}
    </View>
  );
}

type Look = ReturnType<typeof profileBlock>;

function Section({
  look,
  onLayout,
  children,
}: {
  look: Look;
  onLayout?: (y: number) => void;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View
      style={[styles.section, look]}
      onLayout={(event) => onLayout?.(event.nativeEvent.layout.y)}
    >
      {children}
    </View>
  );
}

function Playlists({ profile, look }: { profile: UserProfile; look: Look }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Section look={look}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        Публичные плейлисты
      </Text>
      <View style={styles.grid}>
        {profile.playlists.map((playlist) => (
          <Press
            key={playlist.id}
            scale={0.98}
            accessibilityLabel={playlist.name}
            style={styles.playlist}
            onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: playlist.id } })}
          >
            <Cover url={playlist.cover_url} radius={9} icon="playlist" />
            <Text style={styles.playlistName} numberOfLines={1}>
              {playlist.name}
            </Text>
            <Text style={styles.playlistCount}>
              {playlist.song_count} {pluralize(playlist.song_count, 'трек', 'трека', 'треков')}
            </Text>
          </Press>
        ))}
      </View>
    </Section>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFill, backgroundColor: t.background, pointerEvents: 'none' },
    pills: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingVertical: 14, paddingHorizontal: 6 },
    pill: {
      minWidth: 42,
      height: 38,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.12)',
      backgroundColor: 'rgba(10, 10, 12, 0.6)',
    },
    badge: { position: 'absolute', top: -5, right: -5 },
    section: {
      marginTop: 18,
      paddingHorizontal: 18,
      paddingVertical: 20,
      borderWidth: 1,
    },
    sectionTitle: { color: t.text, fontSize: 15, lineHeight: 20, fontWeight: '800', marginBottom: 14 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    playlist: {
      flexBasis: '45%',
      flexGrow: 1,
      maxWidth: '48.2%',
      padding: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: withAlpha(t.text, 0.067),
      backgroundColor: withAlpha(t.text, 0.04),
    },
    playlistName: { color: t.text, fontSize: 13, lineHeight: 18, fontWeight: '800', marginTop: 8 },
    playlistCount: { color: t.muted, fontSize: 11.5, lineHeight: 16, fontWeight: '600' },
  });
