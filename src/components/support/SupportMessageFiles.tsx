import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/ui/Icon';
import Press from '@/components/ui/Press';
import { Text } from '@/components/ui/Text';
import { useTheme, useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { SupportFile } from '@/types';
import { showAlert } from '@/utils/dialog';
import { errorText } from '@/utils/errors';
import { formatFileSize } from '@/utils/format';
import { mediaHeadersFor } from '@/utils/mediaHeaders';
import { downloadSupportFile, supportFileUrl } from '@/utils/supportFiles';

interface Props {
  ticketId: number;
  files: SupportFile[];
  /** The listener's own bubble is accent-filled, so its text is inverted. */
  mine: boolean;
}

/** Header fallback for images on native, where <Image> has no cookie jar. */
function useAuthHeaders(uri: string) {
  const [state, setState] = useState<{ ready: boolean; headers?: Record<string, string> }>(() => ({
    ready: Platform.OS === 'web',
  }));

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    mediaHeadersFor(uri).then((headers) => {
      if (alive) setState({ ready: true, headers });
    });
    return () => {
      alive = false;
    };
  }, [uri]);

  return state;
}

function FileThumb({
  uri,
  onPress,
  onError,
  style,
}: {
  uri: string;
  onPress: () => void;
  onError: () => void;
  style: StyleProp<ViewStyle>;
}) {
  const { ready, headers } = useAuthHeaders(uri);
  return (
    <Press accessibilityLabel="Открыть изображение" scale={0.97} style={style} onPress={onPress}>
      {ready ? (
        <Image source={{ uri, headers }} style={staticStyles.thumbImage} resizeMode="cover" onError={onError} />
      ) : (
        <ActivityIndicator size="small" />
      )}
    </Press>
  );
}

function PreviewImage({ uri }: { uri: string }) {
  const { ready, headers } = useAuthHeaders(uri);
  if (!ready) return <ActivityIndicator size="large" color="#ffffff" />;
  return <Image source={{ uri, headers }} style={staticStyles.previewImage} resizeMode="contain" />;
}

/** Attachments of one support message: inline image previews and file rows. */
export default function SupportMessageFiles({ ticketId, files, mine }: Props) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [preview, setPreview] = useState<SupportFile | null>(null);

  const download = useCallback(
    async (file: SupportFile) => {
      if (busyId !== null) return;
      setBusyId(file.id);
      try {
        await downloadSupportFile(ticketId, file);
      } catch (error) {
        showAlert('Не удалось скачать файл', errorText(error, 'Попробуйте ещё раз.'));
      } finally {
        setBusyId(null);
      }
    },
    [busyId, ticketId],
  );

  const inline: SupportFile[] = [];
  const rows: SupportFile[] = [];
  for (const file of files) {
    if (file.inline && !failed[file.id]) inline.push(file);
    else rows.push(file);
  }

  const fg = mine ? theme.onAccent : theme.text;
  const meta = mine ? withAlpha(theme.onAccent, 0.78) : theme.muted;
  const rowBackground = mine ? withAlpha(theme.onAccent, 0.16) : withAlpha(theme.text, 0.08);
  const tileBackground = mine ? withAlpha(theme.onAccent, 0.18) : withAlpha(theme.text, 0.08);

  const previewUri = preview ? supportFileUrl(ticketId, preview.id) : '';

  return (
    <View style={styles.root}>
      {inline.length > 0 ? (
        <View style={styles.tiles}>
          {inline.map((file) => {
            const uri = supportFileUrl(ticketId, file.id);
            return (
              <FileThumb
                key={file.id}
                uri={uri}
                style={[styles.thumb, { backgroundColor: tileBackground }]}
                onPress={() => setPreview(file)}
                onError={() => setFailed((prev) => ({ ...prev, [file.id]: true }))}
              />
            );
          })}
        </View>
      ) : null}

      {rows.map((file) => (
        <Press
          key={file.id}
          accessibilityRole="button"
          accessibilityLabel={`Скачать ${file.name}`}
          disabled={busyId === file.id}
          style={[styles.fileRow, { backgroundColor: rowBackground }]}
          onPress={() => void download(file)}
        >
          <Icon name={file.inline ? 'image' : 'file'} size={17} color={mine ? theme.onAccent : theme.accent} />
          <View style={styles.fileText}>
            <Text style={[styles.fileName, { color: fg }]} numberOfLines={1}>
              {file.name}
            </Text>
            <Text style={[styles.fileMeta, { color: meta }]}>{formatFileSize(file.size)}</Text>
          </View>
          {busyId === file.id ? (
            <ActivityIndicator size="small" color={mine ? theme.onAccent : theme.accent} />
          ) : (
            <Icon name="download" size={16} color={meta} />
          )}
        </Press>
      ))}

      <Modal
        visible={preview !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreview(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBar, { paddingTop: insets.top + 10 }]}>
            <View style={styles.modalText}>
              <Text style={styles.modalName} numberOfLines={1}>
                {preview?.name}
              </Text>
              <Text style={styles.modalMeta}>{formatFileSize(preview?.size)}</Text>
            </View>
            <Press
              accessibilityLabel="Скачать"
              style={styles.modalButton}
              onPress={() => {
                if (preview) void download(preview);
              }}
            >
              {preview && busyId === preview.id ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Icon name="download" size={18} color="#ffffff" />
              )}
            </Press>
            <Press accessibilityLabel="Закрыть" style={styles.modalButton} onPress={() => setPreview(null)}>
              <Icon name="close" size={18} color="#ffffff" />
            </Press>
          </View>
          <Press scale={1} accessibilityLabel="Закрыть просмотр" style={styles.modalBody} onPress={() => setPreview(null)}>
            {preview ? <PreviewImage uri={previewUri} /> : null}
          </Press>
        </View>
      </Modal>
    </View>
  );
}

const staticStyles = StyleSheet.create({
  thumbImage: { width: '100%', height: '100%' },
  previewImage: { width: '100%', height: '100%' },
});

const createStyles = (t: Theme) =>
  StyleSheet.create({
    root: { gap: 6, marginTop: 2 },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    thumb: {
      width: 132,
      height: 104,
      borderRadius: 10,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    fileRow: {
      minWidth: 196,
      maxWidth: 248,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 10,
    },
    fileText: { flex: 1, minWidth: 0, gap: 1 },
    fileName: { fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
    fileMeta: { fontSize: 10.5, lineHeight: 14, fontWeight: '700' },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.94)' },
    modalBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    modalText: { flex: 1, minWidth: 0 },
    modalName: { color: '#ffffff', fontSize: 14, lineHeight: 20, fontWeight: '800' },
    modalMeta: { color: 'rgba(255, 255, 255, 0.7)', fontSize: 11.5, lineHeight: 16, fontWeight: '700' },
    modalButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha('#ffffff', 0.12),
    },
    modalBody: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  });
