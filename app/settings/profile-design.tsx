import { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import BottomSheet from '@/components/BottomSheet';
import ScreenState from '@/components/ScreenState';
import { SettingCard, SettingNote, SettingRow } from '@/components/settings/parts';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import ColorPicker from '@/components/ui/ColorPicker';
import Field from '@/components/ui/Field';
import Icon from '@/components/ui/Icon';
import Pane from '@/components/ui/Pane';
import Press from '@/components/ui/Press';
import Slider from '@/components/ui/Slider';
import { Text } from '@/components/ui/Text';
import Toggle from '@/components/ui/Toggle';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { ThemeColorsProvider, useTheme, useThemedStyles, type Theme } from '@/theme';
import type { ProfileCustomization, ProfileElements, ProfileLayout } from '@/types';
import { errorText } from '@/utils/errors';
import {
  PROFILE_ELEMENT_KEYS,
  PROFILE_ELEMENT_LABELS,
  PROFILE_THEME_DEFAULTS,
  normalizeProfileCustomization,
  profileBlock,
  profileColors,
} from '@/utils/profileTheme';
import { pickImageForm } from '@/utils/upload';
import { absoluteUrl } from '@/utils/url';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const PRESETS: { label: string; theme: Partial<ProfileCustomization> }[] = [
  {
    label: 'Ночная',
    theme: {
      background_color: '#080706',
      accent_color: '#9b7af7',
      text_color: '#f4efe9',
      muted_text_color: '#aa9f94',
      card_color: null,
      border_color: null,
    },
  },
  {
    label: 'Тёплая',
    theme: {
      background_color: '#1a120b',
      accent_color: '#ff9f5a',
      text_color: '#fff4e6',
      muted_text_color: '#c9b8a6',
      card_color: '#241910',
      border_color: '#ff9f5a',
    },
  },
  {
    label: 'Морская',
    theme: {
      background_color: '#07131a',
      accent_color: '#4fc3f7',
      text_color: '#e8f7ff',
      muted_text_color: '#9bb8c4',
      card_color: '#0d1f29',
      border_color: '#4fc3f7',
    },
  },
  {
    label: 'Лес',
    theme: {
      background_color: '#07140d',
      accent_color: '#7bd88f',
      text_color: '#eefbf0',
      muted_text_color: '#a3bfa8',
      card_color: '#0d2115',
      border_color: '#7bd88f',
    },
  },
  {
    label: 'Графит',
    theme: {
      background_color: '#101012',
      accent_color: '#c9c9cf',
      text_color: '#f5f5f7',
      muted_text_color: '#a0a0a8',
      card_color: '#1b1b1f',
      border_color: '#5a5a63',
    },
  },
];

type ColorKey =
  | 'background_color'
  | 'accent_color'
  | 'text_color'
  | 'muted_text_color'
  | 'card_color'
  | 'border_color';

const COLORS: { key: ColorKey; label: string }[] = [
  { key: 'background_color', label: 'Фон' },
  { key: 'accent_color', label: 'Акцент' },
  { key: 'text_color', label: 'Текст' },
  { key: 'muted_text_color', label: 'Вторичный текст' },
  { key: 'card_color', label: 'Карточки' },
  { key: 'border_color', label: 'Рамка' },
];

const SIZES: {
  key: 'avatar_size' | 'radius' | 'gap' | 'font_size' | 'banner_height';
  label: string;
  min: number;
  max: number;
  step: number;
}[] = [
  { key: 'avatar_size', label: 'Аватар', min: 48, max: 160, step: 4 },
  { key: 'banner_height', label: 'Высота баннера', min: 0, max: 480, step: 20 },
  { key: 'radius', label: 'Скругление блоков', min: 0, max: 40, step: 2 },
  { key: 'gap', label: 'Отступы внутри', min: 0, max: 40, step: 2 },
  { key: 'font_size', label: 'Размер текста', min: 11, max: 22, step: 1 },
];

export default function ProfileDesignScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const user = useAuthStore((s) => s.user);
  const resource = useResource<ProfileCustomization>(
    () => apiService.profileCustomization().then((r) => r.data),
    [],
    { errorMessage: 'Не удалось загрузить оформление профиля' },
  );

  const [draft, setDraft] = useState<ProfileCustomization | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);

  const design = draft ?? (resource.data ? normalizeProfileCustomization(resource.data) : null);

  const patch = (value: Partial<ProfileCustomization>) => {
    if (!design) return;
    setDraft({ ...design, ...value });
    setStatus(null);
  };

  const patchLayout = (value: Partial<ProfileLayout>) => {
    if (!design) return;
    setDraft({ ...design, layout: { ...design.layout, ...value } });
    setStatus(null);
  };

  const patchElement = (key: keyof ProfileElements, value: boolean) => {
    if (!design) return;
    setDraft({ ...design, elements: { ...design.elements, [key]: value } });
    setStatus(null);
  };

  // The picture is stored at once, so «Отменить» must not bring the old one back.
  const showBackground = (background_url: string | null) => {
    resource.setData((prev) => (prev ? { ...prev, background_url } : prev));
    setDraft((prev) => (prev ? { ...prev, background_url } : prev));
  };

  const pickBackground = async () => {
    if (uploading) return;
    setUploading(true);
    setStatus(null);
    try {
      const form = await pickImageForm({
        aspect: [16, 9],
        name: 'profile-background.jpg',
        quality: 0.9,
      });
      if (!form) return;
      const res = await apiService.uploadProfileBackground(form);
      showBackground(res.data.background_url);
      setStatus({ text: 'Фон обновлён', ok: true });
    } catch (e) {
      setStatus({ text: errorText(e, 'Не удалось загрузить фон'), ok: false });
    } finally {
      setUploading(false);
    }
  };

  const removeBackground = async () => {
    if (uploading || !design) return;
    setUploading(true);
    setStatus(null);
    try {
      await apiService.deleteProfileBackground();
      showBackground(null);
      setStatus({ text: 'Фон удалён', ok: true });
    } catch (e) {
      setStatus({ text: errorText(e, 'Не удалось удалить фон'), ok: false });
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!design || saving) return;
    setSaving(true);
    setStatus(null);
    try {
      const res = await apiService.updateProfileCustomization({
        background_color: design.background_color,
        card_color: design.card_color,
        border_color: design.border_color,
        accent_color: design.accent_color,
        text_color: design.text_color,
        muted_text_color: design.muted_text_color,
        content_opacity: design.content_opacity,
        elements: design.elements,
        layout: {
          avatar_size: design.layout.avatar_size,
          radius: design.layout.radius,
          gap: design.layout.gap,
          font_size: design.layout.font_size,
          banner_height: design.layout.banner_height,
        },
      });
      const saved = normalizeProfileCustomization(res.data);
      setDraft(null);
      resource.setData(saved);
      setStatus({ text: 'Оформление сохранено', ok: true });
    } catch (e) {
      setStatus({ text: errorText(e, 'Не удалось сохранить оформление'), ok: false });
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    if (!design) return;
    setDraft({
      ...PROFILE_THEME_DEFAULTS,
      elements: { ...PROFILE_THEME_DEFAULTS.elements },
      layout: { ...PROFILE_THEME_DEFAULTS.layout },
      background_url: design.background_url,
    });
    setStatus({ text: 'Сброшено — нажмите «Сохранить»', ok: true });
  };

  const [editing, setEditing] = useState<ColorKey | null>(null);
  const [color, setColor] = useState('#000000');

  const footer = design ? (
    <>
      {status ? (
        <Text style={[styles.status, !status.ok && { color: theme.danger }]} numberOfLines={2}>
          {status.text}
        </Text>
      ) : null}
      <Button
        label="Отменить"
        kind="soft"
        size="small"
        disabled={!draft || saving}
        onPress={() => {
          setDraft(null);
          setStatus(null);
        }}
      />
      <Button label="Сохранить" size="small" busy={saving} disabled={!draft} onPress={save} />
    </>
  ) : null;

  return (
    <Pane title="Оформление профиля" footer={footer}>
      <ScreenState
        loading={resource.loading && !design}
        error={design ? null : resource.error}
        onRetry={resource.reload}
      >
        {design ? (
          <>
            <Preview design={design} name={user?.username} avatar={user?.avatar_url} />

            <SettingCard title="Фон" note="Сервер обрежет изображение до 1920×1080. Не больше 17 МБ.">
              <View style={styles.buttons}>
                <Button
                  label={design.background_url ? 'Заменить' : 'Загрузить'}
                  icon="image"
                  kind="soft"
                  size="small"
                  busy={uploading}
                  onPress={pickBackground}
                />
                {design.background_url ? (
                  <Button
                    label="Удалить"
                    kind="danger"
                    size="small"
                    disabled={uploading}
                    onPress={removeBackground}
                  />
                ) : null}
              </View>
            </SettingCard>

            <SettingCard title="Палитра">
              <View style={styles.presets}>
                {PRESETS.map((preset) => (
                  <Press
                    key={preset.label}
                    accessibilityLabel={`Палитра «${preset.label}»`}
                    style={styles.preset}
                    onPress={() => patch(preset.theme)}
                  >
                    <View style={[styles.sample, { backgroundColor: preset.theme.background_color }]}>
                      <View style={[styles.dot, { backgroundColor: preset.theme.accent_color }]} />
                      <View style={[styles.dot, { backgroundColor: preset.theme.text_color }]} />
                    </View>
                    <Text style={styles.presetName}>{preset.label}</Text>
                  </Press>
                ))}
              </View>
              {COLORS.map(({ key, label }) => {
                const value = design[key];
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}, ${value ?? 'автоматически'}`}
                    style={({ pressed }) => [styles.color, pressed && styles.pressed]}
                    onPress={() => {
                      setColor(value ?? (key === 'card_color' ? profileColors(design).card : design.accent_color));
                      setEditing(key);
                    }}
                  >
                    <View style={[styles.swatch, { backgroundColor: value ?? 'transparent' }]} />
                    <Text style={styles.colorName}>{label}</Text>
                    <Text style={styles.hex}>{value ?? 'авто'}</Text>
                    <Icon name="chevron-right" size={14} color={theme.muted} />
                  </Pressable>
                );
              })}
              <View style={styles.size}>
                <Text style={styles.sizeLabel}>Плотность блоков</Text>
                <Text style={styles.hex}>{design.content_opacity}%</Text>
              </View>
              <Slider
                label="Плотность блоков"
                value={design.content_opacity}
                step={2}
                onChange={(content_opacity) => patch({ content_opacity })}
              />
              <SettingNote>Насколько плотно блоки перекрывают фон профиля.</SettingNote>
            </SettingCard>

            <SettingCard title="Блоки">
              {PROFILE_ELEMENT_KEYS.map((key, index) => (
                <SettingRow
                  key={key}
                  label={PROFILE_ELEMENT_LABELS[key]}
                  last={index === PROFILE_ELEMENT_KEYS.length - 1}
                >
                  <Toggle
                    label={PROFILE_ELEMENT_LABELS[key]}
                    value={design.elements[key]}
                    onChange={(value) => patchElement(key, value)}
                  />
                </SettingRow>
              ))}
            </SettingCard>

            <SettingCard title="Размеры">
              {SIZES.map(({ key, label, ...range }) => (
                <View key={key}>
                  <View style={styles.size}>
                    <Text style={styles.sizeLabel}>{label}</Text>
                    <Text style={styles.hex}>
                      {key === 'banner_height' && design.layout[key] === 0 ? 'авто' : design.layout[key]}
                    </Text>
                  </View>
                  <Slider
                    label={label}
                    value={design.layout[key]}
                    onChange={(value) => patchLayout({ [key]: value })}
                    {...range}
                  />
                </View>
              ))}
            </SettingCard>

            <Button
              label="Сбросить оформление"
              icon="refresh"
              kind="soft"
              disabled={saving}
              onPress={reset}
            />
          </>
        ) : null}
      </ScreenState>

      <BottomSheet
        visible={editing !== null}
        title={COLORS.find((item) => item.key === editing)?.label ?? ''}
        onClose={() => setEditing(null)}
      >
        <ColorPicker value={HEX_COLOR.test(color) ? color : '#000000'} onChange={setColor} />
        <View style={styles.hexField}>
          <Field
            value={color}
            onChangeText={(text) => setColor(text.startsWith('#') ? text : `#${text}`)}
            accessibilityLabel="Цвет в виде HEX"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={7}
          />
        </View>
        <View style={styles.sheetButtons}>
          <Button
            label="Применить"
            disabled={!HEX_COLOR.test(color)}
            onPress={() => {
              if (editing) patch({ [editing]: color.toLowerCase() });
              setEditing(null);
            }}
          />
          {editing === 'card_color' || editing === 'border_color' ? (
            <Button
              label="Подбирать автоматически"
              kind="soft"
              onPress={() => {
                patch({ [editing]: null });
                setEditing(null);
              }}
            />
          ) : null}
        </View>
      </BottomSheet>
    </Pane>
  );
}

/** The top of the profile in the colours being edited. */
function Preview({
  design,
  name,
  avatar,
}: {
  design: ProfileCustomization;
  name?: string;
  avatar?: string | null;
}) {
  const styles = useThemedStyles(createStyles);
  const colors = useMemo(() => profileColors(design), [design]);
  const background = absoluteUrl(design.background_url);
  const scale = design.layout.font_size / 14;
  return (
    <ThemeColorsProvider colors={colors}>
      <View style={[styles.preview, { backgroundColor: colors.background }]}>
        {background ? (
          <Image source={{ uri: background }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : null}
        <View style={[styles.previewCard, profileBlock(design), { gap: design.layout.gap / 2 }]}>
          <Avatar url={avatar} name={name} size={design.layout.avatar_size * 0.7} />
          <Text style={[styles.previewName, { color: colors.text, fontSize: 20 * scale }]}>{name}</Text>
          <Text style={{ color: colors.muted, fontSize: 12.5 * scale, textAlign: 'center' }}>
            Так профиль увидят другие
          </Text>
          <View style={[styles.previewLine, { backgroundColor: colors.accent }]} />
        </View>
      </View>
    </ThemeColorsProvider>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    status: { flex: 1, color: t.success, fontSize: 12, lineHeight: 16, fontWeight: '700' },
    preview: { overflow: 'hidden', marginBottom: 12, padding: 16, borderRadius: 14 },
    previewCard: { alignItems: 'center', padding: 18, borderWidth: 1 },
    previewName: { fontWeight: '800' },
    previewLine: { width: 72, height: 4, borderRadius: 2, marginTop: 4 },
    buttons: { flexDirection: 'row', gap: 8 },
    presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
    preset: { flexGrow: 1, flexBasis: '17%', alignItems: 'center', gap: 6 },
    sample: {
      width: '100%',
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    dot: { width: 11, height: 11, borderRadius: 6 },
    presetName: { color: t.muted, fontSize: 11, fontWeight: '800' },
    color: {
      minHeight: 48,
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
    size: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
    sizeLabel: { color: t.text, fontSize: 13.5, fontWeight: '800' },
    hexField: { marginTop: 16 },
    sheetButtons: { gap: 8 },
  });
