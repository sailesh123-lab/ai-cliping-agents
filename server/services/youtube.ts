import { ENV } from '../config/env.ts';
import type { DiscoveredVideo, GamingChannel } from '../../src/types.ts';
import { newId } from '../config/store.ts';

export function extractYouTubeVideoId(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr.trim());
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && id.length >= 6 ? id : null;
    }
    if (host.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const idx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live');
      if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidYouTubeUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr.trim());
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      (host === 'youtube.com' ||
        host === 'www.youtube.com' ||
        host === 'm.youtube.com' ||
        host === 'youtu.be')
    );
  } catch {
    return false;
  }
}

function parseIsoDuration(iso: string): string {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return '';
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  if (h > 0) return `${h}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

export async function searchYouTubeGaming(params: {
  query: string;
  order?: 'relevance' | 'date' | 'viewCount';
  maxResults?: number;
  language?: string;
  gamingCategory?: boolean;
}): Promise<{ videos: DiscoveredVideo[]; channels: GamingChannel[] }> {
  const apiKey = (process.env.YOUTUBE_API_KEY || ENV.YOUTUBE_API_KEY).trim();
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not configured on the server.');
  }

  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('q', params.query);
  searchUrl.searchParams.set('order', params.order || 'relevance');
  searchUrl.searchParams.set('maxResults', String(Math.min(25, Math.max(1, params.maxResults || 8))));
  if (params.gamingCategory !== false) {
    searchUrl.searchParams.set('videoCategoryId', '20');
  }
  if (params.language && params.language !== 'auto') {
    const langCode =
      params.language === 'hindi' || params.language === 'hinglish' ? 'hi' : 'en';
    searchUrl.searchParams.set('relevanceLanguage', langCode);
  }
  searchUrl.searchParams.set('key', apiKey);

  const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(15000) });
  if (!searchRes.ok) {
    const errText = await searchRes.text().catch(() => '');
    throw new Error(`YouTube Data API failed (${searchRes.status}): ${errText.slice(0, 240)}`);
  }

  const searchData = (await searchRes.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        channelId?: string;
        description?: string;
        publishedAt?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  };

  const items = (searchData.items ?? []).filter((i) => i.id?.videoId);
  const videoIds = items.map((i) => i.id!.videoId!).join(',');

  const statsMap = new Map<string, { viewCount?: number; likeCount?: number; durationText?: string }>();
  if (videoIds) {
    const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    detailsUrl.searchParams.set('part', 'statistics,contentDetails');
    detailsUrl.searchParams.set('id', videoIds);
    detailsUrl.searchParams.set('key', apiKey);

    const detailRes = await fetch(detailsUrl, { signal: AbortSignal.timeout(15000) });
    if (detailRes.ok) {
      const detailJson = (await detailRes.json()) as {
        items?: Array<{
          id: string;
          statistics?: { viewCount?: string; likeCount?: string };
          contentDetails?: { duration?: string };
        }>;
      };
      for (const row of detailJson.items ?? []) {
        statsMap.set(row.id, {
          viewCount: row.statistics?.viewCount ? Number(row.statistics.viewCount) : undefined,
          likeCount: row.statistics?.likeCount ? Number(row.statistics.likeCount) : undefined,
          durationText: row.contentDetails?.duration
            ? parseIsoDuration(row.contentDetails.duration)
            : '',
        });
      }
    }
  }

  const now = new Date().toISOString();
  const channelSeen = new Set<string>();
  const channels: GamingChannel[] = [];
  const videos: DiscoveredVideo[] = [];

  for (const item of items) {
    const vidId = item.id!.videoId!;
    const sn = item.snippet ?? {};
    const stats = statsMap.get(vidId) ?? {};
    const channelId = sn.channelId || '';

    videos.push({
      id: newId('ytv'),
      videoId: vidId,
      youtubeUrl: `https://www.youtube.com/watch?v=${vidId}`,
      title: sn.title || 'YouTube Gaming Video',
      channelName: sn.channelTitle || 'Gaming Channel',
      channelId,
      thumbnailUrl:
        sn.thumbnails?.high?.url ||
        sn.thumbnails?.medium?.url ||
        `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
      description: sn.description || '',
      publishedAt: (sn.publishedAt || '').slice(0, 10),
      viewCount: stats.viewCount,
      likeCount: stats.likeCount,
      durationText: stats.durationText || '',
      language: params.language || 'auto',
      category: 'Gaming (20)',
      discoverySource: 'youtube_api',
      permissionStatus: 'permission_required',
      inLibrary: false,
      notes: '',
      createdAt: now,
    });

    if (channelId && !channelSeen.has(channelId)) {
      channelSeen.add(channelId);
      channels.push({
        id: newId('ch'),
        channelId,
        channelTitle: sn.channelTitle || 'Gaming Channel',
        channelUrl: `https://www.youtube.com/channel/${channelId}`,
        language: params.language || 'auto',
        gameFocus: params.query,
        source: 'youtube_api',
        notes: '',
        createdAt: now,
      });
    }
  }

  return { videos, channels };
}

