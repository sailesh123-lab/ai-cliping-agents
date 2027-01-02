import { lookup as dnsLookup } from 'dns/promises';
import net from 'net';
import path from 'path';
import { extractYouTubeVideoId, inspectYouTubeUrlMetadata, isValidYouTubeUrl } from './youtube.ts';

export type DetectedPlatform =
  | 'youtube'
  | 'direct_video'
  | 'vimeo'
  | 'tiktok'
  | 'instagram'
  | 'netflix'
  | 'unknown';

export type UrlAccessMode =
  | 'direct_authorized_media'
  | 'platform_metadata_only'
  | 'blocked_private_network'
  | 'invalid_url';

export interface AnalyzedVideoUrl {
  originalUrl: string;
  normalizedUrl: string;
  platform: DetectedPlatform;
  videoId: string | null;
  isDirectVideoFile: boolean;
  canDownloadDirectly: boolean;
  accessMode: UrlAccessMode;
  permissionRequired: boolean;
  title: string;
  creator: string;
  thumbnailUrl: string;
  durationSec: number | null;
  contentType: string | null;
  contentLengthBytes: number | null;
  message: string;
  suggestedAction: 'auto_process' | 'youtube_authorized_analysis' | 'upload_mp4';
}

const DIRECT_VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v', '.avi']);
const VIDEO_CONTENT_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'video/x-msvideo',
  'application/octet-stream',
];

