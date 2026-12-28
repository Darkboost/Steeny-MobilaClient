/**
 * Shapes mirror the Flask backend responses in
 * `/mnt/c/Users/darkysa/AndroidStudioProjects/steeny/serverbackend/main.py`.
 * Field names must stay in sync with the `jsonify(...)` calls there.
 */

export type Nullable<T> = T | null;

export type Provider = 'local' | 'soundcloud' | 'ytmusic' | 'yandex';

export type AccessLevel = 'private' | 'link' | 'public';

export type AccessRole = 'owner' | 'co_owner' | 'viewer';

/** GET /api/me */
export interface User {
  id: number;
  email: string;
  username: string;
  /** Public @handle, when the account has claimed one. */
  handle?: Nullable<string>;
  avatar_url: Nullable<string>;
  banner_url: Nullable<string>;
  registered_at: string;
  /** Subscription marker rendered as a PLUS badge next to the name. */
  is_plus?: boolean;
  is_staff?: boolean;
}

/** Base library row: get_songs, get_top_songs, search_songs, _song_rows */
export interface Song {
  id: number;
  title: string;
  artist: string;
  cover_url: Nullable<string>;
  created_at: Nullable<string>;
  duration: number;
  file_url: string;
  plays: number;
}

/** GET /api/favorites */
export interface FavoriteSong extends Song {
  added_at: string;
}

/** One catalog hit inside a blended search row. */
export interface ProviderTrack {
  provider: Provider;
  id: string;
  title: string;
  artist: string;
  duration: number;
  artwork: string;
  plays: number;
  artist_id: string;
  artist_url: string;
  artist_avatar: string;
  permalink_url: string;
  file_url: string;
  source: string;
}

/** search_blend._entry_from */
export interface BlendedTrack {
  key: string;
  title: string;
  artist: string;
  duration: number;
  artwork: string;
  plays: number;
  default_provider: Provider;
  providers: ProviderTrack[];
}

export interface SearchArtist {
  name: string;
  provider: string;
  id: string;
  url: string;
  avatar: string;
  followers: number;
  verified: boolean;
}

export interface PublicPlaylistCard {
  id: number;
  name: string;
  created_at: Nullable<string>;
  is_default: boolean;
  is_public: boolean;
  username: string;
  owner_name?: Nullable<string>;
  owner_avatar_url?: Nullable<string>;
  song_count: number;
  cover_url: Nullable<string>;
  cover_color?: Nullable<string>;
  label_color?: Nullable<string>;
  is_saved?: boolean;
}

/** get_user_playlists — GET /api/playlists */
export interface PlaylistCard {
  id: number;
  name: string;
  is_default: boolean;
  is_public: boolean;
  created_at: Nullable<string>;
  owner_name: Nullable<string>;
  access_role: AccessRole;
  is_owner: boolean;
  can_edit: boolean;
  is_saved: boolean;
  member_count: number;
  song_count: number;
  cover_url: Nullable<string>;
  cover_color?: Nullable<string>;
  label_color?: Nullable<string>;
  folder_id: Nullable<number>;
}

/** GET /api/playlists/<id> */
export interface PlaylistDetail extends PlaylistCard {
  access_level: AccessLevel;
  is_member: boolean;
  saves_count: number;
  owner_id: number;
  owner_avatar_url: Nullable<string>;
  description: string;
  can_reorder: boolean;
  cover_color?: Nullable<string>;
  external_sync?: {
    provider: string;
    url: string;
    last_synced_at: Nullable<string>;
  } | null;
  songs: Song[];
}

/** POST /api/playlists/<id>/sync */
export interface ExternalPlaylistSyncResponse {
  playlist_id: number;
  provider: string;
  status: 'synced' | 'recent' | 'in_progress';
  added: number;
  total?: number;
  skipped?: number;
}

/** GET/PATCH /api/playlists/<id>/privacy */
export interface PlaylistPrivacy {
  is_public: boolean;
  access_level: AccessLevel;
  allow_comments: boolean;
}

/** GET/POST /api/playlists/<id>/share */
export interface PlaylistShare {
  ok: boolean;
  url: string;
  access_level: AccessLevel;
  can_invite: boolean;
  can_configure: boolean;
  loopback_url?: boolean;
}

