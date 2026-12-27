import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type TextInputProps } from 'react-native';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text, TextInput } from '@/components/ui/Text';
import { useTheme, useThemedStyles, type Theme } from '@/theme';

interface Props extends Omit<TextInputProps, 'style'> {
  label?: string;
  hint?: string;
  /** Characters the value always starts with, such as «@». */
  prefix?: string;
  trail?: ReactNode;
}

/** Labelled text box; a secret one can be revealed with the eye. */
export default function Field({ label, hint, prefix, trail, secureTextEntry, ...input }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.box, focused && styles.focused, input.multiline && styles.tall]}>
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          accessibilityLabel={label ?? input.placeholder}
          placeholderTextColor={theme.muted}
          {...input}
          secureTextEntry={secureTextEntry && !shown}
          style={[styles.input, input.multiline && styles.multiline]}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
        />
        {secureTextEntry ? (
          <Press
            accessibilityLabel={shown ? 'Скрыть пароль' : 'Показать пароль'}
            style={styles.eye}
            onPress={() => setShown((value) => !value)}
          >
            <Icon name={shown ? 'eye' : 'eye-off'} size={18} color={theme.muted} />
          </Press>
        ) : null}
        {trail}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    field: { marginBottom: 14 },
    label: { color: t.text, fontSize: 13, lineHeight: 18, fontWeight: '800', marginBottom: 7 },
    box: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.card,
    },
    focused: { borderColor: t.accent },
    tall: { alignItems: 'flex-start' },
    prefix: { color: t.muted, fontSize: 15, fontWeight: '700', paddingLeft: 14, marginRight: -10 },
    input: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 14, color: t.text, fontSize: 15 },
    multiline: { minHeight: 96, paddingVertical: 12, textAlignVertical: 'top' },
    eye: { width: 44, height: 46, alignItems: 'center', justifyContent: 'center' },
    hint: { color: t.muted, fontSize: 12, lineHeight: 17, marginTop: 7 },
  });
