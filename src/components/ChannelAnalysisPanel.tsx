import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Film,
  Flame,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Subtitles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  Video,
  X,
  XCircle,
  Youtube,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStudio } from '../context/StudioContext';
import { trackEvent } from '../utils/analytics';
import type { DiscoveredVideo, GamingChannel, TranscriptSegment } from '../types';
import { formatBytes, formatTime, scoreTone } from '../utils/media';

type DurationPreset = '15-30' | '30-45' | '45-60' | '60-90';
type LanguageMode = 'auto' | 'english' | 'hindi' | 'hinglish';
type MonetizationSuitability = 'advertiser_friendly' | 'needs_review' | 'limited_risk';

interface DiscoveredChannelVideo extends DiscoveredVideo {
  durationSec?: number;
  eligible: boolean;
  unavailableReason?: string;
}

interface DiscoveryResponse {
  sourceType: 'channel' | 'playlist' | 'video';
  discoveryMethod: 'youtube_api_v3' | 'youtube_public_rss' | 'youtube_oembed';
  channel: GamingChannel | null;
  playlistTitle?: string;
  videos: DiscoveredChannelVideo[];
  skippedCount: number;
  warnings: string[];
}

interface ViralScoreBreakdown {
  hookStrength: number;
  emotionalEngagement: number;
  informationValue: number;
  storytelling: number;
  standaloneContext: number;
  audienceRelevance: number;
}

interface ChannelViralMoment {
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

type ChannelJobStatus =
  | 'queued'
  | 'fetching_metadata'
  | 'extracting_transcript'
  | 'analyzing_moments'
  | 'ready_for_review'
  | 'failed';

interface ChannelAnalysisJob {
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
  language: LanguageMode;
  clipCount: number;
  linkedMediaId?: string;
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

const ACTIVE_STATUSES: ChannelJobStatus[] = [
  'queued',
  'fetching_metadata',
  'extracting_transcript',
  'analyzing_moments',
];

const SCORE_METRICS: Array<{ key: keyof ViralScoreBreakdown; label: string; weight: string }> = [
  { key: 'hookStrength', label: 'Hook', weight: '25%' },
  { key: 'emotionalEngagement', label: 'Emotion', weight: '20%' },
  { key: 'informationValue', label: 'Info', weight: '20%' },
  { key: 'storytelling', label: 'Story', weight: '15%' },
  { key: 'standaloneContext', label: 'Context', weight: '10%' },
  { key: 'audienceRelevance', label: 'Relevance', weight: '10%' },
];

function monetizationMeta(status: MonetizationSuitability) {
  if (status === 'advertiser_friendly') {
    return {
      label: 'Advertiser-Friendly',
      icon: ShieldCheck,
      className: 'bg-emerald-500/12 text-emerald-500 border-emerald-500/30',
    };
  }
  if (status === 'limited_risk') {
    return {
      label: 'Limited Risk',
      icon: XCircle,
      className: 'bg-rose-500/12 text-rose-500 border-rose-500/30',
    };
  }
  return {
    label: 'Needs Review',
    icon: ShieldAlert,
    className: 'bg-amber-500/12 text-amber-500 border-amber-500/30',
  };
}

function transcriptSourceLabel(src: ChannelAnalysisJob['transcriptSource']) {
  if (src === 'whisper_audio') return 'Whisper Audio Transcript';
  if (src === 'user_transcript') return 'Creator Transcript / SRT';
  if (src === 'chapters_and_metadata') return 'Description Chapters & Metadata';
  return 'Metadata Only';
}

function discoveryMethodLabel(method: DiscoveryResponse['discoveryMethod']) {
  if (method === 'youtube_api_v3') return 'YouTube Data API v3';
  if (method === 'youtube_public_rss') return 'Public YouTube RSS Feed';
  return 'YouTube oEmbed Metadata';
}

function isJobActive(status: ChannelJobStatus) {
  return ACTIVE_STATUSES.includes(status);
}

export function ChannelAnalysisPanel() {
  const { user } = useAuth();
  const { state, refreshState, uploadVideoFile, toast } = useStudio();
  const userId = user?.uid || 'guest';

  // Discovery state
  const [urlInput, setUrlInput] = useState('');
  const [maxResults, setMaxResults] = useState(12);
  const [discovering, setDiscovering] = useState(false);
  const [discoveryError, setDiscoveryError] = useState('');
  const [discovery, setDiscovery] = useState<DiscoveryResponse | null>(null);
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]);

  // Analysis settings
  const [durationPreset, setDurationPreset] = useState<DurationPreset>('30-45');
  const [language, setLanguage] = useState<LanguageMode>('auto');
  const [clipCount, setClipCount] = useState(5);
  const [linkedMediaId, setLinkedMediaId] = useState('');
  const [manualTranscript, setManualTranscript] = useState('');
  const [showTranscriptBox, setShowTranscriptBox] = useState(false);
  const [startingJobs, setStartingJobs] = useState(false);

  // Jobs tracker
  const [jobs, setJobs] = useState<ChannelAnalysisJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [showTranscriptPreview, setShowTranscriptPreview] = useState(false);

  // Render settings per job/moment
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [framingMode, setFramingMode] = useState<'fit_blur' | 'smart_crop'>('fit_blur');
  const [subtitleStyle, setSubtitleStyle] = useState<'bold' | 'clean' | 'gaming' | 'minimal' | 'highlighted'>('bold');
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [textOverlay, setTextOverlay] = useState('');
  const [momentBusyId, setMomentBusyId] = useState<string | null>(null);
  const [renderErrors, setRenderErrors] = useState<Record<string, string>>({});

