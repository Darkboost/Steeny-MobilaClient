import { Platform } from 'react-native';
import { api } from './api';

import type {
  InitResponse,
  PlaylistCard,
  PlaylistDetail,
  Song,
  CreatePlaylistResponse,
  HomeFeedResponse,
  HomeForYouResponse,
  ChartCard,
  MixCard,
  AlbumCard,
  ExternalPlaylistCard,
  ArtistShelfCard,
  WaveRequest,
  WaveResponse,
  VirtualPlaylist,
  RecommendationResponse,
  User,
  UserStats,
  FavoriteSong,
  Folder,
  FolderUpdate,
  SearchAllResponse,
  SearchLocalResponse,
  UserSearchCard,
  UserProfile,
  PrivacySettings,
  CommentNode,
  NotificationPage,
  NewsDetail,
  NewsPage,
  UpdatesManifest,
  LyricsResponse,
  LyricsSource,
  YtSearchTrack,
  LyricaSyncResponse,
  SubscriptionOrder,
  SubscriptionStatus,
  PlaylistMember,
  PlaylistPrivacy,
  ProfileCard,
  ProfileLink,
  ProfileCardWithKinds,
  UserCommentsPage,
  PlaylistShare,
  PlaylistInvite,
  AccessRole,
  SessionInfo,
  WaveSettings,
  WaveSettingsResponse,
  FavoriteArtist,
  ListeningHistoryResponse,
  ClipInfo,
  ConnectCommand,
  ConnectSyncResponse,
  ConnectPlayerState,
  ConnectCommandName,
  HomeReleasesResponse,
  ArtistCatalog,
  ArtistInfo,
  ArtistPlaylistsResponse,
  ArtistReleasesResponse,
  ArtistSuggestResponse,
  SetFavoriteTrackPayload,
  SetPlaylistFolderPayload,
  ProfileCustomization,
  ProfileCustomizationUpdate,
  ExternalPlaylistResolveResponse,
  ExternalPlaylistImportResponse,
  ExternalPlaylistSyncResponse,
} from '@/types';

/** One attachment queued for `POST /api/support/chats/<id>/messages`. */
export interface SupportUploadFile {
  uri: string;
  name: string;
  type: string;
  /** Web pickers return the real File; native sends `{ uri, name, type }`. */
  file?: unknown;
}

interface TrackQuery {
  title: string;
  artist: string;
  duration: number;
}

/** The ids let the server find the text of this very recording. */
export interface LyricsQuery extends TrackQuery {
  yt_id?: string;
  sc_id?: string;
  ya_id?: string;
  file_url?: string;
}

