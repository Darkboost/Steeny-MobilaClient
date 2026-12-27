import { useEffect, useMemo } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { mixHex, useTheme } from '@/theme';

const NATIVE = Platform.OS !== 'web';
/** The shapes are drawn on a square of this side, centred on the panel. */
const SIDE = 560;

/** A closed line around the centre that swells `lobes` times on the way. */
const ring = (radius: number, swell: number, lobes: number, phase: number): string => {
  const steps = 96;
  const points = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const r = radius + swell * Math.sin(lobes * angle + phase) + swell * 0.45 * Math.sin((lobes - 1) * angle - phase);
    const x = SIDE / 2 + Math.cos(angle) * r;
    const y = SIDE / 2 + Math.sin(angle) * r;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
};

const LAYERS = [
  { id: 'a', path: ring(196, 30, 3, 0.4), seconds: 34, turn: 1, shade: 0, opacity: 0.6 },
  { id: 'b', path: ring(172, 26, 4, 2.1), seconds: 26, turn: -1, shade: 1, opacity: 0.62 },
  { id: 'c', path: ring(146, 22, 5, 4.2), seconds: 19, turn: 1, shade: 2, opacity: 0.7 },
] as const;

interface Props {
  /** Breathes in time with the music. */
  playing: boolean;
  /** Stands still when the system asks for less motion. */
  still: boolean;
}

/** The living glow behind "Моя волна": three soft rings turning against each other. */
export default function WaveAura({ playing, still }: Props) {
  const theme = useTheme();
  const breath = useMemo(() => new Animated.Value(0), []);
  const shades = useMemo(
    () => [theme.accentDeep, mixHex(theme.accentDeep, theme.accent, 0.6), theme.accent],
    [theme.accent, theme.accentDeep],
  );
  const active = playing && !still;

  useEffect(() => {
    if (!active) {
      breath.stopAnimation();
      Animated.timing(breath, { toValue: 0, duration: 500, useNativeDriver: NATIVE }).start();
      return;
    }
    const half = (toValue: number) =>
      Animated.timing(breath, {
        toValue,
        duration: 1150,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: NATIVE,
      });
    const loop = Animated.loop(Animated.sequence([half(1), half(0)]));
    loop.start();
    return () => loop.stop();
  }, [active, breath]);

  return (
    <View style={styles.box}>
      {LAYERS.map((layer, index) => (
        <Ring
          key={layer.id}
          layer={layer}
          color={shades[layer.shade]}
          scale={breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05 + index * 0.035] })}
          active={active}
        />
      ))}
    </View>
  );
}

interface RingProps {
  layer: (typeof LAYERS)[number];
  color: string;
  scale: Animated.AnimatedInterpolation<number>;
  active: boolean;
}

function Ring({ layer, color, scale, active }: RingProps) {
  const spin = useMemo(() => new Animated.Value(0), []);

  useEffect(() => {
    if (!active) {
      spin.stopAnimation();
      return;
    }
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: layer.seconds * 1000,
        easing: Easing.linear,
        useNativeDriver: NATIVE,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, layer.seconds, spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', `${360 * layer.turn}deg`],
  });

  return (
    <Animated.View
      style={[styles.ring, { opacity: layer.opacity, transform: [{ rotate }, { scale }] }]}
    >
      <Svg width={SIDE} height={SIDE}>
        <Defs>
          <RadialGradient id={`aura-${layer.id}`} cx="50%" cy="50%" r="50%">
            <Stop offset={0.08} stopColor={color} stopOpacity={0.04} />
            <Stop offset={0.4} stopColor={color} stopOpacity={0.42} />
            <Stop offset={0.62} stopColor={color} stopOpacity={0.85} />
            <Stop offset={0.84} stopColor={color} stopOpacity={0.32} />
          </RadialGradient>
        </Defs>
        <Path d={layer.path} fill={`url(#aura-${layer.id})`} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: SIDE,
    height: SIDE,
    marginLeft: -SIDE / 2,
    marginTop: -SIDE / 2,
    pointerEvents: 'none',
  },
  ring: { ...StyleSheet.absoluteFill },
});
