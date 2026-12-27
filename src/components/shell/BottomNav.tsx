import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { NAV_HEIGHT } from '@/components/shell/metrics';
import { useOpenTab } from '@/hooks/useOpenTab';
import { useShellStore, type TabName } from '@/store/shellStore';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';

const TABS: { name: TabName; icon: IconName; label: string }[] = [
  { name: 'home', icon: 'home', label: 'Главная' },
  { name: 'search', icon: 'search', label: 'Поиск' },
  { name: 'library', icon: 'library', label: 'Медиатека' },
  { name: 'profile', icon: 'user', label: 'Профиль' },
];

export default function BottomNav() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const openTab = useOpenTab();
  const tab = useShellStore((s) => s.tab);
  const setTab = useShellStore((s) => s.setTab);
  const here = TABS.find(({ name }) => pathname === `/${name}`)?.name;

  useEffect(() => {
    if (here) setTab(here);
  }, [here, setTab]);

  const active = here ?? tab;

  return (
    <View style={[styles.bar, { height: NAV_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]}>
      {TABS.map(({ name, icon, label }) => {
        const color = name === active ? theme.accentSoft : withAlpha(theme.muted, 0.74);
        return (
          <Press
            key={name}
            scale={0.94}
            accessibilityRole="tab"
            accessibilityState={{ selected: name === active }}
            style={[styles.item, name === active && styles.active]}
            onPress={() => openTab(name)}
          >
            <Icon name={icon} size={21} color={color} />
            <Text style={[styles.label, { color }]} numberOfLines={1}>
              {label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      paddingHorizontal: 8,
      paddingTop: 6,
      backgroundColor: t.background,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
    item: {
      flex: 1,
      height: 57,
      gap: 5,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
    },
    active: { backgroundColor: withAlpha(t.accent, 0.1) },
    label: { fontSize: 10, lineHeight: 12, fontWeight: '800' },
  });
