import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Film, Loader2, Scissors } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { SubtitleStylePreset } from '../types';
import { formatTime } from '../utils/media';

export function ClipEditorView() {
  const {
    state,
    activeMediaId,
    activeCandidateId,
    setActiveMediaId,
    setActiveCandidateId,
    renderClip,
    toast,
  } = useStudio();
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const uploadedVideos = (state?.media ?? []).filter((m) => Boolean(m.storedFilename));
  const candidate = state?.candidates.find((c) => c.id === activeCandidateId);
  const media =
    uploadedVideos.find((m) => m.id === (candidate?.mediaId || activeMediaId)) ??
    uploadedVideos[0];

  const [title, setTitle] = useState(candidate?.title ?? 'Gaming Short Clip');
  const [startSec, setStartSec] = useState(candidate?.startSec ?? 0);
  const [endSec, setEndSec] = useState(
    candidate?.endSec ?? Math.min(30, media?.durationSec || 30)
  );
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1'>(
    state?.settings.defaultAspectRatio ?? '9:16'
  );
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStylePreset>(
    state?.settings.defaultSubtitleStyle ?? 'gaming'
  );
  const [textOverlay, setTextOverlay] = useState('');
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    if (candidate) {
      setTitle(candidate.title);
      setStartSec(candidate.startSec);
      setEndSec(candidate.endSec);
    }
  }, [candidate?.id]);

  const handleRender = async () => {
    if (!media?.storedFilename) {
      toast('Upload an authorized video file first to render real MP4 Shorts.', 'error');
      return;
    }
    if (endSec <= startSec + 1) {
      toast('End time must be at least 1 second after start time.', 'error');
      return;
    }
    setRendering(true);
    try {
      await renderClip({
        mediaId: media.id,
        candidateId: candidate?.id,
        title: title.trim() || 'Gaming Short',
        startSec,
        endSec,
        aspectRatio,
        cropOffsetX,
        zoom,
        subtitleStyle,
        textOverlay: textOverlay.trim(),
        burnSubtitles,
      });
      navigate('/exports');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'FFmpeg render failed.', 'error');
    } finally {
      setRendering(false);
    }
  };

  const previewClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-h-[500px] mx-auto'
      : aspectRatio === '1:1'
      ? 'aspect-square max-h-[460px] mx-auto'
      : 'aspect-video w-full';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      {/* Live Preview Stage */}
      <div className="xl:col-span-2 glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[14px] font-semibold text-white">
            {media ? media.filename : 'No uploaded video selected'}
          </div>
          <span className="num-tab text-[12px] text-purple-300">
            Clip length: {Math.max(0, endSec - startSec).toFixed(1)}s · {aspectRatio}
          </span>
        </div>

        <div className="bg-[#050608] rounded-xl p-4 flex items-center justify-center min-h-[360px]">
          {media?.storedFilename ? (
            <div className={`relative overflow-hidden rounded-xl bg-black ${previewClass}`}>
              <video
                ref={videoRef}
                key={media.id}
                controls
                src={`/api/files/uploads/${media.storedFilename}`}
                className="w-full h-full object-cover"
                style={{
                  objectPosition: `${50 + cropOffsetX * 50}% 50%`,
                  transform: `scale(${zoom})`,
                }}
              />
              {textOverlay.trim() && (
                <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-black/75 text-white text-[13px] font-semibold max-w-[90%] truncate">
                  {textOverlay}
                </div>
              )}
            </div>
          ) : (
            <div className="text-center text-slate-400 text-[13.5px] max-w-md space-y-2">
              <Film className="w-8 h-8 mx-auto text-slate-600" />
              <p>
                Upload an MP4/MOV/MKV/AVI/WebM video in My Video Library to preview framing and cut
                real watermark-free MP4 clips via FFmpeg.
              </p>
            </div>
          )}
        </div>

        {/* Trim Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <label className="space-y-1 text-[12px] text-slate-400">
            <div className="flex justify-between">
              <span>Start Time</span>
              <span className="num-tab text-white">{formatTime(startSec)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(10, Math.floor(media?.durationSec || 120))}
              step={0.5}
              value={startSec}
              onChange={(e) => {
                const v = Number(e.target.value);
                setStartSec(v);
                if (videoRef.current) videoRef.current.currentTime = v;
              }}
              className="w-full accent-purple-500"
            />
          </label>
          <label className="space-y-1 text-[12px] text-slate-400">
            <div className="flex justify-between">
              <span>End Time</span>
              <span className="num-tab text-white">{formatTime(endSec)}</span>
            </div>
            <input
              type="range"
              min={1}
              max={Math.max(15, Math.ceil(media?.durationSec || 120))}
              step={0.5}
              value={endSec}
              onChange={(e) => setEndSec(Number(e.target.value))}
              className="w-full accent-blue-500"
            />
          </label>
        </div>
      </div>

      {/* Editor Inspector */}
      <div className="glass-card rounded-2xl p-5 space-y-4 text-[13px]">
        <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-white">
          FFmpeg Shorts Export
        </h3>

        <label className="block space-y-1 text-slate-400 text-[12px]">
          <span>Load Candidate</span>
          <select
            value={activeCandidateId ?? ''}
            onChange={(e) => setActiveCandidateId(e.target.value || null)}
            className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
          >
            <option value="">Manual clip range</option>
            {(state?.candidates ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                #{c.clipNumber} {c.title} ({c.viralScore}/100)
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-slate-400 text-[12px]">
          <span>Source Video File</span>
          <select
            value={media?.id ?? ''}
            onChange={(e) => setActiveMediaId(e.target.value || null)}
            className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
          >
            <option value="">Select video…</option>
            {uploadedVideos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.filename}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-slate-400 text-[12px]">
          <span>Export Title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
          />
        </label>

        <div className="grid grid-cols-3 gap-2">
          {(['9:16', '16:9', '1:1'] as const).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => setAspectRatio(ratio)}
              className={`py-2 rounded-lg text-[12.5px] font-medium border ${
                aspectRatio === ratio
                  ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/50 text-white'
                  : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>

        <label className="block space-y-1 text-slate-400 text-[12px]">
          <div className="flex justify-between">
            <span>Horizontal Crop Offset</span>
            <span className="num-tab text-white">{cropOffsetX.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-0.5}
            max={0.5}
            step={0.05}
            value={cropOffsetX}
            onChange={(e) => setCropOffsetX(Number(e.target.value))}
            className="w-full accent-purple-500"
          />
        </label>

        <label className="block space-y-1 text-slate-400 text-[12px]">
          <div className="flex justify-between">
            <span>Zoom</span>
            <span className="num-tab text-white">{zoom.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={1}
            max={1.8}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-full accent-blue-500"
          />
        </label>

        <label className="block space-y-1 text-slate-400 text-[12px]">
          <span>Top Text Overlay (optional)</span>
          <input
            type="text"
            value={textOverlay}
            onChange={(e) => setTextOverlay(e.target.value)}
            placeholder="e.g. GTA 6 NPC MOMENT"
            className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
          />
        </label>

        <label className="block space-y-1 text-slate-400 text-[12px]">
          <span>Subtitle Style</span>
          <select
            value={subtitleStyle}
            onChange={(e) => setSubtitleStyle(e.target.value as SubtitleStylePreset)}
            className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
          >
            <option value="gaming">Gaming (Bold Warm)</option>
            <option value="bold">Bold White</option>
            <option value="clean">Clean</option>
            <option value="highlighted">Highlighted</option>
            <option value="minimal">Minimal</option>
          </select>
        </label>

        <label className="flex items-center gap-2 text-[12.5px] text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={burnSubtitles}
            onChange={(e) => setBurnSubtitles(e.target.checked)}
            className="accent-purple-500"
          />
          Burn transcript subtitles (also exports SRT/VTT)
        </label>

        <div className="text-[11.5px] text-slate-400">
          Zero platform watermarks added. Original source audio and watermarks are preserved.
        </div>

        <button
          type="button"
          disabled={rendering || !media?.storedFilename}
          onClick={() => void handleRender()}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2"
        >
          {rendering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scissors className="w-4 h-4" />}
          {rendering ? 'Rendering MP4 with FFmpeg…' : 'Render Real MP4'}
        </button>
      </div>
    </div>
  );
}
