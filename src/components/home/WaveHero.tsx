import { useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import TuneSheet, { currentTuning } from '@/components/home/TuneSheet';
import WaveAura from '@/components/home/WaveAura';
import { useOnScreen } from '@/hooks/useClip';
import Gradient from '@/components/ui/Gradient';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { usePlayerStore } from '@/store/playerStore';
import { DISPLAY, useThemedStyles, withAlpha, useTheme, type Theme } from '@/theme';
import type { HomeWave } from '@/types';

/** One line describing how the running wave was built. */
const WAVE_SOURCES: Record<string, string> = {
  content: 'Подборка по вашему вкусу',
  content_mixed: 'По вкусу и новинкам',
  mixed: 'Ваш вкус и новые треки',
  wave: 'Треки из вашей библиотеки',
  external: 'Новинки со стримингов',
  popular: 'Популярное сейчас',
};

interface Props {
  wave?: HomeWave;
  onTuned: (patch: Partial<HomeWave>) => void;
  /** The greeting, which sits on the same glow. */
  children: ReactNode;
}

/** The top of the home screen: one big button that starts the listener's own endless wave. */
export default function WaveHero({ wave, onTuned, children }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const onScreen = useOnScreen();
  const [tuning, setTuning] = useState(false);
  const waveActive = usePlayerStore((s) => s.waveActive);
  const waveLoading = usePlayerStore((s) => s.waveLoading);
  const waveSource = usePlayerStore((s) => s.waveSource);
  const waveArtist = usePlayerStore((s) => s.waveArtist);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const startWave = usePlayerStore((s) => s.startWave);
  const toggle = usePlayerStore((s) => s.toggle);
  // A station around one artist has its own card; this one is the listener's own wave.
  const own = waveActive && !waveArtist;
  const playing = own && isPlaying;
  const chosen = wave?.tunings?.length ? currentTuning(wave) : undefined;

  let status = 'Бесконечный поток по вашим вкусам';
  if (waveLoading) status = 'Собираю волну...';
  else if (waveSource === 'error') status = 'Волну не получилось, попробуй ещё раз';
  else if (waveSource === 'none') status = 'Пока не из чего собрать волну';
  else if (own) status = WAVE_SOURCES[waveSource] ?? status;

  return (
    <View style={styles.hero}>
      <View style={styles.glow}>
        <WaveAura playing={playing} still={reduced || !onScreen} />
      </View>
      <View style={styles.fade}>
        <Gradient
          stops={[
            [0, theme.background, 0],
            [1, theme.background, 1],
          ]}
        />
      </View>
      {children}
      <View style={styles.center}>
        <Press
          scale={0.96}
          accessibilityLabel={playing ? 'Пауза, моя волна' : 'Включить мою волну'}
          accessibilityState={{ busy: waveLoading }}
          disabled={waveLoading}
          style={styles.main}
          onPress={() => {
            if (own) toggle();
            else startWave().catch(() => {});
          }}
        >
          <View style={styles.glyph}>
            {waveLoading ? (
              <ActivityIndicator color={theme.text} />
            ) : (
              <Icon name={playing ? 'pause' : 'play'} size={34} color={theme.text} />
            )}
          </View>
          <Text style={styles.title}>Моя волна</Text>
        </Press>
        <Text style={styles.status} numberOfLines={1}>
          {status}
        </Text>
        <Press
          accessibilityLabel="Настроить волну"
          style={styles.tune}
          onPress={() => (chosen ? setTuning(true) : router.push('/wave-settings'))}
        >
          <Icon name="sliders" size={16} color={theme.text} />
          <Text style={styles.tuneText}>
            {chosen && chosen.id !== 'any' ? chosen.label : 'Настроить'}
          </Text>
        </Press>
      </View>
      {wave && chosen ? (
        <TuneSheet
          visible={tuning}
          wave={wave}
          onTuned={onTuned}
          onClose={() => setTuning(false)}
        />
      ) : null}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    hero: { overflow: 'hidden' },
    // The rings are centred on the button, below the greeting.
    glow: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 340, pointerEvents: 'none' },
    fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 90, pointerEvents: 'none' },
    center: { height: 340, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
    main: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingRight: 14 },
    glyph: { width: 40, height: 46, alignItems: 'center', justifyContent: 'center' },
    title: { color: t.text, fontFamily: DISPLAY, fontSize: 36, lineHeight: 46, letterSpacing: -1 },
    status: { color: withAlpha(t.text, 0.72), fontSize: 13.5, lineHeight: 19, fontWeight: '600', marginTop: 2 },
    tune: {
      height: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 17,
      marginTop: 20,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: withAlpha(t.text, 0.16),
      backgroundColor: withAlpha(t.background, 0.5),
    },
    tuneText: { color: t.text, fontSize: 13.5, lineHeight: 18, fontWeight: '800' },
  });
