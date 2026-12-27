import type { PlayableTrack, YtSearchTrack } from '@/types';

/*
 * Tells the recording itself from covers, reactions and other versions. Follows
 * the server's `services/music_video_match.py`: the whole title and the artist
 * must match and the length must be close.
 */

/** Letters of any script: those with a case, and the scripts that have none. */
const isWord = (char: string) =>
  /[0-9_]/.test(char) || char.toLowerCase() !== char.toUpperCase() || char >= '\u0590';

const normalized = (value: string): string =>
  [...value.normalize('NFKC').toLowerCase().replace(/ё/g, 'е')]
    .map((char) => (isWord(char) ? char : ' '))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

/** Phrases are looked up in normalized text, where words are parted by single spaces. */
const phrases = (source: string) => new RegExp(` (?:${source})(?= )`, 'g');

const DECORATION = phrases(
  'official (?:music |video )?(?:video|clip)|music video|video clip|official|премьера клипа|' +
    'официальный клип|видеоклип|hd|hq|[248]k|\\d{3,4}p',
);
const OTHER_VERSION = phrases(
  'reactions?|reacts?|reviews?|breakdown|analysis|explained|first (?:time|listen)|реакци\\S*|реакт\\S*|' +
    'обзор\\S*|разбор\\S*|объясн\\S*|audio|lyrics?|visuali[sz]er|live|cover|remix|karaoke|slowed|sped(?: up)?|' +
    'nightcore|snippet|teaser|instrumental|acapella|кавер|ремикс|концерт|сниппет|тизер|текст|перевод|' +
    'караоке|инструментал',
);
const OFFICIAL = phrases('official (?:music )?(?:video|clip)|премьера клипа|официальный клип');

const has = (pattern: RegExp, value: string) => ` ${normalized(value)} `.search(pattern) >= 0;

const credits = (artist: string): string[] =>
  artist
    .split(/\s*[,;&+/]\s*|\s+(?:feat\.?|ft\.?|featuring|with|x)\s+/i)
    .map(normalized)
    .filter(Boolean);

/** «Artist — Title» uploads keep the artist in the title. */
const splitTitle = (title: string, artist: string): { own: boolean; core: string } => {
  const [, prefix, rest] = /^(.*?)\s+[—–\-|:]\s+(.*)$/.exec(title) ?? [];
  const own = prefix !== undefined && credits(prefix).includes(artist);
  const core = ` ${normalized(own ? rest : title)} `.replace(DECORATION, '');
  return { own, core: normalized(core) };
};

const secondsOf = (value: number | string | undefined): number => {
  if (typeof value === 'number') return value;
  if (!value) return 0;
  const parts = value.split(':').map(Number);
  return parts.some(Number.isNaN) ? 0 : parts.reduce((sum, part) => sum * 60 + part, 0);
};

/** The search row that is this very recording, official uploads first. */
export const matchRecording = (
  track: Pick<PlayableTrack, 'title' | 'artist'>,
  duration: number,
  rows: YtSearchTrack[],
): YtSearchTrack | null => {
  const [artist] = credits(track.artist);
  if (!artist) return null;
  const wanted = splitTitle(track.title, artist).core;
  if (!wanted) return null;

  const gapOf = (row: YtSearchTrack) => Math.abs(duration - secondsOf(row.duration));
  const fits = rows.filter((row) => {
    const { own, core } = splitTitle(row.title, artist);
    return (
      core === wanted &&
      (own || credits(row.artist).includes(artist)) &&
      (!has(OTHER_VERSION, row.title) || has(OTHER_VERSION, track.title)) &&
      (!duration || gapOf(row) <= Math.max(12, Math.min(25, duration * 0.08)))
    );
  });
  const rank = (row: YtSearchTrack) =>
    (row.has_clip ? 4 : 0) +
    (row.video_type === 'MUSIC_VIDEO_TYPE_OMV' || has(OFFICIAL, row.title) ? 2 : 0) -
    gapOf(row) / 1000;
  return fits.sort((a, b) => rank(b) - rank(a))[0] ?? null;
};
