import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SettingCard } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import Icon from '@/components/ui/Icon';
import Pane from '@/components/ui/Pane';
import { Text } from '@/components/ui/Text';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { SubscriptionStatus } from '@/types';
import { errorText } from '@/utils/errors';
import { formatDate, pluralize } from '@/utils/format';
import { openPayUrl, safePayUrl } from '@/utils/plus';

interface Benefit {
  title: string;
  detail?: string;
}

const FREE_BENEFITS: Benefit[] = [
  {
    title: 'Три сервиса без ограничений прослушивания',
    detail: 'SoundCloud, YouTube Music и Яндекс Музыка',
  },
  { title: 'Медиатека, плейлисты, папки и импорт' },
  {
    title: 'Совместные плейлисты и комнаты',
    detail: 'Друзья и Steeny Connect между устройствами',
  },
  { title: 'Базовая «Моя волна» и тексты песен' },
  {
    title: 'Редактор интерфейса и профиля',
    detail: 'Бесплатные темы, цвета, блоки и расположение',
  },
  { title: 'Эквалайзер и собственные пресеты' },
  { title: 'Публикация в Config Hub' },
  { title: 'AI To-Text с обычным приоритетом', detail: 'Без дневных лимитов' },
  { title: '2 привязанных плейлиста' },
  { title: '4 авторизованных устройства' },
];

const PLUS_BENEFITS: Benefit[] = [
  {
    title: 'Кастомизация никнейма',
    detail: 'Свой шрифт, цвета, градиенты и анимации',
  },
  {
    title: 'Эффекты и декор профиля',
    detail: 'Дождь, снег, свечение, анимации и наклон',
  },
  {
    title: 'Скрытие настоящего онлайна',
    detail: 'Статус и время последнего посещения видишь только ты',
  },
  { title: '10 авторизованных устройств' },
  { title: 'Весь Config Hub без дополнительных покупок' },
  { title: 'Высокий приоритет AI To-Text' },
  { title: '10 персональных миксов' },
  { title: 'Точная настройка «Моей волны»' },
  { title: '99+ привязанных плейлистов' },
  { title: 'Доступ к бета-версиям' },
  { title: 'Доступ к мобильной бете', detail: 'С запуском беты мобильного клиента' },
  {
    title: 'Virtual DJ, подробная статистика и микс вкусов',
    detail: 'Появятся в следующих обновлениях Plus',
  },
];

const ORDER_STATUS_LABELS: Record<string, string> = {
  CREATING: 'Создаётся',
  PENDING: 'Ожидает оплаты',
  CONFIRMED: 'Оплачен',
  CANCELED: 'Отменён',
  CHARGEBACKED: 'Возврат',
  FAILED: 'Не удалось создать',
};

const ORDER_STATUS_MESSAGES: Record<string, string> = {
  CONFIRMED: 'Оплата подтверждена. Steeny Plus подключён!',
  CANCELED: 'Платёж отменён. Можно создать новый.',
  CHARGEBACKED: 'Платёж возвращён. Срок подписки обновлён.',
  FAILED: 'Не удалось создать платёж. Попробуйте ещё раз.',
  PENDING: 'Платёж ещё не подтверждён. Если вы уже оплатили, проверьте чуть позже.',
  CREATING: 'Платёж ещё не подтверждён. Если вы уже оплатили, проверьте чуть позже.',
};

const MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const PAY_RETURN_WINDOW_MS = 60 * 60 * 1000;

function formatDateTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatRub(kopeks?: number): string | null {
  if (typeof kopeks !== 'number' || !Number.isFinite(kopeks)) return null;
  return `${Math.round(kopeks / 100)} ₽`;
}

