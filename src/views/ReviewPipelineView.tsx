import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  Film,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';

type PipelineTab = 'discover' | 'reviewer' | 'workspace';
type PermissionFilter = 'all' | 'pending' | 'needs_review' | 'approved' | 'rejected';
type PermissionBasis =
  | 'owner'
  | 'written_permission'
  | 'creative_commons'
  | 'public_domain'
  | 'other';

interface PipelineHealth {
  ok: boolean;
  review_required: boolean;
  model: string;
  auth_mode: string;
  supabase: {
    configured: boolean;
    connected: boolean;
    message: string;
  };
  ollama: {
    reachable: boolean;
    modelReady: boolean;
    baseUrl: string;
    litellmModel: string;
    targetModel: string;
    availableModels: string[];
    message: string;
  };
  ffmpeg: {
    available: boolean;
    ffprobeAvailable: boolean;
  };
  youtubeApiConfigured: boolean;
  tavilyConfigured: boolean;
  max_upload_mb: number;
}

interface DiscoveryItem {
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

interface PermissionRecord {
  id: string;
  basis: PermissionBasis;
  evidence_text: string;
  evidence_url: string | null;
  attested: boolean;
  review_status: 'needs_review' | 'approved' | 'rejected';
  reviewer_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

interface ClipJob {
  id: string;
  video_id: string;
  video_url: string;
  title: string;
  channel_title: string;
  status: 'permission_required' | 'source_uploaded' | 'analyzed' | 'failed';
  permission_status: 'pending' | 'needs_review' | 'approved' | 'rejected';
  source_path: string | null;
  source_filename: string | null;
  source_bytes: number | null;
  duration_sec: number | null;
  reviewer_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  latest_permission: PermissionRecord | null;
  clip_count: number;
}

interface ClipCandidate {
  id: string;
  job_id: string;
  title: string;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  score: number;
  hook: string;
  rationale: string;
  status: 'pending' | 'approved' | 'rejected' | 'rendered';
  reviewer_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  output_path: string | null;
  model_used: string | null;
}

const BASIS_LABELS: Record<PermissionBasis, string> = {
  owner: 'I own this video',
  written_permission: 'Written permission',
  creative_commons: 'Creative Commons license',
  public_domain: 'Public domain',
  other: 'Other authorized basis',
};

function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatTimeSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function statusTextClass(status: string): string {
  switch (status) {
    case 'approved':
    case 'rendered':
    case 'analyzed':
      return 'text-emerald-400';
    case 'needs_review':
    case 'pending':
    case 'source_uploaded':
    case 'permission_required':
      return 'text-amber-400';
    case 'rejected':
    case 'failed':
      return 'text-red-400';
    default:
      return 'text-slate-400';
  }
}

function humanStatus(status: string): string {
  switch (status) {
    case 'permission_required':
      return 'Permission required';
    case 'needs_review':
      return 'Needs review';
    case 'source_uploaded':
      return 'Source uploaded';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'pending':
      return 'Pending';
    case 'analyzed':
      return 'Analyzed';
    case 'rendered':
      return 'Rendered';
    case 'failed':
      return 'Failed';
    default:
      return status;
  }
}

function DiscoveryThumb({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const validSrc = safeExternalUrl(src);
  if (!validSrc || failed) {
    return (
      <div className="w-full aspect-video rounded-md bg-white/[0.04] flex items-center justify-center text-slate-500">
        <Film className="w-6 h-6" />
      </div>
    );
  }
  return (
    <img
      src={validSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full aspect-video object-cover rounded-md bg-slate-900"
    />
  );
}

export function ReviewPipelineView() {
  const { toast } = useStudio();

  const [tab, setTab] = useState<PipelineTab>('discover');
  const [health, setHealth] = useState<PipelineHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

  const [schemaOpen, setSchemaOpen] = useState(false);
  const [schemaSql, setSchemaSql] = useState('');
  const [schemaCopied, setSchemaCopied] = useState(false);

  // Discovery state
  const [query, setQuery] = useState('gaming highlights');
  const [maxResults, setMaxResults] = useState(6);
  const [licenseFilter, setLicenseFilter] = useState<'any' | 'creativeCommon'>('any');
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoveryResults, setDiscoveryResults] = useState<DiscoveryItem[]>([]);
  const [discoveryDisclaimer, setDiscoveryDisclaimer] = useState('');
  const [discoveryError, setDiscoveryError] = useState('');

  // Jobs state
  const [jobs, setJobs] = useState<ClipJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsError, setJobsError] = useState('');
  const [jobFilter, setJobFilter] = useState<PermissionFilter>('all');
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [creatingVideoId, setCreatingVideoId] = useState<string>('');

  // Reviewer Queue state
  const [reviewerNotes, setReviewerNotes] = useState<Record<string, string>>({});
  const [reviewBusyId, setReviewBusyId] = useState<string>('');
  const [showAllReviewed, setShowAllReviewed] = useState(false);

  // Workspace state: Attestation
  const [basis, setBasis] = useState<PermissionBasis>('owner');
  const [evidenceText, setEvidenceText] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [attested, setAttested] = useState(false);
  const [attestBusy, setAttestBusy] = useState(false);

  // Workspace state: Upload & Analyze & Clips
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [analyzeBusy, setAnalyzeBusy] = useState(false);
  const [clips, setClips] = useState<ClipCandidate[]>([]);
  const [clipsLoading, setClipsLoading] = useState(false);
  const [clipNotes, setClipNotes] = useState<Record<string, string>>({});
  const [clipBusyId, setClipBusyId] = useState<string>('');

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const res = await fetch('/api/pipeline/health');
      const data = (await res.json()) as PipelineHealth & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to check pipeline health.');
      setHealth(data);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Health check failed.', 'error');
    } finally {
      setHealthLoading(false);
    }
  }, [toast]);

  const loadJobs = useCallback(async () => {
    setJobsLoading(true);
    setJobsError('');
    try {
      const res = await fetch('/api/jobs');
      const data = (await res.json()) as { jobs?: ClipJob[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Unable to load jobs.');
      const list = data.jobs ?? [];
      setJobs(list);
      if (list.length > 0 && !selectedJobId) {
        setSelectedJobId(list[0].id);
      }
    } catch (err) {
      setJobsError(err instanceof Error ? err.message : 'Unable to load Supabase jobs.');
    } finally {
      setJobsLoading(false);
    }
  }, [selectedJobId]);

  const loadClips = useCallback(async (jobId: string) => {
    if (!jobId) {
      setClips([]);
      return;
    }
    setClipsLoading(true);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/clips`);
      const data = (await res.json()) as ClipCandidate[] & { error?: string };
      if (!res.ok) {
        setClips([]);
        return;
      }
      setClips(Array.isArray(data) ? data : []);
    } catch {
      setClips([]);
    } finally {
      setClipsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
    void loadJobs();
  }, [loadHealth, loadJobs]);

  useEffect(() => {
    if (tab === 'workspace' && selectedJobId) {
      void loadClips(selectedJobId);
    }
  }, [tab, selectedJobId, loadClips]);

  const openSchemaModal = async () => {
    setSchemaOpen(true);
    if (!schemaSql) {
      try {
        const res = await fetch('/api/pipeline/schema');
        if (res.ok) {
          setSchemaSql(await res.text());
        } else {
          setSchemaSql('-- Could not load supabase/schema.sql from server.');
        }
      } catch {
        setSchemaSql('-- Could not load supabase/schema.sql from server.');
      }
    }
  };

  const handleCopySchema = async () => {
    if (!schemaSql) return;
    await navigator.clipboard.writeText(schemaSql);
    setSchemaCopied(true);
    toast('Copied supabase/schema.sql to clipboard.', 'success');
    setTimeout(() => setSchemaCopied(false), 1800);
  };

  const handleDownloadSchema = () => {
    if (!schemaSql) return;
    const blob = new Blob([schemaSql], { type: 'text/sql' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'schema.sql';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) {
      toast('Enter at least 2 characters to search.', 'error');
      return;
    }
    setDiscoverLoading(true);
    setDiscoveryError('');
    try {
      const res = await fetch('/api/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: query.trim(),
          max_results: maxResults,
          youtube_license_filter: licenseFilter,
        }),
      });
      const data = (await res.json()) as {
        results?: DiscoveryItem[];
        disclaimer?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Discovery search failed.');
      setDiscoveryResults(data.results ?? []);
      setDiscoveryDisclaimer(data.disclaimer || '');
      toast(`Found ${(data.results ?? []).length} discovery result(s).`, 'success');
    } catch (err) {
      setDiscoveryError(err instanceof Error ? err.message : 'Discovery failed.');
    } finally {
      setDiscoverLoading(false);
    }
  };

  const handleCreateJob = async (item: DiscoveryItem) => {
    setCreatingVideoId(item.video_id);
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          video_id: item.video_id,
          video_url: item.video_url,
          title: item.title,
          channel_title: item.channel_title,
        }),
      });
      const data = (await res.json()) as ClipJob & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to create job.');
      toast('Job created. Record permission attestation to continue.', 'success');
      await loadJobs();
      setSelectedJobId(data.id);
      setTab('workspace');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create job.', 'error');
    } finally {
      setCreatingVideoId('');
    }
  };

  const handleSubmitAttestation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    if (!attested) {
      toast('Check the explicit attestation box before submitting.', 'error');
      return;
    }
    if (evidenceText.trim().length < 8) {
      toast('Provide at least 8 characters describing your rights evidence.', 'error');
      return;
    }
    if (basis === 'creative_commons' && !evidenceUrl.trim()) {
      toast('Provide a URL showing the Creative Commons license evidence.', 'error');
      return;
    }

    setAttestBusy(true);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(selectedJob.id)}/permission`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          basis,
          evidence_text: evidenceText.trim(),
          evidence_url: evidenceUrl.trim() || null,
          attested: true,
        }),
      });
      const data = (await res.json()) as { note?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to submit attestation.');
      toast(data.note || 'Sent to Reviewer Queue (needs review).', 'success');
      setEvidenceText('');
      setEvidenceUrl('');
      setAttested(false);
      await loadJobs();
      setTab('reviewer');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Attestation submission failed.', 'error');
    } finally {
      setAttestBusy(false);
    }
  };

  const handleReviewPermission = async (jobId: string, decision: 'approved' | 'rejected') => {
    setReviewBusyId(jobId);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/permission/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          reviewer_note: (reviewerNotes[jobId] || '').trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to record review decision.');
      toast(
        decision === 'approved'
          ? 'Permission approved — source upload is now unlocked.'
          : 'Permission rejected and recorded in audit trail.',
        decision === 'approved' ? 'success' : 'info'
      );
      await loadJobs();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Review action failed.', 'error');
    } finally {
      setReviewBusyId('');
    }
  };

  const handleUploadSource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedJob) return;
    setUploadBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`/api/jobs/${encodeURIComponent(selectedJob.id)}/source`, {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { filename?: string; bytes?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      toast(`Uploaded ${data.filename} (${formatBytes(data.bytes)}).`, 'success');
      await loadJobs();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Source upload failed.', 'error');
    } finally {
      setUploadBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAnalyze = async () => {
    if (!selectedJob) return;
    setAnalyzeBusy(true);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(selectedJob.id)}/analyze`, {
        method: 'POST',
      });
      const data = (await res.json()) as { candidates?: ClipCandidate[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Analysis failed.');
      toast(`Generated ${(data.candidates ?? []).length} candidate(s) with Ollama.`, 'success');
      await loadJobs();
      await loadClips(selectedJob.id);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Ollama analysis failed.', 'error');
    } finally {
      setAnalyzeBusy(false);
    }
  };

  const handleApproveClip = async (clipId: string, approved: boolean) => {
    setClipBusyId(clipId);
    try {
      const res = await fetch(`/api/clips/${encodeURIComponent(clipId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approved,
          reviewer_note: (clipNotes[clipId] || '').trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update clip approval.');
      toast(approved ? 'Clip approved for rendering.' : 'Clip rejected.', approved ? 'success' : 'info');
      if (selectedJobId) await loadClips(selectedJobId);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Clip review failed.', 'error');
    } finally {
      setClipBusyId('');
    }
  };

  const handleRenderClip = async (clipId: string) => {
    setClipBusyId(clipId);
    try {
      const res = await fetch(`/api/clips/${encodeURIComponent(clipId)}/render`, {
        method: 'POST',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Render failed.');
      toast('Vertical 9:16 clip rendered successfully.', 'success');
      if (selectedJobId) await loadClips(selectedJobId);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Render failed.', 'error');
    } finally {
      setClipBusyId('');
    }
  };

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || null,
    [jobs, selectedJobId]
  );

  const filteredJobs = useMemo(() => {
    if (jobFilter === 'all') return jobs;
    return jobs.filter((j) => j.permission_status === jobFilter);
  }, [jobs, jobFilter]);

  const needsReviewCount = useMemo(
    () => jobs.filter((j) => j.permission_status === 'needs_review').length,
    [jobs]
  );

  const reviewerQueueJobs = useMemo(() => {
    if (showAllReviewed) {
      return jobs.filter((j) => j.latest_permission || j.permission_status !== 'pending');
    }
    return jobs.filter((j) => j.permission_status === 'needs_review');
  }, [jobs, showAllReviewed]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-[var(--font-display)] text-2xl font-semibold tracking-tight text-white">
            Review-First Clipping Pipeline
          </h2>
          <p className="text-[14px] text-slate-400 mt-1 max-w-2xl">
            Rights-gated workflow backed by Supabase Postgres and Ollama qwen3.5:4b. Every source upload
            and clip render requires explicit human approval.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void openSchemaModal()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-200 transition-colors whitespace-nowrap"
          >
            <FileCode2 className="w-4 h-4 shrink-0" />
            SQL Schema
          </button>
          <button
            type="button"
            onClick={() => {
              void loadHealth();
              void loadJobs();
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-200 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${healthLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Required Services Summary Strip */}
      <div className="glass-card rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="space-y-1">
          <div className="text-[12px] text-slate-400">Database · Supabase Postgres</div>
          <div
            className={`text-[14px] font-medium ${
              health?.supabase.connected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {healthLoading ? 'Checking...' : health?.supabase.connected ? 'Connected' : 'Setup required'}
          </div>
          <div className="text-[12px] text-slate-500 leading-snug line-clamp-2">
            {health?.supabase.message || 'Set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in .env.'}
          </div>
        </div>

        <div className="space-y-1 md:border-l md:border-white/[0.07] md:pl-4">
          <div className="text-[12px] text-slate-400">Model · Ollama</div>
          <div
            className={`text-[14px] font-medium num-tab ${
              health?.ollama.reachable && health?.ollama.modelReady ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {healthLoading
              ? 'Checking...'
              : health?.ollama.reachable && health?.ollama.modelReady
              ? `${health.ollama.targetModel} ready`
              : `${health?.ollama.targetModel || 'qwen3.5:4b'} offline`}
          </div>
          <div className="text-[12px] text-slate-500 leading-snug line-clamp-2">
            {health?.ollama.message || 'Run ollama pull qwen3.5:4b or configure OLLAMA_BASE_URL.'}
          </div>
        </div>

        <div className="space-y-1 lg:border-l lg:border-white/[0.07] lg:pl-4">
          <div className="text-[12px] text-slate-400">Renderer · FFmpeg</div>
          <div
            className={`text-[14px] font-medium ${
              health?.ffmpeg.available ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {healthLoading ? 'Checking...' : health?.ffmpeg.available ? 'Available' : 'Not installed'}
          </div>
          <div className="text-[12px] text-slate-500 leading-snug">
            Vertical 1080×1920 H.264 output
          </div>
        </div>

        <div className="space-y-1 md:border-l md:border-white/[0.07] md:pl-4">
          <div className="text-[12px] text-slate-400">Governance & Limit</div>
          <div className="text-[14px] font-medium text-slate-100 num-tab">
            Max {health?.max_upload_mb ?? 1024} MB · Review on
          </div>
          <div className="text-[12px] text-slate-500 leading-snug">
            Attestations always enter Needs review
          </div>
        </div>
      </div>

      {/* Section Segmented Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0E1117] border border-white/[0.07]">
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`px-4 py-1.5 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
              tab === 'discover'
                ? 'bg-orange-500 text-zinc-950'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Discover & Jobs
          </button>
          <button
            type="button"
            onClick={() => setTab('reviewer')}
            className={`px-4 py-1.5 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
              tab === 'reviewer'
                ? 'bg-orange-500 text-zinc-950'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Reviewer Queue ({needsReviewCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('workspace')}
            className={`px-4 py-1.5 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
              tab === 'workspace'
                ? 'bg-orange-500 text-zinc-950'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Job Workspace
          </button>
        </div>

        <div className="text-[12px] text-slate-500">
          Public YouTube URLs do not grant reuse rights · Metadata discovery only
        </div>
      </div>

      {/* TAB 1: DISCOVER & JOBS */}
      {tab === 'discover' && (
        <div className="space-y-8">
          {/* Discovery Search Form */}
          <section className="glass-card rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-white">01. Discover Video Metadata</h3>
              <span className="text-[12px] text-slate-400">
                YouTube Data API v3 · Tavily fallback
              </span>
            </div>

            <form onSubmit={handleDiscover} className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search gaming highlights, tournaments, or tutorials..."
                className="md:col-span-6 px-3.5 py-2.5 rounded-lg bg-[#08090D] border border-white/[0.1] text-[13.5px] text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
              />
              <select
                value={licenseFilter}
                onChange={(e) => setLicenseFilter(e.target.value as 'any' | 'creativeCommon')}
                aria-label="YouTube license filter"
                className="md:col-span-3 px-3 py-2.5 rounded-lg bg-[#08090D] border border-white/[0.1] text-[13.5px] text-slate-200 focus:outline-none focus:border-orange-500"
              >
                <option value="any">License: Any</option>
                <option value="creativeCommon">License: Creative Commons</option>
              </select>
              <input
                type="number"
                min={1}
                max={20}
                value={maxResults}
                onChange={(e) => setMaxResults(Math.min(20, Math.max(1, Number(e.target.value) || 6)))}
                aria-label="Max results"
                className="md:col-span-1 px-3 py-2.5 rounded-lg bg-[#08090D] border border-white/[0.1] text-[13.5px] text-white num-tab focus:outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                disabled={discoverLoading}
                className="md:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-60 text-zinc-950 text-[13.5px] font-semibold transition-colors whitespace-nowrap"
              >
                {discoverLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Discover
              </button>
            </form>

            {discoveryError && (
              <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-[13px] text-red-200">
                {discoveryError}
              </div>
            )}

            {discoveryDisclaimer && (
              <p className="text-[12px] text-slate-400">{discoveryDisclaimer}</p>
            )}

            {discoveryResults.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                {discoveryResults.map((item) => (
                  <div
                    key={item.video_id}
                    className="rounded-lg border border-white/[0.08] bg-[#0B0D13] p-3 flex flex-col gap-3"
                  >
                    <DiscoveryThumb src={item.thumbnail_url} alt={item.title} />
                    <div className="space-y-1 flex-1">
                      <h4 className="text-[14px] font-medium text-white leading-snug line-clamp-2">
                        {item.title}
                      </h4>
                      <div className="text-[12px] text-slate-400">
                        {item.channel_title}
                        {item.published_at ? ` · ${item.published_at}` : ''}
                      </div>
                      <p className="text-[12px] text-slate-500 line-clamp-2">{item.license_signal}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                      {safeExternalUrl(item.video_url) && (
                        <a
                          href={safeExternalUrl(item.video_url)!}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[12px] text-slate-400 hover:text-white"
                        >
                          Source <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={creatingVideoId === item.video_id}
                        onClick={() => void handleCreateJob(item)}
                        className="px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-orange-500 hover:text-zinc-950 text-[12.5px] font-medium text-white transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        {creatingVideoId === item.video_id ? 'Creating...' : 'Create Job'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Tracked Jobs Table */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-[15px] font-semibold text-white">02. Clip Jobs</h3>
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0E1117] border border-white/[0.07]">
                {(['all', 'pending', 'needs_review', 'approved', 'rejected'] as PermissionFilter[]).map(
                  (f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setJobFilter(f)}
                      className={`px-3 py-1 rounded-md text-[12px] font-medium transition-colors whitespace-nowrap ${
                        jobFilter === f ? 'bg-white/[0.1] text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {f === 'all' ? 'All' : humanStatus(f)}
                    </button>
                  )
                )}
              </div>
            </div>

            {jobsError ? (
              <div className="glass-card rounded-xl p-6 text-center space-y-3">
                <Database className="w-6 h-6 text-amber-400 mx-auto" />
                <div className="text-[14px] font-medium text-white">Supabase Postgres Not Ready</div>
                <p className="text-[13px] text-slate-400 max-w-xl mx-auto">{jobsError}</p>
                <button
                  type="button"
                  onClick={() => void openSchemaModal()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-zinc-950 text-[13px] font-medium"
                >
                  <FileCode2 className="w-4 h-4" />
                  View supabase/schema.sql
                </button>
              </div>
            ) : jobsLoading ? (
              <div className="glass-card rounded-xl divide-y divide-white/[0.06]">
                {[1, 2, 3].map((row) => (
                  <div key={row} className="h-12 px-4 flex items-center gap-4 animate-pulse">
                    <div className="h-3.5 w-1/3 rounded bg-white/[0.06]" />
                    <div className="h-3.5 w-1/6 rounded bg-white/[0.05]" />
                    <div className="h-3.5 w-1/6 rounded bg-white/[0.05] ml-auto" />
                  </div>
                ))}
              </div>
            ) : filteredJobs.length === 0 ? (
              <div className="glass-card rounded-xl p-8 text-center space-y-2">
                <p className="text-[14px] font-medium text-white">No clipping jobs yet</p>
                <p className="text-[13px] text-slate-400">
                  Discover a video above and click Create Job to start the permission review workflow.
                </p>
              </div>
            ) : (
              <div className="glass-card rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.07] text-[12px] text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Video Title</th>
                      <th className="py-2.5 px-4 font-medium">Permission</th>
                      <th className="py-2.5 px-4 font-medium">Pipeline Stage</th>
                      <th className="py-2.5 px-4 font-medium text-right">Clips</th>
                      <th className="py-2.5 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-[13px]">
                    {filteredJobs.map((job) => (
                      <tr key={job.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-medium text-white truncate">
                            {job.title || job.video_id}
                          </div>
                          <div className="text-[12px] text-slate-500 truncate">
                            {job.channel_title || 'Unknown'} · <span className="num-tab">{job.video_id}</span>
                          </div>
                        </td>
                        <td className={`py-3 px-4 font-medium whitespace-nowrap ${statusTextClass(job.permission_status)}`}>
                          {humanStatus(job.permission_status)}
                        </td>
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                          {humanStatus(job.status)}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-300 num-tab">{job.clip_count}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedJobId(job.id);
                              setTab(job.permission_status === 'needs_review' ? 'reviewer' : 'workspace');
                            }}
                            className="px-3 py-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-slate-100 text-[12.5px] font-medium transition-colors"
                          >
                            {job.permission_status === 'needs_review' ? 'Review' : 'Open'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: REVIEWER QUEUE */}
      {tab === 'reviewer' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-white">Reviewer Permission Queue</h3>
              <p className="text-[13px] text-slate-400">
                Inspect submitted rights evidence before unlocking source video uploads.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAllReviewed((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-[12.5px] font-medium text-slate-200 whitespace-nowrap"
            >
              {showAllReviewed ? 'Show Needs Review Only' : 'Show Full History'}
            </button>
          </div>

          {reviewerQueueJobs.length === 0 ? (
            <div className="glass-card rounded-xl p-10 text-center space-y-2">
              <ShieldCheck className="w-7 h-7 text-emerald-400 mx-auto" />
              <div className="text-[15px] font-medium text-white">Reviewer queue is clear</div>
              <p className="text-[13px] text-slate-400">
                When a creator submits a permission attestation, it lands here awaiting manual review.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {reviewerQueueJobs.map((job) => {
                const perm = job.latest_permission;
                const evUrl = safeExternalUrl(perm?.evidence_url);
                const isBusy = reviewBusyId === job.id;
                return (
                  <div key={job.id} className="glass-card rounded-xl p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="text-[15px] font-semibold text-white">
                          {job.title || job.video_id}
                        </div>
                        <div className="text-[12.5px] text-slate-400">
                          {job.channel_title || 'Unknown'} ·{' '}
                          {perm ? BASIS_LABELS[perm.basis] : 'No attestation'} ·{' '}
                          <span className={statusTextClass(job.permission_status)}>
                            {humanStatus(job.permission_status)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedJobId(job.id);
                          setTab('workspace');
                        }}
                        className="text-[12.5px] text-slate-300 hover:text-white underline underline-offset-4 whitespace-nowrap"
                      >
                        Open Workspace
                      </button>
                    </div>

                    {perm && (
                      <div className="border-t border-white/[0.06] pt-3 space-y-2 text-[13px]">
                        <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">
                          {perm.evidence_text}
                        </p>
                        {evUrl && (
                          <a
                            href={evUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-amber-400 hover:text-amber-300 text-[12.5px]"
                          >
                            Inspect evidence link <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    )}

                    <div className="border-t border-white/[0.06] pt-3 flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={reviewerNotes[job.id] ?? ''}
                        onChange={(e) =>
                          setReviewerNotes((prev) => ({ ...prev, [job.id]: e.target.value }))
                        }
                        placeholder="Reviewer audit note (optional)..."
                        className="flex-1 px-3 py-2 rounded-lg bg-[#08090D] border border-white/[0.1] text-[13px] text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReviewPermission(job.id, 'rejected')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-200 text-[13px] font-medium whitespace-nowrap disabled:opacity-50"
                        >
                          <X className="w-4 h-4" />
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || !perm}
                          onClick={() => void handleReviewPermission(job.id, 'approved')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[13px] font-medium whitespace-nowrap disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                          Approve Permission
                        </button>
                      </div>
                    </div>

                    {job.reviewed_at && (
                      <div className="text-[12px] text-slate-500">
                        Last reviewed by {job.reviewed_by || 'reviewer'} ·{' '}
                        {new Date(job.reviewed_at).toLocaleString()}
                        {job.reviewer_note ? ` · Note: ${job.reviewer_note}` : ''}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: JOB WORKSPACE */}
      {tab === 'workspace' && (
        <div className="space-y-6">
          {/* Job selector */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label htmlFor="pipeline-job-select" className="text-[13px] text-slate-400 shrink-0">
              Active Job
            </label>
            <select
              id="pipeline-job-select"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="flex-1 max-w-xl px-3 py-2 rounded-lg bg-[#0E1117] border border-white/[0.1] text-[13.5px] text-white focus:outline-none focus:border-orange-500"
            >
              <option value="">Select a job...</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title || j.video_id} — {humanStatus(j.permission_status)}
                </option>
              ))}
            </select>
          </div>

          {!selectedJob ? (
            <div className="glass-card rounded-xl p-10 text-center space-y-3">
              <p className="text-[15px] font-medium text-white">No job selected</p>
              <p className="text-[13px] text-slate-400">
                Create a job in Discover & Jobs to attest rights, upload an authorized video, and render
                approved clips.
              </p>
              <button
                type="button"
                onClick={() => setTab('discover')}
                className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-zinc-950 text-[13px] font-medium"
              >
                Go to Discover & Jobs
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Step 1: Attest Permission */}
              <section className="glass-card rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[15px] font-semibold text-white">
                    01. Permission Attestation
                  </h3>
                  <span className={`text-[13px] font-medium ${statusTextClass(selectedJob.permission_status)}`}>
                    {humanStatus(selectedJob.permission_status)}
                  </span>
                </div>

                <form onSubmit={handleSubmitAttestation} className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[12px] text-slate-400">Rights basis</label>
                      <select
                        value={basis}
                        onChange={(e) => setBasis(e.target.value as PermissionBasis)}
                        className="w-full px-3 py-2 rounded-lg bg-[#08090D] border border-white/[0.1] text-[13px] text-white focus:outline-none focus:border-orange-500"
                      >
                        {Object.entries(BASIS_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[12px] text-slate-400">
                        Evidence URL {basis === 'creative_commons' ? '(required)' : '(optional)'}
                      </label>
                      <input
                        type="url"
                        value={evidenceUrl}
                        onChange={(e) => setEvidenceUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3 py-2 rounded-lg bg-[#08090D] border border-white/[0.1] text-[13px] text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[12px] text-slate-400">Evidence details (min 8 chars)</label>
                    <textarea
                      rows={3}
                      value={evidenceText}
                      onChange={(e) => setEvidenceText(e.target.value)}
                      placeholder="Describe ownership, written creator approval, or exact Creative Commons attribution terms..."
                      className="w-full px-3 py-2 rounded-lg bg-[#08090D] border border-white/[0.1] text-[13px] text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                  <label className="flex items-start gap-2.5 text-[13px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={attested}
                      onChange={(e) => setAttested(e.target.checked)}
                      className="mt-0.5 rounded border-white/20 accent-orange-500"
                    />
                    <span>
                      I attest that I hold valid rights to process this video. Submitting sends this record
                      to the Reviewer Queue for manual inspection.
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={attestBusy}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-zinc-950 text-[13px] font-semibold"
                  >
                    {attestBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                    Submit for Review
                  </button>
                </form>
              </section>

              {/* Step 2 & 3: Upload Source + Analyze */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="glass-card rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[15px] font-semibold text-white">
                      02. Upload Authorized Source
                    </h3>
                    {selectedJob.permission_status !== 'approved' && (
                      <span className="inline-flex items-center gap-1 text-[12px] text-amber-400">
                        <Lock className="w-3.5 h-3.5" /> Locked
                      </span>
                    )}
                  </div>

                  {selectedJob.permission_status !== 'approved' ? (
                    <p className="text-[13px] text-slate-400">
                      Source upload stays locked until a reviewer approves this job&apos;s permission
                      attestation in the Reviewer Queue.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-[13px] text-slate-400">
                        Upload your original .mp4, .mov, .mkv, .webm, or .m4v file (up to{' '}
                        <span className="num-tab">{health?.max_upload_mb ?? 1024} MB</span>).
                      </p>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".mp4,.mov,.mkv,.webm,.m4v"
                        onChange={handleUploadSource}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadBusy}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-[13px] font-medium disabled:opacity-50"
                      >
                        {uploadBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Upload className="w-4 h-4" />
                        )}
                        {selectedJob.source_filename ? 'Replace Source File' : 'Upload Video File'}
                      </button>
                      {selectedJob.source_filename && (
                        <div className="text-[12.5px] text-emerald-400 num-tab">
                          {selectedJob.source_filename} · {formatBytes(selectedJob.source_bytes)}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section className="glass-card rounded-xl p-5 space-y-4">
                  <h3 className="text-[15px] font-semibold text-white">
                    03. Analyze with Ollama qwen3.5:4b
                  </h3>
                  <p className="text-[13px] text-slate-400">
                    Generates scored vertical clip candidates stored in Supabase Postgres for human
                    approval.
                  </p>
                  <button
                    type="button"
                    disabled={
                      analyzeBusy ||
                      selectedJob.permission_status !== 'approved' ||
                      !selectedJob.source_filename
                    }
                    onClick={() => void handleAnalyze()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-zinc-950 text-[13px] font-semibold"
                  >
                    {analyzeBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    Run Qwen 3.5 Analysis
                  </button>
                </section>
              </div>

              {/* Step 4: Clip Candidates & Human Approval */}
              <section className="space-y-3">
                <h3 className="text-[15px] font-semibold text-white">
                  04. Clip Candidates (Human Approval Required)
                </h3>

                {clipsLoading ? (
                  <div className="glass-card rounded-xl p-6 text-[13px] text-slate-400">
                    Loading candidates...
                  </div>
                ) : clips.length === 0 ? (
                  <div className="glass-card rounded-xl p-8 text-center text-[13px] text-slate-400">
                    No clip candidates yet. Upload an authorized source file and run Qwen 3.5 analysis.
                  </div>
                ) : (
                  <div className="glass-card rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.07] text-[12px] text-slate-400">
                          <th className="py-2.5 px-4 font-medium">Candidate</th>
                          <th className="py-2.5 px-4 font-medium">Window</th>
                          <th className="py-2.5 px-4 font-medium text-right">Score</th>
                          <th className="py-2.5 px-4 font-medium">Status</th>
                          <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-[13px]">
                        {clips.map((c) => {
                          const busy = clipBusyId === c.id;
                          return (
                            <tr key={c.id} className="align-top hover:bg-white/[0.02]">
                              <td className="py-3 px-4 max-w-md space-y-1">
                                <div className="font-medium text-white">{c.title}</div>
                                {c.hook && <div className="text-[12px] text-slate-300">{c.hook}</div>}
                                {c.rationale && (
                                  <div className="text-[12px] text-slate-500">{c.rationale}</div>
                                )}
                                <input
                                  type="text"
                                  value={clipNotes[c.id] ?? c.reviewer_note ?? ''}
                                  onChange={(e) =>
                                    setClipNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                                  }
                                  placeholder="Reviewer note..."
                                  className="mt-1 w-full max-w-xs px-2.5 py-1 rounded bg-[#08090D] border border-white/[0.08] text-[12px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-orange-500"
                                />
                              </td>
                              <td className="py-3 px-4 text-slate-300 num-tab whitespace-nowrap">
                                {formatTimeSec(c.start_sec)}–{formatTimeSec(c.end_sec)} ({Math.round(c.duration_sec)}s)
                              </td>
                              <td className="py-3 px-4 text-right text-white font-medium num-tab">
                                {c.score}
                              </td>
                              <td className={`py-3 px-4 font-medium whitespace-nowrap ${statusTextClass(c.status)}`}>
                                {humanStatus(c.status)}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleApproveClip(c.id, true)}
                                    className="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 text-[12px] font-medium"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleApproveClip(c.id, false)}
                                    className="px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 text-[12px] font-medium"
                                  >
                                    Reject
                                  </button>
                                  {(c.status === 'approved' || c.status === 'rendered') && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleRenderClip(c.id)}
                                      className="px-2.5 py-1 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 text-[12px] font-medium"
                                    >
                                      Render MP4
                                    </button>
                                  )}
                                  {c.status === 'rendered' && (
                                    <a
                                      href={`/api/clips/${encodeURIComponent(c.id)}/file`}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/[0.08] hover:bg-white/[0.15] text-white text-[12px] font-medium"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      MP4
                                    </a>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* SQL Schema Modal */}
      {schemaOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[85vh] rounded-xl border border-white/[0.12] bg-[#0B0D13] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-semibold text-white">supabase/schema.sql</h3>
                <p className="text-[12px] text-slate-400">
                  Run once in your Supabase project SQL Editor before using the Review Pipeline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSchemaOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
                aria-label="Close schema modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-4 text-[12px] font-mono text-slate-200 bg-[#08090D] leading-relaxed">
              {schemaSql || 'Loading schema...'}
            </pre>
            <div className="px-5 py-3 border-t border-white/[0.08] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleDownloadSchema}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-100 text-[13px] font-medium"
              >
                <Download className="w-4 h-4" />
                Download
              </button>
              <button
                type="button"
                onClick={() => void handleCopySchema()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-zinc-950 text-[13px] font-medium"
              >
                {schemaCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {schemaCopied ? 'Copied' : 'Copy SQL'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
