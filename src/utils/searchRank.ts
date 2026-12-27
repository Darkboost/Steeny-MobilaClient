/** Local ranking of search hits: exact, prefix, word, substring, then fuzzy. */
export const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const scoreText = (query: string, candidate: string) => {
  const q = normalize(query);
  const c = normalize(candidate);
  if (!q || !c) return 0;
  if (c === q) return 1000;
  if (c.startsWith(q)) return 850 - Math.min(120, c.length - q.length);
  const words = c.split(' ').filter(Boolean);
  if (words.some((w) => w.startsWith(q))) return 760;
  if (c.includes(q)) return 620 - Math.min(120, c.indexOf(q));
  const qTokens = q.split(' ').filter(Boolean);
  const cTokens = new Set(words);
  let hits = 0;
  for (const token of qTokens) {
    if (cTokens.has(token)) hits += 2;
    else if (words.some((w) => w.startsWith(token) || token.startsWith(w))) hits += 1;
  }
  if (hits > 0) return 300 + hits * 40;
  let qi = 0;
  for (let i = 0; i < c.length && qi < q.length; i += 1) {
    if (c[i] === q[qi]) qi += 1;
  }
  return qi === q.length ? 180 - Math.min(60, c.length - q.length) : 0;
};

/** Best score of `query` against any of the values. */
export const bestScore = (query: string, values: (string | undefined | null)[]) =>
  values.reduce((max, value) => Math.max(max, scoreText(query, value ?? '')), 0);
