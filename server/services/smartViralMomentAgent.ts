import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { ENV, STORAGE_DIR, UPLOADS_DIR } from '../config/env.ts';
import { getStore, newId, saveStore } from '../config/store.ts';
import type { ExportedClip, SubtitleStylePreset, TranscriptSegment } from '../../src/types.ts';
import { recordFunnelEvent } from './analyticsStore.ts';
import { probeVideoFile, renderClipWithFfmpeg } from './ffmpeg.ts';
import { buildLocalOpenSourceMoments } from './localMomentFallback.ts';
import { buildOpenSourceProviders } from './openSourceLlm.ts';
import {
  analyzeKeyframesWithVision,
  detectScenesWithFfmpeg,
  detectSilenceWindows,
  extractAudioAndTranscribe,
  type KeyframeInsight,
  type SceneBoundary,
  type SilenceWindow,
} from './multimodalVideoEngine.ts';
import {
  TimelinePlanSchema,
  buildDefaultTimelinePlan,
  renderTimelineVideoWithFfmpeg,
  type EditedTimelineVideo,
  type TimelineEditPlan,
} from './timelineComposer.ts';

const JOBS_FILE = path.join(STORAGE_DIR, 'smart_viral_jobs.json');
const CACHE_FILE = path.join(STORAGE_DIR, 'smart_analysis_cache.json');

export type SmartDurationPreset = 'auto' | '15-30' | '30-45' | '45-60' | '60-90';
export type SmartMonetization = 'advertiser_friendly' | 'needs_review' | 'limited_risk';

export interface SmartMomentScoreBreakdown {
  hookStrength: number; // 25%
  emotionalEngagement: number; // 20%
  informationValue: number; // 20%
  storytelling: number; // 15%
  standaloneContext: number; // 10%
  audienceRelevance: number; // 10%
}

export interface SmartViralMoment {
  id: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  spokenText: string;
  mainTopic: string;
  category: string;
  hook: string;
  alternativeHooks: string[];
  title: string;
  description: string;
  hashtags: string[];
  seoKeywords: string[];
  thumbnailText: string;
  suggestedAudience: string;
  suggestedPlatform: 'YouTube Shorts' | 'Instagram Reels' | 'TikTok' | 'YouTube Long-Form';
  viralScore: number;
  scoreBreakdown: SmartMomentScoreBreakdown;
  monetizationSuitability: SmartMonetization;
  copyrightRisk: 'low' | 'medium' | 'high';
  originalityNote: string;
  duplicateRisk: 'low' | 'medium' | 'high';
  reason: string;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  renderStatus: 'idle' | 'rendering' | 'completed' | 'failed';
  renderError?: string;
  renderedClip?: {
    exportId: string;
    fileUrl: string;
    downloadUrl: string;
    srtUrl?: string;
    vttUrl?: string;
    aspectRatio: '9:16' | '1:1' | '16:9';
    framingMode: 'fit_blur' | 'smart_crop';
    width: number;
    height: number;
    fileSizeBytes: number;
    durationSec: number;
    createdAt: string;
  };
}

export type SmartJobStatus =
  | 'queued'
  | 'extracting_metadata'
  | 'transcribing'
  | 'detecting_scenes'
  | 'analyzing_vision'
  | 'detecting_moments'
  | 'completed'
  | 'failed';

export interface SmartClipJob {
  id: string;
  userId: string;
  mediaId: string;
  storedFilename: string;
  videoTitle: string;
  sourceKind: 'upload' | 'direct_url' | 'library';
  sourceUrl?: string;
  fileSizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  durationPreset: SmartDurationPreset;
  aspectRatio: '9:16' | '1:1' | '16:9';
  language: 'auto' | 'english' | 'hindi' | 'hinglish';
  clipCount: number;
  fileHash: string;
  fromCache: boolean;
  status: SmartJobStatus;
  progress: number;
  stageMessage: string;
  error?: string;
  transcriptSource: 'faster_whisper' | 'groq_whisper' | 'hf_whisper' | 'library_cache' | 'none';
  transcriptSegments: TranscriptSegment[];
  transcriptNote?: string;
  scenes: SceneBoundary[];
  silenceWindows: SilenceWindow[];
  visionInsights: KeyframeInsight[];
  visionModelUsed: string | null;
  visionMode: 'keyframe_sampling' | 'skipped';
  agentModelUsed: string | null;
  moments: SmartViralMoment[];
  autoGenerateEditedVideo?: boolean;
  timelinePlan?: TimelineEditPlan;
  editedVideoStatus?: 'idle' | 'rendering' | 'completed' | 'failed';
  editedVideoError?: string;
  editedVideo?: EditedTimelineVideo;
  createdAt: string;
  updatedAt: string;
}

const MomentItemSchema = z.object({
  start_time: z.coerce.number().finite().min(0),
  end_time: z.coerce.number().finite().min(0),
  hook: z.string().default(''),
  alternative_hooks: z.array(z.string()).optional().default([]),
  title: z.string().default('Highlight Moment'),
  description: z.string().optional().default(''),
  main_topic: z.string().optional().default('General'),
  category: z.string().optional().default('highlight'),
  hashtags: z.array(z.string()).optional().default([]),
  seo_keywords: z.array(z.string()).optional().default([]),
  thumbnail_text: z.string().optional().default('WATCH THIS'),
  suggested_audience: z.string().optional().default('Short-form viewers'),
  suggested_platform: z.string().optional().default('YouTube Shorts'),
  hook_score: z.coerce.number().min(0).max(100).default(75),
  emotion_score: z.coerce.number().min(0).max(100).default(72),
  information_score: z.coerce.number().min(0).max(100).default(74),
  storytelling_score: z.coerce.number().min(0).max(100).default(72),
  standalone_context: z.coerce.number().min(0).max(100).default(75),
  audience_relevance: z.coerce.number().min(0).max(100).default(76),
  monetization_suitability: z.enum(['advertiser_friendly', 'needs_review', 'limited_risk']).default('needs_review'),
  copyright_risk: z.enum(['low', 'medium', 'high']).optional().default('low'),
  duplicate_risk: z.enum(['low', 'medium', 'high']).optional().default('low'),
  originality_note: z.string().optional().default('Review original commentary and rights before publishing.'),
  reason: z.string().optional().default('Strong opening hook and self-contained pacing.'),
});

