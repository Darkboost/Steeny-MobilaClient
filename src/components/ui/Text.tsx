import { createContext, forwardRef, useContext } from 'react';
import {
  Platform,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { bodyFont } from '@/theme/fonts';

// Fixed-height rows follow the site's pixel sizes, so very large system fonts
// are allowed to grow the text only this far.
const MAX_SCALE = 1.3;

/** True below another <Text>: a nested run inherits the family around it. */
const NestedText = createContext(false);

/**
 * Turns `fontWeight` into the matching Nunito file. The weight itself is
 * dropped: next to a static bold cut it would add a synthetic bold on top.
 */
function withFont(style: StyleProp<TextStyle>, nested: boolean): TextStyle {
  const { fontWeight, ...rest } = StyleSheet.flatten(style) ?? {};
  if (rest.fontFamily || (nested && fontWeight === undefined)) return rest;
  return { ...rest, fontFamily: bodyFont(fontWeight) };
}

export const Text = forwardRef<NativeText, TextProps>(function Text(
  { style, children, ...props },
  ref,
) {
  const nested = useContext(NestedText);
  const plain = typeof children === 'string' || typeof children === 'number';
  return (
    <NativeText
      ref={ref}
      maxFontSizeMultiplier={MAX_SCALE}
      {...props}
      style={[Platform.OS === 'android' && styles.android, withFont(style, nested)]}
    >
      {plain || nested ? children : <NestedText.Provider value>{children}</NestedText.Provider>}
    </NativeText>
  );
});

export const TextInput = forwardRef<NativeTextInput, TextInputProps>(function TextInput(
  { style, ...props },
  ref,
) {
  return (
    <NativeTextInput
      ref={ref}
      maxFontSizeMultiplier={MAX_SCALE}
      {...props}
      style={[
        Platform.OS === 'android' && styles.android,
        Platform.OS === 'web' && styles.webInput,
        withFont(style, false),
      ]}
    />
  );
});

const styles = StyleSheet.create({
  android: { includeFontPadding: false },
  // The browser's own focus ring; React Native's types do not know `none`.
  webInput: { outlineStyle: 'none' as 'solid' },
});
