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
