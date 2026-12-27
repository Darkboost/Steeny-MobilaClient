import { useCallback, type ReactNode } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { DISPLAY, useTheme, useThemedStyles, type Theme } from '@/theme';

interface Props {
  title: string;
  subtitle?: string;
  /** Paragraph under the heading, scrolls with the content. */
  description?: string;
  /** Buttons to the right of the heading. */
  action?: ReactNode;
  /** Stays at the bottom edge: save buttons, a message composer. */
  footer?: ReactNode;
  /** `false` when the content is a list that scrolls by itself. */
  scroll?: boolean;
  /**
   * Leaves a step inside the screen: a news item, a ticket. Android's back button
   * does it; other platforms have none, so they get an arrow in the heading.
   */
  onBack?: () => void;
  children: ReactNode;
}

/** The site's settings window: a bordered card over the page, with a heading. */
export default function Pane({
  title,
  subtitle,
  description,
  action,
  footer,
  scroll = true,
  onBack,
  children,
}: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();

  useFocusEffect(
    useCallback(() => {
      if (!onBack || Platform.OS !== 'android') return undefined;
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        onBack();
        return true;
      });
      return () => listener.remove();
    }, [onBack]),
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}
    >
      <View style={styles.box}>
        <View style={styles.head}>
          {onBack && Platform.OS !== 'android' ? (
            <Press accessibilityLabel="Назад" style={styles.back} onPress={onBack}>
              <Icon name="chevron-left" size={17} color={theme.text} />
            </Press>
          ) : null}
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {action}
        </View>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {description ? <Text style={styles.description}>{description}</Text> : null}
            {children}
          </ScrollView>
        ) : (
          <View style={styles.fill}>{children}</View>
        )}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    root: { flex: 1, paddingHorizontal: 8, backgroundColor: t.root },
    box: {
      flex: 1,
      overflow: 'hidden',
      borderRadius: 18,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.sidebar,
    },
    head: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
    back: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.hover,
    },
    heading: { flex: 1, minWidth: 0 },
    title: { color: t.text, fontFamily: DISPLAY, fontSize: 20, lineHeight: 28, letterSpacing: -0.4 },
    subtitle: { color: t.muted, fontSize: 12, lineHeight: 16, fontWeight: '700' },
    content: { paddingHorizontal: 16, paddingBottom: 32 },
    description: { color: t.muted, fontSize: 13, lineHeight: 19.5, fontWeight: '600', marginBottom: 16 },
    fill: { flex: 1 },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 10,
      padding: 12,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
  });
