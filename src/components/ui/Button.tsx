import { ActivityIndicator, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Icon, { type IconName } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';

interface Props {
  label: string;
  icon?: IconName;
  /** `primary` is the one main action; `soft` the rest; `danger` destroys something. */
  kind?: 'primary' | 'soft' | 'danger';
  size?: 'regular' | 'small';
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

export default function Button({
  label,
  icon,
  kind = 'primary',
  size = 'regular',
  busy,
  disabled,
  onPress,
  style,
}: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const color = { primary: theme.onAccent, soft: theme.text, danger: theme.danger }[kind];
  return (
    <Press
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={onPress}
      style={[styles.base, size === 'small' && styles.small, styles[kind], style]}
    >
      {busy ? (
        <ActivityIndicator color={color} size="small" />
      ) : icon ? (
        <Icon name={icon} size={size === 'small' ? 14 : 17} color={color} />
      ) : null}
      <Text style={[size === 'small' ? styles.smallLabel : styles.label, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    base: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 20,
      borderRadius: 12,
    },
    small: { minHeight: 34, paddingHorizontal: 14, borderRadius: 17 },
    primary: { backgroundColor: t.accent },
    soft: { backgroundColor: withAlpha(t.text, 0.08) },
    danger: { backgroundColor: withAlpha(t.danger, 0.14) },
    label: { flexShrink: 1, fontSize: 14, lineHeight: 19, fontWeight: '800' },
    smallLabel: { flexShrink: 1, fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
  });
