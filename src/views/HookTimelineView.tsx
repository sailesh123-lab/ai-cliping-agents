import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Clock3,
  Copy,
  ExternalLink,
  FileText,
  Film,
  Link2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { formatCompactNumber, formatTime } from '../utils/media';
import { renderStoryInBrowser } from '../utils/browserVideoRender';
import { renderStorySceneToDataUrl } from '../utils/storyCanvas';
import type { ExportedClip, LanguageOption, StoryArtStyle, StoryScene } from '../types';

type MomentType = 'hook' | 'peak' | 'funny' | 'twist' | 'payoff' | 'loop';

interface TimelineChapter {
  timeSec: number;
  label: string;
}

interface HookTimelineMoment {
  id: string;
  title: string;
  type: MomentType;
  startSec: number;
  endSec: number;
  durationSec: number;
  hookScore: number;
  retentionScore: number;
  openingHookLine: string;
  whyItWorks: string;
  suggestedCaption: string;
  jumpUrl: string | null;
  sourceHint: 'chapter' | 'transcript' | 'ai_timeline';
}

interface HookBeat {
  window: string;
  label: string;
  direction: string;
}

interface HookTimelineResult {
  videoId: string;
  url: string;
  isYouTube: boolean;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  durationSec: number;
  durationPrecision: 'exact' | 'estimated';
  viewCount?: number;
  likeCount?: number;
  chapters: TimelineChapter[];
  analysisSources: string[];
  modelUsed: string;
  overallHookSummary: string;
  bestMomentId: string;
  moments: HookTimelineMoment[];
  hookBeats: HookBeat[];
}

const TYPE_LABELS: Record<MomentType, string> = {
  hook: 'Hook',
  peak: 'Peak moment',
  funny: 'Reaction / Funny',
  twist: 'Twist',
  payoff: 'Payoff',
  loop: 'Loop ending',
};

function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return null;
  }
  return null;
}

function segmentColor(type: MomentType, isBest: boolean): string {
  if (isBest) return 'bg-orange-500 hover:bg-orange-400';
  switch (type) {
    case 'hook':
      return 'bg-amber-400 hover:bg-amber-300';
    case 'peak':
      return 'bg-orange-400 hover:bg-orange-300';
    case 'payoff':
    case 'loop':
      return 'bg-emerald-500 hover:bg-emerald-400';
    case 'twist':
      return 'bg-sky-500 hover:bg-sky-400';
    default:
      return 'bg-zinc-500 hover:bg-zinc-400';
  }
}

function typeTextColor(type: MomentType, isBest: boolean): string {
  if (isBest) return 'text-orange-400';
  switch (type) {
    case 'hook':
      return 'text-amber-300';
    case 'peak':
      return 'text-orange-300';
    case 'payoff':
    case 'loop':
      return 'text-emerald-400';
    case 'twist':
      return 'text-sky-400';
    default:
      return 'text-zinc-300';
  }
}