/** POST /api/playlists/<id>/invites */
export interface PlaylistInvite {
  ok: boolean;
  invite_url: string;
  role: AccessRole;
  expires_at: Nullable<string>;
  single_use: boolean;
  loopback_url?: boolean;
}

export interface PlaylistMember {
  id: number;
  username: string;
  /** The server also reports the primary owner as a row with role 'owner'. */
  role: AccessRole;
  added_at: Nullable<string>;
  avatar_url: Nullable<string>;
}

export interface Folder {
  id: number;
  name: string;
  position: number;
  collapsed: boolean;
  created_at: Nullable<string>;
  playlist_count: number;
}

/** sqlconnector.get_user_stats — GET /api/me/stats */
export interface FavoriteTrack {
  id: number;
  title: string;
  artist: string;
  cover_url: Nullable<string>;
  duration: number;
  file_url: string;
  play_count: number;
  last_played_at: Nullable<string>;
  /** Optional because the stats payload omits them; toPlayable() falls back. */
  plays?: number;
  created_at?: Nullable<string>;
}

export interface UserStats {
  app_seconds: number;
  listening_seconds: number;
  tracks_listened: number;
  favorite_track_mode: 'auto' | 'manual';
  favorite_song_id: Nullable<number>;
  favorite_track: Nullable<FavoriteTrack>;
}

export interface UserSearchCard {
  id: number;
  username: string;
  avatar_url: Nullable<string>;
}

export interface CommentNode {
  id: number;
  author_id: number;
  author_name: string;
  author_avatar_url: Nullable<string>;
  body: string;
  body_html: string;
  created_at: Nullable<string>;
  likes: number;
  liked: boolean;
  can_delete: boolean;
  replies: CommentNode[];
}

export interface Notification {
  id: number;
  type: string;
  actor_id: number;
  actor_name: string;
  actor_avatar_url: Nullable<string>;
  profile_user_id: Nullable<number>;
  playlist_id: Nullable<number>;
  comment_id: Nullable<number>;
  preview: string;
  created_at: Nullable<string>;
  read: boolean;
  playlist_name: string;
  news_id: Nullable<number>;
  news_title: string;
  news_cover_url: Nullable<string>;
}

/** GET /api/me/profile-card — the card plus the known link kinds catalogue. */
export interface ProfileCardWithKinds extends ProfileCard {
  kinds: { kind: string; label: string; copy: boolean }[];
}

/** GET /api/users/<id>/comments */
export interface UserCommentsPage {
  items: CommentNode[];
  total: number;
  can_post: boolean;
  max_length: number;
}

/** Cross-account synchronized listening for a playlist. */
export interface ListeningState {
  queue_ids: number[];
  current_song_id: number;
  position: number;
  playing: boolean;
  shuffle: boolean;
  repeat: boolean;
  repeat_mode: 'off' | 'all' | 'one';
}

export interface ListeningParticipant {
  id: number;
  username: string;
  avatar_url: Nullable<string>;
  device_name: string;
  is_self: boolean;
  is_host: boolean;
  joined_at: Nullable<string>;
  last_seen_at: Nullable<string>;
}

export interface ListeningChatMessage {
  id: number;
  user_id: number;
  username: string;
  avatar_url: Nullable<string>;
  body: string;
  created_at: number;
  is_self: boolean;
}

export interface ListeningCommand {
  id: number;
  command: string;
  payload: Record<string, unknown>;
  sender_user_id: number;
  created_at: Nullable<string>;
}

export interface ListeningStatus {
  active: boolean;
  playlist_id: number;
  joined?: boolean;
  is_host?: boolean;
  host_epoch?: number;
  host_state_seq?: number;
  host?: { id: number; username: string; avatar_url: Nullable<string> };
  participants?: ListeningParticipant[];
  listener_count?: number;
  control_mode?: 'everyone' | 'host';
  state?: ListeningState;
  revision?: number;
  session_id?: string;
  started_at?: Nullable<string>;
  chat_available?: boolean;
  chat?: ListeningChatMessage[];
  commands?: ListeningCommand[];
  server_time?: number;
}

