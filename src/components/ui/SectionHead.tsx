import { StyleSheet, View } from 'react-native';
import Icon, { type IconName } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { DISPLAY, useTheme, useThemedStyles, type Theme } from '@/theme';

interface Props {
  title: string;
  /** Small note on the right. */
  caption?: string;
  /** Count next to the title, as in search results. */
  count?: number | string;
  link?: { label: string; onPress: () => void };
  pill?: { label: string; icon: IconName; onPress: () => void; disabled?: boolean };
  gear?: { label: string; onPress: () => void };
}

export default function SectionHead({ title, caption, count, link, pill, gear }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {count !== undefined ? <Text style={styles.count}>{count}</Text> : null}
      <View style={styles.spacer} />
      {caption ? (
        <Text style={styles.caption} numberOfLines={2}>
          {caption}
        </Text>
      ) : null}
      {link ? (
        <Press hitSlop={10} onPress={link.onPress}>
          <Text style={styles.link}>{link.label}</Text>
        </Press>
      ) : null}
      {pill ? (
        <Press hitSlop={8} disabled={pill.disabled} style={styles.pill} onPress={pill.onPress}>
          <Icon name={pill.icon} size={12} color={theme.muted} />
          <Text style={styles.pillText}>{pill.label}</Text>
        </Press>
      ) : null}
      {gear ? (
        <Press accessibilityLabel={gear.label} hitSlop={8} style={styles.gear} onPress={gear.onPress}>
          <Icon name="gear" size={16} color={theme.muted} />
        </Press>
      ) : null}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30, marginBottom: 12 },
    title: {
      flexShrink: 1,
      color: t.text,
      fontFamily: DISPLAY,
      fontSize: 18,
      lineHeight: 25,
      letterSpacing: -0.35,
    },
    count: { color: t.muted, fontSize: 12, fontWeight: '700', opacity: 0.75 },
    spacer: { flexGrow: 1 },
    caption: {
      flexShrink: 1,
      maxWidth: 160,
      color: t.muted,
      fontSize: 10,
      lineHeight: 13,
      fontWeight: '700',
      textAlign: 'right',
    },
    link: { color: t.muted, fontSize: 12, fontWeight: '800' },
    pill: {
      height: 28,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    pillText: { color: t.muted, fontSize: 11.5, fontWeight: '800' },
    gear: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: t.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
