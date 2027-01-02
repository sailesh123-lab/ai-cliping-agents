import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { ENV, UPLOADS_DIR } from '../config/env.ts';
import { getStore, newId, saveStore } from '../config/store.ts';
import { extractThumbnail, probeVideoFile } from '../services/ffmpeg.ts';
import { downloadDirectPublicVideoUrl } from '../services/safeMediaDownload.ts';
import {
  PatchSmartMomentSchema,
  RenderSmartMomentSchema,
  TimelinePlanSchema,
  createSmartClipJob,
  getSmartClipJobForUser,
  listSmartClipJobs,
  patchSmartMoment,
  renderSmartClipMp4,
  renderSmartTimelineVideo,
  retrySmartClipJob,
  saveSmartTimelinePlan,
} from '../services/smartViralMomentAgent.ts';

export const smartClipRouter = express.Router();

const ALLOWED_EXTS = ['.mp4', '.mov', '.mkv', '.avi', '.webm'];

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${newId('svid')}${ALLOWED_EXTS.includes(ext) ? ext : '.mp4'}`);
  },
});

const smartUpload = multer({
  storage,
  limits: { fileSize: Math.max(50, ENV.MAX_UPLOAD_MB || 256) * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.includes(ext)) {
      cb(new Error(`Unsupported format "${ext}". Upload MP4, MOV, MKV, AVI, or WebM.`));
      return;
    }
    cb(null, true);
  },
});

const OptionsSchema = z.object({
  userId: z.string().trim().max(100).optional().default('guest'),
  durationPreset: z.enum(['auto', '15-30', '30-45', '45-60', '60-90']).default('auto'),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']).default('9:16'),
  language: z.enum(['auto', 'english', 'hindi', 'hinglish', 'nepali']).default('auto'),
  clipCount: z.coerce.number().int().min(1).max(10).default(5),
  autoRenderClips: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => (v === undefined ? true : v === true || v === 'true' || v === '1'))
    .default(true),
  autoGenerateEditedVideo: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(false),
});

smartClipRouter.post('/upload', smartUpload.single('video'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Attach a valid MP4/MOV video file under field "video".' });
  }
  const optsParsed = OptionsSchema.safeParse(req.body);
  const opts = optsParsed.success
    ? optsParsed.data
    : {
        userId: 'guest',
        durationPreset: 'auto' as const,
        aspectRatio: '9:16' as const,
        language: 'auto' as const,
        clipCount: 5,
        autoRenderClips: true,
        autoGenerateEditedVideo: false,
      };

  try {
    const probed = await probeVideoFile(req.file.path);
    if (!probed || probed.durationSec <= 0) {
      throw new Error('Uploaded file could not be read as a valid video.');
    }

    const mediaId = newId('med');
    const thumbFile = `${mediaId}.jpg`;
    let thumbUrl = '';
    try {
      await extractThumbnail(req.file.path, thumbFile, Math.min(2, probed.durationSec / 2));
      thumbUrl = `/api/files/thumbs/${thumbFile}`;
    } catch {
      // thumbnail optional
    }

    const store = getStore();
    store.media.unshift({
      id: mediaId,
      filename: req.file.originalname,
      storedFilename: req.file.filename,
      mimeType: req.file.mimetype || 'video/mp4',
      fileSizeBytes: req.file.size,
      durationSec: probed.durationSec,
      width: probed.width,
      height: probed.height,
      fps: probed.fps,
      hasAudio: probed.hasAudio,
      authorizedSource: true,
      ownershipNote: 'Uploaded via Quick Clip Studio',
      thumbnailUrl: thumbUrl || undefined,
      sourceType: 'upload',
      status: 'ready',
      createdAt: new Date().toISOString(),
    });
    store.media = store.media.slice(0, 150);
    saveStore(store);

    const job = createSmartClipJob({
      userId: opts.userId,
      mediaId,
      storedFilename: req.file.filename,
      videoTitle: path.basename(req.file.originalname, path.extname(req.file.originalname)),
      sourceKind: 'upload',
      fileSizeBytes: req.file.size,
      durationSec: probed.durationSec,
      width: probed.width,
      height: probed.height,
      fps: probed.fps,
      hasAudio: probed.hasAudio,
      durationPreset: opts.durationPreset,
      aspectRatio: opts.aspectRatio,
      language: opts.language,
      clipCount: opts.clipCount,
      autoRenderClips: opts.autoRenderClips,
      autoGenerateEditedVideo: opts.autoGenerateEditedVideo,
    });

    res.status(202).json({ job });
  } catch (err) {
    if (fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {
        // ignore cleanup error
      }
    }
    const msg = err instanceof Error ? err.message : 'Failed to process uploaded video.';
    res.status(400).json({ error: msg });
  }
});

smartClipRouter.post('/from-url', async (req, res) => {
  const schema = OptionsSchema.extend({
    url: z.string().trim().min(8, 'Paste a direct https:// MP4 video URL.').max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid URL request.' });
  }

  try {
    const dl = await downloadDirectPublicVideoUrl(parsed.data.url);
    const mediaId = newId('med');
    const store = getStore();
    store.media.unshift({
      id: mediaId,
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
      ownershipNote: 'Imported from direct public video URL',
      sourceType: 'upload',
      status: 'ready',
      createdAt: new Date().toISOString(),
    });
    store.media = store.media.slice(0, 150);
    saveStore(store);

    const job = createSmartClipJob({
      userId: parsed.data.userId,
      mediaId,
      storedFilename: dl.storedFilename,
      videoTitle: path.basename(dl.displayFilename, path.extname(dl.displayFilename)),
      sourceKind: 'direct_url',
      sourceUrl: parsed.data.url,
      fileSizeBytes: dl.fileSizeBytes,
      durationSec: dl.durationSec,
      width: dl.width,
      height: dl.height,
      fps: dl.fps,
      hasAudio: dl.hasAudio,
      durationPreset: parsed.data.durationPreset,
      aspectRatio: parsed.data.aspectRatio,
      language: parsed.data.language,
      clipCount: parsed.data.clipCount,
      autoRenderClips: parsed.data.autoRenderClips,
      autoGenerateEditedVideo: parsed.data.autoGenerateEditedVideo,
    });
    res.status(202).json({ job });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to import direct video URL.';
    res.status(400).json({ error: msg });
  }
});

smartClipRouter.post('/from-library', (req, res) => {
  const schema = OptionsSchema.extend({ mediaId: z.string().trim().min(3) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Select a valid video from My Video Library.' });

  const store = getStore();
  const media = store.media.find((m) => m.id === parsed.data.mediaId);
  if (!media || !media.storedFilename) return res.status(404).json({ error: 'Library video not found.' });

  const job = createSmartClipJob({
    userId: parsed.data.userId,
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
    durationPreset: parsed.data.durationPreset,
    aspectRatio: parsed.data.aspectRatio,
    language: parsed.data.language,
    clipCount: parsed.data.clipCount,
    autoRenderClips: parsed.data.autoRenderClips,
    autoGenerateEditedVideo: parsed.data.autoGenerateEditedVideo,
  });
  res.status(202).json({ job });
});

smartClipRouter.get('/jobs', (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId : 'guest';
  res.json({ jobs: listSmartClipJobs(userId) });
});

smartClipRouter.get('/jobs/:jobId', (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId : 'guest';
  const job = getSmartClipJobForUser(req.params.jobId, userId);
  if (!job) return res.status(404).json({ error: 'Job not found for this account.' });
  res.json({ job });
});

smartClipRouter.post('/jobs/:jobId/retry', (req, res) => {
  const userId = typeof req.body?.userId === 'string' ? req.body.userId : 'guest';
  const job = retrySmartClipJob(req.params.jobId, userId);
  if (!job) return res.status(404).json({ error: 'Job not found for this account.' });
  res.status(202).json({ job });
});

smartClipRouter.patch('/jobs/:jobId/moments/:momentId', (req, res) => {
  const parsed = PatchSmartMomentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid moment update.' });
  }
  const moment = patchSmartMoment(req.params.jobId, req.params.momentId, parsed.data);
  if (!moment) return res.status(404).json({ error: 'Moment or job not found.' });
  res.json({ moment });
});

smartClipRouter.post('/jobs/:jobId/moments/:momentId/render', async (req, res) => {
  const parsed = RenderSmartMomentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid render options.' });
  }
  try {
    const out = await renderSmartClipMp4(req.params.jobId, req.params.momentId, parsed.data);
    res.json(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'MP4 clip rendering failed.';
    res.status(/not found|missing/i.test(msg) ? 404 : 500).json({ error: msg });
  }
});

smartClipRouter.post('/jobs/:jobId/timeline', (req, res) => {
  const parsed = TimelinePlanSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid timeline plan.' });
  }
  const plan = saveSmartTimelinePlan(req.params.jobId, parsed.data);
  if (!plan) return res.status(404).json({ error: 'Analysis job not found for this account.' });
  res.json({ timelinePlan: plan });
});

smartClipRouter.post('/jobs/:jobId/timeline/render', async (req, res) => {
  const parsed = TimelinePlanSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid timeline render request.' });
  }
  try {
    const out = await renderSmartTimelineVideo(req.params.jobId, parsed.data);
    res.json(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Edited timeline rendering failed.';
    res.status(/not found for this account|missing from server/i.test(msg) ? 404 : 500).json({ error: msg });
  }
});
