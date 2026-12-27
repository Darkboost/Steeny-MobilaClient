import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useThemedStyles, type Theme } from '@/theme';

interface Props {
  /** Cover, avatar or icon on the left. */
  lead: ReactNode;
  title: string;
  subtitle?: string;
  /** Colour label of a playlist, drawn as an underline. */
  underline?: string | null;
  /** Buttons or marks on the right. */
  trail?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
}

/** One line of a list: playlists, folders, people. */
export default function ListRow({
  lead,
  title,
  subtitle,
  underline,
  trail,
  onPress,
  onLongPress,
}: Props) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
      disabled={!onPress}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {lead}
      <View style={styles.info}>
        <View style={[styles.titleBox, underline ? { borderBottomColor: underline } : null]}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trail}
    </Pressable>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    row: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 6,
      borderRadius: 12,
    },
    pressed: { backgroundColor: t.hover },
    info: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
    titleBox: { maxWidth: '100%', borderBottomWidth: 2, borderBottomColor: 'transparent' },
    title: { color: t.text, fontSize: 14, lineHeight: 19, fontWeight: '800' },
    subtitle: { color: t.muted, fontSize: 12, lineHeight: 17 },
  });
