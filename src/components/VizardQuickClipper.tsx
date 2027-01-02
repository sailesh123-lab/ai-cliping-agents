import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Download,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStudio } from '../context/StudioContext';
import type { TranscriptSegment } from '../types';
import { trackEvent } from '../utils/analytics';
import { formatBytes, formatTime, scoreTone } from '../utils/media';
import { EditedTimelineStudio, type EditedVideoData, type TimelinePlanData } from './EditedTimelineStudio';

type DurationPreset = 'auto' | '15-30' | '30-45' | '45-60' | '60-90';
type AspectRatio = '9:16' | '1:1' | '16:9';
type LanguageMode = 'auto' | 'english' | 'hindi' | 'hinglish' | 'nepali';
type FramingMode = 'fit_blur' | 'smart_crop';
type CaptionStyle = 'bold' | 'clean' | 'highlighted' | 'gaming' | 'minimal';
type MonetizationStatus = 'advertiser_friendly' | 'needs_review' | 'limited_risk';

type JobStatus =
  | 'queued'
  | 'extracting_metadata'
  | 'transcribing'
  | 'detecting_scenes'
  | 'analyzing_vision'
  | 'detecting_moments'
  | 'rendering_clips'
  | 'completed'
  | 'failed';

interface ScoreBreakdown {
  hookStrength: number;
  emotionalEngagement: number;
  informationValue: number;
  curiositySurprise: number;
  standaloneContext: number;
  visualEngagement: number;
  audioClarity: number;
  storytelling?: number;
  audienceRelevance?: number;
}

interface SmartMoment {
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
  scoreBreakdown: ScoreBreakdown;
  penaltiesApplied?: string[];
  monetizationSuitability: MonetizationStatus;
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
    aspectRatio: AspectRatio;
    framingMode: FramingMode;
    width: number;
    height: number;
    fileSizeBytes: number;
    durationSec: number;
    createdAt: string;
  };
}

interface SceneCut {
  timeSec: number;
  score?: number;
}

interface SilenceWindow {
  startSec: number;
  endSec: number;
  durationSec: number;
}

interface KeyframeInsight {
  timeSec: number;
  visualType: string;
  summary: string;
}

