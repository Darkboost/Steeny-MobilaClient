import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SingerPreview } from '@/components/settings/SingerPreview';
import { Chips, SettingCard, SettingNote, SettingRow } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import Pane from '@/components/ui/Pane';
import Press from '@/components/ui/Press';
import Slider from '@/components/ui/Slider';
import { Text } from '@/components/ui/Text';
import Toggle from '@/components/ui/Toggle';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { useSingerStore } from '@/store/singerStore';
import { useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { SubscriptionStatus } from '@/types';
import { openPlusCheckout } from '@/utils/plus';
import {
  SINGER_CONTRASTS,
  SINGER_EFFECTS,
  SINGER_OFFSET_LIMIT,
  type SingerContrast,
  type SingerEffect,
  type SingerSettings,
} from '@/utils/singer';

const EFFECT_INFO: Record<SingerEffect, { name: string; desc: string }> = {
  fill: { name: 'Заливка', desc: 'свет плавно проходит по слову' },
  lift: { name: 'Подъём', desc: 'заливка, и слово чуть приподнимается' },
  fade: { name: 'Проявление', desc: 'слово мягко вспыхивает целиком' },
  neon: { name: 'Неон', desc: 'заливка с неоновым свечением' },
  haze: { name: 'Дымка', desc: 'слово выходит из размытия' },
  pop: { name: 'Пульс', desc: 'короткий толчок на каждом слове' },
};

const CONTRAST_LABELS: Record<SingerContrast, string> = {
  soft: 'Мягкий',
  normal: 'Обычный',
  deep: 'Глубокий',
};

/** «Lyrica Singer v1»: how word-by-word lyrics look. A Steeny Plus setting. */
export default function SingerSettingsScreen() {
  const styles = useThemedStyles(createStyles);
  const isPlus = useAuthStore((s) => Boolean(s.user?.is_plus));
  const settings = useSingerStore((s) => s.settings);
  const storeUpdate = useSingerStore((s) => s.update);
  const [billing, setBilling] = useState<SubscriptionStatus | null>(null);

  useEffect(() => {
    let alive = true;
    apiService.subscriptionStatus()
      .then(({ data }) => alive && setBilling(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Before billing starts, the backend opens Singer to everyone; otherwise
  // the look is editable only for Plus (mirrors the web player's syncLock).
  const locked = billing ? Boolean(billing.billing_enabled && !billing.active) : !isPlus;
  const update = (patch: Partial<SingerSettings>) => {
    if (!locked) storeUpdate(patch);
  };

  return (
    <Pane
      title="Lyrica Singer v1"
      description="Каждое слово загорается ровно тогда, когда его поют. Выберите, как оно будет выглядеть."
    >
      {locked ? (
        <SettingCard>
          <Text style={styles.lockText}>
            Пословная подсветка работает для текстов, синхронизированных Lyrica v1.1, и входит в Steeny Plus.
          </Text>
          <Button
            label="Посмотреть Steeny Plus"
            icon="sparkle"
            size="small"
            onPress={() => openPlusCheckout('Lyrica Singer v1')}
          />
        </SettingCard>
      ) : null}

      <View style={locked && styles.dimmed}>
        <SingerPreview settings={settings} />

        <SettingCard>
          <SettingRow
            label="Пословная синхронизация"
            description="Подсвечивать каждое слово в момент, когда его поют"
            last
          >
            <Toggle
              label="Пословная синхронизация"
              value={settings.enabled}
              disabled={locked}
              onChange={(enabled) => update({ enabled })}
            />
          </SettingRow>
        </SettingCard>

        <SettingCard title="Эффект появления слов" note="Как слово загорается, когда до него доходит песня">
          <View style={styles.effects}>
            {SINGER_EFFECTS.map((effect) => {
              const on = settings.effect === effect;
              const info = EFFECT_INFO[effect];
              return (
                <Press
                  key={effect}
                  disabled={locked}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: locked }}
                  accessibilityLabel={`${info.name}. ${info.desc}`}
                  style={[styles.effect, on && styles.effectOn]}
                  onPress={() => update({ effect })}
                >
                  <Text style={[styles.effectName, on && styles.effectNameOn]}>{info.name}</Text>
                  <Text style={styles.effectDesc}>{info.desc}</Text>
                </Press>
              );
            })}
          </View>
        </SettingCard>

        <SettingCard title="Контраст слов" note="Насколько приглушены слова, до которых песня ещё не дошла">
          <Chips
            options={SINGER_CONTRASTS.map((id) => ({ id, label: CONTRAST_LABELS[id] }))}
            selected={[settings.contrast]}
            onPress={(contrast) => update({ contrast: contrast as SingerContrast })}
          />
        </SettingCard>

        <SettingCard>
          <SettingRow
            label="Свечение спетых слов"
            description="Лёгкий ореол цвета темы вокруг уже спетых слов"
          >
            <Toggle
              label="Свечение спетых слов"
              value={settings.glow}
              disabled={locked}
              onChange={(glow) => update({ glow })}
            />
          </SettingRow>
          <SettingRow
            label="Протяжные слова"
            description="Долгая нота слегка увеличивает слово, пока она звучит"
          >
            <Toggle
              label="Протяжные слова"
              value={settings.sustain}
              disabled={locked}
              onChange={(sustain) => update({ sustain })}
            />
          </SettingRow>
          <SettingRow
            label="Фокус на строке"
            description="Остальные строки уходят в размытие, следующая остаётся читаемой"
            last
          >
            <Toggle
              label="Фокус на строке"
              value={settings.focus}
              disabled={locked}
              onChange={(focus) => update({ focus })}
            />
          </SettingRow>
        </SettingCard>

        <SettingCard title="Сдвиг слов" note="Если звук приходит с задержкой (Bluetooth), сдвиньте вправо — слова загорятся позже">
          <View style={styles.offset}>
            <Text style={styles.end}>−{SINGER_OFFSET_LIMIT} мс</Text>
            <Slider
              label="Сдвиг слов"
              value={settings.offset}
              min={-SINGER_OFFSET_LIMIT}
              max={SINGER_OFFSET_LIMIT}
              step={10}
              onChange={(offset) => update({ offset })}
            />
            <Text style={styles.end}>+{SINGER_OFFSET_LIMIT} мс</Text>
          </View>
          <SettingNote>
            {settings.offset > 0 ? `+${settings.offset}` : settings.offset} мс
          </SettingNote>
        </SettingCard>
      </View>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    dimmed: { opacity: 0.55 },
    lockText: {
      color: withAlpha(t.muted, 0.9),
      fontSize: 13,
      lineHeight: 19,
      fontWeight: '600',
      marginBottom: 12,
    },
    effects: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    effect: {
      width: '48%',
      flexGrow: 1,
      minHeight: 66,
      justifyContent: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: withAlpha(t.text, 0.09),
      backgroundColor: withAlpha(t.text, 0.025),
    },
    effectOn: {
      borderColor: withAlpha(t.accent, 0.55),
      backgroundColor: withAlpha(t.accent, 0.1),
    },
    effectName: { color: t.text, fontSize: 12.5, lineHeight: 17, fontWeight: '800', textAlign: 'center' },
    effectNameOn: { color: t.accentSoft },
    effectDesc: {
      color: withAlpha(t.muted, 0.8),
      fontSize: 10.5,
      lineHeight: 14,
      fontWeight: '600',
      textAlign: 'center',
    },
    offset: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    end: { color: withAlpha(t.muted, 0.85), fontSize: 11, fontWeight: '700' },
  });
