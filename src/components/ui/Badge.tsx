import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useThemedStyles, type Theme } from '@/theme';

/** Accent counter; renders nothing at zero. */
export default function Badge({ count, style }: { count: number; style?: StyleProp<ViewStyle> }) {
  const styles = useThemedStyles(createStyles);
  if (count <= 0) return null;
  return (
    <View style={[styles.badge, style]}>
      <Text style={styles.text}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    badge: {
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 5,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
    text: { color: t.onAccent, fontSize: 10, lineHeight: 12, fontWeight: '900' },
  });