/** GET /api/spotify/resolve */
export interface SpotifyResolveResponse {
  type: 'track' | 'album' | 'playlist';
  name: string;
  artwork: string;
  tracks: { title: string; artist: string; duration: number; artwork?: string }[];
  capped: boolean;
}

/** POST /api/spotify/match */
export interface SpotifyMatchResponse {
  track: Record<string, unknown> | null;
  service: 'soundcloud' | 'ytmusic' | 'yandex';
}

/** POST /api/tracklist/parse */
export interface TracklistParseResponse {
  name: string;
  tracks: { title: string; artist: string; duration: number }[];
  total: number;
}

/** GET /api/external/playlist/resolve — SoundCloud/YouTube playlist preview. */
export interface ExternalPlaylistResolveResponse {
  provider: 'soundcloud' | 'youtube' | 'youtube_music';
  name: string;
  artwork?: string;
  tracks: { title: string; artist: string; duration: number; artwork?: string }[];
  total: number;
  source_total?: number;
  skipped?: number;
  release_type?: string;
}

/** POST /api/external/playlist/import — creates the playlist server-side. */
export interface ExternalPlaylistImportResponse {
  playlist_id: number;
  name: string;
  imported: number;
  already_imported?: boolean;
  provider: 'soundcloud' | 'youtube' | 'youtube_music';
  total: number;
  skipped: number;
}

/** Attachment returned by the support chat backend (`support_files._file`). */
export interface SupportFile {
  id: number;
  name: string;
  mime: string;
  size: number;
  /** Images the browser/app may preview inline; everything else downloads. */
  inline: boolean;
}

/** GET /api/support/chats — listener-side support conversations. */
export interface SupportMessage {
  id: number;
  author: 'user' | 'staff';
  body: string;
  created_at: Nullable<string>;
  read_at: Nullable<string>;
  staff_user_id?: Nullable<number>;
  staff_name?: Nullable<string>;
  kind?: string;
  files?: SupportFile[];
}

export interface SupportTicket {
  id: number;
  status: 'open' | 'closed';
  created_at: Nullable<string>;
  last_message_at: Nullable<string>;
  closed_at: Nullable<string>;
  closed_by?: Nullable<'user' | 'staff'>;
  can_close: boolean;
  message_count: number;
  unread: number;
  escalated?: { at: Nullable<string>; by: Nullable<string> } | null;
  handled?: boolean;
  can_escalate?: boolean;
  last_message: {
    author: 'user' | 'staff';
    kind?: string;
    preview: string;
    created_at: Nullable<string>;
    read: boolean;
  } | null;
}

export interface SupportChatsResponse {
  tickets: SupportTicket[];
  unread: number;
  /** False when the backend has no file storage configured. */
  uploads?: boolean;
}

export interface SupportThreadResponse {
  ticket: SupportTicket;
  messages: SupportMessage[];
  uploads?: boolean;
}

/** GET/PATCH /api/me/profile-card */
export interface ProfileLink {
  kind: string;
  label: string;
  value: string;
  url: string;
  copy: boolean;
}

export interface ProfileCard {
  bio: string;
  bio_html: Nullable<string>;
  links: ProfileLink[];
  max_bio_length: number;
  max_links: number;
}

/** GET /updates.json — the desktop/mobile client update manifest. */
export interface UpdatesManifest {
  version?: string;
  url?: string;
  notes?: string;
}

/** GET /api/news */
export interface NewsItem {
  id: number;
  title: string;
  summary: string;
  cover_url: Nullable<string>;
  published_at: Nullable<string>;
  updated_at: Nullable<string>;
}

/** GET /api/news/<id> */
export interface NewsDetail extends NewsItem {
  body_html: Nullable<string>;
}

export interface NewsPage {
  items: NewsItem[];
  has_more: boolean;
}

/** GET /api/me/notifications */
export interface NotificationPage {
  items: Notification[];
  unread_count: number;
  has_more: boolean;
}

/** home_feed.build_artist_shelf */
export interface ArtistShelfCard {
  name: string;
  slug: string;
  avatar: string;
  sources: string[];
  is_favorite: boolean;
}

/** home_feed.chart_card */
export interface ChartCard {
  id: string;
  kind: 'chart';
  name: string;
  subtitle: string;
  song_count: number;
  cover_url: string;
  cover_urls: string[];
  is_virtual: true;
}

