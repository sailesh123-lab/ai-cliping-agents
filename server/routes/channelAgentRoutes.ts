import express from 'express';
import { z } from 'zod';
import { getStore, saveStore } from '../config/store.ts';
import { recordFunnelEvent } from '../services/analyticsStore.ts';
import {
  discoverChannelOrPlaylistVideos,
} from '../services/youtube.ts';
import {
  RenderMomentSchema,
  StartAnalysisJobSchema,
  getChannelAnalysisJob,
  listChannelAnalysisJobs,
  linkMediaToChannelAnalysisJob,
  renderChannelMomentWithFfmpeg,
  retryChannelAnalysisJob,
  startChannelVideoAnalysisJob,
  updateMomentReviewStatus,
} from '../services/channelAnalysisJobs.ts';

export const channelAgentRouter = express.Router();

const DiscoverSchema = z.object({
  url: z.string().trim().min(3, 'Enter a YouTube channel, video, or playlist URL.').max(1200),
  maxResults: z.coerce.number().int().min(1).max(25).default(12),
});

channelAgentRouter.post('/discover', async (req, res) => {
  const parsed = DiscoverSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid URL.' });
  }
  try {
    const result = await discoverChannelOrPlaylistVideos(parsed.data.url, parsed.data.maxResults);

    // Persist discovered channel & videos into existing StudioStore
    const store = getStore();
    if (result.channel && result.channel.channelId) {
      const exists = store.channels.some((c) => c.channelId === result.channel!.channelId);
      if (!exists) {
        store.channels.unshift(result.channel);
      }
    }
    for (const v of result.videos) {
      const exists = store.discoveredVideos.some((x) => x.videoId === v.videoId && v.videoId);
      if (!exists) {
        store.discoveredVideos.unshift({
          id: v.id,
          videoId: v.videoId,
          youtubeUrl: v.youtubeUrl,
          title: v.title,
          channelName: v.channelName,
          channelId: v.channelId,
          thumbnailUrl: v.thumbnailUrl,
          description: v.description,
          publishedAt: v.publishedAt,
          viewCount: v.viewCount,
          likeCount: v.likeCount,
          durationText: v.durationText,
          language: v.language,
          category: v.category,
          discoverySource: v.discoverySource,
          permissionStatus: v.permissionStatus,
          inLibrary: v.inLibrary,
          notes: v.notes,
          createdAt: v.createdAt,
        });
      }
    }
    store.discoveredVideos = store.discoveredVideos.slice(0, 300);
    saveStore(store);

    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to discover videos from URL.';
    const status = /invalid youtube url|could not resolve/i.test(msg) ? 400 : 502;
    res.status(status).json({ error: msg });
  }
});

channelAgentRouter.post('/analyze', (req, res) => {
  const parsed = StartAnalysisJobSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid analysis request.' });
  }
  const job = startChannelVideoAnalysisJob(parsed.data);
  recordFunnelEvent({
    event: 'first_video_submitted',
    path: '/agent',
    userId: parsed.data.userId || 'guest',
  });
  res.status(202).json({ job });
});

channelAgentRouter.get('/jobs', (req, res) => {
  const userId = typeof req.query.userId === 'string' ? req.query.userId : 'guest';
  res.json({ jobs: listChannelAnalysisJobs(userId) });
});

channelAgentRouter.get('/jobs/:jobId', (req, res) => {
  const job = getChannelAnalysisJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Analysis job not found.' });
  res.json({ job });
});

channelAgentRouter.post('/jobs/:jobId/retry', (req, res) => {
  const job = retryChannelAnalysisJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Analysis job not found.' });
  res.status(202).json({ job });
});

channelAgentRouter.patch('/jobs/:jobId/moments/:momentId', (req, res) => {
  const parsed = z
    .object({ reviewStatus: z.enum(['pending', 'approved', 'rejected']) })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid reviewStatus value.' });
  }
  const moment = updateMomentReviewStatus(req.params.jobId, req.params.momentId, parsed.data.reviewStatus);
  if (!moment) return res.status(404).json({ error: 'Moment or job not found.' });
  res.json({ moment });
});

channelAgentRouter.patch('/jobs/:jobId/link-media', (req, res) => {
  const parsed = z
    .object({ mediaId: z.string().trim().min(1, 'Select a valid video from My Video Library.') })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mediaId.' });
  }
  try {
    const job = linkMediaToChannelAnalysisJob(req.params.jobId, parsed.data.mediaId);
    res.json({ job });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to link video.';
    const status = /not found|missing|confirm authorization/i.test(msg) ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});

channelAgentRouter.post('/jobs/:jobId/moments/:momentId/render', async (req, res) => {
  const parsed = RenderMomentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid render options.' });
  }
  try {
    const out = await renderChannelMomentWithFfmpeg(req.params.jobId, req.params.momentId, parsed.data);
    res.json(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'FFmpeg clip generation failed.';
    const status = /link an authorized video|not found|missing/i.test(msg) ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});
