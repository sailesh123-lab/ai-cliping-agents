import fs from 'fs';
import type { ClipCandidate, TikTokUploadRecord } from '../../src/types.ts';
import { runGeminiInteraction } from './geminiRunner.ts';

export async function generateTikTokMetadata(
  candidate: ClipCandidate | { title: string; hookLine?: string; originalDialogue?: string; category?: string }
): Promise<{
  caption: string;
  hashtags: string[];
}> {
  const fallback = {
    caption: `${candidate.hookLine || candidate.title}`.slice(0, 140),
    hashtags: ['#fyp', '#gaming', '#gta6', '#hindigaming', '#viral'],
  };

  if (!process.env['GEMINI_API_KEY']?.trim()) {
    return fallback;
  }

  try {
    const { interaction: res } = await runGeminiInteraction({
      input:
        `Write a punchy, authentic TikTok caption and 5 hashtags for this gaming clip (preserve Hindi/Hinglish tone if present).\n` +
        `Clip Title: ${candidate.title}\n` +
        `Hook: ${candidate.hookLine || ''}\n` +
        `Category: ${candidate.category || 'gaming'}\n` +
        `Dialogue: ${(candidate.originalDialogue || '').slice(0, 400)}\n` +
        `Return JSON with keys: caption (<= 140 chars, engaging without hashtags), hashtags (array of 5 tags starting with #).`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            caption: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
          },
          required: ['caption', 'hashtags'],
        },
      },
    });
    const parsed = JSON.parse(res.output_text?.trim() || '{}') as {
      caption?: string;
      hashtags?: string[];
    };
    return {
      caption: String(parsed.caption || fallback.caption).slice(0, 150),
      hashtags: Array.isArray(parsed.hashtags)
        ? parsed.hashtags.map((h) => (String(h).startsWith('#') ? String(h) : `#${String(h)}`)).slice(0, 8)
        : fallback.hashtags,
    };
  } catch {
    return fallback;
  }
}

export async function fetchTikTokUserInfo(
  accessToken: string
): Promise<{ ok: boolean; displayName?: string; openId?: string; message: string; authError?: boolean }> {
  try {
    const res = await fetch(
      'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    const json = (await res.json().catch(() => ({}))) as {
      data?: { user?: { open_id?: string; display_name?: string } };
      error?: { code?: string; message?: string };
    };
    if (!res.ok || (json.error?.code && json.error.code !== 'ok')) {
      const isAuthErr = res.status === 401 || json.error?.code === 'access_token_invalid';
      return {
        ok: false,
        authError: isAuthErr,
        message: isAuthErr
          ? 'TikTok sign-in expired or invalid (401). Click "Connect TikTok" again to re-authorize.'
          : `TikTok check failed (${res.status}): ${json.error?.message || 'Unable to read TikTok profile'}`,
      };
    }
    const name = json.data?.user?.display_name;
    return {
      ok: true,
      displayName: name,
      openId: json.data?.user?.open_id,
      message: name
        ? `Connected to TikTok account "${name}" — ready for uploads.`
        : 'Connected to TikTok — ready for uploads.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to reach TikTok API.',
    };
  }
}

export async function testTikTokConnection(
  sessionAccessToken?: string
): Promise<{ ok: boolean; message: string; displayName?: string; authError?: boolean }> {
  const token = (sessionAccessToken || process.env['TIKTOK_ACCESS_TOKEN'] || '').trim();
  if (!token) {
    const hasClient = Boolean(
      process.env['TIKTOK_CLIENT_KEY']?.trim() && process.env['TIKTOK_CLIENT_SECRET']?.trim()
    );
    return {
      ok: false,
      authError: true,
      message: hasClient
        ? 'TikTok credentials are set — click "Connect TikTok" to sign in and authorize uploads.'
        : 'Set TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in Settings > Secrets, add the callback URLs in TikTok Developer Portal, then click Connect TikTok.',
    };
  }
  return fetchTikTokUserInfo(token);
}

function buildTikTokChunks(totalSize: number): Array<{ start: number; end: number; size: number }> {
  const TARGET_CHUNK = 10 * 1024 * 1024; // 10 MB
  const MIN_FINAL_CHUNK = 5 * 1024 * 1024; // 5 MB minimum per TikTok spec
  if (totalSize <= TARGET_CHUNK + MIN_FINAL_CHUNK) {
    return [{ start: 0, end: totalSize - 1, size: totalSize }];
  }
  const chunks: Array<{ start: number; end: number; size: number }> = [];
  let offset = 0;
  while (offset < totalSize) {
    const remaining = totalSize - offset;
    if (remaining <= TARGET_CHUNK + MIN_FINAL_CHUNK) {
      chunks.push({ start: offset, end: totalSize - 1, size: remaining });
      break;
    }
    const end = offset + TARGET_CHUNK - 1;
    chunks.push({ start: offset, end, size: TARGET_CHUNK });
    offset += TARGET_CHUNK;
  }
  return chunks;
}

