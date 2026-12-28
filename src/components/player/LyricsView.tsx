import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type TextStyle,
} from 'react-native';
import { router } from 'expo-router';
import LyricsSheet from '@/components/player/LyricsSheet';
import SingerWords from '@/components/player/SingerWords';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useLyrics, type Lyrics } from '@/hooks/useLyrics';
import { playbackPositionNow, usePlayerStore } from '@/store/playerStore';
import { useSingerStore } from '@/store/singerStore';
import { DISPLAY, MEDIA_INK, useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { PlayableTrack, SingerDocument, SingerLine } from '@/types';
import { blurStyle } from '@/utils/blur';
import { cubicBezier } from '@/utils/easing';
import { lineAt, LYRICA_NAME, type SyncedLine } from '@/utils/lyrics';
import { openPlusCheckout } from '@/utils/plus';
import {
  matchSingerLines,
  singerLineLook,
  type SingerLineLook,
  type SingerSettings,
} from '@/utils/singer';

/** After a manual scroll the words wait this long before returning to the line that sounds. */
const HOLD_MS = 5000;
/** Word fill / line switch tick; native playback progress events arrive about once a second. */
const CLOCK_TICK_MS = 33;
/** The line transition from player.css: `.4s ease` for colour, filter, transform, glow. */
const LINE_TRANSITION_MS = 400;
const LINE_EASE = cubicBezier(0.25, 0.1, 0.25, 1);
/** `fpLineIn` and `fpLyricsIn` use the same decelerating curve. */
const ENTER_EASE = Easing.bezier(0.22, 1, 0.36, 1);
const LINE_ENTER_MS = 550;
const LINE_ENTER_SHIFT = 22;
const LINE_STAGGER_MS = 35;
const LINE_STAGGER_MAX_MS = 500;
const LYRICS_ENTER_MS = 500;
const LYRICS_ENTER_SHIFT = 26;
const LYRICS_ENTER_SCALE = 0.975;
const LINE_GLOW_RADIUS = 26;
const LINE_FONT_SIZE = 22;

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

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

/** An eased line style that moves to its target the way the site's CSS
 *  transition does, instead of snapping between active and idle looks. */
function useLineLook(target: SingerLineLook, reducedMotion: boolean): SingerLineLook {
  const { alpha, blur, glow, scale } = target;
  const [look, setLook] = useState<SingerLineLook>(target);
  const current = useRef<SingerLineLook>(target);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    const to: SingerLineLook = { alpha, blur, glow, scale };
    const from = current.current;
    const same =
      Math.abs(from.alpha - alpha) < 1e-3 &&
      Math.abs(from.blur - blur) < 1e-3 &&
      Math.abs(from.glow - glow) < 1e-3 &&
      Math.abs(from.scale - scale) < 1e-3;
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    if (reducedMotion || same) {
      current.current = to;
      if (!same || reducedMotion) setLook(to);
      return;
    }
    const startedAt = Date.now();
    const step = () => {
      const progress = Math.min(1, (Date.now() - startedAt) / LINE_TRANSITION_MS);
      const k = LINE_EASE(progress);
      const next: SingerLineLook = {
        alpha: lerp(from.alpha, alpha, k),
        blur: lerp(from.blur, blur, k),
        glow: lerp(from.glow, glow, k),
        scale: lerp(from.scale, scale, k),
      };
      current.current = next;
      setLook(next);
      frame.current = progress < 1 ? requestAnimationFrame(step) : null;
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
        frame.current = null;
      }
    };
  }, [alpha, blur, glow, scale, reducedMotion]);

  return look;
}

