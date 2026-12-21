import { invoke } from '@tauri-apps/api/core';
import type {
  AppConfig,
  AudioFormat,
  FacebookSession,
  HistoryItem,
  InstagramSession,
  PlatformKey,
  SpotifyTrack,
  SuggestionItem,
  TwitterSession,
  UpdateCheckResult
} from '../types/media';

export const api = {
  getInitialState() {
    return invoke<{
      appVersion?: string;
      isPortable?: boolean;
      githubIssuesUrl?: string | null;
      history: HistoryItem[];
      config: AppConfig;
    }>('get_initial_state');
  },

  checkForUpdates() {
    return invoke<UpdateCheckResult>('check_for_updates_cmd');
  },

  updateYtDlp() {
    return invoke<{
      updated: boolean;
      previousVersion: string;
      newVersion: string;
      message: string;
    }>('update_ytdlp_cmd');
  },

  downloadAndInstallUpdate(payload: {
    downloadUrl: string;
    sha256: string;
    latestVersion: string;
  }) {
    return invoke<{ success: boolean }>('download_and_install_update_cmd', {
      downloadUrl: payload.downloadUrl,
      sha256: payload.sha256,
      latestVersion: payload.latestVersion
    });
  },

  openTrustedReleaseUrl(url: string) {
    return invoke<{ success: boolean }>('open_trusted_release_url', { url });
  },

  inspect<T>(url: string, service?: string): Promise<T> {
    return invoke<T>('inspect_media', { url, service: service ?? null });
  },

  inspectGeneric<T>(url: string): Promise<T> {
    return invoke<T>('inspect_media', { url, service: 'generic' });
  },

  downloadYouTube(payload: {
    url: string;
    mode: 'video' | 'audio';
    quality: string;
    audioFormat: AudioFormat;
    title: string;
    thumbnail?: string;
  }) {
    return invoke<{ success: boolean; message: string; jobId?: string }>('download_youtube', { req: payload });
  },

  downloadTikTok(payload: {
    url: string;
    mode: 'video' | 'audio';
    quality: string;
    audioFormat: AudioFormat;
    title: string;
    thumbnail?: string;
    directMediaUrl?: string;
  }) {
    return invoke<{ success: boolean; message: string; jobId?: string }>('download_tiktok_cmd', { req: payload });
  },

  downloadSpotify(payload: {
    track?: SpotifyTrack;
    tracks?: SpotifyTrack[];
    audioFormat: AudioFormat;
  }) {
    return invoke<{ success: boolean; message: string }>('download_spotify', { req: payload });
  },

  downloadTwitter(payload: {
    url: string;
    mode: 'video' | 'audio' | 'gif';
    quality: string;
    audioFormat: AudioFormat;
    asGif?: boolean;
    title: string;
    thumbnail?: string;
    directMediaUrl?: string;
    qualityUrls?: Record<string, string>;
  }) {
    return invoke<{ success: boolean; message: string; jobId?: string }>('download_twitter_cmd', { req: payload });
  },

  createShareableTwitterGif(mediaUrl: string, title?: string) {
    return invoke<{ success: boolean; gifUrl: string }>('create_shareable_twitter_gif_cmd', {
      mediaUrl,
      title: title ?? null
    });
  },

  getXAuthStatus() {
    return invoke<TwitterSession>('x_auth_status');
  },

  saveXCookie(authToken: string, ct0: string, rawCookie?: string) {
    return invoke<{ success: boolean; session: TwitterSession }>('x_auth_cookie', {
      authToken,
      ct0,
      rawCookie: rawCookie ?? null
    });
  },

  logoutX() {
    return invoke<{ success: boolean }>('x_auth_logout');
  },

  downloadFacebook(payload: {
    url: string;
    directMediaUrl?: string;
    mediaType?: 'video' | 'image';
    mode: 'video' | 'audio' | 'image';
    quality: string;
    audioFormat: AudioFormat;
    title: string;
    thumbnail?: string;
  }) {
    return invoke<{ success: boolean; message: string; jobId?: string }>('download_facebook', { req: payload });
  },

  getFbAuthStatus() {
    return invoke<FacebookSession>('fb_auth_status');
  },

  saveFbCookie(cUser: string, xs: string, rawCookie?: string) {
    return invoke<{ success: boolean; session: FacebookSession }>('fb_auth_cookie', {
      cUser,
      xs,
      rawCookie: rawCookie ?? null
    });
  },

  logoutFb() {
    return invoke<{ success: boolean }>('fb_auth_logout');
  },

  downloadInstagram(payload: Record<string, unknown>) {
    return invoke<{ success: boolean; message: string }>('download_instagram_cmd', { req: payload });
  },

  downloadGeneric(payload: {
    url: string;
    mode: 'video' | 'audio';
    quality: string;
    audioFormat: AudioFormat;
    title: string;
    thumbnail?: string;
    directMediaUrl?: string;
  }) {
    return invoke<{ success: boolean; message: string; jobId?: string }>('download_generic', { req: payload });
  },

  /**
   * Transfiere video local como ArrayBuffer binario crudo o usa ruta local directa (0 copias RAM si viene de Alune/Descargas/Drop).
   */
  async convertVideoToGif(formData: FormData) {
    const file = formData.get('videoFile') as File | null;
    const localFilePath = String(formData.get('localFilePath') || '').trim();
    const videoUrl = String(formData.get('videoUrl') || '').trim();
    const quality = String(formData.get('quality') || 'medium');
    const startTime = String(formData.get('startTime') || '00:00:00');
    const duration = String(formData.get('duration') || '10');

    const headers: Record<string, string> = {
      'x-quality': encodeURIComponent(quality),
      'x-start-time': encodeURIComponent(startTime),
      'x-duration': encodeURIComponent(duration)
    };
    if (localFilePath) headers['x-local-file-path'] = encodeURIComponent(localFilePath);
    if (videoUrl) headers['x-video-url'] = encodeURIComponent(videoUrl);

    let body: ArrayBuffer | Uint8Array = new Uint8Array(0);
    if (!localFilePath && file && file.size > 0) {
      headers['x-file-name'] = encodeURIComponent(file.name);
      body = await file.arrayBuffer();
    }

    return invoke<{ success: boolean; message: string; jobId?: string }>('convert_video_to_gif_cmd', body, { headers });
  },

  cancelJob(jobId: string) {
    return invoke<{ success: boolean }>('cancel_job', { jobId });
  },

  clearHistory() {
    return invoke<{ success: boolean }>('clear_history');
  },

  deleteHistoryItem(id: string) {
    return invoke<{ success: boolean }>('delete_history_item', { id });
  },

  updateConfig(payload: Partial<AppConfig>) {
    return invoke<{ success: boolean; config: AppConfig }>('update_config', {
      downloadDir: payload.downloadDir ?? null,
      maxConcurrent: payload.maxConcurrent ?? null
    });
  },

  updatePlatformDir(platform: PlatformKey, dir: string | null) {
    return invoke<{ success: boolean; config: AppConfig }>('update_platform_dir_cmd', {
      platform,
      dir
    });
  },

  pickFolder(initialDir?: string) {
    return invoke<{ success: boolean; selected: string | null }>('pick_folder_cmd', {
      initialDir: initialDir ?? null
    });
  },

  pickVideoFile() {
    return invoke<{ success: boolean; selected: string | null }>('pick_video_file_cmd');
  },

  authorizeDroppedMedia(paths: string[]) {
    return invoke<{ success: boolean; paths: string[]; rejected: number }>('authorize_dropped_media_cmd', {
      paths
    });
  },

  aluneProbeVideo(filePath: string) {
    return invoke<import('../types/media').AluneVideoMeta>('alune_probe_video_cmd', { filePath });
  },

  aluneExport(payload: {
    inputPath: string;
    title?: string;
    operation: import('../types/media').AluneOperation;
    videoFormat: import('../types/media').AluneVideoFormat;
    audioFormat: AudioFormat;
    quality: import('../types/media').AluneQualityPreset;
    fps: import('../types/media').AluneFpsOption;
    startSec: number;
    endSec: number;
  }) {
    return invoke<{ success: boolean; message: string; jobId?: string }>('alune_export_cmd', {
      req: payload
    });
  },

  openFolder(folderPath?: string) {
    return invoke<{ success: boolean; message?: string }>('open_folder', { path: folderPath ?? null });
  },

  openFile(filePath: string) {
    return invoke<{ success: boolean; message?: string }>('open_file', { filePath });
  },

  startFileDrag(filePath: string) {
    return invoke<{ success: boolean; dropped: boolean }>('start_file_drag', { filePath });
  },

  saveRemoteImage(
    url: string,
    fileName: string,
    platform?: PlatformKey,
    fallbackUrl?: string
  ) {
    return invoke<{ success: boolean; filePath: string }>('save_remote_image', {
      url,
      fileName,
      platform: platform ?? null,
      fallbackUrl: fallbackUrl ?? null
    });
  },

  getIgAuthStatus() {
    return invoke<InstagramSession>('ig_auth_status');
  },

  saveIgCookie(sessionId: string, username?: string) {
    return invoke<Record<string, unknown>>('ig_auth_cookie', {
      sessionId,
      username: username ?? null
    });
  },

  logoutIg() {
    return invoke<{ success: boolean }>('ig_auth_logout');
  },

  getInstagramHighlightItems(highlightId: string) {
    return invoke<{
      success: boolean;
      highlightId: string;
      count: number;
      items: import('../types/media').InstagramMediaItem[];
    }>('get_instagram_highlight_items_cmd', { highlightId });
  },

  submitSuggestion(payload: { name: string; contact: string; message: string }) {
    return invoke<{ success: boolean; message: string }>('submit_suggestion', payload);
  },

  getSuggestions(adminKey: string) {
    return invoke<{ success: boolean; count: number; suggestions: SuggestionItem[] }>('get_suggestions', {
      adminKey
    });
  }
};

export function streamUrl(filePath: string) {
  return `http://media.localhost/stream?path=${encodeURIComponent(filePath)}`;
}

export function formatApiError(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err.trim()) return err;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
