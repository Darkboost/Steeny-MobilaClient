/** «Браузер · система» out of a User-Agent string, worded as on the site. */
const SYSTEMS: [RegExp, string][] = [
  [/Windows/i, 'Windows'],
  [/Android/i, 'Android'],
  [/iPhone|iPad|iPod/i, 'iOS'],
  [/Mac OS X/i, 'macOS'],
  [/Linux/i, 'Linux'],
];

// Order matters: every Chromium browser also calls itself Chrome and Safari.
const BROWSERS: [RegExp, string][] = [
  [/Edg\//i, 'Edge'],
  [/OPR\/|Opera/i, 'Opera'],
  [/YaBrowser/i, 'Яндекс Браузер'],
  [/Firefox\//i, 'Firefox'],
  [/Chrome\//i, 'Chrome'],
  [/Safari\//i, 'Safari'],
  [/QtWebEngine|Steeny|okhttp|CFNetwork/i, 'Приложение Steeny'],
];

const find = (rules: [RegExp, string][], agent: string) =>
  rules.find(([pattern]) => pattern.test(agent))?.[1];

export function describeUserAgent(agent?: string | null): { mobile: boolean; label: string } {
  const text = agent ?? '';
  if (/SteenyClient\//i.test(text)) return { mobile: false, label: 'Steeny Client' };
  const name = [find(BROWSERS, text), find(SYSTEMS, text)].filter(Boolean).join(' · ');
  return {
    mobile: /Mobi|Android|iPhone|iPod|iPad|Tablet|okhttp|CFNetwork/i.test(text),
    label: name || 'Неизвестное устройство',
  };
}
