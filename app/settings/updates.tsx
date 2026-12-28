import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SettingCard, SettingRow } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import Pane from '@/components/ui/Pane';
import { Text } from '@/components/ui/Text';
import {
  checkForUpdateDetailed,
  currentVersion,
  downloadAndInstallUpdate,
  UPDATE_REPO,
  type UpdateInfo,
} from '@/services/updater';
import { useThemedStyles, withAlpha, type Theme } from '@/theme';

const HOW_IT_WORKS = [
  {
    title: 'Сборка',
    description: 'Каждая версия публикуется в GitHub Releases вместе с APK-файлом.',
  },
  {
    title: 'Проверка',
    description: 'Приложение сравнивает свою версию с последним релизом.',
  },
  {
    title: 'Установка',
    description: 'APK скачивается, и открывается системный установщик. Переносить файл вручную не нужно.',
  },
];

export default function SettingsUpdatesScreen() {
  const styles = useThemedStyles(createStyles);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState(0);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [notice, setNotice] = useState('Нажмите «Проверить», чтобы сравнить с последним релизом');

  const check = async () => {
    setChecking(true);
    setUpdate(null);
    try {
      const { update: found, error } = await checkForUpdateDetailed();
      setUpdate(found);
      setNotice(
        error
          ? 'Не удалось проверить обновления'
          : found
            ? `Доступна версия ${found.version}`
            : 'Новых версий не нашлось',
      );
    } catch {
      setNotice('Не удалось проверить обновления');
    } finally {
      setChecking(false);
    }
  };

  const install = async () => {
    if (!update) return;
    setInstalling(true);
    setProgress(0);
    try {
      await downloadAndInstallUpdate(update.url, setProgress);
      setNotice('Установщик открыт — подтвердите установку');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось установить обновление');
    } finally {
      setInstalling(false);
    }
  };

  return (
    <Pane title="Обновления">
      <SettingCard title="Версия">
        <SettingRow label={`Steeny ${currentVersion()}`} description={notice} last>
          <Button label="Проверить" kind="soft" size="small" busy={checking} disabled={installing} onPress={check} />
        </SettingRow>
      </SettingCard>

      {update ? (
        <SettingCard title={`Версия ${update.version}`}>
          {update.notes ? (
            <Text style={styles.notes} numberOfLines={12}>
              {update.notes}
            </Text>
          ) : null}
          {installing ? (
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
              style={styles.track}
            >
              <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          ) : null}
          <Button
            label={installing ? `Скачивание ${Math.round(progress * 100)}%` : 'Скачать и установить'}
            icon="download"
            busy={installing}
            onPress={install}
          />
        </SettingCard>
      ) : null}

      <SettingCard title="Как это работает">
        {HOW_IT_WORKS.map(({ title, description }, index) => (
          <SettingRow
            key={title}
            label={title}
            description={description}
            last={index === HOW_IT_WORKS.length - 1}
          />
        ))}
      </SettingCard>
      <Text style={styles.repo}>github.com/{UPDATE_REPO}</Text>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    notes: { color: t.textSoft, fontSize: 13, lineHeight: 19.5, marginBottom: 14 },
    track: {
      height: 5,
      overflow: 'hidden',
      borderRadius: 3,
      marginBottom: 14,
      backgroundColor: withAlpha(t.text, 0.14),
    },
    fill: { height: 5, borderRadius: 3, backgroundColor: t.accent },
    repo: { color: withAlpha(t.muted, 0.7), fontSize: 11.5, textAlign: 'center', marginTop: 4 },
  });
