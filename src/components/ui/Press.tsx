import { useMemo } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const EASE_OUT = Easing.bezier(0.22, 0.8, 0.3, 1);

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  /** Size while held down; the site shrinks buttons, not rows. */
  scale?: number;
  children?: React.ReactNode;
}

/**
 * A tappable surface with the site's press feedback. `disabled` greys it out;
 * without `onPress` it is simply not a button and keeps its looks.
 */
export default function Press({
  style,
  scale = 0.96,
  disabled,
  onPressIn,
  onPressOut,
  accessibilityRole = 'button',
  ...props
}: Props) {
  const held = useMemo(() => new Animated.Value(0), []);
  const animate = (toValue: number) =>
    Animated.timing(held, {
      toValue,
      duration: toValue ? 90 : 150,
      easing: EASE_OUT,
      useNativeDriver: Platform.OS !== 'web',
    }).start();

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      disabled={disabled || !props.onPress}
      onPressIn={(event) => {
        animate(1);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        animate(0);
        onPressOut?.(event);
      }}
      {...props}
      style={[
        style,
        {
          transform: [{ scale: held.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) }],
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    />
  );
}
