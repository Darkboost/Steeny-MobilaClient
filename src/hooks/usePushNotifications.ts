import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router, useSegments } from 'expo-router';
import { apiService } from '@/services/endpoints';
import {
  configurePush,
  parsePushTapData,
  pollPush,
  resetPushForUser,
  setPushBadge,
  showPushEvents,
  type PushTapData,
} from '@/services/push';
import { useAuthStore } from '@/store/authStore';
import { usePushStore } from '@/store/pushStore';
import { useShellStore } from '@/store/shellStore';

const POLL_MS = 25_000;
const PERMISSION_REQUEST_DELAY_MS = 1200;

/**
 * Client-side push: while the app is running, polls the notifications and
 * support endpoints and shows local notifications for what is new. There is no
 * server push channel, so events that arrive while the app is killed are not
 * delivered until it is opened again.
 */
export function usePushNotifications() {
  const hydrated = usePushStore((s) => s.hydrated);
  const enabled = usePushStore((s) => s.enabled);
  const permission = usePushStore((s) => s.permission);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const ready = useAuthStore((s) => s.initialized);
  const segments = useSegments();
  const route = segments.length ? `/${segments.join('/')}` : '/';
  const routeRef = useRef('/');
  const previousUserRef = useRef<number | null>(null);
  const pendingTapRef = useRef<PushTapData | null>(null);
  // Bumped by the response listener (never inside an effect body) to re-run
  // the routing effect when a notification is tapped in a running app.
  const [tapVersion, setTapVersion] = useState(0);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  // Configure the native handler/channel and load saved switches once.
  useEffect(() => {
    void usePushStore.getState().hydrate().catch(() => {});
    if (Platform.OS !== 'web') {
      void configurePush().catch(() => {});
      void usePushStore.getState().refreshPermission().catch(() => {});
    }
  }, []);

  // Ask for the system permission once after sign-in while notifications are on.
  useEffect(() => {
    if (Platform.OS === 'web' || !hydrated || !userId || !enabled) return;
    if (permission !== 'undetermined') return;
    const timer = setTimeout(() => {
      const state = usePushStore.getState();
      if (!state.enabled || state.permission !== 'undetermined') return;
      void state.requestPermission().catch(() => {});
    }, PERMISSION_REQUEST_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hydrated, userId, enabled, permission]);

  // Users may flip the permission in system settings and come back.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void usePushStore.getState().refreshPermission().catch(() => {});
    });
    return () => sub.remove();
  }, []);

  // Polling loop: active only for a signed-in user with permission granted.
  useEffect(() => {
    if (Platform.OS === 'web' || !hydrated || !userId || !enabled || permission !== 'granted') {
      return;
    }
    let stopped = false;
    let running = false;

    const tick = async (silent: boolean) => {
      if (stopped || running) return;
      const before = usePushStore.getState();
      if (!before.enabled || before.permission !== 'granted') return;
      running = true;
      try {
        const result = await pollPush(userId, { silent });
        if (stopped) return;
        const shell = useShellStore.getState();
        if (result.unread != null || result.supportUnread != null) {
          const unread = result.unread ?? shell.unread;
          const supportUnread = result.supportUnread ?? shell.supportUnread;
          shell.setBadges(unread, supportUnread);
          void setPushBadge(unread + supportUnread);
        }
        if (silent || result.events.length === 0) return;
        const current = usePushStore.getState();
        if (!current.enabled || current.permission !== 'granted') return;
        const route = routeRef.current;
        const onNotifications = route.startsWith('/notifications');
        const onSupport = onNotifications || route.startsWith('/support');
        const visible = result.events.filter((event) =>
          event.kind === 'support'
            ? current.support && !onSupport
            : current.messages && !onNotifications,
        );
        if (visible.length > 0) await showPushEvents(visible);
      } catch {
        /* offline or a server hiccup: the next tick retries */
      } finally {
        running = false;
      }
    };

    // Catch up silently on start so events from while the app was off do not
    // arrive as a pile of banners; later ticks and foreground resumes notify.
    void tick(true);
    const timer = setInterval(() => void tick(false), POLL_MS);
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void tick(false);
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      sub.remove();
    };
  }, [hydrated, userId, enabled, permission]);

  // Notification taps: cold start response plus taps while the app is running.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last) {
        const data = parsePushTapData(last.notification.request.content.data);
        if (data) pendingTapRef.current = data;
        Notifications.clearLastNotificationResponse();
      }
    } catch {
      /* no native module (e.g. Expo Go limitations) */
    }
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = parsePushTapData(response.notification.request.content.data);
      if (!data) return;
      pendingTapRef.current = data;
      setTapVersion((version) => version + 1);
    });
    return () => sub.remove();
  }, []);

  // Route a tapped notification once the session is known; drop it when signed out.
  useEffect(() => {
    if (!ready) return;
    const tap = pendingTapRef.current;
    if (!tap) return;
    pendingTapRef.current = null;
    if (!userId) return;

    if (tap.kind === 'support') {
      if (tap.ticketId != null) {
        router.push({ pathname: '/support', params: { ticket: String(tap.ticketId) } });
      } else {
        router.push('/support');
      }
      return;
    }
    if (tap.notificationId != null) {
      apiService
        .markNotificationsRead([tap.notificationId])
        .catch(() => {})
        .finally(() => {
          useShellStore.getState().loadBadges().catch(() => {});
        });
    }
    if (tap.type === 'news' && tap.newsId != null) {
      router.push({ pathname: '/notifications', params: { news: String(tap.newsId) } });
      return;
    }
    if (tap.type === 'avatar_missing') {
      if (route.startsWith('/(tabs)')) router.navigate('/(tabs)/profile');
      else router.dismissTo('/(tabs)/profile');
      return;
    }
    if (tap.playlistId != null) {
      router.push({ pathname: '/playlist/[id]', params: { id: tap.playlistId } });
      return;
    }
    if (tap.profileUserId != null) {
      router.push({ pathname: '/user/[id]', params: { id: tap.profileUserId } });
      return;
    }
    router.push('/notifications');
  }, [ready, userId, route, tapVersion]);

  // Signing out or switching accounts: clear the old account's notifications.
  useEffect(() => {
    const previous = previousUserRef.current;
    previousUserRef.current = userId;
    if (previous == null || previous === userId) return;
    pendingTapRef.current = null;
    useShellStore.getState().setBadges(0, 0);
    void resetPushForUser(previous);
  }, [userId]);
}