export function HookTimelineView() {
  const { toast, addLocalExport } = useStudio();
  const navigate = useNavigate();

  const [url, setUrl] = useState('');
  const [language, setLanguage] = useState<'auto' | 'hinglish' | 'hindi' | 'english'>('auto');
  const [targetDurationSec, setTargetDurationSec] = useState(35);
  const [clipCount, setClipCount] = useState(5);
  const [showTranscript, setShowTranscript] = useState(false);
  const [manualTranscript, setManualTranscript] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<HookTimelineResult | null>(null);
  const [activeMomentId, setActiveMomentId] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');
  const [sendingJob, setSendingJob] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [exportingBest, setExportingBest] = useState(false);
  const [exportProgressText, setExportProgressText] = useState<string | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      toast('Paste a YouTube or video URL first.', 'error');
      return;
    }
    setLoading(true);
    setError('');
    setThumbFailed(false);
    try {
      const res = await fetch('/api/hook-timeline/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          language,
          targetDurationSec,
          clipCount,
          manualTranscript: manualTranscript.trim(),
        }),
      });
      const data = (await res.json()) as HookTimelineResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not analyze video URL.');
      setResult(data);
      setActiveMomentId(data.bestMomentId || data.moments[0]?.id || '');
      toast(`Found ${data.moments.length} moments and hook timeline.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed.';
      setError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyText = async (id: string, text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast(`Copied ${label}.`, 'success');
    setTimeout(() => setCopiedId(''), 1800);
  };

  const handleSendToPipeline = async () => {
    if (!result || !result.isYouTube || !result.videoId) return;
    setSendingJob(true);
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          video_id: result.videoId,
          video_url: result.url,
          title: result.title,
          channel_title: result.channelName,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not create Review Pipeline job.');
      toast('Sent to Review Pipeline — record permission to upload source.', 'success');
      navigate('/pipeline');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send to Review Pipeline.', 'error');
    } finally {
      setSendingJob(false);
    }
  };

  const handleExportBestMoment = async () => {
    if (!activeMoment || !result) return;
    setExportingBest(true);
    setExportProgressText('Preparing viral clip scenes & hook narration...');
    try {
      const artStyle: StoryArtStyle = 'cinematic_photo';
      const aspectRatio = '9:16';
      const sceneText = activeMoment.openingHookLine || activeMoment.title || result.title;
      const scenes: Array<StoryScene & { frameDataUrl: string }> = [
        {
          id: `best_${Date.now()}`,
          sceneNumber: 1,
          narration: sceneText,
          caption: activeMoment.openingHookLine || activeMoment.title,
          visualDescription: `Cinematic viral hook for ${result.title}`,
          backgroundType: 'city',
          characterPose: 'standing',
          cameraMotion: 'zoom_in',
          primaryColor: '#09090b',
          accentColor: '#f97316',
          durationSec: Math.max(5, Math.min(45, activeMoment.durationSec || 30)),
          frameDataUrl: '',
        },
      ];

      setExportProgressText('Generating visual frame...');
      scenes[0].frameDataUrl = await renderStorySceneToDataUrl(scenes[0], artStyle, aspectRatio);

      setExportProgressText('Synthesizing studio voiceover & rendering MP4...');
      const out = await renderStoryInBrowser({
        title: `${result.title.slice(0, 30)} - Hook Clip`,
        aspectRatio,
        scenes,
        voice: 'en-US-AndrewMultilingualNeural',
        voiceStyle: 'energetic',
        voiceEnabled: true,
        language: language === 'auto' ? 'english' : (language as LanguageOption),
        onProgress: (lbl) => setExportProgressText(lbl),
      });

      const blobUrl = URL.createObjectURL(out.blob);
      const clip: ExportedClip = {
        id: `local_${Date.now()}`,
        title: `${result.title.slice(0, 40)} (Viral Hook Clip)`,
        filename: out.filename,
        downloadUrl: blobUrl,
        startSec: activeMoment.startSec,
        endSec: activeMoment.endSec,
        durationSec: out.durationSec,
        width: out.width,
        height: out.height,
        aspectRatio,
        subtitleStyle: 'bold',
        textOverlay: '',
        fileSizeBytes: out.fileSizeBytes,
        renderedWith: 'browser',
        isBrowserOnly: true,
        mimeType: out.mimeType,
        status: 'completed',
        createdAt: new Date().toISOString(),
      };
      addLocalExport(clip);
      toast(`Exported viral MP4 clip ready!`, 'success');
      navigate('/exports');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to export moment as MP4.', 'error');
    } finally {
      setExportingBest(false);
      setExportProgressText(null);
    }
  };

  const activeMoment = useMemo(() => {
    if (!result) return null;
    return result.moments.find((m) => m.id === activeMomentId) || result.moments[0] || null;
  }, [result, activeMomentId]);

  const rankedMoments = useMemo(() => {
    if (!result) return [];
    return [...result.moments].sort(
      (a, b) => b.hookScore + b.retentionScore - (a.hookScore + a.retentionScore)
    );
  }, [result]);

  const rulerTicks = useMemo(() => {
    const dur = result?.durationSec || 0;
    if (dur <= 0) return [];
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => Math.round((dur / steps) * i));
  }, [result]);

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="space-y-1">
        <h2 className="font-[var(--font-display)] text-2xl font-semibold tracking-tight text-white">
          Best Moment &amp; Hook Timeline
        </h2>
        <p className="text-[14px] text-zinc-400 max-w-2xl">
          Paste any YouTube or public video URL to pinpoint the highest-retention moment, map its
          full hook timeline, and generate a 0–30s opening blueprint without downloading the video.
        </p>
      </div>

      {/* URL Input Card */}
      <form onSubmit={handleAnalyze} className="glass-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 relative">
            <Link2 className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or any video URL"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#09090B] border border-white/[0.12] focus:border-orange-500 focus:outline-none text-[13.5px] text-white placeholder:text-zinc-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-60 text-zinc-950 text-[13.5px] font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'Analyzing…' : 'Find Hook Timeline'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-zinc-300">
          <label className="flex items-center gap-2">
            <span className="text-zinc-500">Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
              className="bg-[#09090B] border border-white/[0.1] rounded-md px-2.5 py-1.5 text-zinc-100 focus:outline-none focus:border-orange-500"
            >
              <option value="auto">Auto-detect</option>
              <option value="hinglish">Hinglish</option>
              <option value="hindi">Hindi</option>
              <option value="english">English</option>
            </select>
          </label>

          <label className="flex items-center gap-2">
            <span className="text-zinc-500">Target clip</span>
            <select
              value={targetDurationSec}
              onChange={(e) => setTargetDurationSec(Number(e.target.value))}
              className="bg-[#09090B] border border-white/[0.1] rounded-md px-2.5 py-1.5 text-zinc-100 num-tab focus:outline-none focus:border-orange-500"
            >
              <option value={20}>~20s</option>
              <option value={35}>~35s</option>
              <option value={45}>~45s</option>
              <option value={60}>~60s</option>
            </select>
          </label>

          <label className="flex items-center gap-2">
            <span className="text-zinc-500">Moments</span>
            <select
              value={clipCount}
              onChange={(e) => setClipCount(Number(e.target.value))}
              className="bg-[#09090B] border border-white/[0.1] rounded-md px-2.5 py-1.5 text-zinc-100 num-tab focus:outline-none focus:border-orange-500"
            >
              <option value={3}>3</option>
              <option value={5}>5</option>
              <option value={7}>7</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-zinc-100 ml-auto transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            {showTranscript ? 'Hide Transcript / Notes' : 'Add Transcript / Notes (optional)'}
          </button>
        </div>

        {showTranscript && (
          <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
            <label className="text-[12px] text-zinc-400">
              Paste transcript, SRT, or timestamped notes for exact second-level moment matching
            </label>
            <textarea
              rows={4}
              value={manualTranscript}
              onChange={(e) => setManualTranscript(e.target.value)}
              placeholder={'0:00 Intro\n1:14 Crazy clutch moment starts here\n2:45 Unexpected ending...'}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-white/[0.1] text-[13px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-orange-500"
            />
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg border border-rose-500/35 bg-rose-500/10 text-[13px] text-rose-200">
            {error}
          </div>
        )}
      </form>

      {/* Empty State */}
      {!result && !loading && (
        <div className="glass-card rounded-xl p-10 text-center space-y-2">
          <Clock3 className="w-7 h-7 text-zinc-600 mx-auto" />
          <h3 className="text-[15px] font-medium text-white">Paste any video URL to map its hooks</h3>
          <p className="text-[13px] text-zinc-400 max-w-lg mx-auto">
            Works with YouTube metadata, description chapters, web grounding, and optional pasted
            transcripts. Click any timeline block to inspect the exact hook line and jump straight to
            that timestamp.
          </p>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="glass-card rounded-xl p-6 space-y-4 animate-pulse">
          <div className="h-5 w-1/3 rounded bg-white/[0.07]" />
          <div className="h-14 w-full rounded-lg bg-white/[0.05]" />
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 rounded-lg bg-white/[0.04]" />
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {result && !loading && (
        <div className="space-y-6">
          {/* Video Summary Header */}
          <section className="glass-card rounded-xl p-5 flex flex-col md:flex-row gap-5 items-start">
            <div className="w-full md:w-60 shrink-0">
              {safeExternalUrl(result.thumbnailUrl) && !thumbFailed ? (
                <img
                  src={safeExternalUrl(result.thumbnailUrl)!}
                  alt={result.title}
                  referrerPolicy="no-referrer"
                  onError={() => setThumbFailed(true)}
                  className="w-full aspect-video object-cover rounded-lg bg-zinc-900"
                />
              ) : (
                <div className="w-full aspect-video rounded-lg bg-white/[0.04] flex items-center justify-center text-zinc-600">
                  <Film className="w-6 h-6" />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <h3 className="font-[var(--font-display)] text-lg font-semibold text-white leading-snug">
                    {result.title}
                  </h3>
                  <div className="text-[12.5px] text-zinc-400">
                    {result.channelName} ·{' '}
                    <span className="num-tab">
                      {formatTime(result.durationSec)} ({result.durationPrecision})
                    </span>
                    {result.viewCount ? ` · ${formatCompactNumber(result.viewCount)} views` : ''}
                    {result.chapters.length > 0 ? ` · ${result.chapters.length} chapters` : ''}
                  </div>
                </div>

                {result.isYouTube && result.videoId && (
                  <button
                    type="button"
                    disabled={sendingJob}
                    onClick={() => void handleSendToPipeline()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-[12.5px] font-medium text-white transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4 text-orange-400" />
                    {sendingJob ? 'Sending…' : 'Send to Review Pipeline'}
                  </button>
                )}
              </div>

              <p className="text-[13.5px] text-zinc-300 leading-relaxed">{result.overallHookSummary}</p>
              <div className="text-[12px] text-zinc-500">
                Sources: {result.analysisSources.join(' · ')}
              </div>
            </div>
          </section>

          {/* Proportional Visual Hook Timeline */}
          <section className="glass-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-orange-400" />
                <h3 className="font-[var(--font-display)] text-[15px] font-semibold text-white">
                  Interactive Hook Timeline
                </h3>
              </div>
              <div className="text-[12px] text-zinc-400">
                Orange = Best moment · Amber = Hook · Green = Payoff / Loop · Click any segment
              </div>
            </div>

            {/* Scrubber Track */}
            <div className="space-y-2">
              <div className="relative h-14 w-full rounded-lg bg-[#09090B] border border-white/[0.08] overflow-hidden">
                {/* Faint quarter gridlines */}
                {[25, 50, 75].map((pct) => (
                  <div
                    key={pct}
                    className="absolute top-0 bottom-0 w-px bg-white/[0.05] pointer-events-none"
                    style={{ left: `${pct}%` }}
                  />
                ))}

                {result.moments.map((m) => {
                  const leftPct = Math.max(0, Math.min(96, (m.startSec / result.durationSec) * 100));
                  const widthPct = Math.max(
                    3.2,
                    Math.min(100 - leftPct, (m.durationSec / result.durationSec) * 100)
                  );
                  const isBest = m.id === result.bestMomentId;
                  const isActive = m.id === activeMoment?.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setActiveMomentId(m.id)}
                      title={`${m.title} (${formatTime(m.startSec)}–${formatTime(m.endSec)}) · Hook ${m.hookScore}/100`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      className={`absolute top-2 bottom-2 rounded-md transition-all cursor-pointer flex items-center justify-center px-1.5 overflow-hidden ${segmentColor(
                        m.type,
                        isBest
                      )} ${isActive ? 'ring-2 ring-white z-10' : 'opacity-85 hover:opacity-100'}`}
                    >
                      <span className="text-[11px] font-semibold text-zinc-950 truncate num-tab">
                        {formatTime(m.startSec)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Timecode Ruler */}
              <div className="flex justify-between text-[11px] text-zinc-500 num-tab px-0.5">
                {rulerTicks.map((t, i) => (
                  <span key={`${t}-${i}`}>{formatTime(t)}</span>
                ))}
              </div>
            </div>

            {/* Active Moment Inspector */}
            {activeMoment && (
              <div className="pt-4 border-t border-white/[0.07] grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-8 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span
                      className={`font-semibold ${typeTextColor(
                        activeMoment.type,
                        activeMoment.id === result.bestMomentId
                      )}`}
                    >
                      {activeMoment.id === result.bestMomentId
                        ? 'Best Moment'
                        : TYPE_LABELS[activeMoment.type]}
                    </span>
                    <span className="text-zinc-600">·</span>
                    <span className="text-zinc-300 num-tab">
                      {formatTime(activeMoment.startSec)} – {formatTime(activeMoment.endSec)} (
                      {activeMoment.durationSec}s)
                    </span>
                    <span className="text-zinc-600">·</span>
                    <span className="text-zinc-500">
                      Hook {activeMoment.hookScore}/100 · Retention {activeMoment.retentionScore}/100
                    </span>
                  </div>
                  <h4 className="text-[17px] font-semibold text-white">{activeMoment.title}</h4>
                  {activeMoment.openingHookLine && (
                    <p className="text-[13.5px] text-amber-200 leading-relaxed">
                      Opening hook (0–3s): &ldquo;{activeMoment.openingHookLine}&rdquo;
                    </p>
                  )}
                  <p className="text-[13px] text-zinc-400 leading-relaxed">{activeMoment.whyItWorks}</p>
                </div>

                <div className="lg:col-span-4 flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={exportingBest}
                    onClick={() => void handleExportBestMoment()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-60 text-zinc-950 text-[13px] font-semibold transition-colors"
                  >
                    {exportingBest ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
                    {exportingBest ? (exportProgressText || 'Exporting MP4...') : 'Export Best Moment as MP4'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        `hook_${activeMoment.id}`,
                        activeMoment.openingHookLine || activeMoment.suggestedCaption,
                        'opening hook'
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-[13px] font-medium transition-colors"
                  >
                    {copiedId === `hook_${activeMoment.id}` ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    Copy Hook Line
                  </button>
                  {safeExternalUrl(activeMoment.jumpUrl) && (
                    <a
                      href={safeExternalUrl(activeMoment.jumpUrl)!}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 text-[13px] font-medium transition-colors"
                    >
                      Jump to {formatTime(activeMoment.startSec)}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 0-30s Hook Retention Blueprint */}
          <section className="glass-card rounded-xl p-5 sm:p-6 space-y-4">
            <h3 className="font-[var(--font-display)] text-[15px] font-semibold text-white">
              0–30s Hook Blueprint (Best Moment)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
              {result.hookBeats.map((beat, idx) => (
                <div
                  key={`${beat.window}-${idx}`}
                  className={`space-y-1.5 ${idx > 0 ? 'pt-3 sm:pt-0 sm:pl-4' : ''}`}
                >
                  <div className="text-[12px] text-orange-400 font-semibold num-tab">
                    {beat.window} · {beat.label}
                  </div>
                  <p className="text-[13px] text-zinc-300 leading-relaxed">{beat.direction}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Ranked Moments Table */}
          <section className="space-y-3">
            <h3 className="font-[var(--font-display)] text-[15px] font-semibold text-white">
              All Detected Moments (Ranked)
            </h3>
            <div className="glass-card rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[12px] text-zinc-400">
                    <th className="py-2.5 px-4 font-medium">Moment &amp; Caption</th>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">Window</th>
                    <th className="py-2.5 px-4 font-medium text-right">Hook</th>
                    <th className="py-2.5 px-4 font-medium text-right">Retention</th>
                    <th className="py-2.5 px-4 font-medium text-right">Jump</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-[13px]">
                  {rankedMoments.map((m) => {
                    const isBest = m.id === result.bestMomentId;
                    return (
                      <tr
                        key={m.id}
                        onClick={() => setActiveMomentId(m.id)}
                        className={`cursor-pointer transition-colors ${
                          activeMoment?.id === m.id ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'
                        }`}
                      >
                        <td className="py-3 px-4 max-w-md space-y-0.5">
                          <div className="font-medium text-white">
                            {m.title}
                            {isBest && (
                              <span className="ml-2 text-[11px] text-orange-400 font-semibold">
                                Best
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-zinc-500 truncate">{m.suggestedCaption}</div>
                        </td>
                        <td className={`py-3 px-4 whitespace-nowrap ${typeTextColor(m.type, isBest)}`}>
                          {TYPE_LABELS[m.type]}
                        </td>
                        <td className="py-3 px-4 text-zinc-300 num-tab whitespace-nowrap">
                          {formatTime(m.startSec)} – {formatTime(m.endSec)}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-white num-tab">
                          {m.hookScore}
                        </td>
                        <td className="py-3 px-4 text-right text-zinc-300 num-tab">
                          {m.retentionScore}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {safeExternalUrl(m.jumpUrl) && (
                            <a
                              href={safeExternalUrl(m.jumpUrl)!}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-[12px] text-amber-400 hover:text-amber-300"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