/** home_feed.build_artist_mixes | mix_settings.mix_card */
export interface MixCard {
  id: string;
  kind: 'mix';
  name: string;
  subtitle: string;
  is_virtual: true;
  seed_artist: string;
  artists?: string[];
  slot?: number;
  is_custom?: boolean;
  cover_url?: string;
  cover_urls?: string[];
  /** Corner label, e.g. «MIX #1». */
  badge?: string;
  /** What the mix is made of, for its own page. */
  description?: string;
  /** Still being put together on the server: the card is yesterday's. */
  building?: boolean;
  /** The card asks for favourite artists before it can be built. */
  needs_setup?: boolean;
}

/** home_feed.normalize_ytmusic_albums */
export interface AlbumCard {
  kind: 'album';
  provider: 'youtube_music' | 'soundcloud';
  provider_label: string;
  name: string;
  artist: string;
  year: string;
  cover_url: string;
  is_external: true;
  key: string;
  url: string;
  browse_id?: string;
  playlist_id?: string;
  track_count?: number;
}

/** home_feed.normalize_ytmusic_playlists */
export interface ExternalPlaylistCard {
  kind: 'external_playlist';
  provider: string;
  provider_label: string;
  name: string;
  owner_name: string;
  owner_avatar_url: string;
  cover_url: string;
  song_count: number;
  url: string;
  key: string;
  is_external: true;
}

export interface WaveRequest {
  limit?: number;
  teacher_only?: boolean;
  exclude?: string[];
  recent_artists?: string[];
  playlist_id?: number | null;
  /** Builds an endless station around one artist. */
  artist?: string;
}

export interface CreatePlaylistResponse {
  id: number;
}

/** GET /api/home/feed */
export interface HomeFeedResponse {
  wave: HomeWave;
  favorite_artists: ArtistShelfCard[];
  charts: ChartCard[];
  auto_mixes: MixCard[];
  mixes: MixCard[];
  community: (PlaylistCard | ExternalPlaylistCard)[];
}

/** GET /api/home/for-you — rows built from the listener's own history. */
export interface HomeForYouResponse {
  fresh: Nullable<{ id: string; building?: boolean; songs: (Song | ProviderTrack)[] }>;
  frequent: Song[];
  added: Song[];
  stations: { name: string; avatar: string; cover_url: string; favorite: boolean }[];
}

export interface HomeWave {
  artists: { name: string; avatar: string }[];
  sources: string[];
  primary_source: Nullable<string>;
  tuning: string;
  tags: string[];
  tunings: { id: string; label: string; group: string; tag?: string }[];
  familiarity: number;
  unfamiliar_familiarity: number;
}

/** GET /api/wave — tracks reuse the provider shape plus wave flags. */
export interface WaveTrack extends ProviderTrack {
  is_recommendation: true;
  is_wave: true;
}

export interface WaveResponse {
  tracks: WaveTrack[];
  has_more: boolean;
  source: string;
  teacher_status: string;
  content_status?: string;
}

/** GET /api/home/playlist/<virtual_id> */
export type VirtualPlaylist =
  | (ChartCard & { songs: Song[] })
  | (MixCard & { song_count: number; songs: Song[] });

export interface RecommendationResponse {
  tracks: Song[];
  has_more: boolean;
  source: string;
  seed_song_id: Nullable<number>;
}

export interface SearchAllResponse {
  tracks: BlendedTrack[];
  artists: SearchArtist[];
  playlists: PublicPlaylistCard[];
  users: UserSearchCard[];
  failed_sources: string[];
  query: string;
  track_pages?: Record<string, { offset: number; has_more: boolean }>;
}

export interface SearchLocalResponse {
  songs: Song[];
  playlists: PublicPlaylistCard[];
  users: UserSearchCard[];
}

/** One word of Lyrica Singer v1: [start, end, text] in seconds. */
export type SingerWord = [number, number, string];

/** One word-timed line of Lyrica Singer v1. */
export interface SingerLine {
  text: string;
  start: number;
  end: number;
  words: SingerWord[];
}

