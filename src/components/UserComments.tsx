import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Comment, { CommentComposer } from '@/components/Comment';
import Button from '@/components/ui/Button';
import Press from '@/components/ui/Press';
import SectionHead from '@/components/ui/SectionHead';
import { Text } from '@/components/ui/Text';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { useTheme, useThemedStyles, type Theme } from '@/theme';
import type { CommentNode, UserCommentsPage } from '@/types';

interface Props {
  userId: number;
  /** Hides the composer when the viewer is not allowed to post. */
  enabled?: boolean;
}

/**
 * The comment wall used both on the own profile tab and on other people's
 * pages: paginated list, reply, delete — mirrors ProfileCommentsSection.
 */
export default function UserComments({ userId, enabled = true }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const me = useAuthStore((s) => s.user);

  const resource = useResource<UserCommentsPage>(
    () => apiService.userComments(userId).then((r) => r.data),
    [userId],
    { initialData: { items: [], total: 0, can_post: true, max_length: 1000 } },
  );

  const page = resource.data;
  const [draft, setDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommentNode | null>(null);
  const [posting, setPosting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const loadingMore = useRef(false);

  const canPost = enabled && (page?.can_post ?? true);
  const maxLength = page?.max_length ?? 1000;

  const loadMore = async () => {
    if (!page || loadingMore.current) return;
    const before = page.items[page.items.length - 1]?.id;
    if (!before) return;
    loadingMore.current = true;
    try {
      const res = await apiService.userComments(userId, before);
      resource.setData((prev) =>
        prev
          ? { ...prev, items: [...prev.items, ...res.data.items] }
          : prev,
      );
    } catch {
      /* keep the visible page; the button stays for another attempt */
    } finally {
      loadingMore.current = false;
    }
  };

  const submit = async () => {
    const body = draft.trim();
    if (!body || posting || body.length > maxLength) return;
    setPosting(true);
    setFormError(null);
    try {
      const res = await apiService.postUserComment(userId, body, replyTarget?.id);
      const created = res.data;
      resource.setData((prev) => {
        if (!prev) return prev;
        if (replyTarget) {
          return {
            ...prev,
            total: prev.total + 1,
            items: prev.items.map((c) =>
              c.id === replyTarget.id ? { ...c, replies: [...c.replies, created] } : c,
            ),
          };
        }
        return { ...prev, total: prev.total + 1, items: [created, ...prev.items] };
      });
      setDraft('');
      setReplyTarget(null);
    } catch (e) {
      setFormError(
        (e as { response?: { data?: { error?: string } } })?.response?.data?.error ??
          'Не удалось отправить комментарий',
      );
    } finally {
      setPosting(false);
    }
  };

  const remove = (comment: CommentNode) => {
    resource.setData((prev) => {
      if (!prev) return prev;
      const stripped = prev.items
        .filter((c) => c.id !== comment.id)
        .map((c) => ({ ...c, replies: c.replies.filter((r) => r.id !== comment.id) }));
      return { ...prev, items: stripped, total: Math.max(0, prev.total - 1) };
    });
    apiService.deleteUserComment(userId, comment.id).catch(() => resource.reload());
  };

  const items = page?.items ?? [];
  const hasMore = items.length < (page?.total ?? 0);

  const canDelete = (comment: CommentNode) => comment.can_delete || comment.author_id === me?.id;

  return (
    <View>
      <SectionHead title="Комментарии" count={page?.total || undefined} />

      {canPost ? (
        <>
          {replyTarget ? (
            <View style={styles.replyBar}>
              <Text style={styles.replyText}>Ответ для {replyTarget.author_name}</Text>
              <Press hitSlop={10} onPress={() => setReplyTarget(null)}>
                <Text style={styles.replyCancel}>Отменить</Text>
              </Press>
            </View>
          ) : null}
          <CommentComposer
            value={draft}
            maxLength={maxLength}
            busy={posting}
            onChange={setDraft}
            onSend={submit}
          />
          {formError ? <Text style={styles.error}>{formError}</Text> : null}
        </>
      ) : null}

      {resource.loading && items.length === 0 ? (
        <ActivityIndicator color={theme.accent} style={styles.spinner} />
      ) : resource.error && items.length === 0 ? (
        <View style={styles.more}>
          <Text style={styles.error}>{resource.error}</Text>
          <Button label="Повторить" kind="soft" size="small" onPress={resource.reload} />
        </View>
      ) : items.length === 0 ? (
        <Text style={styles.empty}>
          {canPost ? 'Пока нет комментариев. Будьте первым!' : 'Комментарии отключены'}
        </Text>
      ) : (
        <View style={styles.list}>
          {items.map((comment) => (
            <View key={comment.id}>
              <Comment
                comment={comment}
                onReply={canPost ? () => setReplyTarget(comment) : undefined}
                onDelete={canDelete(comment) ? () => remove(comment) : undefined}
              />
              {comment.replies.map((reply) => (
                <View key={reply.id} style={styles.reply}>
                  <Comment
                    comment={reply}
                    onDelete={canDelete(reply) ? () => remove(reply) : undefined}
                  />
                </View>
              ))}
            </View>
          ))}
          {hasMore ? (
            <View style={styles.more}>
              <Button label="Показать ещё" kind="soft" size="small" onPress={loadMore} />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    replyBar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
    replyText: { flexShrink: 1, color: t.accent, fontSize: 12.5, fontWeight: '700' },
    replyCancel: { color: t.muted, fontSize: 12.5, fontWeight: '700' },
    error: { color: t.danger, fontSize: 12.5, marginTop: 8 },
    empty: { color: t.muted, fontSize: 13.5, paddingVertical: 14 },
    spinner: { marginVertical: 18 },
    list: { marginTop: 8 },
    reply: { marginLeft: 47 },
    more: { alignItems: 'center', gap: 10, paddingVertical: 10 },
  });
