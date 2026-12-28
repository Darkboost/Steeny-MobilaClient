import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, type LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import LyricsSheet from '@/components/player/LyricsSheet';
import SingerWords from '@/components/player/SingerWords';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useLyrics, type Lyrics } from '@/hooks/useLyrics';
import { usePlayerStore } from '@/store/playerStore';
import { useSingerStore } from '@/store/singerStore';
import { DISPLAY, MEDIA_INK, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { PlayableTrack, SingerDocument, SingerLine } from '@/types';
import { lineAt, LYRICA_NAME, type SyncedLine } from '@/utils/lyrics';
import { openPlusCheckout } from '@/utils/plus';
import { matchSingerLines, singerLineOpacity, type SingerSettings } from '@/utils/singer';

/** After a manual scroll the words wait this long before returning to the line that sounds. */
const HOLD_MS = 5000;
/** Word fill tick; native playback progress events arrive about once a second. */
const WORD_TICK_MS = 40;

interface Props {
  track: PlayableTrack;
  /** The texts stay loaded while the cover is shown instead of them. */
  visible: boolean;
}

/** The words over the player's backdrop. Mount it with the track's key. */
export default function LyricsView({ track, visible }: Props) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const lyrics = useLyrics(track, visible);
  const settings = useSingerStore((s) => s.settings);
  const toggleSinger = useSingerStore((s) => s.toggleEnabled);
  const [sheetOpen, setSheetOpen] = useState(false);
  const {
    shown, lines, sync, texts,
    singer, singerName, singerAvailable, singerLocked,
  } = lyrics;

  const openPlus = () => openPlusCheckout(singerName || 'Lyrica Singer v1');
  const shownError =
    sync.error && (!sync.targetId || sync.targetId === shown?.id) ? sync.error : null;
  const shownPending = sync.pending && (!sync.targetId || sync.targetId === shown?.id);
  const shownOutdated = sync.isOutdated(shown);
  const shownRegenerable = sync.isRegenerable(shown);

  if (!visible) return null;

  return (
    <>
      <View style={styles.head}>
        <Cover url={track.artwork} size={46} radius={11} />
        <View style={styles.grow} />
        {singerAvailable || singerLocked ? (
          <Press
            accessibilityLabel="Lyrica Singer v1 — подсветка слов"
            accessibilityState={{ selected: Boolean(singer) && settings.enabled }}
            style={[styles.singerPill, Boolean(singer) && settings.enabled && styles.singerPillOn]}
            onPress={singer ? toggleSinger : openPlus}
          >
            <Icon
              name={singerLocked ? 'lock' : 'sparkle'}
              size={13}
              color={Boolean(singer) && settings.enabled ? theme.accentSoft : MEDIA_INK}
            />
            <Text style={styles.singerPillText} numberOfLines={1}>
              Слова
            </Text>
            <Text style={styles.plusTag}>PLUS</Text>
          </Press>
        ) : null}
        {singer ? (
          <Press
            accessibilityLabel="Настройки подсветки слов"
            style={styles.tune}
            onPress={() => router.push('/settings/singer')}
          >
            <Icon name="sliders" size={14} color={MEDIA_INK} />
          </Press>
        ) : null}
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
        <SyncedLines
          key={String(shown?.id)}
          lines={lines}
          singer={singer}
          settings={settings}
        />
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
          {shownError ? <Text style={styles.error}>{shownError}</Text> : null}
          {shownOutdated ? (
            <Text style={styles.syncNote}>
              Сделано {sync.modelName(shown)} — можно переделать в {LYRICA_NAME}
            </Text>
          ) : null}
          <Button
            label={
              shownPending
                ? `Расставляем тайминги${sync.progress ? ` · ${Math.round(sync.progress)}%` : '…'}`
                : shownOutdated
                  ? `Пересинхронизировать в ${LYRICA_NAME}`
                  : shownRegenerable
                    ? 'Перегенерировать'
                    : 'Синхронизировать текст'
            }
            icon={shownOutdated || shownRegenerable ? 'refresh' : 'sparkle'}
            size="small"
            busy={shownPending}
            disabled={sync.pending && !shownPending}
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

/** Interpolates the playback clock between the player's progress events so the
 *  current word fills smoothly instead of jumping once a second. */
function useWordClock(active: boolean): number {
  const [time, setTime] = useState(() => usePlayerStore.getState().position);

  useEffect(() => {
    if (!active) return;
    let base = usePlayerStore.getState().position;
    let baseAt = Date.now();

    const unsubscribe = usePlayerStore.subscribe((state, prev) => {
      if (state.position !== prev.position || state.isPlaying !== prev.isPlaying) {
        base = state.position;
        baseAt = Date.now();
        setTime(base);
      }
    });
    const timer = setInterval(() => {
      if (!usePlayerStore.getState().isPlaying) return;
      const next = base + (Date.now() - baseAt) / 1000;
      setTime((prev) => (Math.abs(next - prev) >= 0.02 ? next : prev));
    }, WORD_TICK_MS);

    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [active]);

  return time;
}

/** Karaoke: the line that sounds stays in the middle of the window, and with
 *  Lyrica Singer each word on it lights up as it is sung. */
function SyncedLines({
  lines,
  singer,
  settings,
}: {
  lines: SyncedLine[];
  singer: SingerDocument | null;
  settings: SingerSettings;
}) {
  const styles = useThemedStyles(createStyles);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const scroll = useRef<ScrollView | null>(null);
  const offsets = useRef<Record<number, { y: number; height: number }>>({});
  const viewport = useRef(0);
  const holdUntil = useRef(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const matched = useMemo(
    () => (settings.enabled ? matchSingerLines(lines, singer) : []),
    [lines, singer, settings.enabled],
  );
  // A line starts with its first word, and moving the words moves that switch
  // too (mirrors the web player's `lyricsTimes`).
  const shift = settings.offset / 1000;
  const times = useMemo<SyncedLine[]>(
    () => lines.map(([at, text], i) => [
      (matched[i] ? Math.min(at, matched[i]!.start) : at) + shift,
      text,
    ]),
    [lines, matched, shift],
  );
  const active = usePlayerStore((s) => lineAt(times, s.position));
  const hasWords = matched.some(Boolean);
  const time = useWordClock(hasWords);

  const focus = useCallback((index: number) => {
    const line = offsets.current[Math.max(0, index)];
    if (!line) return;
    scroll.current?.scrollTo({
      y: Math.max(0, line.y - (viewport.current - line.height) / 2),
      animated: true,
    });
  }, []);

  useEffect(() => {
    if (Date.now() >= holdUntil.current) focus(active);
  }, [active, focus]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    },
    [],
  );

  const hold = useCallback(() => {
    holdUntil.current = Date.now() + HOLD_MS;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(
      () => focus(lineAt(times, usePlayerStore.getState().position)),
      HOLD_MS,
    );
  }, [focus, times]);

  const onLinePress = useCallback(
    (at: number) => {
      holdUntil.current = 0;
      seekTo(at);
    },
    [seekTo],
  );

  const onLineLayout = useCallback(
    (index: number, box: { y: number; height: number }) => {
      offsets.current[index] = box;
      // The words may open in the middle of the song.
      if (index === lineAt(times, usePlayerStore.getState().position)) focus(index);
    },
    [focus, times],
  );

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
        <LyricLine
          key={`${at}-${index}`}
          at={at}
          index={index}
          text={line}
          active={index === active}
          opacity={singerLineOpacity(settings, index === active, index === active + 1)}
          words={matched[index] ?? null}
          time={index === active ? time - shift : null}
          settings={settings}
          styles={styles}
          onPress={onLinePress}
          onLayout={onLineLayout}
        />
      ))}
    </ScrollView>
  );
}