const AgentOutputSchema = z.object({
  moments: z.array(MomentItemSchema).min(1),
});

export const PatchSmartMomentSchema = z.object({
  userId: z.string().trim().max(100).optional().default('guest'),
  reviewStatus: z.enum(['pending', 'approved', 'rejected']).optional(),
  title: z.string().trim().min(1).max(140).optional(),
  hook: z.string().trim().max(260).optional(),
  alternativeHooks: z.array(z.string().trim().max(260)).max(5).optional(),
  description: z.string().trim().max(600).optional(),
  hashtags: z.array(z.string().trim().max(60)).max(15).optional(),
  seoKeywords: z.array(z.string().trim().max(60)).max(12).optional(),
  thumbnailText: z.string().trim().max(60).optional(),
  category: z.string().trim().max(40).optional(),
  startSec: z.coerce.number().min(0).max(36000).optional(),
  endSec: z.coerce.number().min(1).max(36000).optional(),
});

export const RenderSmartMomentSchema = z.object({
  userId: z.string().trim().max(100).optional().default('guest'),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']).default('9:16'),
  framingMode: z.enum(['fit_blur', 'smart_crop']).default('fit_blur'),
  subtitleStyle: z.enum(['clean', 'bold', 'gaming', 'minimal', 'highlighted']).default('bold'),
  burnSubtitles: z.boolean().default(true),
  textOverlay: z.string().trim().max(80).optional().default(''),
});

const jobsMap = new Map<string, SmartClipJob>();
let loaded = false;
const queue: string[] = [];
let runningCount = 0;

function getMaxConcurrent(): number {
  const n = Number(process.env.MAX_CONCURRENT_JOBS || 1);
  return Math.max(1, Math.min(3, Number.isFinite(n) ? n : 1));
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  const list = readJsonFile<SmartClipJob[]>(JOBS_FILE, []);
  if (Array.isArray(list)) {
    for (const j of list) {
      if (!j?.id) continue;
      if (j.status !== 'completed' && j.status !== 'failed') {
        j.status = 'failed';
        j.error = 'Server restarted while analyzing. Click Retry to resume.';
        j.stageMessage = 'Interrupted by restart';
      }
      jobsMap.set(j.id, j);
    }
  }
}

function persistJobs() {
  const arr = Array.from(jobsMap.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100);
  writeJsonAtomic(JOBS_FILE, arr);
}

function sanitizeUserId(uid?: string): string {
  const c = (uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return c || 'guest';
}

function computeFileHash(filePath: string): string {
  try {
    const stat = fs.statSync(filePath);
    const hash = crypto.createHash('sha256');
    const fd = fs.openSync(filePath, 'r');
    // Fast content fingerprint: file size + first 512KB + last 512KB
    const chunk = Buffer.alloc(512 * 1024);
    const firstRead = fs.readSync(fd, chunk, 0, chunk.length, 0);
    hash.update(String(stat.size));
    hash.update(chunk.subarray(0, firstRead));
    if (stat.size > chunk.length) {
      const lastPos = Math.max(0, stat.size - chunk.length);
      const lastRead = fs.readSync(fd, chunk, 0, chunk.length, lastPos);
      hash.update(chunk.subarray(0, lastRead));
    }
    fs.closeSync(fd);
    return hash.digest('hex').slice(0, 24);
  } catch {
    return newId('fh');
  }
}

function presetBounds(preset: SmartDurationPreset, videoDur: number): { minSec: number; maxSec: number; targetSec: number } {
  const maxAvail = Math.max(10, Math.floor(videoDur));
  if (preset === '15-30') return { minSec: Math.min(15, maxAvail), maxSec: Math.min(30, maxAvail), targetSec: Math.min(24, maxAvail) };
  if (preset === '45-60') return { minSec: Math.min(45, maxAvail), maxSec: Math.min(60, maxAvail), targetSec: Math.min(52, maxAvail) };
  if (preset === '60-90') return { minSec: Math.min(60, maxAvail), maxSec: Math.min(90, maxAvail), targetSec: Math.min(72, maxAvail) };
  if (preset === 'auto') {
    if (maxAvail <= 30) return { minSec: Math.min(8, maxAvail), maxSec: maxAvail, targetSec: maxAvail };
    return { minSec: Math.min(18, maxAvail), maxSec: Math.min(55, maxAvail), targetSec: Math.min(36, maxAvail) };
  }
  return { minSec: Math.min(30, maxAvail), maxSec: Math.min(45, maxAvail), targetSec: Math.min(38, maxAvail) };
}

function computeWeightedScore(b: SmartMomentScoreBreakdown): number {
  const c = (n: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(n) ? n : 65)));
  return Math.max(
    0,
    Math.min(
      100,
      Math.round(
        c(b.hookStrength) * 0.25 +
          c(b.emotionalEngagement) * 0.2 +
          c(b.informationValue) * 0.2 +
          c(b.storytelling) * 0.15 +
          c(b.standaloneContext) * 0.1 +
          c(b.audienceRelevance) * 0.1
      )
    )
  );
}

