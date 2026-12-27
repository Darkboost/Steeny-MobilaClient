import { StyleSheet, View } from 'react-native';
import ScreenState from '@/components/ScreenState';
import { SettingRow } from '@/components/settings/parts';
import Pane from '@/components/ui/Pane';
import { Text } from '@/components/ui/Text';
import Toggle from '@/components/ui/Toggle';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { PrivacySettings } from '@/types';
import { showAlert } from '@/utils/dialog';

const FIELDS: { key: keyof PrivacySettings; label: string; description: string }[] = [
  {
    key: 'profile_public',
    label: 'Открытый профиль',
    description: 'Разрешить другим открывать информацию профиля',
  },
  {
    key: 'searchable',
    label: 'Показывать в поиске',
    description: 'Другие смогут найти аккаунт по юзернейму',
  },
  { key: 'show_uid', label: 'Показывать UID', description: 'Отображать номер аккаунта в профиле' },
  {
    key: 'show_registered_at',
    label: 'Дата регистрации',
    description: 'Показывать, когда вы присоединились к Steeny',
  },
  {
    key: 'show_stats',
    label: 'Статистика',
    description: 'Время в приложении, прослушивания и число треков',
  },
  {
    key: 'show_favorite_track',
    label: 'Любимый трек',
    description: 'Показывать самый часто прослушиваемый трек',
  },
  {
    key: 'show_playlists',
    label: 'Публичные плейлисты',
    description: 'Показывать ваши открытые плейлисты в профиле',
  },
  {
    key: 'show_comments',
    label: 'Показывать комментарии',
    description: 'Стена комментариев в конце профиля видна другим',
  },
  {
    key: 'allow_comments',
    label: 'Разрешить комментарии',
    description: 'Другие смогут оставлять записи. Выключите, чтобы закрыть стену: старые записи останутся',
  },
];

/** These two work on their own; the rest describe an open profile. */
const INDEPENDENT: (keyof PrivacySettings)[] = ['profile_public', 'searchable'];

export default function PrivacyScreen() {
  const styles = useThemedStyles(createStyles);
  const resource = useResource<PrivacySettings>(
    () => apiService.privacy().then((r) => r.data),
    [],
    { errorMessage: 'Не удалось загрузить настройки' },
  );
  const settings = resource.data;

  const toggle = async (key: keyof PrivacySettings, value: boolean) => {
    // Optimistic: switches must feel instant, revert on failure.
    resource.setData((prev) => (prev ? { ...prev, [key]: value } : prev));
    try {
      await apiService.updatePrivacy({ [key]: value });
    } catch {
      resource.setData((prev) => (prev ? { ...prev, [key]: !value } : prev));
      showAlert('Не удалось сохранить', 'Проверьте соединение и попробуйте ещё раз.');
    }
  };

  return (
    <Pane title="Приватность профиля">
      <ScreenState loading={resource.loading} error={resource.error} onRetry={resource.reload}>
        <View style={styles.summary}>
          <Text style={styles.summaryText}>
            Страница профиля служит предпросмотром для гостей: скрытые здесь данные не отображаются и
            вам.
          </Text>
        </View>
        {settings
          ? FIELDS.map(({ key, label, description }, index) => {
              const off = !settings.profile_public && !INDEPENDENT.includes(key);
              return (
                <SettingRow
                  key={key}
                  label={label}
                  description={description}
                  dimmed={off}
                  last={index === FIELDS.length - 1}
                >
                  <Toggle
                    label={label}
                    value={settings[key]}
                    disabled={off}
                    onChange={(value) => toggle(key, value)}
                  />
                </SettingRow>
              );
            })
          : null}
      </ScreenState>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    summary: {
      padding: 15,
      marginBottom: 8,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: withAlpha(t.accent, 0.18),
      backgroundColor: withAlpha(t.accent, 0.07),
    },
    summaryText: { color: t.muted, fontSize: 12, lineHeight: 17.5, fontWeight: '600' },
  });
