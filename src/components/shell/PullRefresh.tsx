import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Platform, StyleSheet, View } from 'react-native';
import Icon from '@/components/ui/Icon';
import type { Refresh } from '@/hooks/useRefresh';
import { useTheme, useThemedStyles, type Theme } from '@/theme';

/** How far the page has to be pulled before letting go reloads it. */
const THRESHOLD = 72;
/** A wheel has no «release»: the pull ends when it has been quiet this long. */
const WHEEL_IDLE_MS = 160;

interface Props {
  refresh: Refresh;
  children: ReactNode;
}

/** The list under the pointer; a page pulled in its middle must scroll, not reload. */
const listAt = (target: EventTarget | null, root: HTMLElement): HTMLElement | null => {
  for (let node = target as HTMLElement | null; node && node !== root; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return null;
};

/**
 * Pull-to-refresh for the browser, where `RefreshControl` draws nothing. A
 * finger pulls the page down, a wheel or a trackpad scrolls up past its top.
 */
export default function PullRefresh({ refresh, children }: Props) {
  if (Platform.OS !== 'web') return children;
  return <WebPull refresh={refresh}>{children}</WebPull>;
}

function WebPull({ refresh, children }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const host = useRef<View>(null);
  const run = useRef(refresh.run);
  const [armed, setArmed] = useState(false);
  const pull = useMemo(() => new Animated.Value(0), []);
  const { refreshing } = refresh;

  useEffect(() => {
    run.current = refresh.run;
  });

  useEffect(() => {
    Animated.timing(pull, {
      toValue: refreshing ? THRESHOLD : 0,
      duration: 180,
      useNativeDriver: false,
    }).start();
  }, [pull, refreshing]);

  useEffect(() => {
    const root = host.current as unknown as HTMLElement | null;
    if (!root || refreshing) return;
    let distance = 0;
    let startY: number | null = null;
    let quiet: ReturnType<typeof setTimeout> | undefined;

    const move = (next: number) => {
      distance = Math.max(0, next);
      // Resists more the further it goes.
      pull.setValue(distance / (1 + distance / 260));
      setArmed(distance >= THRESHOLD);
    };
    const release = () => {
      const reload = distance >= THRESHOLD;
      distance = 0;
      setArmed(false);
      if (reload) void run.current();
      else Animated.timing(pull, { toValue: 0, duration: 160, useNativeDriver: false }).start();
    };
    const atTop = (target: EventTarget | null) => (listAt(target, root)?.scrollTop ?? 0) <= 0;

    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (distance === 0 && (event.deltaY >= 0 || !atTop(event.target))) return;
      move(distance - event.deltaY * 0.4);
      clearTimeout(quiet);
      quiet = setTimeout(release, WHEEL_IDLE_MS);
    };
    const onTouchStart = (event: TouchEvent) => {
      startY = event.touches.length === 1 && atTop(event.target) ? event.touches[0].clientY : null;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (startY === null) return;
      const dy = event.touches[0].clientY - startY;
      if (dy <= 0 && distance === 0) return;
      // Keeps the browser's own «reload the tab» gesture out of the way.
      if (event.cancelable) event.preventDefault();
      move(dy);
    };
    const onTouchEnd = () => {
      if (startY !== null && distance > 0) release();
      startY = null;
    };

    root.addEventListener('wheel', onWheel, { passive: true });
    root.addEventListener('touchstart', onTouchStart, { passive: true });
    root.addEventListener('touchmove', onTouchMove, { passive: false });
    root.addEventListener('touchend', onTouchEnd);
    root.addEventListener('touchcancel', onTouchEnd);
    return () => {
      clearTimeout(quiet);
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [pull, refreshing]);

  return (
    <View ref={host} style={styles.host}>
      {children}
      <Animated.View
        style={[
          styles.bubble,
          {
            opacity: pull.interpolate({ inputRange: [0, 24], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ translateY: pull.interpolate({ inputRange: [0, 100], outputRange: [-44, 40] }) }],
          },
        ]}
      >
        {refreshing ? (
          <ActivityIndicator color={theme.accent} size="small" />
        ) : (
          <Icon name="refresh" size={17} color={armed ? theme.accent : theme.muted} />
        )}
      </Animated.View>
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    host: { flex: 1 },
    bubble: {
      position: 'absolute',
      top: 0,
      alignSelf: 'center',
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: t.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.card,
      pointerEvents: 'none',
    },
  });
