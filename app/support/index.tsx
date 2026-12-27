import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import ScreenState from '@/components/ScreenState';
import SupportMessageFiles from '@/components/support/SupportMessageFiles';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Icon from '@/components/ui/Icon';
import Pane from '@/components/ui/Pane';
import Press from '@/components/ui/Press';
import { Text, TextInput } from '@/components/ui/Text';
import { apiService } from '@/services/endpoints';
import { useShellStore } from '@/store/shellStore';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { SupportMessage, SupportTicket } from '@/types';
import { showAlert } from '@/utils/dialog';
import { errorText } from '@/utils/errors';
import { formatDate, formatFileSize, formatRelative } from '@/utils/format';
import {
  SUPPORT_MAX_FILES,
  SUPPORT_PICKER_ACCEPT,
  SUPPORT_PICKER_TYPES,
  isImageMime,
  pickedFromDocument,
  pickedFromImage,
  toUploadFiles,
  validatePickedFiles,
  withResolvedSize,
  type SupportPickedFile,
} from '@/utils/supportFiles';

const SUPPORT_EMAIL = 'support@steeny.xyz';

const newClientId = () => Crypto.randomUUID().replace(/-/g, '').slice(0, 32);

const dayOf = (value?: string | null) => (value ? new Date(value).toDateString() : '');

const dayLabel = (value: string) => {
  const day = dayOf(value);
  if (day === new Date().toDateString()) return 'Сегодня';
  if (day === new Date(Date.now() - 86_400_000).toDateString()) return 'Вчера';
  return formatDate(value);
};

const timeOf = (value?: string | null) =>
  value
    ? new Date(value).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : '';

