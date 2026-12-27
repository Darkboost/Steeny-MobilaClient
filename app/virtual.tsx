import { useLocalSearchParams } from 'expo-router';
import Collection from '@/components/collection/Collection';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import type { VirtualPlaylist } from '@/types';

/** Backs charts and mixes, which the backend serves under virtual ids. */
export default function VirtualPlaylistScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error, reload } = useResource<VirtualPlaylist>(
    () => apiService.virtualPlaylist(id).then((r) => r.data),
    [id],
    { errorMessage: 'Подборка недоступна' },
  );

  return (
    <Collection
      songs={data?.songs ?? []}
      loading={loading}
      error={error}
      onReload={reload}
      kind={data?.kind === 'chart' ? 'Чарт' : 'Микс'}
      name={data?.name ?? ''}
      cover={{
        url: data?.cover_url || data?.cover_urls?.[0],
        mix: data?.kind === 'mix' ? data : undefined,
      }}
      description={(data?.kind === 'mix' && data.description) || data?.subtitle}
    />
  );
}
