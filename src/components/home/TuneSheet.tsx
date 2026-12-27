import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import BottomSheet from '@/components/BottomSheet';
import { Chips } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { apiService } from '@/services/endpoints';
import { usePlayerStore } from '@/store/playerStore';
import { useThemedStyles, type Theme } from '@/theme';
import type { HomeWave } from '@/types';

type Tuning = HomeWave['tunings'][number];

const GROUPS: { title: string; group: string }[] = [
  { title: 'По характеру', group: 'wave' },
  { title: 'Под настроение', group: 'mood' },
  { title: 'Из вашей музыки', group: 'tag' },
];

/** The listener's tuning, resolved the way the site does it. */
export const currentTuning = (wave: HomeWave): Tuning | undefined => {
  const list = wave.tunings;
  const tag =
    wave.tags?.length === 1
      ? list.find((item) => item.group === 'tag' && item.tag === wave.tags[0])
      : undefined;
  // «Незнакомое» is stored as the familiarity dial rather than as a tuning id.
  const unfamiliar =
    wave.familiarity >= wave.unfamiliar_familiarity
      ? list.find((item) => item.id === 'unfamiliar')
      : undefined;
  return tag ?? unfamiliar ?? list.find((item) => item.id === (wave.tuning || 'any')) ?? list[0];
};

interface Props {
  visible: boolean;
  wave: HomeWave;
  onTuned: (patch: Partial<HomeWave>) => void;
  onClose: () => void;
}

/** «Настроить»: one tap picks the character of the wave and starts it. */
export default function TuneSheet({ visible, wave, onTuned, onClose }: Props) {
  const styles = useThemedStyles(createStyles);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = currentTuning(wave)?.id;

  const choose = async (id: string) => {
    const choice = wave.tunings.find((item) => item.id === id);
    if (!choice || saving) return;
    const unfamiliar = choice.id === 'unfamiliar';
    const tag = choice.group === 'tag' ? choice.tag : undefined;
    // One choice here is one state underneath, so it always writes all three
    // fields: otherwise an old tag would outrank the mood.
    const patch = {
      tuning: unfamiliar || tag ? 'any' : choice.id,
      familiarity: unfamiliar ? wave.unfamiliar_familiarity || 85 : 50,
      tags: tag ? [tag] : [],
    };
    setSaving(id);
    setError(null);
    try {
      const { data } = await apiService.waveSettings();
      await apiService.updateWaveSettings({ ...data.settings, ...patch });
      onTuned(patch);
      onClose();
      usePlayerStore.getState().startWave().catch(() => {});
    } catch {
      setError('Не удалось настроить волну. Попробуйте ещё раз.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      title="Настроить волну"
      subtitle="Выберите, какой она будет сейчас"
      onClose={onClose}
    >
      {GROUPS.map(({ title, group }) => {
        const options = wave.tunings.filter((item) => item.group === group);
        if (!options.length) return null;
        return (
          <View key={group} style={styles.group}>
            <Text style={styles.title}>{title}</Text>
            <Chips options={options} selected={[saving ?? current ?? '']} onPress={choose} />
          </View>
        );
      })}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        label="Все настройки волны"
        icon="sliders"
        kind="soft"
        style={styles.more}
        onPress={() => {
          onClose();
          router.push('/wave-settings');
        }}
      />
    </BottomSheet>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    group: { marginTop: 4, marginBottom: 16 },
    title: { color: t.muted, fontSize: 12.5, lineHeight: 17, fontWeight: '800', marginBottom: 9 },
    error: { color: t.danger, fontSize: 13, lineHeight: 18, marginBottom: 12 },
    more: { marginTop: 4 },
  });