function snapToSentenceAndSilence(
  startSec: number,
  endSec: number,
  segments: TranscriptSegment[],
  silences: SilenceWindow[],
  maxDur: number
): { startSec: number; endSec: number; spokenText: string } {
  let s = Math.max(0, startSec);
  let e = Math.min(maxDur, Math.max(s + 5, endSec));

  if (segments.length > 0) {
    // Snap start to closest segment beginning within ±3.5s
    const nearStart = segments.reduce((best, seg) =>
      Math.abs(seg.start - s) < Math.abs(best.start - s) ? seg : best
    );
    if (Math.abs(nearStart.start - s) <= 3.5) {
      s = Math.max(0, nearStart.start);
    }

    // Snap end to closest segment end within ±4.0s so sentences aren't chopped mid-word
    const nearEnd = segments.reduce((best, seg) =>
      Math.abs(seg.end - e) < Math.abs(best.end - e) ? seg : best
    );
    if (Math.abs(nearEnd.end - e) <= 4.0 && nearEnd.end > s + 5) {
      e = Math.min(maxDur, nearEnd.end);
    }
  }

  // Trim dead leading/trailing silence if detected
  for (const sil of silences) {
    if (s >= sil.startSec && s < sil.endSec && sil.endSec < e - 4) {
      s = Number(sil.endSec.toFixed(1));
    }
    if (e > sil.startSec && e <= sil.endSec && sil.startSec > s + 4) {
      e = Number(sil.startSec.toFixed(1));
    }
  }

  const spokenText = segments
    .filter((seg) => seg.end > s && seg.start < e)
    .map((seg) => seg.text.trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 1200);

  return {
    startSec: Number(s.toFixed(1)),
    endSec: Number(Math.max(s + 5, Math.min(maxDur, e)).toFixed(1)),
    spokenText,
  };
}

function parseJsonSafe(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const val = JSON.parse(s.replace(/,\s*([}\]])/g, '$1')) as unknown;
      if (Array.isArray(val)) return { moments: val };
      if (val && typeof val === 'object') return val as Record<string, unknown>;
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;
  const f = cleaned.indexOf('{');
  const l = cleaned.lastIndexOf('}');
  if (f !== -1 && l > f) {
    const obj = tryParse(cleaned.slice(f, l + 1));
    if (obj) return obj;
  }
  const fa = cleaned.indexOf('[');
  const la = cleaned.lastIndexOf(']');
  if (fa !== -1 && la > fa) {
    const arr = tryParse(cleaned.slice(fa, la + 1));
    if (arr) return arr;
  }
  throw new Error('Model returned invalid JSON.');
}

