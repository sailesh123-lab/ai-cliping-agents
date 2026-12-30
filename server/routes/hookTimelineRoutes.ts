import express from 'express';
import {
  AnalyzeHookTimelineSchema,
  analyzeVideoUrlHookTimeline,
} from '../services/hookTimeline.ts';

export const hookTimelineRouter = express.Router();

hookTimelineRouter.post('/hook-timeline/analyze', async (req, res) => {
  const parsed = AnalyzeHookTimelineSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid hook timeline request.',
    });
  }
  try {
    const result = await analyzeVideoUrlHookTimeline(parsed.data);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to analyze video URL.';
    const status = /valid http|invalid url|please paste/i.test(message) ? 400 : 502;
    res.status(status).json({ error: message });
  }
});
