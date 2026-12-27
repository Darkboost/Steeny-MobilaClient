import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';

interface RowProps {
  label: string;
  description?: string;
  /** The last row of a group has no line under it. */
  last?: boolean;
  dimmed?: boolean;
  /** Switch or button on the right. */
  children?: ReactNode;
}

/** «Название — пояснение — переключатель или кнопка». */
export function SettingRow({ label, description, last, dimmed, children }: RowProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.row, last && styles.lastRow, dimmed && styles.dimmed]}>
      <View style={styles.rowText}>
        <Text style={styles.label}>{label}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** Bordered group with a small caption. */
export function SettingCard({
  title,
  note,
  children,
}: {
  title?: string;
  note?: string;
  children: ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
      {note ? <Text style={styles.note}>{note}</Text> : null}
      {children}
    </View>
  );
}

/** Small print inside a card. */
export function SettingNote({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  return <Text style={[styles.note, styles.after]}>{children}</Text>;
}

interface ChipsProps {
  options: { id: string; label: string }[];
  selected: readonly string[];
  onPress: (id: string) => void;
  /** Several answers at once instead of one. */
  multiple?: boolean;
}

export function Chips({ options, selected, onPress, multiple }: ChipsProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.chips}>
      {options.map(({ id, label }) => {
        const on = selected.includes(id);
        return (
          <Press
            key={id}
            accessibilityRole={multiple ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: on }}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => onPress(id)}
          >
            <Text style={[styles.chipText, on && { color: theme.text }]}>{label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    row: {
      minHeight: 72,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: withAlpha(t.text, 0.06),
    },
    lastRow: { borderBottomWidth: 0 },
    dimmed: { opacity: 0.45 },
    rowText: { flex: 1, minWidth: 0, gap: 3 },
    label: { color: t.text, fontSize: 14, lineHeight: 21, fontWeight: '800' },
    description: { color: t.muted, fontSize: 12.5, lineHeight: 18.5, fontWeight: '600' },
    card: {
      marginBottom: 12,
      padding: 16,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: withAlpha(t.text, 0.07),
      backgroundColor: withAlpha(t.text, 0.035),
    },
    cardTitle: {
      color: withAlpha(t.muted, 0.9),
      fontSize: 11.5,
      lineHeight: 17,
      fontWeight: '800',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      marginBottom: 10,
    },
    note: { color: withAlpha(t.muted, 0.8), fontSize: 12, lineHeight: 17.5, marginBottom: 12 },
    after: { marginTop: 10, marginBottom: 0 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      minHeight: 40,
      maxWidth: '100%',
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: withAlpha(t.text, 0.12),
    },
    chipOn: { borderColor: withAlpha(t.accent, 0.7), backgroundColor: withAlpha(t.accent, 0.16) },
    chipText: { color: t.muted, fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
  });