async function runSmartViralMomentAgent(job: SmartClipJob): Promise<{
  moments: SmartViralMoment[];
  modelUsed: string;
}> {
  const bounds = presetBounds(job.durationPreset, job.durationSec);
  const transcriptText = job.transcriptSegments
    .slice(0, 180)
    .map((s) => `[${s.start.toFixed(1)}s-${s.end.toFixed(1)}s] ${s.text}`)
    .join('\n')
    .slice(0, 12000);

  const visionText = job.visionInsights.length
    ? job.visionInsights.map((v) => `[${Math.round(v.timeSec)}s] (${v.visualType}) ${v.summary}`).join('\n')
    : 'No keyframe descriptions available.';

  const sceneText = job.scenes.length
    ? `Detected scene cuts (seconds): ${job.scenes.slice(0, 30).map((s) => s.timeSec).join(', ')}`
    : 'No scene cuts detected.';

  const langRule =
    job.language === 'hindi'
      ? 'Write titles, hooks, descriptions, and keywords in natural Hindi (or Romanized Hindi).'
      : job.language === 'hinglish'
      ? 'Write titles, hooks, descriptions, and keywords in punchy Hinglish.'
      : job.language === 'english'
      ? 'Write titles, hooks, descriptions, and keywords in crisp English.'
      : 'Match the language spoken in the video.';

  const systemPrompt =
    'You are SmartViralMomentAgent, an expert short-form video editor, storyteller, and monetization reviewer. ' +
    'Understand the real meaning of the transcript and sampled keyframe visuals. ' +
    'Never invent spoken quotes or claim guaranteed virality or guaranteed monetization. ' +
    'Respect sentence boundaries and avoid overlapping duplicate windows. Return ONLY one valid JSON object.';

  const userPrompt = [
    `Video Title: ${job.videoTitle}`,
    `Total Duration: ${job.durationSec.toFixed(1)}s (${job.width}x${job.height}, ${job.fps}fps, hasAudio=${job.hasAudio})`,
    `Target Clips: up to ${job.clipCount} non-overlapping clips`,
    `Target Clip Duration: ${bounds.minSec}s to ${bounds.maxSec}s (ideal ~${bounds.targetSec}s)`,
    `Transcript Source: ${job.transcriptSource}`,
    langRule,
    '',
    sceneText,
    '',
    `Sampled Visual Context (discrete keyframes):\n${visionText}`,
    '',
    transcriptText
      ? `Full Timestamped Transcript:\n${transcriptText}`
      : 'No spoken transcript available — anchor clips to real scene changes and sampled visual moments only, and note in originality_note that this clip relies on visual pacing.',
    '',
    'Look for: powerful openings, curiosity moments, emotional stories, surprising facts, lessons, explanations, humor, strong opinions, advice, Q&A.',
    'Return ONLY JSON matching this schema:',
    '{',
    '  "moments": [',
    '    {',
    '      "start_time": 0.0,',
    '      "end_time": 34.5,',
    '      "hook": "Strong opening line preserving original meaning",',
    '      "alternative_hooks": ["Alt hook 1", "Alt hook 2", "Alt hook 3"],',
    '      "title": "Concise viral-style title",',
    '      "description": "1-2 sentence social description",',
    '      "main_topic": "Core topic",',
    '      "category": "motivation|education|storytelling|funny|opinion|highlight|advice",',
    '      "hashtags": ["#shorts", "#tag2", "#tag3"],',
    '      "seo_keywords": ["keyword 1", "keyword 2"],',
    '      "thumbnail_text": "3-5 WORD HOOK",',
    '      "suggested_audience": "Who will care most",',
    '      "suggested_platform": "YouTube Shorts|Instagram Reels|TikTok|YouTube Long-Form",',
    '      "hook_score": 88,',
    '      "emotion_score": 82,',
    '      "information_score": 79,',
    '      "storytelling_score": 84,',
    '      "standalone_context": 86,',
    '      "audience_relevance": 85,',
    '      "monetization_suitability": "advertiser_friendly|needs_review|limited_risk",',
    '      "copyright_risk": "low|medium|high",',
    '      "duplicate_risk": "low|medium|high",',
    '      "originality_note": "Brief originality note",',
    '      "reason": "Why this moment stands out"',
    '    }',
    '  ]',
    '}',
  ].join('\n');

  const providers = buildOpenSourceProviders({
    systemPrompt,
    userPrompt,
    temperature: 0.35,
    maxTokens: 2400,
    jsonMode: true,
    timeoutMs: 26000,
  });

  const errs: string[] = [];
  for (const p of providers) {
    if (!p.available) continue;
    try {
      const out = await p.run();
      if (!out.text.trim()) {
        errs.push(`${p.label}: empty`);
        continue;
      }
      const rawObj = parseJsonSafe(out.text);
      const parsed = AgentOutputSchema.safeParse(rawObj);
      if (!parsed.success) {
        errs.push(`${p.label}: schema validation failed`);
        continue;
      }

      const moments: SmartViralMoment[] = [];
      for (const m of parsed.data.moments) {
        let s = Math.max(0, Math.min(Math.max(0, job.durationSec - 5), m.start_time));
        let e = Math.min(job.durationSec, Math.max(s + 5, m.end_time));
        const snapped = snapToSentenceAndSilence(s, e, job.transcriptSegments, job.silenceWindows, job.durationSec);
        s = snapped.startSec;
        e = snapped.endSec;

        const overlaps = moments.some((existing) => {
          const inter = Math.max(0, Math.min(existing.endSec, e) - Math.max(existing.startSec, s));
          const minLen = Math.min(existing.durationSec, e - s);
          return minLen > 0 && inter / minLen > 0.45;
        });
        if (overlaps) continue;

        const breakdown: SmartMomentScoreBreakdown = {
          hookStrength: Math.round(m.hook_score),
          emotionalEngagement: Math.round(m.emotion_score),
          informationValue: Math.round(m.information_score),
          storytelling: Math.round(m.storytelling_score),
          standaloneContext: Math.round(m.standalone_context),
          audienceRelevance: Math.round(m.audience_relevance),
        };

        const plat =
          m.suggested_platform === 'Instagram Reels' ||
          m.suggested_platform === 'TikTok' ||
          m.suggested_platform === 'YouTube Long-Form'
            ? m.suggested_platform
            : 'YouTube Shorts';

        moments.push({
          id: newId('svm'),
          startSec: s,
          endSec: e,
          durationSec: Number((e - s).toFixed(1)),
          spokenText: snapped.spokenText,
          mainTopic: m.main_topic,
          category: m.category,
          hook: m.hook || `Watch from ${Math.floor(s)}s`,
          alternativeHooks: m.alternative_hooks.slice(0, 3),
          title: m.title,
          description: m.description,
          hashtags: m.hashtags.slice(0, 10).map((h) => (h.startsWith('#') ? h : `#${h.replace(/\s+/g, '')}`)),
          seoKeywords: m.seo_keywords.slice(0, 8),
          thumbnailText: m.thumbnail_text,
          suggestedAudience: m.suggested_audience,
          suggestedPlatform: plat,
          viralScore: computeWeightedScore(breakdown),
          scoreBreakdown: breakdown,
          monetizationSuitability: m.monetization_suitability,
          copyrightRisk: m.copyright_risk,
          originalityNote: m.originality_note,
          duplicateRisk: m.duplicate_risk,
          reason: m.reason,
          reviewStatus: 'pending',
          renderStatus: 'idle',
        });
      }

      if (moments.length > 0) {
        return {
          moments: moments.sort((a, b) => b.viralScore - a.viralScore).slice(0, job.clipCount),
          modelUsed: out.modelUsed,
        };
      }
      errs.push(`${p.label}: 0 non-overlapping moments`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errs.push(`${p.label}: ${msg.replace(/\s+/g, ' ').slice(0, 100)}`);
    }
  }

  // All remote open-source LLM providers unavailable/rate-limited ->
  // use honest, deterministic local open-source NLP / FFmpeg scene-cut extraction (zero invented quotes!)
  console.warn(
    `[smartViralMomentAgent] Remote open-source LLMs unavailable (${errs.slice(0, 5).join('; ')}). Falling back to local open-source extractor.`
  );
  const local = buildLocalOpenSourceMoments({
    videoTitle: job.videoTitle,
    durationSec: job.durationSec,
    minSec: bounds.minSec,
    maxSec: bounds.maxSec,
    targetSec: bounds.targetSec,
    clipCount: job.clipCount,
    segments: job.transcriptSegments,
    scenes: job.scenes,
    visionInsights: job.visionInsights,
  });
  const localMoments: SmartViralMoment[] = local.moments.map((m) => {
    const snapped = snapToSentenceAndSilence(m.start_time, m.end_time, job.transcriptSegments, job.silenceWindows, job.durationSec);
    const breakdown: SmartMomentScoreBreakdown = {
      hookStrength: m.hook_score,
      emotionalEngagement: m.emotion_score,
      informationValue: m.information_score,
      storytelling: m.storytelling_score,
      standaloneContext: m.standalone_context,
      audienceRelevance: m.audience_relevance,
    };
    return {
      id: newId('svm'),
      startSec: snapped.startSec,
      endSec: snapped.endSec,
      durationSec: Number((snapped.endSec - snapped.startSec).toFixed(1)),
      spokenText: snapped.spokenText,
      mainTopic: m.main_topic,
      category: m.category,
      hook: m.hook,
      alternativeHooks: m.alternative_hooks,
      title: m.title,
      description: m.description,
      hashtags: m.hashtags,
      seoKeywords: m.seo_keywords,
      thumbnailText: m.thumbnail_text,
      suggestedAudience: m.suggested_audience,
      suggestedPlatform: m.suggested_platform,
      viralScore: computeWeightedScore(breakdown),
      scoreBreakdown: breakdown,
      monetizationSuitability: m.monetization_suitability,
      copyrightRisk: m.copyright_risk,
      originalityNote: m.originality_note,
      duplicateRisk: m.duplicate_risk,
      reason: m.reason,
      reviewStatus: 'pending',
      renderStatus: 'idle',
    };
  });
  if (localMoments.length > 0) {
    return {
      moments: localMoments.sort((a, b) => b.viralScore - a.viralScore),
      modelUsed: local.modelUsed,
    };
  }

  throw new Error(
    `Open-source SmartViralMomentAgent could not complete (${errs.slice(0, 6).join('; ')}). Retry in ~30s or set a working LOCAL_LLM_BASE_URL / GROQ_API_KEY / MISTRAL_API_KEY / HF_TOKEN.`
  );
}

interface CacheEntry {
  cacheKey: string;
  transcriptSource: SmartClipJob['transcriptSource'];
  transcriptSegments: TranscriptSegment[];
  scenes: SceneBoundary[];
  silenceWindows: SilenceWindow[];
  visionInsights: KeyframeInsight[];
  visionModelUsed: string | null;
  agentModelUsed: string | null;
  moments: SmartViralMoment[];
  savedAt: string;
}

function getCacheKey(job: SmartClipJob): string {
  return `${job.fileHash}_${job.durationPreset}_${job.language}_${job.clipCount}`;
}

function lookupCache(key: string): CacheEntry | null {
  const map = readJsonFile<Record<string, CacheEntry>>(CACHE_FILE, {});
  return map[key] || null;
}

function saveCache(entry: CacheEntry): void {
  const map = readJsonFile<Record<string, CacheEntry>>(CACHE_FILE, {});
  map[entry.cacheKey] = entry;
  const keys = Object.keys(map);
  if (keys.length > 80) {
    for (const k of keys.slice(0, keys.length - 80)) {
      delete map[k];
    }
  }
  writeJsonAtomic(CACHE_FILE, map);
}

async function executeJob(jobId: string): Promise<void> {
  const job = jobsMap.get(jobId);
  if (!job) return;

  const fullPath = path.join(UPLOADS_DIR, path.basename(job.storedFilename));
  try {
    // Stage 1: Metadata
    job.status = 'extracting_metadata';
    job.progress = 12;
    job.stageMessage = 'Checking video format, dimensions, FPS & cache…';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    if (!fs.existsSync(fullPath)) {
      throw new Error('Source video file is missing from server storage.');
    }

    const probed = await probeVideoFile(fullPath);
    job.durationSec = probed.durationSec;
    job.width = probed.width;
    job.height = probed.height;
    job.fps = probed.fps;
    job.hasAudio = probed.hasAudio;
    job.fileHash = computeFileHash(fullPath);

    // Check analysis cache to avoid redundant AI spend
    const cacheKey = getCacheKey(job);
    const cached = lookupCache(cacheKey);
    if (cached && cached.moments.length > 0) {
      job.transcriptSource = cached.transcriptSource;
      job.transcriptSegments = cached.transcriptSegments;
      job.scenes = cached.scenes;
      job.silenceWindows = cached.silenceWindows;
      job.visionInsights = cached.visionInsights;
      job.visionModelUsed = cached.visionModelUsed;
      job.visionMode = cached.visionInsights.length > 0 ? 'keyframe_sampling' : 'skipped';
      job.agentModelUsed = cached.agentModelUsed;
      job.moments = cached.moments.map((m) => ({
        ...m,
        id: newId('svm'),
        renderStatus: 'idle',
        renderedClip: undefined,
      }));
      job.fromCache = true;
      job.timelinePlan = buildDefaultTimelinePlan({
        moments: job.moments,
        aspectRatio: job.aspectRatio,
        videoDurationSec: job.durationSec,
      });
      if (job.autoGenerateEditedVideo && job.timelinePlan.segments.length > 0) {
        job.progress = 92;
        job.stageMessage = 'Rendering fully edited timeline MP4 with FFmpeg…';
        job.editedVideoStatus = 'rendering';
        persistJobs();
        try {
          const edited = await renderTimelineVideoWithFfmpeg({
            exportId: newId('tedit'),
            inputVideoPath: fullPath,
            plan: job.timelinePlan,
            transcriptSegments: job.transcriptSegments,
            hasAudio: job.hasAudio,
          });
          job.editedVideo = edited;
          job.editedVideoStatus = 'completed';
        } catch (err) {
          job.editedVideoStatus = 'failed';
          job.editedVideoError = err instanceof Error ? err.message : 'Auto timeline render failed.';
        }
      }
      job.status = 'completed';
      job.progress = 100;
      job.stageMessage =
        job.editedVideoStatus === 'completed'
          ? `Loaded ${job.moments.length} cached moments & rendered edited video.`
          : `Loaded ${job.moments.length} cached moments instantly.`;
      job.updatedAt = new Date().toISOString();
      persistJobs();
      return;
    }

    // Stage 2: Audio extraction + Transcription
    job.status = 'transcribing';
    job.progress = 28;
    job.stageMessage = job.hasAudio
      ? 'Extracting audio and transcribing speech with timestamps…'
      : 'No audio track detected — preparing visual analysis…';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    const store = getStore();
    const existingTr = store.transcripts.find((t) => t.mediaId === job.mediaId);
    let workerScenes: SceneBoundary[] | undefined;

    if (existingTr && existingTr.segments.length > 0) {
      job.transcriptSegments = existingTr.segments;
      job.transcriptSource = 'library_cache';
    } else {
      const tr = await extractAudioAndTranscribe({
        videoPath: fullPath,
        durationSec: job.durationSec,
        hasAudio: job.hasAudio,
        language: job.language,
      });
      job.transcriptSegments = tr.segments;
      job.transcriptSource = tr.source;
      job.transcriptNote = tr.note;
      workerScenes = tr.workerScenes;
      if (tr.segments.length > 0) {
        store.transcripts = [
          {
            id: newId('tr'),
            mediaId: job.mediaId,
            language: job.language,
            engine: tr.source,
            fullText: tr.segments.map((s) => s.text).join(' '),
            segments: tr.segments,
            createdAt: new Date().toISOString(),
          },
          ...store.transcripts.filter((t) => t.mediaId !== job.mediaId),
        ].slice(0, 100);
        saveStore(store);
      }
    }

    // Stage 3: Scene boundaries + Silence detection
    job.status = 'detecting_scenes';
    job.progress = 52;
    job.stageMessage = 'Detecting scene cuts and silence pauses with FFmpeg…';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    const [scenes, silences] = await Promise.all([
      workerScenes ? Promise.resolve(workerScenes) : detectScenesWithFfmpeg(fullPath, job.durationSec),
      job.hasAudio ? detectSilenceWindows(fullPath) : Promise.resolve([]),
    ]);
    job.scenes = scenes;
    job.silenceWindows = silences;

    // Stage 4: Vision AI keyframe sampling
    job.status = 'analyzing_vision';
    job.progress = 68;
    job.stageMessage = 'Sampling representative keyframes for visual context…';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    const vision = await analyzeKeyframesWithVision({
      videoPath: fullPath,
      durationSec: job.durationSec,
      scenes,
      videoTitle: job.videoTitle,
      maxFrames: 5,
    });
    job.visionInsights = vision.insights;
    job.visionModelUsed = vision.modelUsed;
    job.visionMode = vision.insights.length > 0 ? 'keyframe_sampling' : 'skipped';

    // Stage 5: SmartViralMomentAgent
    job.status = 'detecting_moments';
    job.progress = 84;
    job.stageMessage = 'SmartViralMomentAgent is ranking hooks, context & scores…';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    const result = await runSmartViralMomentAgent(job);
    job.moments = result.moments;
    job.agentModelUsed = result.modelUsed;
    job.timelinePlan = buildDefaultTimelinePlan({
      moments: job.moments,
      aspectRatio: job.aspectRatio,
      videoDurationSec: job.durationSec,
    });

    if (job.autoGenerateEditedVideo && job.timelinePlan.segments.length > 0) {
      job.progress = 92;
      job.stageMessage = 'Stitching best moments into a fully edited timeline video…';
      job.editedVideoStatus = 'rendering';
      job.editedVideoError = undefined;
      job.updatedAt = new Date().toISOString();
      persistJobs();

      try {
        const edited = await renderTimelineVideoWithFfmpeg({
          exportId: newId('tedit'),
          inputVideoPath: fullPath,
          plan: job.timelinePlan,
          transcriptSegments: job.transcriptSegments,
          hasAudio: job.hasAudio,
        });
        job.editedVideo = edited;
        job.editedVideoStatus = 'completed';
        const st2 = getStore();
        st2.exportedClips = [
          {
            id: edited.exportId,
            candidateId: job.id,
            mediaId: job.mediaId,
            title: `${job.videoTitle} — Edited Timeline`,
            filename: edited.fileUrl.split('/').pop() || `${edited.exportId}.mp4`,
            downloadUrl: edited.downloadUrl,
            srtUrl: edited.srtUrl,
            vttUrl: edited.vttUrl,
            startSec: job.timelinePlan.segments[0]?.startSec ?? 0,
            endSec: job.timelinePlan.segments[job.timelinePlan.segments.length - 1]?.endSec ?? job.durationSec,
            durationSec: edited.durationSec,
            width: edited.width,
            height: edited.height,
            aspectRatio: edited.aspectRatio,
            subtitleStyle: job.timelinePlan.subtitleStyle,
            textOverlay: job.timelinePlan.hookTitleBanner,
            fileSizeBytes: edited.fileSizeBytes,
            renderedWith: 'ffmpeg' as const,
            status: 'completed' as const,
            createdAt: edited.createdAt,
          },
          ...st2.exportedClips,
        ].slice(0, 120);
        saveStore(st2);
        recordFunnelEvent({ event: 'first_clip_generated', path: '/agent', userId: job.userId });
      } catch (renderErr) {
        job.editedVideoStatus = 'failed';
        job.editedVideoError = renderErr instanceof Error ? renderErr.message : 'Edited timeline render failed.';
      }
    }

    job.status = 'completed';
    job.progress = 100;
    job.stageMessage =
      job.editedVideoStatus === 'completed'
        ? `Ready! Found ${job.moments.length} moments & generated your fully edited timeline MP4.`
        : `Ready! Found ${job.moments.length} ranked viral moment${job.moments.length === 1 ? '' : 's'}.`;
    job.updatedAt = new Date().toISOString();
    persistJobs();

    saveCache({
      cacheKey,
      transcriptSource: job.transcriptSource,
      transcriptSegments: job.transcriptSegments,
      scenes: job.scenes,
      silenceWindows: job.silenceWindows,
      visionInsights: job.visionInsights,
      visionModelUsed: job.visionModelUsed,
      agentModelUsed: job.agentModelUsed,
      moments: job.moments,
      savedAt: new Date().toISOString(),
    });

    recordFunnelEvent({ event: 'analysis_completed', path: '/agent', userId: job.userId });
  } catch (err) {
    job.status = 'failed';
    job.error = err instanceof Error ? err.message : 'Video analysis failed unexpectedly.';
    job.stageMessage = 'Analysis failed — tap Retry to try again.';
    job.updatedAt = new Date().toISOString();
    persistJobs();
  }
}

function drainQueue() {
  const maxConc = getMaxConcurrent();
  while (runningCount < maxConc && queue.length > 0) {
    const nextId = queue.shift()!;
    runningCount += 1;
    void executeJob(nextId).finally(() => {
      runningCount = Math.max(0, runningCount - 1);
      drainQueue();
    });
  }
}

function enqueueJob(jobId: string) {
  if (!queue.includes(jobId)) {
    queue.push(jobId);
  }
  setImmediate(drainQueue);
}

export function createSmartClipJob(params: {
  userId?: string;
  mediaId: string;
  storedFilename: string;
  videoTitle: string;
  sourceKind: 'upload' | 'direct_url' | 'library';
  sourceUrl?: string;
  fileSizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  durationPreset: SmartDurationPreset;
  aspectRatio: '9:16' | '1:1' | '16:9';
  language: 'auto' | 'english' | 'hindi' | 'hinglish';
  clipCount: number;
  autoGenerateEditedVideo?: boolean;
}): SmartClipJob {
  ensureLoaded();
  const now = new Date().toISOString();
  const job: SmartClipJob = {
    id: newId('scj'),
    userId: sanitizeUserId(params.userId),
    mediaId: params.mediaId,
    storedFilename: path.basename(params.storedFilename),
    videoTitle: params.videoTitle.slice(0, 180) || 'Uploaded Video',
    sourceKind: params.sourceKind,
    sourceUrl: params.sourceUrl,
    fileSizeBytes: params.fileSizeBytes,
    durationSec: params.durationSec,
    width: params.width,
    height: params.height,
    fps: params.fps,
    hasAudio: params.hasAudio,
    durationPreset: params.durationPreset,
    aspectRatio: params.aspectRatio,
    language: params.language,
    clipCount: Math.max(1, Math.min(10, params.clipCount)),
    fileHash: '',
    fromCache: false,
    status: 'queued',
    progress: 5,
    stageMessage: 'Queued for background processing…',
    transcriptSource: 'none',
    transcriptSegments: [],
    scenes: [],
    silenceWindows: [],
    visionInsights: [],
    visionModelUsed: null,
    visionMode: 'skipped',
    agentModelUsed: null,
    moments: [],
    autoGenerateEditedVideo: Boolean(params.autoGenerateEditedVideo),
    editedVideoStatus: 'idle',
    createdAt: now,
    updatedAt: now,
  };
  jobsMap.set(job.id, job);
  persistJobs();
  recordFunnelEvent({ event: 'first_video_submitted', path: '/agent', userId: job.userId });
  enqueueJob(job.id);
  return job;
}

export function listSmartClipJobs(userId?: string): SmartClipJob[] {
  ensureLoaded();
  const uid = sanitizeUserId(userId);
  return Array.from(jobsMap.values())
    .filter((j) => j.userId === uid)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 40);
}

