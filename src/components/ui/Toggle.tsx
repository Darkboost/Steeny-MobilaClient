import { useEffect, useMemo } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet } from 'react-native';
import { useTheme, withAlpha } from '@/theme';

interface Props {
  value: boolean;
  label: string;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}

/** The site's 40×23 switch. */
export default function Toggle({ value, label, disabled, onChange }: Props) {
  const theme = useTheme();
  const position = useMemo(() => new Animated.Value(value ? 1 : 0), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    Animated.timing(position, {
      toValue: value ? 1 : 0,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [position, value]);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={10}
      onPress={() => onChange(!value)}
      style={[
        styles.track,
        { backgroundColor: value ? theme.accent : withAlpha(theme.text, 0.2) },
        disabled && styles.disabled,
      ]}
    >
      <Animated.View
        style={[
          styles.thumb,
          {
            backgroundColor: value ? theme.onAccent : theme.text,
            transform: [
              { translateX: position.interpolate({ inputRange: [0, 1], outputRange: [0, 17] }) },
            ],
          },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 40, height: 23, borderRadius: 12, padding: 3 },
  thumb: { width: 17, height: 17, borderRadius: 9 },
  disabled: { opacity: 0.45 },
});
