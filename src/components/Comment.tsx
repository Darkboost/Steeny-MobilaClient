import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Avatar from '@/components/ui/Avatar';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text, TextInput } from '@/components/ui/Text';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { CommentNode } from '@/types';
import { formatRelative, htmlToPlainText } from '@/utils/format';

interface ComposerProps {
  value: string;
  maxLength: number;
  busy: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
}

export function CommentComposer({ value, maxLength, busy, onChange, onSend }: ComposerProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.composer}>
      <TextInput
        value={value}
        onChangeText={onChange}
        style={styles.input}
        placeholder="Написать комментарий…"
        placeholderTextColor={theme.muted}
        multiline
        maxLength={maxLength}
      />
      <Press
        accessibilityLabel="Отправить"
        disabled={!value.trim() || busy}
        style={styles.send}
        onPress={onSend}
      >
        <Icon name="send" size={17} color={theme.onAccent} />
      </Press>
    </View>
  );
}

interface CommentProps {
  comment: CommentNode;
  onReply?: () => void;
  onDelete?: () => void;
}

export default function Comment({ comment, onReply, onDelete }: CommentProps) {
  const styles = useThemedStyles(createStyles);
  const openAuthor = () =>
    router.push({ pathname: '/user/[id]', params: { id: comment.author_id } });
  return (
    <View style={styles.row}>
      <Press accessibilityLabel={`Профиль: ${comment.author_name}`} onPress={openAuthor}>
        <Avatar url={comment.author_avatar_url} name={comment.author_name} size={36} />
      </Press>
      <View style={styles.body}>
        <View style={styles.head}>
          <Text style={styles.author} numberOfLines={1}>
            {comment.author_name || 'Пользователь'}
          </Text>
          <Text style={styles.time}>
            {comment.created_at ? formatRelative(comment.created_at) : ''}
          </Text>
        </View>
        <Text style={styles.text}>{htmlToPlainText(comment.body_html) || comment.body}</Text>
        {onReply || onDelete ? (
          <View style={styles.actions}>
            {onReply ? (
              <Press hitSlop={10} onPress={onReply}>
                <Text style={styles.action}>Ответить</Text>
              </Press>
            ) : null}
            {onDelete ? (
              <Press hitSlop={10} onPress={onDelete}>
                <Text style={styles.action}>Удалить</Text>
              </Press>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    composer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 8,
      padding: 6,
      paddingLeft: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: withAlpha(t.text, 0.04),
    },
    input: { flex: 1, minWidth: 0, minHeight: 36, maxHeight: 110, paddingVertical: 8, color: t.text, fontSize: 14 },
    send: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
    row: { flexDirection: 'row', gap: 11, paddingVertical: 10 },
    body: { flex: 1, minWidth: 0 },
    head: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    author: { flexShrink: 1, color: t.text, fontSize: 13.5, lineHeight: 18, fontWeight: '800' },
    time: { color: t.muted, fontSize: 11, lineHeight: 15 },
    text: { color: t.textSoft, fontSize: 13.5, lineHeight: 20, marginTop: 2 },
    actions: { flexDirection: 'row', gap: 16, marginTop: 5 },
    action: { color: t.muted, fontSize: 12, fontWeight: '800' },
  });