export function getSmartClipJobForUser(jobId: string, userId?: string): SmartClipJob | null {
  ensureLoaded();
  const job = jobsMap.get(jobId);
  if (!job) return null;
  const uid = sanitizeUserId(userId);
  if (job.userId !== uid) return null;
  return job;
}

export function retrySmartClipJob(jobId: string, userId?: string): SmartClipJob | null {
  const job = getSmartClipJobForUser(jobId, userId);
  if (!job) return null;
  job.status = 'queued';
  job.progress = 5;
  job.error = undefined;
  job.stageMessage = 'Re-queued for analysis…';
  job.updatedAt = new Date().toISOString();
  persistJobs();
  enqueueJob(job.id);
  return job;
}

export function patchSmartMoment(
  jobId: string,
  momentId: string,
  patch: z.infer<typeof PatchSmartMomentSchema>
): SmartViralMoment | null {
  const job = getSmartClipJobForUser(jobId, patch.userId);
  if (!job) return null;
  const m = job.moments.find((x) => x.id === momentId);
  if (!m) return null;

  if (patch.reviewStatus) m.reviewStatus = patch.reviewStatus;
  if (patch.title !== undefined) m.title = patch.title;
  if (patch.hook !== undefined) m.hook = patch.hook;
  if (patch.alternativeHooks !== undefined) m.alternativeHooks = patch.alternativeHooks;
  if (patch.description !== undefined) m.description = patch.description;
  if (patch.hashtags !== undefined) {
    m.hashtags = patch.hashtags.map((h) => (h.startsWith('#') ? h : `#${h.replace(/\s+/g, '')}`));
  }
  if (patch.seoKeywords !== undefined) m.seoKeywords = patch.seoKeywords;
  if (patch.thumbnailText !== undefined) m.thumbnailText = patch.thumbnailText;
  if (patch.category !== undefined) m.category = patch.category;
  if (patch.startSec !== undefined && patch.endSec !== undefined && patch.endSec > patch.startSec + 2) {
    m.startSec = Number(Math.max(0, Math.min(job.durationSec - 2, patch.startSec)).toFixed(1));
    m.endSec = Number(Math.min(job.durationSec, Math.max(m.startSec + 2, patch.endSec)).toFixed(1));
    m.durationSec = Number((m.endSec - m.startSec).toFixed(1));
  }
  job.updatedAt = new Date().toISOString();
  persistJobs();
  return m;
}

