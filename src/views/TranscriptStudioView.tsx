import { useEffect, useState } from 'react';
import { Download, FileAudio, Loader2, Save } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { LanguageOption, TranscriptSegment } from '../types';
import { downloadTextFile, formatTime, segmentsToSrt } from '../utils/media';

export function TranscriptStudioView() {
  const { state, activeMediaId, setActiveMediaId, transcribeMedia, saveTranscript, toast } =
    useStudio();

  const mediaList = state?.media ?? [];
  const activeMedia = mediaList.find((m) => m.id === activeMediaId) ?? mediaList[0];
  const existing = activeMedia
    ? state?.transcripts.find((t) => t.mediaId === activeMedia.id)
    : undefined;

  const [language, setLanguage] = useState<LanguageOption>('hinglish');
  const [maxSeconds, setMaxSeconds] = useState(180);
  const [segments, setSegments] = useState<TranscriptSegment[]>(existing?.segments ?? []);
  const [transcribing, setTranscribing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSegments(existing?.segments ?? []);
    if (existing?.language && ['hindi', 'hinglish', 'english', 'auto'].includes(existing.language)) {
      setLanguage(existing.language as LanguageOption);
    }
  }, [activeMedia?.id, existing?.id, existing?.segments, existing?.language]);

  const handleTranscribe = async () => {
    if (!activeMedia?.storedFilename) {
      toast('Select an uploaded video file to transcribe audio.', 'error');
      return;
    }
    setTranscribing(true);
    try {
      const res = await transcribeMedia(activeMedia.id, language, maxSeconds);
      setSegments(res.transcript.segments);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Transcription failed.', 'error');
    } finally {
      setTranscribing(false);
    }
  };

  const handleSave = async () => {
    if (!activeMedia) return;
    setSaving(true);
    try {
      await saveTranscript(activeMedia.id, language, segments);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateSeg = (idx: number, field: keyof TranscriptSegment, value: string | number) => {
    setSegments((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s)));
  };

  const handleDownloadSrt = () => {
    if (!activeMedia || segments.length === 0) return;
    downloadTextFile(`${activeMedia.filename}.srt`, segmentsToSrt(segments));
  };

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-5 flex flex-wrap items-end gap-4 justify-between">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-[12px] text-slate-400">
            <div>Source Media</div>
            <select
              value={activeMedia?.id ?? ''}
              onChange={(e) => setActiveMediaId(e.target.value || null)}
              className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-[13px] text-white min-w-[220px]"
            >
              <option value="">Select media…</option>
              {mediaList.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.filename}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[12px] text-slate-400">
            <div>Preserve Spoken Language</div>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageOption)}
              className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-[13px] text-white"
            >
              <option value="hinglish">Hinglish (Original Mix)</option>
              <option value="hindi">Hindi (No English Translate)</option>
              <option value="english">English</option>
              <option value="auto">Auto Detect</option>
            </select>
          </label>

          <label className="space-y-1 text-[12px] text-slate-400">
            <div>Max Audio (sec)</div>
            <input
              type="number"
              min={15}
              max={600}
              value={maxSeconds}
              onChange={(e) => setMaxSeconds(Number(e.target.value) || 180)}
              className="w-24 bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-[13px] text-white num-tab"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={transcribing || !activeMedia?.storedFilename}
            onClick={() => void handleTranscribe()}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-50 text-white text-[13px] font-medium flex items-center gap-2 whitespace-nowrap"
          >
            {transcribing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileAudio className="w-4 h-4" />}
            {transcribing ? 'Transcribing…' : 'Transcribe Audio'}
          </button>
          <button
            type="button"
            disabled={saving || !activeMedia || segments.length === 0}
            onClick={() => void handleSave()}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-50 text-white text-[13px] font-medium flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" /> Save
          </button>
          <button
            type="button"
            disabled={segments.length === 0}
            onClick={handleDownloadSrt}
            className="px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-40 text-slate-200 text-[13px] flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> SRT
          </button>
        </div>
      </div>

      {/* Segment Editor */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-white">
            Timestamped Segments ({segments.length})
          </h3>
          {existing && (
            <span className="text-[12px] text-slate-400">
              Engine: {existing.engine} · Language: {existing.language}
            </span>
          )}
        </div>

        {segments.length === 0 ? (
          <div className="py-14 text-center text-[13.5px] text-slate-400 border border-dashed border-white/[0.08] rounded-xl">
            No transcript segments yet. Click &ldquo;Transcribe Audio&rdquo; for uploaded videos or
            import an SRT/text transcript in My Video Library. Hindi and Hinglish commentary are
            preserved verbatim.
          </div>
        ) : (
          <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
            {segments.map((seg, i) => (
              <div
                key={`${i}-${seg.start}`}
                className="flex flex-col sm:flex-row gap-2.5 items-start sm:items-center bg-[#0B0D13] border border-white/[0.06] rounded-xl p-3"
              >
                <div className="flex items-center gap-1.5 text-[11.5px] num-tab text-purple-300 shrink-0">
                  <span>{formatTime(seg.start)}</span>
                  <span className="text-slate-600">→</span>
                  <span>{formatTime(seg.end)}</span>
                </div>
                <input
                  type="text"
                  value={seg.text}
                  onChange={(e) => updateSeg(i, 'text', e.target.value)}
                  className="flex-1 w-full bg-transparent text-[13.5px] text-slate-100 focus:outline-none border-b border-transparent focus:border-[#8B5CF6]/50 pb-0.5"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
