import { useCallback, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SettingCard, SettingNote, SettingRow } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import Pane from '@/components/ui/Pane';
import { Text } from '@/components/ui/Text';
import Toggle from '@/components/ui/Toggle';
import { showTestPush } from '@/services/push';
import { usePushStore } from '@/store/pushStore';
import { useThemedStyles, withAlpha, type Theme } from '@/theme';
import { showAlert } from '@/utils/dialog';

const STATUS_TEXT: Record<string, string> = {
  granted: 'Разрешены в системе',
  denied: 'Запрещены в настройках устройства',
  undetermined: 'Разрешение ещё не запрошено',
  unavailable: 'Недоступны на этом устройстве',
};

/** Client-side notifications: polled while the app runs, delivered locally. */
export default function NotificationsSettingsScreen() {
  const styles = useThemedStyles(createStyles);
  const hydrated = usePushStore((s) => s.hydrated);
  const enabled = usePushStore((s) => s.enabled);
  const messages = usePushStore((s) => s.messages);
  const support = usePushStore((s) => s.support);
  const permission = usePushStore((s) => s.permission);
  const setEnabled = usePushStore((s) => s.setEnabled);
  const setMessages = usePushStore((s) => s.setMessages);
  const setSupport = usePushStore((s) => s.setSupport);
  const [testing, setTesting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void usePushStore.getState().hydrate().catch(() => {});
      if (Platform.OS !== 'web') {
        void usePushStore.getState().refreshPermission().catch(() => {});
      }
    }, []),
  );

  const granted = permission === 'granted';

  const toggleEnabled = async (value: boolean) => {
    setEnabled(value);
    if (!value || Platform.OS === 'web') return;
    const state = usePushStore.getState();
    if (state.permission !== 'undetermined') return;
    const next = await state.requestPermission().catch(() => state.permission);
    if (next === 'denied') {
      showAlert(
        'Уведомления запрещены',
        'Разрешите уведомления в системных настройках приложения.',
      );
    }
  };

  const requestPermission = async () => {
    const next = await usePushStore.getState().requestPermission().catch(() => 'denied' as const);
    if (next === 'denied') {
      showAlert(
        'Уведомления запрещены',
        'Разрешите уведомления в системных настройках приложения.',
      );
    }
  };

  const test = async () => {
    if (testing) return;
    setTesting(true);
    const ok = await showTestPush();
    setTesting(false);
    if (!ok) showAlert('Не удалось показать уведомление', 'Проверьте разрешение в настройках устройства.');
  };

  if (Platform.OS === 'web') {
    return (
      <Pane
        title="Уведомления"
        description="Всплывающие уведомления о новых событиях Steeny."
      >
        <SettingCard>
          <Text style={styles.webNote}>
            Уведомления работают в мобильном приложении для Android и iOS. В браузере баннеры
            системы не показываются — новые события видны в разделе «Уведомления» и в поддержке.
          </Text>
        </SettingCard>
      </Pane>
    );
  }

  return (
    <Pane
      title="Уведомления"
      description="Приложение само проверяет новые события и показывает их как уведомления телефона."
    >
      <SettingCard title="Системный доступ">
        <SettingRow
          label="Разрешение"
          description={STATUS_TEXT[permission] ?? STATUS_TEXT.unavailable}
          last
        />
        <View style={styles.actions}>
          {permission === 'denied' ? (
            <Button
              label="Открыть настройки"
              icon="shield"
              kind="soft"
              size="small"
              onPress={() => void Linking.openSettings().catch(() => {})}
            />
          ) : null}
          {permission === 'undetermined' ? (
            <Button
              label="Разрешить уведомления"
              icon="bell"
              kind="soft"
              size="small"
              onPress={() => void requestPermission()}
            />
          ) : null}
          {granted ? (
            <Button
              label="Проверить уведомление"
              icon="bell"
              kind="soft"
              size="small"
              busy={testing}
              disabled={!enabled || !hydrated}
              onPress={() => void test()}
            />
          ) : null}
        </View>
      </SettingCard>

      <SettingCard title="Что присылать">
        <SettingRow
          label="Уведомления"
          description="Проверять новые события, пока приложение открыто"
        >
          <Toggle label="Уведомления" value={enabled} onChange={(value) => void toggleEnabled(value)} />
        </SettingRow>
        <SettingRow
          label="Аккаунт"
          description="Комментарии, ответы, оценки, сохранения и новости"
          dimmed={!enabled}
        >
          <Toggle
            label="Уведомления аккаунта"
            value={messages}
            disabled={!enabled}
            onChange={setMessages}
          />
        </SettingRow>
        <SettingRow
          label="Поддержка"
          description="Ответы команды в ваших обращениях"
          last
          dimmed={!enabled}
        >
          <Toggle
            label="Уведомления поддержки"
            value={support}
            disabled={!enabled}
            onChange={setSupport}
          />
        </SettingRow>
        <SettingNote>
          Слежение работает, пока приложение открыто или недавно активно. Если система полностью
          закрыла приложение, уведомления о пропущенных событиях придут без лишнего шума при
          следующем запуске. Серверная доставка push-сообщений не используется.
        </SettingNote>
      </SettingCard>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
    webNote: {
      color: withAlpha(t.muted, 0.9),
      fontSize: 13,
      lineHeight: 19,
      fontWeight: '600',
    },
  });
