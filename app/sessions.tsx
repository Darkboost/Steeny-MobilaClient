import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import ScreenState from '@/components/ScreenState';
import { SettingRow } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import Icon from '@/components/ui/Icon';
import Pane from '@/components/ui/Pane';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { SessionInfo } from '@/types';
import { showAlert } from '@/utils/dialog';
import { formatRelative } from '@/utils/format';
import { describeUserAgent } from '@/utils/userAgent';

const activity = (session: SessionInfo) => {
  const ago = formatRelative(session.last_seen_at || session.created_at);
  return ago === 'только что' ? 'Активна сейчас' : `Активна ${ago}`;
};

export default function SessionsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const logout = useAuthStore((s) => s.logout);
  const [busy, setBusy] = useState<number | 'others' | null>(null);

  const list = useResource<SessionInfo[]>(
    () =>
      apiService
        .sessions()
        .then((r) => [...(r.data.sessions ?? [])].sort((a, b) => Number(b.current) - Number(a.current))),
    [],
    { errorMessage: 'Не удалось загрузить сессии' },
  );
  const sessions = list.data ?? [];

  const run = async (key: number | 'others', action: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await action();
      await list.reload();
    } catch {
      showAlert('Не удалось завершить сессию', 'Проверьте соединение и попробуйте ещё раз.');
    } finally {
      setBusy(null);
    }
  };

  const revoke = (session: SessionInfo) => {
    if (!session.current) {
      run(session.id, () => apiService.revokeSession(session.id));
      return;
    }
    showAlert('Завершить сессию на этом устройстве?', 'Вы выйдете из аккаунта.', [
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
  };

  return (
    <Pane
      title="Активные сессии"
      description="Устройства, на которых выполнен вход в ваш аккаунт. Вы можете завершить любую сессию."
    >
      <ScreenState
        loading={list.loading && !list.data}
        error={list.error}
        empty={sessions.length === 0}
        emptyText="Нет активных сессий"
        emptyIcon="desktop"
        onRetry={list.reload}
      >
        {sessions.map((session) => {
          const { mobile, label } = describeUserAgent(session.user_agent);
          return (
            <View key={session.id} style={[styles.card, session.current && styles.current]}>
              <View style={[styles.icon, session.current && styles.currentIcon]}>
                <Icon
                  name={mobile ? 'mobile' : 'desktop'}
                  size={20}
                  color={session.current ? theme.accent : theme.textSoft}
                />
              </View>
              <View style={styles.info}>
                <Text style={styles.device}>{label}</Text>
                {session.current ? <Text style={styles.tag}>это устройство</Text> : null}
                <Text style={styles.meta}>
                  {[activity(session), session.ip].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Press
                accessibilityLabel={session.current ? 'Выйти на этом устройстве' : `Завершить: ${label}`}
                disabled={busy !== null}
                hitSlop={6}
                style={styles.revoke}
                onPress={() => revoke(session)}
              >
                <Icon name="logout" size={16} color={theme.danger} />
              </Press>
            </View>
          );
        })}
        {sessions.length > 1 ? (
          <SettingRow
            label="Завершить остальные сессии"
            description="Выйти со всех устройств, кроме текущего"
            last
          >
            <Button
              label="Завершить все"
              kind="danger"
              size="small"
              busy={busy === 'others'}
              onPress={() => run('others', () => apiService.revokeOtherSessions())}
            />
          </SettingRow>
        ) : null}
      </ScreenState>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      marginBottom: 10,
      paddingVertical: 13,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: withAlpha(t.card, 0.7),
    },
    current: { borderColor: withAlpha(t.accent, 0.42), backgroundColor: withAlpha(t.accent, 0.16) },
    icon: {
      width: 42,
      height: 42,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.hover,
    },
    currentIcon: { backgroundColor: withAlpha(t.accent, 0.16) },
    info: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 4 },
    device: { color: t.text, fontSize: 13.5, lineHeight: 20, fontWeight: '800' },
    tag: {
      overflow: 'hidden',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 5,
      color: t.accent,
      backgroundColor: withAlpha(t.accent, 0.15),
      fontSize: 10,
      lineHeight: 15,
      fontWeight: '800',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    meta: { color: t.muted, fontSize: 11.5, lineHeight: 17, fontWeight: '600' },
    revoke: {
      width: 36,
      height: 36,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(t.danger, 0.12),
    },
  });
