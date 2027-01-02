import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { ENV, STORAGE_DIR, UPLOADS_DIR } from '../config/env.ts';
import { getStore, newId, saveStore } from '../config/store.ts';
import { extractAudioSegmentMp3, parseSrtContent, probeVideoFile, renderClipWithFfmpeg } from './ffmpeg.ts';
import { getGroqConfig } from './groq.ts';
import { buildLocalOpenSourceMoments } from './localMomentFallback.ts';
import { buildOpenSourceProviders } from './openSourceLlm.ts';
import { extractYouTubeVideoId, inspectYouTubeUrlMetadata, isValidYouTubeUrl } from './youtube.ts';
import { recordFunnelEvent } from './analyticsStore.ts';
import type { ClipCandidate, ExportedClip, SubtitleStylePreset, TranscriptSegment } from '../../src/types.ts';

const JOBS_FILE = path.join(STORAGE_DIR, 'channel_analysis_jobs.json');

export type DurationPreset = '15-30' | '30-45' | '45-60' | '60-90';
export type MonetizationSuitability = 'advertiser_friendly' | 'needs_review' | 'limited_risk';

export interface ViralScoreBreakdown {
  hookStrength: number; // 25%
  emotionalEngagement: number; // 20%
  informationValue: number; // 20%
  storytelling: number; // 15%
  standaloneContext: number; // 10%
  audienceRelevance: number; // 10%
}

export interface ChannelViralMoment {
  id: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  hook: string;
  title: string;
  description: string;
  tags: string[];
  searchKeywords: string[];
  thumbnailText: string;
  suggestedPlatform: 'YouTube Shorts' | 'Instagram Reels' | 'TikTok' | 'YouTube Long-Form';
  suggestedAudience: string;
  viralScore: number;
  scoreBreakdown: ViralScoreBreakdown;
  monetizationSuitability: MonetizationSuitability;
  originalityNote: string;
  copyrightRiskNote: string;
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
    framingMode: 'smart_crop' | 'fit_blur';
    width: number;
    height: number;
    fileSizeBytes: number;
    durationSec: number;
    createdAt: string;
  };
}

export type ChannelJobStatus =
  | 'queued'
  | 'fetching_metadata'
  | 'extracting_transcript'
  | 'analyzing_moments'
  | 'ready_for_review'
  | 'failed';

export interface ChannelAnalysisJob {
  id: string;
  userId: string;
  videoUrl: string;
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  description: string;
  durationSec: number;
  durationPrecision: 'exact' | 'estimated';
  durationPreset: DurationPreset;
  language: 'auto' | 'english' | 'hindi' | 'hinglish';
  clipCount: number;
  linkedMediaId?: string;
  manualTranscript?: string;
  transcriptSource: 'whisper_audio' | 'user_transcript' | 'chapters_and_metadata' | 'none';
  transcriptSegments: TranscriptSegment[];
  analysisSources: string[];
  modelUsed: string;
  status: ChannelJobStatus;
  progress: number;
  stageMessage: string;
  error?: string;
  moments: ChannelViralMoment[];
  createdAt: string;
  updatedAt: string;
}

export const StartAnalysisJobSchema = z.object({
  userId: z.string().trim().max(120).optional().default('guest'),
  videoUrl: z.string().trim().min(8).max(1200),
  title: z.string().trim().max(300).optional(),
  channelName: z.string().trim().max(200).optional(),
  thumbnailUrl: z.string().trim().max(1000).optional(),
  description: z.string().trim().max(4000).optional(),
  durationSec: z.coerce.number().min(0).max(36000).optional(),
  durationPreset: z.enum(['15-30', '30-45', '45-60', '60-90']).default('30-45'),
  language: z.enum(['auto', 'english', 'hindi', 'hinglish']).default('auto'),
  clipCount: z.coerce.number().int().min(2).max(10).default(5),
  linkedMediaId: z.string().trim().max(120).optional(),
  manualTranscript: z.string().trim().max(30000).optional(),
});

export const RenderMomentSchema = z.object({
  userId: z.string().trim().max(120).optional().default('guest'),
  linkedMediaId: z.string().trim().max(120).optional(),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']).default('9:16'),
  framingMode: z.enum(['smart_crop', 'fit_blur']).default('fit_blur'),
  subtitleStyle: z
    .enum(['clean', 'bold', 'gaming', 'minimal', 'highlighted'])
    .default('bold'),
  burnSubtitles: z.boolean().default(true),
  textOverlay: z.string().trim().max(80).optional().default(''),
});

const jobsMap = new Map<string, ChannelAnalysisJob>();
let loadedFromDisk = false;

