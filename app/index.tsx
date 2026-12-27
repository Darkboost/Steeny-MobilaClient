import { useEffect } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useAuthStore } from '@/store/authStore';
import { useTheme, useThemedStyles, type Theme } from '@/theme';

const MARK = require('../assets/brand/steeny-mark.png');

export default function IndexScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  // The root layout owns bootstrap; here we only route once the session is known.
  const ready = useAuthStore((s) => s.initialized);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (!ready) return;
    if (user) {
      // Explicit group: '/home' alone would also match a top-level route and
      // the ambiguity is what left the app stuck on a stub screen before.
      router.replace('/(tabs)/home');
    } else {
      router.replace('/auth');
    }
  }, [ready, user]);

  return (
    <View style={styles.container}>
      <Image source={MARK} style={styles.mark} resizeMode="contain" accessibilityLabel="Steeny" />
      <ActivityIndicator color={theme.accent} />
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 28,
      backgroundColor: t.background,
    },
    mark: { width: 64, height: 64 },
  });
