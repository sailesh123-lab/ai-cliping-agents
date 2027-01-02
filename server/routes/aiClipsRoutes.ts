import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { EXPORTS_DIR, UPLOADS_DIR } from '../config/env.ts';
import { getStore, newId, saveStore } from '../config/store.ts';
import { downloadDirectPublicVideoUrl } from '../services/safeMediaDownload.ts';
import {
  createSmartClipJob,
  getSmartClipJobForUser,
  listSmartClipJobs,
  patchSmartMoment,
  renderSmartClipMp4,
  type SmartClipJob,
  type SmartViralMoment,
} from '../services/smartViralMomentAgent.ts';
import { createSignedClipUrl } from '../services/supabaseClipsSync.ts';
import { analyzeVideoUrl } from '../services/urlProcessor.ts';

export const aiClipsRouter = express.Router();

const JobOptionsSchema = z.object({
  userId: z.string().trim().max(100).optional().default('guest'),
  durationPreset: z.enum(['auto', '15-30', '30-45', '45-60', '60-90']).default('30-45'),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']).default('9:16'),
  language: z.enum(['auto', 'english', 'hindi', 'hinglish', 'nepali']).default('auto'),
  clipCount: z.coerce.number().int().min(1).max(10).default(5),
  autoRenderClips: z.boolean().optional().default(true),
  autoGenerateEditedVideo: z.boolean().optional().default(false),
});

function formatPublicMoment(m: SmartViralMoment) {
  return {
    id: m.id,
    start_time: m.startSec,
    end_time: m.endSec,
    duration: m.durationSec,
    hook: m.hook,
    alternative_hooks: m.alternativeHooks,
    title: m.title,
    description: m.description,
    hashtags: m.hashtags,
    seo_keywords: m.seoKeywords,
    thumbnail_text: m.thumbnailText,
    reason: m.reason,
    score: m.viralScore,
    score_label: 'Estimated engagement-potential score',
    score_breakdown: m.scoreBreakdown,
    penalties: m.penaltiesApplied || [],
    render_status: m.renderStatus,
    review_status: m.reviewStatus,
    clip: m.renderedClip
      ? {
          id: m.renderedClip.exportId,
          url: m.renderedClip.signedUrl || m.renderedClip.fileUrl,
          download_url: `/api/ai-clips/clips/${encodeURIComponent(m.renderedClip.exportId)}/download`,
          srt_url: m.renderedClip.srtUrl,
          vtt_url: m.renderedClip.vttUrl,
          width: m.renderedClip.width,
          height: m.renderedClip.height,
          duration_sec: m.renderedClip.durationSec,
          file_size_bytes: m.renderedClip.fileSizeBytes,
          aspect_ratio: m.renderedClip.aspectRatio,
          framing_mode: m.renderedClip.framingMode,
          validated: Boolean(m.renderedClip.validated),
          supabase_path: m.renderedClip.supabasePath || null,
        }
      : null,
  };
}

function findClipAcrossJobs(userId: string, clipOrMomentId: string): {
  job: SmartClipJob;
  moment: SmartViralMoment;
} | null {
  const jobs = listSmartClipJobs(userId);
  for (const j of jobs) {
    const m = j.moments.find(
      (x) => x.renderedClip?.exportId === clipOrMomentId || x.id === clipOrMomentId
    );
    if (m) return { job: j, moment: m };
  }
  return null;
}

/**
 * POST /api/ai-clips/analyze-url
 * Validates any video URL, identifies platform & ID, retrieves permitted metadata,
 * and checks whether direct authorized media processing is allowed.
 */
aiClipsRouter.post('/analyze-url', async (req, res) => {
  const schema = z.object({
    url: z.string().trim().min(2, 'Paste a video URL or YouTube @handle.').max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid URL.' });
  }
  try {
    const analysis = await analyzeVideoUrl(parsed.data.url);
    return res.status(analysis.accessMode === 'invalid_url' ? 400 : 200).json(analysis);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Could not analyze video URL.',
    });
  }
});

/**
 * POST /api/ai-clips/jobs
 * Starts a background automated clipping job from a direct authorized MP4 URL
 * or an uploaded library `mediaId`. Never runs heavy processing synchronously.
 */