function ensureLoaded() {
  if (loadedFromDisk) return;
  loadedFromDisk = true;
  try {
    if (!fs.existsSync(JOBS_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8')) as ChannelAnalysisJob[];
    if (Array.isArray(raw)) {
      for (const j of raw) {
        if (j?.id) {
          // Recover jobs interrupted by server restart honestly
          if (
            j.status === 'queued' ||
            j.status === 'fetching_metadata' ||
            j.status === 'extracting_transcript' ||
            j.status === 'analyzing_moments'
          ) {
            j.status = 'failed';
            j.error = 'Server restarted while analyzing. Click Retry to resume.';
            j.stageMessage = 'Interrupted by restart';
          }
          jobsMap.set(j.id, j);
        }
      }
    }
  } catch {
    // Ignore corrupt cache file
  }
}

function persistJobs() {
  try {
    const all = Array.from(jobsMap.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 60);
    fs.writeFileSync(JOBS_FILE, JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

function sanitizeUserId(uid?: string): string {
  const clean = (uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return clean || 'guest';
}

function presetToBounds(preset: DurationPreset): { minSec: number; maxSec: number; targetSec: number } {
  switch (preset) {
    case '15-30':
      return { minSec: 15, maxSec: 30, targetSec: 24 };
    case '45-60':
      return { minSec: 45, maxSec: 60, targetSec: 52 };
    case '60-90':
      return { minSec: 60, maxSec: 90, targetSec: 75 };
    case '30-45':
    default:
      return { minSec: 30, maxSec: 45, targetSec: 38 };
  }
}

function computeWeightedViralScore(b: ViralScoreBreakdown): number {
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(n) ? n : 60)));
  const weighted =
    clamp(b.hookStrength) * 0.25 +
    clamp(b.emotionalEngagement) * 0.2 +
    clamp(b.informationValue) * 0.2 +
    clamp(b.storytelling) * 0.15 +
    clamp(b.standaloneContext) * 0.1 +
    clamp(b.audienceRelevance) * 0.1;
  return Math.max(0, Math.min(100, Math.round(weighted)));
}

function parseIsoDurationSec(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

function parseChaptersFromDescription(text: string): Array<{ timeSec: number; label: string }> {
  const chapters: Array<{ timeSec: number; label: string }> = [];
  const seen = new Set<number>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.length > 140) continue;
    const m = line.match(/^(?:[-*•]\s*)?(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—|:)]?\s*(.+)$/);
    if (!m) continue;
    const parts = m[1].split(':').map(Number);
    const sec =
      parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
    const label = m[2].replace(/^[\s\-–—|:]+/, '').trim();
    if (!label || seen.has(sec)) continue;
    seen.add(sec);
    chapters.push({ timeSec: sec, label: label.slice(0, 90) });
  }
  return chapters.sort((a, b) => a.timeSec - b.timeSec);
}

function parsePlainTextIntoSegments(text: string, durationSec: number): TranscriptSegment[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.includes('-->')) {
    const parsed = parseSrtContent(clean);
    if (parsed.length > 0) return parsed;
  }
  const sentences = clean
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
  if (sentences.length === 0) return [];
  const estTotal = durationSec > 0 ? durationSec : Math.max(60, Math.round((clean.split(/\s+/).length / 140) * 60));
  const step = estTotal / sentences.length;
  return sentences.map((s, i) => ({
    start: Number((i * step).toFixed(2)),
    end: Number(Math.min(estTotal, (i + 1) * step).toFixed(2)),
    text: s,
  }));
}

