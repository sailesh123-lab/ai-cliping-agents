import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { ROOT_DIR, TEMP_DIR } from '../config/env.ts';
import {
  ALLOWED_VIDEO_EXTENSIONS,
  ApproveClipRequestSchema,
  CreateJobRequestSchema,
  DiscoverRequestSchema,
  PermissionRequestSchema,
  PipelineConfigError,
  PipelinePermissionError,
  ReviewPermissionRequestSchema,
  analyzeJobWithOllama,
  assertHttpUrl,
  assertSafeUuid,
  discoverSources,
  getPipelineConfig,
  getPipelineHealth,
  getSupabaseAdmin,
  renderApprovedCandidate,
  resolveSafeMediaPath,
} from '../services/supabasePipeline.ts';

export const pipelineRouter = express.Router();

const uploadStageDir = path.join(TEMP_DIR, 'pipeline-uploads');
if (!fs.existsSync(uploadStageDir)) {
  fs.mkdirSync(uploadStageDir, { recursive: true });
}

const pipelineUpload = multer({
  dest: uploadStageDir,
  limits: {
    fileSize: getPipelineConfig().maxUploadMb * 1024 * 1024,
  },
});

async function resolveOwner(req: express.Request): Promise<{ ownerId: string; actor: string }> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new PipelinePermissionError('Empty bearer token.', 401);
    }
    const sb = getSupabaseAdmin();
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data.user?.id) {
      throw new PipelinePermissionError('Invalid or expired Supabase JWT.', 401);
    }
    return { ownerId: data.user.id, actor: data.user.email || data.user.id };
  }
  const devOwner = getPipelineConfig().devOwnerId;
  return { ownerId: devOwner, actor: 'local-reviewer' };
}

function handlePipelineError(res: express.Response, err: unknown) {
  if (err instanceof PipelinePermissionError || err instanceof PipelineConfigError) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  const message = err instanceof Error ? err.message : 'Unexpected pipeline error.';
  return res.status(500).json({ error: message });
}

// Health & Schema inspection
pipelineRouter.get('/pipeline/health', async (_req, res) => {
  try {
    const health = await getPipelineHealth();
    res.json(health);
  } catch (err) {
    handlePipelineError(res, err);
  }
});

