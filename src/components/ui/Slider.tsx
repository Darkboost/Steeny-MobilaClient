import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useThemedStyles, withAlpha, type Theme } from '@/theme';

interface Props {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}

export default function Slider({ label, value, min = 0, max = 100, step = 1, onChange }: Props) {
  const styles = useThemedStyles(createStyles);
  const [width, setWidth] = useState(0);
  const ratio = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;

  const snap = (raw: number) =>
    Math.min(max, Math.max(min, min + Math.round((raw - min) / step) * step));
  const drag = (event: GestureResponderEvent) => {
    if (width <= 0) return;
    const next = snap(min + (event.nativeEvent.locationX / width) * (max - min));
    if (next !== value) onChange(next);
  };

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) =>
        onChange(snap(value + (nativeEvent.actionName === 'increment' ? step : -step)))
      }
      style={styles.hit}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // A vertical swipe that began here would otherwise scroll the page instead.
      onResponderTerminationRequest={() => false}
      onResponderGrant={drag}
      onResponderMove={drag}
    >
      <View style={styles.line}>
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
        <View style={[styles.thumb, { left: `${ratio * 100}%` }]} />
      </View>
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    hit: { flexGrow: 1, height: 36, justifyContent: 'center' },
    line: { height: 6, borderRadius: 3, backgroundColor: withAlpha(t.text, 0.14), pointerEvents: 'none' },
    fill: { height: 6, borderRadius: 3, backgroundColor: t.accent },
    thumb: {
      position: 'absolute',
      top: -5,
      width: 16,
      height: 16,
      marginLeft: -8,
      borderRadius: 8,
      borderWidth: 2,
      borderColor: t.sidebar,
      backgroundColor: t.accent,
    },
  });
