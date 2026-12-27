import { Pressable } from 'react-native';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import Icon from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

interface Props<T> {
  visible: boolean;
  title: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  onClose: () => void;
}

/** Drop-down menu of the site as a sheet: one option out of a list. */
export default function ChoiceSheet<T extends string | null>({
  visible,
  title,
  options,
  value,
  onChange,
  onClose,
}: Props<T>) {
  const theme = useTheme();
  const styles = useSheetStyles();
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      {options.map((option) => (
        <Pressable
          key={option.value ?? 'none'}
          accessibilityRole="radio"
          accessibilityState={{ checked: option.value === value }}
          style={styles.row}
          onPress={() => {
            onChange(option.value);
            onClose();
          }}
        >
          <Text style={[styles.rowLabel, option.value === value && { color: theme.accent }]}>
            {option.label}
          </Text>
          {option.value === value ? <Icon name="check" size={18} color={theme.accent} /> : null}
        </Pressable>
      ))}
    </BottomSheet>
  );
}