pipelineRouter.get('/pipeline/schema', (_req, res) => {
  try {
    const schemaPath = path.resolve(ROOT_DIR, 'supabase', 'schema.sql');
    if (!fs.existsSync(schemaPath)) {
      return res.status(404).json({ error: 'supabase/schema.sql not found.' });
    }
    res.type('text/plain').send(fs.readFileSync(schemaPath, 'utf-8'));
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 1. Discover metadata only (YouTube Data API v3 + Creative Commons filter + Tavily)
pipelineRouter.post('/discover', async (req, res) => {
  const parsed = DiscoverRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid discovery request.' });
  }
  try {
    const data = await discoverSources(
      parsed.data.query,
      parsed.data.max_results,
      parsed.data.youtube_license_filter
    );
    res.json(data);
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 2. List & Create jobs
pipelineRouter.get('/jobs', async (req, res) => {
  try {
    const { ownerId } = await resolveOwner(req);
    const sb = getSupabaseAdmin();
    let query = sb
      .from('clip_jobs')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(100);

    const statusFilter = String(req.query.permission_status || '').trim();
    if (['pending', 'needs_review', 'approved', 'rejected'].includes(statusFilter)) {
      query = query.eq('permission_status', statusFilter);
    }

    const { data: jobs, error } = await query;
    if (error) throw new PipelineConfigError(error.message, 500);

    const jobIds = (jobs ?? []).map((j) => j.id);
    const latestPerm = new Map<string, Record<string, unknown>>();
    const clipCounts = new Map<string, number>();

    if (jobIds.length > 0) {
      const { data: perms } = await sb
        .from('permission_records')
        .select('*')
        .eq('owner_id', ownerId)
        .in('job_id', jobIds)
        .order('created_at', { ascending: false });

      for (const p of perms ?? []) {
        if (!latestPerm.has(p.job_id)) {
          latestPerm.set(p.job_id, p);
        }
      }

      const { data: clips } = await sb
        .from('clip_candidates')
        .select('job_id')
        .eq('owner_id', ownerId)
        .in('job_id', jobIds);

      for (const c of clips ?? []) {
        clipCounts.set(c.job_id, (clipCounts.get(c.job_id) ?? 0) + 1);
      }
    }

    const enriched = (jobs ?? []).map((j) => ({
      ...j,
      latest_permission: latestPerm.get(j.id) || null,
      clip_count: clipCounts.get(j.id) ?? 0,
    }));

    res.json({ jobs: enriched });
  } catch (err) {
    handlePipelineError(res, err);
  }
});

pipelineRouter.post('/jobs', async (req, res) => {
  const parsed = CreateJobRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job payload.' });
  }
  try {
    const { ownerId } = await resolveOwner(req);
    const safeUrl = assertHttpUrl(parsed.data.video_url, 'video_url');
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from('clip_jobs')
      .insert({
        owner_id: ownerId,
        video_id: parsed.data.video_id,
        video_url: safeUrl,
        title: parsed.data.title,
        channel_title: parsed.data.channel_title,
        status: 'permission_required',
        permission_status: 'pending',
      })
      .select('*')
      .single();

    if (error) throw new PipelineConfigError(error.message, 500);
    res.status(201).json(data);
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 3. Submit permission attestation — NEVER auto-approves; always moves to needs_review
pipelineRouter.post('/jobs/:jobId/permission', async (req, res) => {
  const parsed = PermissionRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid attestation.' });
  }
  try {
    const { ownerId } = await resolveOwner(req);
    const safeJobId = assertSafeUuid(req.params.jobId, 'job_id');
    const evidenceUrl = parsed.data.evidence_url?.trim()
      ? assertHttpUrl(parsed.data.evidence_url, 'evidence_url')
      : null;

    const sb = getSupabaseAdmin();
    const { data: job, error: jobErr } = await sb
      .from('clip_jobs')
      .select('id')
      .eq('id', safeJobId)
      .eq('owner_id', ownerId)
      .single();

    if (jobErr || !job) {
      return res.status(404).json({ error: 'Job not found.' });
    }

    const reviewStatus = 'needs_review';
    const { error: recErr } = await sb.from('permission_records').insert({
      owner_id: ownerId,
      job_id: safeJobId,
      basis: parsed.data.basis,
      evidence_text: parsed.data.evidence_text,
      evidence_url: evidenceUrl,
      attested: true,
      review_status: reviewStatus,
    });
    if (recErr) throw new PipelineConfigError(recErr.message, 500);

    const { error: updErr } = await sb
      .from('clip_jobs')
      .update({ permission_status: reviewStatus, reviewer_note: null })
      .eq('id', safeJobId)
      .eq('owner_id', ownerId);
    if (updErr) throw new PipelineConfigError(updErr.message, 500);

    res.json({
      permission_status: reviewStatus,
      note: 'Attestation stored for reviewer inspection. It is not automatically approved.',
    });
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 4. Reviewer Queue action — Approve or Reject with audit trail
pipelineRouter.post('/jobs/:jobId/permission/review', async (req, res) => {
  const parsed = ReviewPermissionRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review payload.' });
  }
  try {
    const { ownerId, actor } = await resolveOwner(req);
    const safeJobId = assertSafeUuid(req.params.jobId, 'job_id');
    const sb = getSupabaseAdmin();

    const { data: job, error: jobErr } = await sb
      .from('clip_jobs')
      .select('id,permission_status')
      .eq('id', safeJobId)
      .eq('owner_id', ownerId)
      .single();

    if (jobErr || !job) {
      return res.status(404).json({ error: 'Job not found.' });
    }

    const nowIso = new Date().toISOString();
    const note = parsed.data.reviewer_note?.trim() || null;

    const { data: latestRec } = await sb
      .from('permission_records')
      .select('id')
      .eq('job_id', safeJobId)
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latestRec && parsed.data.decision === 'approved') {
      return res.status(400).json({
        error: 'Cannot approve without a recorded permission attestation.',
      });
    }

    if (latestRec) {
      await sb
        .from('permission_records')
        .update({
          review_status: parsed.data.decision,
          reviewer_note: note,
          reviewed_by: actor,
          reviewed_at: nowIso,
        })
        .eq('id', latestRec.id)
        .eq('owner_id', ownerId);
    }

    const { data: updatedJob, error: updErr } = await sb
      .from('clip_jobs')
      .update({
        permission_status: parsed.data.decision,
        reviewer_note: note,
        reviewed_by: actor,
        reviewed_at: nowIso,
      })
      .eq('id', safeJobId)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (updErr) throw new PipelineConfigError(updErr.message, 500);
    res.json({ permission_status: parsed.data.decision, job: updatedJob });
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 5. Upload authorized original source video — strictly gated by approved permission
pipelineRouter.post('/jobs/:jobId/source', pipelineUpload.single('file'), async (req, res) => {
  const tempPath = req.file?.path;
  const cleanupTemp = () => {
    if (tempPath && fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  };

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Multipart video file field "file" is required.' });
    }
    const { ownerId } = await resolveOwner(req);
    const safeJobId = assertSafeUuid(req.params.jobId, 'job_id');
    const sb = getSupabaseAdmin();

    const { data: job, error: jobErr } = await sb
      .from('clip_jobs')
      .select('id,permission_status')
      .eq('id', safeJobId)
      .eq('owner_id', ownerId)
      .single();

    if (jobErr || !job) {
      cleanupTemp();
      return res.status(404).json({ error: 'Job not found.' });
    }
    if (job.permission_status !== 'approved') {
      cleanupTemp();
      return res.status(403).json({
        error: 'Record reviewer-approved permission before uploading a source video.',
      });
    }

    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
      cleanupTemp();
      return res.status(400).json({
        error: 'Unsupported video format. Allowed: .mp4, .mov, .mkv, .webm, .m4v',
      });
    }

    const folder = resolveSafeMediaPath(ownerId, safeJobId);
    fs.mkdirSync(folder, { recursive: true });
    const destPath = resolveSafeMediaPath(ownerId, safeJobId, `authorized_source${ext}`);

    fs.copyFileSync(req.file.path, destPath);
    cleanupTemp();

    const { error: updErr } = await sb
      .from('clip_jobs')
      .update({
        source_path: destPath,
        source_filename: `authorized_source${ext}`,
        source_bytes: req.file.size,
        status: 'source_uploaded',
      })
      .eq('id', safeJobId)
      .eq('owner_id', ownerId);

    if (updErr) throw new PipelineConfigError(updErr.message, 500);

    res.json({
      uploaded: true,
      bytes: req.file.size,
      filename: `authorized_source${ext}`,
    });
  } catch (err) {
    cleanupTemp();
    handlePipelineError(res, err);
  }
});

// 6. Analyze uploaded source with Ollama qwen3.5:4b
pipelineRouter.post('/jobs/:jobId/analyze', async (req, res) => {
  try {
    const { ownerId } = await resolveOwner(req);
    const result = await analyzeJobWithOllama(req.params.jobId, ownerId);
    res.json(result);
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 7. List clip candidates for a job
pipelineRouter.get('/jobs/:jobId/clips', async (req, res) => {
  try {
    const { ownerId } = await resolveOwner(req);
    const safeJobId = assertSafeUuid(req.params.jobId, 'job_id');
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from('clip_candidates')
      .select('*')
      .eq('job_id', safeJobId)
      .eq('owner_id', ownerId)
      .order('score', { ascending: false });

    if (error) throw new PipelineConfigError(error.message, 500);
    res.json(data ?? []);
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 8. Human approve / reject clip candidate
pipelineRouter.post('/clips/:clipId/approve', async (req, res) => {
  const parsed = ApproveClipRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid approval payload.' });
  }
  try {
    const { ownerId, actor } = await resolveOwner(req);
    const safeClipId = assertSafeUuid(req.params.clipId, 'clip_id');
    const sb = getSupabaseAdmin();

    const { data: clip, error: clipErr } = await sb
      .from('clip_candidates')
      .select('id,job_id')
      .eq('id', safeClipId)
      .eq('owner_id', ownerId)
      .single();

    if (clipErr || !clip) {
      return res.status(404).json({ error: 'Clip candidate not found.' });
    }

    const { data: job, error: jobErr } = await sb
      .from('clip_jobs')
      .select('permission_status')
      .eq('id', clip.job_id)
      .eq('owner_id', ownerId)
      .single();

    if (jobErr || !job || job.permission_status !== 'approved') {
      return res.status(403).json({ error: 'Permission is not approved for this job.' });
    }

    const nextStatus = parsed.data.approved ? 'approved' : 'rejected';
    const { error: updErr } = await sb
      .from('clip_candidates')
      .update({
        status: nextStatus,
        reviewer_note: parsed.data.reviewer_note?.trim() || null,
        reviewed_by: actor,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', safeClipId)
      .eq('owner_id', ownerId);

    if (updErr) throw new PipelineConfigError(updErr.message, 500);
    res.json({ clip_status: nextStatus });
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 9. Render human-approved clip via FFmpeg
pipelineRouter.post('/clips/:clipId/render', async (req, res) => {
  try {
    const { ownerId } = await resolveOwner(req);
    const result = await renderApprovedCandidate(req.params.clipId, ownerId);
    res.json(result);
  } catch (err) {
    handlePipelineError(res, err);
  }
});

// 10. Download rendered MP4 file with strict path confinement
pipelineRouter.get('/clips/:clipId/file', async (req, res) => {
  try {
    const { ownerId } = await resolveOwner(req);
    const safeClipId = assertSafeUuid(req.params.clipId, 'clip_id');
    const sb = getSupabaseAdmin();

    const { data: clip, error } = await sb
      .from('clip_candidates')
      .select('id,output_path')
      .eq('id', safeClipId)
      .eq('owner_id', ownerId)
      .single();

    if (error || !clip || !clip.output_path) {
      return res.status(404).json({ error: 'Rendered file not found.' });
    }

    const baseDir = path.resolve(getPipelineConfig().mediaDir);
    const resolvedFile = path.resolve(String(clip.output_path));
    if (!resolvedFile.startsWith(baseDir + path.sep) || !fs.existsSync(resolvedFile)) {
      return res.status(404).json({ error: 'Rendered file is unavailable on disk.' });
    }

    res.download(resolvedFile, `${safeClipId}.mp4`, {
      headers: { 'Content-Type': 'video/mp4' },
    });
  } catch (err) {
    handlePipelineError(res, err);
  }
});
