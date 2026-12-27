import { Fragment } from 'react';
import type { TextStyle } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { MEDIA_INK, useTheme } from '@/theme';
import type { SingerLine } from '@/types';
import { singerWordLook, type SingerSettings } from '@/utils/singer';

interface Props {
  line: SingerLine;
  /** Playback time in seconds, already adjusted by `settings.offset`; null on inactive lines. */
  time: number | null;
  settings: SingerSettings;
  /** Line font size in pixels, used for em-based motion. */
  fontSize?: number;
  ink?: string;
}

/** The words of one Lyrica Singer line, each lit as it is sung. */
export default function SingerWords({ line, time, settings, fontSize = 22, ink = MEDIA_INK }: Props) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  return (
    <>
      {line.words.map(([, , word], index) => {
        const look = singerWordLook(
          line.words, index, time, settings, ink, theme.accent, fontSize, reducedMotion,
        );
        const style: TextStyle = { color: look.color };
        if (look.glow) {
          style.textShadowColor = look.glow;
          style.textShadowRadius = look.glowRadius ?? 8;
          style.textShadowOffset = { width: 0, height: 0 };
        }
        if (look.opacity !== undefined) style.opacity = look.opacity;
        if (look.scale !== undefined || look.translateY !== undefined) {
          style.transform = [
            { scale: look.scale ?? 1 },
            { translateY: look.translateY ?? 0 },
          ];
        }
        return (
          <Fragment key={index}>
            {index ? ' ' : null}
            <Text style={style}>{word}</Text>
          </Fragment>
        );
      })}
    </>
  );
}
