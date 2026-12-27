import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SettingCard } from '@/components/settings/parts';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Icon from '@/components/ui/Icon';
import Pane from '@/components/ui/Pane';
import Press from '@/components/ui/Press';
import { Text, TextInput } from '@/components/ui/Text';
import { MAX_FRAME } from '@/hooks/useFrameWidth';
import { apiService } from '@/services/endpoints';
import { useConnectStore } from '@/store/connectStore';
import { usePlayerStore } from '@/store/playerStore';
import { DISPLAY, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type {
  ListeningChatMessage,
  ListeningCommand,
  ListeningState,
  ListeningStatus,
  PlaylistDetail,
  PlayableTrack,
} from '@/types';
import { errorText } from '@/utils/errors';
import { pluralize } from '@/utils/format';

const DEVICE_KEY = 'steeny_listening_device_id';
const DEVICE_NAME = `RN ${Platform.OS}`;

const randomId = () =>
  'rn' +
  Array.from({ length: 30 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

const getDeviceId = async () => {
  let id = await AsyncStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = randomId();
    await AsyncStorage.setItem(DEVICE_KEY, id);
  }
  return id;
};

const playableSongs = (playlist: PlaylistDetail): PlayableTrack[] =>
  playlist.songs.map((song) => ({
    key: `local:${song.id}`,
    songId: song.id,
    title: song.title,
    artist: song.artist,
    duration: song.duration,
    artwork: song.cover_url,
    plays: song.plays,
    fileUrl: song.file_url,
  }));

interface Props {
  visible: boolean;
  playlist: PlaylistDetail;
  onClose: () => void;
}

export default function ListeningRoom({ visible, playlist, onClose }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [status, setStatus] = useState<ListeningStatus | null>(null);
  const [chat, setChat] = useState<ListeningChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView | null>(null);
  const statusRef = useRef<ListeningStatus | null>(null);
  const chatCursor = useRef(0);
  const stateSeq = useRef(0);
  const pendingAck = useRef<Set<number>>(new Set());
  const heartbeatBusy = useRef(false);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    getDeviceId().then(setDeviceId).catch(() => {});
  }, []);

  // Everyone in the room hears their own device, so Connect must not move the sound away.
  const listening = visible && Boolean(status?.active && status.joined);
  useEffect(() => {
    if (!listening) return;
    const { hold } = useConnectStore.getState();
    hold(true);
    return () => hold(false);
  }, [listening]);

  const canStart = playlist.can_edit && !playlist.is_default && playlist.songs.length > 0;

  const buildState = useCallback((): ListeningState => {
    const player = usePlayerStore.getState();
    const ids = playlist.songs.map((song) => song.id);
    let current = player.currentTrack?.songId ?? ids[0];
    if (!current || !ids.includes(current)) current = ids[0];
    const isCurrent = current === player.currentTrack?.songId;
    return {
      queue_ids: ids,
      current_song_id: current,
      position: isCurrent ? Math.max(0, player.position) : 0,
      playing: isCurrent ? player.isPlaying : false,
      shuffle: player.shuffle,
      repeat: player.repeat === 'one',
      repeat_mode: player.repeat,
    };
  }, [playlist.songs]);

  const mergeChat = useCallback((incoming: ListeningChatMessage[]) => {
    if (!incoming.length) return;
    setChat((prev) => {
      const map = new Map(prev.map((message) => [message.id, message]));
      for (const message of incoming) map.set(message.id, message);
      const next = [...map.values()].sort((a, b) => a.id - b.id);
      chatCursor.current = Math.max(chatCursor.current, ...next.map((message) => message.id));
      return next;
    });
  }, []);

  const applyRemoteState = useCallback((state: ListeningState) => {
    const index = playlist.songs.findIndex((song) => song.id === state.current_song_id);
    if (index < 0) return;
    const player = usePlayerStore.getState();
    if (player.currentTrack?.songId !== state.current_song_id) {
      player.setQueue(playableSongs(playlist), index, undefined, state.playing);
      if (state.position > 0) {
        setTimeout(() => usePlayerStore.getState().seekTo(state.position), 350);
      }
      return;
    }
    if (Math.abs(player.position - state.position) > 2.5) player.seekTo(state.position);
    if (player.isPlaying !== state.playing) player.setPlaying(state.playing);
  }, [playlist]);

  const applyCommands = useCallback((commands: ListeningCommand[]) => {
    const player = usePlayerStore.getState();
    for (const item of commands) {
      const payload = item.payload || {};
      try {
        if (item.command === 'select_track') {
          const songId = Number(payload.song_id);
          const index = playlist.songs.findIndex((song) => song.id === songId);
          if (index >= 0) {
            player.setQueue(playableSongs(playlist), index, undefined, payload.playing !== false);
          }
        } else if (item.command === 'set_playing') {
          player.setPlaying(!!payload.playing);
        } else if (item.command === 'seek') {
          player.seekTo(Number(payload.position) || 0);
        } else if (item.command === 'next') {
          player.next();
        } else if (item.command === 'previous') {
          player.previous();
        } else if (item.command === 'set_shuffle') {
          const target = !!payload.value;
          if (player.shuffle !== target) player.toggleShuffle();
        } else if (item.command === 'set_repeat') {
          const mode = payload.mode === 'one' || payload.mode === 'all' || payload.mode === 'off'
            ? payload.mode
            : payload.value
              ? 'one'
              : 'off';
          let guard = 0;
          while (usePlayerStore.getState().repeat !== mode && guard < 4) {
            usePlayerStore.getState().cycleRepeat();
            guard += 1;
          }
        }
        if (typeof item.id === 'number') pendingAck.current.add(item.id);
      } catch {
        /* one bad command must not stop the rest */
      }
    }
  }, [playlist]);

  const refresh = useCallback(async () => {
    if (!deviceId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiService.listeningStatus(playlist.id, deviceId);
      setStatus(res.data);
      if (res.data.host_state_seq) stateSeq.current = res.data.host_state_seq;
      if (res.data.chat) mergeChat(res.data.chat);
    } catch (e) {
      setError(errorText(e, 'Не удалось загрузить комнату'));
    } finally {
      setLoading(false);
    }
  }, [deviceId, mergeChat, playlist.id]);

  useEffect(() => {
    if (!visible || !deviceId) return;
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, deviceId, refresh]);

  const heartbeat = useCallback(async () => {
    const current = statusRef.current;
    if (!current?.active || !current.joined || !current.session_id || !current.host_epoch) return;
    if (!deviceId || heartbeatBusy.current) return;
    heartbeatBusy.current = true;
    try {
      const body: Parameters<typeof apiService.listeningHeartbeat>[1] = {
        device_id: deviceId,
        session_id: current.session_id,
        host_epoch: current.host_epoch,
        chat_after: chatCursor.current,
      };
      if (current.is_host) {
        stateSeq.current += 1;
        body.state = buildState();
        body.state_seq = stateSeq.current;
        if (pendingAck.current.size) body.ack_ids = [...pendingAck.current];
      }
      const res = await apiService.listeningHeartbeat(playlist.id, body);
      if (res.data.active === false) {
        setStatus(res.data);
        setChat([]);
        return;
      }
      setStatus(res.data);
      if (res.data.host_state_seq) {
        stateSeq.current = Math.max(stateSeq.current, res.data.host_state_seq);
      }
      if (res.data.chat) mergeChat(res.data.chat);
      if (current.is_host) {
        pendingAck.current.clear();
        if (res.data.commands?.length) applyCommands(res.data.commands);
      } else if (res.data.state) {
        applyRemoteState(res.data.state);
      }
    } catch (e) {
      setError(errorText(e, 'Связь с комнатой потеряна'));
      if ((e as { response?: { status?: number } })?.response?.status === 409) {
        void refresh();
      }
    } finally {
      heartbeatBusy.current = false;
    }
  }, [applyCommands, applyRemoteState, buildState, deviceId, mergeChat, playlist.id, refresh]);

  useEffect(() => {
    if (!visible || !status?.active || !status.joined) return;
    const timer = setInterval(() => {
      void heartbeat();
    }, 1200);
    return () => clearInterval(timer);
  }, [visible, status?.active, status?.joined, heartbeat]);

  useEffect(() => {
    if (chat.length === 0) return;
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [chat]);

  const start = async () => {
    if (!deviceId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiService.listeningStart(playlist.id, {
        device_id: deviceId,
        device_name: DEVICE_NAME,
        state: buildState(),
      });
      setStatus(res.data);
      stateSeq.current = res.data.host_state_seq ?? 0;
      if (res.data.chat) mergeChat(res.data.chat);
    } catch (e) {
      setError(errorText(e, 'Не удалось начать прослушивание'));
    } finally {
      setBusy(false);
    }
  };

  const join = async () => {
    if (!deviceId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiService.listeningJoin(playlist.id, {
        device_id: deviceId,
        device_name: DEVICE_NAME,
      });
      setStatus(res.data);
      if (res.data.state) applyRemoteState(res.data.state);
    } catch (e) {
      setError(errorText(e, 'Не удалось присоединиться'));
    } finally {
      setBusy(false);
    }
  };

  const leave = async (endForAll: boolean) => {
    const current = statusRef.current;
    if (!deviceId || !current?.session_id || !current.host_epoch || busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiService.listeningLeave(playlist.id, {
        device_id: deviceId,
        session_id: current.session_id,
        host_epoch: current.host_epoch,
        end_for_all: endForAll,
      });
      setStatus(null);
      setChat([]);
      onClose();
    } catch (e) {
      setError(errorText(e, 'Не удалось выйти из комнаты'));
    } finally {
      setBusy(false);
    }
  };

  const sendControl = async (command: string, payload: Record<string, unknown>) => {
    const current = statusRef.current;
    if (!deviceId || !current?.session_id || !current.host_epoch || busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiService.listeningControl(playlist.id, {
        device_id: deviceId,
        session_id: current.session_id,
        request_id: randomId(),
        command,
        payload,
      });
    } catch (e) {
      setError(errorText(e, 'Не удалось отправить команду'));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    const body = draft.trim();
    const current = statusRef.current;
    if (!body || !deviceId || !current?.session_id || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiService.listeningChat(playlist.id, {
        device_id: deviceId,
        session_id: current.session_id,
        request_id: randomId(),
        body,
      });
      setDraft('');
      if (res.data.message) mergeChat([res.data.message]);
    } catch (e) {
      setError(errorText(e, 'Не удалось отправить сообщение'));
    } finally {
      setSending(false);
    }
  };

  const joined = !!status?.joined;
  const isHost = !!status?.is_host;
  const controlsAllowed = joined && (isHost || status?.control_mode === 'everyone');

  const chatComposer = joined ? (
    <>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        style={styles.input}
        placeholder="Сообщение в чат"
        placeholderTextColor={theme.muted}
        accessibilityLabel="Сообщение в чат"
        multiline
        maxLength={500}
      />
      <Press
        accessibilityLabel="Отправить"
        disabled={!draft.trim() || sending}
        style={styles.send}
        onPress={send}
      >
        <Icon name="send" size={18} color={theme.onAccent} />
      </Press>
    </>
  ) : null;

  const renderInvite = () => (
    <View style={styles.intro}>
      <View style={styles.introIcon}>
        <Icon name="together" size={30} color={theme.accent} />
      </View>
      <Text style={styles.introTitle}>Слушайте вместе</Text>
      <Text style={styles.introText}>
        Запустите комнату: участники увидят очередь и смогут поставить трек. Чат и синхронизация
        работают, пока комната открыта.
      </Text>
      {canStart ? (
        <Button label="Начать прослушивание" icon="play" busy={busy} onPress={start} />
      ) : (
        <Text style={styles.introText}>
          Запустить комнату может владелец или редактор плейлиста.
        </Text>
      )}
    </View>
  );

  const renderRoom = (room: ListeningStatus) => {
    const people = room.listener_count ?? 0;
    return (
      <>
        <View style={styles.room}>
          <Cover url={playlist.cover_url} size={58} radius={12} color={playlist.cover_color} icon="playlist" />
          <View style={styles.grow}>
            <Text style={styles.roomTitle} numberOfLines={1}>
              {playlist.name}
            </Text>
            <Text style={styles.roomMeta}>
              Ведущий: {room.host?.username || '—'} · {people}{' '}
              {pluralize(people, 'участник', 'участника', 'участников')}
            </Text>
          </View>
        </View>

        {!joined ? (
          <Button label="Присоединиться" icon="together" busy={busy} onPress={join} />
        ) : (
          <>
            <SettingCard
              title={
                isHost
                  ? 'Вы ведущий'
                  : room.control_mode === 'everyone'
                    ? 'Управление общее'
                    : 'Управляет ведущий'
              }
            >
              {controlsAllowed ? (
                <View style={styles.controls}>
                  <Press
                    accessibilityLabel="Предыдущий трек"
                    disabled={busy}
                    style={styles.control}
                    onPress={() => sendControl('previous', {})}
                  >
                    <Icon name="rewind" size={23} color={theme.text} />
                  </Press>
                  <Press
                    accessibilityLabel={room.state?.playing ? 'Пауза' : 'Играть'}
                    disabled={busy}
                    style={[styles.control, styles.controlMain]}
                    onPress={() => sendControl('set_playing', { playing: !room.state?.playing })}
                  >
                    <Icon name={room.state?.playing ? 'pause' : 'play'} size={24} color={theme.onAccent} />
                  </Press>
                  <Press
                    accessibilityLabel="Следующий трек"
                    disabled={busy}
                    style={styles.control}
                    onPress={() => sendControl('next', {})}
                  >
                    <Icon name="forward" size={23} color={theme.text} />
                  </Press>
                </View>
              ) : (
                <Text style={styles.roomMeta}>Треки переключает {room.host?.username || 'ведущий'}.</Text>
              )}
            </SettingCard>

            <SettingCard title="Участники">
              {(room.participants ?? []).map((person) => (
                <View key={`${person.id}-${person.device_name}`} style={styles.person}>
                  <Avatar url={person.avatar_url} name={person.username} size={34} />
                  <Text style={styles.personName} numberOfLines={1}>
                    {person.username}
                    {person.is_self ? ' (вы)' : ''}
                  </Text>
                  {person.is_host ? <Text style={styles.host}>ведущий</Text> : null}
                </View>
              ))}
            </SettingCard>

            <SettingCard title="Чат">
              {chat.length === 0 ? (
                <Text style={styles.roomMeta}>Сообщений пока нет</Text>
              ) : (
                chat.map((message) => (
                  <View
                    key={message.id}
                    style={[styles.bubble, message.is_self ? styles.mine : styles.theirs]}
                  >
                    {message.is_self ? null : <Text style={styles.author}>{message.username}</Text>}
                    <Text style={[styles.body, message.is_self && { color: theme.onAccent }]}>
                      {message.body}
                    </Text>
                  </View>
                ))
              )}
            </SettingCard>

            <Button
              label={isHost ? 'Завершить для всех' : 'Выйти из комнаты'}
              icon="logout"
              kind="danger"
              disabled={busy}
              onPress={() => leave(isHost)}
            />
          </>
        )}
      </>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.frame}>
        <Pane title="Слушать вместе" scroll={false} onBack={onClose} footer={chatComposer}>
          {loading && !status ? (
            <ActivityIndicator color={theme.accent} style={styles.spinner} />
          ) : (
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
            >
              {error ? <Text style={styles.error}>{error}</Text> : null}
              {status?.active ? renderRoom(status) : renderInvite()}
            </ScrollView>
          )}
        </Pane>
      </View>
    </Modal>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    // The modal covers the whole browser window, the page only its column.
    frame: { flex: 1, width: '100%', maxWidth: MAX_FRAME, alignSelf: 'center' },
    grow: { flex: 1, minWidth: 0 },
    spinner: { marginTop: 40 },
    content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 },
    error: { color: t.danger, fontSize: 13, lineHeight: 18, marginBottom: 12 },
    intro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingVertical: 40 },
    introIcon: {
      width: 72,
      height: 72,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(t.accent, 0.16),
    },
    introTitle: { color: t.text, fontFamily: DISPLAY, fontSize: 22, lineHeight: 30 },
    introText: { maxWidth: 320, color: t.muted, fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
    room: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
    roomTitle: { color: t.text, fontSize: 16, lineHeight: 22, fontWeight: '800' },
    roomMeta: { color: t.muted, fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
    controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22 },
    control: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    controlMain: { width: 58, height: 58, borderRadius: 29, backgroundColor: t.accent },
    person: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 11 },
    personName: { flex: 1, color: t.text, fontSize: 13.5, fontWeight: '800' },
    host: { color: t.accent, fontSize: 11, fontWeight: '800' },
    bubble: { maxWidth: '88%', marginTop: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
    theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 5, backgroundColor: t.hover },
    mine: { alignSelf: 'flex-end', borderBottomRightRadius: 5, backgroundColor: t.accent },
    author: { color: t.accentSoft, fontSize: 11.5, lineHeight: 16, fontWeight: '800' },
    body: { color: t.text, fontSize: 14, lineHeight: 20 },
    input: {
      flex: 1,
      minHeight: 44,
      maxHeight: 110,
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
  });
