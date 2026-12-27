import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Field from '@/components/ui/Field';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useTheme, useThemedStyles, type Theme } from '@/theme';

interface Props {
  names: string[];
  max: number;
  placeholder: string;
  onChange: (names: string[]) => void;
}

/** List of artist names: typed one by one, removed with a tap. */
export default function NamePicker({ names, max, placeholder, onChange }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [draft, setDraft] = useState('');
  const full = names.length >= max;

  const add = () => {
    // A pasted «один, два, три» is three names.
    const next = [...names];
    for (const name of draft.split(',').map((part) => part.trim())) {
      const known = next.some((other) => other.toLowerCase() === name.toLowerCase());
      if (name && !known && next.length < max) next.push(name);
    }
    if (next.length !== names.length) onChange(next);
    setDraft('');
  };

  return (
    <View>
      {names.length > 0 ? (
        <View style={styles.names}>
          {names.map((name) => (
            <Press
              key={name}
              accessibilityLabel={`Убрать: ${name}`}
              style={styles.name}
              onPress={() => onChange(names.filter((other) => other !== name))}
            >
              <Text style={styles.nameText} numberOfLines={1}>
                {name}
              </Text>
              <Icon name="close" size={12} color={theme.muted} />
            </Press>
          ))}
        </View>
      ) : null}
      <Field
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={add}
        submitBehavior="submit"
        returnKeyType="done"
        editable={!full}
        placeholder={full ? `Не больше ${max}` : placeholder}
        autoCorrect={false}
        trail={
          draft.trim() ? (
            <Press accessibilityLabel="Добавить" style={styles.add} onPress={add}>
              <Icon name="plus" size={18} color={theme.accent} />
            </Press>
          ) : null
        }
      />
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    names: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 10 },
    name: {
      minHeight: 34,
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 13,
      borderRadius: 17,
      backgroundColor: t.hoverStrong,
    },
    nameText: { flexShrink: 1, color: t.text, fontSize: 12.5, fontWeight: '800' },
    add: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  });
