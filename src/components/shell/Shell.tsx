import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import AppHeader from '@/components/shell/AppHeader';
import BottomNav from '@/components/shell/BottomNav';
import { MINI_GAP, MINI_HEIGHT } from '@/components/shell/metrics';
import PullRefresh from '@/components/shell/PullRefresh';
import MiniPlayer from '@/components/player/MiniPlayer';
import type { Refresh } from '@/hooks/useRefresh';
import { usePlayerStore } from '@/store/playerStore';
import { useThemedStyles, type Theme } from '@/theme';

interface Props {
  refresh: Refresh;
  children: ReactNode;
}

/** Frame of every page: top bar, page, mini-player and bottom navigation. */
export default function Shell({ refresh, children }: Props) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.root}>
      <AppHeader />
      <View style={styles.page}>
        <PullRefresh refresh={refresh}>{children}</PullRefresh>
      </View>
      <MiniPlayer />
      <BottomNav />
    </View>
  );
}

/** Bottom padding that keeps the end of a page clear of the floating mini-player. */
export function useShellInset(): number {
  const playing = usePlayerStore((s) => Boolean(s.currentTrack));
  return playing ? MINI_HEIGHT + MINI_GAP + 22 : 24;
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.background },
    page: { flex: 1, overflow: 'hidden' },
  });
