import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Gradient from '@/components/ui/Gradient';
import Icon, { type IconName } from '@/components/ui/Icon';
import { useTheme } from '@/theme';
import { absoluteUrl } from '@/utils/url';

interface Props {
  url?: string | null;
  /** Side in pixels, or any width the parent gives when omitted. */
  size?: number;
  radius?: number;
  /** Glyph shown while there is no picture. */
  icon?: IconName;
  /** Tint of the placeholder, e.g. a playlist's own cover colour. */
  color?: string | null;
  /** Ring around the cover: the playlist's label colour. */
  outline?: string | null;
  style?: StyleProp<ViewStyle>;
}

/** Square artwork; without a picture, a glyph on black lit from the corner. */
export default function Cover({ url, size, radius = 11, icon = 'note', color, outline, style }: Props) {
  const theme = useTheme();
  const uri = absoluteUrl(url);
  const frame = size ? { width: size, height: size } : styles.fluid;
  const tint = color && /^#[0-9a-f]{6}$/i.test(color) ? color : theme.accent;
  return (
    <View
      style={[
        styles.box,
        frame,
        { borderRadius: radius, backgroundColor: uri ? theme.card : '#07070b' },
        outline ? { borderWidth: 3, borderColor: outline } : null,
        style,
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <>
          <Gradient
            radial={{ cx: 1, cy: 1, rx: 0.95, ry: 0.95 }}
            stops={[
              [0, tint, 0.85],
              [1, tint, 0],
            ]}
          />
          <View>
            <Icon name={icon} size={size ? Math.round(size * 0.42) : 40} color="#ffffff" />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fluid: { width: '100%', aspectRatio: 1 },
});
