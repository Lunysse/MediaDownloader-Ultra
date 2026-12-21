export type TabId =
  | 'youtube'
  | 'tiktok'
  | 'spotify'
  | 'twitter'
  | 'facebook'
  | 'instagram'
  | 'generic'
  | 'gif'
  | 'alune'
  | 'history'
  | 'roadmap';

export type AudioFormat = 'mp3' | 'm4a' | 'flac' | 'wav';

export interface QualityOption {
  value: string;
  label: string;
  height?: number;
  desc?: string;
  badge?: string;
  isNative?: boolean;
}

export interface DownloadJob {
  id: string;
  title: string;
  platform: string;
  mode: string;
  quality?: string;
  format?: string;
  cover?: string;
  status: 'starting' | 'preparing' | 'waiting' | 'downloading' | 'processing' | 'tagging' | 'completed' | 'cancelled' | 'error';
  percent: number;
  speed?: string;
  eta?: string;
  message?: string;
  filePath?: string | null;
  error?: string | null;
}

export interface HistoryItem {
  id: string;
  title: string;
  artist?: string;
  type: string;
  quality?: string;
  format?: string;
  filePath: string;
  fileName: string;
  fileSize?: string;
  cover?: string;
  timestamp: string;
}

export type PlatformKey =
  | 'youtube'
  | 'tiktok'
  | 'spotify'
  | 'twitter'
  | 'facebook'
  | 'instagram'
  | 'generic'
  | 'gif'
  | 'alune';

export type AluneOperation = 'trim' | 'mute' | 'split' | 'audio_only' | 'gif';
export type AluneVideoFormat = 'mp4' | 'mkv' | 'mov' | 'webm' | 'avi';
export type AluneQualityPreset = 'copy' | 'high' | 'medium' | 'light';
export type AluneFpsOption = 'original' | '60' | '30' | '24';

export interface AluneVideoMeta {
  filePath: string;
  fileName: string;
  fileSize: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  hasAudio: boolean;
  audioCodec?: string | null;
  container: string;
}

export interface AluneSession {
  id: string;
  title: string;
  filePath: string;
  meta: AluneVideoMeta | null;
  loading: boolean;
  error?: string | null;
  startSec: number;
  endSec: number;
  operation: AluneOperation;
  videoFormat: AluneVideoFormat;
  audioFormat: AudioFormat;
  quality: AluneQualityPreset;
  fps: AluneFpsOption;
  sourcePlatform?: string;
}

export interface AppConfig {
  downloadDir: string;
  maxConcurrent: number;
  platformDirs?: Partial<Record<PlatformKey, string>>;
  customPlatformDirs?: Partial<Record<PlatformKey, string>>;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'yt' | 'spotify';
}

export interface YouTubeInfo {
  platform: 'youtube';
  id: string;
  title: string;
  thumbnail: string;
  maxThumbnail?: string;
  uploader: string;
  duration: number;
  durationFormatted: string;
  viewCount?: number;
  url: string;
  qualities: QualityOption[];
}

export interface TikTokInfo {
  platform: 'tiktok';
  id: string;
  title: string;
  uploader: string;
  uploaderHandle?: string;
  thumbnail?: string;
  duration?: number;
  durationFormatted?: string;
  viewCount?: number;
  likeCount?: number;
  url: string;
  directMediaUrl?: string;
  noWatermarkAvailable?: boolean;
  qualities: QualityOption[];
}

export interface SpotifyTrack {
  index: number;
  name: string;
  artist: string;
  album?: string;
  durationFormatted?: string;
  duration?: number;
  previewUrl?: string | null;
  cover?: string;
  year?: string;
}

export interface SpotifyInfo {
  platform: 'spotify';
  type: string;
  title: string;
  artist: string;
  cover: string;
  trackCount: number;
  tracks: SpotifyTrack[];
}

export interface TwitterSession {
  active: boolean;
  userLabel?: string;
}

export interface TwitterInfo {
  platform: 'twitter';
  id: string;
  title: string;
  uploader: string;
  uploaderHandle?: string;
  thumbnail?: string;
  duration?: number;
  durationFormatted?: string;
  url: string;
  directMediaUrl?: string;
  directGifUrl?: string | null;
  gifSource?: 'external' | 'twitter_native' | null;
  qualityUrls?: Record<string, string>;
  isGif?: boolean;
  isSensitive?: boolean;
  qualities: QualityOption[];
}

export interface FacebookSession {
  active: boolean;
  cUser?: string;
  userLabel?: string;
  hasExtraCookies?: boolean;
}

export interface FacebookMediaItem {
  id: string;
  index: number;
  type: 'video' | 'image';
  url: string;
  sdUrl?: string;
  thumbnail?: string;
  title?: string;
  durationFormatted?: string;
  width?: number;
  height?: number;
}

export interface FacebookInfo {
  platform: 'facebook';
  type?: 'video' | 'story';
  mediaType?: 'video' | 'image';
  id: string;
  title: string;
  uploader: string;
  thumbnail?: string;
  duration?: number;
  durationFormatted?: string;
  url: string;
  directMediaUrl?: string;
  qualityUrls?: Record<string, string>;
  qualities: QualityOption[];
  stories?: FacebookMediaItem[];
}

export interface GenericWebInfo {
  platform: 'generic';
  id: string;
  title: string;
  uploader: string;
  domain: string;
  thumbnail?: string;
  duration?: number;
  durationFormatted?: string;
  url: string;
  directMediaUrl?: string;
  isAdult?: boolean;
  qualities: QualityOption[];
}

export interface InstagramMediaItem {
  id?: string;
  index?: number;
  type: 'video' | 'image';
  url: string;
  thumbnail?: string;
  title?: string;
  caption?: string;
  durationFormatted?: string;
  label?: string;
  width?: number;
  height?: number;
}

export interface InstagramSession {
  active: boolean;
  username?: string;
  fullName?: string;
  profilePic?: string;
  loginMethod?: string;
}

export interface InstagramInfo {
  platform: 'instagram';
  type: string;
  title?: string;
  username?: string;
  fullName?: string;
  bio?: string;
  followers?: string;
  following?: string;
  postsCount?: string;
  isVerified?: boolean;
  isPrivate?: boolean;
  thumbnail?: string;
  profilePicHd?: string;
  profilePicsGallery?: InstagramMediaItem[];
  media?: InstagramMediaItem[];
  posts?: InstagramMediaItem[];
  reels?: InstagramMediaItem[];
  stories?: InstagramMediaItem[];
  highlights?: Array<{ id: string; title: string; cover: string; mediaCount: number }>;
  url?: string;
  authStatus?: {
    hasSession: boolean;
    user: string | null;
    profilePic: string | null;
    storiesUnlocked?: boolean;
    highlightsUnlocked?: boolean;
  };
}

export interface SuggestionItem {
  id: string;
  timestamp: string;
  name: string;
  contact?: string;
  message: string;
}

export interface UpdateCheckResult {
  configured: boolean;
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  releasedAt?: string | null;
  mandatory: boolean;
  notes: string[];
  downloadUrl?: string | null;
  sha256?: string | null;
  sizeMb?: number | null;
  releasePageUrl?: string | null;
  isPortable: boolean;
}

export interface UpdateProgressEvent {
  stage: 'downloading' | 'verifying' | 'installing';
  percent: number;
  downloadedMb?: number;
  totalMb?: number;
  message: string;
}