export default function SupportScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const sheetStyles = useSheetStyles();
  const refreshBadges = useShellStore((s) => s.loadBadges);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [thread, setThread] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<SupportPickedFile[]>([]);
  const [uploads, setUploads] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [closing, setClosing] = useState(false);
  const scrollRef = useRef<ScrollView | null>(null);
  const threadIdRef = useRef<number | null>(null);
  const params = useLocalSearchParams<{ ticket?: string }>();
  const handledTicketRef = useRef<string | null>(null);
  // Reuse the idempotency key while retrying the same failed message.
  const pendingSendRef = useRef<{ clientId: string; signature: string } | null>(null);

  const resetDraft = useCallback(() => {
    pendingSendRef.current = null;
    setDraft('');
    setAttachments([]);
  }, []);

  const loadTickets = useCallback(async () => {
    setError(null);
    try {
      const res = await apiService.supportChats();
      setTickets(res.data.tickets);
      if (res.data.uploads !== undefined) setUploads(res.data.uploads);
    } catch (e) {
      setError(errorText(e, 'Не удалось загрузить обращения'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTickets();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadTickets]);

  const openThread = useCallback(async (ticket: SupportTicket) => {
    threadIdRef.current = ticket.id;
    setThread(ticket);
    setMessages([]);
    setThreadError(null);
    setThreadLoading(true);
    resetDraft();
    try {
      const res = await apiService.supportThread(ticket.id, true);
      if (threadIdRef.current !== ticket.id) return;
      setThread(res.data.ticket);
      setMessages(res.data.messages);
      if (res.data.uploads !== undefined) setUploads(res.data.uploads);
      loadTickets();
    } catch (e) {
      if (threadIdRef.current === ticket.id) {
        setThreadError(errorText(e, 'Не удалось открыть обращение'));
      }
    } finally {
      if (threadIdRef.current === ticket.id) setThreadLoading(false);
    }
  }, [loadTickets, resetDraft]);

  // A push tap can open a specific ticket via `/support?ticket=<id>`.
  useEffect(() => {
    const raw = params.ticket;
    if (!raw || loading || handledTicketRef.current === raw) return;
    const wanted = Number(raw);
    const ticket = tickets.find((item) => item.id === wanted);
    if (!ticket) return;
    handledTicketRef.current = raw;
    const timer = setTimeout(() => void openThread(ticket), 0);
    return () => clearTimeout(timer);
  }, [params.ticket, loading, tickets, openThread]);

  useEffect(() => {
    if (!thread || thread.status !== 'open') return;
    const id = thread.id;
    const timer = setInterval(async () => {
      if (threadIdRef.current !== id) return;
      try {
        const res = await apiService.supportThread(id, true);
        if (threadIdRef.current !== id) return;
        setThread(res.data.ticket);
        setMessages(res.data.messages);
        if (res.data.uploads !== undefined) setUploads(res.data.uploads);
      } catch {
        /* a failed poll must not close the chat */
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [thread]);

  useEffect(() => {
    if (messages.length === 0) return;
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [messages]);

  const createTicket = async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await apiService.createSupportChat();
      await loadTickets();
      openThread(res.data.ticket);
    } catch (e) {
      setError(errorText(e, 'Не удалось создать обращение'));
    } finally {
      setCreating(false);
    }
  };

  const addPicked = useCallback(
    (picked: SupportPickedFile[]) => {
      const { accepted, error } = validatePickedFiles(attachments, picked);
      if (error) showAlert('Не удалось добавить файл', error);
      if (accepted.length > 0) setAttachments([...attachments, ...accepted]);
    },
    [attachments],
  );

  const openPicker = () => {
    if (sending) return;
    if (attachments.length >= SUPPORT_MAX_FILES) {
      showAlert(
        'Вложение не добавлено',
        `В сообщение можно добавить до ${SUPPORT_MAX_FILES} файлов`,
      );
      return;
    }
    setPickerOpen(true);
  };

  const removeAttachment = (key: string) => {
    if (sending) return;
    setAttachments((current) => current.filter((item) => item.key !== key));
  };

  // Wait out the sheet's fade before presenting a picker on iOS: UIKit refuses
  // a second presentation while the modal is still dismissing.
  const fromSheet = (start: () => Promise<void>) => {
    setPickerOpen(false);
    if (Platform.OS === 'ios') {
      setTimeout(() => void start(), 320);
    } else {
      void start();
    }
  };

  const pickPhotos = async () => {
    const remaining = SUPPORT_MAX_FILES - attachments.length;
    if (remaining <= 0) return;
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          showAlert('Нет доступа к галерее', 'Разрешите доступ к фото в настройках устройства.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.9,
      });
      if (result.canceled || !result.assets?.length) return;
      const picked = await Promise.all(
        result.assets.map(async (asset, index) => withResolvedSize(pickedFromImage(asset, index))),
      );
      addPicked(picked);
    } catch (e) {
      showAlert('Не удалось выбрать фото', errorText(e, 'Попробуйте ещё раз.'));
    }
  };

  const pickFiles = async () => {
    const remaining = SUPPORT_MAX_FILES - attachments.length;
    if (remaining <= 0) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: Platform.OS === 'web' ? SUPPORT_PICKER_ACCEPT : SUPPORT_PICKER_TYPES,
        multiple: true,
        copyToCacheDirectory: true,
        base64: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const picked = await Promise.all(
        result.assets.map((asset) => withResolvedSize(pickedFromDocument(asset))),
      );
      addPicked(picked);
    } catch (e) {
      showAlert('Не удалось выбрать файл', errorText(e, 'Попробуйте ещё раз.'));
    }
  };

  const send = async () => {
    const text = draft.trim();
    if ((!text && attachments.length === 0) || !thread || sending || thread.status !== 'open') return;
    if (attachments.length > 0 && !uploads) {
      setThreadError('Загрузка файлов сейчас недоступна');
      return;
    }
    setSending(true);
    setThreadError(null);
    const signature = `${text}\u0000${attachments.map((f) => `${f.name}:${f.size ?? ''}`).join('|')}`;
    const clientId =
      pendingSendRef.current?.signature === signature
        ? pendingSendRef.current.clientId
        : newClientId();
    pendingSendRef.current = { clientId, signature };
    try {
      const uploadFiles = await toUploadFiles(attachments);
      const res = await apiService.postSupportMessage(thread.id, text, clientId, uploadFiles);
      if (threadIdRef.current !== thread.id) return;
      setMessages((prev) => [...prev, res.data.message]);
      pendingSendRef.current = null;
      setDraft('');
      setAttachments([]);
      loadTickets();
    } catch (e) {
      if (threadIdRef.current === thread.id) {
        setThreadError(errorText(e, 'Не удалось отправить сообщение'));
      }
    } finally {
      setSending(false);
    }
  };

  const closeThread = useCallback(() => {
    threadIdRef.current = null;
    setThread(null);
    setMessages([]);
    setPickerOpen(false);
    resetDraft();
    refreshBadges().catch(() => {});
  }, [refreshBadges, resetDraft]);

  const closeTicket = () => {
    if (!thread || closing || thread.status !== 'open' || !thread.can_close) return;
    const id = thread.id;
    showAlert(
      'Закрыть обращение?',
      'Вы больше не сможете писать в этот тикет. При необходимости создайте новое обращение.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Закрыть',
          style: 'destructive',
          onPress: () => {
            setClosing(true);
            setThreadError(null);
            apiService
              .closeSupportChat(id)
              .then((res) => {
                if (threadIdRef.current !== id) return;
                setThread(res.data.ticket);
                void loadTickets();
              })
              .catch((e) => {
                if (threadIdRef.current === id) {
                  setThreadError(errorText(e, 'Не удалось закрыть обращение'));
                }
              })
              .finally(() => setClosing(false));
          },
        },
      ],
    );
  };

  if (thread) {
    const open = thread.status === 'open';
    const canSend = Boolean(draft.trim() || attachments.length > 0) && !sending;
    const composer = open ? (
      <View style={styles.composer}>
        {attachments.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.attachments}
          >
            {attachments.map((file) => (
              <View key={file.key} style={styles.attachment}>
                {isImageMime(file.type) ? (
                  <Image source={{ uri: file.uri }} style={styles.attachmentThumb} />
                ) : (
                  <View style={styles.attachmentIcon}>
                    <Icon name="file" size={16} color={theme.accent} />
                  </View>
                )}
                <View style={styles.attachmentText}>
                  <Text style={styles.attachmentName} numberOfLines={1}>
                    {file.name}
                  </Text>
                  <Text style={styles.attachmentMeta} numberOfLines={1}>
                    {formatFileSize(file.size ?? 0)}
                  </Text>
                </View>
                <Press
                  accessibilityLabel={`Убрать ${file.name}`}
                  hitSlop={8}
                  disabled={sending}
                  style={styles.attachmentRemove}
                  onPress={() => removeAttachment(file.key)}
                >
                  <Icon name="close" size={12} color={theme.muted} />
                </Press>
              </View>
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.composerRow}>
          {uploads ? (
            <Press
              accessibilityLabel="Прикрепить файл"
              disabled={sending}
              style={[styles.attach, sending && styles.dimmed]}
              onPress={openPicker}
            >
              <Icon name="paperclip" size={19} color={theme.muted} />
            </Press>
          ) : null}
          <TextInput
            value={draft}
            onChangeText={setDraft}
            style={styles.input}
            placeholder="Сообщение"
            placeholderTextColor={theme.muted}
            accessibilityLabel="Сообщение"
            multiline
            maxLength={4000}
          />
          <Press
            accessibilityLabel="Отправить"
            disabled={!canSend}
            style={[styles.send, !canSend && styles.dimmed]}
            onPress={send}
          >
            {sending ? (
              <ActivityIndicator size="small" color={theme.onAccent} />
            ) : (
              <Icon name="send" size={18} color={theme.onAccent} />
            )}
          </Press>
        </View>
        {attachments.length === 0 ? (
          <Text style={styles.attachHint}>
            {uploads
              ? `До ${SUPPORT_MAX_FILES} файлов · 8 МБ каждый · вместе до 10 МБ`
              : 'Загрузка вложений сейчас недоступна'}
          </Text>
        ) : null}
      </View>
    ) : (
      <Text style={styles.closed}>Обращение закрыто. Создайте новое, если вопрос остался.</Text>
    );

    return (
      <>
        <Pane
          title={`Обращение #${thread.id}`}
          subtitle={[open ? 'Открыто' : 'Закрыто', thread.created_at && `создано ${formatRelative(thread.created_at)}`]
            .filter(Boolean)
            .join(' · ')}
          scroll={false}
          onBack={closeThread}
          action={
            open && thread.can_close ? (
              <Button label="Закрыть" kind="soft" size="small" busy={closing} onPress={closeTicket} />
            ) : null
          }
          footer={composer}
        >
          {threadLoading && messages.length === 0 ? (
            <ActivityIndicator color={theme.accent} style={styles.spinner} />
          ) : (
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={styles.messages}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
            >
              <Text style={styles.polite}>Общайтесь вежливо, иначе администратор закроет обращение.</Text>
              {messages.map((message, index) => (
                <Message
                  key={message.id}
                  ticketId={thread.id}
                  message={message}
                  previous={messages[index - 1]}
                />
              ))}
              {threadError ? <Text style={styles.error}>{threadError}</Text> : null}
            </ScrollView>
          )}
        </Pane>
        <BottomSheet
          visible={pickerOpen}
          title="Прикрепить"
          subtitle="Фото из галереи или файл с устройства"
          scroll={false}
          onClose={() => setPickerOpen(false)}
        >
          <Press style={sheetStyles.row} onPress={() => fromSheet(pickPhotos)}>
            <Icon name="image" size={20} color={theme.accent} />
            <Text style={sheetStyles.rowLabel}>Фото</Text>
            <Icon name="chevron-right" size={15} color={theme.muted} />
          </Press>
          <Press style={sheetStyles.row} onPress={() => fromSheet(pickFiles)}>
            <Icon name="file" size={20} color={theme.accent} />
            <Text style={sheetStyles.rowLabel}>Файл</Text>
            <Icon name="chevron-right" size={15} color={theme.muted} />
          </Press>
          <Text style={sheetStyles.hint}>
            PNG, JPG, GIF, WEBP, PDF, ZIP, TXT или LOG. До {SUPPORT_MAX_FILES} файлов, 8 МБ каждый,
            вместе до 10 МБ.
          </Text>
        </BottomSheet>
      </>
    );
  }

  return (
    <Pane title="Поддержка" subtitle="Steeny · отвечаем в чатах обращений">
      <Text style={styles.author}>Поддержка Steeny</Text>
      <View style={[styles.bubble, styles.theirs]}>
        <Text style={styles.body}>
          Здравствуйте! Если что-то не работает или есть вопрос, создайте обращение. У него будет свой
          чат с номером, туда мы и ответим.{'\n\n'}Опишите, что делали, что ожидали и что получилось.
          Если дело в треке, укажите исполнителя и название.
        </Text>
      </View>
      <Button label="Создать обращение" busy={creating} style={styles.create} onPress={createTicket} />
      <Text style={styles.mail}>
        Можно написать и на{' '}
        <Text
          accessibilityRole="link"
          style={styles.mailLink}
          onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})}
        >
          {SUPPORT_EMAIL}
        </Text>
      </Text>

      <ScreenState loading={loading} error={error} onRetry={loadTickets}>
        {tickets.length > 0 ? <Text style={styles.caption}>Обращения</Text> : null}
        {tickets.map((ticket) => (
          <Pressable
            key={ticket.id}
            accessibilityRole="button"
            style={({ pressed }) => [styles.ticket, pressed && styles.pressed]}
            onPress={() => openThread(ticket)}
          >
            <View style={styles.ticketText}>
              <View style={styles.ticketTop}>
                <Text style={styles.ticketTitle}>Обращение #{ticket.id}</Text>
                {ticket.status === 'closed' ? <Text style={styles.status}>закрыто</Text> : null}
                <Text style={styles.ticketTime}>{formatRelative(ticket.last_message_at)}</Text>
              </View>
              <Text style={styles.preview} numberOfLines={1}>
                {ticket.last_message?.preview || 'Пока нет сообщений'}
              </Text>
            </View>
            <Badge count={ticket.unread} />
          </Pressable>
        ))}
      </ScreenState>
    </Pane>
  );
}