export async function inspectYouTubeUrlMetadata(urlStr: string): Promise<{
  videoId: string;
  youtubeUrl: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  description: string;
}> {
  if (!isValidYouTubeUrl(urlStr)) {
    throw new Error('Invalid YouTube URL. Please provide a valid youtube.com or youtu.be link.');
  }
  const videoId = extractYouTubeVideoId(urlStr) || '';
  let title = '';
  let channelName = '';
  let thumbnailUrl = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
  let description = '';

  try {
    const oembed = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(urlStr)}&format=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (oembed.ok) {
      const json = (await oembed.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      title = json.title || '';
      channelName = json.author_name || '';
      if (json.thumbnail_url) thumbnailUrl = json.thumbnail_url;
    }
  } catch {
    // Non-fatal oEmbed lookup error
  }

  // Enrich with YouTube Data API videos.list if configured
  const apiKey = (process.env.YOUTUBE_API_KEY || ENV.YOUTUBE_API_KEY).trim();
  if (apiKey && videoId) {
    try {
      const detail = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}&key=${apiKey}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (detail.ok) {
        const dJson = (await detail.json()) as {
          items?: Array<{ snippet?: { title?: string; channelTitle?: string; description?: string } }>;
        };
        const sn = dJson.items?.[0]?.snippet;
        if (sn) {
          title = sn.title || title;
          channelName = sn.channelTitle || channelName;
          description = (sn.description || '').slice(0, 400);
        }
      }
    } catch {
      // Non-fatal
    }
  }

  return {
    videoId,
    youtubeUrl: urlStr.trim(),
    title: title || `YouTube Video (${videoId || 'reference'})`,
    channelName: channelName || 'YouTube Creator',
    thumbnailUrl,
    description,
  };
}

export type YouTubeUrlKind = 'video' | 'channel' | 'playlist' | 'invalid';

export interface ParsedYouTubeUrl {
  kind: YouTubeUrlKind;
  originalUrl: string;
  videoId?: string;
  channelId?: string;
  handle?: string;
  customSlug?: string;
  playlistId?: string;
}

export interface ChannelDiscoveryResult {
  sourceType: 'channel' | 'playlist' | 'video';
  discoveryMethod: 'youtube_api_v3' | 'youtube_public_rss' | 'youtube_oembed';
  channel: GamingChannel | null;
  playlistTitle?: string;
  videos: Array<DiscoveredVideo & { durationSec?: number; eligible: boolean; unavailableReason?: string }>;
  skippedCount: number;
  warnings: string[];
}

