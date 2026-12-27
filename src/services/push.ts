import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { apiService } from '@/services/endpoints';
import type { Notification } from '@/types';
import { notificationAction } from '@/utils/notificationText';

export const PUSH_CHANNEL_ID = 'default';

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

/** Data carried by a local notification and read back on tap. */
export interface PushTapData {
  kind: 'notification' | 'support';
  notificationId?: number;
  type?: string;
  playlistId?: number;
  profileUserId?: number;
  newsId?: number;
  ticketId?: number;
}

export type PushEvent =
  | { kind: 'notification'; item: Notification }
  | { kind: 'support'; ticketId: number; preview: string; at: string }
  | { kind: 'summary'; count: number; hasMore: boolean }
  | { kind: 'test' };

export interface PushPollResult {
  events: PushEvent[];
  unread: number | null;
  supportUnread: number | null;
}

const STATE_PREFIX = 'steeny_push_v1_state_';
const stateKey = (userId: number) => `${STATE_PREFIX}${userId}`;

interface SeenState {
  /** Highest notification id already accounted for; null until baselined. */
  notificationMaxId: number | null;
  /** ticket id → last_message_at marker; null until baselined. */
  tickets: Record<string, string> | null;
}

const EMPTY_STATE: SeenState = { notificationMaxId: null, tickets: null };

// In-flight polls per user, so overlapping timers/resume events share one request.
const inFlight = new Map<number, Promise<PushPollResult>>();
// Bumped on sign-out so a poll that finished late cannot recreate cleared state.
const epochs = new Map<number, number>();
const epochOf = (userId: number) => epochs.get(userId) ?? 0;

async function loadSeenState(userId: number): Promise<SeenState> {
  try {
    const raw = await AsyncStorage.getItem(stateKey(userId));
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<SeenState> | null;
    if (!parsed || typeof parsed !== 'object') return EMPTY_STATE;
    const notificationMaxId =
      typeof parsed.notificationMaxId === 'number' && Number.isFinite(parsed.notificationMaxId)
        ? parsed.notificationMaxId
        : null;
    let tickets: Record<string, string> | null = null;
    if (parsed.tickets && typeof parsed.tickets === 'object' && !Array.isArray(parsed.tickets)) {
      tickets = {};
      for (const [id, marker] of Object.entries(parsed.tickets)) {
        if (typeof marker === 'string') tickets[id] = marker;
      }
    }
    return { notificationMaxId, tickets };
  } catch {
    return EMPTY_STATE;
  }
}

async function saveSeenState(userId: number, state: SeenState): Promise<void> {
  try {
    await AsyncStorage.setItem(stateKey(userId), JSON.stringify(state));
  } catch {
    /* storage is best-effort; a lost baseline only costs one duplicate check */
  }
}

/** Drops the per-account baseline (called on sign-out). */
export async function clearPushUserState(userId: number): Promise<void> {
  epochs.set(userId, epochOf(userId) + 1);
  inFlight.delete(userId);
  try {
    await AsyncStorage.removeItem(stateKey(userId));
  } catch {
    /* ignore */
  }
}

/**
 * One poll against `/api/me/notifications` and `/api/support/chats`.
 * First successful response per section only stores the baseline, so old
 * unread items never notify. Every later poll emits events for new ids and
 * for tickets whose last staff message changed while unread.
 */
export function pollPush(userId: number, options: { silent?: boolean } = {}): Promise<PushPollResult> {
  const existing = inFlight.get(userId);
  if (existing) return existing;
  const run = doPoll(userId, options).finally(() => {
    if (inFlight.get(userId) === run) inFlight.delete(userId);
  });
  inFlight.set(userId, run);
  return run;
}

async function doPoll(userId: number, { silent = false }: { silent?: boolean }): Promise<PushPollResult> {
  const epoch = epochOf(userId);
  const [notificationsResult, chatsResult] = await Promise.allSettled([
    apiService.notifications(20),
    apiService.supportChats(),
  ]);
  if (notificationsResult.status === 'rejected' && chatsResult.status === 'rejected') {
    throw notificationsResult.reason instanceof Error
      ? notificationsResult.reason
      : new Error('Не удалось проверить уведомления');
  }

  const state = await loadSeenState(userId);
  if (epochOf(userId) !== epoch) {
    return { events: [], unread: null, supportUnread: null };
  }

  const next: SeenState = { ...state };
  const events: PushEvent[] = [];
  let unread: number | null = null;
  let supportUnread: number | null = null;

  if (notificationsResult.status === 'fulfilled') {
    const page = notificationsResult.value.data;
    unread = page.unread_count ?? 0;
    const items = page.items ?? [];
    if (state.notificationMaxId === null) {
      next.notificationMaxId = items.reduce((max, item) => Math.max(max, item.id), 0);
    } else {
      const fresh = items.filter((item) => item.id > state.notificationMaxId!).sort((a, b) => a.id - b.id);
      next.notificationMaxId = items.reduce((max, item) => Math.max(max, item.id), state.notificationMaxId);
      const unreadFresh = fresh.filter((item) => !item.read);
      if (!silent && unreadFresh.length > 0) {
        if (unreadFresh.length <= 3) {
          for (const item of unreadFresh) events.push({ kind: 'notification', item });
        } else {
          events.push({ kind: 'summary', count: unreadFresh.length, hasMore: Boolean(page.has_more) });
        }
      }
    }
  }

  if (chatsResult.status === 'fulfilled') {
    const data = chatsResult.value.data;
    supportUnread = data.unread ?? 0;
    const tickets = data.tickets ?? [];
    const markers: Record<string, string> = {};
    for (const ticket of tickets) {
      markers[String(ticket.id)] = ticket.last_message_at ?? ticket.created_at ?? '';
    }
    if (state.tickets === null) {
      next.tickets = markers;
    } else {
      if (!silent) {
        for (const ticket of tickets) {
          const marker = markers[String(ticket.id)];
          const previous = state.tickets[String(ticket.id)];
          if (previous !== marker && ticket.unread > 0 && ticket.last_message?.author === 'staff') {
            events.push({
              kind: 'support',
              ticketId: ticket.id,
              preview: ticket.last_message.preview || 'Новое сообщение в обращении',
              at: marker,
            });
          }
        }
      }
      next.tickets = markers;
    }
  }

  await saveSeenState(userId, next);
  return { events, unread, supportUnread };
}

