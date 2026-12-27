import type { Notification } from '@/types';

/** What happened, worded as on the site; follows the name. */
export function notificationAction(item: Notification): string {
  const playlist = item.playlist_name ? ` «${item.playlist_name}»` : '';
  switch (item.type) {
    case 'profile_comment':
      return ' оставил комментарий в вашем профиле';
    case 'profile_comment_reply':
      return ' ответил на ваш комментарий в профиле';
    case 'playlist_comment':
      return ` оставил комментарий к плейлисту${playlist}`;
    case 'playlist_comment_reply':
      return ` ответил на ваш комментарий к плейлисту${playlist}`;
    case 'playlist_comment_liked':
      return ` оценил ваш комментарий к плейлисту${playlist}`;
    case 'playlist_saved':
      return ` сохранил ваш плейлист${playlist}`;
    case 'news':
      return ` опубликовал новость «${item.news_title || 'Новая публикация'}»`;
    case 'avatar_missing':
      return ' просит обновить аватар';
    case 'system':
      return '';
    default:
      return ' совершил новое действие';
  }
}
