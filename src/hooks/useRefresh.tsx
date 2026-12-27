import { useState, type ReactElement } from 'react';
import { Platform, RefreshControl, type RefreshControlProps } from 'react-native';
import { useTheme } from '@/theme';

export interface Refresh {
  refreshing: boolean;
  run: () => Promise<void>;
  /** Goes to the page's list. A browser has no native one: `Shell` listens to the pull there. */
  control?: ReactElement<RefreshControlProps>;
}

/** Reloading a page by pulling it down. */
export function useRefresh(reload: () => unknown): Refresh {
  const theme = useTheme();
  const [refreshing, setRefreshing] = useState(false);

  const run = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await reload();
    } catch {
      /* the page shows its own error */
    }
    setRefreshing(false);
  };

  return {
    refreshing,
    run,
    control:
      Platform.OS === 'web' ? undefined : (
        <RefreshControl
          refreshing={refreshing}
          tintColor={theme.accent}
          colors={[theme.accent]}
          progressBackgroundColor={theme.card}
          onRefresh={run}
        />
      ),
  };
}
