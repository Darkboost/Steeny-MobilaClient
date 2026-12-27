import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Avatar from '@/components/ui/Avatar';
import Badge from '@/components/ui/Badge';
import Press from '@/components/ui/Press';
import UserMenu from '@/components/shell/UserMenu';
import { useOpenTab } from '@/hooks/useOpenTab';
import { useAuthStore } from '@/store/authStore';
import { useShellStore } from '@/store/shellStore';
import { useThemedStyles, type Theme } from '@/theme';

const MARK = require('../../../assets/brand/steeny-mark.png');

/** The top bar: home and the account menu. */
export default function AppHeader() {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const openTab = useOpenTab();
  const user = useAuthStore((s) => s.user);
  const badges = useShellStore((s) => s.unread + s.supportUnread);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <View style={[styles.bar, { paddingTop: insets.top, height: 62 + insets.top }]}>
      <Press
        accessibilityLabel="На главный экран"
        onPress={() => openTab('home')}
        style={styles.brand}
      >
        <Image source={MARK} style={styles.mark} />
      </Press>
      <View style={styles.spacer} />
      <Press
        accessibilityLabel="Меню аккаунта"
        onPress={() => setMenuOpen(true)}
        style={styles.chip}
      >
        <Avatar url={user?.avatar_url} name={user?.username} size={32} />
        <Badge count={badges} style={styles.badge} />
      </Press>
      <UserMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 10,
      backgroundColor: t.background,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    brand: {
      width: 40,
      height: 40,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
      overflow: 'hidden',
    },
    mark: { width: 38, height: 38, borderRadius: 11 },
    spacer: { flex: 1 },
    chip: {
      width: 42,
      height: 42,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      position: 'absolute',
      top: -5,
      right: -5,
      borderWidth: 2,
      borderColor: t.background,
      height: 20,
      borderRadius: 10,
    },
  });