async function transcribeViaGroqWhisper(audioPath: string, language: string): Promise<TranscriptSegment[]> {
  const cfg = getGroqConfig();
  if (!cfg.apiKey) return [];
  const audioBuf = fs.readFileSync(audioPath);
  const blob = new Blob([audioBuf], { type: 'audio/mpeg' });
  const form = new FormData();
  form.append('file', blob, 'audio.mp3');
  form.append('model', cfg.whisperModel || 'whisper-large-v3-turbo');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');
  if (language === 'hindi') form.append('language', 'hi');
  else if (language === 'english') form.append('language', 'en');

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}` },
    body: form,
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    throw new Error(`Groq Whisper returned HTTP ${res.status}.`);
  }
  const json = (await res.json()) as {
    segments?: Array<{ start: number; end: number; text: string }>;
    text?: string;
  };
  if (Array.isArray(json.segments) && json.segments.length > 0) {
    return json.segments
      .filter((s) => s.text?.trim())
      .map((s) => ({
        start: Number(Number(s.start || 0).toFixed(2)),
        end: Number(Number(s.end || s.start + 2).toFixed(2)),
        text: s.text.trim(),
      }));
  }
  if (json.text?.trim()) {
    return parsePlainTextIntoSegments(json.text, 0);
  }
  return [];
}

function parseJsonObjectFromLlm(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  // Support bare JSON arrays returned by some open-source models
  const tryParse = (candidate: string): Record<string, unknown> | null => {
    const repaired = candidate.replace(/,\s*([}\]])/g, '$1');
    try {
      const val = JSON.parse(repaired) as unknown;
      if (Array.isArray(val)) return { moments: val };
      if (val && typeof val === 'object') return val as Record<string, unknown>;
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const firstObj = cleaned.indexOf('{');
  const lastObj = cleaned.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    const parsedObj = tryParse(cleaned.slice(firstObj, lastObj + 1));
    if (parsedObj) return parsedObj;
  }

  const firstArr = cleaned.indexOf('[');
  const lastArr = cleaned.lastIndexOf(']');
  if (firstArr !== -1 && lastArr > firstArr) {
    const parsedArr = tryParse(cleaned.slice(firstArr, lastArr + 1));
    if (parsedArr) return parsedArr;
  }

  throw new Error('AI response did not return valid JSON.');
}

async function callAiForViralMoments(params: {
  job: ChannelAnalysisJob;
  chapters: Array<{ timeSec: number; label: string }>;
  bounds: { minSec: number; maxSec: number; targetSec: number };
}): Promise<{ modelUsed: string; moments: ChannelViralMoment[]; sourceLabel: string }> {
  const { job, chapters, bounds } = params;

  const transcriptPreview = job.transcriptSegments
    .slice(0, 120)
    .map((s) => `[${Math.floor(s.start)}s-${Math.ceil(s.end)}s] ${s.text}`)
    .join('\n')
    .slice(0, 9500);

  const chapterText = chapters.length
    ? chapters.map((c) => `[${c.timeSec}s] ${c.label}`).join('\n')
    : 'No explicit chapters found in description.';

  const langDirective =
    job.language === 'hindi'
      ? 'Write titles, hooks, and descriptions in natural Hindi (or Romanized Hindi).'
      : job.language === 'hinglish'
      ? 'Write titles, hooks, and descriptions in punchy Hinglish (Hindi + English creator style).'
      : job.language === 'english'
      ? 'Write titles, hooks, and descriptions in crisp English.'
      : 'Match the language of the video title and transcript.';

  const systemPrompt =
    'You are a senior short-form viral video editor and monetization compliance reviewer. ' +
    'Never invent quotes or fabricate spoken claims. Never claim guaranteed virality or guaranteed monetization. ' +
    'Return ONLY a single valid JSON object following the exact schema.';

  const userPrompt = [
    `Identify the top ${job.clipCount} standalone short-form clip moments for this video.`,
    `Title: ${job.title}`,
    `Channel: ${job.channelName}`,
    `Video Duration: ${job.durationSec}s (${job.durationPrecision})`,
    `Required Clip Length: ${bounds.minSec}s to ${bounds.maxSec}s (target ~${bounds.targetSec}s)`,
    `Transcript Source: ${job.transcriptSource}`,
    langDirective,
    '',
    'Chapters:',
    chapterText,
    '',
    job.description ? `Description excerpt:\n${job.description.slice(0, 1600)}` : '',
    '',
    transcriptPreview
      ? `Timestamped Transcript:\n${transcriptPreview}`
      : 'No audio transcript available yet — anchor timestamps accurately to real chapters or logical story segments across 0 to Duration seconds, and note clearly in originalityNote/reason that transcript review is recommended before final export.',
    '',
    'SCORING RUBRIC (0-100 integers each):',
    '- hookStrength (weight 25%): grabs attention in first 3s, creates curiosity',
    '- emotionalEngagement (weight 20%): humor, excitement, motivation, relatability',
    '- informationValue (weight 20%): useful tips, insight, interesting facts',
    '- storytelling (weight 15%): clear setup, tension, payoff',
    '- standaloneContext (weight 10%): understandable without watching the full video',
    '- audienceRelevance (weight 10%): shareability and niche appeal',
    '',
    'Return JSON:',
    '{',
    '  "moments": [',
    '    {',
    '      "startSec": 45,',
    '      "endSec": 82,',
    '      "hook": "Opening hook line preserving original meaning",',
    '      "title": "Scroll-stopping title",',
    '      "description": "1-2 sentence social caption",',
    '      "tags": ["tag1", "tag2", "tag3"],',
    '      "searchKeywords": ["keyword 1", "keyword 2"],',
    '      "thumbnailText": "3-5 WORD HOOK",',
    '      "suggestedPlatform": "YouTube Shorts | Instagram Reels | TikTok | YouTube Long-Form",',
    '      "suggestedAudience": "target viewer niche",',
    '      "scoreBreakdown": {',
    '        "hookStrength": 88,',
    '        "emotionalEngagement": 82,',
    '        "informationValue": 78,',
    '        "storytelling": 85,',
    '        "standaloneContext": 80,',
    '        "audienceRelevance": 84',
    '      },',
    '      "monetizationSuitability": "advertiser_friendly | needs_review | limited_risk",',
    '      "originalityNote": "short originality assessment",',
    '      "copyrightRiskNote": "short third-party/music risk note",',
    '      "reason": "why this moment stands out"',
    '    }',
    '  ]',
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  const providers = buildOpenSourceProviders({
    systemPrompt,
    userPrompt,
    temperature: 0.35,
    maxTokens: 2048,
    jsonMode: true,
    timeoutMs: 26000,
  });

  const normalizeMoments = (rawList: unknown[]): ChannelViralMoment[] => {
    const out: ChannelViralMoment[] = [];
    const maxDur = Math.max(30, job.durationSec);

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      let startSec = Math.max(0, Number(obj.startSec ?? obj.start_time ?? 0));
      let endSec = Number(obj.endSec ?? obj.end_time ?? startSec + bounds.targetSec);

      if (!Number.isFinite(startSec)) startSec = 0;
      if (!Number.isFinite(endSec) || endSec <= startSec) endSec = startSec + bounds.targetSec;

      startSec = Math.min(startSec, Math.max(0, maxDur - 12));
      endSec = Math.min(maxDur, Math.max(startSec + 10, endSec));

      // Prevent duplicate/heavy overlap (>50%)
      const overlaps = out.some((m) => {
        const inter = Math.max(0, Math.min(m.endSec, endSec) - Math.max(m.startSec, startSec));
        const minLen = Math.min(m.endSec - m.startSec, endSec - startSec);
        return minLen > 0 && inter / minLen > 0.5;
      });
      if (overlaps) continue;

      const sbRaw = (obj.scoreBreakdown ?? {}) as Record<string, unknown>;
      const scoreBreakdown: ViralScoreBreakdown = {
        hookStrength: Math.max(0, Math.min(100, Math.round(Number(sbRaw.hookStrength ?? 78)))),
        emotionalEngagement: Math.max(0, Math.min(100, Math.round(Number(sbRaw.emotionalEngagement ?? 74)))),
        informationValue: Math.max(0, Math.min(100, Math.round(Number(sbRaw.informationValue ?? 75)))),
        storytelling: Math.max(0, Math.min(100, Math.round(Number(sbRaw.storytelling ?? 72)))),
        standaloneContext: Math.max(0, Math.min(100, Math.round(Number(sbRaw.standaloneContext ?? 76)))),
        audienceRelevance: Math.max(0, Math.min(100, Math.round(Number(sbRaw.audienceRelevance ?? 79)))),
      };

      const monRaw = String(obj.monetizationSuitability ?? obj.monetization_suitability ?? 'needs_review');
      const monetizationSuitability: MonetizationSuitability =
        monRaw === 'advertiser_friendly' || monRaw === 'limited_risk' ? monRaw : 'needs_review';

      const platRaw = String(obj.suggestedPlatform ?? 'YouTube Shorts');
      const suggestedPlatform: ChannelViralMoment['suggestedPlatform'] =
        platRaw === 'Instagram Reels' || platRaw === 'TikTok' || platRaw === 'YouTube Long-Form'
          ? platRaw
          : 'YouTube Shorts';

      out.push({
        id: newId('cvm'),
        startSec: Number(startSec.toFixed(1)),
        endSec: Number(endSec.toFixed(1)),
        durationSec: Number((endSec - startSec).toFixed(1)),
        hook: String(obj.hook || `Watch what happens at ${Math.floor(startSec)}s`).slice(0, 220),
        title: String(obj.title || `Highlight #${out.length + 1}`).slice(0, 120),
        description: String(obj.description || '').slice(0, 500),
        tags: Array.isArray(obj.tags) ? obj.tags.slice(0, 10).map(String) : [],
        searchKeywords: Array.isArray(obj.searchKeywords) ? obj.searchKeywords.slice(0, 8).map(String) : [],
        thumbnailText: String(obj.thumbnailText || 'DON’T MISS THIS').slice(0, 48),
        suggestedPlatform,
        suggestedAudience: String(obj.suggestedAudience || 'Short-form video viewers').slice(0, 120),
        viralScore: computeWeightedViralScore(scoreBreakdown),
        scoreBreakdown,
        monetizationSuitability,
        originalityNote: String(
          obj.originalityNote || 'Review original commentary and ensure added creative value before publishing.'
        ).slice(0, 260),
        copyrightRiskNote: String(
          obj.copyrightRiskNote || 'Verify you have rights to reuse this footage and any background audio.'
        ).slice(0, 260),
        reason: String(obj.reason || 'Strong standalone pacing and clear viewer payoff.').slice(0, 320),
        reviewStatus: 'pending',
        renderStatus: 'idle',
      });
    }

    return out.sort((a, b) => b.viralScore - a.viralScore);
  };

  const providerErrors: string[] = [];

  for (const provider of providers) {
    if (!provider.available) continue;
    try {
      const res = await provider.run();
      if (!res.text.trim()) {
        providerErrors.push(`${provider.label}: empty response`);
        continue;
      }
      const parsed = parseJsonObjectFromLlm(res.text);
      const rawArray = Array.isArray(parsed.moments)
        ? parsed.moments
        : Array.isArray(parsed.clips)
        ? parsed.clips
        : Array.isArray(parsed.results)
        ? parsed.results
        : [];
      const moments = normalizeMoments(rawArray);
      if (moments.length > 0) {
        return {
          modelUsed: res.modelUsed,
          moments,
          sourceLabel: `${provider.label} (${res.modelUsed})`,
        };
      }
      providerErrors.push(`${provider.label}: returned 0 usable moments`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const shortMsg = msg.replace(/\s+/g, ' ').slice(0, 120);
      providerErrors.push(`${provider.label}: ${shortMsg}`);
    }
  }

  console.info(
    `[channelAnalysisJobs] Using local open-source extractor (remote providers skipped: ${providerErrors.length > 0 ? providerErrors.slice(0, 5).join('; ') : 'none available'}).`
  );
  const local = buildLocalOpenSourceMoments({
    videoTitle: job.title,
    durationSec: job.durationSec || bounds.maxSec,
    minSec: bounds.minSec,
    maxSec: bounds.maxSec,
    targetSec: bounds.targetSec,
    clipCount: job.clipCount,
    segments: job.transcriptSegments,
    scenes: [],
    visionInsights: [],
  });
  const localNormalized = normalizeMoments(
    local.moments.map((m) => ({
      startSec: m.start_time,
      endSec: m.end_time,
      hook: m.hook,
      title: m.title,
      description: m.description,
      tags: m.hashtags,
      searchKeywords: m.seo_keywords,
      thumbnailText: m.thumbnail_text,
      suggestedPlatform: m.suggested_platform,
      suggestedAudience: m.suggested_audience,
      scoreBreakdown: {
        hookStrength: m.hook_score,
        emotionalEngagement: m.emotion_score,
        informationValue: m.information_score,
        storytelling: m.storytelling_score,
        standaloneContext: m.standalone_context,
        audienceRelevance: m.audience_relevance,
      },
      monetizationSuitability: m.monetization_suitability,
      originalityNote: m.originality_note,
      copyrightRiskNote: 'Verify third-party audio/visual rights before monetizing.',
      reason: m.reason,
    }))
  );
  if (localNormalized.length > 0) {
    return {
      modelUsed: local.modelUsed,
      moments: localNormalized,
      sourceLabel: `Local Open-Source Extractor (${local.modelUsed})`,
    };
  }

  const detail = providerErrors.length ? ` (${providerErrors.slice(0, 3).join('; ')})` : '';
  throw new Error(
    `Open-source AI providers are temporarily unavailable or rate-limited${detail}. Tap Retry in ~30–45 seconds, or set LOCAL_LLM_BASE_URL / GROQ_API_KEY / MISTRAL_API_KEY / HF_TOKEN on the server.`
  );
}