interface SmartClipJob {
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
  durationPreset: DurationPreset;
  aspectRatio: AspectRatio;
  language: LanguageMode;
  clipCount: number;
  fileHash: string;
  fromCache: boolean;
  status: JobStatus;
  progress: number;
  stageMessage: string;
  error?: string;
  transcriptSource: 'faster_whisper' | 'groq_whisper' | 'hf_whisper' | 'library_cache' | 'none';
  transcriptSegments: TranscriptSegment[];
  transcriptNote?: string;
  scenes: SceneCut[];
  silenceWindows: SilenceWindow[];
  visionInsights: KeyframeInsight[];
  visionModelUsed: string | null;
  visionMode: 'keyframe_sampling' | 'skipped';
  agentModelUsed: string | null;
  moments: SmartMoment[];
  autoRenderClips?: boolean;
  clipsRenderedCount?: number;
  clipsTargetCount?: number;
  autoGenerateEditedVideo?: boolean;
  timelinePlan?: TimelinePlanData;
  editedVideoStatus?: 'idle' | 'rendering' | 'completed' | 'failed';
  editedVideoError?: string;
  editedVideo?: EditedVideoData;
  supabaseSynced?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface YtDiscoveredVideo {
  id: string;
  videoId?: string;
  youtubeUrl: string;
  title: string;
  channelName: string;
  thumbnailUrl?: string;
  durationSec?: number;
  durationText?: string;
  eligible: boolean;
  unavailableReason?: string;
}

interface YtHookMoment {
  id: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  hook: string;
  title: string;
  reason: string;
  viralScore: number;
  monetizationSuitability: MonetizationStatus;
}

interface YtInlineJob {
  id: string;
  title: string;
  videoUrl: string;
  thumbnailUrl?: string;
  durationSec: number;
  status: string;
  progress: number;
  stageMessage: string;
  modelUsed?: string;
  transcriptSource?: string;
  error?: string;
  moments: YtHookMoment[];
}

function isYouTubeUrl(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  if (!s) return false;
  if (s.startsWith('@') && s.length > 2) return true;
  return /(^https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(s);
}

interface EditDraft {
  title: string;
  hook: string;
  description: string;
  hashtagsText: string;
  keywordsText: string;
  thumbnailText: string;
  startSec: string;
  endSec: string;
}

interface RenderOpts {
  aspectRatio: AspectRatio;
  framingMode: FramingMode;
  subtitleStyle: CaptionStyle;
  burnSubtitles: boolean;
  textOverlay: string;
}

const ACTIVE_STATUSES: JobStatus[] = [
  'queued',
  'extracting_metadata',
  'transcribing',
  'detecting_scenes',
  'analyzing_vision',
  'detecting_moments',
  'rendering_clips',
];

const PIPELINE_STEPS: Array<{ key: JobStatus; label: string }> = [
  { key: 'extracting_metadata', label: 'Metadata' },
  { key: 'transcribing', label: 'Transcript' },
  { key: 'detecting_scenes', label: 'Scenes' },
  { key: 'analyzing_vision', label: 'Vision' },
  { key: 'detecting_moments', label: 'Ranking' },
  { key: 'rendering_clips', label: 'Clips' },
];

const SCORE_METRICS: Array<{ key: keyof ScoreBreakdown; label: string; weight: string }> = [
  { key: 'hookStrength', label: 'Hook', weight: '25%' },
  { key: 'emotionalEngagement', label: 'Emotion', weight: '20%' },
  { key: 'informationValue', label: 'Info', weight: '15%' },
  { key: 'curiositySurprise', label: 'Curiosity', weight: '15%' },
  { key: 'standaloneContext', label: 'Context', weight: '10%' },
  { key: 'visualEngagement', label: 'Visual', weight: '10%' },
  { key: 'audioClarity', label: 'Audio', weight: '5%' },
];

function isJobActive(status: JobStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

function stepIndexForStatus(status: JobStatus): number {
  if (status === 'completed') return PIPELINE_STEPS.length;
  if (status === 'queued') return 0;
  const idx = PIPELINE_STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

function transcriptLabel(src: SmartClipJob['transcriptSource']): string {
  if (src === 'faster_whisper') return 'Faster-Whisper';
  if (src === 'groq_whisper') return 'Groq Whisper';
  if (src === 'hf_whisper') return 'HF Whisper';
  if (src === 'library_cache') return 'Cached Transcript';
  return 'Visual / No Speech';
}

function monetizationBadge(status: MonetizationStatus) {
  if (status === 'advertiser_friendly') {
    return {
      label: 'Advertiser-Friendly',
      icon: ShieldCheck,
      cls: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    };
  }
  if (status === 'limited_risk') {
    return {
      label: 'Limited Risk',
      icon: XCircle,
      cls: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/30',
    };
  }
  return {
    label: 'Needs Review',
    icon: ShieldAlert,
    cls: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/30',
  };
}

function riskCls(level: 'low' | 'medium' | 'high'): string {
  if (level === 'low') return 'text-emerald-600 dark:text-emerald-400 border-emerald-500/25 bg-emerald-500/10';
  if (level === 'high') return 'text-rose-600 dark:text-rose-400 border-rose-500/25 bg-rose-500/10';
  return 'text-amber-600 dark:text-amber-400 border-amber-500/25 bg-amber-500/10';
}

export function VizardQuickClipper() {
  const { user } = useAuth();
  const { state, refreshState, toast } = useStudio();
  const userId = user?.uid || 'guest';

  // Source input state
  const [sourceMode, setSourceMode] = useState<'upload' | 'url' | 'library'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [libraryMediaId, setLibraryMediaId] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Generation options
  const [durationPreset, setDurationPreset] = useState<DurationPreset>('auto');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [language, setLanguage] = useState<LanguageMode>('auto');
  const [clipCount, setClipCount] = useState(5);
  const [autoRenderClips, setAutoRenderClips] = useState(true);
  const [autoEditTimeline, setAutoEditTimeline] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Jobs state
  const [jobs, setJobs] = useState<SmartClipJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  // Seamless inline YouTube authorized analyzer state (avoids dead-end error on YT links!)
  const [ytNotice, setYtNotice] = useState('');
  const [ytVideos, setYtVideos] = useState<YtDiscoveredVideo[]>([]);
  const [ytActiveJob, setYtActiveJob] = useState<YtInlineJob | null>(null);
  const [ytAnalyzingId, setYtAnalyzingId] = useState<string | null>(null);

  // Details & editing state
  const [showInsights, setShowInsights] = useState(false);
  const [insightTab, setInsightTab] = useState<'transcript' | 'scenes' | 'vision'>('transcript');
  const [expandedBreakdown, setExpandedBreakdown] = useState<Record<string, boolean>>({});
  const [openEditorId, setOpenEditorId] = useState<string | null>(null);
  const [editDrafts, setEditDrafts] = useState<Record<string, EditDraft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [renderPrefs, setRenderPrefs] = useState<Record<string, RenderOpts>>({});

  const activeJob = useMemo(
    () => jobs.find((j) => j.id === activeJobId) || jobs[0] || null,
    [jobs, activeJobId]
  );

  const authorizedLibrary = useMemo(
    () => (state?.media || []).filter((m) => Boolean(m.storedFilename)),
    [state?.media]
  );

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch(`/api/smart-clip/jobs?userId=${encodeURIComponent(userId)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { jobs?: SmartClipJob[] };
      const list = Array.isArray(data.jobs) ? data.jobs : [];
      setJobs(list);
      setActiveJobId((prev) => (prev && list.some((j) => j.id === prev) ? prev : list[0]?.id || null));
    } catch {
      // keep existing UI state on transient poll hiccup
    } finally {
      setLoadingJobs(false);
    }
  }, [userId]);

  useEffect(() => {
    void fetchJobs();
  }, [fetchJobs]);

  // Poll active jobs every 2s until complete/failed
  const hasRunningJob = useMemo(() => jobs.some((j) => isJobActive(j.status)), [jobs]);
  useEffect(() => {
    if (!hasRunningJob) return;
    const timer = window.setInterval(() => {
      void fetchJobs();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [hasRunningJob, fetchJobs]);

  // Poll active inline YouTube authorized analysis job
  useEffect(() => {
    if (!ytActiveJob) return;
    if (
      ytActiveJob.status === 'ready_for_review' ||
      ytActiveJob.status === 'completed' ||
      ytActiveJob.status === 'failed'
    ) {
      return;
    }
    const t = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/channel-agent/jobs/${encodeURIComponent(ytActiveJob.id)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { job?: YtInlineJob };
        if (data.job) setYtActiveJob(data.job);
      } catch {
        // ignore transient poll error
      }
    }, 1800);
    return () => window.clearInterval(t);
  }, [ytActiveJob]);

  const startInlineYtAnalysis = async (v: YtDiscoveredVideo) => {
    setYtAnalyzingId(v.id);
    setSubmitError('');
    try {
      const safePreset = durationPreset === 'auto' ? '30-45' : durationPreset;
      const res = await fetch('/api/channel-agent/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          videoId: v.videoId || v.id,
          videoUrl: v.youtubeUrl,
          title: v.title,
          channelName: v.channelName,
          thumbnailUrl: v.thumbnailUrl || '',
          durationSec: v.durationSec || 0,
          durationPreset: safePreset,
          language,
          clipCount,
        }),
      });
      const data = (await res.json()) as { job?: YtInlineJob; error?: string };
      if (!res.ok || !data.job) throw new Error(data.error || 'Could not start authorized YouTube hook analysis.');
      setYtActiveJob(data.job);
      toast('Analyzing authorized YouTube metadata & hooks…', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'YouTube hook analysis failed.';
      setSubmitError(msg);
      toast(msg, 'error');
    } finally {
      setYtAnalyzingId(null);
    }
  };

  const handleFilePick = (file: File | null) => {
    setSubmitError('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const okExt = /\.(mp4|mov|mkv|avi|webm)$/i.test(file.name);
    if (!okExt) {
      setSubmitError('Please choose an MP4, MOV, MKV, AVI, or WebM video file.');
      return;
    }
    setSelectedFile(file);
  };

  const handleStartJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError('');

    setSubmitting(true);
    try {
      let res: Response;
      if (sourceMode === 'upload') {
        if (!selectedFile) {
          throw new Error('Select or drop an MP4/MOV video file first.');
        }
        const form = new FormData();
        form.append('video', selectedFile);
        form.append('userId', userId);
        form.append('durationPreset', durationPreset);
        form.append('aspectRatio', aspectRatio);
        form.append('language', language);
        form.append('clipCount', String(clipCount));
        form.append('autoRenderClips', String(autoRenderClips));
        form.append('autoGenerateEditedVideo', String(autoEditTimeline));
        res = await fetch('/api/smart-clip/upload', { method: 'POST', body: form });
      } else if (sourceMode === 'url') {
        const trimmedUrl = videoUrl.trim();
        if (!trimmedUrl) {
          throw new Error('Paste a direct public https:// MP4 URL or a YouTube video/channel link.');
        }
        // Automatically route YouTube URLs to our authorized discovery & hook analysis flow (no dead-end error!)
        if (isYouTubeUrl(trimmedUrl)) {
          setYtNotice(
            'YouTube links cannot be auto-downloaded as MP4 files due to platform terms. Showing authorized video discovery & hook analysis right here — upload your own MP4 file anytime to render the edited timeline MP4.'
          );
          setYtActiveJob(null);
          const discRes = await fetch('/api/channel-agent/discover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: trimmedUrl, maxResults: 8 }),
          });
          const discData = (await discRes.json()) as {
            sourceType?: string;
            videos?: YtDiscoveredVideo[];
            error?: string;
          };
          if (!discRes.ok) {
            throw new Error(discData.error || 'Could not load authorized metadata for that YouTube link.');
          }
          const found = (discData.videos || []).filter((x) => x.eligible !== false);
          setYtVideos(found);
          setVideoUrl('');
          if (discData.sourceType === 'video' && found[0]) {
            await startInlineYtAnalysis(found[0]);
          } else if (found.length > 0) {
            toast(`Found ${found.length} YouTube video${found.length === 1 ? '' : 's'} — tap Analyze Hooks on any video.`, 'success');
          } else {
            throw new Error('No eligible public videos were found for that YouTube URL.');
          }
          return;
        }
        setYtNotice('');
        setYtVideos([]);
        setYtActiveJob(null);
        res = await fetch('/api/smart-clip/from-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: trimmedUrl,
            userId,
            durationPreset,
            aspectRatio,
            language,
            clipCount,
            autoRenderClips,
            autoGenerateEditedVideo: autoEditTimeline,
          }),
        });
      } else {
        if (!libraryMediaId) {
          throw new Error('Choose a video from My Video Library.');
        }
        res = await fetch('/api/smart-clip/from-library', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mediaId: libraryMediaId,
            userId,
            durationPreset,
            aspectRatio,
            language,
            clipCount,
            autoRenderClips,
            autoGenerateEditedVideo: autoEditTimeline,
          }),
        });
      }

      const data = (await res.json()) as { job?: SmartClipJob; error?: string };
      if (!res.ok || !data.job) {
        throw new Error(data.error || 'Could not start video analysis.');
      }

      setJobs((prev) => [data.job!, ...prev.filter((j) => j.id !== data.job!.id)]);
      setActiveJobId(data.job.id);
      if (sourceMode === 'upload') setSelectedFile(null);
      if (sourceMode === 'url') setVideoUrl('');
      toast('Video queued for AI analysis!', 'success');
      void refreshState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not start video analysis.';
      setSubmitError(msg);
      toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      const res = await fetch(`/api/smart-clip/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      });
      const data = (await res.json()) as { job?: SmartClipJob; error?: string };
      if (!res.ok || !data.job) throw new Error(data.error || 'Retry failed.');
      setJobs((prev) => prev.map((j) => (j.id === jobId ? data.job! : j)));
      toast('Job re-queued.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Retry failed.', 'error');
    }
  };

  const ensureDraft = (m: SmartMoment): EditDraft => {
    return (
      editDrafts[m.id] || {
        title: m.title,
        hook: m.hook,
        description: m.description,
        hashtagsText: m.hashtags.join(' '),
        keywordsText: m.seoKeywords.join(', '),
        thumbnailText: m.thumbnailText,
        startSec: String(m.startSec),
        endSec: String(m.endSec),
      }
    );
  };

  const updateDraft = (m: SmartMoment, patch: Partial<EditDraft>) => {
    setEditDrafts((prev) => ({
      ...prev,
      [m.id]: { ...ensureDraft(m), ...patch },
    }));
  };

  const getRenderOpts = (m: SmartMoment, fallbackRatio: AspectRatio): RenderOpts => {
    return (
      renderPrefs[m.id] || {
        aspectRatio: m.renderedClip?.aspectRatio || fallbackRatio,
        framingMode: m.renderedClip?.framingMode || 'fit_blur',
        subtitleStyle: 'bold',
        burnSubtitles: true,
        textOverlay: '',
      }
    );
  };

  const patchMomentRemote = async (
    jobId: string,
    momentId: string,
    payload: Record<string, unknown>,
    successMsg?: string
  ) => {
    setSavingId(momentId);
    try {
      const res = await fetch(
        `/api/smart-clip/jobs/${encodeURIComponent(jobId)}/moments/${encodeURIComponent(momentId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, ...payload }),
        }
      );
      const data = (await res.json()) as { moment?: SmartMoment; error?: string };
      if (!res.ok || !data.moment) throw new Error(data.error || 'Could not save changes.');
      setJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? { ...j, moments: j.moments.map((m) => (m.id === momentId ? data.moment! : m)) }
            : j
        )
      );
      if (successMsg) toast(successMsg, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveEdits = async (jobId: string, m: SmartMoment) => {
    const d = ensureDraft(m);
    const hashtags = d.hashtagsText
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seoKeywords = d.keywordsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const startNum = Number(d.startSec);
    const endNum = Number(d.endSec);

    await patchMomentRemote(
      jobId,
      m.id,
      {
        title: d.title.trim() || m.title,
        hook: d.hook.trim(),
        description: d.description.trim(),
        hashtags,
        seoKeywords,
        thumbnailText: d.thumbnailText.trim(),
        ...(Number.isFinite(startNum) && Number.isFinite(endNum) && endNum > startNum + 2
          ? { startSec: startNum, endSec: endNum }
          : {}),
      },
      'Clip details & trim saved.'
    );
  };

  const handleRenderMp4 = async (job: SmartClipJob, m: SmartMoment) => {
    const opts = getRenderOpts(m, job.aspectRatio);
    setRenderingId(m.id);
    // Optimistically mark rendering
    setJobs((prev) =>
      prev.map((j) =>
        j.id === job.id
          ? {
              ...j,
              moments: j.moments.map((x) =>
                x.id === m.id ? { ...x, renderStatus: 'rendering', renderError: undefined } : x
              ),
            }
          : j
      )
    );
    try {
      const res = await fetch(
        `/api/smart-clip/jobs/${encodeURIComponent(job.id)}/moments/${encodeURIComponent(m.id)}/render`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, ...opts }),
        }
      );
      const data = (await res.json()) as { job?: SmartClipJob; moment?: SmartMoment; error?: string };
      if (!res.ok || !data.moment) {
        throw new Error(data.error || 'MP4 rendering failed.');
      }
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id
            ? data.job || {
                ...j,
                moments: j.moments.map((x) => (x.id === m.id ? data.moment! : x)),
              }
            : j
        )
      );
      toast('Real MP4 clip ready to preview & download!', 'success');
      void refreshState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MP4 rendering failed.';
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id
            ? {
                ...j,
                moments: j.moments.map((x) =>
                  x.id === m.id ? { ...x, renderStatus: 'failed', renderError: msg } : x
                ),
              }
            : j
        )
      );
      toast(msg, 'error');
    } finally {
      setRenderingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Vizard-Style Clean Hero Input Card */}
      <form
        onSubmit={handleStartJob}
        className="glass-card rounded-3xl p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-[var(--app-text)]">
              Turn one video into viral shorts
            </h2>
            <p className="text-[13.5px] text-[var(--app-text-muted)]">
              Upload your MP4/MOV or paste a direct video link. AI finds hooks, scores moments, and renders real captioned MP4 clips.
            </p>
          </div>
          <div className="flex items-center p-1 rounded-xl border border-[var(--app-border)] bg-[var(--app-elevated)] w-full sm:w-fit shrink-0">
            {(
              [
                { id: 'upload', label: 'Upload', icon: Upload },
                { id: 'url', label: 'Direct URL', icon: Link2 },
                { id: 'library', label: 'Library', icon: FolderOpen },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSourceMode(id);
                  setSubmitError('');
                }}
                className={`min-h-[38px] px-3 rounded-lg text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer flex-1 sm:flex-initial ${
                  sourceMode === id
                    ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Source Input Zone */}
        {sourceMode === 'upload' && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0] || null;
              handleFilePick(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`rounded-2xl border-2 border-dashed p-6 sm:p-9 text-center transition-colors cursor-pointer ${
              dragActive
                ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                : 'border-[var(--app-border)] bg-[var(--app-elevated)]/60 hover:border-[var(--app-accent)]/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo,.mp4,.mov,.mkv,.avi,.webm"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
            />
            {selectedFile ? (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <div className="w-11 h-11 rounded-2xl flex items-center justify-center bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
                  <Film className="w-5 h-5" />
                </div>
                <div className="text-center sm:text-left min-w-0">
                  <div className="text-[14px] font-semibold text-[var(--app-text)] truncate max-w-[320px]">
                    {selectedFile.name}
                  </div>
                  <div className="text-[12px] text-[var(--app-text-muted)]">
                    {formatBytes(selectedFile.size)} · Ready to analyze
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--app-border)] text-[12px] text-[var(--app-text-muted)] hover:text-[var(--app-text)] flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="text-[15px] font-semibold text-[var(--app-text)]">
                  Drop your video here, or click to browse
                </div>
                <p className="text-[12.5px] text-[var(--app-text-muted)]">
                  MP4, MOV, MKV, AVI, or WebM · Full audio transcription, scene cuts, keyframe vision &amp; real FFmpeg export
                </p>
              </div>
            )}
          </div>
        )}

        {sourceMode === 'url' && (
          <div className="space-y-2.5">
            <div className="relative">
              <Link2 className="w-4 h-4 text-[var(--app-text-subtle)] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://example.com/video.mp4  OR  YouTube video / @channel link"
                className="w-full min-h-[50px] pl-11 pr-4 rounded-2xl bg-[var(--app-elevated)] border border-[var(--app-border)] focus:border-[var(--app-accent)] focus:outline-none text-[14px] text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)]"
              />
            </div>
            <p className="text-[12px] text-[var(--app-text-muted)] px-1">
              <strong>Direct MP4/MOV URLs</strong> download &amp; render a full edited MP4 automatically. <strong>YouTube links</strong> run authorized metadata &amp; hook discovery right here (attach your MP4 afterward to export video).
            </p>
          </div>
        )}

        {sourceMode === 'library' && (
          <div className="space-y-2">
            {authorizedLibrary.length === 0 ? (
              <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-elevated)] p-5 text-[13px] text-[var(--app-text-muted)] text-center">
                No uploaded videos in your library yet. Switch to <strong>Upload</strong> to add your first MP4.
              </div>
            ) : (
              <select
                value={libraryMediaId}
                onChange={(e) => setLibraryMediaId(e.target.value)}
                className="w-full min-h-[50px] px-4 rounded-2xl bg-[var(--app-elevated)] border border-[var(--app-border)] focus:border-[var(--app-accent)] focus:outline-none text-[14px] text-[var(--app-text)]"
              >
                <option value="">Choose a video from My Video Library…</option>
                {authorizedLibrary.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.filename} ({formatTime(m.durationSec)} · {m.width}×{m.height})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Compact Option Row + 1-Click CTA */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-1">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1">
            <label className="space-y-1 text-[11.5px] font-medium text-[var(--app-text-muted)]">
              <span>Clip Length</span>
              <select
                value={durationPreset}
                onChange={(e) => setDurationPreset(e.target.value as DurationPreset)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)]"
              >
                <option value="auto">Auto</option>
                <option value="15-30">15–30s</option>
                <option value="30-45">30–45s</option>
                <option value="45-60">45–60s</option>
                <option value="60-90">60–90s</option>
              </select>
            </label>

            <label className="space-y-1 text-[11.5px] font-medium text-[var(--app-text-muted)]">
              <span>Aspect Ratio</span>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)]"
              >
                <option value="9:16">9:16 Shorts / Reels</option>
                <option value="1:1">1:1 Square</option>
                <option value="16:9">16:9 Landscape</option>
              </select>
            </label>

            <label className="space-y-1 text-[11.5px] font-medium text-[var(--app-text-muted)]">
              <span>Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageMode)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)]"
              >
                <option value="auto">Auto Detect</option>
                <option value="english">English</option>
                <option value="hindi">Hindi</option>
                <option value="hinglish">Hinglish</option>
                <option value="nepali">Nepali</option>
              </select>
            </label>

            <label className="space-y-1 text-[11.5px] font-medium text-[var(--app-text-muted)]">
              <span>Max Clips</span>
              <select
                value={clipCount}
                onChange={(e) => setClipCount(Number(e.target.value))}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] text-[13px] text-[var(--app-text)]"
              >
                <option value={3}>3 clips</option>
                <option value={5}>5 clips</option>
                <option value={8}>8 clips</option>
              </select>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] px-6 rounded-xl font-semibold text-[14px] flex items-center justify-center gap-2 shadow-sm transition-opacity disabled:opacity-60 cursor-pointer shrink-0 w-full lg:w-auto"
            style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Starting…</span>
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                <span>Generate Viral Clips</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3">
          <label className="inline-flex items-center gap-2 text-[12.5px] text-[var(--app-text-muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRenderClips}
              onChange={(e) => setAutoRenderClips(e.target.checked)}
              className="accent-[var(--app-accent)] w-4 h-4"
            />
            <span>
              <strong className="text-[var(--app-text)]">Auto-render top 9:16 MP4 clips</strong>{' '}
              (blurred background protects faces + burned captions)
            </span>
          </label>
          <label className="inline-flex items-center gap-2 text-[12.5px] text-[var(--app-text-muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoEditTimeline}
              onChange={(e) => setAutoEditTimeline(e.target.checked)}
              className="accent-[var(--app-accent)] w-4 h-4"
            />
            <span>
              <strong className="text-[var(--app-text)]">Also build 1 stitched timeline reel</strong>
            </span>
          </label>
        </div>

        {submitError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-600 dark:text-rose-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}
      </form>

      {/* Inline Authorized YouTube Discovery & Hook Analysis Result (when a YouTube URL is pasted) */}
      {(ytNotice || ytVideos.length > 0 || ytActiveJob) && (
        <section className="glass-card rounded-2xl p-5 space-y-4 border border-[var(--app-accent)]/30">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--app-accent)]" />
                <h3 className="font-[var(--font-display)] text-[16px] font-bold text-[var(--app-text)]">
                  Authorized YouTube Analysis
                </h3>
              </div>
              {ytNotice && (
                <p className="text-[12.5px] text-[var(--app-text-muted)] max-w-2xl">{ytNotice}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSourceMode('upload');
                  window.setTimeout(() => fileInputRef.current?.click(), 50);
                }}
                className="min-h-[38px] px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
              >
                <Upload className="w-3.5 h-3.5" /> Upload MP4 to Render Video
              </button>
              <button
                type="button"
                onClick={() => {
                  setYtNotice('');
                  setYtVideos([]);
                  setYtActiveJob(null);
                }}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] flex items-center justify-center cursor-pointer"
                title="Close YouTube results"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {ytActiveJob && (
            <div className="rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  {ytActiveJob.thumbnailUrl && (
                    <img
                      src={ytActiveJob.thumbnailUrl}
                      alt=""
                      className="w-20 h-12 rounded-lg object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[var(--app-text)] truncate">
                      {ytActiveJob.title}
                    </div>
                    <div className="text-[12px] text-[var(--app-text-muted)] flex items-center gap-2">
                      {ytActiveJob.status !== 'ready_for_review' &&
                        ytActiveJob.status !== 'completed' &&
                        ytActiveJob.status !== 'failed' && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--app-accent)]" />
                        )}
                      <span>
                        {ytActiveJob.stageMessage ||
                          (ytActiveJob.status === 'ready_for_review' ? 'Hooks ready for review' : ytActiveJob.status)}
                      </span>
                      {ytActiveJob.modelUsed && (
                        <span className="text-[11px] opacity-75">· {ytActiveJob.modelUsed}</span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="num-tab text-[12px] font-semibold text-[var(--app-text-muted)] shrink-0">
                  {ytActiveJob.progress}%
                </span>
              </div>

              {ytActiveJob.error && (
                <div className="text-[12.5px] text-rose-600 dark:text-rose-400">{ytActiveJob.error}</div>
              )}

              {ytActiveJob.moments?.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {ytActiveJob.moments.map((m, idx) => (
                    <div
                      key={m.id}
                      className="rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="num-tab text-[11.5px] font-mono text-[var(--app-text-muted)]">
                          #{idx + 1} · {formatTime(m.startSec)} – {formatTime(m.endSec)}
                        </span>
                        <span className={`num-tab text-[13px] font-bold ${scoreTone(m.viralScore)}`}>
                          {m.viralScore}/100
                        </span>
                      </div>
                      <div className="text-[13.5px] font-semibold text-[var(--app-text)]">{m.title}</div>
                      <p className="text-[12.5px] text-[var(--app-text-muted)]">“{m.hook}”</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {ytVideos.length > 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {ytVideos.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] p-3 flex flex-col gap-2.5"
                >
                  {v.thumbnailUrl && (
                    <img
                      src={v.thumbnailUrl}
                      alt=""
                      className="w-full h-28 object-cover rounded-lg bg-black/20"
                    />
                  )}
                  <div className="min-w-0 space-y-0.5 flex-1">
                    <div className="text-[13px] font-semibold text-[var(--app-text)] line-clamp-2">
                      {v.title}
                    </div>
                    <div className="text-[11.5px] text-[var(--app-text-muted)]">
                      {v.channelName}
                      {v.durationText ? ` · ${v.durationText}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={ytAnalyzingId === v.id}
                    onClick={() => void startInlineYtAnalysis(v)}
                    className="min-h-[36px] px-3 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                  >
                    {ytAnalyzingId === v.id ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Analyzing…
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" /> Analyze Hooks
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Recent Jobs Switcher */}
      {jobs.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[12px] text-[var(--app-text-muted)] shrink-0 pr-1">Recent:</span>
          {jobs.slice(0, 8).map((j) => {
            const active = activeJob?.id === j.id;
            return (
              <button
                key={j.id}
                type="button"
                onClick={() => setActiveJobId(j.id)}
                className={`min-h-[36px] px-3 rounded-xl text-[12.5px] font-medium border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-text)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                {isJobActive(j.status) ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--app-accent)]" />
                ) : j.status === 'failed' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                )}
                <span className="max-w-[160px] truncate">{j.videoTitle}</span>
                {j.moments.length > 0 && (
                  <span className="text-[11px] opacity-75">({j.moments.length})</span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => void fetchJobs()}
            title="Refresh jobs"
            className="min-h-[36px] min-w-[36px] rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Job Workspace */}
      {loadingJobs ? (
        <div className="glass-card rounded-2xl p-8 text-center text-[13.5px] text-[var(--app-text-muted)] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your clips…
        </div>
      ) : !activeJob ? (
        <div className="glass-card rounded-2xl p-8 text-center space-y-2">
          <Clapperboard className="w-8 h-8 mx-auto text-[var(--app-text-subtle)]" />
          <div className="text-[14.5px] font-semibold text-[var(--app-text)]">No videos analyzed yet</div>
          <p className="text-[13px] text-[var(--app-text-muted)] max-w-md mx-auto">
            Upload an MP4 or MOV above to detect hooks, score viral moments, edit social metadata, and render real 9:16 vertical shorts.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Job Header & Live Stage Bar */}
          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-[var(--font-display)] text-[16.5px] font-bold text-[var(--app-text)] truncate max-w-[460px]">
                    {activeJob.videoTitle}
                  </h3>
                  {activeJob.fromCache && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      Cache Hit
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--app-text-muted)]">
                  <span>{formatTime(activeJob.durationSec)}</span>
                  <span>
                    {activeJob.width}×{activeJob.height} · {Math.round(activeJob.fps)}fps
                  </span>
                  <span>{transcriptLabel(activeJob.transcriptSource)}</span>
                  <span>{activeJob.scenes.length} scene cuts</span>
                  <span>{activeJob.visionInsights.length} keyframes</span>
                  {activeJob.agentModelUsed && <span>Model: {activeJob.agentModelUsed}</span>}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowInsights((v) => !v)}
                  className="min-h-[38px] px-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-elevated)] text-[12.5px] font-medium text-[var(--app-text)] flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Details</span>
                  {showInsights ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {activeJob.status === 'failed' && (
                  <button
                    type="button"
                    onClick={() => void handleRetryJob(activeJob.id)}
                    className="min-h-[38px] px-3.5 rounded-xl font-medium text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Retry
                  </button>
                )}
              </div>
            </div>

            {/* 5-Stage Progress Bar */}
            {isJobActive(activeJob.status) && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="font-medium text-[var(--app-text)] flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--app-accent)]" />
                    {activeJob.stageMessage}
                  </span>
                  <span className="num-tab text-[var(--app-text-muted)]">{activeJob.progress}%</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--app-elevated)] overflow-hidden">
                  <div
                    className="h-full transition-all duration-500 rounded-full"
                    style={{
                      width: `${Math.max(6, activeJob.progress)}%`,
                      background: 'var(--app-accent)',
                    }}
                  />
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {PIPELINE_STEPS.map((st, idx) => {
                    const cur = stepIndexForStatus(activeJob.status);
                    const done = idx < cur;
                    const active = idx === cur;
                    return (
                      <div
                        key={st.key}
                        className={`text-center text-[11px] font-medium py-1.5 rounded-lg border transition-colors ${
                          done
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : active
                            ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-text)]'
                            : 'border-[var(--app-border)] text-[var(--app-text-subtle)]'
                        }`}
                      >
                        {st.label}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeJob.status === 'failed' && activeJob.error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-600 dark:text-rose-300 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeJob.error}</span>
              </div>
            )}

            {activeJob.transcriptNote && (
              <div className="text-[12px] text-[var(--app-text-muted)] bg-[var(--app-elevated)] rounded-xl px-3.5 py-2 border border-[var(--app-border)]">
                {activeJob.transcriptNote}
              </div>
            )}

            {activeJob.agentModelUsed && activeJob.agentModelUsed.startsWith('local-') && (
              <div className="text-[12px] text-[var(--app-text-muted)] bg-[var(--app-elevated)] rounded-xl px-3.5 py-2 border border-[var(--app-border)]">
                Moments ranked locally via open-source {activeJob.agentModelUsed} (real FFmpeg scene cuts / verbatim transcript text) because remote open-weight APIs were rate-limited or unconfigured. Add a valid <code className="font-mono">GROQ_API_KEY</code>, <code className="font-mono">HF_TOKEN</code>, or <code className="font-mono">LOCAL_LLM_BASE_URL</code> (Ollama) for AI-rewritten hooks &amp; titles.
              </div>
            )}

            {/* Collapsible Multimodal Inspection */}
            {showInsights && (
              <div className="border-t border-[var(--app-border)] pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'transcript', label: `Transcript (${activeJob.transcriptSegments.length})`, icon: Subtitles },
                        { id: 'scenes', label: `Scenes (${activeJob.scenes.length})`, icon: Scissors },
                        { id: 'vision', label: `Vision Keyframes (${activeJob.visionInsights.length})`, icon: Eye },
                      ] as const
                    ).map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setInsightTab(id)}
                        className={`min-h-[34px] px-3 rounded-lg text-[12px] font-medium border flex items-center gap-1.5 cursor-pointer ${
                          insightTab === id
                            ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-text)]'
                            : 'border-[var(--app-border)] text-[var(--app-text-muted)]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-[var(--app-text-subtle)]">
                    Vision uses discrete sampled keyframes — not continuous video playback.
                  </span>
                </div>

                {insightTab === 'transcript' && (
                  <div className="max-h-56 overflow-y-auto rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] p-3 space-y-1.5 text-[12.5px]">
                    {activeJob.transcriptSegments.length === 0 ? (
                      <p className="text-[var(--app-text-muted)]">No spoken transcript segments extracted for this video.</p>
                    ) : (
                      activeJob.transcriptSegments.map((seg, i) => (
                        <div key={i} className="flex gap-2.5">
                          <span className="num-tab font-mono text-[11px] text-[var(--app-text-subtle)] shrink-0 pt-0.5">
                            {formatTime(seg.start)}
                          </span>
                          <span className="text-[var(--app-text)]">{seg.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {insightTab === 'scenes' && (
                  <div className="rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] p-3 flex flex-wrap gap-2">
                    {activeJob.scenes.length === 0 ? (
                      <p className="text-[12.5px] text-[var(--app-text-muted)]">No major scene cuts detected.</p>
                    ) : (
                      activeJob.scenes.map((sc, i) => (
                        <span
                          key={i}
                          className="num-tab text-[12px] font-mono px-2.5 py-1 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)]"
                        >
                          {formatTime(sc.timeSec)}
                        </span>
                      ))
                    )}
                  </div>
                )}

                {insightTab === 'vision' && (
                  <div className="max-h-56 overflow-y-auto rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] p-3 space-y-2 text-[12.5px]">
                    {activeJob.visionInsights.length === 0 ? (
                      <p className="text-[var(--app-text-muted)]">No keyframe vision descriptions available.</p>
                    ) : (
                      activeJob.visionInsights.map((v, i) => (
                        <div key={i} className="flex gap-2.5">
                          <span className="num-tab font-mono text-[11px] text-[var(--app-text-subtle)] shrink-0 pt-0.5">
                            {formatTime(v.timeSec)}
                          </span>
                          <div>
                            <span className="text-[11px] uppercase tracking-wider font-semibold text-[var(--app-accent)] mr-1.5">
                              {v.visualType}
                            </span>
                            <span className="text-[var(--app-text)]">{v.summary}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Auto-Edited Multi-Segment Timeline Studio */}
          {activeJob.moments.length > 0 && (
            <EditedTimelineStudio
              jobId={activeJob.id}
              userId={userId}
              videoDurationSec={activeJob.durationSec}
              moments={activeJob.moments}
              initialPlan={activeJob.timelinePlan}
              defaultAspectRatio={activeJob.aspectRatio}
              editedVideo={activeJob.editedVideo}
              editedVideoStatus={activeJob.editedVideoStatus}
              editedVideoError={activeJob.editedVideoError}
              onJobUpdated={(patch) =>
                setJobs((prev) =>
                  prev.map((j) => (j.id === activeJob.id ? { ...j, ...patch } : j))
                )
              }
              onToast={toast}
            />
          )}

          {/* Ranked Clip Cards Grid */}
          {activeJob.moments.length > 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {activeJob.moments.map((m, idx) => {
                const mon = monetizationBadge(m.monetizationSuitability);
                const MonIcon = mon.icon;
                const draft = ensureDraft(m);
                const ro = getRenderOpts(m, activeJob.aspectRatio);
                const isEditing = openEditorId === m.id;
                const isRendering = renderingId === m.id || m.renderStatus === 'rendering';
                const hasRealMp4 = m.renderStatus === 'completed' && Boolean(m.renderedClip?.fileUrl);

                return (
                  <article
                    key={m.id}
                    className={`glass-card rounded-2xl p-5 flex flex-col gap-4 border transition-colors ${
                      m.reviewStatus === 'approved'
                        ? 'border-emerald-500/45'
                        : m.reviewStatus === 'rejected'
                        ? 'opacity-70 border-rose-500/30'
                        : ''
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                            style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent)' }}
                          >
                            #{idx + 1}
                          </span>
                          <span className="num-tab text-[12px] font-mono text-[var(--app-text-muted)] flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatTime(m.startSec)} – {formatTime(m.endSec)} ({Math.round(m.durationSec)}s)
                          </span>
                          <span className="text-[11px] capitalize px-2 py-0.5 rounded-md bg-[var(--app-elevated)] border border-[var(--app-border)] text-[var(--app-text-muted)]">
                            {m.category}
                          </span>
                        </div>
                        <h4 className="font-[var(--font-display)] text-[16px] font-bold text-[var(--app-text)] leading-snug">
                          {m.title}
                        </h4>
                      </div>

                      {/* Score Toggle */}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBreakdown((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                        }
                        className="shrink-0 px-3 py-2 rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] text-center cursor-pointer hover:border-[var(--app-accent)]/50"
                        title="Estimated engagement-potential score (click for 7-factor breakdown)"
                      >
                        <div className={`num-tab text-[18px] font-extrabold leading-none ${scoreTone(m.viralScore)}`}>
                          {m.viralScore}
                        </div>
                        <div className="text-[10px] text-[var(--app-text-subtle)] mt-0.5">Est. Score</div>
                      </button>
                    </div>

                    {/* 7-Factor Score Breakdown & Penalties */}
                    {expandedBreakdown[m.id] && (
                      <div className="space-y-2 p-3 rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)]">
                        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                          {SCORE_METRICS.map((sm) => (
                            <div key={sm.key} className="text-center">
                              <div className="num-tab text-[13.5px] font-bold text-[var(--app-text)]">
                                {m.scoreBreakdown[sm.key] ?? 70}
                              </div>
                              <div className="text-[10.5px] text-[var(--app-text-muted)]">{sm.label}</div>
                              <div className="text-[9.5px] text-[var(--app-text-subtle)]">{sm.weight}</div>
                            </div>
                          ))}
                        </div>
                        {m.penaltiesApplied && m.penaltiesApplied.length > 0 && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400 pt-1 border-t border-[var(--app-border)]">
                            Penalties applied: {m.penaltiesApplied.join(', ').replace(/_/g, ' ')}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Hook & Reason */}
                    <div className="rounded-xl bg-[var(--app-elevated)] border border-[var(--app-border)] p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--app-accent)]">
                        <Sparkles className="w-3.5 h-3.5" /> Opening Hook
                      </div>
                      <p className="text-[13.5px] font-medium text-[var(--app-text)] leading-snug">
                        “{m.hook}”
                      </p>
                      <p className="text-[12px] text-[var(--app-text-muted)] leading-snug">{m.reason}</p>
                    </div>

                    {/* Trust, Monetization & Review Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg border ${mon.cls}`}>
                          <MonIcon className="w-3 h-3" /> {mon.label}
                        </span>
                        <span className={`text-[11px] font-medium px-2 py-1 rounded-lg border capitalize ${riskCls(m.copyrightRisk)}`}>
                          Copyright: {m.copyrightRisk}
                        </span>
                        <span className={`text-[11px] font-medium px-2 py-1 rounded-lg border capitalize ${riskCls(m.duplicateRisk)}`}>
                          Duplicate: {m.duplicateRisk}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingId === m.id}
                          onClick={() => void patchMomentRemote(jobSafeId(activeJob.id), m.id, { reviewStatus: 'approved' }, 'Clip approved.')}
                          className={`min-h-[34px] px-2.5 rounded-lg border text-[12px] font-medium flex items-center gap-1 cursor-pointer ${
                            m.reviewStatus === 'approved'
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                              : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={savingId === m.id}
                          onClick={() => void patchMomentRemote(jobSafeId(activeJob.id), m.id, { reviewStatus: 'rejected' })}
                          className={`min-h-[34px] px-2.5 rounded-lg border text-[12px] font-medium flex items-center gap-1 cursor-pointer ${
                            m.reviewStatus === 'rejected'
                              ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-400'
                              : 'border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </div>

                    {/* Editable Social Pack & Trim Toggle */}
                    <button
                      type="button"
                      onClick={() => setOpenEditorId(isEditing ? null : m.id)}
                      className="min-h-[38px] px-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-elevated)] text-[12.5px] font-medium text-[var(--app-text)] flex items-center justify-between cursor-pointer hover:border-[var(--app-accent)]/50"
                    >
                      <span className="flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--app-accent)]" />
                        Edit Title, Hooks, Hashtags &amp; Trim
                      </span>
                      {isEditing ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    {isEditing && (
                      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-elevated)] p-3.5 space-y-3 text-[12.5px]">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-[var(--app-text-muted)]">Title</span>
                          <input
                            type="text"
                            value={draft.title}
                            onChange={(e) => updateDraft(m, { title: e.target.value })}
                            className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)]"
                          />
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-[var(--app-text-muted)]">Hook Line</span>
                          <input
                            type="text"
                            value={draft.hook}
                            onChange={(e) => updateDraft(m, { hook: e.target.value })}
                            className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)]"
                          />
                        </label>

                        {m.alternativeHooks.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-[var(--app-text-muted)]">
                              Alternative Hooks (tap to use)
                            </span>
                            <div className="flex flex-col gap-1.5">
                              {m.alternativeHooks.map((alt, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => updateDraft(m, { hook: alt })}
                                  className="text-left text-[12px] px-2.5 py-1.5 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] text-[var(--app-text)] cursor-pointer"
                                >
                                  {alt}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-[var(--app-text-muted)]">Description</span>
                          <textarea
                            rows={2}
                            value={draft.description}
                            onChange={(e) => updateDraft(m, { description: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)]"
                          />
                        </label>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <label className="block space-y-1">
                            <span className="text-[11px] font-medium text-[var(--app-text-muted)]">Hashtags</span>
                            <input
                              type="text"
                              value={draft.hashtagsText}
                              onChange={(e) => updateDraft(m, { hashtagsText: e.target.value })}
                              className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)]"
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[11px] font-medium text-[var(--app-text-muted)]">Thumbnail Text</span>
                            <input
                              type="text"
                              value={draft.thumbnailText}
                              onChange={(e) => updateDraft(m, { thumbnailText: e.target.value })}
                              className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)]"
                            />
                          </label>
                        </div>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-[var(--app-text-muted)]">SEO Keywords (comma separated)</span>
                          <input
                            type="text"
                            value={draft.keywordsText}
                            onChange={(e) => updateDraft(m, { keywordsText: e.target.value })}
                            className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)]"
                          />
                        </label>

                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block space-y-1">
                            <span className="text-[11px] font-medium text-[var(--app-text-muted)]">Start (sec)</span>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max={activeJob.durationSec}
                              value={draft.startSec}
                              onChange={(e) => updateDraft(m, { startSec: e.target.value })}
                              className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)] num-tab"
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[11px] font-medium text-[var(--app-text-muted)]">End (sec)</span>
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              max={activeJob.durationSec}
                              value={draft.endSec}
                              onChange={(e) => updateDraft(m, { endSec: e.target.value })}
                              className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text)] num-tab"
                            />
                          </label>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-[var(--app-text-subtle)] truncate">
                            {m.originalityNote}
                          </span>
                          <button
                            type="button"
                            disabled={savingId === m.id}
                            onClick={() => void handleSaveEdits(activeJob.id, m)}
                            className="min-h-[36px] px-3.5 rounded-lg font-medium text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
                            style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                          >
                            {savingId === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            Save Edits
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Export & Real MP4 Render Controls */}
                    <div className="mt-auto pt-2 border-t border-[var(--app-border)] space-y-3">
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          aria-label="Export aspect ratio"
                          value={ro.aspectRatio}
                          onChange={(e) =>
                            setRenderPrefs((prev) => ({
                              ...prev,
                              [m.id]: { ...ro, aspectRatio: e.target.value as AspectRatio },
                            }))
                          }
                          className="min-h-[36px] px-2 rounded-lg bg-[var(--app-elevated)] border border-[var(--app-border)] text-[12px] text-[var(--app-text)]"
                        >
                          <option value="9:16">9:16</option>
                          <option value="1:1">1:1</option>
                          <option value="16:9">16:9</option>
                        </select>
                        <select
                          aria-label="Framing mode"
                          value={ro.framingMode}
                          onChange={(e) =>
                            setRenderPrefs((prev) => ({
                              ...prev,
                              [m.id]: { ...ro, framingMode: e.target.value as FramingMode },
                            }))
                          }
                          className="min-h-[36px] px-2 rounded-lg bg-[var(--app-elevated)] border border-[var(--app-border)] text-[12px] text-[var(--app-text)]"
                        >
                          <option value="fit_blur">Blurred Fit</option>
                          <option value="smart_crop">Smart Crop</option>
                        </select>
                        <select
                          aria-label="Caption style"
                          value={ro.subtitleStyle}
                          onChange={(e) =>
                            setRenderPrefs((prev) => ({
                              ...prev,
                              [m.id]: { ...ro, subtitleStyle: e.target.value as CaptionStyle },
                            }))
                          }
                          className="min-h-[36px] px-2 rounded-lg bg-[var(--app-elevated)] border border-[var(--app-border)] text-[12px] text-[var(--app-text)]"
                        >
                          <option value="bold">Bold Sub</option>
                          <option value="clean">Clean Sub</option>
                          <option value="highlighted">Highlight</option>
                          <option value="gaming">Gaming</option>
                          <option value="minimal">Minimal</option>
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <label className="inline-flex items-center gap-1.5 text-[var(--app-text-muted)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ro.burnSubtitles}
                            onChange={(e) =>
                              setRenderPrefs((prev) => ({
                                ...prev,
                                [m.id]: { ...ro, burnSubtitles: e.target.checked },
                              }))
                            }
                            className="accent-[var(--app-accent)]"
                          />
                          Burn captions
                        </label>
                        <input
                          type="text"
                          value={ro.textOverlay}
                          onChange={(e) =>
                            setRenderPrefs((prev) => ({
                              ...prev,
                              [m.id]: { ...ro, textOverlay: e.target.value },
                            }))
                          }
                          placeholder="Optional hook overlay…"
                          className="flex-1 min-w-[140px] min-h-[34px] px-2.5 rounded-lg bg-[var(--app-elevated)] border border-[var(--app-border)] text-[12px] text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)]"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={isRendering}
                        onClick={() => void handleRenderMp4(activeJob, m)}
                        className="w-full min-h-[42px] rounded-xl font-semibold text-[13px] flex items-center justify-center gap-2 transition-opacity disabled:opacity-60 cursor-pointer"
                        style={{ background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
                      >
                        {isRendering ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Rendering Real MP4 with FFmpeg…
                          </>
                        ) : hasRealMp4 ? (
                          <>
                            <RefreshCw className="w-4 h-4" />
                            Regenerate MP4 Clip
                          </>
                        ) : (
                          <>
                            <Film className="w-4 h-4" />
                            Generate MP4 Clip
                          </>
                        )}
                      </button>

                      {m.renderStatus === 'failed' && m.renderError && (
                        <div className="text-[12px] text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
                          {m.renderError}
                        </div>
                      )}

                      {/* Inline Video Preview & Download — ONLY shown after real MP4 exists */}
                      {hasRealMp4 && m.renderedClip && (
                        <div className="rounded-xl overflow-hidden border border-emerald-500/35 bg-[var(--app-elevated)] space-y-2.5 p-3">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" /> MP4 Ready
                            </span>
                            <span className="num-tab text-[var(--app-text-muted)]">
                              {m.renderedClip.width}×{m.renderedClip.height} ·{' '}
                              {formatBytes(m.renderedClip.fileSizeBytes)}
                            </span>
                          </div>
                          <video
                            controls
                            playsInline
                            preload="metadata"
                            src={m.renderedClip.fileUrl}
                            className="w-full max-h-[340px] rounded-lg bg-black"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={m.renderedClip.downloadUrl}
                              download
                              onClick={() => trackEvent('clip_downloaded', { path: '/agent', userId })}
                              className="flex-1 min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12.5px] font-semibold flex items-center justify-center gap-1.5"
                            >
                              <Download className="w-4 h-4" /> Download MP4
                            </a>
                            {m.renderedClip.srtUrl && (
                              <a
                                href={m.renderedClip.srtUrl}
                                download
                                className="min-h-[38px] px-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] text-[12px] font-medium text-[var(--app-text)] flex items-center gap-1"
                              >
                                <Subtitles className="w-3.5 h-3.5" /> SRT
                              </a>
                            )}
                            {m.renderedClip.vttUrl && (
                              <a
                                href={m.renderedClip.vttUrl}
                                download
                                className="min-h-[38px] px-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] text-[12px] font-medium text-[var(--app-text)] flex items-center gap-1"
                              >
                                VTT
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function jobSafeId(id: string): string {
  return id;
}