/* ---------- native setup, permissions, delivery ---------- */

let configured = false;

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
      name: 'Уведомления Steeny',
      description: 'Ответы в поддержке, комментарии и другие события',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#a78bfa',
      sound: 'default',
      showBadge: true,
      enableVibrate: true,
    });
  } catch {
    /* older Android or Expo Go: notifications fall back to the system channel */
  }
}

/** Sets the foreground presentation handler and the Android channel once. */
export async function configurePush(): Promise<void> {
  if (Platform.OS === 'web' || configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  await ensureAndroidChannel();
}

function permissionFromStatus(status: Notifications.NotificationPermissionsStatus): PushPermission {
  const ios = status.ios?.status;
  if (
    status.granted ||
    ios === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    ios === Notifications.IosAuthorizationStatus.EPHEMERAL
  ) {
    return 'granted';
  }
  return status.status === 'undetermined' ? 'undetermined' : 'denied';
}

export async function getPushPermission(): Promise<PushPermission> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    return permissionFromStatus(await Notifications.getPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

export async function requestPushPermission(): Promise<PushPermission> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    // Android 13+ may hold the prompt until a channel exists.
    await ensureAndroidChannel();
    const status = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    return permissionFromStatus(status);
  } catch {
    return 'unavailable';
  }
}

export async function setPushBadge(count: number): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.setBadgeCountAsync(Math.max(0, Math.floor(count)));
  } catch {
    /* badges are optional */
  }
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function pushContent(event: PushEvent): Notifications.NotificationContentInput {
  if (event.kind === 'test') {
    return {
      title: 'Уведомления работают',
      body: 'Так будут появляться новые события Steeny',
      data: { kind: 'notification', type: 'system' },
      sound: 'default',
    };
  }
  if (event.kind === 'support') {
    return {
      title: `Поддержка · обращение #${event.ticketId}`,
      body: truncate(event.preview || 'Новое сообщение', 180),
      data: { kind: 'support', ticketId: event.ticketId },
      sound: 'default',
    };
  }
  if (event.kind === 'summary') {
    return {
      title: 'Steeny',
      body: `Новых уведомлений: ${event.count}${event.hasMore ? '+' : ''}`,
      data: { kind: 'notification' },
      sound: 'default',
    };
  }
  const item = event.item;
  const action = notificationAction(item).trim();
  const preview = truncate(item.preview ?? '', 160);
  let title = item.actor_name || 'Steeny';
  let body: string;
  if (item.type === 'news') {
    title = item.news_title || 'Новости Steeny';
    body = preview || 'Опубликована новая новость';
  } else if (item.type === 'system') {
    body = preview || 'Новое уведомление';
  } else {
    body = [action || 'Новое действие', preview].filter(Boolean).join(' · ');
  }
  const data: Record<string, unknown> = {
    kind: 'notification',
    notificationId: item.id,
    type: item.type,
  };
  if (item.playlist_id != null) data.playlistId = item.playlist_id;
  if (item.profile_user_id != null) data.profileUserId = item.profile_user_id;
  if (item.news_id != null) data.newsId = item.news_id;
  return { title: truncate(title, 80), body: truncate(body, 240), data, sound: 'default' };
}

/** Presents prepared events as immediate local notifications. */
export async function showPushEvents(events: PushEvent[]): Promise<void> {
  if (Platform.OS === 'web' || events.length === 0) return;
  for (const event of events) {
    try {
      await Notifications.scheduleNotificationAsync({
        content: pushContent(event),
        trigger: Platform.OS === 'android' ? { channelId: PUSH_CHANNEL_ID } : null,
      });
    } catch {
      /* permission revoked or notifications unavailable; next poll updates state */
    }
  }
}

/** Fires a sample local notification from the settings screen. */
export async function showTestPush(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: pushContent({ kind: 'test' }),
      trigger: Platform.OS === 'android' ? { channelId: PUSH_CHANNEL_ID } : null,
    });
    return true;
  } catch {
    return false;
  }
}

const toNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
};

/** Reads the payload our local notifications attach; null for foreign ones. */
export function parsePushTapData(raw: unknown): PushTapData | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (data.kind === 'support') {
    return { kind: 'support', ticketId: toNumber(data.ticketId) };
  }
  if (data.kind === 'notification') {
    return {
      kind: 'notification',
      notificationId: toNumber(data.notificationId),
      type: typeof data.type === 'string' ? data.type : undefined,
      playlistId: toNumber(data.playlistId),
      profileUserId: toNumber(data.profileUserId),
      newsId: toNumber(data.newsId),
    };
  }
  return null;
}

/** Sign-out cleanup: clears the account baseline, notifications and badge. */
export async function resetPushForUser(userId: number): Promise<void> {
  await clearPushUserState(userId);
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
    await Notifications.setBadgeCountAsync(0);
  } catch {
    /* ignore */
  }
}
