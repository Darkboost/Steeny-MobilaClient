import type { SingerDocument, SingerLine, SingerWord } from '@/types';
import { withAlpha } from '@/utils/color';
import { cubicBezier } from '@/utils/easing';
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

// The site's CSS transitions, kept as the same curves so both clients move alike.
const EASE = cubicBezier(0.25, 0.1, 0.25, 1);
const EASE_OUT = cubicBezier(0, 0, 0.58, 1);
const EASE_SW = cubicBezier(0.2, 0.8, 0.2, 1);
const EASE_SUSTAIN = cubicBezier(0.3, 0, 0.2, 1);
const EASE_POP = cubicBezier(0.2, 0.9, 0.3, 1.35);

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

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
  blur?: number;
  /** 0–1: how much of the current word is lit by the sweeping fill effects. */
  fill?: number;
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
  const real = Math.max(0, end - start);
  const duration = Math.max(0.12, Math.min(4, real));
  const sung = index < state.sung;
  const now = index === state.current;
  const p = state.progress;
  const effect = settings.effect;
  const elapsed = time - start;

  const look: SingerWordLook = { color: dimColor };

  // Words still to come: only «Дымка» draws them out of focus.
  if (!sung && !now) {
    if (effect === 'haze' && !reducedMotion) {
      look.opacity = 0.55;
      look.blur = 3;
      look.translateY = 0.12 * em;
    }
    return look;
  }

  // Colour, or the lit share of a sweeping fill. The CSS gradient moves its
  // bright front from ‑18% to 118% of the word (its midpoint is used here).
  if (effect === 'fill' || effect === 'lift' || effect === 'neon') {
    if (now) {
      const front = clamp01(p * 1.18 - 0.09);
      if (front >= 0.999) look.color = ink;
      else if (front > 0.001) look.fill = front;
    } else {
      look.color = ink;
    }
  } else {
    let k = 1;
    if (!reducedMotion) {
      if (effect === 'fade') {
        // The whole word brightens over its first moments.
        k = EASE_OUT(clamp01(elapsed / Math.min(duration, 0.32)));
      } else if (effect === 'haze') {
        k = EASE_OUT(clamp01(elapsed / 0.3));
      } else {
        // «Пульс»: the colour eases in while the word pops.
        k = EASE(clamp01(elapsed / 0.45));
      }
    }
    look.color = withAlpha(ink, dim + (1 - dim) * k);
  }

  // «Неон» always glows; «Свечение спетых слов» fades in as the word is sung.
  if (effect === 'neon') {
    look.glow = withAlpha(accent, now ? 0.85 : 0.75);
    look.glowRadius = now ? 7 : 12;
  } else if (settings.glow && sung) {
    const k = reducedMotion ? 1 : EASE(clamp01((time - end) / 0.35));
    if (k > 0.01) {
      look.glow = withAlpha(accent, 0.5 * k);
      look.glowRadius = 16;
    }
  }

  if (reducedMotion) return look;

  if (effect === 'haze') {
    const fast = EASE_OUT(clamp01(elapsed / 0.3));
    look.opacity = 0.55 + 0.45 * fast;
    look.blur = 3 * (1 - fast);
  }

  let scale = 1;
  let translateY = 0;
  if (effect === 'haze') {
    translateY = 0.12 * em * (1 - EASE_SW(clamp01(elapsed / 0.4)));
  }

  const long = real >= SINGER_LONG_WORD;
  const sustaining = settings.sustain && now && long;

  if (sustaining) {
    // A held note swells over the length of the word.
    const s = EASE_SUSTAIN(clamp01(elapsed / duration));
    const startY = effect === 'haze' ? 0.12 * em : 0;
    const targetY = (effect === 'lift' ? -0.1 : -0.04) * em;
    scale = 1 + 0.075 * s;
    translateY = startY + (targetY - startY) * s;
  } else {
    if (effect === 'lift') {
      // «Подъём»: the word rises a little as it is sung.
      translateY -= 0.07 * em * EASE_SW(clamp01(elapsed / 0.5));
    }
    if (effect === 'pop' && now) {
      // Short bounce on the first syllable (0.42 s).
      const u = elapsed / 0.42;
      if (u >= 0 && u < 1) {
        if (u < 0.4) {
          const e = EASE_POP(u / 0.4);
          scale += 0.16 * e;
          translateY -= 0.05 * em * e;
        } else {
          const e = EASE_POP((u - 0.4) / 0.6);
          scale += 0.16 * (1 - e);
          translateY -= 0.05 * em * (1 - e);
        }
      }
    }
    if (sung && long && settings.sustain) {
      // The held word settles back after it ends.
      const since = time - end;
      if (since >= 0 && since < 0.5) {
        const k = EASE_SW(since / 0.5);
        const startY = (effect === 'lift' ? -0.1 : -0.04) * em;
        const endY = effect === 'lift' ? -0.07 * em : 0;
        scale = 1.075 - 0.075 * k;
        translateY = startY + (endY - startY) * k;
      }
    }
  }

  if (look.opacity !== undefined && look.opacity > 0.999) delete look.opacity;
  if (look.blur !== undefined && look.blur < 0.05) delete look.blur;
  if (Math.abs(scale - 1) > 0.001) look.scale = scale;
  if (Math.abs(translateY) > 0.05) look.translateY = translateY;
  return look;
};

export interface SingerLineLook {
  /** Text colour alpha: active lines are full strength, the others recede. */
  alpha: number;
  blur: number;
  /** Accent halo strength on the active line (0 for word-lit Singer lines). */
  glow: number;
  scale: number;
}

/** How a timed line looks next to the one being sung: with focus on, the other
 *  lines step back and the next one stays readable. */
export const singerLineLook = (
  settings: SingerSettings,
  active: boolean,
  next: boolean,
  singerOn = true,
  hasWords = false,
): SingerLineLook => {
  if (active) return { alpha: 1, blur: 0, glow: hasWords ? 0 : 1, scale: 1.05 };
  if (singerOn && settings.focus) {
    return next
      ? { alpha: 0.4, blur: 0.5, glow: 0, scale: 1 }
      : { alpha: 0.22, blur: 2, glow: 0, scale: 1 };
  }
  return { alpha: 0.3, blur: 1.3, glow: 0, scale: 1 };
};
