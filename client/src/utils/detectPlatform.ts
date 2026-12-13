import type { TabId } from '../types/media';

export interface DetectedPlatform {
  tab: TabId;
  label: string;
}

const DEDICATED_TABS = new Set<TabId>([
  'youtube',
  'tiktok',
  'spotify',
  'twitter',
  'facebook',
  'instagram'
]);

/**
 * Detecta la plataforma real de una URL pegada para sugerir el cambio automático de pestaña.
 */
export function detectPlatformFromUrl(raw: string): DetectedPlatform | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;

  let host = '';
  try {
    host = new URL(trimmed).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }

  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtube-nocookie.com'
  ) {
    return { tab: 'youtube', label: 'YouTube 4K' };
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    return { tab: 'tiktok', label: 'TikTok HD' };
  }
  if (host === 'spotify.com' || host.endsWith('.spotify.com')) {
    return { tab: 'spotify', label: 'Spotify Hi-Fi' };
  }
  if (
    host === 'x.com' ||
    host === 'twitter.com' ||
    host.endsWith('.twitter.com') ||
    host === 't.co' ||
    host === 'fxtwitter.com' ||
    host === 'vxtwitter.com' ||
    host === 'fixupx.com'
  ) {
    return { tab: 'twitter', label: 'X (Twitter)' };
  }
  if (
    host === 'facebook.com' ||
    host.endsWith('.facebook.com') ||
    host === 'fb.watch' ||
    host === 'fb.com'
  ) {
    return { tab: 'facebook', label: 'Facebook' };
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    return { tab: 'instagram', label: 'Instagram' };
  }

  return null;
}

export function isDedicatedPlatformTab(tab?: TabId): boolean {
  return Boolean(tab && DEDICATED_TABS.has(tab));
}
