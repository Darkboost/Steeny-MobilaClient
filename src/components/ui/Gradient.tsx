import { useId } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

/** `[offset 0–1, colour, opacity = 1]` */
export type GradientStop = [number, string, number?];

interface Props {
  stops: GradientStop[];
  /** Direction as fractions of the box: `[x1, y1, x2, y2]`. Top to bottom by default. */
  line?: [number, number, number, number];
  /** Draws a radial gradient instead: centre and radii as fractions of the box. */
  radial?: { cx: number; cy: number; rx: number; ry: number };
  style?: StyleProp<ViewStyle>;
}

/** Fills its parent. The parent clips it, so rounded corners need `overflow: 'hidden'`. */
export default function Gradient({ stops, line = [0, 0, 0, 1], radial, style }: Props) {
  // Ids are global in the browser's DOM, and `useId` adds characters url(#…) cannot hold.
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const colors = stops.map(([offset, color, opacity = 1]) => (
    <Stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
  ));
  return (
    <Svg
      width="100%"
      height="100%"
      style={[StyleSheet.absoluteFill, styles.passive, style]}
    >
      <Defs>
        {radial ? (
          <RadialGradient id={id} cx={radial.cx} cy={radial.cy} rx={radial.rx} ry={radial.ry}>
            {colors}
          </RadialGradient>
        ) : (
          <LinearGradient id={id} x1={line[0]} y1={line[1]} x2={line[2]} y2={line[3]}>
            {colors}
          </LinearGradient>
        )}
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

const styles = StyleSheet.create({ passive: { pointerEvents: 'none' } });