export async function renderSmartClipMp4(
  jobId: string,
  momentId: string,
  opts: z.infer<typeof RenderSmartMomentSchema>
): Promise<{ job: SmartClipJob; moment: SmartViralMoment }> {
  const job = getSmartClipJobForUser(jobId, opts.userId);
  if (!job) throw new Error('Analysis job not found for this account.');
  const moment = job.moments.find((m) => m.id === momentId);
  if (!moment) throw new Error('Moment not found in this job.');

  const inputVideoPath = path.join(UPLOADS_DIR, path.basename(job.storedFilename));
  if (!fs.existsSync(inputVideoPath)) {
    throw new Error('The source video file is missing from server storage.');
  }

  moment.renderStatus = 'rendering';
  moment.renderError = undefined;
  job.updatedAt = new Date().toISOString();
  persistJobs();

  const exportId = newId('sclip');
  const subtitleSegments: TranscriptSegment[] = job.transcriptSegments
    .filter((seg) => seg.end > moment.startSec && seg.start < moment.endSec)
    .map((seg) => ({
      start: Math.max(0, Number((seg.start - moment.startSec).toFixed(2))),
      end: Math.min(moment.durationSec, Number((seg.end - moment.startSec).toFixed(2))),
      text: seg.text,
    }))
    .filter((seg) => seg.end > seg.start && seg.text.trim());

  try {
    const rendered = await renderClipWithFfmpeg({
      exportId,
      inputVideoPath,
      startSec: moment.startSec,
      endSec: moment.endSec,
      aspectRatio: opts.aspectRatio,
      cropOffsetX: 0,
      zoom: 1,
      framingMode: opts.framingMode,
      subtitleStyle: opts.subtitleStyle as SubtitleStylePreset,
      subtitleSegments,
      textOverlay: opts.textOverlay || '',
      burnSubtitles: opts.burnSubtitles && subtitleSegments.length > 0,
      preset: (process.env.FFMPEG_PRESET as 'ultrafast' | 'veryfast' | 'fast' | 'medium') || 'veryfast',
    });

    if (!fs.existsSync(rendered.outputPath) || rendered.fileSizeBytes <= 0) {
      throw new Error('FFmpeg did not create a valid non-empty MP4 output file.');
    }

    const fileUrl = `/api/files/exports/${rendered.filename}`;
    const downloadUrl = `/api/files/exports/${rendered.filename}?download=1`;

    moment.renderStatus = 'completed';
    moment.renderedClip = {
      exportId,
      fileUrl,
      downloadUrl,
      srtUrl: rendered.srtUrl,
      vttUrl: rendered.vttUrl,
      aspectRatio: opts.aspectRatio,
      framingMode: opts.framingMode,
      width: rendered.width,
      height: rendered.height,
      fileSizeBytes: rendered.fileSizeBytes,
      durationSec: moment.durationSec,
      createdAt: new Date().toISOString(),
    };
    job.updatedAt = new Date().toISOString();
    persistJobs();

    const store = getStore();
    const clipRecord: ExportedClip = {
      id: exportId,
      candidateId: moment.id,
      mediaId: job.mediaId,
      title: moment.title,
      filename: rendered.filename,
      downloadUrl,
      srtUrl: rendered.srtUrl,
      vttUrl: rendered.vttUrl,
      startSec: moment.startSec,
      endSec: moment.endSec,
      durationSec: moment.durationSec,
      width: rendered.width,
      height: rendered.height,
      aspectRatio: opts.aspectRatio,
      subtitleStyle: opts.subtitleStyle as SubtitleStylePreset,
      textOverlay: opts.textOverlay || '',
      fileSizeBytes: rendered.fileSizeBytes,
      renderedWith: 'ffmpeg',
      status: 'completed',
      createdAt: new Date().toISOString(),
    };
    store.exportedClips = [clipRecord, ...store.exportedClips].slice(0, 120);
    saveStore(store);

    recordFunnelEvent({ event: 'first_clip_generated', path: '/agent', userId: job.userId });
    return { job, moment };
  } catch (err) {
    moment.renderStatus = 'failed';
    moment.renderError = err instanceof Error ? err.message : 'FFmpeg MP4 rendering failed.';
    job.updatedAt = new Date().toISOString();
    persistJobs();
    throw err;
  }
}

