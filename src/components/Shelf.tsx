import { useRef, useState, type ReactNode } from 'react';
import { Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Avatar from '@/components/ui/Avatar';
import Cover from '@/components/ui/Cover';
import Icon, { ServiceIcon, type IconName } from '@/components/ui/Icon';
import MixCover from '@/components/ui/MixCover';
import Press from '@/components/ui/Press';
import Skeleton from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { useTheme, useThemedStyles, type Theme } from '@/theme';
import type { MixCard } from '@/types';
import { absoluteUrl } from '@/utils/url';

export interface ShelfItem {
  key: string;
  title: string;
  subtitle?: string;
  artwork?: string | null;
  /** Three or more covers draw a collage instead of one picture. */
  collage?: string[];
  /** Tint of the placeholder when there is no artwork. */
  color?: string | null;
  /** Ring around the cover: the playlist's label colour. */
  outline?: string | null;
  /** A mix draws its own cover out of this. */
  mix?: MixCard;
  /** Round mark in the corner of the cover. */
  mark?: IconName;
  /** Music service the item comes from, shown in the same corner. */
  service?: string;
  owner?: { name: string; avatar?: string | null };
}

export type ShelfShape = 'square' | 'small' | 'circle';

const WIDTHS: Record<ShelfShape, number> = { square: 155, small: 133, circle: 155 };
const GAP = 15;

interface CardProps {
  item: ShelfItem;
  shape?: ShelfShape;
  /** Fills the parent instead of the shelf's fixed width. */
  fluid?: boolean;
  onPress?: () => void;
}

export function ShelfCard({ item, shape = 'square', fluid, onPress }: CardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const circle = shape === 'circle';
  const width = WIDTHS[shape];
  const collage = (item.collage ?? []).slice(0, 3);

  return (
    <Press
      scale={0.97}
      accessibilityLabel={[item.title, item.subtitle].filter(Boolean).join(', ')}
      onPress={onPress}
      style={fluid ? styles.fluid : { width }}
    >
      <View>
        {item.mix ? (
          <MixCover mix={item.mix} size={width} radius={10} />
        ) : collage.length === 3 ? (
          <View style={styles.collage}>
            <View style={styles.collageRow}>
              <Image source={{ uri: absoluteUrl(collage[0]) }} style={styles.tile} />
              <Image source={{ uri: absoluteUrl(collage[1]) }} style={styles.tile} />
            </View>
            <View style={styles.collageRow}>
              <Image source={{ uri: absoluteUrl(collage[2]) }} style={styles.tile} />
            </View>
          </View>
        ) : (
          <Cover
            url={item.artwork}
            size={fluid ? undefined : width}
            radius={circle ? 999 : 10}
            icon={circle ? 'user' : 'playlist'}
            color={item.color}
            outline={item.outline}
          />
        )}
        {item.mark || item.service ? (
          <View
            style={[
              styles.mark,
              circle && styles.markCircle,
              item.mark === 'heart-filled' && { backgroundColor: theme.accent },
            ]}
          >
            {item.mark ? (
              <Icon
                name={item.mark}
                size={14}
                color={item.mark === 'heart-filled' ? theme.onAccent : '#ffffff'}
              />
            ) : (
              <ServiceIcon name={item.service} size={15} />
            )}
          </View>
        ) : null}
      </View>
      <Text style={[styles.title, circle && styles.centered]} numberOfLines={1}>
        {item.title}
      </Text>
      {item.subtitle ? (
        <Text style={[styles.subtitle, circle && styles.centered]} numberOfLines={1}>
          {item.subtitle}
        </Text>
      ) : null}
      {item.owner ? (
        <View style={styles.owner}>
          <Avatar url={item.owner.avatar} name={item.owner.name} size={16} />
          <Text style={styles.ownerName} numberOfLines={1}>
            {item.owner.name}
          </Text>
        </View>
      ) : null}
    </Press>
  );
}

interface Props {
  head: ReactNode;
  items: ShelfItem[];
  shape?: ShelfShape;
  loading?: boolean;
  /** Without it a shelf that has nothing to show stays hidden. */
  emptyText?: string;
  onPressItem?: (item: ShelfItem, index: number) => void;
}

/** Horizontal row of cards under a section title. */
export default function Shelf({ head, items, shape = 'square', loading, emptyText, onPressItem }: Props) {
  const styles = useThemedStyles(createStyles);
  const width = WIDTHS[shape];
  if (items.length === 0 && !loading && !emptyText) return null;

  return (
    <View style={styles.shelf}>
      <View style={styles.head}>{head}</View>
      {items.length > 0 ? (
        <Carousel step={(width + GAP) * 2} arrowTop={width / 2 - 17}>
          {items.map((item, index) => (
            <ShelfCard
              key={item.key}
              item={item}
              shape={shape}
              onPress={() => onPressItem?.(item, index)}
            />
          ))}
        </Carousel>
      ) : loading ? (
        <View style={styles.row}>
          {[0, 1, 2, 3].map((index) => (
            <View key={index} style={{ width }}>
              <Skeleton
                style={{ width, height: width, borderRadius: shape === 'circle' ? width / 2 : 10 }}
              />
              <Skeleton style={styles.titleSkeleton} />
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>{emptyText}</Text>
      )}
    </View>
  );
}

interface GridProps {
  items: ShelfItem[];
  columns: 2 | 3;
  shape?: ShelfShape;
  onPressItem: (item: ShelfItem, index: number) => void;
}

/** The same cards laid out in columns. */
export function CardGrid({ items, columns, shape, onPressItem }: GridProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.grid}>
      {items.map((item, index) => (
        <View key={item.key} style={[styles.cell, { width: `${100 / columns}%` }]}>
          <ShelfCard fluid item={item} shape={shape} onPress={() => onPressItem(item, index)} />
        </View>
      ))}
    </View>
  );
}

interface CarouselProps {
  step: number;
  arrowTop: number;
  children: ReactNode;
}

/** Swiped on a phone; a mouse gets the site's round arrows. */
function Carousel({ step, arrowTop, children }: CarouselProps) {
  const styles = useThemedStyles(createStyles);
  const scroller = useRef<ScrollView>(null);
  const [view, setView] = useState({ x: 0, width: 0, content: 0 });
  const arrows = Platform.OS === 'web';
  const scrollTo = (x: number) => scroller.current?.scrollTo({ x: Math.max(0, x), animated: true });

  return (
    <View>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        scrollEventThrottle={100}
        onScroll={
          arrows
            ? ({ nativeEvent }) => {
                const { x } = nativeEvent.contentOffset;
                setView((prev) => ({ ...prev, x }));
              }
            : undefined
        }
        onLayout={({ nativeEvent }) => {
          const { width } = nativeEvent.layout;
          setView((prev) => ({ ...prev, width }));
        }}
        onContentSizeChange={(content) => setView((prev) => ({ ...prev, content }))}
      >
        {children}
      </ScrollView>
      {arrows && view.x > 4 ? (
        <Press
          accessibilityLabel="Прокрутить назад"
          style={[styles.arrow, { top: arrowTop, left: 16 }]}
          onPress={() => scrollTo(view.x - step)}
        >
          <Icon name="chevron-left" size={16} color="#ffffff" />
        </Press>
      ) : null}
      {arrows && view.x + view.width < view.content - 4 ? (
        <Press
          accessibilityLabel="Прокрутить вперёд"
          style={[styles.arrow, { top: arrowTop, right: 16 }]}
          onPress={() => scrollTo(view.x + step)}
        >
          <Icon name="chevron-right" size={16} color="#ffffff" />
        </Press>
      ) : null}
    </View>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    shelf: { marginTop: 30 },
    head: { paddingHorizontal: 14 },
    row: { flexDirection: 'row', gap: GAP, paddingHorizontal: 14 },
    fluid: { flex: 1 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, rowGap: 18 },
    cell: { paddingHorizontal: 6 },
    title: { color: t.text, fontSize: 13.5, lineHeight: 18, fontWeight: '800', marginTop: 9 },
    subtitle: { color: t.muted, fontSize: 11.5, lineHeight: 16, fontWeight: '700', marginTop: 2 },
    centered: { textAlign: 'center' },
    titleSkeleton: { height: 12, width: '70%', marginTop: 12, borderRadius: 6 },
    empty: { color: t.muted, fontSize: 13, lineHeight: 18, paddingHorizontal: 14 },
    owner: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
    ownerName: { flexShrink: 1, color: t.muted, fontSize: 11.5, lineHeight: 16 },
    collage: { width: '100%', aspectRatio: 1, gap: 4, borderRadius: 10, overflow: 'hidden' },
    collageRow: { flex: 1, flexDirection: 'row', gap: 4 },
    tile: { flex: 1, height: '100%', borderRadius: 6, backgroundColor: t.card },
    mark: {
      position: 'absolute',
      right: 8,
      bottom: 8,
      width: 25,
      height: 25,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(8, 8, 10, 0.78)',
    },
    markCircle: { right: 6, bottom: 4 },
    arrow: {
      position: 'absolute',
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: 'rgba(243, 237, 228, 0.22)',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(15, 12, 10, 0.92)',
    },
  });
