import type { SingerDocument, SingerLine, SingerWord } from '@/types';
import { withAlpha } from '@/utils/color';
import type { SyncedLine } from '@/utils/lyrics';

/** Lyrica Singer v1: per-word timings aligned to the player's synced lines.
 *  Mirrors `backend/static/js/lyrica-singer.js` (pure helpers only). */

/** A timed line and its words start within this many seconds of each other. */
const MATCH_WINDOW = 1.5;
const MAX_SECONDS = 86400;

export const SINGER_EFFECTS = ['fill', 'lift', 'fade', 'neon', 'haze', 'pop'] as const;
export type SingerEffect = (typeof SINGER_EFFECTS)[number];
export const SINGER_CONTRASTS = ['soft', 'normal', 'deep'] as const;
export type SingerContrast = (typeof SINGER_CONTRASTS)[number];
/** How dim the words still to come are next to the sung ones. */
export const SINGER_DIM: Record<SingerContrast, number> = { soft: 0.52, normal: 0.34, deep: 0.19 };
export const SINGER_OFFSET_LIMIT = 500;
/** A word held at least this long swells while it sounds. */
export const SINGER_LONG_WORD = 0.9;

export interface SingerSettings {
  enabled: boolean;
  effect: SingerEffect;
  contrast: SingerContrast;
  glow: boolean;
  sustain: boolean;
  focus: boolean;
  /** Milliseconds; positive shifts the words later (e.g. for Bluetooth delay). */
  offset: number;
}

export const SINGER_DEFAULTS: SingerSettings = Object.freeze({
  enabled: true, effect: 'fill', contrast: 'normal',
  glow: true, sustain: true, focus: true, offset: 0,
});

/** Checks saved settings and clamps the offset to ±500 ms in 10 ms steps. */
export const normalizeSingerSettings = (saved: unknown): SingerSettings => {
  const value = saved && typeof saved === 'object' ? saved as Record<string, unknown> : {};
  const settings = { ...SINGER_DEFAULTS };
  if (SINGER_EFFECTS.includes(value.effect as SingerEffect)) settings.effect = value.effect as SingerEffect;
  if (SINGER_CONTRASTS.includes(value.contrast as SingerContrast)) {
    settings.contrast = value.contrast as SingerContrast;
  }
  for (const key of ['enabled', 'glow', 'sustain', 'focus'] as const) {
    if (typeof value[key] === 'boolean') settings[key] = value[key];
  }
  const offset = Number(value.offset);
  if (Number.isFinite(offset)) {
    settings.offset = Math.round(Math.max(-SINGER_OFFSET_LIMIT, Math.min(SINGER_OFFSET_LIMIT, offset)) / 10) * 10;
  }
  return settings;
};

const seconds = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_SECONDS
    ? value
    : null;

/** The words of a `/api/lyrics` `singer` document, checked and in order. */
export const normalizeSinger = (value: unknown): SingerDocument | null => {
  if (!value || typeof value !== 'object') return null;
  const doc = value as Partial<SingerDocument>;
  if (doc.version !== 1 || !Array.isArray(doc.lines)) return null;
  const lines: SingerLine[] = [];
  for (const line of doc.lines) {
    if (!line || !Array.isArray(line.words)) continue;
    const words: SingerWord[] = [];
    for (const item of line.words) {
      if (!Array.isArray(item) || item.length < 3) continue;
      const start = seconds(item[0]);
      const end = seconds(item[1]);
      const text = String(item[2] == null ? '' : item[2]).trim();
      if (start === null || end === null || !text) continue;
      words.push([start, Math.max(start, end), text]);
    }
    if (!words.length) continue;
    words.sort((a, b) => a[0] - b[0]);
    // A word never runs into the next one: two words would be "now" at once.
    for (let i = 0; i + 1 < words.length; i += 1) {
      if (words[i][1] > words[i + 1][0]) words[i][1] = Math.max(words[i][0], words[i + 1][0]);
    }
    lines.push({
      text: String(line.text || words.map((word) => word[2]).join(' ')),
      start: words[0][0],
      end: Math.max(...words.map((word) => word[1])),
      words,
    });
  }
  if (!lines.length) return null;
  lines.sort((a, b) => a.start - b.start);
  return { version: 1, model: doc.model, lines };
};

/** Compares words ignoring case, ё/е and punctuation. */
export const singerTextKey = (text: unknown): string =>
  String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '');

/** For each timed line [t, text], the words of the same line, or null.
 *  Timestamps decide; the text breaks ties, and each line of words is used once. */
export const matchSingerLines = (
  synced: SyncedLine[] | null,
  doc: SingerDocument | null,
): (SingerLine | null)[] => {
  const result: (SingerLine | null)[] = new Array(synced?.length ?? 0).fill(null);
  if (!doc || !result.length) return result;
  const lines = doc.lines;
  let from = 0;
  synced!.forEach((pair, index) => {
    const time = Number(pair && pair[0]);
    if (!Number.isFinite(time)) return;
    const key = singerTextKey(pair[1]);
    let best = -1;
    let bestScore = Infinity;
    for (let j = from; j < lines.length; j += 1) {
      const gap = lines[j].start - time;
      if (gap > MATCH_WINDOW) break;
      if (gap < -MATCH_WINDOW) continue;
      const same =
        singerTextKey(lines[j].text) === key ||
        singerTextKey(lines[j].words.map((word) => word[2]).join('')) === key;
      const score = Math.abs(gap) + (same ? 0 : 1);
      if (score < bestScore) {
        best = j;
        bestScore = score;
      }
    }
    if (best >= 0 && bestScore < 1.25) {
      result[index] = lines[best];
      from = best + 1;
    }
  });
  return result;
};