aiClipsRouter.post('/jobs', async (req, res) => {
  const schema = JobOptionsSchema.extend({
    url: z.string().trim().max(1500).optional(),
    mediaId: z.string().trim().max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job request.' });
  }

  const { url, mediaId, userId, durationPreset, aspectRatio, language, clipCount, autoRenderClips, autoGenerateEditedVideo } =
    parsed.data;

  try {
    if (mediaId) {
      const store = getStore();
      const media = store.media.find((m) => m.id === mediaId);
      if (!media || !media.storedFilename) {
        return res.status(404).json({ error: 'Uploaded library video not found.' });
      }
      const srcPath = path.join(UPLOADS_DIR, path.basename(media.storedFilename));
      if (!fs.existsSync(srcPath)) {
        return res.status(404).json({ error: 'Source video file is missing from storage.' });
      }
      const job = createSmartClipJob({
        userId,
        mediaId: media.id,
        storedFilename: media.storedFilename,
        videoTitle: path.basename(media.filename, path.extname(media.filename)),
        sourceKind: 'library',
        fileSizeBytes: media.fileSizeBytes,
        durationSec: media.durationSec,
        width: media.width,
        height: media.height,
        fps: media.fps,
        hasAudio: media.hasAudio,
        durationPreset,
        aspectRatio,
        language,
        clipCount,
        autoRenderClips,
        autoGenerateEditedVideo,
      });
      return res.status(202).json({ job_id: job.id, status: job.status, job });
    }

    if (!url) {
      return res.status(400).json({ error: 'Provide either a direct authorized MP4 "url" or a library "mediaId".' });
    }

    const analysis = await analyzeVideoUrl(url);
    if (!analysis.canDownloadDirectly) {
      return res.status(400).json({
        error: analysis.message,
        analysis,
      });
    }

    const dl = await downloadDirectPublicVideoUrl(analysis.normalizedUrl);
    const newMediaId = newId('med');
    const store = getStore();
    store.media.unshift({
      id: newMediaId,
      filename: dl.displayFilename,
      storedFilename: dl.storedFilename,
      mimeType: dl.mimeType,
      fileSizeBytes: dl.fileSizeBytes,
      durationSec: dl.durationSec,
      width: dl.width,
      height: dl.height,
      fps: dl.fps,
      hasAudio: dl.hasAudio,
      authorizedSource: true,
      ownershipNote: 'Imported from validated direct public video URL',
      sourceType: 'upload',
      status: 'ready',
      createdAt: new Date().toISOString(),
    });
    store.media = store.media.slice(0, 150);
    saveStore(store);

    const job = createSmartClipJob({
      userId,
      mediaId: newMediaId,
      storedFilename: dl.storedFilename,
      videoTitle: analysis.title || path.basename(dl.displayFilename, path.extname(dl.displayFilename)),
      sourceKind: 'direct_url',
      sourceUrl: analysis.normalizedUrl,
      fileSizeBytes: dl.fileSizeBytes,
      durationSec: dl.durationSec,
      width: dl.width,
      height: dl.height,
      fps: dl.fps,
      hasAudio: dl.hasAudio,
      durationPreset,
      aspectRatio,
      language,
      clipCount,
      autoRenderClips,
      autoGenerateEditedVideo,
    });
    return res.status(202).json({ job_id: job.id, status: job.status, analysis, job });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to create AI clipping job.',
    });
  }
});

/**
 * GET /api/ai-clips/jobs/:job_id
 */
aiClipsRouter.get('/jobs/:job_id', (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId : 'guest';
  const job = getSmartClipJobForUser(req.params.job_id, userId);
  if (!job) return res.status(404).json({ error: 'Job not found for this account.' });
  res.json({
    job_id: job.id,
    status: job.status,
    progress: job.progress,
    stage: job.stageMessage,
    title: job.videoTitle,
    duration_sec: job.durationSec,
    moments_count: job.moments.length,
    clips_rendered: job.clipsRenderedCount ?? job.moments.filter((m) => m.renderStatus === 'completed').length,
    clips_target: job.clipsTargetCount ?? 0,
    supabase_synced: Boolean(job.supabaseSynced),
    job,
  });
});

/**
 * GET /api/ai-clips/jobs/:job_id/moments
 */
aiClipsRouter.get('/jobs/:job_id/moments', (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId : 'guest';
  const job = getSmartClipJobForUser(req.params.job_id, userId);
  if (!job) return res.status(404).json({ error: 'Job not found for this account.' });
  res.json({
    job_id: job.id,
    status: job.status,
    scoring_weights: {
      hook_strength: 0.25,
      emotional_impact: 0.2,
      information_value: 0.15,
      curiosity_and_surprise: 0.15,
      standalone_context: 0.1,
      visual_engagement: 0.1,
      audio_clarity: 0.05,
    },
    moments: job.moments.map(formatPublicMoment),
  });
});

