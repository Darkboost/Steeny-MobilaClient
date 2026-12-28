import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Button from '@/components/ui/Button';
import Icon, { type IconName } from '@/components/ui/Icon';
import Pane from '@/components/ui/Pane';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/store/authStore';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import { showAlert } from '@/utils/dialog';

interface Item {
  icon: IconName;
  label: string;
  description: string;
  href: Href;
}

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Пользователь',
    items: [
      { icon: 'user', label: 'Аккаунт', description: 'Имя, юзернейм и пароль', href: '/settings/account' },
      {
        icon: 'crown',
        label: 'Подписка',
        description: 'Steeny Plus, возможности и оплата',
        href: '/settings/subscription',
      },
      {
        icon: 'palette',
        label: 'Оформление профиля',
        description: 'Цвета, фон, блоки и размеры',
        href: '/settings/profile-design',
      },
      { icon: 'shield', label: 'Приватность', description: 'Что видят другие', href: '/privacy' },
      { icon: 'desktop', label: 'Сессии', description: 'Где выполнен вход', href: '/sessions' },
    ],
  },
  {
    title: 'Приложение',
    items: [
      {
        icon: 'interface',
        label: 'Интерфейс',
        description: 'Готовые стили, цвета и списки',
        href: '/settings/appearance',
      },
      {
        icon: 'sparkle',
        label: 'Подсветка слов',
        description: 'Lyrica Singer v1 · эффект, контраст, сдвиг',
        href: '/settings/singer',
      },
      {
        icon: 'bell',
        label: 'Уведомления',
        description: 'События, ответы и поддержка',
        href: '/settings/notifications',
      },
      { icon: 'wave', label: 'Настройка волны', description: 'Откуда брать музыку', href: '/wave-settings' },
      { icon: 'folder', label: 'Папки', description: 'Плейлисты по папкам', href: '/folders' },
      { icon: 'download', label: 'Обновления', description: 'Версия приложения', href: '/settings/updates' },
    ],
  },
  {
    title: 'Помощь',
    items: [
      { icon: 'comment', label: 'Поддержка', description: 'Обращения и ответы команды', href: '/support' },
    ],
  },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const logout = useAuthStore((s) => s.logout);

  const confirmLogout = () =>
    showAlert('Выйти из аккаунта?', undefined, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Выйти',
        style: 'destructive',
        onPress: () => {
          logout()
            .catch(() => {})
            .finally(() => router.replace('/auth'));
        },
      },
    ]);

  return (
    <Pane title="Настройки">
      {GROUPS.map((group) => (
        <View key={group.title} style={styles.group}>
          <Text style={styles.caption}>{group.title}</Text>
          {group.items.map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="link"
              accessibilityLabel={`${item.label}. ${item.description}`}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
              onPress={() => router.push(item.href)}
            >
              <View style={styles.icon}>
                <Icon name={item.icon} size={18} color={theme.accent} />
              </View>
              <View style={styles.text}>
                <Text style={styles.label}>{item.label}</Text>
                <Text style={styles.description} numberOfLines={1}>
                  {item.description}
                </Text>
              </View>
              <Icon name="chevron-right" size={15} color={theme.muted} />
            </Pressable>
          ))}
        </View>
      ))}
      <Button label="Выйти из аккаунта" icon="logout" kind="danger" onPress={confirmLogout} />
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    group: { marginBottom: 20 },
    caption: {
      color: withAlpha(t.muted, 0.85),
      fontSize: 11,
      lineHeight: 16,
      fontWeight: '800',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      marginBottom: 4,
    },
    item: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      marginHorizontal: -8,
      paddingHorizontal: 8,
      borderRadius: 12,
    },
    pressed: { backgroundColor: withAlpha(t.accent, 0.16) },
    icon: {
      width: 40,
      height: 40,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.hover,
    },
    text: { flex: 1, minWidth: 0 },
    label: { color: t.text, fontSize: 14, lineHeight: 20, fontWeight: '800' },
    description: { color: t.muted, fontSize: 12, lineHeight: 17 },
  });
