import { Image, StyleSheet, View } from 'react-native';
import Gradient from '@/components/ui/Gradient';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { absoluteUrl } from '@/utils/url';

interface Props {
  url?: string | null;
  name?: string | null;
  size: number;
}

/** Round picture; without one, the first letter on the accent gradient. */
export default function Avatar({ url, name, size }: Props) {
  const theme = useTheme();
  const uri = absoluteUrl(url);
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.box, shape]}>
      {uri ? (
        <Image source={{ uri }} style={shape} />
      ) : (
        <>
          <Gradient line={[0, 0, 1, 1]} stops={[[0, theme.accentDeep], [1, theme.accentSoft]]} />
          <Text style={{ color: '#ffffff', fontSize: Math.round(size * 0.42), fontWeight: '800' }}>
            {(name?.trim()[0] ?? '').toUpperCase()}
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
