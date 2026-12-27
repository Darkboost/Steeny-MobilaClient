import { Image, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import ProfileLink from '@/components/profile/ProfileLink';
import Avatar from '@/components/ui/Avatar';
import BlurredCover from '@/components/ui/BlurredCover';
import Cover from '@/components/ui/Cover';
import Icon, { type IconName } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { MEDIA_INK, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { ProfileCustomization, UserProfile } from '@/types';
import { formatDate, formatRelative } from '@/utils/format';
import { profileBlock } from '@/utils/profileTheme';
import { absoluteUrl } from '@/utils/url';

interface Props {
  profile: UserProfile;
  design: ProfileCustomization;
  /** Present on the own page: the pictures and the favourite become buttons. */
  onEditBanner?: () => void;
  onEditAvatar?: () => void;
  onEditFavorite?: () => void;
  onPlayFavorite: () => void;
}

const hours = (seconds?: number | null) => {
  const total = Math.max(0, Math.floor(seconds ?? 0));
  return total >= 3600 ? `${Math.floor(total / 3600)} ч` : `${Math.floor(total / 60)} мин`;
};

/** Banner, avatar, name, bio, links, favourite track and statistics. */
export default function ProfileCard({
  profile,
  design,
  onEditBanner,
  onEditAvatar,
  onEditFavorite,
  onPlayFavorite,
}: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { layout } = design;
  const { visibility, stats } = profile;
  const scale = Math.max(0.85, Math.min(1.45, layout.font_size / 14));
  const bannerHeight = Math.min(layout.banner_height || 200, 320);
  const banner = absoluteUrl(profile.banner_url);
  const favorite = visibility.favorite_track ? stats?.favorite_track : null;
  const links = (profile.links ?? []).filter((link) => link.url || link.value);
  const bio = profile.bio || profile.about;

  const facts: { icon: IconName; value?: string; label: string }[] = [];
  if (visibility.stats && stats) {
    facts.push(
      {
        icon: 'headphones',
        value: (stats.tracks_listened ?? 0).toLocaleString('ru-RU'),
        label: 'прослушано треков',
      },
      { icon: 'clock', value: hours(stats.app_seconds), label: 'в приложении' },
      { icon: 'note', value: hours(stats.listening_seconds), label: 'музыки' },
    );
  }
  if (visibility.registered_at && profile.registered_at) {
    facts.push({ icon: 'calendar', label: `В Steeny с ${formatDate(profile.registered_at)}` });
  }

  return (
    <View style={[styles.card, profileBlock(design)]}>
      {banner || onEditBanner ? (
        <Press
          scale={1}
          accessibilityLabel="Изменить баннер"
          style={[styles.banner, { height: banner ? bannerHeight : 120 }]}
          onPress={onEditBanner}
        >
          {banner ? (
            <Image source={{ uri: banner }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : null}
          {onEditBanner ? (
            <View style={styles.edit}>
              <Icon name="camera" size={16} color={MEDIA_INK} />
            </View>
          ) : null}
        </Press>
      ) : (
        <View style={styles.noBanner} />
      )}
      {visibility.uid ? (
        <View style={styles.uid}>
          <Icon name="hash" size={12} color={theme.accent} />
          <Text style={styles.uidText}>UID #{profile.id}</Text>
        </View>
      ) : null}

      <View style={[styles.body, { gap: layout.gap }]}>
        <Press accessibilityLabel="Изменить аватар" style={styles.avatar} onPress={onEditAvatar}>
          <Avatar url={profile.avatar_url} name={profile.username} size={layout.avatar_size} />
          {onEditAvatar ? (
            <View style={[styles.edit, styles.avatarEdit]}>
              <Icon name="camera" size={15} color={MEDIA_INK} />
            </View>
          ) : null}
        </Press>

        <View style={styles.identity}>
          <View style={styles.nameRow}>
            <Text
              accessibilityRole="header"
              style={[styles.name, { fontSize: 26 * scale, lineHeight: 33 * scale }]}
            >
              {profile.username}
            </Text>
            {profile.is_plus ? <Text style={styles.mark}>PLUS</Text> : null}
            {profile.is_staff ? <Text style={styles.mark}>STAFF</Text> : null}
          </View>
          {profile.handle ? (
            <Press
              accessibilityLabel={`Скопировать @${profile.handle}`}
              hitSlop={8}
              onPress={() => Clipboard.setStringAsync(`@${profile.handle}`)}
            >
              <Text style={styles.handle}>
                <Text style={{ color: theme.accent }}>@</Text>
                {profile.handle}
              </Text>
            </Press>
          ) : null}
          {profile.presence ? (
            <View style={styles.presence}>
              <View
                style={[
                  styles.dot,
                  { backgroundColor: profile.presence.is_online ? theme.success : theme.muted },
                ]}
              />
              <Text style={styles.presenceText}>
                {profile.presence.is_online
                  ? 'В сети'
                  : profile.presence.last_seen_at
                    ? `В сети ${formatRelative(profile.presence.last_seen_at)}`
                    : 'Не в сети'}
              </Text>
            </View>
          ) : null}
        </View>

        {profile.now_playing ? (
          <View style={styles.playing}>
            <Icon name="headphones" size={15} color={theme.accent} />
            <Text style={styles.playingText} numberOfLines={1}>
              {[profile.now_playing.title, profile.now_playing.artist].filter(Boolean).join(' — ')}
            </Text>
          </View>
        ) : null}

        {bio ? (
          <Text style={[styles.bio, { fontSize: 15 * scale, lineHeight: 24 * scale }]}>{bio}</Text>
        ) : null}

        {links.length > 0 ? (
          <View style={styles.links}>
            {links.map((link, index) => (
              <ProfileLink key={`${link.kind}-${link.value}-${index}`} link={link} />
            ))}
          </View>
        ) : null}

        {favorite ? (
          <View style={styles.favorite}>
            <BlurredCover url={favorite.cover_url} opacity={0.34} />
            <Press
              scale={0.98}
              accessibilityLabel={`Любимый трек: ${favorite.title}, ${favorite.artist}`}
              style={styles.favoriteMain}
              onPress={onPlayFavorite}
            >
              <Cover url={favorite.cover_url} size={58} radius={10} />
              <View style={styles.favoriteText}>
                <Text style={styles.kicker}>Любимый трек</Text>
                <Text style={styles.favoriteTitle} numberOfLines={1}>
                  {favorite.title}
                </Text>
                <Text style={styles.favoriteArtist} numberOfLines={1}>
                  {favorite.artist}
                </Text>
              </View>
            </Press>
            {onEditFavorite ? (
              <Press
                accessibilityLabel="Выбрать любимый трек"
                style={styles.favoriteEdit}
                onPress={onEditFavorite}
              >
                <Icon name="edit" size={16} color={theme.muted} />
              </Press>
            ) : null}
          </View>
        ) : null}

        {facts.length > 0 ? (
          <View style={styles.facts}>
            {facts.map(({ icon, value, label }) => (
              <View key={icon} style={styles.fact}>
                <Icon name={icon} size={14} color={withAlpha(theme.text, 0.8)} />
                {value ? <Text style={styles.factValue}>{value}</Text> : null}
                <Text style={styles.factLabel}>{label}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {profile.is_private ? (
          <Text style={styles.hidden}>Профиль скрыт настройками приватности</Text>
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    card: { overflow: 'hidden', borderWidth: 1 },
    banner: { overflow: 'hidden', backgroundColor: withAlpha(t.accent, 0.14) },
    noBanner: { height: 44 },
    edit: {
      position: 'absolute',
      right: 12,
      bottom: 12,
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0, 0, 0, 0.58)',
    },
    uid: {
      position: 'absolute',
      top: 12,
      right: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.14)',
      backgroundColor: 'rgba(8, 8, 10, 0.62)',
      pointerEvents: 'none',
    },
    uidText: { color: '#ffffff', fontSize: 11.5, lineHeight: 14, fontWeight: '800', letterSpacing: 0.4 },
    body: { alignItems: 'center', paddingHorizontal: 22, paddingTop: 22, paddingBottom: 30 },
    avatar: { alignSelf: 'center' },
    avatarEdit: { right: -2, bottom: -2, width: 32, height: 32 },
    identity: { alignItems: 'center', gap: 4, maxWidth: '100%' },
    nameRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    name: { color: t.text, fontWeight: '800', textAlign: 'center' },
    mark: {
      overflow: 'hidden',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      color: t.onAccent,
      backgroundColor: t.accent,
      fontSize: 10,
      lineHeight: 14,
      fontWeight: '900',
      letterSpacing: 0.5,
    },
    handle: { color: t.muted, fontSize: 14, lineHeight: 20, fontWeight: '700' },
    presence: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    dot: { width: 7, height: 7, borderRadius: 4 },
    presenceText: { color: t.muted, fontSize: 12, lineHeight: 17, fontWeight: '700' },
    playing: {
      maxWidth: '100%',
      minHeight: 34,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 13,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: withAlpha(t.accent, 0.4),
      backgroundColor: withAlpha(t.accent, 0.12),
    },
    playingText: { flexShrink: 1, color: t.text, fontSize: 12.5, fontWeight: '800' },
    bio: { color: withAlpha(t.text, 0.86), fontWeight: '600', textAlign: 'center' },
    links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4 },
    favorite: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      overflow: 'hidden',
      paddingRight: 8,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: withAlpha(t.root, 0.5),
    },
    favoriteMain: {
      flex: 1,
      minWidth: 0,
      minHeight: 90,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingLeft: 13,
    },
    favoriteText: { flex: 1, minWidth: 0 },
    kicker: {
      color: t.accentSoft,
      fontSize: 10,
      lineHeight: 14,
      fontWeight: '900',
      letterSpacing: 0.8,
      textTransform: 'uppercase',
    },
    favoriteTitle: { color: t.text, fontSize: 14.5, lineHeight: 20, fontWeight: '800' },
    favoriteArtist: { color: t.textSoft, fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
    favoriteEdit: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
    facts: { alignItems: 'center', gap: 8 },
    fact: {
      minHeight: 28,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: withAlpha(t.text, 0.07),
      backgroundColor: withAlpha(t.text, 0.05),
    },
    factValue: { color: t.text, fontSize: 12.5, lineHeight: 16, fontWeight: '800' },
    factLabel: { color: t.muted, fontSize: 12, lineHeight: 16, fontWeight: '700' },
    hidden: { color: t.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  });
