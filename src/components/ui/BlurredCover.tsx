import { Image, Platform, StyleSheet, View } from 'react-native';
import { absoluteUrl } from '@/utils/url';

interface Props {
  url?: string | null;
  opacity: number;
}

/**
 * The cover blown up and blurred into a wash of its colours. The site computes
 * a dominant colour on a canvas; this gives the same tint without a native
 * colour-extraction module.
 */
export default function BlurredCover({ url, opacity }: Props) {
  const uri = absoluteUrl(url);
  if (!uri) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip, { opacity }]}>
      <Image
        source={{ uri }}
        style={styles.image}
        resizeMode="cover"
        blurRadius={Platform.OS === 'web' ? 46 : 40}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden', pointerEvents: 'none' },
  // Oversized so the transparent edge of the blur stays outside the box.
  image: { position: 'absolute', top: '-30%', left: '-30%', width: '160%', height: '160%' },
});
