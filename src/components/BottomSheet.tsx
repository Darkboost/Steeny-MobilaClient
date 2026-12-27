import { useMemo, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Gradient from '@/components/ui/Gradient';
import { Text } from '@/components/ui/Text';
import { MAX_FRAME } from '@/hooks/useFrameWidth';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';

interface Props {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  scroll?: boolean;
}

/** The site's sheet: a card floating at the bottom edge, pulled down to close. */
export default function BottomSheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
  scroll = true,
}: Props) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Sheet title={title} subtitle={subtitle} onClose={onClose} scroll={scroll}>
        {children}
      </Sheet>
    </Modal>
  );
}

/** Mounted together with the modal, so every opening starts from the resting position. */
function Sheet({ title, subtitle, onClose, scroll, children }: Omit<Props, 'visible'>) {
  const theme = useTheme();
  const styles = useThemedStyles(createChromeStyles);
  const insets = useSafeAreaInsets();
  const drag = useMemo(() => new Animated.Value(0), []);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, { dy, dx }) => dy > 6 && dy > Math.abs(dx),
        onPanResponderMove: (_event, { dy }) => drag.setValue(Math.max(0, dy)),
        onPanResponderRelease: (_event, { dy, vy }) => {
          if (dy > 90 || vy > 0.9) {
            onClose();
            return;
          }
          Animated.timing(drag, {
            toValue: 0,
            duration: 240,
            easing: Easing.bezier(0.2, 0.9, 0.26, 1.14),
            useNativeDriver: Platform.OS !== 'web',
          }).start();
        },
      }),
    [drag, onClose],
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
      <Pressable accessibilityLabel="Закрыть" style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View
        style={[styles.sheet, { marginBottom: insets.bottom + 8, transform: [{ translateY: drag }] }]}
      >
        <View style={styles.glow}>
          <Gradient stops={[[0, theme.accent, 0.09], [1, theme.accent, 0]]} />
        </View>
        <View {...pan.panHandlers}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
        </View>
        {scroll ? (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={styles.content}>{children}</View>
        )}
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

export const createSheetStyles = (t: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      minHeight: 48,
      paddingVertical: 8,
      width: '100%',
    },
    rowLabel: { color: t.text, fontSize: 14, fontWeight: '800', flex: 1 },
    rowMuted: { color: t.muted, fontSize: 13, flex: 1 },
    rowDanger: { color: t.danger, fontSize: 14, fontWeight: '800', flex: 1 },
    divider: { height: 1, backgroundColor: t.border, marginVertical: 6 },
    hint: { color: t.muted, fontSize: 12.5, lineHeight: 18, marginTop: 8 },
    input: {
      minHeight: 46,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.card,
      color: t.text,
      fontSize: 15,
    },
    primary: {
      minHeight: 44,
      paddingHorizontal: 24,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 16,
      backgroundColor: t.accent,
    },
    primaryText: { color: t.onAccent, fontWeight: '800', fontSize: 14 },
    error: { color: t.danger, fontSize: 13, marginTop: 10, textAlign: 'center' },
  });

/** Theme-aware shared sheet styles. Call once per screen. */
export function useSheetStyles() {
  return useThemedStyles(createSheetStyles);
}

const createChromeStyles = (t: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.62)' },
    sheet: {
      width: '96%',
      maxWidth: MAX_FRAME - 16,
      maxHeight: '82%',
      alignSelf: 'center',
      overflow: 'hidden',
      borderRadius: 22,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.sidebar,
    },
    glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 130, pointerEvents: 'none' },
    handle: {
      width: 38,
      height: 4,
      borderRadius: 2,
      alignSelf: 'center',
      marginTop: 9,
      backgroundColor: withAlpha(t.text, 0.26),
    },
    head: { paddingHorizontal: 18, paddingTop: 13, paddingBottom: 8 },
    title: { color: t.text, fontSize: 16, lineHeight: 22, fontWeight: '800' },
    subtitle: { color: t.muted, fontSize: 12, lineHeight: 16, marginTop: 3 },
    scroll: { flexGrow: 0 },
    content: { paddingHorizontal: 18, paddingBottom: 18 },
  });
