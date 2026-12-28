import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import SingerWords from '@/components/player/SingerWords';
import { Text } from '@/components/ui/Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { DISPLAY, MEDIA_INK, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { SingerLine } from '@/types';
import { blurStyle } from '@/utils/blur';
import type { SingerSettings } from '@/utils/singer';

const PREVIEW_WORDS: [string, number, number][] = [
  ['Каждое', 0.25, 0.75],
  ['слово', 0.85, 1.3],
  ['загорается', 1.4, 2.25],
  ['в', 2.35, 2.45],
  ['такт', 2.55, 3.6],
];
const PREVIEW_LOOP = 4.6;
const PREVIEW_TICK_MS = 33;
const LINE: SingerLine = {
  text: PREVIEW_WORDS.map(([word]) => word).join(' '),
  start: PREVIEW_WORDS[0][1],
  end: PREVIEW_WORDS[PREVIEW_WORDS.length - 1][2],
  words: PREVIEW_WORDS.map(([word, start, end]) => [start, end, word]),
};

/** Live sample of the selected Singer effect, on the player's dark backdrop. */
export function SingerPreview({ settings }: { settings: SingerSettings }) {
  // Remounting the sample on any change restarts the word clock from zero,
  // as the web player's restartPreview() does (painter.reset()).
  const key = [
    settings.enabled, settings.effect, settings.contrast,
    settings.glow, settings.sustain, settings.focus, settings.offset,
  ].join('|');
  return <SingerPreviewCard key={key} settings={settings} />;
}

function SingerPreviewCard({ settings }: { settings: SingerSettings }) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [time, setTime] = useState(0);

  useEffect(() => {
    if (!settings.enabled) return;
    const started = Date.now();
    const timer = setInterval(() => {
      setTime(((Date.now() - started) / 1000) % PREVIEW_LOOP);
    }, PREVIEW_TICK_MS);
    return () => clearInterval(timer);
  }, [settings.enabled]);

  const nextBlur = blurStyle(0.6);
  return (
    <View style={styles.card}>
      <View accessible accessibilityLabel="Предпросмотр подсветки слов">
        <SingerWords
          line={LINE}
          time={settings.enabled ? time - settings.offset / 1000 : null}
          settings={settings}
          fontSize={22}
          accent={theme.accent}
          textStyle={styles.line}
          reducedMotion={reducedMotion}
          color={MEDIA_INK}
        />
      </View>
      <Text style={[styles.next, nextBlur]}>а следующая строка ждёт своей очереди</Text>
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    card: {
      marginBottom: 14,
      paddingHorizontal: 16,
      paddingVertical: 20,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.08)',
      backgroundColor: '#1c1613',
    },
    line: {
      color: MEDIA_INK,
      fontFamily: DISPLAY,
      fontSize: 22,
      lineHeight: 30,
    },
    next: {
      marginTop: 6,
      color: withAlpha(MEDIA_INK, 0.3),
      fontFamily: DISPLAY,
      fontSize: 16,
      fontWeight: '700',
    },
  });