async function runJobPipeline(jobId: string): Promise<void> {
  const job = jobsMap.get(jobId);
  if (!job) return;

  try {
    // Stage 1: Fetching rich metadata
    job.status = 'fetching_metadata';
    job.progress = 18;
    job.stageMessage = 'Fetching video metadata, duration, and description chapters…';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    let description = job.description || '';
    if (isValidYouTubeUrl(job.videoUrl)) {
      const meta = await inspectYouTubeUrlMetadata(job.videoUrl).catch(() => null);
      if (meta) {
        job.videoId = meta.videoId || job.videoId;
        job.title = meta.title || job.title;
        job.channelName = meta.channelName || job.channelName;
        job.thumbnailUrl = meta.thumbnailUrl || job.thumbnailUrl;
        if (meta.description && meta.description.length > description.length) {
          description = meta.description;
        }
        job.analysisSources.push('YouTube oEmbed');
      }

      const ytKey = (process.env.YOUTUBE_API_KEY || ENV.YOUTUBE_API_KEY).trim();
      if (ytKey && job.videoId) {
        try {
          const dRes = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${encodeURIComponent(job.videoId)}&key=${ytKey}`,
            { signal: AbortSignal.timeout(8000) }
          );
          if (dRes.ok) {
            const dJson = (await dRes.json()) as {
              items?: Array<{
                snippet?: { description?: string; title?: string; channelTitle?: string };
                contentDetails?: { duration?: string; contentRating?: { ytRating?: string } };
                status?: { privacyStatus?: string };
              }>;
            };
            const item = dJson.items?.[0];
            if (!item) {
              throw new Error('This video is private, deleted, or unavailable.');
            }
            if (item.status?.privacyStatus && item.status.privacyStatus !== 'public') {
              throw new Error(`This video is "${item.status.privacyStatus}" and cannot be analyzed.`);
            }
            if (item.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted') {
              throw new Error('Age-restricted videos are not eligible for automatic analysis.');
            }
            if (item.snippet?.description) description = item.snippet.description.slice(0, 4000);
            if (item.snippet?.title) job.title = item.snippet.title;
            if (item.snippet?.channelTitle) job.channelName = item.snippet.channelTitle;
            if (item.contentDetails?.duration) {
              const sec = parseIsoDurationSec(item.contentDetails.duration);
              if (sec > 0) {
                job.durationSec = sec;
                job.durationPrecision = 'exact';
              }
            }
            job.analysisSources.push('YouTube Data API v3');
          }
        } catch (err) {
          if (err instanceof Error && /private|deleted|age-restricted/i.test(err.message)) {
            throw err;
          }
        }
      }
    }
    job.description = description;

    // Stage 2: Extract real transcript (Authorized media Whisper -> User transcript -> Chapters)
    job.status = 'extracting_transcript';
    job.progress = 42;
    job.stageMessage = 'Extracting timestamped transcript & detecting chapter markers…';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    const store = getStore();
    const linkedMedia = job.linkedMediaId
      ? store.media.find((m) => m.id === job.linkedMediaId)
      : undefined;

    const linkedStoredName = linkedMedia?.storedFilename ? path.basename(linkedMedia.storedFilename) : '';
    if (linkedMedia && linkedStoredName && fs.existsSync(path.join(UPLOADS_DIR, linkedStoredName))) {
      const fullMediaPath = path.join(UPLOADS_DIR, linkedStoredName);
      const probed = await probeVideoFile(fullMediaPath).catch(() => null);
      if (probed && probed.durationSec > 0) {
        job.durationSec = probed.durationSec;
        job.durationPrecision = 'exact';
      }

      // Check if library media already has a saved transcript first
      const existingTr = store.transcripts.find((t) => t.mediaId === linkedMedia.id);
      if (existingTr && existingTr.segments.length > 0) {
        job.transcriptSegments = existingTr.segments;
        job.transcriptSource = 'whisper_audio';
        job.analysisSources.push('Authorized Library Transcript');
      } else if (probed?.hasAudio && getGroqConfig().apiKey) {
        const tempAudioId = newId('ch_aud');
        let mp3Path = '';
        try {
          mp3Path = await extractAudioSegmentMp3(fullMediaPath, tempAudioId, Math.min(600, Math.ceil(job.durationSec || 600)));
          const segs = await transcribeViaGroqWhisper(mp3Path, job.language);
          if (segs.length > 0) {
            job.transcriptSegments = segs;
            job.transcriptSource = 'whisper_audio';
            job.analysisSources.push('FFmpeg Audio + Groq Whisper');
          }
        } catch (err) {
          job.analysisSources.push(
            `Whisper skipped (${err instanceof Error ? err.message.slice(0, 60) : 'unavailable'})`
          );
        } finally {
          if (mp3Path && fs.existsSync(mp3Path)) {
            try {
              fs.unlinkSync(mp3Path);
            } catch {
              // Ignore temp cleanup error
            }
          }
        }
      }
    }

    if (job.transcriptSegments.length === 0 && job.manualTranscript?.trim()) {
      const segs = parsePlainTextIntoSegments(job.manualTranscript, job.durationSec);
      if (segs.length > 0) {
        job.transcriptSegments = segs;
        job.transcriptSource = 'user_transcript';
        job.analysisSources.push('Creator Transcript / SRT');
      }
    }

    const chapters = parseChaptersFromDescription(description);
    if (chapters.length > 0) {
      job.analysisSources.push(`Description Chapters (${chapters.length})`);
    }
    if (job.transcriptSegments.length === 0 && chapters.length > 0) {
      job.transcriptSource = 'chapters_and_metadata';
    }

    if (!job.durationSec || job.durationSec <= 0) {
      const maxCh = chapters.reduce((m, c) => Math.max(m, c.timeSec), 0);
      const maxSeg = job.transcriptSegments.reduce((m, s) => Math.max(m, s.end), 0);
      job.durationSec = Math.max(120, maxCh > 0 ? maxCh + 90 : maxSeg > 0 ? Math.ceil(maxSeg) : 480);
      job.durationPrecision = maxSeg > 0 ? 'exact' : 'estimated';
    }

    // Stage 3: AI Viral Moment Detection & 6-Factor Weighted Scoring
    job.status = 'analyzing_moments';
    job.progress = 72;
    job.stageMessage = 'Scoring hooks, emotional value, storytelling & monetization suitability…';
    job.updatedAt = new Date().toISOString();
    persistJobs();

    const bounds = presetToBounds(job.durationPreset);
    const aiResult = await callAiForViralMoments({ job, chapters, bounds });

    job.modelUsed = aiResult.modelUsed;
    job.analysisSources.push(aiResult.sourceLabel);
    job.moments = aiResult.moments;
    job.status = 'ready_for_review';
    job.progress = 100;
    job.stageMessage = `Found ${aiResult.moments.length} ranked moments ready for review & MP4 export.`;
    job.updatedAt = new Date().toISOString();
    persistJobs();
    recordFunnelEvent({ event: 'analysis_completed', path: '/agent', userId: job.userId });

    // Also mirror scored candidates into StudioStore so Clip Candidates view stays in sync
    if (linkedMedia) {
      const nowIso = new Date().toISOString();
      const newCands: ClipCandidate[] = aiResult.moments.slice(0, 6).map((m, idx) => ({
        id: m.id,
        mediaId: linkedMedia.id,
        clipNumber: idx + 1,
        title: m.title,
        hookLine: m.hook,
        category: 'story',
        language: job.language === 'auto' ? 'english' : job.language,
        startSec: m.startSec,
        endSec: m.endSec,
        durationSec: m.durationSec,
        originalDialogue: m.hook,
        viralScore: m.viralScore,
        confidenceScore: m.viralScore,
        breakdown: {
          hookStrength: Math.round((m.scoreBreakdown.hookStrength / 100) * 20),
          entertainment: Math.round((m.scoreBreakdown.emotionalEngagement / 100) * 20),
          curiosity: Math.round((m.scoreBreakdown.informationValue / 100) * 15),
          retentionPotential: Math.round((m.scoreBreakdown.storytelling / 100) * 15),
          emotionalImpact: Math.round((m.scoreBreakdown.emotionalEngagement / 100) * 10),
          relatability: Math.round((m.scoreBreakdown.audienceRelevance / 100) * 10),
          standaloneClarity: Math.round((m.scoreBreakdown.standaloneContext / 100) * 10),
        },
        explanation: m.reason,
        weaknesses: m.copyrightRiskNote,
        editingSuggestions: m.originalityNote,
        modelUsed: aiResult.modelUsed,
        thumbnailUrl: job.thumbnailUrl || undefined,
        status: 'pending',
        createdAt: nowIso,
      }));
      store.candidates = [...newCands, ...store.candidates].slice(0, 200);
      saveStore(store);
    }
  } catch (err) {
    job.status = 'failed';
    job.error = err instanceof Error ? err.message : 'Analysis pipeline failed unexpectedly.';
    job.stageMessage = 'Analysis failed — see error details and retry.';
    job.updatedAt = new Date().toISOString();
    persistJobs();
  }
}

export function startChannelVideoAnalysisJob(input: z.infer<typeof StartAnalysisJobSchema>): ChannelAnalysisJob {
  ensureLoaded();
  const userId = sanitizeUserId(input.userId);
  const videoId = isValidYouTubeUrl(input.videoUrl) ? extractYouTubeVideoId(input.videoUrl) || '' : '';

  const job: ChannelAnalysisJob = {
    id: newId('cjob'),
    userId,
    videoUrl: input.videoUrl.trim(),
    videoId,
    title: input.title || 'YouTube Video',
    channelName: input.channelName || 'YouTube Creator',
    thumbnailUrl: input.thumbnailUrl || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : ''),
    description: input.description || '',
    durationSec: input.durationSec && input.durationSec > 0 ? Math.round(input.durationSec) : 0,
    durationPrecision: input.durationSec && input.durationSec > 0 ? 'exact' : 'estimated',
    durationPreset: input.durationPreset,
    language: input.language,
    clipCount: input.clipCount,
    linkedMediaId: input.linkedMediaId || undefined,
    manualTranscript: input.manualTranscript || undefined,
    transcriptSource: 'none',
    transcriptSegments: [],
    analysisSources: [],
    modelUsed: '',
    status: 'queued',
    progress: 5,
    stageMessage: 'Queued for background analysis…',
    moments: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  jobsMap.set(job.id, job);
  persistJobs();

  // Execute asynchronously so HTTP response returns immediately (202 Accepted)
  setImmediate(() => {
    void runJobPipeline(job.id);
  });

  return job;
}

export function listChannelAnalysisJobs(userId?: string): ChannelAnalysisJob[] {
  ensureLoaded();
  const cleanUid = sanitizeUserId(userId);
  return Array.from(jobsMap.values())
    .filter((j) => cleanUid === 'guest' || j.userId === cleanUid)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
}

export function getChannelAnalysisJob(jobId: string): ChannelAnalysisJob | null {
  ensureLoaded();
  return jobsMap.get(jobId) ?? null;
}

export function retryChannelAnalysisJob(jobId: string): ChannelAnalysisJob | null {
  ensureLoaded();
  const job = jobsMap.get(jobId);
  if (!job) return null;
  job.status = 'queued';
  job.progress = 5;
  job.error = undefined;
  job.stageMessage = 'Retrying analysis…';
  job.analysisSources = [];
  job.updatedAt = new Date().toISOString();
  persistJobs();
  setImmediate(() => {
    void runJobPipeline(job.id);
  });
  return job;
}

export function updateMomentReviewStatus(
  jobId: string,
  momentId: string,
  reviewStatus: 'pending' | 'approved' | 'rejected'
): ChannelViralMoment | null {
  ensureLoaded();
  const job = jobsMap.get(jobId);
  const moment = job?.moments.find((m) => m.id === momentId);
  if (!moment || !job) return null;
  moment.reviewStatus = reviewStatus;
  job.updatedAt = new Date().toISOString();
  persistJobs();
  return moment;
}

export function linkMediaToChannelAnalysisJob(
  jobId: string,
  mediaId: string
): ChannelAnalysisJob {
  ensureLoaded();
  const job = jobsMap.get(jobId);
  if (!job) throw new Error('Analysis job not found.');

  const store = getStore();
  const media = store.media.find((m) => m.id === mediaId);
  if (!media) {
    throw new Error('Selected video was not found in My Video Library.');
  }
  if (!media.authorizedSource) {
    throw new Error('Confirm authorization before linking this video file.');
  }
  const storedName = media.storedFilename ? path.basename(media.storedFilename) : '';
  const inputPath = storedName ? path.join(UPLOADS_DIR, storedName) : '';
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error('The uploaded source video file is missing from server storage.');
  }

  job.linkedMediaId = media.id;
  if (media.durationSec && media.durationSec > 0 && job.durationSec <= 0) {
    job.durationSec = media.durationSec;
    job.durationPrecision = 'exact';
  }
  // Clear prior "link an authorized video" errors so the user can render immediately
  for (const m of job.moments) {
    if (m.renderStatus === 'failed' && /link an authorized video|not found|missing/i.test(m.renderError || '')) {
      m.renderStatus = 'idle';
      m.renderError = undefined;
    }
  }
  job.updatedAt = new Date().toISOString();
  persistJobs();
  return job;
}

export async function renderChannelMomentWithFfmpeg(
  jobId: string,
  momentId: string,
  opts: z.infer<typeof RenderMomentSchema>
): Promise<{ job: ChannelAnalysisJob; moment: ChannelViralMoment }> {
  ensureLoaded();
  const job = jobsMap.get(jobId);
  if (!job) throw new Error('Analysis job not found.');
  const moment = job.moments.find((m) => m.id === momentId);
  if (!moment) throw new Error('Moment not found in this job.');

  const mediaId = opts.linkedMediaId || job.linkedMediaId;
  if (!mediaId) {
    throw new Error(
      'Link an authorized video file from My Video Library before generating the MP4 clip. Public YouTube URLs cannot be downloaded directly due to platform terms.'
    );
  }

  const store = getStore();
  const media = store.media.find((m) => m.id === mediaId);
  if (!media) {
    throw new Error('Linked authorized video was not found in My Video Library.');
  }

  const storedName = media.storedFilename ? path.basename(media.storedFilename) : '';
  const inputPath = storedName ? path.join(UPLOADS_DIR, storedName) : '';
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error('The uploaded source video file is missing from server storage.');
  }

  // Remember linked media for future clip renders on this job
  job.linkedMediaId = media.id;
  moment.renderStatus = 'rendering';
  moment.renderError = undefined;
  job.updatedAt = new Date().toISOString();
  persistJobs();

  const exportId = newId('clip');
  const relevantSegments: TranscriptSegment[] = job.transcriptSegments
    .filter((s) => s.end > moment.startSec && s.start < moment.endSec)
    .map((s) => ({
      start: Math.max(0, Number((s.start - moment.startSec).toFixed(2))),
      end: Math.min(moment.durationSec, Number((s.end - moment.startSec).toFixed(2))),
      text: s.text,
    }))
    .filter((s) => s.end > s.start && s.text.trim());

  try {
    const rendered = await renderClipWithFfmpeg({
      exportId,
      inputVideoPath: inputPath,
      startSec: moment.startSec,
      endSec: moment.endSec,
      aspectRatio: opts.aspectRatio,
      cropOffsetX: 0,
      zoom: 1,
      framingMode: opts.framingMode,
      subtitleStyle: opts.subtitleStyle as SubtitleStylePreset,
      subtitleSegments: relevantSegments,
      textOverlay: opts.textOverlay || '',
      burnSubtitles: opts.burnSubtitles && relevantSegments.length > 0,
      preset: 'veryfast',
    });

    if (!fs.existsSync(rendered.outputPath) || rendered.fileSizeBytes <= 0) {
      throw new Error('FFmpeg completed without producing a valid non-empty MP4 file.');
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

    // Also persist into StudioStore exportedClips so Exported Clips page lists it
    const clipRecord: ExportedClip = {
      id: exportId,
      candidateId: moment.id,
      mediaId: media.id,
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
    moment.renderError = err instanceof Error ? err.message : 'FFmpeg clip generation failed.';
    job.updatedAt = new Date().toISOString();
    persistJobs();
    throw err;
  }
}
