const NOTIFICATION_ROUTES = [
  'notification.click',
  'notification/click',
  'notification/open',
];

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const normalized = path.toLowerCase().split('?')[0].split('#')[0].replace(/\/+$/, '');
    if (NOTIFICATION_ROUTES.some((route) => normalized.includes(route))) {
      return '/player';
    }
    return path;
  } catch {
    return path;
  }
}
