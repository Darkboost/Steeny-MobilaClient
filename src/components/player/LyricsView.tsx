import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import LyricsSheet from '@/components/player/LyricsSheet';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useLyrics, type Lyrics } from '@/hooks/useLyrics';
import { usePlayerStore } from '@/store/playerStore';
import { DISPLAY, MEDIA_INK, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { PlayableTrack } from '@/types';
import { lineAt, type SyncedLine } from '@/utils/lyrics';

/** After a manual scroll the words wait this long before returning to the line that sounds. */
const HOLD_MS = 5000;

interface Props {
  track: PlayableTrack;
  /** The texts stay loaded while the cover is shown instead of them. */
  visible: boolean;
}

/** The words over the player's backdrop. Mount it with the track's key. */
export default function LyricsView({ track, visible }: Props) {
  const styles = useThemedStyles(createStyles);
  const lyrics = useLyrics(track, visible);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { shown, lines, sync, texts } = lyrics;

  if (!visible) return null;

  return (
    <>
      <View style={styles.head}>
        <Cover url={track.artwork} size={46} radius={11} />
        <View style={styles.grow} />
        <Press accessibilityLabel="Все тексты песни" style={styles.source} onPress={() => setSheetOpen(true)}>
          <Icon name="mic" size={14} color={MEDIA_INK} />
          <Text style={styles.sourceText} numberOfLines={1}>
            {lyrics.sourceName || 'Тексты песни'}
          </Text>
          {texts.length > 1 ? <Text style={styles.count}>{texts.length}</Text> : null}
          <Icon name="chevron-down" size={13} color={MEDIA_INK} />
        </Press>
      </View>

      {lines ? (
        <SyncedLines key={String(shown?.id)} lines={lines} />
      ) : (
        <ScrollView
          style={styles.grow}
          contentContainerStyle={styles.unsynced}
          showsVerticalScrollIndicator={false}
        >
          {shown ? (
            <Text selectable style={styles.plain}>
              {shown.plain}
            </Text>
          ) : (
            <Missing lyrics={lyrics} onSearch={() => setSheetOpen(true)} />
          )}
        </ScrollView>
      )}

      {sync.offered ? (
        <View style={styles.sync}>
          {sync.error ? <Text style={styles.error}>{sync.error}</Text> : null}
          <Button
            label={
              sync.pending
                ? `Расставляем тайминги${sync.progress ? ` · ${Math.round(sync.progress)}%` : '…'}`
                : 'Синхронизировать текст'
            }
            icon="sparkle"
            size="small"
            busy={sync.pending}
            onPress={sync.start}
          />
        </View>
      ) : null}

      <LyricsSheet
        visible={sheetOpen}
        track={track}
        lyrics={lyrics}
        onClose={() => setSheetOpen(false)}
      />
    </>
  );
}

function Missing({ lyrics, onSearch }: { lyrics: Lyrics; onSearch: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  if (lyrics.loading || (lyrics.sourcesLoading && !lyrics.instrumental)) {
    return (
      <View style={styles.missing}>
        <ActivityIndicator color={theme.accent} />
        <Text style={styles.note}>Ищем текст…</Text>
      </View>
    );
  }
  return (
    <View style={styles.missing}>
      <Text style={styles.note}>
        {lyrics.instrumental ? 'Инструментальная композиция' : 'Текст не нашёлся сам'}
      </Text>
      <Button label="Найти вручную" icon="search" kind="soft" size="small" onPress={onSearch} />
    </View>
  );
}

/** Karaoke: the line that sounds stays in the middle of the window. */
function SyncedLines({ lines }: { lines: SyncedLine[] }) {
  const styles = useThemedStyles(createStyles);
  const active = usePlayerStore((s) => lineAt(lines, s.position));
  const seekTo = usePlayerStore((s) => s.seekTo);
  const scroll = useRef<ScrollView | null>(null);
  const offsets = useRef<Record<number, { y: number; height: number }>>({});
  const viewport = useRef(0);
  const holdUntil = useRef(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const focus = (index: number) => {
    const line = offsets.current[Math.max(0, index)];
    if (!line) return;
    scroll.current?.scrollTo({
      y: Math.max(0, line.y - (viewport.current - line.height) / 2),
      animated: true,
    });
  };

  useEffect(() => {
    if (Date.now() >= holdUntil.current) focus(active);
  }, [active]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    },
    [],
  );

  const hold = () => {
    holdUntil.current = Date.now() + HOLD_MS;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(
      () => focus(lineAt(lines, usePlayerStore.getState().position)),
      HOLD_MS,
    );
  };

  return (
    <ScrollView
      ref={scroll}
      style={styles.grow}
      contentContainerStyle={styles.synced}
      showsVerticalScrollIndicator={false}
      onLayout={({ nativeEvent }) => {
        viewport.current = nativeEvent.layout.height;
      }}
      onScrollBeginDrag={hold}
      onScrollEndDrag={hold}
    >
      {lines.map(([at, line], index) => (
        <Text
          key={`${at}-${index}`}
          onPress={() => {
            holdUntil.current = 0;
            seekTo(at);
          }}
          onLayout={({ nativeEvent }) => {
            offsets.current[index] = nativeEvent.layout;
            // The words may open in the middle of the song.
            if (index === active) focus(index);
          }}
          style={[styles.line, index === active && styles.lineActive]}
        >
          {line || '♪'}
        </Text>
      ))}
    </ScrollView>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    grow: { flex: 1, minWidth: 0 },
    head: { flexDirection: 'row', alignItems: 'center', paddingTop: 14, paddingBottom: 10 },
    source: {
      maxWidth: 240,
      height: 38,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      borderRadius: 19,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
    },
    sourceText: { flexShrink: 1, color: MEDIA_INK, fontSize: 12.5, fontWeight: '800' },
    count: {
      minWidth: 18,
      paddingHorizontal: 5,
      borderRadius: 9,
      overflow: 'hidden',
      color: t.onAccent,
      backgroundColor: t.accent,
      fontSize: 10.5,
      lineHeight: 18,
      fontWeight: '900',
      textAlign: 'center',
    },
    synced: { paddingVertical: 90 },
    unsynced: { flexGrow: 1, justifyContent: 'center', paddingVertical: 20 },
    plain: { color: withAlpha(MEDIA_INK, 0.92), fontSize: 16, lineHeight: 26, fontWeight: '700' },
    line: {
      color: MEDIA_INK,
      opacity: 0.4,
      fontFamily: DISPLAY,
      fontSize: 22,
      lineHeight: 30,
      paddingVertical: 8,
    },
    lineActive: { opacity: 1 },
    missing: { alignItems: 'center', gap: 14 },
    note: { color: withAlpha(MEDIA_INK, 0.74), fontSize: 14, lineHeight: 20, textAlign: 'center' },
    sync: { alignItems: 'center', gap: 8, paddingVertical: 10 },
    error: { color: t.danger, fontSize: 12.5, lineHeight: 17, textAlign: 'center' },
  });
