import fs from 'fs';
import type { ClipCandidate, YouTubeUploadRecord } from '../../src/types.ts';
import { runGeminiInteraction } from './geminiRunner.ts';

export async function generateYouTubeMetadata(
  candidate: ClipCandidate | { title: string; hookLine?: string; originalDialogue?: string; category?: string },
  format: 'short' | 'long' = 'short'
): Promise<{
  title: string;
  description: string;
  hashtags: string[];
}> {
  const isLong = format === 'long';
  const baseTitle = isLong
    ? candidate.title.slice(0, 100)
    : `${candidate.title.slice(0, 82)} #Shorts`.slice(0, 100);
  const fallback = {
    title: baseTitle,
    description: [
      candidate.hookLine || candidate.title,
      candidate.originalDialogue ? `\n"${candidate.originalDialogue.slice(0, 400)}"` : '',
      '\nEdited with AI Clip Studio.',
    ]
      .filter(Boolean)
      .join('\n'),
    hashtags: isLong
      ? ['#GTA6', '#GTA5', '#Gaming', '#HindiGaming', '#Gameplay']
      : ['#Shorts', '#GTA6', '#GTA5', '#Gaming', '#HindiGaming'],
  };

  if (!process.env.GEMINI_API_KEY?.trim()) {
    return fallback;
  }

  try {
    const promptInstruction = isLong
      ? `Write concise, honest standard YouTube long-form video metadata for this gaming video (keep Hindi/Hinglish flavor if present, do NOT include #Shorts, no fake clickbait guarantees).`
      : `Write concise, honest YouTube Shorts metadata for this gaming clip (keep Hindi/Hinglish flavor if present, no fake clickbait guarantees).`;
    const titleRule = isLong
      ? `title (<= 95 chars, full-video title without #Shorts)`
      : `title (<= 95 chars, include #Shorts)`;

    const { interaction: res } = await runGeminiInteraction({
      input:
        `${promptInstruction}\n` +
        `Video Title: ${candidate.title}\n` +
        `Hook: ${candidate.hookLine || ''}\n` +
        `Category: ${candidate.category || 'gaming'}\n` +
        `Dialogue: ${(candidate.originalDialogue || '').slice(0, 500)}\n` +
        `Return JSON with keys: ${titleRule}, description (short engaging summary), hashtags (array of 5 tags starting with #).`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'description', 'hashtags'],
        },
      },
    });
    const parsed = JSON.parse(res.output_text?.trim() || '{}') as {
      title?: string;
      description?: string;
      hashtags?: string[];
    };
    const rawTags = Array.isArray(parsed.hashtags)
      ? parsed.hashtags.map((h) => (String(h).startsWith('#') ? String(h) : `#${String(h)}`)).slice(0, 8)
      : fallback.hashtags;
    return {
      title: String(parsed.title || fallback.title).slice(0, 100),
      description: String(parsed.description || fallback.description).slice(0, 4500),
      hashtags: isLong ? rawTags.filter((t) => t.toLowerCase() !== '#shorts') : rawTags,
    };
  } catch {
    return fallback;
  }
}

export async function generateShortsMetadata(
  candidate: ClipCandidate | { title: string; hookLine?: string; originalDialogue?: string; category?: string }
): Promise<{
  title: string;
  description: string;
  hashtags: string[];
}> {
  return generateYouTubeMetadata(candidate, 'short');
}

