import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import BottomSheet, { useSheetStyles } from '@/components/BottomSheet';
import Gradient from '@/components/ui/Gradient';
import Icon, { type IconName } from '@/components/ui/Icon';
import Slider from '@/components/ui/Slider';
import { Text } from '@/components/ui/Text';
import Toggle from '@/components/ui/Toggle';
import { useConnectStore } from '@/store/connectStore';
import { usePlayerStore } from '@/store/playerStore';
import { useShellStore } from '@/store/shellStore';
import { DISPLAY, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { ConnectClientType, ConnectDevice } from '@/types';

const DEVICE_ICONS: Record<ConnectClientType, IconName> = {
  mobile: 'mobile',
  desktop: 'desktop',
  browser: 'connect',
};

const deviceStatus = ({ state, client_type: type }: ConnectDevice) => {
  if (type !== 'desktop' && state?.audio_ready === false) return 'Сначала нажмите там Play';
  const title = state?.track?.title;
  if (title && state.playing) return `Играет: ${title}`;
  return 'Готово к воспроизведению';
};

/** «Steeny Connect»: where the music plays now, how loud, and where else it can go. */
export default function ConnectSheet() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const sheet = useSheetStyles();
  const visible = useShellStore((s) => s.connectOpen);
  const setOpen = useShellStore((s) => s.setConnectOpen);
  const { enabled, online, deviceName, devices, target, targetVolume, connectingId, error } =
    useConnectStore();
  const { refresh, select, setVolume, setEnabled } = useConnectStore.getState();
  const track = usePlayerStore((s) => s.currentTrack);
  const playing = usePlayerStore((s) => s.isPlaying);
  const ownVolume = usePlayerStore((s) => s.volume);

  useEffect(() => {
    if (visible) refresh();
  }, [visible, refresh]);

  const volume = Math.round((target ? targetVolume : ownVolume) * 100);
  const others = devices.filter((device) => device.device_id !== target?.device_id);
  const names = devices.map((device) => device.name);
  // Two browsers on one computer introduce themselves the same way.
  const label = ({ name, device_id: id }: ConnectDevice) =>
    names.filter((other) => other === name).length > 1 ? `${name} · ${id.slice(-4).toUpperCase()}` : name;

  return (
    <BottomSheet visible={visible} title="Steeny Connect" onClose={() => setOpen(false)}>
      <View style={styles.now}>
        <Gradient line={[0, 0, 1, 1]} stops={[[0, theme.accent, 0.26], [1, theme.accent, 0.06]]} />
        <View style={styles.nowRow}>
          <View style={styles.nowIcon}>
            <Icon
              name={target ? DEVICE_ICONS[target.client_type] : 'mobile'}
              size={24}
              color={theme.accent}
            />
          </View>
          <View style={styles.info}>
            <Text style={styles.nowLabel}>{playing ? 'СЕЙЧАС ИГРАЕТ НА' : 'ВЫБРАНО'}</Text>
            <Text style={styles.nowName} numberOfLines={1}>
              {target ? label(target) : 'Это устройство'}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {track ? `${track.title} — ${track.artist}` : deviceName}
            </Text>
          </View>
        </View>
        <View style={styles.volume}>
          <Icon name="volume" size={18} color={theme.muted} />
          <Slider
            label={`Громкость: ${target?.name ?? 'это устройство'}`}
            value={volume}
            onChange={(value) => setVolume(value / 100)}
          />
          <Text style={styles.percent}>{volume}%</Text>
        </View>
      </View>

      {error ? <Text style={sheet.error}>{error}</Text> : null}

      {enabled && (others.length > 0 || target) ? (
        <Text style={styles.caption}>ДРУГИЕ УСТРОЙСТВА</Text>
      ) : null}
      {target ? (
        <DeviceRow
          icon="mobile"
          name="Это устройство"
          meta={`Продолжить на ${deviceName}`}
          disabled={connectingId !== null}
          onPress={() => void select(null)}
        />
      ) : null}
      {others.map((device) => (
        <DeviceRow
          key={device.device_id}
          icon={DEVICE_ICONS[device.client_type] ?? 'connect'}
          name={label(device)}
          meta={connectingId === device.device_id ? 'Подключаемся…' : deviceStatus(device)}
          busy={connectingId === device.device_id}
          disabled={connectingId !== null}
          onPress={() => void select(device.device_id)}
        />
      ))}
      {enabled && others.length === 0 && !target ? (
        <View style={styles.empty}>
          <Icon name="desktop" size={26} color={theme.muted} />
          <Text style={styles.emptyText}>
            {online
              ? 'Откройте Steeny на компьютере, в браузере или на другом телефоне с этим же аккаунтом — устройство появится здесь само.'
              : 'Ищем устройства…'}
          </Text>
        </View>
      ) : null}

      <View style={styles.switch}>
        <View style={styles.info}>
          <Text style={styles.name}>Доступно для Connect</Text>
          <Text style={styles.meta}>
            {enabled
              ? `Другие устройства видят «${deviceName}» и могут включать на нём музыку`
              : 'Устройство скрыто, управление недоступно'}
          </Text>
        </View>
        <Toggle
          value={enabled}
          label="Доступно для Steeny Connect"
          onChange={(value) => void setEnabled(value)}
        />
      </View>
    </BottomSheet>
  );
}

interface RowProps {
  icon: IconName;
  name: string;
  meta: string;
  busy?: boolean;
  disabled: boolean;
  onPress: () => void;
}

function DeviceRow({ icon, name, meta, busy, disabled, onPress }: RowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Играть здесь: ${name}`}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      style={({ pressed }) => [styles.device, pressed && styles.pressed]}
      onPress={onPress}
    >
      <View style={styles.icon}>
        {busy ? (
          <ActivityIndicator color={theme.accent} size="small" />
        ) : (
          <Icon name={icon} size={20} color={theme.text} />
        )}
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {meta}
        </Text>
      </View>
    </Pressable>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    now: { overflow: 'hidden', borderRadius: 18, padding: 14, gap: 8 },
    nowRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
    nowIcon: {
      width: 50,
      height: 50,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(t.accent, 0.16),
    },
    nowLabel: { color: t.accent, fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 1.1 },
    nowName: { color: t.text, fontFamily: DISPLAY, fontSize: 18, lineHeight: 25, letterSpacing: -0.3 },
    volume: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    percent: {
      width: 40,
      color: t.muted,
      fontSize: 12,
      fontWeight: '800',
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
    },
    caption: {
      color: t.muted,
      fontSize: 10.5,
      lineHeight: 15,
      fontWeight: '800',
      letterSpacing: 1.1,
      marginTop: 20,
      marginBottom: 4,
    },
    device: {
      minHeight: 60,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 8,
      marginHorizontal: -8,
      borderRadius: 14,
    },
    pressed: { backgroundColor: t.hover },
    icon: {
      width: 42,
      height: 42,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(t.text, 0.06),
    },
    info: { flex: 1, minWidth: 0 },
    name: { color: t.text, fontSize: 14, lineHeight: 19, fontWeight: '800' },
    meta: { color: t.muted, fontSize: 12, lineHeight: 16.5 },
    empty: { alignItems: 'center', gap: 12, paddingVertical: 22, paddingHorizontal: 10 },
    emptyText: { color: t.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
    switch: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      marginTop: 14,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
  });
