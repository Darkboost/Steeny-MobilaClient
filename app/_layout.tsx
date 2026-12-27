import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import TrackPlayer from 'react-native-track-player';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { resolveBaseUrl } from '@/services/api';
import {
  checkForUpdate,
  downloadAndInstallUpdate,
  getSkippedVersion,
  skipVersion,
} from '@/services/updater';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { useHeartbeat } from '@/hooks/useHeartbeat';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useAuthStore } from '@/store/authStore';
import { usePlayerStore } from '@/store/playerStore';
import { useConnectStore } from '@/store/connectStore';
import { useAddToPlaylistStore } from '@/store/addToPlaylistStore';
import { useShellStore } from '@/store/shellStore';
import { useThemeStore } from '@/store/themeStore';
import { useSingerStore } from '@/store/singerStore';
import { useTheme } from '@/theme';
import { FONT_FILES } from '@/theme/fonts';
import { MAX_FRAME } from '@/hooks/useFrameWidth';
import AddToPlaylistSheet from '@/components/AddToPlaylistSheet';
import ConnectSheet from '@/components/player/ConnectSheet';
import playbackService from '@/services/playbackService';
import { showAlert } from '@/utils/dialog';

if (Platform.OS !== 'web') {
  TrackPlayer.registerPlaybackService(() => playbackService);
}

// Text drawn before the fonts are ready would jump when they arrive.
SplashScreen.preventAutoHideAsync().catch(() => {});

const BADGE_REFRESH_MS = 120_000;

export default function RootLayout() {
  useAuthGuard();
  useHeartbeat();
  usePushNotifications();
  const addToPlaylist = useAddToPlaylistStore();
  const theme = useTheme();
  const user = useAuthStore((s) => s.user);
  const userId = user?.id;
  const [fontsLoaded, fontsError] = useFonts(FONT_FILES);
  const fontsReady = fontsLoaded || Boolean(fontsError);

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);

  // Restore the saved appearance before the first paint of themed screens.
  useEffect(() => {
    useThemeStore.getState().hydrate().catch(() => {});
    useSingerStore.getState().hydrate().catch(() => {});
  }, []);

  // Best-effort GitHub release check a few seconds after launch, so it never
  // competes with startup work. Android only: iOS cannot self-install an APK.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const timer = setTimeout(() => {
      void (async () => {
        const found = await checkForUpdate();
        if (!found) return;
        const skipped = await getSkippedVersion();
        if (skipped === found.version) return;
        showAlert(
          'Доступно обновление',
          `Версия ${found.version} уже доступна. Скачать и установить?`,
          [
            { text: 'Позже', style: 'cancel', onPress: () => void skipVersion(found.version) },
            { text: 'Обновить', onPress: () => void downloadAndInstallUpdate(found.url).catch(() => {}) },
          ],
        );
      })();
    }, 4000);
    return () => clearTimeout(timer);
  }, []);

  // Resolve the backend and the session from the root so a cold start on a
  // deep link (not just `/`) still authenticates instead of hanging in the
  // guard, which returns early until `initialized` flips.
  useEffect(() => {
    (async () => {
      await resolveBaseUrl().catch(() => {});
      await useAuthStore.getState().init();
      // The saved stream URL is built from the resolved base, so restoring
      // playback has to wait until the backend is known.
      await usePlayerStore.getState().restorePlayback().catch(() => {});
    })();
  }, []);

  // Favourites are per-user, so hydrate them whenever a session appears and
  // after a server change re-logs in; drop them when the session ends so the
  // next account does not inherit the previous one's hearts.
  useEffect(() => {
    if (!userId) {
      usePlayerStore.setState({ favoriteIds: new Set<number>() });
      return;
    }
    usePlayerStore.getState().hydrateFavorites().catch(() => {});
  }, [userId]);

  // Being online in Steeny Connect is a part of being signed in: that is how the
  // app already shows what plays on the computer when it opens.
  useEffect(() => {
    const { start, stop } = useConnectStore.getState();
    if (!userId) return;
    start().catch(() => {});
    return stop;
  }, [userId]);

  // Counters on the account button.
  useEffect(() => {
    const { loadBadges, clearBadges } = useShellStore.getState();
    if (!userId) {
      clearBadges();
      return;
    }
    loadBadges();
    const timer = setInterval(loadBadges, BADGE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [userId]);

  if (!fontsReady) return null;

  return (
    <SafeAreaProvider style={{ backgroundColor: theme.root }}>
      <StatusBar style={theme.isLight ? 'dark' : 'light'} />
      <View style={[styles.frame, { borderColor: theme.border }]}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.background },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="player" options={{ animation: 'slide_from_bottom' }} />
      </Stack>
      </View>
      <AddToPlaylistSheet
        visible={addToPlaylist.visible}
        songId={addToPlaylist.songId}
        onClose={addToPlaylist.close}
      />
      <ConnectSheet />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  // The app is a phone layout: a wide browser window shows it as a centred column.
  frame: Platform.select({
    web: { flex: 1, width: '100%', maxWidth: MAX_FRAME, alignSelf: 'center' },
    default: { flex: 1 },
  }),
});