export const apiService = {
  /* ---------- session ---------- */
  me: () => api.get<User>('/api/me'),
  init: (limit = 20) => api.get<InitResponse>('/api/init', { params: { limit } }),
  stats: () => api.get<UserStats>('/api/me/stats'),
  privacy: () => api.get<PrivacySettings>('/api/me/privacy'),
  updatePrivacy: (body: Partial<PrivacySettings>) =>
    api.patch<PrivacySettings>('/api/me/privacy', body),
  sessions: () => api.get<{ sessions: SessionInfo[] }>('/api/sessions'),
  revokeSession: (id: number) => api.delete(`/api/sessions/${id}`),
  revokeOtherSessions: () => api.post('/api/sessions/revoke-others'),

  /* ---------- library ---------- */
  librarySongs: (page = 1) => api.get<Song[]>('/api/songslistget', { params: { page } }),
  topSongs: (limit = 20) => api.get<Song[]>('/api/songs/top', { params: { limit } }),
  favorites: () => api.get<FavoriteSong[]>('/api/favorites'),
  addFavorite: (songId: number) => api.post(`/api/favorites/${songId}`),
  removeFavorite: (songId: number) => api.delete(`/api/favorites/${songId}`),
  registerPlay: (songId: number) => api.post(`/api/plays/${songId}`),

  /* ---------- home ---------- */
  homeFeed: () => api.get<HomeFeedResponse>('/api/home/feed'),
  homeCharts: () => api.get<{ charts: ChartCard[] }>('/api/home/charts'),
  homeAutoMixes: () => api.get<{ auto_mixes: MixCard[] }>('/api/home/auto-mixes'),
  homeArtists: () => api.get<{ artists: ArtistShelfCard[] }>('/api/home/artists'),
  homeCommunity: () =>
    api.get<{ playlists: (PlaylistCard | ExternalPlaylistCard)[] }>('/api/home/community'),
  homeAlbums: () => api.get<{ albums: AlbumCard[] }>('/api/home/albums'),
  homeForYou: () =>
    api.get<HomeForYouResponse>('/api/home/for-you', {
      params: { tz_offset: -new Date().getTimezoneOffset() },
    }),
  homeReleases: () => api.get<HomeReleasesResponse>('/api/home/releases'),

  /* ---------- artist ---------- */
  artistCatalog: (params: { name: string; limit?: number }) =>
    api.get<ArtistCatalog>('/api/artist/catalog', { params }),
  artistInfo: (params: {
    name: string;
    source?: string;
    soundcloud_user_id?: number;
    soundcloud_track_id?: number;
    ytmusic_browse_id?: string;
    yandex_artist_id?: number;
  }) => api.get<ArtistInfo>('/api/artist/info', { params }),
  artistPlaylists: (name: string) =>
    api.get<ArtistPlaylistsResponse>('/api/artist/playlists', { params: { name } }),
  artistReleases: (name: string) =>
    api.get<ArtistReleasesResponse>('/api/artist/releases', { params: { name } }),
  artistSuggest: (name: string) =>
    api.get<ArtistSuggestResponse>('/api/artists/suggest', { params: { name } }),
  virtualPlaylist: (id: string) =>
    api.get<VirtualPlaylist>(`/api/home/playlist/${encodeURIComponent(id)}`),

  /* ---------- wave ---------- */
  wave: (body: WaveRequest) => api.post<WaveResponse>('/api/wave', body),
  waveSettings: () => api.get<WaveSettingsResponse>('/api/wave/settings'),
  updateWaveSettings: (settings: WaveSettings) =>
    api.put<{ settings: WaveSettings; configured: boolean }>('/api/wave/settings', { settings }),
  favoriteArtists: () =>
    api.get<{ artists: FavoriteArtist[]; max_artists: number }>('/api/me/favorite-artists'),
  updateFavoriteArtists: (artists: FavoriteArtist[]) =>
    api.put<{ artists: FavoriteArtist[] }>('/api/me/favorite-artists', { artists }),
  toggleFavoriteArtist: (artist: { name: string; avatar?: string; sources?: string[] }) =>
    api.post<{ following: boolean; artists: FavoriteArtist[] }>('/api/me/favorite-artists/toggle', artist),

  /* ---------- favorite track ---------- */
  setFavoriteTrack: (payload: SetFavoriteTrackPayload) =>
    api.patch<UserStats>('/api/me/favorite-track', payload),

  /* ---------- listening history ---------- */
  listeningHistory: (limit = 60, before?: number) =>
    api.get<ListeningHistoryResponse>('/api/me/listening-history', {
      params: before ? { limit, before } : { limit },
    }),

  /* ---------- Steeny Connect (cross-device remote) ---------- */
  connectSync: (body: {
    device_id: string;
    name: string;
    client_type: string;
    state: ConnectPlayerState;
    ack_ids: number[];
  }) => api.post<ConnectSyncResponse>('/api/connect/sync', body),
  connectCommand: (body: {
    sender_device_id: string;
    target_device_id: string;
    request_id: string;
    command: ConnectCommandName;
    payload: Record<string, unknown>;
  }) => api.post<{ ok: boolean; command_id: number }>('/api/connect/command', body),
  connectPoll: (body: {
    device_id: string;
    name: string;
    client_type: string;
    state: ConnectPlayerState;
    ack_ids: number[];
  }) =>
    api.post<{ commands: ConnectCommand[] }>('/api/connect/poll', body, { timeout: 26000 }),

  /* ---------- shared listening ---------- */
  listeningStatus: (playlistId: number, deviceId?: string) =>
    api.get<import('@/types').ListeningStatus>(
      `/api/playlists/${playlistId}/listening`,
      { params: deviceId ? { device_id: deviceId } : undefined },
    ),
  listeningStart: (
    playlistId: number,
    body: { device_id: string; device_name: string; state: import('@/types').ListeningState },
  ) => api.post<import('@/types').ListeningStatus>(`/api/playlists/${playlistId}/listening/start`, body),
  listeningJoin: (
    playlistId: number,
    body: { device_id: string; device_name: string },
  ) => api.post<import('@/types').ListeningStatus>(`/api/playlists/${playlistId}/listening/join`, body),
  listeningHeartbeat: (
    playlistId: number,
    body: {
      device_id: string;
      session_id: string;
      host_epoch: number;
      state?: import('@/types').ListeningState;
      state_seq?: number;
      ack_ids?: number[];
      chat_after?: number;
    },
  ) => api.post<import('@/types').ListeningStatus>(`/api/playlists/${playlistId}/listening/heartbeat`, body),
  listeningChat: (
    playlistId: number,
    body: { device_id: string; session_id: string; request_id: string; body: string },
  ) =>
    api.post<{ ok: boolean; message: import('@/types').ListeningChatMessage }>(
      `/api/playlists/${playlistId}/listening/chat`,
      body,
    ),
  listeningControl: (
    playlistId: number,
    body: {
      device_id: string;
      session_id: string;
      request_id: string;
      command: string;
      payload: Record<string, unknown>;
    },
  ) =>
    api.post<{ ok: boolean; command_id: number }>(
      `/api/playlists/${playlistId}/listening/control`,
      body,
    ),
  listeningLeave: (
    playlistId: number,
    body: {
      device_id: string;
      session_id: string;
      host_epoch: number;
      end_for_all: boolean;
    },
  ) => api.delete<import('@/types').ListeningStatus>(`/api/playlists/${playlistId}/listening`, { data: body }),

  /* ---------- Spotify / track-list import ---------- */
  spotifyResolve: (url: string) =>
    api.get<import('@/types').SpotifyResolveResponse>('/api/spotify/resolve', {
      params: { url },
    }),
  spotifyMatch: (body: {
    title: string;
    artist: string;
    duration?: number;
    service: 'soundcloud' | 'ytmusic' | 'yandex';
  }) => api.post<import('@/types').SpotifyMatchResponse>('/api/spotify/match', body),
  tracklistParse: (text: string, name?: string) =>
    api.post<import('@/types').TracklistParseResponse>('/api/tracklist/parse', {
      text,
      ...(name ? { name } : {}),
    }),
  externalPlaylistResolve: (url: string) =>
    api.get<ExternalPlaylistResolveResponse>('/api/external/playlist/resolve', {
      params: { url },
    }),
  externalPlaylistImport: (body: { url: string; name?: string; reuse_existing?: boolean }) =>
    api.post<ExternalPlaylistImportResponse>('/api/external/playlist/import', body),
  importExternalTrack: (
    service: 'soundcloud' | 'ytmusic' | 'yandex',
    track: Record<string, unknown>,
  ) => {
    if (service === 'soundcloud') {
      return api.post<{ song_id: number }>('/api/soundcloud/import', {
        sc_id: track.sc_id ?? track.id,
        title: track.title,
        artist: track.artist,
        duration: track.duration,
        artwork: track.artwork ?? track.cover_url,
        genre: track.genre,
        tag_list: track.tag_list,
      });
    }
    if (service === 'yandex') {
      return api.post<{ song_id: number }>('/api/yandex/import', {
        ya_id: track.ya_id ?? track.id,
        title: track.title,
        artist: track.artist,
        duration: track.duration,
        artwork: track.artwork ?? track.cover_url,
      });
    }
    return api.post<{ song_id: number }>('/api/ytmusic/import', {
      yt_id: track.yt_id ?? track.id,
      title: track.title,
      artist: track.artist,
      duration: track.duration,
      artwork: track.artwork ?? track.cover_url,
    });
  },
  addSongsToPlaylistBatch: (playlistId: number, songIds: number[]) =>
    api.post<{ ok: boolean; added: number }>(`/api/playlists/${playlistId}/songs/batch`, {
      song_ids: songIds,
    }),

  /* ---------- support ---------- */
  supportChats: () => api.get<import('@/types').SupportChatsResponse>('/api/support/chats'),
  supportUnread: () => api.get<{ unread: number }>('/api/support/chats/unread'),
  createSupportChat: () =>
    api.post<{ ticket: import('@/types').SupportTicket }>('/api/support/chats'),
  supportThread: (id: number, markRead = false) =>
    api.get<import('@/types').SupportThreadResponse>(
      `/api/support/chats/${id}${markRead ? '?read=1' : ''}`,
    ),
  postSupportMessage: (
    id: number,
    text: string,
    clientId: string,
    files: SupportUploadFile[] = [],
  ) => {
    const url = `/api/support/chats/${id}/messages`;
    if (files.length === 0) {
      return api.post<{ message: import('@/types').SupportMessage }>(url, {
        text,
        client_id: clientId,
      });
    }
    // Multipart: the backend reads `text`, `client_id` and repeated `files`
    // post fields; JSON requests cannot carry attachments.
    const form = new FormData() as FormData & { append(name: string, value: unknown): void };
    form.append('text', text);
    form.append('client_id', clientId);
    for (const file of files) {
      // On web the picker exposes a real File; the {uri, name, type} shape is
      // React Native-only (same rule as src/utils/upload.ts).
      form.append(
        'files',
        Platform.OS === 'web' && file.file
          ? file.file
          : { uri: file.uri, name: file.name, type: file.type },
      );
    }
    return api.post<{ message: import('@/types').SupportMessage }>(url, form);
  },
  closeSupportChat: (id: number) =>
    api.post<{ ticket: import('@/types').SupportTicket }>(
      `/api/support/chats/${id}/close`,
    ),

  /* ---------- search ---------- */
  searchAll: (q: string, limit = 40) =>
    api.get<SearchAllResponse>('/api/search/all', { params: { q, limit } }),
  searchLocal: (q: string) => api.get<SearchLocalResponse>('/api/search', { params: { q } }),
  searchUsers: (limit = 100) =>
    api.get<{ users: UserSearchCard[]; total: number }>('/api/search/users', { params: { limit } }),

  /* ---------- playlists ---------- */
  playlists: () => api.get<PlaylistCard[]>('/api/playlists'),
  playlist: (id: number) => api.get<PlaylistDetail>(`/api/playlists/${id}`),
  createPlaylist: (name: string) =>
    api.post<CreatePlaylistResponse>('/api/playlists', { name }),
  updatePlaylist: (id: number, body: { name?: string; description?: string }) =>
    api.put<PlaylistDetail>(`/api/playlists/${id}`, body),
  deletePlaylist: (id: number) => api.delete(`/api/playlists/${id}`),
  setPlaylistVisibility: (id: number, isPublic: boolean) =>
    api.patch(`/api/playlists/${id}/visibility`, { is_public: isPublic }),
  addSongToPlaylist: (playlistId: number, songId: number) =>
    api.post(`/api/playlists/${playlistId}/songs`, { song_id: songId }),
  removeSongFromPlaylist: (playlistId: number, songId: number) =>
    api.delete(`/api/playlists/${playlistId}/songs/${songId}`),
  setPlaylistCoverColor: (id: number, color: string | null) =>
    api.patch<{ ok: boolean; color: string | null }>(`/api/playlists/${id}/cover-color`, { color }),
  setPlaylistLabelColor: (id: number, color: string | null) =>
    api.patch<{ ok: boolean; color: string | null }>(`/api/playlists/${id}/label-color`, { color }),
  reorderPlaylist: (playlistId: number, songIds: number[]) =>
    api.put(`/api/playlists/${playlistId}/order`, { song_ids: songIds }),
  playlistRecommendations: (playlistId: number, limit = 20) =>
    api.post<RecommendationResponse>(`/api/playlists/${playlistId}/recommendations`, { limit }),
  syncPlaylist: (playlistId: number, force = false) =>
    api.post<ExternalPlaylistSyncResponse>(`/api/playlists/${playlistId}/sync`, { force }),
  savePlaylistToLibrary: (playlistId: number) => api.post(`/api/playlists/${playlistId}/library`),
  removePlaylistFromLibrary: (playlistId: number) =>
    api.delete(`/api/playlists/${playlistId}/library`),
  songPlaylistIds: (songId: number) =>
    api.get<{ playlist_ids: number[] }>(`/api/playlists/song-memberships/${songId}`),

  /* ---------- playlist members & comments ---------- */
  playlistMembers: (id: number) => api.get<{ members: PlaylistMember[] }>(`/api/playlists/${id}/members`),
  playlistPrivacy: (id: number) => api.get<PlaylistPrivacy>(`/api/playlists/${id}/privacy`),
  updatePlaylistPrivacy: (id: number, body: Partial<PlaylistPrivacy>) =>
    api.patch<PlaylistPrivacy>(`/api/playlists/${id}/privacy`, body),
  playlistShare: (id: number) => api.get<PlaylistShare>(`/api/playlists/${id}/share`),
  rotatePlaylistShare: (id: number) => api.post<PlaylistShare>(`/api/playlists/${id}/share`),
  createPlaylistInvite: (id: number, role: AccessRole = 'co_owner') =>
    api.post<PlaylistInvite>(`/api/playlists/${id}/invites`, { role }),
  setPlaylistMemberRole: (id: number, memberId: number, role: AccessRole) =>
    api.patch(`/api/playlists/${id}/members/${memberId}`, { role }),
  removePlaylistMember: (id: number, memberId: number) =>
    api.delete(`/api/playlists/${id}/members/${memberId}`),
  deletePlaylistCover: (id: number) => api.delete(`/api/playlists/${id}/cover`),
  uploadPlaylistCover: (id: number, form: FormData) =>
    api.post<{ cover_url: string }>(`/api/playlists/${id}/cover`, form),
  playlistComments: (id: number, offset = 0) =>
    api.get<{ items: CommentNode[]; total: number; can_moderate: boolean; can_post: boolean; max_length: number }>(
      `/api/playlists/${id}/comments`,
      { params: { offset } },
    ),
  postPlaylistComment: (id: number, body: string, parentId?: number) =>
    api.post<CommentNode>(`/api/playlists/${id}/comments`, { body, parent_id: parentId }),
  deletePlaylistComment: (id: number, commentId: number) =>
    api.delete(`/api/playlists/${id}/comments/${commentId}`),
  likePlaylistComment: (id: number, commentId: number) =>
    api.post<{ liked: boolean; likes: number }>(`/api/playlists/${id}/comments/${commentId}/like`),

  /* ---------- folders ---------- */
  folders: () => api.get<Folder[]>('/api/folders'),
  updateFolder: (id: number, body: FolderUpdate) =>
    api.put<Folder>(`/api/folders/${id}`, body),
  deleteFolder: (id: number) => api.delete(`/api/folders/${id}`),

  /* ---------- playlist folder ---------- */
  setPlaylistFolder: (id: number, payload: SetPlaylistFolderPayload) =>
    api.patch(`/api/playlists/${id}/folder`, payload),

  /* ---------- user profiles ---------- */
  userProfile: (id: number) => api.get<UserProfile>(`/api/users/${id}/profile`),
  userComments: (id: number, before?: number) =>
    api.get<UserCommentsPage>(`/api/users/${id}/comments`, {
      params: before ? { before } : {},
    }),
  postUserComment: (id: number, body: string, parentId?: number) =>
    api.post<CommentNode>(`/api/users/${id}/comments`, { body, parent_id: parentId }),
  deleteUserComment: (id: number, commentId: number) =>
    api.delete(`/api/users/${id}/comments/${commentId}`),

  /* ---------- notifications ---------- */
  notifications: (limit = 30, before?: number) =>
    api.get<NotificationPage>('/api/me/notifications', {
      params: before ? { limit, before } : { limit },
    }),
  markNotificationsRead: (ids?: number[]) =>
    api.post('/api/me/notifications/read', ids?.length ? { ids } : { all: true }),


  /* ---------- account/profile ---------- */
  updateUsername: (username: string) => api.patch('/api/me/username', { username }),
  updateHandle: (handle: string) => api.patch<{ ok: boolean; handle: string }>('/api/me/handle', { handle }),
  updatePassword: (old_password: string, new_password: string) =>
    api.patch('/api/me/password', { old_password, new_password }),
  profileCard: () => api.get<ProfileCardWithKinds>('/api/me/profile-card'),
  updateProfileCard: (body: { bio?: string; links?: ProfileLink[] }) =>
    api.patch<ProfileCard>('/api/me/profile-card', body),
  profileCustomization: () =>
    api.get<ProfileCustomization>('/api/me/profile-customization'),
  updateProfileCustomization: (body: ProfileCustomizationUpdate) =>
    api.patch<ProfileCustomization>('/api/me/profile-customization', body),
  uploadAvatar: (form: FormData) => api.post('/api/me/avatar', form),
  deleteAvatar: () => api.delete('/api/me/avatar'),
  uploadBanner: (form: FormData) => api.post('/api/me/banner', form),
  deleteBanner: () => api.delete('/api/me/banner'),
  uploadProfileBackground: (form: FormData) =>
    api.post<{ background_url: string }>('/api/me/profile-background', form),
  deleteProfileBackground: () => api.delete('/api/me/profile-background'),
  heartbeat: (payload: { client_id: string; app_seconds: number; listening_seconds: number }) =>
    api.post('/api/me/stats/heartbeat', payload),

  updatesManifest: () => api.get<UpdatesManifest>('/updates.json'),

  /* ---------- news ---------- */
  news: (limit = 30, before?: number) =>
    api.get<NewsPage>('/api/news', { params: before ? { limit, before } : { limit } }),
  newsDetail: (id: number) => api.get<NewsDetail>(`/api/news/${id}`),

  /* ---------- wave/lyrics extras ---------- */
  waveFeedback: (body: { play_id: string; track_key: string; event: string }) =>
    api.post('/api/wave/feedback', body),

  /* ---------- YouTube clip ---------- */
  ytVideoInfo: (videoId: string, params: TrackQuery) =>
    api.get<ClipInfo>(`/api/ytmusic/video-info/${encodeURIComponent(videoId)}`, { params }),
  ytSearch: (q: string) =>
    api.get<{ tracks: YtSearchTrack[] }>('/api/ytmusic/search', { params: { q } }),

  /* ---------- lyrics ---------- */
  lyrics: (params: LyricsQuery) => api.get<LyricsResponse>('/api/lyrics', { params }),
  lyricsSources: (params: LyricsQuery) =>
    api.get<{ sources: LyricsSource[] }>('/api/lyrics/sources', { params }),
  lyricsSearch: (q: string, duration: number) =>
    api.get<{ results: LyricsSource[] }>('/api/lyrics/search', { params: { q, duration } }),
  /** What other listeners chose for the song. */
  lyricsChoices: (params: { title: string; artist: string }) =>
    api.get<{ texts: LyricsSource[] }>('/api/lyrics/choices', { params }),
  chooseLyrics: (body: { title: string; artist: string; choice: Partial<LyricsSource> }) =>
    api.post<{ texts: LyricsSource[] }>('/api/lyrics/choices', body),
  /** Queue a Lyrica synchronization; only `manual: true` starts a new run. */
  lyricaSync: (
    body: LyricsQuery & { plain?: string; text_token?: string; manual?: boolean; regenerate?: boolean },
  ) =>
    api.post<LyricaSyncResponse>('/api/lyrics/lyrica', body),
  /** Poll an in-flight Lyrica job (GET keeps it alive). */
  lyricaStatus: (params: LyricsQuery) =>
    api.get<LyricaSyncResponse>('/api/lyrics/lyrica', { params }),

  /* ---------- Steeny Plus ---------- */
  subscriptionStatus: () => api.get<SubscriptionStatus>('/api/subscription'),
  subscriptionTrial: () => api.post<SubscriptionStatus>('/api/subscription/trial'),
  subscriptionCheckOrder: (orderId: string) =>
    api.post<{ order: SubscriptionOrder }>(
      `/api/subscription/orders/${encodeURIComponent(orderId)}/check`,
      {},
    ),
};

export type ApiService = typeof apiService;