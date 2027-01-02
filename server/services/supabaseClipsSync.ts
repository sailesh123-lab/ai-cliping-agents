import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

export interface SupabaseSyncConfig {
  configured: boolean;
  url: string;
  serviceRoleKey: string;
  bucket: string;
  ownerId: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedSb: SupabaseClient | null = null;
let cachedSig = '';

export function getSupabaseSyncConfig(): SupabaseSyncConfig {
  const url = (process.env.SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || 'ai-clips').trim() || 'ai-clips';
  const rawOwner = (process.env.DEV_OWNER_ID || '00000000-0000-0000-0000-000000000001').trim();
  const enabled = process.env.ENABLE_SUPABASE_SYNC !== 'false';
  return {
    configured: Boolean(enabled && url && serviceRoleKey),
    url,
    serviceRoleKey,
    bucket,
    ownerId: UUID_RE.test(rawOwner) ? rawOwner : '00000000-0000-0000-0000-000000000001',
  };
}

function getClient(): SupabaseClient | null {
  const cfg = getSupabaseSyncConfig();
  if (!cfg.configured) return null;
  const sig = `${cfg.url}::${cfg.serviceRoleKey.length}`;
  if (!cachedSb || cachedSig !== sig) {
    cachedSb = createClient(cfg.url, cfg.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedSig = sig;
  }
  return cachedSb;
}

function resolveOwnerUuid(userId: string): string {
  const trimmed = (userId || '').trim();
  if (UUID_RE.test(trimmed)) return trimmed;
  return getSupabaseSyncConfig().ownerId;
}

export interface UploadedClipResult {
  uploaded: boolean;
  bucket?: string;
  storagePath?: string;
  signedUrl?: string;
  error?: string;
}

/**
 * Uploads a validated rendered MP4 clip to a private Supabase Storage bucket
 * and returns a time-limited signed URL. Safely returns `{ uploaded: false }`
 * when Supabase credentials are not configured in the environment.
 */
export async function uploadClipToSupabaseStorage(params: {
  userId: string;
  jobId: string;
  clipId: string;
  localMp4Path: string;
  expiresInSec?: number;
}): Promise<UploadedClipResult> {
  const cfg = getSupabaseSyncConfig();
  const sb = getClient();
  if (!sb) return { uploaded: false };
  if (!fs.existsSync(params.localMp4Path)) {
    return { uploaded: false, error: 'Local MP4 file not found for Supabase upload.' };
  }

  const safeUser = params.userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'guest';
  const safeJob = params.jobId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const safeClip = params.clipId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const ext = path.extname(params.localMp4Path).toLowerCase() === '.mp4' ? '.mp4' : '.mp4';
  const storagePath = `${safeUser}/${safeJob}/${safeClip}${ext}`;

  try {
    const buffer = fs.readFileSync(params.localMp4Path);
    const { error: upErr } = await sb.storage.from(cfg.bucket).upload(storagePath, buffer, {
      contentType: 'video/mp4',
      upsert: true,
    });
    if (upErr) {
      return { uploaded: false, error: upErr.message };
    }
    const { data: signed, error: signErr } = await sb.storage
      .from(cfg.bucket)
      .createSignedUrl(storagePath, params.expiresInSec ?? 3600);
    if (signErr) {
      return { uploaded: true, bucket: cfg.bucket, storagePath, error: signErr.message };
    }
    return {
      uploaded: true,
      bucket: cfg.bucket,
      storagePath,
      signedUrl: signed?.signedUrl,
    };
  } catch (err) {
    return {
      uploaded: false,
      error: err instanceof Error ? err.message : 'Supabase Storage upload failed.',
    };
  }
}

export async function createSignedClipUrl(
  storagePath: string,
  expiresInSec = 3600
): Promise<string | null> {
  const cfg = getSupabaseSyncConfig();
  const sb = getClient();
  if (!sb || !storagePath) return null;
  try {
    const { data, error } = await sb.storage.from(cfg.bucket).createSignedUrl(storagePath, expiresInSec);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

/**
 * Best-effort sync of a job's metadata, transcript, moments, and clip records
 * to Supabase Postgres (`ai_clip_projects`, `ai_clip_moments`, `ai_generated_clips`).
 * Never blocks or fakes success if Supabase is unconfigured or schema not yet migrated.
 */
export async function syncAiClipJobToSupabase(job: {
  id: string;
  userId: string;
  sourceUrl?: string;
  sourceKind: string;
  videoTitle: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  status: string;
  progress: number;
  stageMessage: string;
  transcriptSource: string;
  transcriptSegments: unknown[];
  error?: string;
  agentModelUsed: string | null;
  moments: Array<{
    id: string;
    startSec: number;
    endSec: number;
    durationSec: number;
    hook: string;
    title: string;
    description: string;
    hashtags: string[];
    seoKeywords: string[];
    reason: string;
    viralScore: number;
    scoreBreakdown: unknown;
    penaltiesApplied?: string[];
    renderStatus: string;
    renderedClip?: {
      exportId: string;
      fileUrl: string;
      supabasePath?: string;
      width: number;
      height: number;
      fileSizeBytes: number;
      durationSec: number;
      validated?: boolean;
    };
  }>;
}): Promise<{ synced: boolean; error?: string }> {
  const sb = getClient();
  if (!sb) return { synced: false };

  const ownerId = resolveOwnerUuid(job.userId);
  try {
    const { error: projErr } = await sb.from('ai_clip_projects').upsert(
      {
        external_job_id: job.id,
        owner_id: ownerId,
        user_key: job.userId,
        source_url: job.sourceUrl || null,
        source_kind: job.sourceKind,
        title: job.videoTitle,
        duration_sec: job.durationSec,
        width: job.width,
        height: job.height,
        fps: job.fps,
        status: job.status,
        progress: job.progress,
        stage_message: job.stageMessage,
        transcript_source: job.transcriptSource,
        transcript_json: job.transcriptSegments,
        model_used: job.agentModelUsed,
        error_message: job.error || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'external_job_id' }
    );
    if (projErr) return { synced: false, error: projErr.message };

    if (job.moments.length > 0) {
      const momentRows = job.moments.map((m) => ({
        external_moment_id: m.id,
        external_job_id: job.id,
        owner_id: ownerId,
        user_key: job.userId,
        title: m.title,
        hook: m.hook,
        description: m.description,
        hashtags: m.hashtags,
        seo_keywords: m.seoKeywords,
        reason: m.reason,
        start_sec: m.startSec,
        end_sec: m.endSec,
        duration_sec: m.durationSec,
        engagement_score: m.viralScore,
        score_breakdown: m.scoreBreakdown,
        penalties: m.penaltiesApplied || [],
      }));
      await sb.from('ai_clip_moments').upsert(momentRows, { onConflict: 'external_moment_id' });

      const clipRows = job.moments
        .filter((m) => m.renderedClip && m.renderStatus === 'completed')
        .map((m) => ({
          external_clip_id: m.renderedClip!.exportId,
          external_moment_id: m.id,
          external_job_id: job.id,
          owner_id: ownerId,
          user_key: job.userId,
          title: m.title,
          start_sec: m.startSec,
          end_sec: m.endSec,
          duration_sec: m.renderedClip!.durationSec,
          width: m.renderedClip!.width,
          height: m.renderedClip!.height,
          file_size_bytes: m.renderedClip!.fileSizeBytes,
          storage_path: m.renderedClip!.supabasePath || null,
          local_url: m.renderedClip!.fileUrl,
          validated: Boolean(m.renderedClip!.validated),
          status: 'completed',
        }));
      if (clipRows.length > 0) {
        await sb.from('ai_generated_clips').upsert(clipRows, { onConflict: 'external_clip_id' });
      }
    }

    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Supabase DB sync failed.',
    };
  }
}
