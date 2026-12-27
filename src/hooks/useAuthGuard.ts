import { useEffect } from 'react';
import { useRouter, useSegments } from 'expo-router';
import { useAuthStore } from '@/store/authStore';

/**
 * Keeps unauthenticated visitors out of the app. Runs on every navigation, so
 * a session that expires mid-session also lands back on the login screen.
 */
export function useAuthGuard() {
  const router = useRouter();
  const segments = useSegments();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.initialized);

  useEffect(() => {
    if (!ready) return;

    const first = segments[0];
    const onAuth = first === 'auth';
    // Picking a server must work before there is a session to guard.
    const path = segments as string[];
    const onServerSettings = first === 'settings' && path[1] === 'server';

    if (!user && !onAuth && !onServerSettings) {
      router.replace('/auth');
    } else if (user && onAuth) {
      router.replace('/(tabs)/home');
    }
  }, [user, ready, segments, router]);
}