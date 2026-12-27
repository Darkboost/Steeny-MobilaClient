import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Badge from '@/components/ui/Badge';
import Icon, { type IconName } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { NAV_HEIGHT } from '@/components/shell/metrics';
import { MAX_FRAME } from '@/hooks/useFrameWidth';
import { useOpenTab } from '@/hooks/useOpenTab';
import { useShellStore } from '@/store/shellStore';
import { useTheme, useThemedStyles, type Theme } from '@/theme';

interface Item {
  icon: IconName;
  label: string;
  /** Absent on the profile, which is a tab rather than a page above them. */
  href?: Href;
  count?: number;
}

export default function UserMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const openTab = useOpenTab();
  const unread = useShellStore((s) => s.unread);
  const supportUnread = useShellStore((s) => s.supportUnread);

  const items: Item[] = [
    { icon: 'user', label: 'Профиль' },
    { icon: 'bell', label: 'Уведомления', href: '/notifications', count: unread },
    { icon: 'clock', label: 'История прослушивания', href: '/listening-history' },
    { icon: 'comment', label: 'Поддержка', href: '/support', count: supportUnread },
    { icon: 'gear', label: 'Настройки', href: '/settings' },
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Закрыть меню" style={styles.backdrop} onPress={onClose}>
        <View style={[styles.menu, { marginBottom: insets.bottom + NAV_HEIGHT + 6 }]}>
          {items.map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
              onPress={() => {
                onClose();
                if (item.href) router.navigate(item.href);
                else openTab('profile');
              }}
            >
              <Icon name={item.icon} size={20} color={theme.text} />
              <Text style={styles.label}>{item.label}</Text>
              <Badge count={item.count ?? 0} />
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.45)' },
    menu: {
      width: '96%',
      maxWidth: MAX_FRAME - 16,
      alignSelf: 'center',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.sidebar,
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      minHeight: 48,
      paddingHorizontal: 10,
      borderRadius: 12,
    },
    pressed: { backgroundColor: t.hover },
    label: { flex: 1, color: t.text, fontSize: 14, fontWeight: '800' },
  });
