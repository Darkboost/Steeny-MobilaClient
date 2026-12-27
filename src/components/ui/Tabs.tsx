import { ScrollView, StyleSheet, View } from 'react-native';
import Icon, { type IconName } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';

export interface TabItem<T extends string> {
  key: T;
  label: string;
  icon?: IconName;
}

interface Props<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (key: T) => void;
  /** `pills` filter results, `line` switches views, `segments` is a compact choice. */
  look?: 'pills' | 'line' | 'segments';
}

export default function Tabs<T extends string>({ items, value, onChange, look = 'pills' }: Props<T>) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const tabs = items.map(({ key, label, icon }) => {
    const active = key === value;
    const color = {
      pills: active ? theme.background : withAlpha(theme.muted, 0.82),
      line: active ? theme.accent : theme.muted,
      segments: active ? theme.text : theme.muted,
    }[look];
    return (
      <Press
        key={key}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        onPress={() => onChange(key)}
        style={[styles[look], active && styles[`${look}Active`]]}
      >
        {icon ? <Icon name={icon} size={13} color={color} /> : null}
        <Text style={[styles.label, { color }]} numberOfLines={1}>
          {label}
        </Text>
      </Press>
    );
  });

  if (look === 'segments') return <View style={styles.segmentRow}>{tabs}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.scroll, look === 'line' && styles.lineScroll]}
      contentContainerStyle={styles.row}
    >
      {tabs}
    </ScrollView>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    scroll: { flexGrow: 0 },
    row: { gap: 7, paddingHorizontal: 14 },
    label: { fontSize: 13, lineHeight: 18, fontWeight: '800' },
    pills: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 15,
      borderRadius: 22,
    },
    pillsActive: { backgroundColor: t.text },
    lineScroll: { borderBottomWidth: 1, borderBottomColor: t.border },
    line: {
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
    },
    lineActive: { borderBottomColor: t.accent },
    segmentRow: {
      flexDirection: 'row',
      gap: 3,
      padding: 3,
      borderRadius: 12,
      backgroundColor: withAlpha(t.text, 0.05),
    },
    segments: {
      flex: 1,
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 8,
      borderRadius: 10,
    },
    segmentsActive: { backgroundColor: withAlpha(t.text, 0.12) },
  });
