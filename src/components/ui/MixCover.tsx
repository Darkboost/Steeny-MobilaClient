import { StyleSheet, View } from 'react-native';
import BlurredCover from '@/components/ui/BlurredCover';
import Cover from '@/components/ui/Cover';
import Gradient from '@/components/ui/Gradient';
import type { IconName } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { MixCard } from '@/types';

/** The three mixes the site frames, and the glyph each has before its first song is known. */
const DROPS: Record<string, { label: string; icon: IconName }> = {
  'steeny:mix:today': { label: 'DAILY DROP', icon: 'sun' },
  'steeny:mix:favorites': { label: 'ARTISTS', icon: 'disc' },
  'steeny:mix:sound': { label: 'SIMILAR', icon: 'waveform' },
};

const clamp = (value: number, low: number, high: number) =>
  Math.round(Math.max(low, Math.min(high, value)));

interface Props {
  mix: Pick<MixCard, 'id' | 'cover_url' | 'cover_urls' | 'badge'>;
  size: number;
  radius: number;
}

/**
 * Cover of a mix as the site draws it. «DROP» mixes show the artwork inset on
 * its own colours with the label under it, the rest wear a «MIX #N» corner.
 */
export default function MixCover({ mix, size, radius }: Props) {
  const theme = useTheme();
  const url = mix.cover_url || mix.cover_urls?.[0];
  const drop = DROPS[mix.id];

  if (!drop) {
    const font = clamp(size * 0.11, 10, 21);
    return (
      <View style={[styles.box, { width: size, height: size, borderRadius: radius }]}>
        <Cover url={url} size={size} radius={0} icon="disc" />
        {mix.badge ? (
          <View style={[styles.badge, { paddingHorizontal: font * 0.6, paddingVertical: font * 0.32 }]}>
            <Text style={[styles.label, { fontSize: font, lineHeight: Math.round(font * 1.2) }]}>
              {mix.badge}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  const font = clamp(size * 0.13, 11, 28);
  return (
    <View style={[styles.box, styles.drop, { width: size, height: size, borderRadius: radius }]}>
      {url ? (
        <>
          <BlurredCover url={url} opacity={1} />
          <Gradient
            stops={[
              [0, '#ffffff', 0.1],
              [0.35, '#0b0f1c', 0.12],
              [1, '#0b0f1c', 0.82],
            ]}
          />
        </>
      ) : (
        <Gradient
          stops={[
            [0, theme.accent, 0.85],
            [0.55, '#1c2440'],
            [1, '#0b0f1c'],
          ]}
        />
      )}
      <View style={[styles.art, { marginTop: size * 0.05 }]}>
        <Cover url={url} size={Math.round(size * 0.78)} radius={0} icon={drop.icon} />
      </View>
      <Text
        style={[
          styles.label,
          styles.dropLabel,
          { bottom: size * 0.018, fontSize: font, lineHeight: Math.round(font * 1.2) },
        ]}
        numberOfLines={1}
      >
        {drop.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', backgroundColor: '#0b0f1c' },
  drop: { alignItems: 'center' },
  art: { boxShadow: '0px 6px 16px rgba(0, 0, 0, 0.45)' },
  label: {
    color: '#ffffff',
    fontWeight: '900',
    letterSpacing: 0.15,
    textShadowColor: 'rgba(0, 0, 0, 0.4)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  dropLabel: { position: 'absolute', left: 0, right: 0, textAlign: 'center' },
  badge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 9,
    backgroundColor: 'rgba(10, 10, 12, 0.7)',
  },
});