/** Extrapolated playback position sampled at the clock tick. */
function usePlaybackTime(): number {
  const [time, setTime] = useState(() => playbackPositionNow());

  useEffect(() => {
    const update = () => {
      const next = playbackPositionNow();
      setTime((prev) => (Math.abs(next - prev) >= 0.01 ? next : prev));
    };
    update();
    const unsubscribe = usePlayerStore.subscribe((state, prev) => {
      if (
        state.position !== prev.position ||
        state.isPlaying !== prev.isPlaying ||
        state.currentTrack?.key !== prev.currentTrack?.key
      ) {
        update();
      }
    });
    const timer = setInterval(() => {
      if (usePlayerStore.getState().isPlaying) update();
    }, CLOCK_TICK_MS);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);

  return time;
}

/** Index of the line that sounds at the extrapolated playback position. Only
 *  re-renders when the active line changes, not on every clock tick. */
function useActiveLine(times: SyncedLine[]): number {
  const [active, setActive] = useState(() => lineAt(times, playbackPositionNow()));

  useEffect(() => {
    const update = () => {
      const next = lineAt(times, playbackPositionNow());
      setActive((prev) => (prev === next ? prev : next));
    };
    update();
    const unsubscribe = usePlayerStore.subscribe((state, prev) => {
      if (
        state.position !== prev.position ||
        state.isPlaying !== prev.isPlaying ||
        state.currentTrack?.key !== prev.currentTrack?.key
      ) {
        update();
      }
    });
    const timer = setInterval(() => {
      if (usePlayerStore.getState().isPlaying) update();
    }, CLOCK_TICK_MS);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [times]);

  return active;
}

function WordPlayer({
  line,
  settings,
  shift,
  accent,
  textStyle,
  reducedMotion,
}: {
  line: SingerLine;
  settings: SingerSettings;
  shift: number;
  accent: string;
  textStyle: TextStyle;
  reducedMotion: boolean;
}) {
  const time = usePlaybackTime();
  return (
    <SingerWords
      line={line}
      time={time - shift}
      settings={settings}
      fontSize={LINE_FONT_SIZE}
      accent={accent}
      textStyle={textStyle}
      reducedMotion={reducedMotion}
    />
  );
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
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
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
  const hasWords = matched.some(Boolean);
  // A line starts with its first word, and moving the words moves that switch
  // too (mirrors the web player's `lyricsTimes`).
  const shift = hasWords ? settings.offset / 1000 : 0;
  const times = useMemo<SyncedLine[]>(
    () => lines.map(([at, text], i) => [
      (matched[i] ? Math.min(at, matched[i]!.start) : at) + shift,
      text,
    ]),
    [lines, matched, shift],
  );
  const active = useActiveLine(times);

  const enter = useMemo(() => new Animated.Value(reducedMotion ? 1 : 0), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (reducedMotion) {
      enter.stopAnimation();
      enter.setValue(1);
      return;
    }
    const animation = Animated.timing(enter, {
      toValue: 1,
      duration: LYRICS_ENTER_MS,
      easing: ENTER_EASE,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [enter, reducedMotion]);
  const enterStyle = useMemo(
    () => ({
      opacity: enter,
      transform: [
        {
          translateY: enter.interpolate({
            inputRange: [0, 1],
            outputRange: [LYRICS_ENTER_SHIFT, 0],
          }),
        },
        {
          scale: enter.interpolate({
            inputRange: [0, 1],
            outputRange: [LYRICS_ENTER_SCALE, 1],
          }),
        },
      ],
    }),
    [enter],
  );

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
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      focus(lineAt(times, playbackPositionNow()));
    }, HOLD_MS);
  }, [focus, times]);

  const onLinePress = useCallback(
    (at: number) => {
      holdUntil.current = 0;
      if (holdTimer.current) {
        clearTimeout(holdTimer.current);
        holdTimer.current = null;
      }
      const position = Math.max(0, at - 0.15);
      seekTo(position);
      focus(lineAt(times, position));
    },
    [focus, seekTo, times],
  );

  const onLineLayout = useCallback(
    (index: number, box: { y: number; height: number }) => {
      offsets.current[index] = box;
      // The words may open in the middle of the song.
      if (index === lineAt(times, playbackPositionNow())) focus(index);
    },
    [focus, times],
  );

  return (
    <Animated.View style={[styles.grow, enterStyle]}>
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
            next={active >= 0 && index === active + 1}
            singerOn={hasWords}
            words={matched[index] ?? null}
            shift={shift}
            settings={settings}
            accent={theme.accent}
            styles={styles}
            reducedMotion={reducedMotion}
            onPress={onLinePress}
            onLayout={onLineLayout}
          />
        ))}
      </ScrollView>
    </Animated.View>
  );
}