/** `singer` of /api/lyrics and /api/lyrics/lyrica — sent to Steeny Plus only. */
export interface SingerDocument {
  version: number;
  model?: string;
  lines: SingerLine[];
}

export interface LyricsResponse {
  found: boolean;
  /** Normalized server-side to [[seconds, text], ...] - never raw LRC. */
  synced: Nullable<[number, string][]>;
  plain: Nullable<string>;
  instrumental: boolean;
  unavailable?: boolean;
  source?: string;
  /** HMAC of `plain`, set on texts served by the source picker / search. */
  text_token?: string;
  /** Signs the words together with their timings; only a signed text can be chosen. */
  choice_token?: string;
  /** Machine name of `source`. */
  source_key?: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  /** True when the timings came out of the Lyrica synchronizer. */
  ai_synced?: boolean;
  /** Which synchronizer made `synced`: `lyrica-v1.1`, `lyrica-v1` or `steeny-old`. */
  ai_model?: string;
  /** How well Lyrica matched the timings to the recording, 0..1. */
  match_ratio?: number;
  /** Version of the timing pipeline that produced `synced`. */
  timing_version?: number;
  /** Lyrica Singer v1: every word's timing, for Steeny Plus alone. */
  singer?: Nullable<SingerDocument>;
  /** The song has Singer words (also set when they are locked behind Plus). */
  singer_available?: boolean;
  /** The listener is not Plus, so the server hid the words. */
  singer_locked?: boolean;
}

/** POST/GET /api/lyrics/lyrica — Lyrica v1 lyric synchronization. */
export interface LyricaSyncResponse {
  model?: string;
  name?: string;
  singer_name?: string;
  status: 'idle' | 'queued' | 'processing' | 'done' | 'error' | 'unavailable';
  available: boolean;
  plus?: boolean;
  plus_enabled?: boolean;
  priority?: 'plus' | 'normal';
  reason?: string;
  error?: Nullable<string>;
  note?: Nullable<string>;
  queue_position?: number;
  queue_total?: number;
  in_flight?: number;
  stage?: string;
  progress?: number;
  synced?: Nullable<[number, string][]>;
  match_ratio?: number;
  result_model?: string;
  result_name?: string;
  singer?: Nullable<SingerDocument>;
  singer_available?: boolean;
  singer_locked?: boolean;
}

/** One Plus payment in GET /api/subscription (`orders`). */
export interface SubscriptionOrder {
  id: string;
  status: 'CREATING' | 'PENDING' | 'CONFIRMED' | 'CANCELED' | 'CHARGEBACKED' | 'FAILED' | string;
  amount_kopeks: number;
  currency: string;
  created_at?: Nullable<string>;
  granted_until?: Nullable<string>;
  checkout_url?: Nullable<string>;
  payment_method?: Nullable<string>;
}

/** Feature switches and limits computed by the backend for the current plan. */
export interface SubscriptionCapabilities {
  name_style?: boolean;
  profile_effects?: boolean;
  presence_privacy?: boolean;
  advanced_wave?: boolean;
  personal_mixes?: number;
  devices?: number;
  linked_playlists?: Nullable<number>;
  ai_priority?: number;
  config_hub?: boolean;
  beta_access?: boolean;
}

/**
 * GET /api/subscription (and the /trial, /orders/<id>/check replies). `pay_url`
 * is signed by the server for the signed-in account and expires after 6 hours.
 */
export interface SubscriptionStatus {
  plan: 'plus' | 'free';
  active: boolean;
  active_until?: Nullable<string>;
  price_kopeks?: number;
  currency?: string;
  auto_renew?: boolean;
  pay_url?: Nullable<string>;
  checkout_available?: boolean;
  billing_enabled?: boolean;
  trial_days?: number;
  trial_available?: boolean;
  trial_active?: boolean;
  trial_started_at?: Nullable<string>;
  trial_ends_at?: Nullable<string>;
  capabilities?: SubscriptionCapabilities;
  orders?: SubscriptionOrder[];
  dev_plus?: boolean;
}

/** One alternative lyrics version offered by the source picker. */
export interface LyricsSource extends LyricsResponse {
  id: string | number;
  /** How many listeners chose this text for the song. */
  chosen_count?: number;
  /** The listener's own choice. */
  mine?: boolean;
}