export { TimelinePlanSchema };

export function saveSmartTimelinePlan(
  jobId: string,
  input: z.infer<typeof TimelinePlanSchema>
): TimelineEditPlan | null {
  const job = getSmartClipJobForUser(jobId, input.userId);
  if (!job) return null;

  const segments = input.segments.map((s) => {
    const startSec = Number(Math.max(0, Math.min(Math.max(0, job.durationSec - 1.5), s.startSec)).toFixed(1));
    const endSec = Number(Math.min(job.durationSec, Math.max(startSec + 1.5, s.endSec)).toFixed(1));
    return {
      id: s.id || newId('tseg'),
      momentId: s.momentId,
      title: s.title,
      hook: s.hook,
      startSec,
      endSec,
      durationSec: Number((endSec - startSec).toFixed(1)),
      transition: s.transition,
    };
  });

  const plan: TimelineEditPlan = {
    segments,
    aspectRatio: input.aspectRatio,
    framingMode: input.framingMode,
    subtitleStyle: input.subtitleStyle,
    burnSubtitles: input.burnSubtitles,
    hookTitleBanner: input.hookTitleBanner || '',
    colorGrade: input.colorGrade,
    audioNormalize: input.audioNormalize,
    totalDurationSec: Number(segments.reduce((acc, x) => acc + x.durationSec, 0).toFixed(1)),
    updatedAt: new Date().toISOString(),
  };
  job.timelinePlan = plan;
  job.updatedAt = new Date().toISOString();
  persistJobs();
  return plan;
}

