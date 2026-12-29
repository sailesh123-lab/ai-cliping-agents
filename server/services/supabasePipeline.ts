import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { z } from 'zod';
import { ENV, FFMPEG_AVAILABLE, FFPROBE_AVAILABLE, ROOT_DIR } from '../config/env.ts';
import { probeVideoFile } from './ffmpeg.ts';
import { tavilySearch } from './tavily.ts';

const execFileAsync = promisify(execFile);

export const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);
const SAFE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;

export function getPipelineConfig() {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const devOwnerId = (process.env.DEV_OWNER_ID || '00000000-0000-0000-0000-000000000001').trim();
  const ollamaBaseUrl = (
    process.env.OLLAMA_BASE_URL ||
    process.env.LOCAL_LLM_BASE_URL ||
    'http://localhost:11434'
  )
    .trim()
    .replace(/\/+$/, '');
  const litellmModel = (process.env.LITELLM_MODEL || 'ollama/qwen3.5:4b').trim();
  const ollamaModelName = litellmModel.replace(/^ollama\//i, '').trim() || 'qwen3.5:4b';
  const mediaDir = path.resolve(ROOT_DIR, process.env.MEDIA_DIR || 'storage/media');
  const maxUploadMb = Math.max(
    10,
    Math.min(4096, Number(process.env.PIPELINE_MAX_UPLOAD_MB || process.env.MAX_UPLOAD_MB || 1024))
  );
  if (!fs.existsSync(mediaDir)) {
    fs.mkdirSync(mediaDir, { recursive: true });
  }
  return {
    supabaseUrl,
    supabaseServiceRoleKey,
    devOwnerId: SAFE_UUID_RE.test(devOwnerId)
      ? devOwnerId
      : '00000000-0000-0000-0000-000000000001',
    ollamaBaseUrl,
    litellmModel,
    ollamaModelName,
    mediaDir,
    maxUploadMb,
  };
}

export class PipelineConfigError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = 'PipelineConfigError';
    this.statusCode = statusCode;
  }
}

