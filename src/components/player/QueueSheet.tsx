import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import BottomSheet from '@/components/BottomSheet';
import Cover from '@/components/ui/Cover';
import Icon from '@/components/ui/Icon';
import ListRow from '@/components/ui/ListRow';
import Press from '@/components/ui/Press';
import { usePlayerStore } from '@/store/playerStore';
import { useTheme, withAlpha } from '@/theme';
import { pluralize } from '@/utils/format';

export default function QueueSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const queue = usePlayerStore((s) => s.queue);
  const current = usePlayerStore((s) => s.index);
  const playAt = usePlayerStore((s) => s.playAt);
  const move = usePlayerStore((s) => s.moveInQueue);
  const remote = usePlayerStore((s) => s.remote !== null);

  return (
    <BottomSheet
      visible={visible}
      title="Очередь"
      subtitle={`${queue.length} ${pluralize(queue.length, 'трек', 'трека', 'треков')}`}
      scroll={false}
      onClose={onClose}
    >
      <FlatList
        data={queue}
        keyExtractor={(track, index) => `${track.key}:${index}`}
        style={[styles.list, { maxHeight: height * 0.62 }]}
        showsVerticalScrollIndicator={false}
        initialScrollIndex={current > 2 ? current - 2 : 0}
        getItemLayout={(_data, index) => ({ length: ROW, offset: ROW * index, index })}
        renderItem={({ item, index }) => (
          <View
            style={[
              styles.row,
              index === current && { backgroundColor: withAlpha(theme.accent, 0.12) },
            ]}
          >
            <ListRow
              lead={<Cover url={item.artwork} size={46} radius={8} />}
              title={item.title}
              subtitle={item.artist}
              trail={
                remote ? null : (
                <View style={styles.moves}>
                  <Press
                    accessibilityLabel="Выше в очереди"
                    disabled={index === 0}
                    style={styles.move}
                    onPress={() => move(index, index - 1)}
                  >
                    <Icon name="chevron-up" size={18} color={theme.muted} />
                  </Press>
                  <Press
                    accessibilityLabel="Ниже в очереди"
                    disabled={index === queue.length - 1}
                    style={styles.move}
                    onPress={() => move(index, index + 1)}
                  >
                    <Icon name="chevron-down" size={18} color={theme.muted} />
                  </Press>
                </View>
                )
              }
              onPress={() => {
                playAt(index);
                onClose();
              }}
            />
          </View>
        )}
      />
    </BottomSheet>
  );
}

const ROW = 64;

const styles = StyleSheet.create({
  list: { marginHorizontal: -10 },
  row: { height: ROW, justifyContent: 'center', borderRadius: 12 },
  moves: { flexDirection: 'row' },
  move: { width: 34, height: 44, alignItems: 'center', justifyContent: 'center' },
});