/**
 * GET /api/ai-clips/jobs/:job_id/clips
 */
aiClipsRouter.get('/jobs/:job_id/clips', async (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId : 'guest';
  const job = getSmartClipJobForUser(req.params.job_id, userId);
  if (!job) return res.status(404).json({ error: 'Job not found for this account.' });

  const clips = [];
  for (const m of job.moments) {
    if (!m.renderedClip || m.renderStatus !== 'completed') continue;
    let signedUrl = m.renderedClip.signedUrl || null;
    if (m.renderedClip.supabasePath && !signedUrl) {
      signedUrl = await createSignedClipUrl(m.renderedClip.supabasePath, 3600);
    }
    clips.push({
      ...formatPublicMoment(m),
      clip: {
        id: m.renderedClip.exportId,
        url: signedUrl || m.renderedClip.fileUrl,
        download_url: `/api/ai-clips/clips/${encodeURIComponent(m.renderedClip.exportId)}/download?userId=${encodeURIComponent(userId)}`,
        srt_url: m.renderedClip.srtUrl,
        vtt_url: m.renderedClip.vttUrl,
        width: m.renderedClip.width,
        height: m.renderedClip.height,
        duration_sec: m.renderedClip.durationSec,
        file_size_bytes: m.renderedClip.fileSizeBytes,
        validated: Boolean(m.renderedClip.validated),
        supabase_path: m.renderedClip.supabasePath || null,
      },
    });
  }
  res.json({ job_id: job.id, count: clips.length, clips });
});

/**
 * POST /api/ai-clips/clips/:clip_id/regenerate
 */
aiClipsRouter.post('/clips/:clip_id/regenerate', async (req, res) => {
  const schema = z.object({
    userId: z.string().trim().max(100).optional().default('guest'),
    startSec: z.coerce.number().min(0).max(36000).optional(),
    endSec: z.coerce.number().min(1).max(36000).optional(),
    aspectRatio: z.enum(['9:16', '1:1', '16:9']).default('9:16'),
    framingMode: z.enum(['fit_blur', 'smart_crop']).default('fit_blur'),
    subtitleStyle: z.enum(['clean', 'bold', 'gaming', 'minimal', 'highlighted']).default('bold'),
    burnSubtitles: z.boolean().default(true),
    textOverlay: z.string().trim().max(80).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid regenerate options.' });
  }

  const found = findClipAcrossJobs(parsed.data.userId, req.params.clip_id);
  if (!found) return res.status(404).json({ error: 'Clip not found for this account.' });

  if (parsed.data.startSec !== undefined && parsed.data.endSec !== undefined && parsed.data.endSec > parsed.data.startSec + 2) {
    patchSmartMoment(found.job.id, found.moment.id, {
      userId: parsed.data.userId,
      startSec: parsed.data.startSec,
      endSec: parsed.data.endSec,
    });
  }

  try {
    const out = await renderSmartClipMp4(found.job.id, found.moment.id, {
      userId: parsed.data.userId,
      aspectRatio: parsed.data.aspectRatio,
      framingMode: parsed.data.framingMode,
      subtitleStyle: parsed.data.subtitleStyle,
      burnSubtitles: parsed.data.burnSubtitles,
      textOverlay: parsed.data.textOverlay,
    });
    res.json({
      clip_id: out.moment.renderedClip?.exportId,
      moment: formatPublicMoment(out.moment),
      job: out.job,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to regenerate MP4 clip.',
    });
  }
});

/**
 * GET /api/ai-clips/clips/:clip_id/download
 */
aiClipsRouter.get('/clips/:clip_id/download', async (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId : 'guest';
  const found = findClipAcrossJobs(userId, req.params.clip_id);
  if (!found || !found.moment.renderedClip) {
    return res.status(404).json({ error: 'Rendered MP4 clip not found for this account.' });
  }
  const clip = found.moment.renderedClip;
  if (clip.supabasePath) {
    const signed = await createSignedClipUrl(clip.supabasePath, 600);
    if (signed) return res.redirect(302, signed);
  }
  const filename = path.basename(clip.fileUrl);
  const fullPath = path.resolve(EXPORTS_DIR, filename);
  if (!fullPath.startsWith(path.resolve(EXPORTS_DIR) + path.sep) || !fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'MP4 file is missing on server storage.' });
  }
  res.download(fullPath, filename);
});