export class PipelinePermissionError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = 'PipelinePermissionError';
    this.statusCode = statusCode;
  }
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseAdmin(): SupabaseClient {
  const { supabaseUrl, supabaseServiceRoleKey } = getPipelineConfig();
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    throw new PipelineConfigError(
      'Supabase Postgres is required for this workflow. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your server environment (.env) and run supabase/schema.sql.',
      503
    );
  }
  const key = `${supabaseUrl}::${supabaseServiceRoleKey.length}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedKey = key;
  }
  return cachedClient;
}

export function assertSafeUuid(value: string, label: string): string {
  const v = value.trim();
  if (!SAFE_UUID_RE.test(v)) {
    throw new PipelineConfigError(`Invalid ${label} format.`, 400);
  }
  return v;
}

export function assertHttpUrl(value: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new PipelineConfigError(`Invalid ${label}. Must be a valid http(s) URL.`, 400);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new PipelineConfigError(`Invalid ${label} protocol. Only http and https are allowed.`, 400);
  }
  return parsed.toString();
}

export function resolveSafeMediaPath(...segments: string[]): string {
  const { mediaDir } = getPipelineConfig();
  const baseResolved = path.resolve(mediaDir);
  const target = path.resolve(baseResolved, ...segments);
  if (!target.startsWith(baseResolved + path.sep)) {
    throw new PipelinePermissionError('Blocked unsafe file path outside media directory.', 400);
  }
  return target;
}

// ============================================================================
// Zod Schemas — Exact parity with SaileshGPT schemas.py + Reviewer Queue
// ============================================================================

export const DiscoverRequestSchema = z.object({
  query: z.string().trim().min(2, 'Query must be at least 2 characters.').max(300),
  max_results: z.coerce.number().int().min(1).max(20).default(8),
  youtube_license_filter: z.enum(['any', 'creativeCommon']).default('any'),
});

export const CreateJobRequestSchema = z.object({
  video_id: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .refine((v) => SAFE_VIDEO_ID_RE.test(v), 'Invalid YouTube video ID.'),
  video_url: z.string().trim().min(8).max(1000),
  title: z.string().trim().max(300).default(''),
  channel_title: z.string().trim().max(200).default(''),
});

export const PermissionRequestSchema = z
  .object({
    basis: z.enum(['owner', 'written_permission', 'creative_commons', 'public_domain', 'other']),
    evidence_text: z.string().trim().min(8, 'Provide at least 8 characters of evidence.').max(4000),
    evidence_url: z.string().trim().max(1000).optional().nullable(),
    attested: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (!data.attested) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['attested'],
        message: 'Explicit attestation is required.',
      });
    }
    if (data.basis === 'creative_commons' && !data.evidence_url?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['evidence_url'],
        message: 'Provide a URL showing the Creative Commons license evidence.',
      });
    }
  });

export const ReviewPermissionRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reviewer_note: z.string().trim().max(1000).optional().nullable(),
});

export const ApproveClipRequestSchema = z.object({
  approved: z.boolean(),
  reviewer_note: z.string().trim().max(1000).optional().nullable(),
});

// ============================================================================
// Health Checks — Supabase Postgres + Ollama qwen3.5:4b + FFmpeg
// ============================================================================

function getOllamaRootUrl(raw: string): string {
  return raw.replace(/\/v1\/?$/i, '').replace(/\/+$/, '');
}

export async function checkOllamaStatus(): Promise<{
  reachable: boolean;
  modelReady: boolean;
  baseUrl: string;
  litellmModel: string;
  targetModel: string;
  availableModels: string[];
  message: string;
}> {
  const cfg = getPipelineConfig();
  const root = getOllamaRootUrl(cfg.ollamaBaseUrl);
  try {
    const res = await fetch(`${root}/api/tags`, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) {
      return {
        reachable: false,
        modelReady: false,
        baseUrl: root,
        litellmModel: cfg.litellmModel,
        targetModel: cfg.ollamaModelName,
        availableModels: [],
        message: `Ollama responded with HTTP ${res.status} at ${root}.`,
      };
    }
    const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
    const models = (data.models ?? [])
      .map((m) => String(m.name || m.model || '').trim())
      .filter(Boolean);
    const targetPrefix = cfg.ollamaModelName.split(':')[0].toLowerCase();
    const modelReady = models.some(
      (m) => m.toLowerCase() === cfg.ollamaModelName.toLowerCase() || m.toLowerCase().startsWith(`${targetPrefix}:`)
    );
    return {
      reachable: true,
      modelReady,
      baseUrl: root,
      litellmModel: cfg.litellmModel,
      targetModel: cfg.ollamaModelName,
      availableModels: models,
      message: modelReady
        ? `Connected — ${cfg.ollamaModelName} is ready at ${root}.`
        : `Ollama reachable, but ${cfg.ollamaModelName} is not pulled. Run: ollama pull ${cfg.ollamaModelName}`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'offline';
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(root);
    return {
      reachable: false,
      modelReady: false,
      baseUrl: root,
      litellmModel: cfg.litellmModel,
      targetModel: cfg.ollamaModelName,
      availableModels: [],
      message: isLocal
        ? `Cannot reach ${root} from this host. Run Ollama locally with "ollama pull ${cfg.ollamaModelName}" or set OLLAMA_BASE_URL to a reachable tunnel URL.`
        : `Cannot reach Ollama at ${root} (${reason}).`,
    };
  }
}

export async function getPipelineHealth() {
  const cfg = getPipelineConfig();
  const supabaseConfigured = Boolean(cfg.supabaseUrl && cfg.supabaseServiceRoleKey);
  let supabaseOk = false;
  let supabaseMessage = supabaseConfigured
    ? 'Checking connection...'
    : 'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server .env and run supabase/schema.sql.';

  if (supabaseConfigured) {
    try {
      const sb = getSupabaseAdmin();
      const { error } = await sb.from('clip_jobs').select('id', { count: 'exact', head: true }).limit(1);
      if (error) {
        supabaseMessage = `Connected, but schema check failed: ${error.message}. Run supabase/schema.sql in Supabase SQL Editor.`;
      } else {
        supabaseOk = true;
        supabaseMessage = 'Connected — clip_jobs, permission_records, and clip_candidates ready.';
      }
    } catch (err) {
      supabaseMessage = err instanceof Error ? err.message : 'Supabase connection error.';
    }
  }

  const ollama = await checkOllamaStatus();
  return {
    ok: supabaseOk && ollama.reachable && ollama.modelReady,
    review_required: true,
    model: cfg.litellmModel,
    auth_mode: 'dev_owner_id_unless_jwt',
    supabase: {
      configured: supabaseConfigured,
      connected: supabaseOk,
      message: supabaseMessage,
    },
    ollama,
    ffmpeg: {
      available: FFMPEG_AVAILABLE,
      ffprobeAvailable: FFPROBE_AVAILABLE,
    },
    youtubeApiConfigured: Boolean((process.env.YOUTUBE_API_KEY || ENV.YOUTUBE_API_KEY).trim()),
    tavilyConfigured: Boolean((process.env.TAVILY_API_KEY || ENV.TAVILY_API_KEY).trim()),
    max_upload_mb: cfg.maxUploadMb,
  };
}

// ============================================================================
// Discovery — Metadata only (YouTube Data API v3 + Creative Commons + Tavily)
// ============================================================================

export interface PipelineDiscoveryItem {
  source: 'youtube_api' | 'tavily';
  video_id: string;
  video_url: string;
  title: string;
  channel_title: string;
  published_at: string;
  thumbnail_url: string;
  description: string;
  license_signal: string;
}

function extractYtId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const idx = parts.findIndex((p) => p === 'shorts' || p === 'live' || p === 'embed');
      if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
    }
  } catch {
    // ignore
  }
  return null;
}

export async function discoverSources(
  query: string,
  maxResults: number,
  licenseFilter: 'any' | 'creativeCommon'
): Promise<{
  query: string;
  license_filter: string;
  disclaimer: string;
  results: PipelineDiscoveryItem[];
  sources_used: string[];
}> {
  const results: PipelineDiscoveryItem[] = [];
  const sourcesUsed: string[] = [];
  const seen = new Set<string>();
  const errors: string[] = [];

  const ytKey = (process.env.YOUTUBE_API_KEY || ENV.YOUTUBE_API_KEY).trim();
  if (ytKey) {
    try {
      const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
      searchUrl.searchParams.set('part', 'snippet');
      searchUrl.searchParams.set('type', 'video');
      searchUrl.searchParams.set('q', query);
      searchUrl.searchParams.set('maxResults', String(Math.min(20, Math.max(1, maxResults))));
      searchUrl.searchParams.set('order', 'relevance');
      if (licenseFilter === 'creativeCommon') {
        searchUrl.searchParams.set('videoLicense', 'creativeCommon');
      }
      searchUrl.searchParams.set('key', ytKey);

      const res = await fetch(searchUrl, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`YouTube Data API (${res.status}): ${text.slice(0, 180)}`);
      }
      const json = (await res.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            publishedAt?: string;
            description?: string;
            thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
          };
        }>;
      };
      for (const item of json.items ?? []) {
        const vid = item.id?.videoId;
        if (!vid || seen.has(vid)) continue;
        seen.add(vid);
        results.push({
          source: 'youtube_api',
          video_id: vid,
          video_url: `https://www.youtube.com/watch?v=${vid}`,
          title: item.snippet?.title || 'YouTube Video',
          channel_title: item.snippet?.channelTitle || 'Unknown Channel',
          published_at: (item.snippet?.publishedAt || '').slice(0, 10),
          thumbnail_url:
            item.snippet?.thumbnails?.high?.url ||
            item.snippet?.thumbnails?.medium?.url ||
            `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          description: (item.snippet?.description || '').slice(0, 260),
          license_signal:
            licenseFilter === 'creativeCommon'
              ? 'Creative Commons filter signal — verify actual license & attribution'
              : 'Standard / unverified — requires permission evidence',
        });
      }
      sourcesUsed.push('youtube_api');
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'YouTube API failed');
    }
  }

  const tavilyKey = (process.env.TAVILY_API_KEY || ENV.TAVILY_API_KEY).trim();
  if (tavilyKey && results.length < maxResults) {
    try {
      const q =
        licenseFilter === 'creativeCommon'
          ? `${query} "Creative Commons" site:youtube.com`
          : `${query} site:youtube.com`;
      const hits = await tavilySearch(q, {
        maxResults: Math.max(1, maxResults - results.length),
        includeDomains: ['youtube.com', 'youtu.be'],
      });
      for (const hit of hits) {
        const vid = extractYtId(hit.url);
        if (!vid || seen.has(vid)) continue;
        seen.add(vid);
        results.push({
          source: 'tavily',
          video_id: vid,
          video_url: `https://www.youtube.com/watch?v=${vid}`,
          title: hit.title,
          channel_title: 'Web Discovery',
          published_at: '',
          thumbnail_url: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          description: hit.content.slice(0, 260),
          license_signal: 'Discovery metadata only — verify rights before clipping',
        });
      }
      sourcesUsed.push('tavily');
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Tavily search failed');
    }
  }

  if (sourcesUsed.length === 0) {
    if (!ytKey && !tavilyKey) {
      throw new PipelineConfigError(
        'Configure YOUTUBE_API_KEY or TAVILY_API_KEY in server .env to discover video metadata.',
        503
      );
    }
    throw new PipelineConfigError(`Discovery failed: ${errors.join('; ')}`, 502);
  }

  return {
    query,
    license_filter: licenseFilter,
    disclaimer:
      'Discovery metadata only. A public YouTube URL does not grant reuse rights. Upload only an authorized original source video after reviewer approval.',
    results: results.slice(0, maxResults),
    sources_used: sourcesUsed,
  };
}