export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { kind: 'invalid', originalUrl: trimmed };

  // Support bare @handle input cleanly (e.g. "@MrBeast")
  if (/^@[a-zA-Z0-9._-]{3,40}$/.test(trimmed)) {
    return {
      kind: 'channel',
      originalUrl: `https://www.youtube.com/${trimmed}`,
      handle: trimmed,
    };
  }

  let parsed: URL;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProto);
  } catch {
    return { kind: 'invalid', originalUrl: trimmed };
  }

  const host = parsed.hostname.toLowerCase();
  const isYtHost =
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be';
  if (!isYtHost || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
    return { kind: 'invalid', originalUrl: trimmed };
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  const videoId = extractYouTubeVideoId(parsed.toString()) || undefined;
  const playlistId = parsed.searchParams.get('list') || undefined;

  // Explicit single video (unless URL is /playlist?list=...)
  if (videoId && parts[0] !== 'playlist') {
    return {
      kind: 'video',
      originalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      videoId,
      playlistId,
    };
  }

  // Playlist URL
  if (playlistId && (parts[0] === 'playlist' || !parts.length)) {
    return {
      kind: 'playlist',
      originalUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
      playlistId,
    };
  }

  // Channel ID: /channel/UC...
  if (parts[0] === 'channel' && parts[1] && /^UC[a-zA-Z0-9_-]{20,28}$/.test(parts[1])) {
    return {
      kind: 'channel',
      originalUrl: `https://www.youtube.com/channel/${parts[1]}`,
      channelId: parts[1],
    };
  }

  // Handle: /@handle (and optional /videos, /shorts, /streams)
  if (parts[0] && parts[0].startsWith('@') && parts[0].length >= 3) {
    const cleanHandle = parts[0].replace(/[^@a-zA-Z0-9._-]/g, '');
    return {
      kind: 'channel',
      originalUrl: `https://www.youtube.com/${cleanHandle}`,
      handle: cleanHandle,
    };
  }

  // Legacy /c/name or /user/name
  if ((parts[0] === 'c' || parts[0] === 'user') && parts[1]) {
    return {
      kind: 'channel',
      originalUrl: `https://www.youtube.com/${parts[0]}/${parts[1]}`,
      customSlug: parts[1],
    };
  }

  // Bare channel slug e.g. youtube.com/mkbhd
  if (parts.length === 1 && !['watch', 'results', 'feed', 'shorts', 'playlist', 'gaming'].includes(parts[0])) {
    return {
      kind: 'channel',
      originalUrl: `https://www.youtube.com/@${parts[0]}`,
      customSlug: parts[0],
    };
  }

  return { kind: 'invalid', originalUrl: trimmed };
}

