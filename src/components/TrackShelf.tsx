import { useMemo, type ReactNode } from 'react';
import Shelf, { type ShelfItem } from '@/components/Shelf';
import { toPlayable, usePlayerStore } from '@/store/playerStore';

type Row = Parameters<typeof toPlayable>[0];

interface Props {
  head: ReactNode;
  tracks: Row[];
  loading?: boolean;
}

/** Row of track cards; a tap plays the whole row from that track on. */
export default function TrackShelf({ head, tracks, loading }: Props) {
  const setQueue = usePlayerStore((s) => s.setQueue);
  const queue = useMemo(() => tracks.map((track) => toPlayable(track)), [tracks]);
  const items = useMemo<ShelfItem[]>(
    () =>
      queue.map((track, index) => ({
        key: `${track.key}:${index}`,
        title: track.title,
        subtitle: track.artist,
        artwork: track.artwork,
      })),
    [queue],
  );
  return (
    <Shelf
      head={head}
      items={items}
      shape="small"
      loading={loading}
      onPressItem={(_item, index) => setQueue(queue, index)}
    />
  );
}