/**
 * Real TikTok Content Posting API v2 Upload (Direct Post or Creator Inbox Draft).
 */
export async function uploadVideoToTikTok(params: {
  record: TikTokUploadRecord;
  videoPath: string;
  accessTokenOverride?: string;
}): Promise<{ ok: boolean; publishId?: string; message?: string; error?: string; authError?: boolean }> {
  const token = (params.accessTokenOverride || process.env['TIKTOK_ACCESS_TOKEN'] || '').trim();
  if (!token) {
    return {
      ok: false,
      authError: true,
      error: 'TikTok is not connected. Click "Connect TikTok" first, then retry.',
    };
  }
  if (!fs.existsSync(params.videoPath)) {
    return { ok: false, error: 'Rendered MP4 file is missing from server storage.' };
  }

  try {
    const stat = fs.statSync(params.videoPath);
    const totalSize = stat.size;
    if (totalSize <= 0) {
      return { ok: false, error: 'Rendered MP4 file is empty.' };
    }

    const chunks = buildTikTokChunks(totalSize);
    const chunkSize = chunks[0].size;
    const totalChunkCount = chunks.length;

    const fullCaption = [params.record.caption.trim(), params.record.hashtags.join(' ')]
      .filter(Boolean)
      .join(' ')
      .slice(0, 2000);

    const isInbox = params.record.uploadMode === 'inbox';
    const initUrl = isInbox
      ? 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/'
      : 'https://open.tiktokapis.com/v2/post/publish/video/init/';

    const initBody = isInbox
      ? {
          source_info: {
            source: 'FILE_UPLOAD',
            video_size: totalSize,
            chunk_size: chunkSize,
            total_chunk_count: totalChunkCount,
          },
        }
      : {
          post_info: {
            title: fullCaption,
            privacy_level: params.record.privacyLevel || 'SELF_ONLY',
            disable_duet: false,
            disable_comment: false,
            disable_stitch: false,
          },
          source_info: {
            source: 'FILE_UPLOAD',
            video_size: totalSize,
            chunk_size: chunkSize,
            total_chunk_count: totalChunkCount,
          },
        };

    const initRes = await fetch(initUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(initBody),
      signal: AbortSignal.timeout(20000),
    });

    const initJson = (await initRes.json().catch(() => ({}))) as {
      data?: { publish_id?: string; upload_url?: string };
      error?: { code?: string; message?: string };
    };

    if (!initRes.ok || (initJson.error?.code && initJson.error.code !== 'ok')) {
      const isAuthErr = initRes.status === 401 || initJson.error?.code === 'access_token_invalid';
      return {
        ok: false,
        authError: isAuthErr,
        error: isAuthErr
          ? 'TikTok authorization expired (401). Click "Connect TikTok" again and retry.'
          : `TikTok upload init failed (${initJson.error?.code || initRes.status}): ${initJson.error?.message || 'Check TikTok app permissions & privacy level (unaudited apps require SELF_ONLY or Inbox mode).'}`,
      };
    }

    const uploadUrl = initJson.data?.upload_url;
    const publishId = initJson.data?.publish_id;
    if (!uploadUrl) {
      return { ok: false, error: 'TikTok API did not return an upload URL.' };
    }

    const fileBuf = fs.readFileSync(params.videoPath);
    for (const chunk of chunks) {
      const slice = fileBuf.subarray(chunk.start, chunk.end + 1);
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(chunk.size),
          'Content-Range': `bytes ${chunk.start}-${chunk.end}/${totalSize}`,
        },
        body: slice,
        signal: AbortSignal.timeout(180000),
      });

      if (!putRes.ok && putRes.status !== 206 && putRes.status !== 201) {
        const errText = await putRes.text().catch(() => '');
        return {
          ok: false,
          authError: putRes.status === 401,
          error: `TikTok chunk transfer failed (${putRes.status}): ${errText.slice(0, 200)}`,
        };
      }
    }

    return {
      ok: true,
      publishId,
      message: isInbox
        ? 'Sent MP4 to your TikTok Inbox Drafts (open TikTok notifications to finish posting).'
        : 'Uploaded MP4 directly to TikTok!',
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'TikTok upload failed.',
    };
  }
}