function Message({
  ticketId,
  message,
  previous,
}: {
  ticketId: number;
  message: SupportMessage;
  previous?: SupportMessage;
}) {
  const styles = useThemedStyles(createStyles);
  const mine = message.author === 'user';
  const newDay = Boolean(message.created_at) && dayOf(message.created_at) !== dayOf(previous?.created_at);
  const files = message.files ?? [];
  return (
    <>
      {newDay ? <Text style={styles.day}>{dayLabel(message.created_at ?? '')}</Text> : null}
      {!mine && (newDay || previous?.author !== 'staff') ? (
        <Text style={styles.author}>{message.staff_name || 'Поддержка Steeny'}</Text>
      ) : null}
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
        {message.body ? (
          <Text selectable style={[styles.body, mine && styles.mineText]}>
            {message.body}
          </Text>
        ) : null}
        {files.length > 0 ? (
          <SupportMessageFiles ticketId={ticketId} files={files} mine={mine} />
        ) : null}
        <Text style={[styles.sent, mine && styles.mineSent]}>
          {timeOf(message.created_at)}
          {mine && message.read_at ? ' · прочитано' : ''}
        </Text>
      </View>
    </>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    spinner: { marginTop: 40 },
    messages: { paddingHorizontal: 14, paddingVertical: 8, gap: 6 },
    polite: {
      padding: 11,
      marginBottom: 6,
      borderRadius: 12,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: t.borderStrong,
      color: t.muted,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: '700',
      textAlign: 'center',
    },
    day: {
      alignSelf: 'center',
      overflow: 'hidden',
      marginVertical: 8,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 11,
      color: t.muted,
      backgroundColor: t.hover,
      fontSize: 11,
      lineHeight: 16,
      fontWeight: '800',
    },
    author: { color: t.accentSoft, fontSize: 11.5, lineHeight: 17, fontWeight: '800', marginTop: 4, marginBottom: 2 },
    bubble: { maxWidth: '88%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
    theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 5, backgroundColor: withAlpha(t.text, 0.08) },
    mine: { alignSelf: 'flex-end', borderBottomRightRadius: 5, backgroundColor: t.accent },
    body: { color: t.text, fontSize: 14, lineHeight: 20.5 },
    mineText: { color: t.onAccent },
    sent: {
      alignSelf: 'flex-end',
      color: t.muted,
      fontSize: 10.5,
      lineHeight: 15,
      fontWeight: '800',
      marginTop: 2,
    },
    mineSent: { color: withAlpha(t.onAccent, 0.75) },
    error: { color: t.danger, fontSize: 13, textAlign: 'center', marginTop: 8 },
    composer: { flex: 1, gap: 8 },
    composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    attach: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.hover,
    },
    dimmed: { opacity: 0.5 },
    attachHint: { color: t.muted, fontSize: 10.5, lineHeight: 14, paddingHorizontal: 4 },
    attachments: { gap: 8, paddingVertical: 2 },
    attachment: {
      maxWidth: 210,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingLeft: 6,
      paddingRight: 5,
      paddingVertical: 5,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: withAlpha(t.card, 0.85),
    },
    attachmentThumb: { width: 32, height: 32, borderRadius: 8, backgroundColor: t.hover },
    attachmentIcon: {
      width: 32,
      height: 32,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.hover,
    },
    attachmentText: { flexShrink: 1, minWidth: 0 },
    attachmentName: { color: t.text, fontSize: 12, lineHeight: 16, fontWeight: '800' },
    attachmentMeta: { color: t.muted, fontSize: 10.5, lineHeight: 14, fontWeight: '700' },
    attachmentRemove: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.hover,
    },
    input: {
      flex: 1,
      minHeight: 44,
      maxHeight: 130,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.borderStrong,
      color: t.text,
      backgroundColor: t.card,
      fontSize: 15,
    },
    send: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
    closed: { flex: 1, color: t.muted, fontSize: 12.5, lineHeight: 18, textAlign: 'center' },
    create: { alignSelf: 'flex-start', marginTop: 12 },
    mail: { color: t.muted, fontSize: 12, lineHeight: 18, marginTop: 10, marginBottom: 22 },
    mailLink: { color: t.accent, textDecorationLine: 'underline' },
    caption: {
      color: withAlpha(t.muted, 0.85),
      fontSize: 11,
      lineHeight: 16,
      fontWeight: '800',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      marginBottom: 6,
    },
    ticket: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 8,
      paddingHorizontal: 13,
      paddingVertical: 10,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: withAlpha(t.card, 0.7),
    },
    pressed: { backgroundColor: withAlpha(t.accent, 0.16) },
    ticketText: { flex: 1, minWidth: 0, gap: 2 },
    ticketTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    ticketTitle: { flexGrow: 1, color: t.text, fontSize: 13.5, lineHeight: 19, fontWeight: '800' },
    status: { color: t.muted, fontSize: 11, fontWeight: '800' },
    ticketTime: { color: t.muted, fontSize: 11, fontWeight: '700' },
    preview: { color: t.muted, fontSize: 12.5, lineHeight: 18 },
  });
