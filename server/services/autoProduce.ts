import fs from 'fs';
import path from 'path';
import { FFMPEG_AVAILABLE, UPLOADS_DIR } from '../config/env.ts';
import { getStore, newId, saveStore } from '../config/store.ts';
import type {
  ClipCandidate,
  ExportedClip,
  TranscriptSegment,
  YouTubeUploadRecord,
} from '../../src/types.ts';
import { renderClipWithFfmpeg } from './ffmpeg.ts';
import { sendVideoToTelegramPhone } from './telegram.ts';
import { generateShortsMetadata } from './youtubeUpload.ts';

export interface AutoProduceResult {
  exported: ExportedClip[];
  youtubeDrafts: YouTubeUploadRecord[];
  telegramResults: Array<{ exportId: string; ok: boolean; message: string }>;
  skippedReason?: string;
}

/**
 * Automatically applies "best editing" presets (9:16 1080×1920, gaming subtitles,
 * hook overlay, mild punch zoom) via FFmpeg, optionally pushes MP4 to phone via
 * Telegram Bot API, and queues a YouTube Shorts draft with AI SEO metadata
 * (awaiting explicit user approval before upload).
 */
export async function autoProduceBestClips(
  candidates: ClipCandidate[],
  options?: { forceTopN?: number }
): Promise<AutoProduceResult> {
  const store = getStore();
  const auto = store.settings.automation;
  const exported: ExportedClip[] = [];
  const youtubeDrafts: YouTubeUploadRecord[] = [];
  const telegramResults: Array<{ exportId: string; ok: boolean; message: string }> = [];

  if (!FFMPEG_AVAILABLE) {
    return { exported, youtubeDrafts, telegramResults, skippedReason: 'FFmpeg is unavailable on server.' };
  }

  const topN = Math.max(1, Math.min(5, options?.forceTopN ?? auto.autoRenderTopN));
  const minScore = options?.forceTopN ? 0 : auto.autoMinScore;

  const eligible = [...candidates]
    .filter((c) => c.viralScore >= minScore)
    .sort((a, b) => b.viralScore - a.viralScore)
    .slice(0, topN);

  if (eligible.length === 0) {
    return {
      exported,
      youtubeDrafts,
      telegramResults,
      skippedReason: `No candidates met the auto-produce score threshold (${minScore}/100).`,
    };
  }

  for (const cand of eligible) {
    const media = cand.mediaId ? store.media.find((m) => m.id === cand.mediaId) : undefined;
    if (!media || !media.storedFilename) {
      continue;
    }
    const inputVideoPath = path.join(UPLOADS_DIR, path.basename(media.storedFilename));
    if (!fs.existsSync(inputVideoPath)) continue;

    const transcript = store.transcripts.find((t) => t.mediaId === media.id);
    const clipSubs: TranscriptSegment[] = (transcript?.segments ?? [])
      .filter((s) => s.end > cand.startSec && s.start < cand.endSec)
      .map((s) => ({
        start: Number(Math.max(0, s.start - cand.startSec).toFixed(2)),
        end: Number(
          Math.min(cand.endSec - cand.startSec, Math.max(0.5, s.end - cand.startSec)).toFixed(2)
        ),
        text: s.text,
      }));

    const exportId = newId('exp');
    const hookText = auto.bestEditHookOverlay
      ? (cand.hookLine || cand.title).replace(/["']/g, '').slice(0, 52)
      : '';

    try {
      const rendered = await renderClipWithFfmpeg({
        exportId,
        inputVideoPath,
        startSec: cand.startSec,
        endSec: cand.endSec,
        aspectRatio: '9:16',
        cropOffsetX: 0,
        zoom: Math.max(1, Math.min(1.3, auto.bestEditZoom || 1.06)),
        subtitleStyle: 'gaming',
        subtitleSegments: clipSubs,
        textOverlay: hookText,
        burnSubtitles: auto.bestEditBurnSubtitles,
        preset: store.settings.ffmpegPreset || 'veryfast',
      });

      const exp: ExportedClip = {
        id: exportId,
        candidateId: cand.id,
        mediaId: media.id,
        title: cand.title,
        filename: rendered.filename,
        downloadUrl: `/api/files/exports/${rendered.filename}`,
        srtUrl: rendered.srtUrl,
        vttUrl: rendered.vttUrl,
        startSec: cand.startSec,
        endSec: cand.endSec,
        durationSec: Number((cand.endSec - cand.startSec).toFixed(2)),
        width: rendered.width,
        height: rendered.height,
        aspectRatio: '9:16',
        subtitleStyle: 'gaming',
        textOverlay: hookText,
        fileSizeBytes: rendered.fileSizeBytes,
        renderedWith: 'ffmpeg',
        status: 'completed',
        createdAt: new Date().toISOString(),
      };

      // Optional automatic Telegram push to user's phone
      if (
        auto.autoSendToTelegram &&
        process.env.TELEGRAM_BOT_TOKEN?.trim() &&
        process.env.TELEGRAM_CHAT_ID?.trim()
      ) {
        const tg = await sendVideoToTelegramPhone({
          videoPath: rendered.outputPath,
          caption: `${cand.title}\nScore: ${cand.viralScore}/100 · ${cand.durationSec.toFixed(1)}s`,
        });
        exp.telegramStatus = tg.message;
        if (tg.ok) exp.telegramSentAt = new Date().toISOString();
        telegramResults.push({ exportId, ok: tg.ok, message: tg.message });
      }

      // Queue YouTube Shorts draft with generated SEO metadata (explicit user approval required before upload)
      if (auto.autoQueueYouTubeDraft) {
        const meta = await generateShortsMetadata(cand);
        const draft: YouTubeUploadRecord = {
          id: newId('ytq'),
          exportedClipId: exportId,
          sourceLabel: exp.title,
          candidateId: cand.id,
          uploadFormat: 'short',
          title: meta.title,
          description: meta.description,
          hashtags: meta.hashtags,
          categoryId: '20',
          privacyStatus: auto.defaultPrivacy || 'private',
          status: 'awaiting_approval',
          createdAt: new Date().toISOString(),
        };
        exp.youtubeUploadId = draft.id;
        store.youtubeQueue.unshift(draft);
        youtubeDrafts.push(draft);
      }

      store.exportedClips.unshift(exp);
      cand.status = 'rendered';
      cand.exportedClipId = exportId;
      exported.push(exp);
    } catch (err) {
      console.error('Auto-produce FFmpeg failed for candidate:', cand.id, err);
    }
  }

  saveStore(store);

  return {
    exported,
    youtubeDrafts,
    telegramResults,
    skippedReason:
      exported.length === 0
        ? 'No eligible candidate had an uploaded video file on disk (transcript-only sources cannot render MP4s).'
        : undefined,
  };
}
