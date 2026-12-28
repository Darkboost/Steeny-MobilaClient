import { useCallback, useState } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Text } from '@/components/ui/Text';
import { DISPLAY, MEDIA_INK } from '@/theme';
import type { SingerLine } from '@/types';
import { blurStyle } from '@/utils/blur';
import { singerWordLook, type SingerSettings, type SingerWordLook } from '@/utils/singer';

/** Comfortaa's space advance in em: keeps flex-wrapped words spaced like plain text. */
const SPACE_EM = 0.293;

interface Props {
  line: SingerLine;
  /** Playback time in seconds, already adjusted by `settings.offset`; null shows plain text. */
  time: number | null;
  settings: SingerSettings;
  /** Line font size in pixels, used for em-based motion. */
  fontSize?: number;
  ink?: string;
  /** Theme accent used for the neon and glow shadows. */
  accent: string;
  /** Typography of the line (font family, line height). */
  textStyle?: TextStyle;
  reducedMotion?: boolean;
  /** Uniform colour for the plain line when `time` is null. */
  color?: string;
}

function wrapperStyle(look: SingerWordLook): ViewStyle | undefined {
  const style: ViewStyle = {};
  let any = false;
  if (look.opacity !== undefined) {
    style.opacity = look.opacity;
    any = true;
  }
  const blur = look.blur !== undefined ? blurStyle(look.blur) : null;
  if (blur) {
    style.filter = blur.filter;
    any = true;
  }
  if (look.scale !== undefined || look.translateY !== undefined) {
    style.transform = [
      { scale: look.scale ?? 1 },
      { translateY: look.translateY ?? 0 },
    ];
    any = true;
  }
  return any ? style : undefined;
}

/** The words of one Lyrica Singer line, each lit as it is sung. */
export default function SingerWords({
  line,
  time,
  settings,
  fontSize = 22,
  ink = MEDIA_INK,
  accent,
  textStyle,
  reducedMotion = false,
  color,
}: Props) {
  const [widths, setWidths] = useState<Record<number, number>>({});
  const measure = useCallback((index: number, width: number) => {
    if (!Number.isFinite(width) || width <= 0) return;
    setWidths((prev) => {
      const known = prev[index];
      if (known !== undefined && Math.abs(known - width) < 0.5) return prev;
      return { ...prev, [index]: width };
    });
  }, []);

  const base: TextStyle = textStyle ?? {
    fontFamily: DISPLAY,
    fontSize,
    lineHeight: Math.round(fontSize * 1.36),
  };

  // Inactive lines and the disabled preview are uniformly coloured plain text.
  if (time === null) {
    return (
      <Text style={[base, { color: color ?? ink }]}>
        {line.words.map(([, , word]) => word).join(' ')}
      </Text>
    );
  }

  return (
    <View style={[styles.row, { columnGap: fontSize * SPACE_EM }]}>
      {line.words.map(([, , word], index) => {
        const look = singerWordLook(
          line.words, index, time, settings, ink, accent, fontSize, reducedMotion,
        );
        const shadow: TextStyle | null = look.glow
          ? {
            textShadowColor: look.glow,
            textShadowRadius: look.glowRadius ?? 8,
            textShadowOffset: { width: 0, height: 0 },
          }
          : null;
        const wordStyle: TextStyle[] = [base, { color: look.color }];
        if (shadow) wordStyle.push(shadow);

        const fill = look.fill;
        const width = widths[index];
        const clipped = fill !== undefined && width !== undefined && fill > 0 && fill < 1;
        return (
          <View key={index} style={[styles.word, wrapperStyle(look)]}>
            <Text
              style={wordStyle}
              onLayout={(event: LayoutChangeEvent) => measure(index, event.nativeEvent.layout.width)}
            >
              {word}
            </Text>
            {clipped ? (
              <View pointerEvents="none" style={[styles.fillClip, { width: width * fill }]}>
                <Text
                  numberOfLines={1}
                  style={[
                    base,
                    { color: ink, width: width + 2 },
                    ...(shadow ? [shadow] : []),
                  ]}
                >
                  {word}
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  word: { alignSelf: 'flex-start' },
  fillClip: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
});
