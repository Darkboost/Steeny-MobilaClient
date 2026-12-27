import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, ScrollView, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Gradient from '@/components/ui/Gradient';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { ClientLinkError, loginWithClientLink } from '@/services/clientLink';
import { useAuthStore } from '@/store/authStore';
import { DISPLAY, ThemeColorsProvider, type ThemeColors } from '@/theme';

const WORDMARK = require('../assets/brand/steeny-wordmark.png');
const PRIVACY_URL = 'https://docs.steeny.xyz/#privacy';
const RULES_URL = 'https://docs.steeny.xyz/#agreement';

/** Sign-in looks the same in every theme: nobody has chosen one yet. */
const COLORS: ThemeColors = {
  root: '#000000',
  background: '#000000',
  sidebar: '#0a0a0a',
  surface: '#0a0a0a',
  card: '#0f0f0f',
  text: '#ededed',
  muted: '#8f8f8f',
  accent: '#7c5bd0',
};
const DANGER = '#f87171';

type LinkState =
  | { phase: 'idle' }
  | { phase: 'starting' }
  | { phase: 'waiting'; userCode: string; verificationUrl: string }
  | { phase: 'error'; message: string };

// A failure leaves the code on screen; the page can be opened again by hand.
const openLink = (url: string) => {
  Linking.openURL(url).catch(() => {});
};

/** The account lives on the site: signing in and signing up both happen in the browser. */
export default function AuthScreen() {
  const insets = useSafeAreaInsets();
  const completeLogin = useAuthStore((s) => s.completeLogin);
  const [link, setLink] = useState<LinkState>({ phase: 'idle' });
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const start = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setCopied(false);
    setLink({ phase: 'starting' });
    try {
      const user = await loginWithClientLink({
        signal: controller.signal,
        onCode: ({ userCode, verificationUrl }) => {
          setLink({ phase: 'waiting', userCode, verificationUrl });
          openLink(verificationUrl);
        },
      });
      if (controller.signal.aborted) return;
      completeLogin(user);
      router.replace('/(tabs)/home');
    } catch (e) {
      if (controller.signal.aborted) return;
      setLink({
        phase: 'error',
        message: e instanceof ClientLinkError ? e.message : 'Не удалось войти через браузер',
      });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLink({ phase: 'idle' });
  };

  const copyCode = async (code: string) => {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const starting = link.phase === 'starting';

  return (
    <ThemeColorsProvider colors={COLORS}>
      <ScrollView
        style={styles.page}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 18 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Image
            source={WORDMARK}
            style={styles.wordmark}
            resizeMode="contain"
            accessibilityLabel="Steeny"
          />

          {link.phase === 'waiting' ? (
            <>
              <Text accessibilityRole="header" style={styles.heading}>
                Подтвердите вход
              </Text>
              <Text style={styles.lead}>
                В браузере открылась страница Steeny. Сверьте код и разрешите вход — приложение
                продолжит само.
              </Text>
              <Press
                accessibilityLabel={`Скопировать код ${link.userCode}`}
                style={styles.code}
                onPress={() => copyCode(link.userCode)}
              >
                <Text style={styles.codeText}>{link.userCode}</Text>
                <Icon name={copied ? 'check' : 'copy'} size={17} color={COLORS.muted} />
              </Press>
              <View style={styles.waiting}>
                <ActivityIndicator color={COLORS.accent} size="small" />
                <Text style={styles.muted}>{copied ? 'Код скопирован' : 'Ждём подтверждения'}</Text>
              </View>
              <View style={styles.actions}>
                <Press style={styles.action} onPress={() => openLink(link.verificationUrl)}>
                  <Text style={styles.strong}>Открыть снова</Text>
                </Press>
                <Press style={styles.action} onPress={cancel}>
                  <Text style={styles.muted}>Отмена</Text>
                </Press>
              </View>
            </>
          ) : (
            <>
              <Text accessibilityRole="header" style={styles.heading}>
                Вход в Steeny
              </Text>
              <Text style={styles.lead}>
                Войдите или создайте аккаунт в браузере — приложение подхватит его само.
              </Text>
              {link.phase === 'error' ? <Text style={styles.error}>{link.message}</Text> : null}
              <Press
                accessibilityLabel="Войти через браузер"
                disabled={starting}
                style={styles.submit}
                onPress={start}
              >
                <Gradient
                  line={[0, 0.2, 1, 0.8]}
                  stops={[
                    [0, '#7650d0'],
                    [0.56, '#a983f2'],
                    [1, '#c1a5ff'],
                  ]}
                />
                {starting ? (
                  <ActivityIndicator color="#100a18" />
                ) : (
                  <>
                    <View>
                      <Icon name="external" size={17} color="#100a18" />
                    </View>
                    <Text style={styles.submitText}>
                      {link.phase === 'error' ? 'Попробовать снова' : 'Войти через браузер'}
                    </Text>
                  </>
                )}
              </Press>
            </>
          )}

          <Text style={styles.legal}>
            Пользуясь нашим сервисом, вы соглашаетесь с{' '}
            <Text accessibilityRole="link" style={styles.legalLink} onPress={() => openLink(PRIVACY_URL)}>
              политикой конфиденциальности
            </Text>
            {' и '}
            <Text accessibilityRole="link" style={styles.legalLink} onPress={() => openLink(RULES_URL)}>
              правилами
            </Text>
          </Text>
        </View>
      </ScrollView>
    </ThemeColorsProvider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.background },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 10 },
  card: {
    paddingHorizontal: 18,
    paddingVertical: 28,
    borderRadius: 25,
    backgroundColor: COLORS.surface,
  },
  wordmark: { width: 80, height: 26, marginBottom: 44 },
  heading: { color: COLORS.text, fontFamily: DISPLAY, fontSize: 25, lineHeight: 33, letterSpacing: -0.5 },
  lead: { color: COLORS.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 24 },
  error: { color: DANGER, fontSize: 13, lineHeight: 18, marginBottom: 12 },
  submit: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    overflow: 'hidden',
    borderRadius: 10,
    backgroundColor: '#a983f2',
  },
  submitText: { color: '#100a18', fontFamily: DISPLAY, fontSize: 15, letterSpacing: 0.2 },
  code: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#262626',
    backgroundColor: COLORS.card,
  },
  codeText: { color: COLORS.text, fontSize: 28, lineHeight: 36, fontWeight: '800', letterSpacing: 3 },
  waiting: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 18,
  },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 8 },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  muted: { color: COLORS.muted, fontSize: 14, lineHeight: 20 },
  strong: { color: COLORS.text, fontSize: 14, lineHeight: 20, fontWeight: '800' },
  legal: { color: COLORS.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 36 },
  legalLink: { color: COLORS.text, textDecorationLine: 'underline' },
});
