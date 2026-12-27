import { StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { BrandIcon } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { useTheme } from '@/theme';
import { showAlert } from '@/utils/dialog';

export interface ProfileLinkLike {
  kind: string;
  label?: string;
  value?: string;
  url?: string;
  copy?: boolean;
}

const KINDS: Record<string, string> = {
  telegram: 'Telegram',
  discord: 'Discord',
  steam: 'Steam',
  vk: 'VK',
  youtube: 'YouTube',
  soundcloud: 'SoundCloud',
  spotify: 'Spotify',
  github: 'GitHub',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  twitter: 'X',
  twitch: 'Twitch',
};

// The backend flags services by `kind`, but a pasted invite or profile URL
// often lands in the generic bucket — recognise those by host instead.
const HOSTS: [RegExp, string][] = [
  [/(^|\.)(t\.me|telegram\.me|telegram\.dog)$/i, 'telegram'],
  [/(^|\.)(discord\.gg|discord\.com|discordapp\.com)$/i, 'discord'],
  [/(^|\.)(steamcommunity\.com|steampowered\.com)$/i, 'steam'],
  [/(^|\.)(vk\.com|vk\.ru)$/i, 'vk'],
  [/(^|\.)(youtube\.com|youtu\.be)$/i, 'youtube'],
  [/(^|\.)soundcloud\.com$/i, 'soundcloud'],
  [/(^|\.)spotify\.com$/i, 'spotify'],
  [/(^|\.)github\.com$/i, 'github'],
  [/(^|\.)instagram\.com$/i, 'instagram'],
  [/(^|\.)tiktok\.com$/i, 'tiktok'],
  [/(^|\.)(x\.com|twitter\.com)$/i, 'twitter'],
  [/(^|\.)twitch\.tv$/i, 'twitch'],
];

const hostOf = (value?: string) => {
  if (!value) return '';
  const match = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/]+@)?([^/:?#]+)/i.exec(value.trim());
  return (match?.[1] || '').toLowerCase().replace(/^www\./, '');
};

export const resolveLinkKind = (link: ProfileLinkLike) => {
  if (link.kind && link.kind !== 'custom' && KINDS[link.kind]) return link.kind;
  const host = hostOf(link.url || link.value);
  const hit = HOSTS.find(([pattern]) => pattern.test(host));
  return hit ? hit[1] : link.kind || 'custom';
};

export const profileLinkLabel = (link: ProfileLinkLike) => {
  const kind = resolveLinkKind(link);
  return (
    link.label?.trim() ||
    KINDS[kind] ||
    hostOf(link.url || link.value) ||
    'Ссылка'
  );
};

/** Link on a profile: the service's mark alone, as on the site. */
export default function ProfileLink({ link }: { link: ProfileLinkLike }) {
  const theme = useTheme();
  const label = profileLinkLabel(link);

  const open = async () => {
    if (link.url) {
      Linking.openURL(link.url).catch(() => {});
    } else if (link.value) {
      await Clipboard.setStringAsync(link.value);
      showAlert(label, `«${link.value}» скопировано`);
    }
  };

  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={link.url ? label : `${label}: скопировать ${link.value ?? ''}`}
      style={styles.link}
      onPress={open}
    >
      <BrandIcon kind={resolveLinkKind(link)} size={25} color={theme.text} />
    </Press>
  );
}

const styles = StyleSheet.create({
  link: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