interface LineProps {
  at: number;
  index: number;
  text: string;
  active: boolean;
  next: boolean;
  singerOn: boolean;
  words: SingerLine | null;
  shift: number;
  settings: SingerSettings;
  accent: string;
  styles: ReturnType<typeof createStyles>;
  reducedMotion: boolean;
  onPress: (at: number) => void;
  onLayout: (index: number, box: { y: number; height: number }) => void;
}

const LyricLine = memo(function LyricLine({
  at, index, text, active, next, singerOn, words, shift, settings, accent, styles,
  reducedMotion, onPress, onLayout,
}: LineProps) {
  const enter = useMemo(() => new Animated.Value(reducedMotion ? 1 : 0), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (reducedMotion) {
      enter.stopAnimation();
      enter.setValue(1);
      return;
    }
    const animation = Animated.timing(enter, {
      toValue: 1,
      duration: LINE_ENTER_MS,
      delay: Math.min(index * LINE_STAGGER_MS, LINE_STAGGER_MAX_MS),
      easing: ENTER_EASE,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [enter, index, reducedMotion]);
  const enterStyle = useMemo(
    () => ({
      opacity: enter,
      transform: [
        {
          translateY: enter.interpolate({
            inputRange: [0, 1],
            outputRange: [LINE_ENTER_SHIFT, 0],
          }),
        },
      ],
    }),
    [enter],
  );

  const target = singerLineLook(settings, active, next, singerOn, words !== null);
  const look = useLineLook(target, reducedMotion);
  const blur = blurStyle(look.blur);

  const plainStyle: TextStyle = { color: withAlpha(MEDIA_INK, look.alpha) };
  if (look.glow > 0.005) {
    plainStyle.textShadowColor = withAlpha(accent, 0.4 * look.glow);
    plainStyle.textShadowRadius = LINE_GLOW_RADIUS;
    plainStyle.textShadowOffset = { width: 0, height: 0 };
  }

  return (
    <Animated.View
      style={enterStyle}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => onLayout(index, {
        y: nativeEvent.layout.y,
        height: nativeEvent.layout.height,
      })}
    >
      <Pressable
        onPress={() => onPress(at)}
        style={[
          styles.line,
          blur,
          {
            transform: [{ scale: look.scale }],
            transformOrigin: 'left center',
          },
        ]}
      >
        {active && words ? (
          <WordPlayer
            line={words}
            settings={settings}
            shift={shift}
            accent={accent}
            textStyle={styles.lineText}
            reducedMotion={reducedMotion}
          />
        ) : (
          <Text style={[styles.lineText, plainStyle]}>
            {words ? words.words.map(([, , word]) => word).join(' ') : text || '♪'}
          </Text>
        )}
      </Pressable>
    </Animated.View>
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
      paddingVertical: 8,
      paddingHorizontal: 4,
      borderRadius: 14,
    },
    lineText: {
      color: MEDIA_INK,
      fontFamily: DISPLAY,
      fontSize: LINE_FONT_SIZE,
      lineHeight: 30,
    },
    missing: { alignItems: 'center', gap: 14 },
    note: { color: withAlpha(MEDIA_INK, 0.74), fontSize: 14, lineHeight: 20, textAlign: 'center' },
    sync: { alignItems: 'center', gap: 8, paddingVertical: 10 },
    syncNote: { color: withAlpha(MEDIA_INK, 0.72), fontSize: 12, lineHeight: 17, textAlign: 'center' },
    error: { color: t.danger, fontSize: 12.5, lineHeight: 17, textAlign: 'center' },
  });