function isPrivateIp(ip: string): boolean {
  const fam = net.isIP(ip);
  if (fam === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (fam === 6) {
    const n = ip.toLowerCase();
    return (
      n === '::1' ||
      n === '::' ||
      n.startsWith('fc') ||
      n.startsWith('fd') ||
      n.startsWith('fe80') ||
      n.startsWith('::ffff:127.') ||
      n.startsWith('::ffff:10.') ||
      n.startsWith('::ffff:169.254.') ||
      n.startsWith('::ffff:192.168.')
    );
  }
  return true;
}

export function detectVideoPlatform(parsed: URL): { platform: DetectedPlatform; videoId: string | null } {
  const host = parsed.hostname.toLowerCase();
  const full = parsed.toString();

  if (isValidYouTubeUrl(full)) {
    return { platform: 'youtube', videoId: extractYouTubeVideoId(full) || null };
  }
  if (host.includes('vimeo.com')) {
    const m = parsed.pathname.match(/\/(\d{6,12})/);
    return { platform: 'vimeo', videoId: m ? m[1] : null };
  }
  if (host.includes('tiktok.com')) {
    const m = parsed.pathname.match(/\/video\/(\d+)/);
    return { platform: 'tiktok', videoId: m ? m[1] : null };
  }
  if (host.includes('instagram.com')) {
    const m = parsed.pathname.match(/\/(reel|reels|p|tv)\/([A-Za-z0-9_-]+)/);
    return { platform: 'instagram', videoId: m ? m[2] : null };
  }
  if (host.includes('netflix.com')) {
    const m = parsed.pathname.match(/\/watch\/(\d+)/);
    return { platform: 'netflix', videoId: m ? m[1] : null };
  }

  const ext = path.extname(parsed.pathname).toLowerCase();
  if (DIRECT_VIDEO_EXTS.has(ext)) {
    return { platform: 'direct_video', videoId: null };
  }

  return { platform: 'unknown', videoId: null };
}

async function isHostSafePublic(host: string): Promise<boolean> {
  const lower = host.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.internal')) return false;
  if (net.isIP(lower)) return !isPrivateIp(lower);
  const recs = await dnsLookup(lower, { all: true }).catch(() => []);
  if (recs.length === 0) return false;
  return recs.every((r) => !isPrivateIp(r.address));
}

async function probeDirectVideoHeaders(url: URL): Promise<{
  ok: boolean;
  status: number;
  contentType: string | null;
  contentLength: number | null;
  finalUrl: string;
}> {
  let current = url;
  for (let hop = 0; hop <= 3; hop++) {
    const safe = await isHostSafePublic(current.hostname);
    if (!safe) {
      return { ok: false, status: 403, contentType: null, contentLength: null, finalUrl: current.toString() };
    }
    try {
      const res = await fetch(current.toString(), {
        method: 'HEAD',
        redirect: 'manual',
        headers: { 'User-Agent': 'AIClipStudio-UrlAnalyzer/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) break;
        current = new URL(loc, current);
        continue;
      }
      const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() || null;
      const lenRaw = Number(res.headers.get('content-length') || 0);
      return {
        ok: res.ok,
        status: res.status,
        contentType: ct,
        contentLength: lenRaw > 0 ? lenRaw : null,
        finalUrl: current.toString(),
      };
    } catch {
      // Some CDNs block HEAD; caller may still try GET safely
      return { ok: false, status: 0, contentType: null, contentLength: null, finalUrl: current.toString() };
    }
  }
  return { ok: false, status: 0, contentType: null, contentLength: null, finalUrl: current.toString() };
}

/**
 * Validates and inspects a user-provided video URL without bypassing DRM,
 * access controls, or platform terms. Direct MP4/MOV/WebM/MKV URLs are marked
 * ready for automated full-video processing; platform page URLs return authorized
 * metadata & honest next-step guidance.
 */
export async function analyzeVideoUrl(rawUrl: string): Promise<AnalyzedVideoUrl> {
  const originalUrl = String(rawUrl || '').trim();
  const base: AnalyzedVideoUrl = {
    originalUrl,
    normalizedUrl: originalUrl,
    platform: 'unknown',
    videoId: null,
    isDirectVideoFile: false,
    canDownloadDirectly: false,
    accessMode: 'invalid_url',
    permissionRequired: true,
    title: '',
    creator: '',
    thumbnailUrl: '',
    durationSec: null,
    contentType: null,
    contentLengthBytes: null,
    message: 'Enter a valid public https:// video URL.',
    suggestedAction: 'upload_mp4',
  };

  if (!originalUrl) return base;

  // Support bare YouTube @handle input
  if (originalUrl.startsWith('@') && originalUrl.length > 2 && !/\s/.test(originalUrl)) {
    return {
      ...base,
      normalizedUrl: `https://www.youtube.com/${originalUrl}`,
      platform: 'youtube',
      accessMode: 'platform_metadata_only',
      title: originalUrl,
      message:
        'YouTube channel handles support authorized video discovery and hook analysis. To render vertical MP4 clips, upload your authorized MP4 file or paste a direct MP4 URL.',
      suggestedAction: 'youtube_authorized_analysis',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(originalUrl);
  } catch {
    return { ...base, message: 'Invalid URL format. Include https:// at the start of the link.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ...base, message: 'Only http:// and https:// URLs are supported.' };
  }

  base.normalizedUrl = parsed.toString();
  const { platform, videoId } = detectVideoPlatform(parsed);
  base.platform = platform;
  base.videoId = videoId;

  // Platform page URLs (authorized metadata only — never scrape or bypass DRM/ToS)
  if (platform === 'youtube') {
    let title = 'YouTube Video';
    let creator = 'YouTube Creator';
    let thumbnailUrl = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
    try {
      const meta = await inspectYouTubeUrlMetadata(parsed.toString());
      title = meta.title || title;
      creator = meta.channelName || creator;
      thumbnailUrl = meta.thumbnailUrl || thumbnailUrl;
    } catch {
      // Channel/playlist URL or metadata unavailable — still return clear platform info
    }
    return {
      ...base,
      accessMode: 'platform_metadata_only',
      canDownloadDirectly: false,
      title,
      creator,
      thumbnailUrl,
      message:
        'YouTube URLs cannot be downloaded directly as MP4 files due to platform terms. Authorized metadata and hook analysis are available now — upload your authorized MP4 file or provide a direct MP4 URL to render playable vertical clips.',
      suggestedAction: 'youtube_authorized_analysis',
    };
  }

  if (platform === 'vimeo' || platform === 'tiktok' || platform === 'instagram' || platform === 'netflix') {
    return {
      ...base,
      accessMode: 'platform_metadata_only',
      canDownloadDirectly: false,
      title: `${platform[0].toUpperCase()}${platform.slice(1)} Video`,
      message: `${platform[0].toUpperCase()}${platform.slice(1)} page URLs cannot be downloaded directly due to platform access restrictions. Upload your authorized MP4/MOV file or paste a direct public MP4 URL instead.`,
      suggestedAction: 'upload_mp4',
    };
  }

  // Block private / loopback / metadata targets before making any outbound HEAD request
  const safe = await isHostSafePublic(parsed.hostname);
  if (!safe) {
    return {
      ...base,
      accessMode: 'blocked_private_network',
      message: 'Private, loopback, or unresolvable network addresses are blocked for security.',
      suggestedAction: 'upload_mp4',
    };
  }

  const ext = path.extname(parsed.pathname).toLowerCase();
  const hasVideoExt = DIRECT_VIDEO_EXTS.has(ext);
  const head = await probeDirectVideoHeaders(parsed);
  const isVideoMime = Boolean(
    head.contentType && VIDEO_CONTENT_TYPES.some((m) => head.contentType!.startsWith(m))
  );

  if (hasVideoExt || isVideoMime) {
    const filename = path.basename(parsed.pathname) || 'remote_video.mp4';
    const title = path.basename(filename, path.extname(filename)).replace(/[_-]+/g, ' ').trim() || 'Authorized Video';
    return {
      ...base,
      normalizedUrl: head.finalUrl || parsed.toString(),
      platform: 'direct_video',
      isDirectVideoFile: true,
      canDownloadDirectly: head.status === 0 || head.ok,
      accessMode: 'direct_authorized_media',
      permissionRequired: false,
      title,
      creator: parsed.hostname,
      contentType: head.contentType,
      contentLengthBytes: head.contentLength,
      message:
        head.ok || head.status === 0
          ? 'Direct video URL validated. Ready for automated full-video transcription, moment ranking & 9:16 MP4 clip generation.'
          : `Remote video host returned HTTP ${head.status}. Verify the link is publicly accessible or upload the MP4 directly.`,
      suggestedAction: head.ok || head.status === 0 ? 'auto_process' : 'upload_mp4',
    };
  }

  return {
    ...base,
    contentType: head.contentType,
    accessMode: 'platform_metadata_only',
    canDownloadDirectly: false,
    message:
      'This URL does not appear to be a direct video file (MP4/MOV/WebM/MKV). Upload your authorized MP4 file or provide a direct video file URL.',
    suggestedAction: 'upload_mp4',
  };
}
