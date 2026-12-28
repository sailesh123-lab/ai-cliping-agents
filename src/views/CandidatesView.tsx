import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Flame,
  Loader2,
  Scissors,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { ClipCandidate, ClipCategory, LanguageOption } from '../types';
import { formatTime, scoreTone } from '../utils/media';

const PRESETS: Record<'10-20' | '20-30' | '30-45' | '45-60', [number, number]> = {
  '10-20': [10, 20],
  '20-30': [20, 30],
  '30-45': [30, 45],
  '45-60': [45, 60],
};

function BreakdownBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11.5px]">
        <span className="text-slate-400">{label}</span>
        <span className="num-tab text-slate-200">
          {value}/{max}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6]"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function CandidatesView() {
  const {
    state,
    activeMediaId,
    setActiveMediaId,
    setActiveCandidateId,
    analyzeCandidates,
    autoProduceBest,
    saveSettings,
    updateCandidate,
    deleteCandidate,
    toast,
  } = useStudio();
  const navigate = useNavigate();

  const defaults = state?.settings.discovery;
  const auto = state?.settings.automation;
  const [clipCount, setClipCount] = useState(defaults?.clipCount ?? 5);
  const [minDur, setMinDur] = useState(defaults?.minDurationSec ?? 20);
  const [maxDur, setMaxDur] = useState(defaults?.maxDurationSec ?? 45);
  const [category, setCategory] = useState<ClipCategory>(defaults?.category ?? 'funny');
  const [language, setLanguage] = useState<LanguageOption>(defaults?.language ?? 'hinglish');
  const [minScore, setMinScore] = useState(defaults?.minViralScore ?? 60);
  const [useGemma, setUseGemma] = useState(defaults?.useGemmaSecondOpinion ?? false);
  const [useGeminiFallback, setUseGeminiFallback] = useState(defaults?.useGeminiFallback ?? true);
  const [dedupe, setDedupe] = useState(defaults?.deduplicateOverlap ?? true);

  const [analyzing, setAnalyzing] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [shortageMsg, setShortageMsg] = useState('');
  const [modelNote, setModelNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const mediaWithTranscripts = (state?.media ?? []).filter((m) =>
    state?.transcripts.some((t) => t.mediaId === m.id)
  );
  const selectedMedia =
    mediaWithTranscripts.find((m) => m.id === activeMediaId) ?? mediaWithTranscripts[0];

  const handleAnalyze = async () => {
    if (!selectedMedia) {
      toast('Upload a video and transcribe audio (or import SRT) first.', 'error');
      return;
    }
    setAnalyzing(true);
    setShortageMsg('');
    setModelNote('');
    setErrorMsg('');
    try {
      const res = await analyzeCandidates({
        mediaId: selectedMedia.id,
        requestedCount: clipCount,
        minDurationSec: minDur,
        maxDurationSec: Math.max(minDur + 5, maxDur),
        category,
        language,
        minViralScore: minScore,
        useGemmaSecondOpinion: useGemma,
        useGeminiFallback,
        deduplicateOverlap: dedupe,
      });
      const autoNote = res.autoProduced?.exported.length
        ? ` · Auto-rendered ${res.autoProduced.exported.length} best MP4(s)`
        : '';
      setModelNote(`Analyzed via ${res.modelUsed} · Found ${res.candidates.length} candidate(s)${autoNote}`);
      if (res.shortageReason) setShortageMsg(res.shortageReason);
      toast(`Found ${res.candidates.length} ranked clip candidate(s)${autoNote}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAutoProduceNow = async () => {
    setAutoRunning(true);
    try {
      const res = await autoProduceBest(auto?.autoRenderTopN ?? 1);
      if (res.exported.length > 0) {
        toast(`Auto-edited ${res.exported.length} best MP4 clip(s) — check Exported Clips!`, 'success');
        navigate('/exports');
      } else {
        toast(res.skippedReason || 'No eligible clips with uploaded video files found.', 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Auto-produce failed.', 'error');
    } finally {
      setAutoRunning(false);
    }
  };

  const toggleAuto = (patch: Partial<NonNullable<typeof auto>>) => {
    if (!state) return;
    void saveSettings({ automation: { ...state.settings.automation, ...patch } });
  };

  const openInEditor = (c: ClipCandidate) => {
    setActiveCandidateId(c.id);
    if (c.mediaId) setActiveMediaId(c.mediaId);
    navigate('/editor');
  };

  const candidates = state?.candidates ?? [];

  return (
    <div className="space-y-6">
      {/* Discovery Control Panel */}
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-[var(--font-display)] font-semibold text-[15px] text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-400" /> Clip Intelligence &amp; Virality Rubric
          </h2>
          <span className="text-[11.5px] text-slate-400">
            Scores are editorial estimates (never guaranteed view predictions)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-[12.5px]">
          <label className="space-y-1 text-slate-400">
            <div>Source With Transcript</div>
            <select
              value={selectedMedia?.id ?? ''}
              onChange={(e) => setActiveMediaId(e.target.value || null)}
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
            >
              <option value="">Select transcribed media…</option>
              {mediaWithTranscripts.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.filename}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-slate-400">
            <div>Category</div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ClipCategory)}
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
            >
              <option value="funny">Funny Moments</option>
              <option value="unexpected">Unexpected Events / NPC</option>
              <option value="reactions">Reactions</option>
              <option value="story">Storytelling</option>
              <option value="suspense">Suspense</option>
              <option value="gameplay">Gameplay Highlights</option>
              <option value="conversations">Conversations</option>
              <option value="mixed">Mixed</option>
            </select>
          </label>

          <label className="space-y-1 text-slate-400">
            <div>Spoken Language</div>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageOption)}
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
            >
              <option value="hinglish">Hinglish</option>
              <option value="hindi">Hindi</option>
              <option value="english">English</option>
              <option value="auto">Auto</option>
            </select>
          </label>

          <label className="space-y-1 text-slate-400">
            <div>Requested Clip Count</div>
            <input
              type="number"
              min={1}
              max={20}
              value={clipCount}
              onChange={(e) => setClipCount(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white num-tab"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-slate-300">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Duration:</span>
            {(Object.keys(PRESETS) as Array<keyof typeof PRESETS>).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setMinDur(PRESETS[key][0]);
                  setMaxDur(PRESETS[key][1]);
                }}
                className={`px-2 py-1 rounded-md num-tab text-[11.5px] border ${
                  minDur === PRESETS[key][0] && maxDur === PRESETS[key][1]
                    ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/50 text-white'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
                }`}
              >
                {key}s
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2">
            <span className="text-slate-400">Min Score</span>
            <input
              type="range"
              min={40}
              max={95}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="accent-purple-500 w-24"
            />
            <span className="num-tab text-white w-8">{minScore}</span>
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={useGeminiFallback}
              onChange={(e) => setUseGeminiFallback(e.target.checked)}
              className="accent-purple-500"
            />
            Gemini fallback
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={useGemma}
              onChange={(e) => setUseGemma(e.target.checked)}
              className="accent-purple-500"
            />
            Gemma 4 second opinion
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={dedupe}
              onChange={(e) => setDedupe(e.target.checked)}
              className="accent-purple-500"
            />
            Remove overlap
          </label>

          <button
            type="button"
            disabled={analyzing || !selectedMedia}
            onClick={() => void handleAnalyze()}
            className="ml-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-50 text-white font-medium flex items-center gap-2 whitespace-nowrap"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flame className="w-4 h-4" />}
            {analyzing ? 'Scoring transcript…' : 'Analyze for Clips'}
          </button>
        </div>

        {/* Auto-Edit & Delivery Automation Strip */}
        <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center gap-4 text-[12px] text-slate-300">
          <span className="text-purple-300 font-medium">Auto-Edit &amp; Deliver:</span>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={auto?.autoRenderBestClip ?? false}
              onChange={(e) => toggleAuto({ autoRenderBestClip: e.target.checked })}
              className="accent-purple-500"
            />
            Auto-render best 9:16 MP4
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={auto?.autoDownloadToDevice ?? false}
              onChange={(e) => toggleAuto({ autoDownloadToDevice: e.target.checked })}
              className="accent-purple-500"
            />
            Auto-download to device
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={auto?.autoSendToTelegram ?? false}
              onChange={(e) => toggleAuto({ autoSendToTelegram: e.target.checked })}
              className="accent-purple-500"
            />
            Auto-push to phone (Telegram)
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={auto?.autoQueueYouTubeDraft ?? true}
              onChange={(e) => toggleAuto({ autoQueueYouTubeDraft: e.target.checked })}
              className="accent-purple-500"
            />
            Queue YouTube draft for approval
          </label>
          <button
            type="button"
            disabled={autoRunning || candidates.length === 0}
            onClick={() => void handleAutoProduceNow()}
            className="ml-auto px-3.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-45 text-white text-[12px] font-medium flex items-center gap-1.5"
          >
            {autoRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scissors className="w-3.5 h-3.5" />}
            Auto-Edit Best Clip Now
          </button>
        </div>

        {modelNote && <p className="text-[12.5px] text-emerald-400">{modelNote}</p>}
        {shortageMsg && <p className="text-[12.5px] text-amber-300">{shortageMsg}</p>}
        {errorMsg && <p className="text-[12.5px] text-red-400">{errorMsg}</p>}
      </div>

      {/* Candidate Cards */}
      {candidates.length === 0 ? (
        <div className="glass-card rounded-2xl py-16 text-center text-slate-400 text-[14px]">
          No clip candidates yet. Run analysis on a transcribed source video above.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {candidates.map((c) => (
            <div key={c.id} className="glass-card rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="text-[11.5px] text-slate-400 num-tab">
                    #{c.clipNumber} · {formatTime(c.startSec)} – {formatTime(c.endSec)} (
                    {c.durationSec.toFixed(1)}s) · {c.category} · {c.language}
                  </div>
                  <h3 className="font-[var(--font-display)] font-semibold text-[16px] text-white leading-snug">
                    {c.title}
                  </h3>
                  {c.hookLine && (
                    <div className="text-[12.5px] text-purple-300">&ldquo;{c.hookLine}&rdquo;</div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className={`num-tab text-2xl font-bold ${scoreTone(c.viralScore)}`}>
                    {c.viralScore}
                  </div>
                  <div className="text-[11px] text-slate-400 num-tab">
                    /100 · Conf {c.confidenceScore}%
                  </div>
                </div>
              </div>

              {c.originalDialogue && (
                <div className="rounded-xl bg-[#0B0D13] border border-white/[0.06] p-3 text-[12.5px] text-slate-200 leading-relaxed max-h-28 overflow-y-auto">
                  {c.originalDialogue}
                </div>
              )}

              {/* Exact 20/20/15/15/10/10/10 Rubric */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5">
                <BreakdownBar label="Hook Strength" value={c.breakdown.hookStrength} max={20} />
                <BreakdownBar label="Entertainment" value={c.breakdown.entertainment} max={20} />
                <BreakdownBar label="Curiosity" value={c.breakdown.curiosity} max={15} />
                <BreakdownBar label="Retention" value={c.breakdown.retentionPotential} max={15} />
                <BreakdownBar label="Emotional Impact" value={c.breakdown.emotionalImpact} max={10} />
                <BreakdownBar label="Relatability" value={c.breakdown.relatability} max={10} />
                <BreakdownBar label="Standalone" value={c.breakdown.standaloneClarity} max={10} />
              </div>

              <div className="space-y-1.5 text-[12.5px] text-slate-300">
                {c.explanation && (
                  <p>
                    <span className="text-slate-400 font-medium">Why it works:</span> {c.explanation}
                  </p>
                )}
                {c.weaknesses && (
                  <p>
                    <span className="text-amber-300 font-medium">Weaknesses:</span> {c.weaknesses}
                  </p>
                )}
                {c.editingSuggestions && (
                  <p>
                    <span className="text-blue-300 font-medium">Edit idea:</span>{' '}
                    {c.editingSuggestions}
                  </p>
                )}
                {c.gemmaReview && (
                  <p className="text-purple-200">
                    <span className="font-medium">Gemma 4 review:</span> {c.gemmaReview}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/[0.06] mt-auto">
                <span className="text-[11.5px] capitalize text-slate-400 mr-auto">
                  Status: <strong className="text-slate-200">{c.status}</strong> · {c.modelUsed}
                </span>
                <button
                  type="button"
                  onClick={() => void updateCandidate(c.id, { status: 'approved' })}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[12px] flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                </button>
                <button
                  type="button"
                  onClick={() => void updateCandidate(c.id, { status: 'rejected' })}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-[12px] flex items-center gap-1"
                >
                  <XCircle className="w-3.5 h-3.5" /> Reject
                </button>
                <button
                  type="button"
                  onClick={() => openInEditor(c)}
                  className="px-3 py-1.5 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-[12px] font-medium flex items-center gap-1"
                >
                  <Scissors className="w-3.5 h-3.5" /> Edit &amp; Render
                </button>
                <button
                  type="button"
                  onClick={() => void deleteCandidate(c.id)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