/** GET /api/ytmusic/video-info/<id> */
export interface ClipInfo {
  video_id: Nullable<string>;
  /** `static` is a still picture uploaded as a video. */
  video_kind?: 'clip' | 'static' | 'unknown';
  /** The lookup did not finish; the id is only the track's own. */
  fallback?: boolean;
  retryable?: boolean;
}

/** Row of GET /api/ytmusic/search. */
export interface YtSearchTrack {
  id: string;
  title: string;
  artist: string;
  duration: number | string;
  has_clip?: Nullable<boolean>;
  /** The music video of this recording, when it is another upload. */
  video_id?: Nullable<string>;
  video_type?: Nullable<string>;
}

export interface PrivacySettings {
  profile_public: boolean;
  searchable: boolean;
  show_uid: boolean;
  show_registered_at: boolean;
  show_stats: boolean;
  show_favorite_track: boolean;
  show_playlists: boolean;
  show_comments: boolean;
  allow_comments: boolean;
}

/** Named blocks the profile owner can show or hide. */
export interface ProfileElements {
  about: boolean;
  stats: boolean;
  favorite_track: boolean;
  playlists: boolean;
  comments: boolean;
}

/** One block's bounded geometry inside the profile layout. */
export interface ProfileBlockLayout {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  opacity?: number;
  radius?: number;
  font_size?: number;
  surface_blur?: number;
  align?: 'left' | 'center' | 'right';
  card_color?: Nullable<string>;
  border_color?: Nullable<string>;
  accent_color?: Nullable<string>;
  text_color?: Nullable<string>;
  muted_text_color?: Nullable<string>;
}

/**
 * GET/PATCH /api/me/profile-customization — synchronized profile layout.
 * Effects are Plus-only and stay opaque here: the mobile editor never writes
 * them, but keeps the server value intact when saving.
 */
export interface ProfileLayout {
  width: number;
  scale: number;
  banner_height: number;
  avatar_size: number;
  font_size: number;
  radius: number;
  gap: number;
  mode: 'flow' | 'canvas';
  align: 'left' | 'center' | 'right';
  banner_name: string;
  favorite_track_frame: boolean;
  comments_mode: 'element' | 'drawer';
  groups: Record<string, unknown>;
  effects: Record<string, unknown>;
  blocks: Record<string, ProfileBlockLayout>;
}

export interface ProfileCustomization {
  background_color: string;
  card_color: Nullable<string>;
  border_color: Nullable<string>;
  accent_color: string;
  text_color: string;
  muted_text_color: string;
  content_opacity: number;
  elements: ProfileElements;
  layout: ProfileLayout;
  background_url: Nullable<string>;
}

/** PATCH accepts a sparse document; omitted layout keys keep their values. */
export interface ProfileCustomizationUpdate {
  background_color?: string;
  card_color?: Nullable<string>;
  border_color?: Nullable<string>;
  accent_color?: string;
  text_color?: string;
  muted_text_color?: string;
  content_opacity?: number;
  elements?: Partial<ProfileElements>;
  layout?: Partial<ProfileLayout>;
}

export interface UserPresence {
  last_seen_at: Nullable<string>;
  is_online: boolean;
  online_until: Nullable<string>;
  server_time: string;
}

export interface ProfileNowPlaying {
  title: string;
  artist: string;
  updated_at: string;
  expires_at: string;
}

/** GET /api/users/<id>/profile */
export interface UserProfile {
  id: number;
  username: string;
  handle?: Nullable<string>;
  avatar_url: Nullable<string>;
  banner_url: Nullable<string>;
  registered_at: Nullable<string>;
  bio?: string;
  bio_html?: string;
  about?: string; // legacy
  links?: { kind: string; label: string; value: string; copy?: boolean; url?: string }[];
  stats?: {
    app_seconds: number | null;
    listening_seconds: number | null;
    tracks_listened: number | null;
    favorite_track: Nullable<FavoriteTrack>;
  } | null;
  playlists: PublicPlaylistCard[];
  comments: {
    items: CommentNode[];
    total: number;
    can_post: boolean;
    max_length: number;
  };
  customization: ProfileCustomization;
  presence?: UserPresence;
  now_playing?: Nullable<ProfileNowPlaying>;
  visibility: {
    uid: boolean;
    registered_at: boolean;
    about: boolean;
    stats: boolean;
    favorite_track: boolean;
    playlists: boolean;
    comments: boolean;
  };
  is_self: boolean;
  is_private: boolean;
  is_plus?: boolean;
  is_staff?: boolean;
}