// ============================================================================
// Analyze Job with Ollama qwen3.5:4b (strictly required)
// ============================================================================

interface GeneratedClipCandidate {
  title: string;
  start_sec: number;
  end_sec: number;
  score: number;
  hook: string;
  rationale: string;
}

function parseJsonArrayFromModel(raw: string): GeneratedClipCandidate[] {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const startIdx = cleaned.indexOf('[');
  const endIdx = cleaned.lastIndexOf(']');
  if (startIdx === -1 || endIdx <= startIdx) {
    throw new Error('Ollama response did not contain a JSON array of clip candidates.');
  }
  const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as unknown[];
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Ollama returned zero clip candidates.');
  }
  return parsed.slice(0, 6).map((item, idx) => {
    const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const startSec = Math.max(0, Number(row.start_sec ?? row.startSec ?? idx * 25));
    const rawEnd = Number(row.end_sec ?? row.endSec ?? startSec + 30);
    const endSec = Math.max(startSec + 5, rawEnd);
    const score = Math.max(0, Math.min(100, Math.round(Number(row.score ?? 72))));
    return {
      title: String(row.title || `Candidate Clip #${idx + 1}`).slice(0, 120),
      start_sec: Number(startSec.toFixed(2)),
      end_sec: Number(endSec.toFixed(2)),
      score,
      hook: String(row.hook || '').slice(0, 220),
      rationale: String(row.rationale || '').slice(0, 400),
    };
  });
}

