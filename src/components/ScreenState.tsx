import { View, StyleSheet, ActivityIndicator } from 'react-native';
import Icon, { type IconName } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useTheme, useThemedStyles, type Theme } from '@/theme';

interface Props {
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyText?: string;
  emptyIcon?: IconName;
  onRetry?: () => void;
  children: React.ReactNode;
}

/** Loading, error and empty states; otherwise the content itself. */
export default function ScreenState({
  loading,
  error,
  empty,
  emptyText = 'Пока пусто',
  emptyIcon = 'playlist',
  onRetry,
  children,
}: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.accent} size="large" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Icon name="alert" size={34} color={theme.danger} />
        <Text style={styles.text}>{error}</Text>
        {onRetry ? (
          <Press onPress={onRetry} style={styles.button}>
            <Icon name="refresh" size={14} color={theme.text} />
            <Text style={styles.buttonText}>Повторить</Text>
          </Press>
        ) : null}
      </View>
    );
  }

  if (empty) {
    return (
      <View style={styles.center}>
        <Icon name={emptyIcon} size={34} color={theme.muted} />
        <Text style={styles.text}>{emptyText}</Text>
      </View>
    );
  }

  return <>{children}</>;
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    center: { paddingVertical: 48, alignItems: 'center', gap: 14, paddingHorizontal: 24 },
    text: { color: t.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
    button: {
      height: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 18,
      borderRadius: 12,
      backgroundColor: t.hover,
    },
    buttonText: { color: t.text, fontSize: 13, fontWeight: '800' },
  });
