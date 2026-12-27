import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Text } from '@/components/ui/Text';
import { usePlayerStore } from '@/store/playerStore';
import { MEDIA_INK, useThemedStyles, withAlpha, type Theme } from '@/theme';
import { formatDuration } from '@/utils/format';

/** Progress line of the full player. Follows the position on its own. */
export default function SeekBar({ onSeek }: { onSeek: (seconds: number) => void }) {
  const styles = useThemedStyles(createStyles);
  const position = usePlayerStore((s) => s.position);
  // Prefer the decoder's real duration: backend metadata can be off by a
  // second and would otherwise show 1:10 while the file already ended at 1:09.
  const total = usePlayerStore((s) => (s.duration > 0 ? s.duration : s.currentTrack?.duration || 0));
  const [preview, setPreview] = useState<number | null>(null);
  const [width, setWidth] = useState(0);

  const at = (event: GestureResponderEvent) =>
    Math.max(0, Math.min(total, (event.nativeEvent.locationX / width) * total));

  const shown = preview ?? position;
  const ratio = total > 0 ? Math.min(1, shown / total) : 0;

  return (
    <View>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel="Позиция в треке"
        accessibilityValue={{ min: 0, max: Math.round(total), now: Math.round(shown) }}
        style={styles.hit}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        // Drag only previews; the seek is sent once on release so a drag does
        // not hammer the decoder with dozens of seekTo calls.
        onStartShouldSetResponder={() => total > 0 && width > 0}
        onMoveShouldSetResponder={() => total > 0 && width > 0}
        onResponderGrant={(event) => setPreview(at(event))}
        onResponderMove={(event) => setPreview(at(event))}
        onResponderRelease={(event) => {
          onSeek(at(event));
          setPreview(null);
        }}
        onResponderTerminate={() => setPreview(null)}
      >
        <View style={styles.line}>
          <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
          <View style={[styles.thumb, { left: `${ratio * 100}%` }]} />
        </View>
      </View>
      <View style={styles.times}>
        <Text style={styles.time}>{formatDuration(shown)}</Text>
        <Text style={styles.time}>−{formatDuration(Math.max(0, total - shown))}</Text>
      </View>
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    hit: { height: 34, justifyContent: 'center' },
    line: { height: 4, borderRadius: 2, backgroundColor: withAlpha(MEDIA_INK, 0.24), pointerEvents: 'none' },
    fill: { height: 4, borderRadius: 2, backgroundColor: t.accent },
    thumb: {
      position: 'absolute',
      top: -5,
      width: 14,
      height: 14,
      marginLeft: -7,
      borderRadius: 7,
      backgroundColor: t.accent,
    },
    times: { flexDirection: 'row', justifyContent: 'space-between' },
    time: {
      color: withAlpha(MEDIA_INK, 0.72),
      fontSize: 11,
      lineHeight: 15,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
  });