export async function analyzeJobWithOllama(jobId: string, ownerId: string) {
  const sb = getSupabaseAdmin();
  const safeJobId = assertSafeUuid(jobId, 'job_id');
  const safeOwnerId = assertSafeUuid(ownerId, 'owner_id');

  const { data: job, error: jobErr } = await sb
    .from('clip_jobs')
    .select('*')
    .eq('id', safeJobId)
    .eq('owner_id', safeOwnerId)
    .single();

  if (jobErr || !job) {
    throw new PipelineConfigError('Job not found.', 404);
  }
  if (job.permission_status !== 'approved') {
    throw new PipelinePermissionError(
      'Permission must be approved by a reviewer before analyzing this job.',
      403
    );
  }
  if (!job.source_path) {
    throw new PipelineConfigError('Upload an authorized source video before running analysis.', 400);
  }

  const resolvedSource = path.resolve(String(job.source_path));
  const { mediaDir } = getPipelineConfig();
  if (!resolvedSource.startsWith(path.resolve(mediaDir) + path.sep) || !fs.existsSync(resolvedSource)) {
    throw new PipelineConfigError('Uploaded source file is missing on server storage.', 400);
  }

  const ollama = await checkOllamaStatus();
  if (!ollama.reachable || !ollama.modelReady) {
    throw new PipelineConfigError(
      ollama.message || `Ollama model ${ollama.targetModel} is required for analysis.`,
      503
    );
  }

  let durationSec = Number(job.duration_sec || 0);
  if (!durationSec && FFPROBE_AVAILABLE) {
    try {
      const meta = await probeVideoFile(resolvedSource);
      durationSec = meta.durationSec;
      await sb
        .from('clip_jobs')
        .update({ duration_sec: durationSec })
        .eq('id', safeJobId)
        .eq('owner_id', safeOwnerId);
    } catch {
      // non-fatal probe fallback
    }
  }
  const effectiveDuration = Math.max(30, durationSec || 180);

  const systemPrompt =
    'You are a review-first YouTube Shorts clipping strategist. Respond ONLY with a valid JSON array (no markdown prose) of 3 to 5 high-retention vertical clip candidates within the video duration.';
  const userPrompt = [
    `Video Title: ${job.title || 'Authorized Source Video'}`,
    `Channel: ${job.channel_title || 'Owner'}`,
    `Total Duration Seconds: ${effectiveDuration.toFixed(1)}`,
    'Generate 4 clip candidates between 15 and 58 seconds each, staying strictly between 0 and the total duration.',
    'Each JSON object must have keys: title (string), start_sec (number), end_sec (number), score (integer 0-100), hook (string), rationale (string).',
  ].join('\n');

  const cfg = getPipelineConfig();
  const root = getOllamaRootUrl(cfg.ollamaBaseUrl);
  const llmRes = await fetch(`${root}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.ollamaModelName,
      stream: false,
      format: 'json',
      options: { temperature: 0.35 },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(90000),
  });

  if (!llmRes.ok) {
    const errText = await llmRes.text().catch(() => '');
    throw new PipelineConfigError(
      `Ollama analysis failed (HTTP ${llmRes.status}): ${errText.slice(0, 200)}`,
      502
    );
  }

  const llmJson = (await llmRes.json()) as { message?: { content?: string } };
  const rawContent = llmJson.message?.content?.trim() || '';
  if (!rawContent) {
    throw new PipelineConfigError('Ollama returned an empty response.', 502);
  }

  let parsedCandidates: GeneratedClipCandidate[];
  try {
    parsedCandidates = parseJsonArrayFromModel(rawContent);
  } catch {
    // Some Ollama models wrap arrays in {"clips":[...]} when format:"json" is set
    const cleaned = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    let obj: { clips?: unknown[]; candidates?: unknown[] } | null = null;
    try {
      obj = JSON.parse(cleaned) as { clips?: unknown[]; candidates?: unknown[] };
    } catch {
      throw new PipelineConfigError('Could not parse clip candidates JSON from Ollama response.', 502);
    }
    const arr = obj?.clips || obj?.candidates || [];
    if (!Array.isArray(arr) || arr.length === 0) {
      throw new PipelineConfigError('Could not parse clip candidates JSON from Ollama response.', 502);
    }
    parsedCandidates = parseJsonArrayFromModel(JSON.stringify(arr));
  }

  const rows = parsedCandidates.map((c) => {
    const startSec = Math.min(Math.max(0, c.start_sec), Math.max(0, effectiveDuration - 5));
    const endSec = Math.min(effectiveDuration, Math.max(startSec + 5, c.end_sec));
    return {
      owner_id: safeOwnerId,
      job_id: safeJobId,
      title: c.title,
      start_sec: Number(startSec.toFixed(2)),
      end_sec: Number(endSec.toFixed(2)),
      duration_sec: Number((endSec - startSec).toFixed(2)),
      score: c.score,
      hook: c.hook,
      rationale: c.rationale,
      status: 'pending',
      model_used: cfg.litellmModel,
    };
  });

  const { data: inserted, error: insertErr } = await sb
    .from('clip_candidates')
    .insert(rows)
    .select('*');

  if (insertErr) {
    throw new PipelineConfigError(`Failed to save clip candidates: ${insertErr.message}`, 500);
  }

  await sb
    .from('clip_jobs')
    .update({ status: 'analyzed' })
    .eq('id', safeJobId)
    .eq('owner_id', safeOwnerId);

  return {
    job_id: safeJobId,
    model: cfg.litellmModel,
    duration_sec: durationSec || null,
    candidates: inserted ?? [],
    note: 'Each candidate must be approved by a human reviewer before rendering.',
  };
}

// ============================================================================
// Render Approved Candidate Clip to Vertical 9:16 MP4 via FFmpeg
// ============================================================================

export async function renderApprovedCandidate(clipId: string, ownerId: string) {
  const sb = getSupabaseAdmin();
  const safeClipId = assertSafeUuid(clipId, 'clip_id');
  const safeOwnerId = assertSafeUuid(ownerId, 'owner_id');

  const { data: clip, error: clipErr } = await sb
    .from('clip_candidates')
    .select('*')
    .eq('id', safeClipId)
    .eq('owner_id', safeOwnerId)
    .single();

  if (clipErr || !clip) {
    throw new PipelineConfigError('Clip candidate not found.', 404);
  }
  if (clip.status !== 'approved' && clip.status !== 'rendered') {
    throw new PipelinePermissionError(
      'Human approval is required for this clip before rendering.',
      403
    );
  }

  const { data: job, error: jobErr } = await sb
    .from('clip_jobs')
    .select('*')
    .eq('id', clip.job_id)
    .eq('owner_id', safeOwnerId)
    .single();

  if (jobErr || !job || job.permission_status !== 'approved') {
    throw new PipelinePermissionError('Job permission is not approved.', 403);
  }
  if (!job.source_path) {
    throw new PipelineConfigError('Authorized source video is missing.', 400);
  }

  const { mediaDir } = getPipelineConfig();
  const sourcePath = path.resolve(String(job.source_path));
  if (!sourcePath.startsWith(path.resolve(mediaDir) + path.sep) || !fs.existsSync(sourcePath)) {
    throw new PipelineConfigError('Authorized source file not found on server.', 400);
  }

  if (!FFMPEG_AVAILABLE) {
    throw new PipelineConfigError(
      'FFmpeg is not installed on this server. Install FFmpeg locally (e.g. VS Code / desktop host) to render vertical MP4 clips.',
      503
    );
  }

  const outDir = resolveSafeMediaPath(safeOwnerId, String(job.id), 'renders');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = resolveSafeMediaPath(safeOwnerId, String(job.id), 'renders', `${safeClipId}.mp4`);

  const startSec = Math.max(0, Number(clip.start_sec || 0));
  const duration = Math.max(3, Number(clip.duration_sec || Number(clip.end_sec) - startSec));

  await execFileAsync(
    ENV.FFMPEG_PATH,
    [
      '-y',
      '-ss',
      startSec.toFixed(2),
      '-i',
      sourcePath,
      '-t',
      duration.toFixed(2),
      '-vf',
      'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1',
      '-c:v',
      'libx264',
      '-preset',
      ENV.FFMPEG_PRESET || 'veryfast',
      '-crf',
      '23',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      outPath,
    ],
    { timeout: 180000 }
  );

  await sb
    .from('clip_candidates')
    .update({ status: 'rendered', output_path: outPath })
    .eq('id', safeClipId)
    .eq('owner_id', safeOwnerId);

  return { status: 'rendered', output_path: outPath, clip_id: safeClipId };
}