  // Inline "Upload in Library & Link" modal state
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadTargetJob, setUploadTargetJob] = useState<ChannelAnalysisJob | null>(null);
  const [uploadTargetMoment, setUploadTargetMoment] = useState<ChannelViralMoment | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file');
  const [directVideoUrl, setDirectVideoUrl] = useState('');
  const [uploadAuthorized, setUploadAuthorized] = useState(false);
  const [uploadOwnershipNote, setUploadOwnershipNote] = useState('');
  const [uploadingToLibrary, setUploadingToLibrary] = useState(false);
  const [uploadModalError, setUploadModalError] = useState('');
  const [linkingMedia, setLinkingMedia] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchJobs = useCallback(async (quiet = false) => {
    if (!quiet) setLoadingJobs(true);
    try {
      const res = await fetch(`/api/channel-agent/jobs?userId=${encodeURIComponent(userId)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { jobs?: ChannelAnalysisJob[] };
      if (!mountedRef.current) return;
      const list = Array.isArray(data.jobs) ? data.jobs : [];
      setJobs(list);
      setSelectedJobId((prev) => {
        if (prev && list.some((j) => j.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch {
      // ignore transient network glitches
    } finally {
      if (mountedRef.current) setLoadingJobs(false);
    }
  }, [userId]);

  useEffect(() => {
    void fetchJobs(false);
  }, [fetchJobs]);

  // Poll active jobs every 2.5s
  const hasActiveJobs = useMemo(
    () => jobs.some((j) => isJobActive(j.status)),
    [jobs]
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = window.setInterval(async () => {
      const activeIds = jobs.filter((j) => isJobActive(j.status)).map((j) => j.id);
      if (activeIds.length === 0) return;
      try {
        const updates = await Promise.all(
          activeIds.map(async (id) => {
            const res = await fetch(`/api/channel-agent/jobs/${encodeURIComponent(id)}`);
            if (!res.ok) return null;
            const json = (await res.json()) as { job?: ChannelAnalysisJob };
            return json.job ?? null;
          })
        );
        if (!mountedRef.current) return;
        const valid = updates.filter((u): u is ChannelAnalysisJob => Boolean(u));
        if (valid.length === 0) return;
        let finishedAny = false;
        setJobs((prev) =>
          prev.map((j) => {
            const u = valid.find((x) => x.id === j.id);
            if (!u) return j;
            if (isJobActive(j.status) && !isJobActive(u.status)) {
              finishedAny = true;
            }
            return u;
          })
        );
        if (finishedAny) {
          void refreshState();
        }
      } catch {
        // retry on next tick
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, jobs, refreshState]);

  const authorizedMedia = useMemo(
    () => (state?.media ?? []).filter((m) => m.sourceType === 'upload' && m.authorizedSource),
    [state?.media]
  );

  const activeJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null,
    [jobs, selectedJobId]
  );

  const eligibleVideos = useMemo(
    () => (discovery?.videos ?? []).filter((v) => v.eligible),
    [discovery]
  );

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlInput.trim();
    if (!cleaned || discovering) return;
    setDiscovering(true);
    setDiscoveryError('');
    try {
      const res = await fetch('/api/channel-agent/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned, maxResults }),
      });
      const json = (await res.json().catch(() => ({}))) as DiscoveryResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `Discovery failed (${res.status}).`);
      }
      setDiscovery(json);
      const firstEligible = (json.videos ?? []).filter((v) => v.eligible).slice(0, 1).map((v) => v.videoId);
      setSelectedVideoIds(firstEligible);
      toast(
        json.sourceType === 'video'
          ? 'Video metadata loaded.'
          : `Discovered ${json.videos.length} videos (${json.videos.filter((v) => v.eligible).length} eligible).`,
        'success'
      );
      void refreshState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to discover videos.';
      setDiscoveryError(msg);
      toast(msg, 'error');
    } finally {
      setDiscovering(false);
    }
  };

  const toggleVideoSelection = (videoId: string) => {
    setSelectedVideoIds((prev) =>
      prev.includes(videoId) ? prev.filter((id) => id !== videoId) : [...prev, videoId]
    );
  };

  const toggleSelectAllEligible = () => {
    if (selectedVideoIds.length === eligibleVideos.length) {
      setSelectedVideoIds([]);
    } else {
      setSelectedVideoIds(eligibleVideos.map((v) => v.videoId));
    }
  };

  const startAnalysisForVideos = async (videosToRun: DiscoveredChannelVideo[]) => {
    if (videosToRun.length === 0 || startingJobs) return;
    setStartingJobs(true);
    try {
      const created: ChannelAnalysisJob[] = [];
      for (const vid of videosToRun) {
        const res = await fetch('/api/channel-agent/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            videoUrl: vid.youtubeUrl,
            title: vid.title,
            channelName: vid.channelName,
            thumbnailUrl: vid.thumbnailUrl,
            description: vid.description,
            durationSec: vid.durationSec || 0,
            durationPreset,
            language,
            clipCount,
            linkedMediaId: linkedMediaId || undefined,
            manualTranscript: videosToRun.length === 1 && manualTranscript.trim()
              ? manualTranscript.trim()
              : undefined,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as { job?: ChannelAnalysisJob; error?: string };
        if (!res.ok || !json.job) {
          throw new Error(json.error || `Failed to start analysis for "${vid.title}".`);
        }
        created.push(json.job);
      }

      setJobs((prev) => {
        const newIds = new Set(created.map((c) => c.id));
        return [...created, ...prev.filter((j) => !newIds.has(j.id))];
      });
      setSelectedJobId(created[0].id);
      toast(
        created.length === 1
          ? 'Background analysis started.'
          : `Started ${created.length} background analysis jobs.`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to start analysis.', 'error');
    } finally {
      setStartingJobs(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      const res = await fetch(`/api/channel-agent/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
      });
      const json = (await res.json().catch(() => ({}))) as { job?: ChannelAnalysisJob; error?: string };
      if (!res.ok || !json.job) {
        throw new Error(json.error || 'Retry failed.');
      }
      setJobs((prev) => prev.map((j) => (j.id === jobId ? json.job! : j)));
      toast('Retrying analysis job…', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Retry failed.', 'error');
    }
  };

  const handleReviewMoment = async (
    jobId: string,
    momentId: string,
    reviewStatus: 'pending' | 'approved' | 'rejected'
  ) => {
    setMomentBusyId(momentId);
    try {
      const res = await fetch(
        `/api/channel-agent/jobs/${encodeURIComponent(jobId)}/moments/${encodeURIComponent(momentId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reviewStatus }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { moment?: ChannelViralMoment; error?: string };
      if (!res.ok || !json.moment) {
        throw new Error(json.error || 'Could not update status.');
      }
      setJobs((prev) =>
        prev.map((j) =>
          j.id !== jobId
            ? j
            : { ...j, moments: j.moments.map((m) => (m.id === momentId ? json.moment! : m)) }
        )
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Review update failed.', 'error');
    } finally {
      setMomentBusyId(null);
    }
  };

  const handleLinkMediaToJob = async (jobId: string, mediaId: string): Promise<ChannelAnalysisJob | null> => {
    if (!mediaId) return null;
    setLinkingMedia(true);
    try {
      const res = await fetch(`/api/channel-agent/jobs/${encodeURIComponent(jobId)}/link-media`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mediaId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        job?: ChannelAnalysisJob;
        error?: string;
      };
      if (!res.ok || !json.job) {
        throw new Error(json.error || `Could not link video (${res.status}).`);
      }
      setJobs((prev) => prev.map((j) => (j.id === jobId ? json.job! : j)));
      setLinkedMediaId(mediaId);
      setRenderErrors((prev) => {
        const next = { ...prev };
        for (const m of json.job!.moments) {
          if (m.renderStatus !== 'failed') delete next[m.id];
        }
        return next;
      });
      toast('Authorized video linked to this job.', 'success');
      return json.job;
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to link video.', 'error');
      return null;
    } finally {
      setLinkingMedia(false);
    }
  };

  const openUploadModal = (job?: ChannelAnalysisJob | null, moment?: ChannelViralMoment | null) => {
    setUploadTargetJob(job ?? null);
    setUploadTargetMoment(moment ?? null);
    setUploadMode('file');
    setDirectVideoUrl('');
    setUploadFile(null);
    setUploadAuthorized(false);
    setUploadOwnershipNote('');
    setUploadModalError('');
    setUploadModalOpen(true);
  };

  const closeUploadModal = () => {
    if (uploadingToLibrary) return;
    setUploadModalOpen(false);
    setUploadTargetJob(null);
    setUploadTargetMoment(null);
    setUploadModalError('');
  };

  const handleRenderMoment = async (
    job: ChannelAnalysisJob,
    moment: ChannelViralMoment,
    overrideMediaId?: string
  ) => {
    setMomentBusyId(moment.id);
    setRenderErrors((prev) => {
      const next = { ...prev };
      delete next[moment.id];
      return next;
    });
    // Optimistic rendering state
    setJobs((prev) =>
      prev.map((j) =>
        j.id !== job.id
          ? j
          : {
              ...j,
              moments: j.moments.map((m) =>
                m.id === moment.id ? { ...m, renderStatus: 'rendering', renderError: undefined } : m
              ),
            }
      )
    );
    try {
      const res = await fetch(
        `/api/channel-agent/jobs/${encodeURIComponent(job.id)}/moments/${encodeURIComponent(moment.id)}/render`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            linkedMediaId: overrideMediaId || job.linkedMediaId || linkedMediaId || undefined,
            aspectRatio,
            framingMode,
            subtitleStyle,
            burnSubtitles,
            textOverlay: textOverlay.trim(),
          }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        job?: ChannelAnalysisJob;
        moment?: ChannelViralMoment;
        error?: string;
      };
      if (!res.ok || !json.job) {
        throw new Error(json.error || `Clip generation failed (${res.status}).`);
      }
      setJobs((prev) => prev.map((j) => (j.id === job.id ? json.job! : j)));
      toast('Real MP4 clip generated with FFmpeg!', 'success');
      void refreshState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'FFmpeg clip generation failed.';
      setRenderErrors((prev) => ({ ...prev, [moment.id]: msg }));
      setJobs((prev) =>
        prev.map((j) =>
          j.id !== job.id
            ? j
            : {
                ...j,
                moments: j.moments.map((m) =>
                  m.id === moment.id ? { ...m, renderStatus: 'failed', renderError: msg } : m
                ),
              }
        )
      );
      toast(msg, 'error');
    } finally {
      setMomentBusyId(null);
    }
  };

  const handleInlineUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadModalError('');
    if (uploadMode === 'file' && !uploadFile) {
      setUploadModalError('Choose a video file (MP4, MOV, MKV, AVI, or WebM).');
      return;
    }
    if (uploadMode === 'url' && !directVideoUrl.trim()) {
      setUploadModalError('Paste a direct public video URL (e.g. https://.../video.mp4).');
      return;
    }
    if (!uploadAuthorized) {
      setUploadModalError('Confirm that you own or have permission to process this video.');
      return;
    }
    setUploadingToLibrary(true);
    const targetJob = uploadTargetJob;
    const targetMoment = uploadTargetMoment;
    try {
      let mediaId = '';
      if (uploadMode === 'url') {
        const res = await fetch('/api/media/import-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: directVideoUrl.trim(),
            authorizedSource: true,
            ownershipNote: uploadOwnershipNote.trim(),
            sourceVideoId: targetJob?.videoId || undefined,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as { id?: string; filename?: string; error?: string };
        if (!res.ok || !json.id) {
          throw new Error(json.error || `Could not import video URL (${res.status}).`);
        }
        mediaId = json.id;
        await refreshState();
        toast(`Imported ${json.filename || 'video'} to Library`, 'success');
      } else {
        const fd = new FormData();
        fd.append('video', uploadFile!);
        fd.append('authorizedSource', 'true');
        fd.append('ownershipNote', uploadOwnershipNote.trim());
        if (targetJob?.videoId) {
          fd.append('sourceVideoId', targetJob.videoId);
        }
        const media = await uploadVideoFile(fd);
        mediaId = media.id;
      }

      setLinkedMediaId(mediaId);

      let updatedJob: ChannelAnalysisJob | null = targetJob;
      if (targetJob) {
        updatedJob = await handleLinkMediaToJob(targetJob.id, mediaId);
      }

      setUploadModalOpen(false);
      setUploadTargetJob(null);
      setUploadTargetMoment(null);
      setUploadFile(null);
      setDirectVideoUrl('');
      setUploadAuthorized(false);
      setUploadOwnershipNote('');

      if (updatedJob && targetMoment) {
        void handleRenderMoment(updatedJob, targetMoment, mediaId);
      }
    } catch (err) {
      setUploadModalError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingToLibrary(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Section A: Smart Channel / Video / Playlist Discovery */}
      <section className="glass-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent)' }}
            >
              <Youtube className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-[var(--font-display)] font-semibold text-[16px] text-[var(--app-text)]">
                Smart Channel &amp; Video Analyzer
              </h2>
              <p className="text-[12.5px] text-[var(--app-text-muted)] mt-0.5">
                Paste a YouTube channel (`@handle` or `/channel/UC…`), video, or playlist URL to discover eligible videos and extract ranked, monetizable-ready moments.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md border border-[var(--app-border)] text-[var(--app-text-muted)] bg-[var(--app-elevated)]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Rights-Safe Pipeline
          </span>
        </div>

        <form onSubmit={handleDiscover} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--app-text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://www.youtube.com/@handle, /channel/UC..., /playlist?list=..., or video URL"
              className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-[13.5px] text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)] focus:outline-none focus:border-[var(--app-accent)]"
            />
          </div>
          <select
            value={maxResults}
            onChange={(e) => setMaxResults(Number(e.target.value))}
            aria-label="Maximum videos to discover"
            className="min-h-[44px] rounded-xl px-3 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)] sm:w-[125px]"
          >
            <option value={6}>Up to 6</option>
            <option value={12}>Up to 12</option>
            <option value={20}>Up to 20</option>
            <option value={25}>Up to 25</option>
          </select>
          <button
            type="submit"
            disabled={discovering || !urlInput.trim()}
            className="min-h-[44px] px-5 rounded-xl font-medium text-[13.5px] flex items-center justify-center gap-2 transition-opacity disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
          >
            {discovering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {discovering ? 'Discovering…' : 'Discover Videos'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--app-text-subtle)]">
          <span>Quick examples:</span>
          {[
            { label: '@MrBeast', val: 'https://www.youtube.com/@MrBeast' },
            { label: '@MKBHD', val: 'https://www.youtube.com/@mkbhd' },
            { label: '@TED', val: 'https://www.youtube.com/@TED' },
          ].map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => setUrlInput(ex.val)}
              className="px-2.5 py-1 rounded-md border border-[var(--app-border)] bg-[var(--app-elevated)] hover:border-[var(--app-accent)] text-[var(--app-text-muted)] cursor-pointer"
            >
              {ex.label}
            </button>
          ))}
        </div>

        {discoveryError && (
          <div className="rounded-xl p-3 border border-rose-500/30 bg-rose-500/10 text-[12.5px] text-rose-500 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{discoveryError}</span>
          </div>
        )}
      </section>

      {/* Section B & C: Analysis Settings + Discovered Videos */}
      <section className="glass-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-[14.5px] text-[var(--app-text)]">Analysis Settings</h3>
          <button
            type="button"
            onClick={() => setShowTranscriptBox((v) => !v)}
            className="text-[12px] font-medium flex items-center gap-1.5 text-[var(--app-accent)] cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            {showTranscriptBox ? 'Hide Transcript / SRT Box' : 'Optional: Paste Transcript / SRT'}
            {showTranscriptBox ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span className="text-[11.5px] font-medium text-[var(--app-text-muted)]">Clip Duration</span>
            <select
              value={durationPreset}
              onChange={(e) => setDurationPreset(e.target.value as DurationPreset)}
              className="w-full min-h-[42px] rounded-xl px-3 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)]"
            >
              <option value="15-30">15–30 seconds</option>
              <option value="30-45">30–45 seconds</option>
              <option value="45-60">45–60 seconds</option>
              <option value="60-90">60–90 seconds</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11.5px] font-medium text-[var(--app-text-muted)]">Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageMode)}
              className="w-full min-h-[42px] rounded-xl px-3 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)]"
            >
              <option value="auto">Auto Detect</option>
              <option value="english">English</option>
              <option value="hindi">Hindi</option>
              <option value="hinglish">Hinglish</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11.5px] font-medium text-[var(--app-text-muted)]">Top Moments</span>
            <select
              value={clipCount}
              onChange={(e) => setClipCount(Number(e.target.value))}
              className="w-full min-h-[42px] rounded-xl px-3 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)]"
            >
              {[3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  Up to {n} clips
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11.5px] font-medium text-[var(--app-text-muted)]">
              Authorized Source Video (Optional)
            </span>
            <select
              value={linkedMediaId}
              onChange={(e) => setLinkedMediaId(e.target.value)}
              className="w-full min-h-[42px] rounded-xl px-3 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)]"
            >
              <option value="">
                {authorizedMedia.length > 0 ? 'Metadata / Transcript Only' : 'No uploaded video yet'}
              </option>
              {authorizedMedia.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.filename} ({formatTime(m.durationSec)})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--app-text-subtle)] bg-[var(--app-elevated)] border border-[var(--app-border)] rounded-xl px-3.5 py-2.5">
          <div className="flex items-start gap-2">
            <Film className="w-4 h-4 shrink-0 mt-0.5 text-[var(--app-accent)]" />
            <span>
              Linking an uploaded video from <strong>My Video Library</strong> enables full <strong>Whisper audio transcription</strong> and real <strong>FFmpeg MP4 export</strong>. Without it, analysis uses authorized creator transcripts or public chapters &amp; metadata.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openUploadModal(null, null)}
              className="min-h-[34px] px-3 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
            >
              <Upload className="w-3.5 h-3.5" /> Upload in Library
            </button>
            <Link
              to="/library"
              className="inline-flex items-center gap-1 font-medium text-[var(--app-accent)] whitespace-nowrap shrink-0 hover:underline px-1"
            >
              Open Library
            </Link>
          </div>
        </div>

        {showTranscriptBox && (
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-[var(--app-text-muted)] block">
              Paste creator-authorized transcript or SRT subtitles (used when analyzing a single video)
            </label>
            <textarea
              rows={4}
              value={manualTranscript}
              onChange={(e) => setManualTranscript(e.target.value)}
              placeholder="Paste timestamped SRT (00:00:05,000 --> 00:00:12,000) or full video transcript…"
              className="w-full rounded-xl p-3 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[12.5px] font-mono text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
            />
          </div>
        )}

        {/* Discovered Videos List */}
        {discovery && (
          <div className="space-y-3 pt-2 border-t border-[var(--app-border)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-[13.5px] font-semibold text-[var(--app-text)] flex flex-wrap items-center gap-2">
                  <span>
                    {discovery.channel?.channelTitle || discovery.playlistTitle || 'Discovered Videos'}
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--app-elevated)] border border-[var(--app-border)] text-[var(--app-text-muted)]">
                    {discoveryMethodLabel(discovery.discoveryMethod)}
                  </span>
                  {discovery.skippedCount > 0 && (
                    <span className="text-[11px] text-amber-500">
                      {discovery.skippedCount} skipped/unavailable
                    </span>
                  )}
                </div>
              </div>

              {eligibleVideos.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleSelectAllEligible}
                    className="min-h-[38px] px-3 rounded-lg text-[12px] font-medium border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text)] cursor-pointer"
                  >
                    {selectedVideoIds.length === eligibleVideos.length ? 'Clear Selection' : 'Select All Eligible'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedVideoIds.length === 0 || startingJobs}
                    onClick={() =>
                      void startAnalysisForVideos(
                        eligibleVideos.filter((v) => selectedVideoIds.includes(v.videoId))
                      )
                    }
                    className="min-h-[38px] px-4 rounded-lg text-[12.5px] font-medium flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                  >
                    {startingJobs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    Analyze Selected ({selectedVideoIds.length})
                  </button>
                </div>
              )}
            </div>

            {discovery.warnings.length > 0 && (
              <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/25 text-[12px] text-amber-600 dark:text-amber-300 space-y-1">
                {discovery.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto pr-1">
              {discovery.videos.map((v) => {
                const selected = selectedVideoIds.includes(v.videoId);
                return (
                  <div
                    key={v.videoId || v.id}
                    className={`rounded-xl border p-2.5 flex flex-col gap-2.5 transition-colors ${
                      selected
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                        : 'border-[var(--app-border)] bg-[var(--app-canvas)]'
                    } ${!v.eligible ? 'opacity-65' : ''}`}
                  >
                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        disabled={!v.eligible}
                        onClick={() => toggleVideoSelection(v.videoId)}
                        className="relative w-28 h-[64px] rounded-lg overflow-hidden shrink-0 bg-black/30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {v.thumbnailUrl && (
                          <img
                            src={v.thumbnailUrl}
                            alt=""
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        )}
                        {v.durationText && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono">
                            {v.durationText}
                          </span>
                        )}
                        {v.eligible && (
                          <span
                            className={`absolute top-1 left-1 w-5 h-5 rounded flex items-center justify-center border ${
                              selected
                                ? 'bg-[var(--app-accent)] border-[var(--app-accent)] text-white'
                                : 'bg-black/60 border-white/40 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <a
                          href={v.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[12.5px] font-semibold text-[var(--app-text)] line-clamp-2 hover:text-[var(--app-accent)] leading-snug"
                        >
                          {v.title}
                        </a>
                        <div className="text-[11px] text-[var(--app-text-subtle)] truncate flex items-center gap-1.5">
                          <span>{v.channelName}</span>
                          {v.publishedAt && <span>• {v.publishedAt}</span>}
                        </div>
                        <div>
                          {v.eligible ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-500 border border-emerald-500/25">
                              Eligible
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-500 border border-rose-500/25">
                              {v.unavailableReason || 'Unavailable'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--app-border)]">
                      <a
                        href={v.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-[var(--app-text-subtle)] hover:text-[var(--app-text)] inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" /> Open
                      </a>
                      <button
                        type="button"
                        disabled={!v.eligible || startingJobs}
                        onClick={() => void startAnalysisForVideos([v])}
                        className="min-h-[34px] px-3 rounded-lg text-[11.5px] font-medium border border-[var(--app-border)] bg-[var(--app-elevated)] hover:border-[var(--app-accent)] text-[var(--app-text)] disabled:opacity-40 cursor-pointer"
                      >
                        Analyze Video
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Section D & E: Live Jobs & Ranked Viral Moments */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Jobs List */}
        <aside className="xl:col-span-4 space-y-3">
          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-[14.5px] text-[var(--app-text)] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--app-accent)]" />
                Analysis Jobs ({jobs.length})
              </h3>
              <button
                type="button"
                onClick={() => void fetchJobs(true)}
                aria-label="Refresh jobs"
                className="p-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${hasActiveJobs ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {loadingJobs ? (
              <div className="py-8 flex items-center justify-center gap-2 text-[12.5px] text-[var(--app-text-muted)]">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading analysis jobs…
              </div>
            ) : jobs.length === 0 ? (
              <div className="py-6 text-center space-y-2 text-[12.5px] text-[var(--app-text-subtle)]">
                <Video className="w-7 h-7 mx-auto opacity-45" />
                <p>No analysis jobs yet. Discover a channel or paste a video URL above to start.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {jobs.map((job) => {
                  const selected = activeJob?.id === job.id;
                  const active = isJobActive(job.status);
                  return (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => {
                        setSelectedJobId(job.id);
                        setShowTranscriptPreview(false);
                      }}
                      className={`w-full text-left rounded-xl p-3 border transition-colors space-y-2 cursor-pointer ${
                        selected
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                          : 'border-[var(--app-border)] bg-[var(--app-canvas)] hover:border-[var(--app-accent)]/50'
                      }`}
                    >
                      <div className="flex gap-2.5">
                        {job.thumbnailUrl && (
                          <img
                            src={job.thumbnailUrl}
                            alt=""
                            className="w-16 h-10 rounded object-cover shrink-0 bg-black/20"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[12.5px] font-semibold text-[var(--app-text)] line-clamp-1">
                            {job.title || job.videoId || job.videoUrl}
                          </div>
                          <div className="text-[11px] text-[var(--app-text-subtle)] truncate">
                            {job.channelName || 'YouTube'} • {job.durationPreset}s
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="flex items-center gap-1 font-medium text-[var(--app-text-muted)]">
                            {active && <Loader2 className="w-3 h-3 animate-spin text-[var(--app-accent)]" />}
                            {job.status === 'ready_for_review' && (
                              <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                            )}
                            {job.status === 'failed' && <AlertTriangle className="w-3 h-3 text-rose-500" />}
                            {job.stageMessage || job.status.replace(/_/g, ' ')}
                          </span>
                          <span className="num-tab text-[var(--app-text-subtle)]">{job.progress}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--app-elevated)] overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              job.status === 'failed'
                                ? 'bg-rose-500'
                                : job.status === 'ready_for_review'
                                ? 'bg-emerald-500'
                                : 'bg-[var(--app-accent)]'
                            }`}
                            style={{ width: `${Math.max(6, job.progress)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10.5px] text-[var(--app-text-subtle)]">
                        <span>{transcriptSourceLabel(job.transcriptSource)}</span>
                        <span>{job.moments.length} moments</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Active Job Moments & Export Controls */}
        <div className="xl:col-span-8 space-y-4">
          {!activeJob ? (
            <div className="glass-card rounded-2xl p-8 text-center space-y-2 text-[var(--app-text-subtle)]">
              <Flame className="w-9 h-9 mx-auto opacity-40 text-[var(--app-accent)]" />
              <h3 className="text-[15px] font-semibold text-[var(--app-text)]">
                Select or Start an Analysis Job
              </h3>
              <p className="text-[13px] max-w-md mx-auto">
                Ranked viral moments, 6-part weighted scoring, monetization suitability checks, and real FFmpeg clip exports appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Active Job Header */}
              <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-[var(--font-display)] font-semibold text-[16px] text-[var(--app-text)]">
                        {activeJob.title}
                      </h3>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text-muted)]">
                        {transcriptSourceLabel(activeJob.transcriptSource)}
                      </span>
                    </div>
                    <p className="text-[12px] text-[var(--app-text-subtle)]">
                      {activeJob.channelName}
                      {activeJob.durationSec > 0 && ` • ${formatTime(activeJob.durationSec)}${activeJob.durationPrecision === 'estimated' ? ' (est.)' : ''}`}
                      {activeJob.modelUsed && ` • Model: ${activeJob.modelUsed}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeJob.status === 'failed' && (
                      <button
                        type="button"
                        onClick={() => void handleRetryJob(activeJob.id)}
                        className="min-h-[38px] px-3.5 rounded-lg text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer"
                        style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Retry
                      </button>
                    )}
                    {activeJob.transcriptSegments.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowTranscriptPreview((v) => !v)}
                        className="min-h-[38px] px-3 rounded-lg text-[12px] font-medium border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text)] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Subtitles className="w-3.5 h-3.5" />
                        Transcript ({activeJob.transcriptSegments.length})
                      </button>
                    )}
                  </div>
                </div>

                {activeJob.error && (
                  <div className="rounded-xl p-3 bg-rose-500/10 border border-rose-500/30 text-[12.5px] text-rose-500 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{activeJob.error}</span>
                  </div>
                )}

                {showTranscriptPreview && activeJob.transcriptSegments.length > 0 && (
                  <div className="rounded-xl p-3 bg-[var(--app-canvas)] border border-[var(--app-border)] max-h-56 overflow-y-auto space-y-1.5 text-[12px]">
                    {activeJob.transcriptSegments.slice(0, 80).map((seg, i) => (
                      <div key={i} className="flex gap-2.5">
                        <span className="font-mono text-[11px] text-[var(--app-accent)] shrink-0">
                          {formatTime(seg.start)}
                        </span>
                        <span className="text-[var(--app-text-muted)]">{seg.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Global Clip Export Bar */}
                {activeJob.moments.length > 0 && (
                  <div className="pt-3 border-t border-[var(--app-border)] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--app-text)]">
                        <Clapperboard className="w-4 h-4 text-[var(--app-accent)]" />
                        FFmpeg Clip Export Settings
                      </div>
                      <button
                        type="button"
                        onClick={() => openUploadModal(activeJob, null)}
                        className="min-h-[32px] px-3 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text)] hover:border-[var(--app-accent)]"
                      >
                        <Upload className="w-3.5 h-3.5 text-[var(--app-accent)]" /> Upload in Library
                      </button>
                    </div>

                    {/* Linked Authorized Source Video Row */}
                    {(() => {
                      const activeLinkedMedia = authorizedMedia.find(
                        (m) => m.id === (activeJob.linkedMediaId || linkedMediaId)
                      );
                      return (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl px-3 py-2 bg-[var(--app-canvas)] border border-[var(--app-border)]">
                          <div className="flex items-center gap-2 text-[12px] min-w-0 flex-1">
                            {activeLinkedMedia ? (
                              <>
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                <span className="text-[var(--app-text)] truncate">
                                  Source video linked: <strong>{activeLinkedMedia.filename}</strong> ({formatTime(activeLinkedMedia.durationSec)})
                                </span>
                              </>
                            ) : (
                              <>
                                <Film className="w-4 h-4 text-amber-500 shrink-0" />
                                <span className="text-[var(--app-text-muted)]">
                                  Link an authorized video file from My Video Library to generate real MP4 clips.
                                </span>
                              </>
                            )}
                          </div>
                          {authorizedMedia.length > 0 && (
                            <select
                              value={activeJob.linkedMediaId || ''}
                              disabled={linkingMedia}
                              aria-label="Link authorized video from My Video Library"
                              onChange={(e) => {
                                const id = e.target.value;
                                if (id) void handleLinkMediaToJob(activeJob.id, id);
                              }}
                              className="min-h-[34px] rounded-lg px-2.5 bg-[var(--app-elevated)] border border-[var(--app-border)] text-[12px] text-[var(--app-text)] sm:max-w-[230px]"
                            >
                              <option value="">Select from Library…</option>
                              {authorizedMedia.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.filename} ({formatTime(m.durationSec)})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <select
                        value={aspectRatio}
                        onChange={(e) => setAspectRatio(e.target.value as '9:16' | '1:1' | '16:9')}
                        className="min-h-[40px] rounded-lg px-2.5 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[12.5px] text-[var(--app-text)]"
                      >
                        <option value="9:16">9:16 Vertical (Shorts/Reels)</option>
                        <option value="1:1">1:1 Square</option>
                        <option value="16:9">16:9 Landscape</option>
                      </select>
                      <select
                        value={framingMode}
                        onChange={(e) => setFramingMode(e.target.value as 'fit_blur' | 'smart_crop')}
                        className="min-h-[40px] rounded-lg px-2.5 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[12.5px] text-[var(--app-text)]"
                      >
                        <option value="fit_blur">Blurred Fit (No Head Crop)</option>
                        <option value="smart_crop">Smart Center Crop</option>
                      </select>
                      <select
                        value={subtitleStyle}
                        onChange={(e) =>
                          setSubtitleStyle(
                            e.target.value as 'bold' | 'clean' | 'gaming' | 'minimal' | 'highlighted'
                          )
                        }
                        className="min-h-[40px] rounded-lg px-2.5 bg-[var(--app-canvas)] border border-[var(--app-border)] text-[12.5px] text-[var(--app-text)]"
                      >
                        <option value="bold">Captions: Bold</option>
                        <option value="highlighted">Captions: Highlighted</option>
                        <option value="gaming">Captions: Gaming</option>
                        <option value="clean">Captions: Clean</option>
                        <option value="minimal">Captions: Minimal</option>
                      </select>
                      <label className="min-h-[40px] px-3 rounded-lg bg-[var(--app-canvas)] border border-[var(--app-border)] flex items-center gap-2 text-[12px] text-[var(--app-text)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={burnSubtitles}
                          onChange={(e) => setBurnSubtitles(e.target.checked)}
                          className="accent-[var(--app-accent)]"
                        />
                        Burn Captions
                      </label>
                    </div>
                    <input
                      type="text"
                      value={textOverlay}
                      onChange={(e) => setTextOverlay(e.target.value)}
                      maxLength={80}
                      placeholder="Optional top text overlay for generated clips (e.g. WAIT FOR THE END)"
                      className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--app-canvas)] border border-[var(--app-border)] text-[12.5px] text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)]"
                    />
                  </div>
                )}

                <p className="text-[11px] text-[var(--app-text-subtle)]">
                  Scores and monetization notes are AI-assisted estimates to help editorial review — they do not guarantee virality or platform monetization approval.
                </p>
              </div>

              {/* Loading State */}
              {isJobActive(activeJob.status) && activeJob.moments.length === 0 && (
                <div className="glass-card rounded-2xl p-8 text-center space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto text-[var(--app-accent)]" />
                  <div className="text-[14px] font-semibold text-[var(--app-text)]">
                    {activeJob.stageMessage || 'Analyzing video…'}
                  </div>
                  <div className="max-w-sm mx-auto h-2 rounded-full bg-[var(--app-elevated)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--app-accent)] transition-all"
                      style={{ width: `${Math.max(10, activeJob.progress)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Moments Cards */}
              {activeJob.moments.map((m, index) => {
                const mon = monetizationMeta(m.monetizationSuitability);
                const MonIcon = mon.icon;
                const busy = momentBusyId === m.id || m.renderStatus === 'rendering';
                const errText = renderErrors[m.id] || m.renderError;

                return (
                  <article
                    key={m.id}
                    className={`glass-card rounded-2xl p-4 sm:p-5 space-y-4 border ${
                      m.reviewStatus === 'approved'
                        ? 'border-emerald-500/40'
                        : m.reviewStatus === 'rejected'
                        ? 'border-rose-500/30 opacity-75'
                        : 'border-[var(--app-border)]'
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-semibold px-2 py-0.5 rounded bg-[var(--app-elevated)] border border-[var(--app-border)] text-[var(--app-text)]">
                            #{index + 1}
                          </span>
                          <span className="font-mono px-2 py-0.5 rounded bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
                            {formatTime(m.startSec)} – {formatTime(m.endSec)} ({Math.round(m.durationSec)}s)
                          </span>
                          <span className={`inline-flex items-center gap-1 font-medium px-2 py-0.5 rounded border ${mon.className}`}>
                            <MonIcon className="w-3 h-3" /> {mon.label}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[var(--app-elevated)] border border-[var(--app-border)] text-[var(--app-text-muted)]">
                            {m.suggestedPlatform}
                          </span>
                        </div>

                        <h4 className="font-[var(--font-display)] font-semibold text-[15.5px] text-[var(--app-text)] leading-snug">
                          {m.title}
                        </h4>
                        <p className="text-[12.5px] text-[var(--app-accent)] font-medium">
                          Opening Hook: “{m.hook}”
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div className={`num-tab text-[26px] font-bold leading-none ${scoreTone(m.viralScore)}`}>
                          {m.viralScore}
                        </div>
                        <div className="text-[10.5px] uppercase tracking-wider text-[var(--app-text-subtle)] mt-1">
                          Viral Score
                        </div>
                      </div>
                    </div>

                    {/* 6-Part Weighted Breakdown */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      {SCORE_METRICS.map((metric) => {
                        const val = Math.round(m.scoreBreakdown[metric.key] ?? 0);
                        return (
                          <div
                            key={metric.key}
                            className="rounded-lg p-2 bg-[var(--app-canvas)] border border-[var(--app-border)] space-y-1"
                          >
                            <div className="flex items-center justify-between text-[10.5px]">
                              <span className="text-[var(--app-text-muted)]">{metric.label}</span>
                              <span className="text-[var(--app-text-subtle)]">{metric.weight}</span>
                            </div>
                            <div className="text-[13px] font-semibold num-tab text-[var(--app-text)]">
                              {val}
                            </div>
                            <div className="h-1 rounded-full bg-[var(--app-elevated)] overflow-hidden">
                              <div
                                className="h-full bg-[var(--app-accent)]"
                                style={{ width: `${Math.min(100, Math.max(0, val))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Reasoning & Monetization Details */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12.5px]">
                      <div className="rounded-xl p-3 bg-[var(--app-canvas)] border border-[var(--app-border)] space-y-1.5">
                        <div className="font-semibold text-[var(--app-text)]">Why It Works</div>
                        <p className="text-[var(--app-text-muted)] leading-relaxed">{m.reason}</p>
                        {m.description && (
                          <p className="text-[var(--app-text-subtle)] text-[12px] pt-1 border-t border-[var(--app-border)]">
                            {m.description}
                          </p>
                        )}
                      </div>
                      <div className="rounded-xl p-3 bg-[var(--app-canvas)] border border-[var(--app-border)] space-y-1.5">
                        <div className="font-semibold text-[var(--app-text)]">
                          Monetization &amp; Rights Check
                        </div>
                        <p className="text-[var(--app-text-muted)]">
                          <strong>Originality:</strong> {m.originalityNote}
                        </p>
                        <p className="text-[var(--app-text-muted)]">
                          <strong>Copyright Risk:</strong> {m.copyrightRiskNote}
                        </p>
                        <p className="text-[var(--app-text-subtle)] text-[11.5px]">
                          <strong>Thumbnail Text:</strong> {m.thumbnailText} • <strong>Audience:</strong> {m.suggestedAudience}
                        </p>
                      </div>
                    </div>

                    {/* Tags / Keywords */}
                    {(m.tags.length > 0 || m.searchKeywords.length > 0) && (
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {m.tags.slice(0, 6).map((t) => (
                          <span
                            key={`t-${t}`}
                            className="px-2 py-0.5 rounded bg-[var(--app-elevated)] border border-[var(--app-border)] text-[var(--app-text-muted)]"
                          >
                            #{t.replace(/^#/, '')}
                          </span>
                        ))}
                        {m.searchKeywords.slice(0, 4).map((k) => (
                          <span
                            key={`k-${k}`}
                            className="px-2 py-0.5 rounded bg-[var(--app-accent-soft)] text-[var(--app-accent)]"
                          >
                            {k}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Error if FFmpeg render failed / no linked video */}
                    {errText && (
                      <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/30 text-[12px] text-amber-600 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-start gap-2">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                          {errText}
                        </span>
                        <button
                          type="button"
                          onClick={() => openUploadModal(activeJob, m)}
                          className="min-h-[34px] px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                          style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                        >
                          <Upload className="w-3.5 h-3.5" /> Upload in Library
                        </button>
                      </div>
                    )}

                    {/* Real Rendered MP4 Preview */}
                    {m.renderStatus === 'completed' && m.renderedClip && (
                      <div className="rounded-xl p-3 bg-[var(--app-canvas)] border border-emerald-500/30 flex flex-col sm:flex-row gap-4 items-center">
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          src={m.renderedClip.fileUrl}
                          className="w-full sm:w-44 max-h-72 rounded-lg bg-black object-contain shrink-0"
                        />
                        <div className="flex-1 w-full space-y-2.5 text-[12.5px]">
                          <div className="flex items-center gap-2 text-emerald-500 font-semibold">
                            <CheckCircle2 className="w-4 h-4" /> Real FFmpeg MP4 Ready
                          </div>
                          <div className="text-[var(--app-text-muted)] flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                            <span>{m.renderedClip.aspectRatio}</span>
                            <span>{m.renderedClip.width}×{m.renderedClip.height}</span>
                            <span>{m.renderedClip.framingMode === 'fit_blur' ? 'Blurred Fit' : 'Smart Crop'}</span>
                            <span>{formatBytes(m.renderedClip.fileSizeBytes)}</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <a
                              href={m.renderedClip.downloadUrl}
                              download
                              onClick={() => trackEvent('clip_downloaded', { path: '/agent', userId })}
                              className="min-h-[40px] px-4 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5"
                              style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                            >
                              <Download className="w-4 h-4" /> Download MP4
                            </a>
                            {m.renderedClip.srtUrl && (
                              <a
                                href={m.renderedClip.srtUrl}
                                download
                                className="min-h-[40px] px-3 rounded-lg text-[12px] font-medium border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text)] inline-flex items-center gap-1.5"
                              >
                                <Subtitles className="w-3.5 h-3.5" /> SRT
                              </a>
                            )}
                            {m.renderedClip.vttUrl && (
                              <a
                                href={m.renderedClip.vttUrl}
                                download
                                className="min-h-[40px] px-3 rounded-lg text-[12px] font-medium border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text)] inline-flex items-center gap-1.5"
                              >
                                <Subtitles className="w-3.5 h-3.5" /> VTT
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Action Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--app-border)]">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleReviewMoment(
                              activeJob.id,
                              m.id,
                              m.reviewStatus === 'approved' ? 'pending' : 'approved'
                            )
                          }
                          className={`min-h-[38px] px-3 rounded-lg text-[12px] font-medium border flex items-center gap-1.5 cursor-pointer ${
                            m.reviewStatus === 'approved'
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                              : 'bg-[var(--app-elevated)] border-[var(--app-border)] text-[var(--app-text)] hover:border-emerald-500/40'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleReviewMoment(
                              activeJob.id,
                              m.id,
                              m.reviewStatus === 'rejected' ? 'pending' : 'rejected'
                            )
                          }
                          className={`min-h-[38px] px-3 rounded-lg text-[12px] font-medium border flex items-center gap-1.5 cursor-pointer ${
                            m.reviewStatus === 'rejected'
                              ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
                              : 'bg-[var(--app-elevated)] border-[var(--app-border)] text-[var(--app-text)] hover:border-rose-500/40'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRenderMoment(activeJob, m)}
                        className="min-h-[40px] px-4 rounded-lg text-[12.5px] font-medium flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                        style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                      >
                        {m.renderStatus === 'rendering' ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Clapperboard className="w-4 h-4" />
                        )}
                        {m.renderStatus === 'rendering'
                          ? 'Rendering with FFmpeg…'
                          : m.renderedClip
                          ? 'Regenerate Clip'
                          : 'Generate MP4 Clip'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Inline Upload in Library & Link Modal */}
      {uploadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-library-modal-title"
          onClick={closeUploadModal}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3
                  id="upload-library-modal-title"
                  className="font-[var(--font-display)] font-semibold text-[16px] text-[var(--app-text)] flex items-center gap-2"
                >
                  <Upload className="w-4 h-4 text-[var(--app-accent)]" />
                  Upload Authorized Video to Library
                </h3>
                <p className="text-[12.5px] text-[var(--app-text-muted)]">
                  {uploadTargetMoment
                    ? `Upload your authorized copy to link it and generate "${uploadTargetMoment.title}".`
                    : uploadTargetJob
                    ? `Upload your authorized copy to link it directly to "${uploadTargetJob.title}".`
                    : 'Saves directly to My Video Library for Whisper transcription and real FFmpeg MP4 clipping.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeUploadModal}
                disabled={uploadingToLibrary}
                aria-label="Close upload dialog"
                className="p-1.5 rounded-lg text-[var(--app-text-subtle)] hover:text-[var(--app-text)] hover:bg-[var(--app-elevated)] cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {uploadTargetJob && authorizedMedia.length > 0 && (
              <div className="rounded-xl p-3 bg-[var(--app-canvas)] border border-[var(--app-border)] space-y-2">
                <div className="text-[11.5px] font-medium text-[var(--app-text-muted)]">
                  Or link a video already in My Video Library:
                </div>
                <div className="flex flex-wrap gap-2">
                  {authorizedMedia.slice(0, 4).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={linkingMedia || uploadingToLibrary}
                      onClick={async () => {
                        const updated = await handleLinkMediaToJob(uploadTargetJob.id, m.id);
                        if (updated) {
                          const momentToRun = uploadTargetMoment;
                          setUploadModalOpen(false);
                          setUploadTargetJob(null);
                          setUploadTargetMoment(null);
                          if (momentToRun) {
                            void handleRenderMoment(updated, momentToRun, m.id);
                          }
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11.5px] border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text)] hover:border-[var(--app-accent)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Film className="w-3 h-3 text-[var(--app-accent)] shrink-0" />
                      <span className="truncate max-w-[190px]">{m.filename}</span>
                      <span className="text-[var(--app-text-subtle)]">({formatTime(m.durationSec)})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)]">
              <button
                type="button"
                onClick={() => {
                  setUploadMode('file');
                  setUploadModalError('');
                }}
                className={`min-h-[36px] rounded-lg text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  uploadMode === 'file'
                    ? 'bg-[var(--app-elevated)] text-[var(--app-text)] border border-[var(--app-border)] shadow-sm'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                <Upload className="w-3.5 h-3.5" /> Upload File
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadMode('url');
                  setUploadModalError('');
                }}
                className={`min-h-[36px] rounded-lg text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  uploadMode === 'url'
                    ? 'bg-[var(--app-elevated)] text-[var(--app-text)] border border-[var(--app-border)] shadow-sm'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" /> Direct Video URL
              </button>
            </div>

            <form onSubmit={handleInlineUploadSubmit} className="space-y-3.5">
              {uploadMode === 'file' ? (
                <label className="block border-2 border-dashed border-[var(--app-border)] hover:border-[var(--app-accent)] rounded-xl p-5 text-center cursor-pointer bg-[var(--app-canvas)] transition-colors">
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,video/x-matroska,video/x-msvideo,video/webm,.mp4,.mov,.mkv,.avi,.webm"
                    className="hidden"
                    onChange={(e) => {
                      setUploadFile(e.target.files?.[0] || null);
                      setUploadModalError('');
                    }}
                  />
                  {uploadFile ? (
                    <div className="space-y-1">
                      <div className="text-[13px] font-semibold text-[var(--app-text)] truncate">
                        {uploadFile.name}
                      </div>
                      <div className="text-[11.5px] text-[var(--app-text-subtle)]">
                        {formatBytes(uploadFile.size)} • Click to replace
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5 text-[var(--app-text-muted)]">
                      <Video className="w-7 h-7 mx-auto text-[var(--app-accent)]" />
                      <div className="text-[13px] font-medium text-[var(--app-text)]">
                        Choose a video file (MP4, MOV, MKV, AVI, WebM)
                      </div>
                      <div className="text-[11.5px] text-[var(--app-text-subtle)]">
                        Own a YouTube video? Download it from <strong>YouTube Studio → Content → Download</strong>, then upload here.
                      </div>
                    </div>
                  )}
                </label>
              ) : (
                <div className="space-y-2 rounded-xl p-4 bg-[var(--app-canvas)] border border-[var(--app-border)]">
                  <label className="block space-y-1">
                    <span className="text-[12px] font-medium text-[var(--app-text)]">
                      Direct Public Video URL
                    </span>
                    <input
                      type="url"
                      value={directVideoUrl}
                      onChange={(e) => {
                        setDirectVideoUrl(e.target.value);
                        setUploadModalError('');
                      }}
                      placeholder="https://example.com/your-video.mp4"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] text-[12.5px] text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)] focus:outline-none focus:border-[var(--app-accent)]"
                    />
                  </label>
                  <p className="text-[11.5px] text-[var(--app-text-subtle)] leading-relaxed">
                    Works with direct <strong>.mp4</strong>, <strong>.mov</strong>, <strong>.webm</strong>, <strong>.mkv</strong>, or <strong>.avi</strong> file links from your own cloud storage, CDN, or server. For YouTube videos, export your copy from YouTube Studio and use the <strong>Upload File</strong> tab.
                  </p>
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-[var(--app-text-muted)]">
                  Ownership / Permission Note (optional)
                </span>
                <input
                  type="text"
                  value={uploadOwnershipNote}
                  onChange={(e) => setUploadOwnershipNote(e.target.value)}
                  placeholder="e.g. My own recording / Creator licensed footage"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-[12.5px] text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)]"
                />
              </label>

              <label className="flex items-start gap-2.5 text-[12px] text-[var(--app-text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={uploadAuthorized}
                  onChange={(e) => setUploadAuthorized(e.target.checked)}
                  className="mt-0.5 accent-[var(--app-accent)]"
                />
                <span>
                  I confirm I own or have written permission from the creator to upload and clip this video.
                </span>
              </label>

              {uploadModalError && (
                <div className="rounded-xl p-2.5 bg-rose-500/10 border border-rose-500/30 text-[12px] text-rose-500 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{uploadModalError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--app-border)]">
                <Link
                  to="/library"
                  onClick={closeUploadModal}
                  className="text-[12px] text-[var(--app-text-subtle)] hover:text-[var(--app-accent)] hover:underline"
                >
                  Open full Library page
                </Link>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingToLibrary}
                    onClick={closeUploadModal}
                    className="min-h-[40px] px-3.5 rounded-xl text-[12.5px] font-medium border border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text)] cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      uploadingToLibrary ||
                      !uploadAuthorized ||
                      (uploadMode === 'file' ? !uploadFile : !directVideoUrl.trim())
                    }
                    className="min-h-[40px] px-4 rounded-xl text-[12.5px] font-medium inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                  >
                    {uploadingToLibrary ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : uploadMode === 'url' ? (
                      <Link2 className="w-4 h-4" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    {uploadingToLibrary
                      ? uploadMode === 'url'
                        ? 'Importing…'
                        : 'Uploading…'
                      : uploadTargetMoment
                      ? uploadMode === 'url'
                        ? 'Import & Generate MP4'
                        : 'Upload & Generate MP4'
                      : uploadTargetJob
                      ? uploadMode === 'url'
                        ? 'Import & Link Video'
                        : 'Upload & Link Video'
                      : uploadMode === 'url'
                      ? 'Import to Library'
                      : 'Upload to Library'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