/** Index of the last word started by `time`, or -1. */
export const singerWordAt = (words: SingerWord[], time: number): number => {
  let lo = 0;
  let hi = words.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid][0] <= time) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
};

export interface SingerLineState {
  /** Words already finished. */
  sung: number;
  /** Word currently being sung, or -1. */
  current: number;
  /** How far through the current word the song is, 0–1. */
  progress: number;
}

/** Where a line is at `time`. */
export const singerLineState = (words: SingerWord[], time: number): SingerLineState => {
  const index = singerWordAt(words, time);
  if (index < 0) return { sung: 0, current: -1, progress: 0 };
  const [start, end] = words[index];
  const length = end - start;
  if (time >= end || length <= 0) return { sung: index + 1, current: -1, progress: 1 };
  return {
    sung: index,
    current: index,
    progress: Math.max(0, Math.min(1, (time - start) / length)),
  };
};

/** The visual result of a word's style; converted to a RN style by SingerWords. */
export interface SingerWordLook {
  color: string;
  glow?: string;
  glowRadius?: number;
  scale?: number;
  translateY?: number;
  opacity?: number;
}

/** How one word looks at `time` under the chosen Singer effect and look.
 *  `em` is the line's font size in pixels (CSS `em` units). */
export const singerWordLook = (
  words: SingerWord[],
  index: number,
  time: number | null,
  settings: SingerSettings,
  ink: string,
  accent: string,
  em: number,
  reducedMotion = false,
): SingerWordLook => {
  const dim = SINGER_DIM[settings.contrast];
  const dimColor = withAlpha(ink, dim);
  if (time === null) return { color: ink };

  const state = singerLineState(words, time);
  const [start, end] = words[index];
  const duration = Math.max(0.12, Math.min(4, end - start));
  const sung = index < state.sung;
  const now = index === state.current;
  const p = state.progress;

  const look: SingerWordLook = { color: dimColor };
  if (sung || now) {
    let fill = 1;
    if (now) {
      if (settings.effect === 'fade') {
        // The whole word brightens over its first moments.
        fill = Math.min(1, (time - start) / Math.min(duration, 0.32));
      } else if (settings.effect === 'pop') {
        fill = 1;
      } else if (settings.effect === 'haze') {
        fill = Math.min(1, p / 0.35);
      } else {
        // «Заливка», «Подъём», «Неон»: light moves through the word.
        fill = p;
      }
    }
    look.color = withAlpha(ink, dim + (1 - dim) * Math.max(0, Math.min(1, fill)));

    if (sung || settings.effect === 'fade' || settings.effect === 'pop' || fill >= 1) {
      if (settings.effect === 'neon') {
        look.glow = withAlpha(accent, sung ? 0.75 : 0.85);
        look.glowRadius = sung ? 10 : 9;
      } else if (settings.glow && sung) {
        look.glow = withAlpha(accent, 0.5);
        look.glowRadius = 12;
      }
    } else if (now && settings.effect === 'neon') {
      look.glow = withAlpha(accent, 0.85);
      look.glowRadius = 9;
    }
  }

  if (reducedMotion) return look;

  let scale = 1;
  let translateY = 0;
  const long = end - start >= SINGER_LONG_WORD;
  const sustain = settings.sustain && now && long;

  if (now && settings.effect === 'haze' && !sung) {
    const out = Math.min(1, p / 0.35);
    look.opacity = 0.55 + 0.45 * out;
    translateY += 0.12 * em * (1 - out);
  } else if (!sung && !now && settings.effect === 'haze') {
    look.opacity = 0.55;
    translateY += 0.12 * em;
  }

  if ((now || sung) && settings.effect === 'lift') {
    translateY -= 0.07 * em;
  }

  if (now && settings.effect === 'pop' && !sustain) {
    // Short bounce on the first syllable (0.42 s).
    const u = (time - start) / 0.42;
    if (u >= 0 && u < 1) {
      const k = u < 0.4 ? u / 0.4 : (1 - u) / 0.6;
      scale += 0.16 * k;
      translateY -= 0.05 * em * k;
    }
  }

  if (sustain) {
    scale += 0.075 * p;
    translateY -= (settings.effect === 'lift' ? 0.1 : 0.04) * em * p;
  }

  if (scale !== 1) look.scale = scale;
  if (translateY) look.translateY = translateY;
  return look;
};

/** Opacity of a lyric line: with focus on, the other lines step back and the
 *  next one stays readable. */
export const singerLineOpacity = (settings: SingerSettings, active: boolean, next: boolean): number => {
  if (active) return 1;
  if (settings.focus) return next ? 0.4 : 0.22;
  return 0.4;
};