export interface InitResponse {
  songs: Song[];
  favorites: FavoriteSong[];
  playlists: PlaylistCard[];
  top: Song[];
}

/** One newest-release row from GET /api/home/releases — track or album shape. */
export interface Release {
  key: string;
  title: string;
  artist: string;
  cover_url: Nullable<string>;
  year?: string;
  source?: string;
  url?: string;
  duration?: number;
  plays?: number;
}

export interface HomeReleasesResponse {
  releases: Release[];
  followed_count: number;
}

/** GET /api/artist/catalog */
export interface ArtistAlbum {
  name: string;
  artist: string;
  cover_url: string;
  year?: string;
  key?: string;
  url?: string;
  provider?: string;
  release_type?: string;
}

export interface ArtistStats {
  tracks: number;
  albums: number;
  /** Provider keys the artist was found on; the backend sends a list. */
  catalogs: string[];
  plays: number;
  total_duration: number;
}

export interface ArtistCatalog {
  name: string;
  tracks: BlendedTrack[];
  albums: ArtistAlbum[];
  tags: string[];
  stats: ArtistStats;
  failed_sources: string[];
  complete?: boolean;
  pending_sources?: number;
}

/** GET /api/artist/info */
export interface ArtistPlatform {
  key: string;
  name: string;
  metric: Nullable<number>;
  metric_label: string;
  url: Nullable<string>;
  available: boolean;
}

export interface ArtistFact {
  label: string;
  value: string;
  source: string;
}

export interface ArtistInfo {
  name?: string;
  primary_source?: Nullable<string>;
  avatar?: Nullable<string>;
  banner?: Nullable<string>;
  profile_banner?: Nullable<string>;
  bio?: Nullable<string>;
  tags?: string[];
  facts?: ArtistFact[];
  platforms?: ArtistPlatform[];
  photos?: { url: string; source?: string }[];
  subscribers?: Nullable<number>;
  followers?: Nullable<number>;
  listeners?: Nullable<number>;
  monthly_listeners?: Nullable<number>;
  monthly_audience?: Nullable<number>;
  likes?: Nullable<number>;
  fans?: Nullable<number>;
  verification?: {
    verified: boolean;
    confidence: number;
    method?: Nullable<string>;
    label: string;
  };
  identity?: {
    canonical_name?: Nullable<string>;
    aliases?: string[];
    mbid?: Nullable<string>;
    wikidata_id?: Nullable<string>;
    disambiguation?: Nullable<string>;
    type?: Nullable<string>;
  };
  refreshing?: boolean;
  stale?: boolean;
  updated_at?: Nullable<string>;
}

/** GET /api/artist/playlists */
export interface ArtistPlaylistsResponse {
  name: string;
  playlists: ExternalPlaylistCard[];
  refreshing?: boolean;
  stale?: boolean;
}

/** GET /api/artist/releases */
export interface ArtistReleasesResponse {
  artist: string;
  releases: Release[];
  refreshing?: boolean;
  stale?: boolean;
}

/** GET /api/artists/suggest */
export interface ArtistSimilarCard {
  name: string;
  avatar?: string;
  subscribers?: string;
}

export interface ArtistSuggestResponse {
  collaborators: ArtistSimilarCard[];
  similar: string[];
  similar_cards: ArtistSimilarCard[];
}

/** PATCH /api/me/favorite-track — body accepted by the backend. */
export interface SetFavoriteTrackPayload {
  mode: 'auto' | 'manual';
  song_id?: number | null;
}

/** GET/POST /api/playlists/<id>/comments — same shape as user comments plus moderation. */
export interface PlaylistCommentsPage {
  items: CommentNode[];
  total: number;
  sort: string;
  can_moderate: boolean;
  can_post: boolean;
  max_length: number;
}

/** PUT /api/folders/<id> — updatable folder fields. */
export interface FolderUpdate {
  name?: string;
  position?: number;
  collapsed?: boolean;
}