function parseIsoDurationToSecInternal(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function formatSecondsText(totalSec: number): string {
  if (!totalSec || totalSec <= 0) return '';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function resolveChannelIdViaPublicPage(parsed: ParsedYouTubeUrl): Promise<{
  channelId: string;
  channelTitle?: string;
} | null> {
  if (parsed.channelId) return { channelId: parsed.channelId };
  const target = parsed.originalUrl;
  // Strictly allow https://www.youtube.com to prevent SSRF
  if (!/^https:\/\/www\.youtube\.com\//i.test(target)) return null;

  try {
    const res = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const idMatch =
      html.match(/"externalId":"(UC[a-zA-Z0-9_-]{22})"/) ||
      html.match(/<meta\s+itemprop="identifier"\s+content="(UC[a-zA-Z0-9_-]{22})"/) ||
      html.match(/channel_id=(UC[a-zA-Z0-9_-]{22})/);
    if (!idMatch?.[1]) return null;
    const titleMatch =
      html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/) ||
      html.match(/<title>([^<]+)<\/title>/);
    const channelTitle = titleMatch?.[1]
      ? decodeXmlEntities(titleMatch[1].replace(/\s*-\s*YouTube\s*$/i, '').trim())
      : undefined;
    return { channelId: idMatch[1], channelTitle };
  } catch {
    return null;
  }
}

async function fetchVideosFromPublicRss(params: {
  channelId?: string;
  playlistId?: string;
  maxResults: number;
  fallbackTitle?: string;
}): Promise<{
  channelTitle: string;
  channelId: string;
  videos: Array<DiscoveredVideo & { durationSec?: number; eligible: boolean; unavailableReason?: string }>;
}> {
  const rssUrl = params.playlistId
    ? `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(params.playlistId)}`
    : `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(params.channelId || '')}`;

  const res = await fetch(rssUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`YouTube public feed returned HTTP ${res.status}. The channel or playlist may be private or unavailable.`);
  }
  const xml = await res.text();
  const feedTitleMatch = xml.match(/<feed[\s\S]*?<title>([^<]+)<\/title>/);
  const channelTitle = feedTitleMatch?.[1]
    ? decodeXmlEntities(feedTitleMatch[1].trim())
    : params.fallbackTitle || 'YouTube Channel';

  const entryBlocks = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const now = new Date().toISOString();
  const videos: Array<DiscoveredVideo & { durationSec?: number; eligible: boolean; unavailableReason?: string }> = [];

  for (const block of entryBlocks.slice(0, params.maxResults)) {
    const vidMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const vidId = vidMatch?.[1]?.trim();
    if (!vidId) continue;

    const chIdMatch = block.match(/<yt:channelId>([^<]+)<\/yt:channelId>/);
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const descMatch = block.match(/<media:description>([\s\S]*?)<\/media:description>/);
    const pubMatch = block.match(/<published>([^<]+)<\/published>/);
    const authorMatch = block.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/);
    const thumbMatch = block.match(/<media:thumbnail[^>]*url="([^"]+)"/);

    const resolvedChId = chIdMatch?.[1]?.trim() || params.channelId || '';
    videos.push({
      id: newId('ytv'),
      videoId: vidId,
      youtubeUrl: `https://www.youtube.com/watch?v=${vidId}`,
      title: titleMatch?.[1] ? decodeXmlEntities(titleMatch[1].trim()) : `Video ${vidId}`,
      channelName: authorMatch?.[1] ? decodeXmlEntities(authorMatch[1].trim()) : channelTitle,
      channelId: resolvedChId,
      thumbnailUrl: thumbMatch?.[1] || `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
      description: descMatch?.[1] ? decodeXmlEntities(descMatch[1].trim()).slice(0, 1200) : '',
      publishedAt: (pubMatch?.[1] || '').slice(0, 10),
      durationText: '',
      language: 'auto',
      category: 'YouTube',
      discoverySource: 'youtube_api',
      permissionStatus: 'permission_required',
      inLibrary: false,
      notes: '',
      createdAt: now,
      eligible: true,
    });
  }

  return {
    channelTitle,
    channelId: params.channelId || videos[0]?.channelId || '',
    videos,
  };
}

export async function discoverChannelOrPlaylistVideos(
  rawUrl: string,
  maxResults = 15
): Promise<ChannelDiscoveryResult> {
  const parsed = parseYouTubeUrl(rawUrl);
  if (parsed.kind === 'invalid') {
    throw new Error(
      'Invalid YouTube URL. Paste a public channel URL (e.g. youtube.com/@handle or youtube.com/channel/UC...), video URL, or playlist URL.'
    );
  }

  const limit = Math.min(25, Math.max(1, maxResults));
  const warnings: string[] = [];
  const apiKey = (process.env.YOUTUBE_API_KEY || ENV.YOUTUBE_API_KEY).trim();
  const now = new Date().toISOString();

  // Single video URL
  if (parsed.kind === 'video' && parsed.videoId) {
    const meta = await inspectYouTubeUrlMetadata(parsed.originalUrl);
    let durationSec: number | undefined;
    let durationText = '';
    let publishedAt = '';
    let eligible = true;
    let unavailableReason: string | undefined;

    if (apiKey) {
      try {
        const dRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics,status&id=${encodeURIComponent(parsed.videoId)}&key=${apiKey}`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (dRes.ok) {
          const dJson = (await dRes.json()) as {
            items?: Array<{
              snippet?: { publishedAt?: string; channelId?: string; description?: string };
              contentDetails?: { duration?: string; contentRating?: { ytRating?: string } };
              status?: { privacyStatus?: string };
            }>;
          };
          const item = dJson.items?.[0];
          if (!item) {
            eligible = false;
            unavailableReason = 'Video is deleted, private, or not publicly accessible.';
          } else {
            publishedAt = (item.snippet?.publishedAt || '').slice(0, 10);
            if (item.contentDetails?.duration) {
              durationSec = parseIsoDurationToSecInternal(item.contentDetails.duration);
              durationText = formatSecondsText(durationSec);
            }
            if (item.status?.privacyStatus && item.status.privacyStatus !== 'public') {
              eligible = false;
              unavailableReason = `Video privacy status is "${item.status.privacyStatus}".`;
            }
            if (item.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted') {
              eligible = false;
              unavailableReason = 'Age-restricted videos cannot be automatically analyzed.';
            }
          }
        }
      } catch {
        warnings.push('Could not enrich full duration/status via YouTube Data API.');
      }
    }

    return {
      sourceType: 'video',
      discoveryMethod: apiKey ? 'youtube_api_v3' : 'youtube_oembed',
      channel: null,
      videos: [
        {
          id: newId('ytv'),
          videoId: parsed.videoId,
          youtubeUrl: parsed.originalUrl,
          title: meta.title,
          channelName: meta.channelName,
          channelId: '',
          thumbnailUrl: meta.thumbnailUrl,
          description: meta.description,
          publishedAt,
          durationText,
          durationSec,
          language: 'auto',
          category: 'YouTube',
          discoverySource: apiKey ? 'youtube_api' : 'manual_url',
          permissionStatus: 'permission_required',
          inLibrary: false,
          notes: '',
          createdAt: now,
          eligible,
          unavailableReason,
        },
      ],
      skippedCount: eligible ? 0 : 1,
      warnings,
    };
  }

  // Channel or Playlist discovery — Path A: YouTube Data API v3 (if key configured)
  if (apiKey) {
    try {
      let channelId = parsed.channelId || '';
      let channelTitle = '';
      let uploadsPlaylistId = parsed.playlistId || '';

      if (parsed.kind === 'channel') {
        const chUrl = new URL('https://www.googleapis.com/youtube/v3/channels');
        chUrl.searchParams.set('part', 'snippet,contentDetails,statistics');
        if (parsed.channelId) chUrl.searchParams.set('id', parsed.channelId);
        else if (parsed.handle) chUrl.searchParams.set('forHandle', parsed.handle.replace(/^@/, ''));
        else if (parsed.customSlug) chUrl.searchParams.set('forUsername', parsed.customSlug);
        chUrl.searchParams.set('key', apiKey);

        const chRes = await fetch(chUrl, { signal: AbortSignal.timeout(10000) });
        if (chRes.status === 403) {
          const t = await chRes.text().catch(() => '');
          if (/quotaExceeded/i.test(t)) {
            warnings.push('YouTube Data API quota exceeded — switched automatically to public feed discovery.');
          } else {
            warnings.push(`YouTube Data API returned 403 — switched to public feed discovery.`);
          }
        } else if (chRes.ok) {
          const chJson = (await chRes.json()) as {
            items?: Array<{
              id: string;
              snippet?: { title?: string; description?: string };
              contentDetails?: { relatedPlaylists?: { uploads?: string } };
            }>;
          };
          const chItem = chJson.items?.[0];
          if (chItem) {
            channelId = chItem.id;
            channelTitle = chItem.snippet?.title || '';
            uploadsPlaylistId = chItem.contentDetails?.relatedPlaylists?.uploads || '';
          }
        }
      }

      if (uploadsPlaylistId) {
        const plUrl = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
        plUrl.searchParams.set('part', 'snippet,contentDetails,status');
        plUrl.searchParams.set('playlistId', uploadsPlaylistId);
        plUrl.searchParams.set('maxResults', String(limit));
        plUrl.searchParams.set('key', apiKey);

        const plRes = await fetch(plUrl, { signal: AbortSignal.timeout(10000) });
        if (plRes.ok) {
          const plJson = (await plRes.json()) as {
            items?: Array<{
              contentDetails?: { videoId?: string };
              snippet?: {
                title?: string;
                description?: string;
                channelTitle?: string;
                channelId?: string;
                publishedAt?: string;
                thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
              };
              status?: { privacyStatus?: string };
            }>;
          };

          const rawItems = plJson.items ?? [];
          const vidIds = rawItems.map((i) => i.contentDetails?.videoId).filter(Boolean) as string[];
          const detailMap = new Map<
            string,
            {
              durationSec: number;
              viewCount?: number;
              likeCount?: number;
              privacyStatus?: string;
              ageRestricted: boolean;
              description?: string;
            }
          >();

          if (vidIds.length > 0) {
            const vRes = await fetch(
              `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,statistics,status,snippet&id=${encodeURIComponent(vidIds.join(','))}&key=${apiKey}`,
              { signal: AbortSignal.timeout(10000) }
            );
            if (vRes.ok) {
              const vJson = (await vRes.json()) as {
                items?: Array<{
                  id: string;
                  snippet?: { description?: string };
                  contentDetails?: { duration?: string; contentRating?: { ytRating?: string } };
                  statistics?: { viewCount?: string; likeCount?: string };
                  status?: { privacyStatus?: string };
                }>;
              };
              for (const row of vJson.items ?? []) {
                detailMap.set(row.id, {
                  durationSec: row.contentDetails?.duration
                    ? parseIsoDurationToSecInternal(row.contentDetails.duration)
                    : 0,
                  viewCount: row.statistics?.viewCount ? Number(row.statistics.viewCount) : undefined,
                  likeCount: row.statistics?.likeCount ? Number(row.statistics.likeCount) : undefined,
                  privacyStatus: row.status?.privacyStatus,
                  ageRestricted: row.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted',
                  description: row.snippet?.description,
                });
              }
            }
          }

          let skippedCount = 0;
          const videos: ChannelDiscoveryResult['videos'] = [];
          for (const item of rawItems) {
            const vidId = item.contentDetails?.videoId;
            if (!vidId) {
              skippedCount++;
              continue;
            }
            const sn = item.snippet ?? {};
            const det = detailMap.get(vidId);
            const titleLower = (sn.title || '').toLowerCase();
            let eligible = true;
            let unavailableReason: string | undefined;

            if (titleLower === 'private video' || titleLower === 'deleted video' || !det) {
              eligible = false;
              unavailableReason = 'Private, deleted, or unavailable video.';
              skippedCount++;
            } else if (det.privacyStatus && det.privacyStatus !== 'public') {
              eligible = false;
              unavailableReason = `Privacy status: ${det.privacyStatus}.`;
              skippedCount++;
            } else if (det.ageRestricted) {
              eligible = false;
              unavailableReason = 'Age-restricted content.';
              skippedCount++;
            }

            videos.push({
              id: newId('ytv'),
              videoId: vidId,
              youtubeUrl: `https://www.youtube.com/watch?v=${vidId}`,
              title: sn.title || `Video ${vidId}`,
              channelName: sn.channelTitle || channelTitle || 'YouTube Channel',
              channelId: sn.channelId || channelId,
              thumbnailUrl:
                sn.thumbnails?.high?.url ||
                sn.thumbnails?.medium?.url ||
                `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
              description: (det?.description || sn.description || '').slice(0, 1200),
              publishedAt: (sn.publishedAt || '').slice(0, 10),
              viewCount: det?.viewCount,
              likeCount: det?.likeCount,
              durationSec: det?.durationSec || undefined,
              durationText: det?.durationSec ? formatSecondsText(det.durationSec) : '',
              language: 'auto',
              category: 'YouTube',
              discoverySource: 'youtube_api',
              permissionStatus: 'permission_required',
              inLibrary: false,
              notes: '',
              createdAt: now,
              eligible,
              unavailableReason,
            });
          }

          if (videos.length > 0) {
            return {
              sourceType: parsed.kind === 'playlist' ? 'playlist' : 'channel',
              discoveryMethod: 'youtube_api_v3',
              channel:
                parsed.kind === 'channel'
                  ? {
                      id: newId('ch'),
                      channelId: channelId || videos[0].channelId || '',
                      channelTitle: channelTitle || videos[0].channelName,
                      channelUrl: parsed.originalUrl,
                      language: 'auto',
                      gameFocus: 'Discovered Channel',
                      source: 'youtube_api',
                      notes: '',
                      createdAt: now,
                    }
                  : null,
              videos,
              skippedCount,
              warnings,
            };
          }
        }
      }
    } catch {
      warnings.push('YouTube Data API lookup failed — fell back to public YouTube RSS feed.');
    }
  }

  // Channel or Playlist discovery — Path B: Zero-Key Public YouTube RSS Feed (always works!)
  let resolvedChannelId = parsed.channelId || '';
  let resolvedChannelTitle = '';

  if (parsed.kind === 'channel') {
    const resolved = await resolveChannelIdViaPublicPage(parsed);
    if (!resolved?.channelId) {
      throw new Error(
        `Could not resolve YouTube channel ID from "${rawUrl}". Verify the channel URL is public and spelled correctly (e.g. https://www.youtube.com/@ChannelHandle).`
      );
    }
    resolvedChannelId = resolved.channelId;
    resolvedChannelTitle = resolved.channelTitle || '';
  }

  const rssResult = await fetchVideosFromPublicRss({
    channelId: parsed.kind === 'channel' ? resolvedChannelId : undefined,
    playlistId: parsed.kind === 'playlist' ? parsed.playlistId : undefined,
    maxResults: limit,
    fallbackTitle: resolvedChannelTitle,
  });

  if (rssResult.videos.length === 0) {
    throw new Error('No publicly accessible videos were found for this URL.');
  }

  if (!apiKey) {
    warnings.push(
      'Discovered via public YouTube feed (no API key required). Add YOUTUBE_API_KEY in server .env to include exact durations, view counts, and up to 25 playlist items.'
    );
  }

  return {
    sourceType: parsed.kind === 'playlist' ? 'playlist' : 'channel',
    discoveryMethod: 'youtube_public_rss',
    channel:
      parsed.kind === 'channel'
        ? {
            id: newId('ch'),
            channelId: rssResult.channelId,
            channelTitle: resolvedChannelTitle || rssResult.channelTitle,
            channelUrl: `https://www.youtube.com/channel/${rssResult.channelId}`,
            language: 'auto',
            gameFocus: 'Discovered Channel',
            source: 'manual',
            notes: '',
            createdAt: now,
          }
        : null,
    videos: rssResult.videos,
    skippedCount: 0,
    warnings,
  };
}

export async function testYouTubeConnection(): Promise<{ ok: boolean; message: string }> {
  const apiKey = (process.env.YOUTUBE_API_KEY || ENV.YOUTUBE_API_KEY).trim();
  if (!apiKey) {
    return { ok: false, message: 'YOUTUBE_API_KEY is not set in server environment (.env).' };
  }
  try {
    const res = await searchYouTubeGaming({ query: 'GTA 5', maxResults: 1 });
    return { ok: true, message: `Connected — returned ${res.videos.length} gaming video(s).` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Connection failed.' };
  }
}
