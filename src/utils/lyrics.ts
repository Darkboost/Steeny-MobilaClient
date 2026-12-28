import type { LyricsQuery } from '@/services/endpoints';
import type { LyricsResponse, LyricsSource, PlayableTrack } from '@/types';

export type SyncedLine = [number, string];

/** The text the server itself considers the best match. */
export const AUTO_ID = 'auto';

export const LYRICA_MODEL = 'lyrica-v1.1';
export const LYRICA_NAME = 'Lyrica v1.1';
export const OLD_MODEL = 'steeny-old';
export const OLD_MODEL_NAME = 'Steeny old model';
const MODEL_NAMES: Record<string, string> = {
  [LYRICA_MODEL]: LYRICA_NAME,
  'lyrica-v1': 'Lyrica v1',
  [OLD_MODEL]: OLD_MODEL_NAME,
};
const MODEL_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(MODEL_NAMES).map(([model, name]) => [name, model]),
);

/** Which synchronizer made the timings on a text, if any did. Older results
 *  without a recorded model are the retired Steeny old model's. */
export const lyricsModel = (text: LyricsResponse | null | undefined): string | null => {
  if (!text) return null;
  if (text.ai_synced) {
    const model = text.ai_model;
    return model && MODEL_NAMES[model] ? model : OLD_MODEL;
  }
  return (text.source && MODEL_BY_NAME[text.source]) || null;
};

export const lyricsModelName = (model: string | null | undefined): string =>
  (model && MODEL_NAMES[model]) || '';

export const isLyricsModelName = (name?: string): boolean => Boolean(name && MODEL_BY_NAME[name]);

/** The version that made a finished Lyrica job; `result_model` names it. */
export const resultModel = (model?: string | null): string =>
  model && MODEL_NAMES[model] ? model : LYRICA_MODEL;

const POINTER = /^(sc|yt|ya):(.+)$/;

export const lyricsQuery = (track: PlayableTrack, duration: number): LyricsQuery => {
  const [, prefix, id] = POINTER.exec(track.fileUrl) ?? POINTER.exec(track.key) ?? [];
  return {
    title: track.title,
    artist: track.artist,
    duration: Math.round(track.duration || duration || 0),
    ...(prefix ? { [`${prefix}_id`]: id } : {}),
    ...(track.fileUrl ? { file_url: track.fileUrl } : {}),
  };
};

export const hasText = (text: LyricsResponse | null | undefined): boolean =>
  Boolean(text?.synced?.length || text?.plain?.trim());

/** Two services often carry the same words; the timings are what tells them apart. */
const signature = ({ synced, plain }: LyricsResponse): string =>
  synced?.length
    ? synced.map(([at, line]) => `${at.toFixed(1)}${line.trim()}`).join('\n')
    : (plain ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/** One list of everything known for the song, without repetitions. */
export const mergeTexts = (...groups: LyricsSource[][]): LyricsSource[] => {
  const merged = new Map<string, LyricsSource>();
  for (const text of groups.flat()) {
    if (!hasText(text)) continue;
    const key = signature(text);
    const known = merged.get(key);
    merged.set(
      key,
      known
        ? {
            ...text,
            ...known,
            choice_token: known.choice_token ?? text.choice_token,
            text_token: known.text_token ?? text.text_token,
            chosen_count: Math.max(known.chosen_count ?? 0, text.chosen_count ?? 0),
            mine: known.mine || text.mine,
          }
        : text,
    );
  }
  return [...merged.values()];
};

/** The first words of a text, without «[Chorus]» marks. */
export const previewOf = ({ synced, plain }: LyricsResponse, lines = 2): string => {
  const all = synced?.length ? synced.map(([, line]) => line) : (plain ?? '').split('\n');
  return all
    .map((line) => line.trim())
    .filter((line) => line && !/^[[(].*[\])]$/.test(line))
    .slice(0, lines)
    .join('\n');
};

/** Index of the line that sounds at this second, `-1` before the first one. */
export const lineAt = (lines: SyncedLine[] | null, position: number): number => {
  if (!lines) return -1;
  let index = -1;
  while (index + 1 < lines.length && position + 0.3 >= lines[index + 1][0]) index += 1;
  return index;
};