function subscriptionTimeLeft(data: SubscriptionStatus, now: number): string {
  if (!data.active) {
    return data.active_until ? 'Подписка завершена' : 'Бесплатно, без даты окончания';
  }
  const left = data.active_until ? Date.parse(data.active_until) - now : NaN;
  if (!Number.isFinite(left)) return 'Подписка активна';
  if (left <= 0) return 'Срок подписки закончился';
  const minutes = Math.floor(left / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const pieces: string[] = [];
  if (days) pieces.push(`${days} ${pluralize(days, 'день', 'дня', 'дней')}`);
  if (hours % 24) pieces.push(`${hours % 24} ${pluralize(hours % 24, 'час', 'часа', 'часов')}`);
  if (!days && minutes % 60) {
    pieces.push(`${minutes % 60} ${pluralize(minutes % 60, 'минута', 'минуты', 'минут')}`);
  }
  return pieces.length ? `Ещё ${pieces.join(' ')}` : 'Осталось меньше минуты';
}

function subscriptionExpiry(data: SubscriptionStatus): string {
  if (data.active) {
    const until = formatDateTime(data.active_until);
    if (!until) return 'Подписка активна.';
    return data.trial_active
      ? `Пробный доступ до ${until}. Затем включится Steeny Free.`
      : `До ${until}. Продление вручную.`;
  }
  if (data.active_until) {
    return `Plus закончился ${formatDate(data.active_until)}. Оформление и эффекты сохранены.`;
  }
  return 'Музыка и базовые возможности доступны без подписки.';
}

function BenefitsList({ items, highlight }: { items: Benefit[]; highlight?: boolean }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View>
      {items.map((item, index) => (
        <View key={item.title} style={[styles.benefit, index === 0 && styles.benefitFirst]}>
          <View style={styles.benefitIcon}>
            <Icon
              name={highlight ? 'sparkle' : 'check'}
              size={highlight ? 14 : 13}
              color={highlight ? theme.accent : theme.muted}
            />
          </View>
          <View style={styles.benefitText}>
            <Text style={styles.benefitTitle}>{item.title}</Text>
            {item.detail ? <Text style={styles.benefitDetail}>{item.detail}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/** «Подписка»: current plan, personal checkout, free and Plus features. */
export default function SettingsSubscriptionScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [trialing, setTrialing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const mountedRef = useRef(true);
  const requestRef = useRef(0);
  const checkingRef = useRef(false);
  const payOpenedRef = useRef<{ at: number; until: string | null } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyStatus = useCallback((data: SubscriptionStatus) => {
    setStatus(data);
    setError(null);
    useAuthStore.getState().patchUser({ is_plus: Boolean(data.active) });
  }, []);

  const loadStatus = useCallback(async (): Promise<SubscriptionStatus | null> => {
    const request = requestRef.current + 1;
    requestRef.current = request;
    setLoading(true);
    try {
      const { data } = await apiService.subscriptionStatus();
      if (!mountedRef.current || request !== requestRef.current) return null;
      applyStatus(data);
      return data;
    } catch (e) {
      if (!mountedRef.current || request !== requestRef.current) return null;
      setError(errorText(e, 'Не удалось загрузить статус подписки. Попробуйте ещё раз.'));
      return null;
    } finally {
      if (mountedRef.current && request === requestRef.current) setLoading(false);
    }
  }, [applyStatus]);

  const checkOrder = useCallback(
    async (orderId: string, quiet = false): Promise<SubscriptionStatus | null> => {
      if (!orderId || checkingRef.current) return null;
      checkingRef.current = true;
      setChecking(true);
      try {
        const { data } = await apiService.subscriptionCheckOrder(orderId);
        if (!mountedRef.current) return null;
        const orderStatus = data.order?.status;
        if (!orderStatus) {
          if (!quiet) {
            setMessage({ text: 'Не удалось проверить оплату. Попробуйте позже.', error: true });
          }
          return null;
        }
        const pending = orderStatus === 'PENDING' || orderStatus === 'CREATING';
        if (!quiet || !pending) {
          setMessage({
            text:
              ORDER_STATUS_MESSAGES[orderStatus] ??
              'Платёж ещё не подтверждён. Если вы уже оплатили, проверьте чуть позже.',
            error: orderStatus === 'CANCELED' || orderStatus === 'FAILED',
          });
        }
        if (!pending) payOpenedRef.current = null;
        return await loadStatus();
      } catch (e) {
        if (mountedRef.current && !quiet) {
          setMessage({
            text: errorText(e, 'Не удалось проверить оплату. Попробуйте позже.'),
            error: true,
          });
        }
        return null;
      } finally {
        checkingRef.current = false;
        if (mountedRef.current) setChecking(false);
      }
    },
    [loadStatus],
  );

  const refreshAfterReturn = useCallback(async () => {
    const opened = payOpenedRef.current;
    if (!opened) return;
    if (Date.now() - opened.at > PAY_RETURN_WINDOW_MS) {
      payOpenedRef.current = null;
      return;
    }
    const latest = await loadStatus();
    if (!mountedRef.current || payOpenedRef.current !== opened || !latest) return;

    const previousUntil = opened.until ? Date.parse(opened.until) : NaN;
    const nextUntil = latest.active_until ? Date.parse(latest.active_until) : NaN;
    const granted =
      latest.active &&
      (!Number.isFinite(previousUntil) || !Number.isFinite(nextUntil) || nextUntil > previousUntil);
    if (granted) {
      payOpenedRef.current = null;
      setMessage({ text: 'Оплата подтверждена. Steeny Plus подключён!', error: false });
      return;
    }
    const pending = latest.orders?.find(
      (order) => order.status === 'PENDING' || order.status === 'CREATING',
    );
    if (pending) await checkOrder(pending.id, true);
  }, [checkOrder, loadStatus]);

  useFocusEffect(
    useCallback(() => {
      void loadStatus();
    }, [loadStatus]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setNow(Date.now());
      void refreshAfterReturn();
    });
    return () => subscription.remove();
  }, [refreshAfterReturn]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!status?.active || !status.active_until) return;
    const endsAt = Date.parse(status.active_until);
    if (!Number.isFinite(endsAt) || endsAt > now) return;
    // Deferred so the expired plan does not trigger a render inside the effect.
    const timer = setTimeout(() => {
      void loadStatus();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadStatus, now, status?.active, status?.active_until]);

  const activateTrial = async () => {
    if (trialing || !status?.trial_available) return;
    setTrialing(true);
    setMessage(null);
    try {
      const { data } = await apiService.subscriptionTrial();
      if (!mountedRef.current) return;
      applyStatus(data);
      const days = data.trial_days ?? 3;
      setMessage({
        text: `Готово — Steeny Plus доступен бесплатно на ${days} ${pluralize(days, 'день', 'дня', 'дней')}.`,
        error: false,
      });
    } catch (e) {
      if (mountedRef.current) {
        setMessage({ text: errorText(e, 'Не удалось включить пробный доступ'), error: true });
      }
    } finally {
      if (mountedRef.current) setTrialing(false);
    }
  };

  const openCheckout = async () => {
    if (!status || paying) return;
    if (!status.checkout_available) {
      setMessage({ text: 'Оплата пока не подключена.', error: true });
      return;
    }
    if (!safePayUrl(status.pay_url)) {
      setMessage({
        text: 'Страница оплаты недоступна. Обновите статус и попробуйте ещё раз.',
        error: true,
      });
      void loadStatus();
      return;
    }
    setPaying(true);
    setMessage(null);
    const openedFor = { at: Date.now(), until: status.active_until ?? null };
    payOpenedRef.current = openedFor;
    try {
      const opened = await openPayUrl(status.pay_url);
      if (!mountedRef.current) return;
      if (!opened) {
        if (payOpenedRef.current === openedFor) payOpenedRef.current = null;
        setMessage({ text: 'Не удалось открыть страницу оплаты. Попробуйте ещё раз.', error: true });
        return;
      }
      setMessage({
        text: 'Страница оплаты открылась в браузере. После оплаты Plus включится сам.',
        error: false,
      });
    } finally {
      if (mountedRef.current) setPaying(false);
    }
  };

  const pendingOrder = useMemo(
    () =>
      status?.orders?.find((order) => order.status === 'PENDING' || order.status === 'CREATING') ??
      null,
    [status],
  );

  const trialDays = status?.trial_days ?? 3;
  const price = formatRub(status?.price_kopeks);
  const payUrl = safePayUrl(status?.pay_url);
  const canPay = Boolean(status?.checkout_available && payUrl);
  const showTrial = Boolean(status && !status.active && status.trial_available);
  const payLabel = status?.active
    ? `Продлить Plus${price ? ` за ${price}` : ''}`
    : 'Оплатить Plus';
  const payNote = status
    ? status.checkout_available
      ? payUrl
        ? `${price ?? '99 ₽'} за календарный месяц. Продление вручную.`
        : 'Ссылка на оплату недоступна. Обновите статус.'
      : 'Оплата пока не подключена.'
    : '';
  const orders = status?.orders ?? [];

  return (
    <Pane
      title="Подписка"
      description="Steeny Plus открывает дополнительные возможности, а базовые функции остаются бесплатными."
      action={
        <Button
          label="Обновить"
          kind="soft"
          size="small"
          busy={loading && Boolean(status)}
          disabled={(loading && !status) || trialing || paying}
          onPress={() => {
            void loadStatus();
          }}
        />
      }
    >
      {!status && loading ? (
        <SettingCard>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={theme.accent} size="small" />
            <Text style={styles.loadingText}>Загружаем статус подписки…</Text>
          </View>
        </SettingCard>
      ) : null}

      {!status && !loading ? (
        <SettingCard>
          <Text style={styles.errorText}>
            {error ?? 'Статус подписки временно недоступен.'}
          </Text>
          <Button
            label="Повторить"
            icon="refresh"
            kind="soft"
            size="small"
            onPress={() => {
              void loadStatus();
            }}
          />
        </SettingCard>
      ) : null}

      {status ? (
        <>
          <View style={styles.summary}>
            <View style={styles.summaryHead}>
              <View style={styles.planRow}>
                <Icon name="crown" size={20} color={theme.accent} />
                <Text style={styles.planName}>{status.active ? 'Steeny Plus' : 'Steeny Free'}</Text>
              </View>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {status.active ? (status.trial_active ? 'TRIAL' : 'PLUS') : 'FREE'}
                </Text>
              </View>
            </View>
            <Text style={styles.remaining} accessibilityLiveRegion="polite">
              {subscriptionTimeLeft(status, now)}
            </Text>
            <Text style={styles.expiry}>{subscriptionExpiry(status)}</Text>

            <View style={styles.actions}>
              {showTrial ? (
                <>
                  <Button
                    label={
                      trialing
                        ? 'Включаем пробный доступ…'
                        : `Попробовать бесплатно ${trialDays} ${pluralize(trialDays, 'день', 'дня', 'дней')}`
                    }
                    icon="crown"
                    busy={trialing}
                    disabled={paying || checking}
                    onPress={() => {
                      void activateTrial();
                    }}
                  />
                  <Text style={styles.trialNote}>
                    Один раз, без карты и автоматических списаний.
                  </Text>
                  <View style={styles.divider}>
                    <View style={styles.dividerLine} />
                    <Text style={styles.dividerText}>или</Text>
                    <View style={styles.dividerLine} />
                  </View>
                </>
              ) : null}
              <Button
                label={payLabel}
                icon="crown"
                kind={showTrial ? 'soft' : 'primary'}
                busy={paying}
                disabled={!canPay || trialing || checking}
                onPress={() => {
                  void openCheckout();
                }}
              />
              <Text style={styles.payNote}>{payNote}</Text>
              {pendingOrder ? (
                <Button
                  label={checking ? 'Проверяем…' : 'Проверить оплату'}
                  icon="refresh"
                  kind="soft"
                  busy={checking}
                  disabled={paying || trialing || loading}
                  onPress={() => {
                    void checkOrder(pendingOrder.id);
                  }}
                />
              ) : null}
            </View>
          </View>

          {error ? <Text style={styles.inlineError}>{error}</Text> : null}
          {message ? (
            <View style={[styles.message, message.error && styles.messageError]}>
              <Text style={[styles.messageText, message.error && styles.messageTextError]}>
                {message.text}
              </Text>
            </View>
          ) : null}

          <SettingCard>
            <View style={styles.benefitsHead}>
              <Text style={styles.benefitsTitle}>Возможности Plus</Text>
              <Text style={styles.benefitsBadge}>
                {status.active ? 'Включены' : 'Доступны с Plus'}
              </Text>
            </View>
            <BenefitsList items={PLUS_BENEFITS} highlight />
          </SettingCard>

          <SettingCard title="Steeny Free" note="Включены в оба тарифа — доступны без подписки">
            <BenefitsList items={FREE_BENEFITS} />
          </SettingCard>

          {orders.length > 0 ? (
            <SettingCard title="История платежей">
              {orders.map((order, index) => {
                const date = formatDate(order.created_at);
                const statusLabel = ORDER_STATUS_LABELS[order.status] ?? 'Проверяется';
                return (
                  <View
                    key={order.id}
                    style={[styles.historyRow, index === 0 && styles.historyFirst]}
                  >
                    <View style={styles.historyInfo}>
                      <Text style={styles.historyTitle}>
                        {date ? `${date} · ${statusLabel}` : statusLabel}
                      </Text>
                      {order.granted_until && order.status === 'CONFIRMED' ? (
                        <Text style={styles.historyDetail}>
                          Plus до {formatDate(order.granted_until)}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.historyAmount}>
                      {formatRub(order.amount_kopeks) ?? ''}
                    </Text>
                  </View>
                );
              })}
            </SettingCard>
          ) : null}
        </>
      ) : null}
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    loadingText: { color: t.muted, fontSize: 13, lineHeight: 19, fontWeight: '600' },
    errorText: {
      color: t.danger,
      fontSize: 13,
      lineHeight: 19,
      fontWeight: '600',
      marginBottom: 12,
    },
    inlineError: {
      color: t.danger,
      fontSize: 12.5,
      lineHeight: 18,
      fontWeight: '600',
      marginBottom: 12,
    },
    summary: {
      marginBottom: 12,
      padding: 18,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: withAlpha(t.accent, 0.3),
      backgroundColor: withAlpha(t.accent, 0.035),
    },
    summaryHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    planRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
    planName: { color: t.accent, fontSize: 17, lineHeight: 23, fontWeight: '800' },
    badge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: withAlpha(t.accent, 0.35),
    },
    badgeText: {
      color: t.accent,
      fontSize: 10.5,
      lineHeight: 14,
      fontWeight: '800',
      letterSpacing: 0.6,
    },
    remaining: { color: t.text, fontSize: 14, lineHeight: 20, fontWeight: '800', marginTop: 12 },
    expiry: { color: t.muted, fontSize: 12.5, lineHeight: 18, fontWeight: '600', marginTop: 4 },
    actions: { gap: 10, marginTop: 16 },
    trialNote: {
      color: withAlpha(t.muted, 0.85),
      fontSize: 11.5,
      lineHeight: 16,
      fontWeight: '600',
      textAlign: 'center',
    },
    divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 },
    dividerLine: { flex: 1, height: 1, backgroundColor: withAlpha(t.text, 0.1) },
    dividerText: { color: withAlpha(t.muted, 0.85), fontSize: 11.5, fontWeight: '700' },
    payNote: {
      color: withAlpha(t.muted, 0.85),
      fontSize: 11.5,
      lineHeight: 16,
      fontWeight: '600',
      textAlign: 'center',
    },
    message: { marginBottom: 12, padding: 12, borderRadius: 10, backgroundColor: withAlpha(t.accent, 0.08) },
    messageError: { backgroundColor: withAlpha(t.text, 0.05) },
    messageText: { color: t.text, fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
    messageTextError: { color: t.danger },
    benefitsHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 6,
    },
    benefitsTitle: { color: t.text, fontSize: 15, lineHeight: 21, fontWeight: '800' },
    benefitsBadge: { color: t.accent, fontSize: 11, fontWeight: '800' },
    benefit: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: withAlpha(t.text, 0.08),
    },
    benefitFirst: { borderTopWidth: 0 },
    benefitIcon: { width: 18, alignItems: 'center', paddingTop: 2 },
    benefitText: { flex: 1, minWidth: 0, gap: 2 },
    benefitTitle: { color: t.text, fontSize: 12.5, lineHeight: 17, fontWeight: '700' },
    benefitDetail: { color: t.muted, fontSize: 11, lineHeight: 15, fontWeight: '500' },
    historyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: withAlpha(t.text, 0.08),
    },
    historyFirst: { borderTopWidth: 0 },
    historyInfo: { flex: 1, minWidth: 0, gap: 2 },
    historyTitle: { color: t.text, fontSize: 12.5, lineHeight: 17, fontWeight: '700' },
    historyDetail: { color: t.muted, fontSize: 11, lineHeight: 15, fontWeight: '500' },
    historyAmount: { color: t.text, fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
  });