function formatYouTubeHttpError(
  status: number,
  rawBody: string,
  actionLabel: string
): { authError: boolean; message: string } {
  if (status === 401) {
    return {
      authError: true,
      message:
        'Your YouTube sign-in session expired or is invalid (401). Click "Sign in with Google" again to reconnect your channel.',
    };
  }

  let parsedMsg = '';
  let reason = '';
  try {
    const json = JSON.parse(rawBody) as {
      error?: {
        message?: string;
        status?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    parsedMsg = json.error?.message || json.error?.errors?.[0]?.message || '';
    reason = json.error?.errors?.[0]?.reason || json.error?.status || '';
  } catch {
    parsedMsg = rawBody.trim();
  }

  const combined = `${reason} ${parsedMsg} ${rawBody}`;
  const isApiDisabled =
    status === 403 &&
    (reason === 'accessNotConfigured' ||
      reason === 'PERMISSION_DENIED' ||
      /has not been used in project|is disabled|SERVICE_DISABLED/i.test(combined));

  if (isApiDisabled) {
    const urlMatch = combined.match(/https:\/\/console\.(?:developers|cloud)\.google\.com\/[^\s"\\]+/);
    const projectMatch = combined.match(/project\s+(\d+)/i);
    const enableUrl =
      urlMatch?.[0] ||
      `https://console.developers.google.com/apis/api/youtube.googleapis.com/overview${
        projectMatch?.[1] ? `?project=${projectMatch[1]}` : ''
      }`;
    return {
      authError: false,
      message: `YouTube Data API v3 is disabled on Google Cloud project${
        projectMatch?.[1] ? ` ${projectMatch[1]}` : ''
      }. Enable it here, wait ~1 minute, then retry: ${enableUrl}`,
    };
  }

  const isScopeError =
    status === 403 && /insufficient|scope|unauthorized/i.test(combined);
  return {
    authError: isScopeError,
    message: `${actionLabel} (${status}): ${(parsedMsg || rawBody || 'Request rejected').slice(0, 420)}`,
  };
}

export async function testYouTubeUploadConnection(
  accessTokenOverride?: string
): Promise<{ ok: boolean; message: string; channelTitle?: string; authError?: boolean }> {
  const token = (accessTokenOverride || process.env.YOUTUBE_OAUTH_ACCESS_TOKEN || '').trim();
  if (!token) {
    return {
      ok: false,
      authError: true,
      message:
        'YouTube account is not signed in yet. Click "Sign in with Google" to connect your YouTube channel for direct uploads.',
    };
  }
  try {
    const res = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const formatted = formatYouTubeHttpError(res.status, txt, 'YouTube channel check failed');
      return {
        ok: false,
        authError: formatted.authError,
        message: formatted.message,
      };
    }
    const json = (await res.json()) as {
      items?: Array<{ snippet?: { title?: string } }>;
    };
    const channelName = json.items?.[0]?.snippet?.title;
    return {
      ok: true,
      channelTitle: channelName,
      message: channelName
        ? `Connected to YouTube channel "${channelName}" — ready for approved uploads.`
        : 'Connected to YouTube — ready for approved uploads.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to reach YouTube upload endpoint.',
    };
  }
}

/**
 * Real YouTube Data API v3 Resumable Upload.
 * Requires explicit user approval AND a valid Google Bearer token (from Sign in with Google) or server YOUTUBE_OAUTH_ACCESS_TOKEN.
 */
export async function uploadVideoToYouTube(params: {
  record: YouTubeUploadRecord;
  videoPath: string;
  accessTokenOverride?: string;
}): Promise<{ ok: boolean; videoId?: string; youtubeUrl?: string; error?: string; authError?: boolean }> {
  const token = (params.accessTokenOverride || process.env.YOUTUBE_OAUTH_ACCESS_TOKEN || '').trim();
  if (!token) {
    return {
      ok: false,
      authError: true,
      error:
        'YouTube account is not signed in. Click "Sign in with Google" above to authorize uploads to your channel, then retry.',
    };
  }
  if (!fs.existsSync(params.videoPath)) {
    return { ok: false, error: 'Rendered MP4 file is missing from server storage.' };
  }

  try {
    const stat = fs.statSync(params.videoPath);
    const fullDescription = [params.record.description.trim(), params.record.hashtags.join(' ')]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 4900);

    const lowerExt = params.videoPath.toLowerCase();
    const mimeType = lowerExt.endsWith('.mov')
      ? 'video/quicktime'
      : lowerExt.endsWith('.webm')
      ? 'video/webm'
      : lowerExt.endsWith('.mkv')
      ? 'video/x-matroska'
      : 'video/mp4';

    // Step 1: Initiate resumable upload session
    const initRes = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(stat.size),
          'X-Upload-Content-Type': mimeType,
        },
        body: JSON.stringify({
          snippet: {
            title: params.record.title.slice(0, 100),
            description: fullDescription,
            categoryId: params.record.categoryId || '20',
          },
          status: {
            privacyStatus: params.record.privacyStatus || 'private',
            selfDeclaredMadeForKids: false,
          },
        }),
        signal: AbortSignal.timeout(20000),
      }
    );

    if (!initRes.ok) {
      const errText = await initRes.text().catch(() => '');
      const formatted = formatYouTubeHttpError(initRes.status, errText, 'YouTube upload init failed');
      return {
        ok: false,
        authError: formatted.authError,
        error: formatted.message,
      };
    }

    const uploadUrl = initRes.headers.get('location');
    if (!uploadUrl) {
      return { ok: false, error: 'YouTube API did not return a resumable upload URL.' };
    }

    // Step 2: Upload video bytes (prefer openAsBlob to avoid buffering huge long videos in RAM)
    const fsWithBlob = fs as typeof fs & {
      openAsBlob?: (path: string, opts?: { type?: string }) => Promise<Blob>;
    };
    const bodyPayload: BodyInit =
      typeof fsWithBlob.openAsBlob === 'function'
        ? await fsWithBlob.openAsBlob(params.videoPath, { type: mimeType })
        : fs.readFileSync(params.videoPath);

    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        'Content-Length': String(stat.size),
      },
      body: bodyPayload,
      signal: AbortSignal.timeout(600000),
    });

    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => '');
      return {
        ok: false,
        authError: putRes.status === 401,
        error: `YouTube video transfer failed (${putRes.status}): ${errText.slice(0, 220)}`,
      };
    }

    const uploaded = (await putRes.json()) as { id?: string };
    if (!uploaded.id) {
      return { ok: false, error: 'YouTube upload returned no video ID.' };
    }

    const isLong = params.record.uploadFormat === 'long';
    return {
      ok: true,
      videoId: uploaded.id,
      youtubeUrl: isLong
        ? `https://www.youtube.com/watch?v=${uploaded.id}`
        : `https://youtube.com/shorts/${uploaded.id}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'YouTube upload failed.',
    };
  }
}