interface LineProps {
  at: number;
  index: number;
  text: string;
  active: boolean;
  opacity: number;
  words: SingerLine | null;
  time: number | null;
  settings: SingerSettings;
  styles: ReturnType<typeof createStyles>;
  onPress: (at: number) => void;
  onLayout: (index: number, box: { y: number; height: number }) => void;
}

const LyricLine = memo(function LyricLine({
  at, index, text, active, opacity, words, time, settings, styles, onPress, onLayout,
}: LineProps) {
  return (
    <Text
      onPress={() => onPress(at)}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => onLayout(index, nativeEvent.layout)}
      style={[styles.line, { opacity }]}
    >
      {words ? (
        <SingerWords line={words} time={time} settings={settings} />
      ) : (
        text || '♪'
      )}
    </Text>
  );
});

const createStyles = (t: Theme) =>
  StyleSheet.create({
    grow: { flex: 1, minWidth: 0 },
    head: { flexDirection: 'row', alignItems: 'center', paddingTop: 14, paddingBottom: 10, gap: 8 },
    singerPill: {
      height: 34,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      borderRadius: 17,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.14)',
    },
    singerPillOn: { borderColor: withAlpha(t.accent, 0.7), backgroundColor: withAlpha(t.accent, 0.22) },
    singerPillText: { color: MEDIA_INK, fontSize: 12, fontWeight: '800' },
    plusTag: {
      paddingHorizontal: 5,
      borderRadius: 8,
      overflow: 'hidden',
      color: t.onAccent,
      backgroundColor: t.accent,
      fontSize: 9.5,
      lineHeight: 15,
      fontWeight: '900',
    },
    tune: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 17,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
    },
    source: {
      maxWidth: 220,
      flexShrink: 1,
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
      fontFamily: DISPLAY,
      fontSize: 22,
      lineHeight: 30,
      paddingVertical: 8,
    },
    missing: { alignItems: 'center', gap: 14 },
    note: { color: withAlpha(MEDIA_INK, 0.74), fontSize: 14, lineHeight: 20, textAlign: 'center' },
    sync: { alignItems: 'center', gap: 8, paddingVertical: 10 },
    syncNote: { color: withAlpha(MEDIA_INK, 0.72), fontSize: 12, lineHeight: 17, textAlign: 'center' },
    error: { color: t.danger, fontSize: 12.5, lineHeight: 17, textAlign: 'center' },
  });