/** PATCH /api/playlists/<id>/folder — move a playlist into / out of a folder. */
export interface SetPlaylistFolderPayload {
  folder_id: number | null;
}

export interface SessionInfo {
  id: number;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  ip: string;
  user_agent: string;
  current: boolean;
}

/** Anything the player can play: a library row or a catalog hit. */
export interface PlayableTrack {
  key: string;
  title: string;
  artist: string;
  duration: number;
  artwork: Nullable<string>;
  plays: number;
  fileUrl: string;
  /** Present only for library songs, so favourites/plays can be toggled. */
  songId?: number;
  artistName?: string;
}

/* ---------- wave settings ---------- */

export interface WaveOption {
  id: string;
  label: string;
}

export interface WaveTuningOption extends WaveOption {
  group: string;
}

export interface WaveListenerTag {
  tag: string;
  tracks: number;
  affinity: number;
}

export interface WavePlaylistOption {
  id: number;
  name: string;
  cover_url: string;
  is_default: boolean;
  song_count: number;
}

export interface FavoriteArtist {
  name: string;
  avatar: string;
  sources: string[];
}

/** GET/PUT /api/wave/settings — the full «Моя волна» config document. */
export interface WaveSettings {
  primary_source: string;
  tuning: string;
  familiarity: number;
  use_favorite_artists: boolean;
  use_playlists: boolean;
  playlist_ids: number[];
  use_artists: boolean;
  artists: string[];
  excluded: string[];
  breadth: string;
  sources: string[];
  region: string;
  tags: string[];
}

export interface WaveSettingsResponse {
  settings: WaveSettings;
  configured: boolean;
  sources: WaveOption[];
  tunings: WaveTuningOption[];
  catalogs: WaveOption[];
  breadths: WaveOption[];
  regions: WaveOption[];
  listener_tags: WaveListenerTag[];
  max_tags: number;
  server_region: string;
  max_excluded: number;
  playlists: WavePlaylistOption[];
  favorite_artists: string[];
  max_artists: number;
  max_playlists: number;
}

/** PUT sends the whole config; `normalize_wave_settings` rebuilds defaults for
 *  anything omitted, so a partial object would reset the rest. */
export interface WaveSettingsPayload {
  settings: WaveSettings;
}

/* ---------- listening history ---------- */

export interface ListeningHistoryItem {
  event_id: number;
  played_at: string;
  song: Song;
}

export interface ListeningHistoryResponse {
  items: ListeningHistoryItem[];
  next_cursor: Nullable<number>;
}

/* ---------- Steeny Connect ---------- */

export type ConnectClientType = 'desktop' | 'browser' | 'mobile';

export interface ConnectTrack {
  /** Library song id, or the id on the music service. */
  id?: string | number;
  song_id?: number | string;
  title?: string;
  artist?: string;
  duration?: number;
  cover_url?: Nullable<string>;
  artwork?: Nullable<string>;
  file_url?: string;
  sc_id?: string | number;
  yt_id?: string;
  ya_id?: string | number;
}

export interface ConnectPlayerState {
  track?: Nullable<ConnectTrack>;
  queue?: ConnectTrack[];
  playing?: boolean;
  position?: number;
  duration?: number;
  volume?: number;
  shuffle?: boolean;
  repeat?: boolean;
  repeat_mode?: string;
  entrypoint?: string;
  queue_type?: string;
  audio_ready?: boolean;
  updated_at?: number;
}

export interface ConnectDevice {
  device_id: string;
  name: string;
  client_type: ConnectClientType;
  current: boolean;
  state: ConnectPlayerState;
  last_seen_at: Nullable<string>;
}

export interface ConnectCommand {
  id: number;
  command: ConnectCommandName;
  payload: Record<string, unknown>;
  sender_device_id: string;
  created_at?: string;
}

export type ConnectCommandName =
  | 'load'
  | 'set_playing'
  | 'seek'
  | 'next'
  | 'previous'
  | 'set_volume'
  | 'set_shuffle'
  | 'set_repeat';

export interface ConnectSyncResponse {
  ok: boolean;
  devices: ConnectDevice[];
  commands: ConnectCommand[];
  server_time: number;
}