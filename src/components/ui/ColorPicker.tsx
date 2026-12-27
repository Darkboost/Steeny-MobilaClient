import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type GestureResponderEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { hexToHsv, hsvToHex, type HsvColor } from '@/utils/color';

interface Props {
  value: string;
  onChange: (hex: string) => void;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function ColorPicker({ value, onChange }: Props) {
  const [svSize, setSvSize] = useState({ width: 280, height: 220 });
  const [hueWidth, setHueWidth] = useState(280);
  const hsv = useMemo(() => hexToHsv(value), [value]);
  const update = (next: Partial<HsvColor>) => {
    onChange(hsvToHex({ ...hsv, ...next }));
  };

  const onSv = (e: GestureResponderEvent) => {
    const x = clamp(e.nativeEvent.locationX, 0, svSize.width);
    const y = clamp(e.nativeEvent.locationY, 0, svSize.height);
    update({ s: (x / svSize.width) * 100, v: 100 - (y / svSize.height) * 100 });
  };

  const onHue = (e: GestureResponderEvent) => {
    const x = clamp(e.nativeEvent.locationX, 0, hueWidth);
    update({ h: (x / hueWidth) * 360 });
  };

  const hueColor = hsvToHex({ h: hsv.h, s: 100, v: 100 });
  const svX = (hsv.s / 100) * svSize.width;
  const svY = ((100 - hsv.v) / 100) * svSize.height;
  const hueX = (hsv.h / 360) * hueWidth;

  return (
    <View style={styles.root}>
      <View
        style={[styles.svBox, { height: svSize.height }]}
        onLayout={(e: LayoutChangeEvent) => setSvSize({ width: e.nativeEvent.layout.width, height: 220 })}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={onSv}
        onResponderMove={onSv}
      >
        <Svg width={svSize.width} height={svSize.height} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="sat" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="1" stopColor={hueColor} stopOpacity="1" />
            </LinearGradient>
            <LinearGradient id="val" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000000" stopOpacity="0" />
              <Stop offset="1" stopColor="#000000" stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={svSize.width} height={svSize.height} fill="url(#sat)" />
          <Rect x={0} y={0} width={svSize.width} height={svSize.height} fill="url(#val)" />
        </Svg>
        <View
          pointerEvents="none"
          style={[
            styles.svThumb,
            { left: clamp(svX, 0, svSize.width) - 9, top: clamp(svY, 0, svSize.height) - 9, backgroundColor: value },
          ]}
        />
      </View>

      <View
        style={styles.hueBox}
        onLayout={(e: LayoutChangeEvent) => setHueWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={onHue}
        onResponderMove={onHue}
      >
        <Svg width={hueWidth} height={20} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="hue" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#FF0000" />
              <Stop offset="16.6%" stopColor="#FFFF00" />
              <Stop offset="33.3%" stopColor="#00FF00" />
              <Stop offset="50%" stopColor="#00FFFF" />
              <Stop offset="66.6%" stopColor="#0000FF" />
              <Stop offset="83.3%" stopColor="#FF00FF" />
              <Stop offset="100%" stopColor="#FF0000" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={hueWidth} height={20} rx={10} fill="url(#hue)" />
        </Svg>
        <View
          pointerEvents="none"
          style={[styles.hueThumb, { left: clamp(hueX, 0, hueWidth) - 9, backgroundColor: hueColor }]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 14 },
  svBox: { width: '100%', borderRadius: 18, overflow: 'hidden', position: 'relative' },
  svThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  hueBox: { width: '100%', height: 20, borderRadius: 10, position: 'relative', justifyContent: 'center' },
  hueThumb: {
    position: 'absolute',
    top: 1,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
