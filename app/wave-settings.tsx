import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import ScreenState from '@/components/ScreenState';
import NamePicker from '@/components/settings/NamePicker';
import { Chips, SettingCard, SettingNote, SettingRow } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import Cover from '@/components/ui/Cover';
import Pane from '@/components/ui/Pane';
import Press from '@/components/ui/Press';
import Slider from '@/components/ui/Slider';
import { Text } from '@/components/ui/Text';
import Toggle from '@/components/ui/Toggle';
import { useResource } from '@/hooks/useResource';
import { apiService } from '@/services/endpoints';
import { useThemedStyles, withAlpha, type Theme } from '@/theme';
import type { WaveSettings, WaveSettingsResponse } from '@/types';
import { pluralize } from '@/utils/format';

const familiarityHint = (value: number) => {
  if (value <= 5) return 'Только то, что уже есть в вашей медиатеке';
  if (value >= 95) return 'Только музыка за пределами вашей медиатеки';
  return `${100 - value}% знакомого и ${value}% нового`;
};

const toggled = <T,>(list: T[], item: T, max = Infinity) => {
  if (list.includes(item)) return list.filter((other) => other !== item);
  return list.length < max ? [...list, item] : list;
};

export default function WaveSettingsScreen() {
  const styles = useThemedStyles(createStyles);
  const res = useResource<WaveSettingsResponse>(
    () => apiService.waveSettings().then((r) => r.data),
    [],
    { errorMessage: 'Не удалось загрузить настройки волны' },
  );
  // `null` means nothing was touched since the last load or save.
  const [draft, setDraft] = useState<WaveSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);

  const data = res.data;
  const settings = draft ?? data?.settings;

  const update = (patch: Partial<WaveSettings>) => {
    if (!settings) return;
    setStatus(null);
    setDraft({ ...settings, ...patch });
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const { data: saved } = await apiService.updateWaveSettings(draft);
      res.setData((prev) => (prev ? { ...prev, settings: saved.settings ?? draft } : prev));
      setDraft(null);
      setStatus({ text: 'Сохранено', ok: true });
    } catch (e) {
      const response = (e as { response?: { data?: { error?: string } } }).response;
      setStatus({ text: response?.data?.error || 'Не удалось сохранить', ok: false });
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <>
      {status ? (
        <Text style={[styles.status, !status.ok && styles.failed]} numberOfLines={2}>
          {status.text}
        </Text>
      ) : null}
      <Button
        label="Сбросить изменения"
        kind="soft"
        size="small"
        disabled={!draft || saving}
        onPress={() => setDraft(null)}
      />
      <Button label="Сохранить" size="small" busy={saving} disabled={!draft} onPress={save} />
    </>
  );

  return (
    <Pane
      title="Настройка волны"
      description="Волна собирается из вашей медиатеки и внешних площадок. Здесь вы решаете, откуда брать музыку и на что опираться."
      footer={data ? footer : undefined}
    >
      <ScreenState loading={res.loading && !data} error={data ? null : res.error} onRetry={res.reload}>
        {data && settings ? (
          <>
            <SettingCard title="Знакомое и новое">
              <View style={styles.slider}>
                <Text style={styles.end}>Знакомое</Text>
                <Slider
                  label="Доля новой музыки"
                  value={settings.familiarity}
                  step={5}
                  onChange={(familiarity) => update({ familiarity })}
                />
                <Text style={styles.end}>Новое</Text>
              </View>
              <SettingNote>{familiarityHint(settings.familiarity)}</SettingNote>
            </SettingCard>

            <SettingCard title="Настроение">
              <Chips
                options={data.tunings}
                selected={[settings.tuning]}
                onPress={(tuning) => update({ tuning })}
              />
            </SettingCard>

            <SettingCard title="На что опираться">
              <SettingRow
                label="Любимые исполнители"
                description={
                  data.favorite_artists.length
                    ? `${data.favorite_artists.length} в списке любимых`
                    : 'Список пуст — подпишитесь на исполнителя на его странице'
                }
              >
                <Toggle
                  label="Любимые исполнители"
                  value={settings.use_favorite_artists}
                  onChange={(value) => update({ use_favorite_artists: value })}
                />
              </SettingRow>
              <SettingRow
                label="Плейлисты"
                description="Брать вкус из ваших плейлистов"
                last={settings.use_playlists}
              >
                <Toggle
                  label="Плейлисты"
                  value={settings.use_playlists}
                  onChange={(value) => update({ use_playlists: value })}
                />
              </SettingRow>
              {settings.use_playlists ? (
                <View style={styles.playlists}>
                  {data.playlists.map((playlist) => {
                    const on = settings.playlist_ids.includes(playlist.id);
                    return (
                      <Press
                        key={playlist.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={playlist.name}
                        style={[styles.playlist, on && styles.playlistOn]}
                        onPress={() =>
                          update({
                            playlist_ids: toggled(settings.playlist_ids, playlist.id, data.max_playlists),
                          })
                        }
                      >
                        <Cover
                          url={playlist.cover_url}
                          size={32}
                          radius={7}
                          icon={playlist.is_default ? 'heart-filled' : undefined}
                        />
                        <View style={styles.playlistText}>
                          <Text style={styles.playlistName} numberOfLines={1}>
                            {playlist.name}
                          </Text>
                          <Text style={styles.playlistCount}>
                            {playlist.song_count}{' '}
                            {pluralize(playlist.song_count, 'трек', 'трека', 'треков')}
                          </Text>
                        </View>
                      </Press>
                    );
                  })}
                </View>
              ) : null}
              <SettingRow
                label="Отдельные исполнители"
                description="Направить волну к конкретным именам"
                last
              >
                <Toggle
                  label="Отдельные исполнители"
                  value={settings.use_artists}
                  onChange={(value) => update({ use_artists: value })}
                />
              </SettingRow>
              {settings.use_artists ? (
                <NamePicker
                  names={settings.artists}
                  max={data.max_artists}
                  placeholder="Имя исполнителя"
                  onChange={(artists) => update({ artists })}
                />
              ) : null}
            </SettingCard>

            <SettingCard
              title="Теги вашей музыки"
              note="Это теги треков, которые вы слушаете на самом деле. Выберите один-два, и волна будет искать именно такое. Число рядом — сколько ваших треков им помечено."
            >
              <Chips
                multiple
                options={data.listener_tags.map(({ tag, tracks }) => ({
                  id: tag,
                  label: `${tag} · ${tracks}`,
                }))}
                selected={settings.tags}
                onPress={(tag) => update({ tags: toggled(settings.tags, tag, data.max_tags) })}
              />
              <SettingNote>
                {!data.listener_tags.length
                  ? 'Пока нечего показать. Послушайте волну, и список наполнится.'
                  : settings.tags.length
                    ? `Выбрано ${settings.tags.length} из ${data.max_tags}`
                    : 'Ничего не выбрано — волна берёт весь ваш вкус'}
              </SettingNote>
            </SettingCard>

            <SettingCard
              title="Насколько широко искать"
              note="Сначала только выбранные вами имена, потом похожие артисты, потом те, кто встречается рядом в чужих плейлистах."
            >
              <Chips
                options={data.breadths}
                selected={[settings.breadth]}
                onPress={(breadth) => update({ breadth })}
              />
            </SettingCard>

            <SettingCard
              title="Откуда брать"
              note="Выключенная площадка не участвует вообще. Если выключить все, волна берёт музыку отовсюду."
            >
              <Chips
                multiple
                options={data.catalogs}
                selected={settings.sources}
                onPress={(id) => {
                  const chosen = toggled(settings.sources, id);
                  const sources = data.catalogs.map((item) => item.id).filter((key) => chosen.includes(key));
                  // The main catalogue must be one of those still switched on.
                  const keep = sources.length > 1 && sources.includes(settings.primary_source);
                  update({ sources, primary_source: keep ? settings.primary_source : 'auto' });
                }}
              />
              {settings.sources.length > 1 ? (
                <>
                  <SettingNote>Больше всего брать из</SettingNote>
                  <View style={styles.primary}>
                    <Chips
                      options={[
                        { id: 'auto', label: 'Поровну' },
                        ...data.catalogs.filter((item) => settings.sources.includes(item.id)),
                      ]}
                      selected={[settings.primary_source]}
                      onPress={(primary_source) => update({ primary_source })}
                    />
                  </View>
                </>
              ) : null}
            </SettingCard>

            <SettingCard title="Регион" note="Нужен только для подсказки «популярно в твоём регионе».">
              <Chips
                options={data.regions.map((region) =>
                  region.id === 'auto' && data.server_region
                    ? { ...region, label: `${region.label} (${data.server_region})` }
                    : region,
                )}
                selected={[settings.region]}
                onPress={(region) => update({ region })}
              />
            </SettingCard>

            <SettingCard
              title="Никогда не играть"
              note="Эти имена волна пропустит — и когда они указаны основными, и когда стоят в фитах."
            >
              <NamePicker
                names={settings.excluded}
                max={data.max_excluded}
                placeholder="Имя исполнителя"
                onChange={(excluded) => update({ excluded })}
              />
            </SettingCard>
          </>
        ) : null}
      </ScreenState>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    status: { flex: 1, color: t.success, fontSize: 12, lineHeight: 16, fontWeight: '700' },
    failed: { color: t.danger },
    slider: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    end: { color: withAlpha(t.muted, 0.85), fontSize: 11.5, fontWeight: '700' },
    primary: { marginTop: 8 },
    playlists: { gap: 8, paddingBottom: 14 },
    playlist: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 8,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: withAlpha(t.text, 0.12),
    },
    playlistOn: { borderColor: withAlpha(t.accent, 0.7), backgroundColor: withAlpha(t.accent, 0.16) },
    playlistText: { flex: 1, minWidth: 0 },
    playlistName: { color: t.text, fontSize: 12.5, lineHeight: 17, fontWeight: '800' },
    playlistCount: { color: t.muted, fontSize: 11, lineHeight: 15 },
  });
