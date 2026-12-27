import { Tabs } from 'expo-router';
import { useTheme } from '@/theme';

// The bar itself belongs to the page frame (`Shell`), because the site keeps it
// on playlists and artists too, and those open above the tabs.
export default function TabsLayout() {
  const theme = useTheme();
  return (
    <Tabs
      // The phone's back button retraces the tabs the listener walked through.
      backBehavior="history"
      tabBar={() => null}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.background } }}
    >
      <Tabs.Screen name="home" options={{ title: 'Главная' }} />
      <Tabs.Screen name="search" options={{ title: 'Поиск' }} />
      <Tabs.Screen name="library" options={{ title: 'Медиатека' }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль' }} />
    </Tabs>
  );
}