export async function renderSmartTimelineVideo(
  jobId: string,
  input: z.infer<typeof TimelinePlanSchema>
): Promise<{ job: SmartClipJob; editedVideo: EditedTimelineVideo }> {
  const job = getSmartClipJobForUser(jobId, input.userId);
  if (!job) throw new Error('Analysis job not found for this account.');

  const savedPlan = saveSmartTimelinePlan(jobId, input);
  if (!savedPlan) throw new Error('Could not save timeline plan.');

  const inputVideoPath = path.join(UPLOADS_DIR, path.basename(job.storedFilename));
  if (!fs.existsSync(inputVideoPath)) {
    throw new Error('The source video file is missing from server storage.');
  }

  job.editedVideoStatus = 'rendering';
  job.editedVideoError = undefined;
  job.updatedAt = new Date().toISOString();
  persistJobs();

  try {
    const edited = await renderTimelineVideoWithFfmpeg({
      exportId: newId('tedit'),
      inputVideoPath,
      plan: savedPlan,
      transcriptSegments: job.transcriptSegments,
      hasAudio: job.hasAudio,
    });

    job.editedVideo = edited;
    job.editedVideoStatus = 'completed';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    const store = getStore();
    store.exportedClips = [
      {
        id: edited.exportId,
        candidateId: job.id,
        mediaId: job.mediaId,
        title: `${job.videoTitle} — Edited Timeline`,
        filename: edited.fileUrl.split('/').pop() || `${edited.exportId}.mp4`,
        downloadUrl: edited.downloadUrl,
        srtUrl: edited.srtUrl,
        vttUrl: edited.vttUrl,
        startSec: savedPlan.segments[0]?.startSec ?? 0,
        endSec: savedPlan.segments[savedPlan.segments.length - 1]?.endSec ?? job.durationSec,
        durationSec: edited.durationSec,
        width: edited.width,
        height: edited.height,
        aspectRatio: edited.aspectRatio,
        subtitleStyle: savedPlan.subtitleStyle,
        textOverlay: savedPlan.hookTitleBanner,
        fileSizeBytes: edited.fileSizeBytes,
        renderedWith: 'ffmpeg' as const,
        status: 'completed' as const,
        createdAt: edited.createdAt,
      },
      ...store.exportedClips,
    ].slice(0, 120);
    saveStore(store);

    recordFunnelEvent({ event: 'first_clip_generated', path: '/agent', userId: job.userId });
    return { job, editedVideo: edited };
  } catch (err) {
    job.editedVideoStatus = 'failed';
    job.editedVideoError = err instanceof Error ? err.message : 'Edited timeline rendering failed.';
    job.updatedAt = new Date().toISOString();
    persistJobs();
    throw err;
  }
}
