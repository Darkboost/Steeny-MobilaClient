import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import BottomSheet from '@/components/BottomSheet';
import { SettingCard, SettingRow } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import ColorPicker from '@/components/ui/ColorPicker';
import Field from '@/components/ui/Field';
import Icon from '@/components/ui/Icon';
import Pane from '@/components/ui/Pane';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import Toggle from '@/components/ui/Toggle';
import { useThemeStore } from '@/store/themeStore';
import {
  THEME_COLOR_FIELDS,
  THEME_PRESETS,
  useTheme,
  useThemedStyles,
  withAlpha,
  type PresetId,
  type Theme,
  type ThemeColorKey,
} from '@/theme';

const PRESETS = Object.keys(THEME_PRESETS) as PresetId[];
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export default function AppearanceScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const {
    preset,
    colors,
    hidePlayCounts,
    compactRows,
    setPreset,
    setColor,
    resetTheme,
    setHidePlayCounts,
    setCompactRows,
  } = useThemeStore();
  const [editing, setEditing] = useState<ThemeColorKey | null>(null);
  const [draft, setDraft] = useState('#000000');

  const label = THEME_COLOR_FIELDS.find((field) => field.key === editing)?.label ?? '';

  return (
    <Pane
      title="Интерфейс"
      description="Соберите Steeny под себя. Все изменения видны сразу и сохраняются на этом устройстве."
    >
      <SettingCard title="Готовые стили">
        <View style={styles.presets}>
          {PRESETS.map((id) => {
            const { label: name, colors: palette } = THEME_PRESETS[id];
            const active = id === preset;
            return (
              <Press
                key={id}
                accessibilityRole="radio"
                accessibilityLabel={name}
                accessibilityState={{ checked: active }}
                style={[styles.preset, active && styles.presetActive]}
                onPress={() => setPreset(id)}
              >
                <View style={[styles.sample, { backgroundColor: palette.background }]}>
                  <View style={[styles.sampleSide, { backgroundColor: palette.sidebar }]}>
                    <View style={[styles.sampleDot, { backgroundColor: palette.accent }]} />
                  </View>
                  <View style={styles.sampleBody}>
                    <View style={[styles.sampleLine, { backgroundColor: palette.text }]} />
                    <View style={[styles.sampleShort, { backgroundColor: palette.muted }]} />
                    <View style={[styles.sampleCard, { backgroundColor: palette.card }]} />
                  </View>
                </View>
                <Text style={[styles.presetName, active && { color: theme.accent }]} numberOfLines={1}>
                  {name}
                </Text>
              </Press>
            );
          })}
        </View>
      </SettingCard>

      <SettingCard
        title="Цвета"
        note={
          preset === 'custom'
            ? 'Сейчас ваши цвета. Любой готовый стиль заменит их.'
            : `Основа — «${THEME_PRESETS[preset].label}». Измените любой цвет, и тема станет вашей.`
        }
      >
        {THEME_COLOR_FIELDS.map(({ key, label: name }) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${colors[key]}`}
            style={({ pressed }) => [styles.color, pressed && styles.pressed]}
            onPress={() => {
              setDraft(colors[key]);
              setEditing(key);
            }}
          >
            <View style={[styles.swatch, { backgroundColor: colors[key] }]} />
            <Text style={styles.colorName}>{name}</Text>
            <Text style={styles.hex}>{colors[key]}</Text>
            <Icon name="chevron-right" size={14} color={theme.muted} />
          </Pressable>
        ))}
        <Button
          label="Вернуть Steeny Classic"
          icon="refresh"
          kind="soft"
          size="small"
          disabled={preset === 'classic'}
          style={styles.reset}
          onPress={resetTheme}
        />
      </SettingCard>

      <SettingCard title="Списки треков">
        <SettingRow
          label="Скрывать счётчики прослушиваний"
          description="Убрать число прослушиваний в списках треков"
        >
          <Toggle
            label="Скрывать счётчики прослушиваний"
            value={hidePlayCounts}
            onChange={setHidePlayCounts}
          />
        </SettingRow>
        <SettingRow label="Компактные строки" description="Плотнее расположить треки в списках" last>
          <Toggle label="Компактные строки" value={compactRows} onChange={setCompactRows} />
        </SettingRow>
      </SettingCard>

      <BottomSheet visible={editing !== null} title={label} onClose={() => setEditing(null)}>
        <ColorPicker value={HEX_COLOR.test(draft) ? draft : '#000000'} onChange={setDraft} />
        <View style={styles.hexField}>
          <Field
            value={draft}
            onChangeText={(text) => setDraft(text.startsWith('#') ? text : `#${text}`)}
            placeholder="#a78bfa"
            accessibilityLabel="Цвет в виде HEX"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={7}
          />
        </View>
        <Button
          label="Применить"
          disabled={!HEX_COLOR.test(draft)}
          onPress={() => {
            if (editing) setColor(editing, draft);
            setEditing(null);
          }}
        />
      </BottomSheet>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    preset: {
      flexBasis: '30%',
      flexGrow: 1,
      padding: 6,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: t.border,
    },
    presetActive: { borderColor: t.accent, backgroundColor: withAlpha(t.accent, 0.12) },
    sample: { height: 58, flexDirection: 'row', overflow: 'hidden', borderRadius: 8 },
    sampleSide: { width: 20, alignItems: 'center', paddingTop: 7 },
    sampleDot: { width: 9, height: 9, borderRadius: 3 },
    sampleBody: { flex: 1, gap: 5, padding: 7 },
    sampleLine: { width: '70%', height: 4, borderRadius: 2 },
    sampleShort: { width: '45%', height: 4, borderRadius: 2 },
    sampleCard: { flex: 1, borderRadius: 4 },
    presetName: {
      color: t.text,
      fontSize: 11.5,
      lineHeight: 16,
      fontWeight: '800',
      textAlign: 'center',
      marginTop: 6,
    },
    color: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginHorizontal: -8,
      paddingHorizontal: 8,
      borderRadius: 10,
    },
    pressed: { backgroundColor: t.hover },
    swatch: { width: 28, height: 28, borderRadius: 9, borderWidth: 1, borderColor: t.borderStrong },
    colorName: { flex: 1, color: t.text, fontSize: 13.5, fontWeight: '800' },
    hex: { color: t.muted, fontSize: 12, fontWeight: '700' },
    reset: { alignSelf: 'flex-start', marginTop: 10 },
    hexField: { marginTop: 16 },
  });
