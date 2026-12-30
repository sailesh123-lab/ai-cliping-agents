import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Film,
  ImagePlus,
  Loader2,
  Music,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { RenderedVideoPreviewCard } from './RenderedVideoPreviewCard';
import { useStudio } from '../context/StudioContext';
import { renderStoryInBrowser } from '../utils/browserVideoRender';
import { renderCustomImageWithCaption } from '../utils/storyCanvas';
import type { ExportedClip, StoryCameraMotion, StoryScene } from '../types';

interface CustomSlideItem {
  id: string;
  file: File;
  previewUrl: string;
  caption: string;
  cameraMotion: StoryCameraMotion;
  durationSec: number;
  audioFile?: File;
  audioName?: string;
}

const MOTIONS: Array<{ value: StoryCameraMotion; label: string }> = [
  { value: 'zoom_in', label: 'Zoom In' },
  { value: 'zoom_out', label: 'Zoom Out' },
  { value: 'pan_left', label: 'Pan Left' },
  { value: 'pan_right', label: 'Pan Right' },
];

export function CustomMediaStoryBuilder() {
  const { renderCustomStory, addLocalExport, toast } = useStudio();
  const navigate = useNavigate();

  const [title, setTitle] = useState('My Custom 2D Story');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [syncToAudio, setSyncToAudio] = useState(true);

  const [slides, setSlides] = useState<CustomSlideItem[]>([]);
  const [fullAudioFile, setFullAudioFile] = useState<File | null>(null);
  const [fullAudioUrl, setFullAudioUrl] = useState<string | null>(null);
  const [fullAudioDuration, setFullAudioDuration] = useState<number | null>(null);
  const [rendering, setRendering] = useState(false);
  const [previewResult, setPreviewResult] = useState<{
    clip: ExportedClip;
    hasAudio: boolean;
    note?: string;
  } | null>(null);

  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      slides.forEach((s) => URL.revokeObjectURL(s.previewUrl));
      if (fullAudioUrl) URL.revokeObjectURL(fullAudioUrl);
    };
    // Cleanup only on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddImages = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = Math.max(0, 12 - slides.length);
    if (remaining === 0) {
      toast('Maximum 12 images per video.', 'info');
      return;
    }
    const picked = Array.from(fileList)
      .filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name) || f.type.startsWith('image/'))
      .slice(0, remaining);

    if (picked.length === 0) {
      toast('Please select PNG, JPG, or WebP images.', 'error');
      return;
    }

    const added: CustomSlideItem[] = picked.map((file, i) => ({
      id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      caption: '',
      cameraMotion: (['zoom_in', 'pan_right', 'zoom_out', 'pan_left'][
        (slides.length + i) % 4
      ] as StoryCameraMotion),
      durationSec: 5,
    }));

    setSlides((prev) => [...prev, ...added]);
    if (imgInputRef.current) imgInputRef.current.value = '';
  };

  const handleSetFullAudio = (file: File | undefined) => {
    if (!file) return;
    if (!/\.(mp3|wav|m4a|ogg|webm|aac)$/i.test(file.name) && !file.type.startsWith('audio/')) {
      toast('Select an MP3, WAV, M4A, OGG, WebM, or AAC audio file.', 'error');
      return;
    }
    if (fullAudioUrl) URL.revokeObjectURL(fullAudioUrl);
    const url = URL.createObjectURL(file);
    setFullAudioFile(file);
    setFullAudioUrl(url);
    setFullAudioDuration(null);

    const probe = new Audio();
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setFullAudioDuration(Math.round(probe.duration * 10) / 10);
      }
    };
    probe.src = url;
    if (audioInputRef.current) audioInputRef.current.value = '';
  };

  const clearFullAudio = () => {
    if (fullAudioUrl) URL.revokeObjectURL(fullAudioUrl);
    setFullAudioFile(null);
    setFullAudioUrl(null);
    setFullAudioDuration(null);
  };

  const moveSlide = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removeSlide = (id: string) => {
    setSlides((prev) => {
      const item = prev.find((s) => s.id === id);
      if (item) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((s) => s.id !== id);
    });
  };

  const updateSlide = <K extends keyof CustomSlideItem>(
    id: string,
    key: K,
    value: CustomSlideItem[K]
  ) => {
    setSlides((prev) => prev.map((s) => (s.id === id ? { ...s, [key]: value } : s)));
  };

  const handleSlideAudio = (id: string, file: File | undefined) => {
    if (!file) return;
    if (!/\.(mp3|wav|m4a|ogg|webm|aac)$/i.test(file.name) && !file.type.startsWith('audio/')) {
      toast('Select an MP3, WAV, M4A, OGG, WebM, or AAC audio file.', 'error');
      return;
    }
    setSlides((prev) =>
      prev.map((s) => (s.id === id ? { ...s, audioFile: file, audioName: file.name } : s))
    );
  };

  const totalManualSec = slides.reduce((sum, s) => sum + (Number(s.durationSec) || 5), 0);

  const handleCreateVideo = async () => {
    if (slides.length === 0) {
      toast('Upload at least one image first.', 'error');
      return;
    }
    setRendering(true);
    try {
      const formData = new FormData();
      const slideMeta: Array<{
        caption: string;
        cameraMotion: StoryCameraMotion;
        durationSec: number;
        sceneAudioIndex?: number;
      }> = [];
      let audioIdx = 0;

      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        // If user entered a caption, bake crisp Unicode caption directly onto the canvas image
        if (s.caption.trim()) {
          const blob = await renderCustomImageWithCaption(
            s.previewUrl,
            s.caption,
            aspectRatio,
            fitMode
          );
          formData.append('images', blob, `slide_${i + 1}.png`);
        } else {
          formData.append('images', s.file, s.file.name);
        }

        let sceneAudioIndex: number | undefined;
        if (!fullAudioFile && s.audioFile) {
          formData.append('sceneAudios', s.audioFile, s.audioFile.name);
          sceneAudioIndex = audioIdx++;
        }

        slideMeta.push({
          caption: s.caption.trim(),
          cameraMotion: s.cameraMotion,
          durationSec: Math.max(1.5, Math.min(60, Number(s.durationSec) || 5)),
          sceneAudioIndex,
        });
      }

      if (fullAudioFile) {
        formData.append('audio', fullAudioFile, fullAudioFile.name);
      }

      formData.append(
        'metadata',
        JSON.stringify({
          title: title.trim() || 'My Custom 2D Story',
          aspectRatio,
          fitMode,
          syncToAudio,
          slides: slideMeta,
        })
      );

      try {
        await renderCustomStory(formData);
        navigate('/exports');
      } catch (renderErr) {
        const msg = renderErr instanceof Error ? renderErr.message : 'Failed to build video from your files.';
        const shouldFallback = /502|503|504|ffmpeg|timeout|timed out|unavailable|memory|failed to fetch/i.test(msg);
        if (shouldFallback && slides.length > 0) {
          toast('Cloud render hit server limit (502/503) — rendering directly in your browser...', 'info');
          const fallbackScenes: Array<StoryScene & { frameDataUrl: string }> = slides.map((s, idx) => ({
            id: s.id,
            sceneNumber: idx + 1,
            narration: s.caption.trim(),
            caption: s.caption.trim(),
            visualDescription: '',
            backgroundType: 'city',
            characterPose: 'standing',
            cameraMotion: s.cameraMotion,
            primaryColor: '#111114',
            accentColor: '#F97316',
            durationSec: Math.max(1.5, Math.min(60, Number(s.durationSec) || 5)),
            frameDataUrl: s.previewUrl,
          }));
          const out = await renderStoryInBrowser({
            title: title.trim() || 'custom-story-video',
            aspectRatio,
            scenes: fallbackScenes,
            customAudioFile: fullAudioFile,
            voiceEnabled: false,
          });
          const blobUrl = URL.createObjectURL(out.blob);
          const clip: ExportedClip = {
            id: `local_${Date.now()}`,
            title: title.trim() || 'My Custom 2D Story',
            filename: out.filename,
            downloadUrl: blobUrl,
            startSec: 0,
            endSec: out.durationSec,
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
          setPreviewResult({
            clip,
            hasAudio: out.hasAudio,
            note: out.hasAudio
              ? 'Rendered right in your browser with your audio — play below or click Download.'
              : 'Rendered right in your browser (no audio attached) — play below or click Download.',
          });
          toast(
            out.hasAudio
              ? `${out.filename} is ready to play below!`
              : `${out.filename} is ready (no audio attached).`,
            out.hasAudio ? 'success' : 'info'
          );
          return;
        }
        throw renderErr;
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to build video from your files.', 'error');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="space-y-6">
      {previewResult && (
        <RenderedVideoPreviewCard
          clip={previewResult.clip}
          hasAudio={previewResult.hasAudio}
          note={previewResult.note}
          onDismiss={() => setPreviewResult(null)}
        />
      )}
      {/* Main Setup Card */}
      <div className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-display)] font-semibold text-[18px] text-white flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-blue-400" />
              Create Video from Your Own Images &amp; Audio
            </h2>
            <p className="text-[13px] text-slate-400 mt-1">
              Upload your already-created images (up to 12) and your voiceover or music audio.
              We&apos;ll add smooth motion, optional captions, sync timing, and export a real MP4 to Exported Clips.
            </p>
          </div>
          <div className="text-[12.5px] text-slate-300 num-tab">
            {slides.length} image{slides.length === 1 ? '' : 's'} ·{' '}
            {fullAudioDuration
              ? `Audio: ${fullAudioDuration}s`
              : `Est. ${totalManualSec.toFixed(0)}s`}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1 text-[12px] text-slate-400 lg:col-span-2">
            <span>Video Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Episode 1 - My 2D Story"
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] focus:border-[#8B5CF6]/60 focus:outline-none px-3.5 py-2 text-[13px] text-white"
            />
          </label>
          <label className="space-y-1 text-[12px] text-slate-400">
            <span>Aspect Ratio</span>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as '9:16' | '16:9')}
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
            >
              <option value="9:16">9:16 Vertical (1080×1920 Shorts)</option>
              <option value="16:9">16:9 Landscape (1280×720 YouTube)</option>
            </select>
          </label>
          <label className="space-y-1 text-[12px] text-slate-400">
            <span>Image Fit Mode</span>
            <select
              value={fitMode}
              onChange={(e) => setFitMode(e.target.value as 'contain' | 'cover')}
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
            >
              <option value="contain">Fit Full Image (blurred backdrop)</option>
              <option value="cover">Fill Frame (auto-crop)</option>
            </select>
          </label>
        </div>

        {/* Upload Drop Action Buttons */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-dashed border-white/[0.16] bg-[#0B0D13]/70 p-5 flex flex-col items-center justify-center text-center gap-3">
            <ImagePlus className="w-6 h-6 text-[#8B5CF6]" />
            <div>
              <div className="text-[13.5px] font-medium text-white">Upload Created Images</div>
              <div className="text-[12px] text-slate-400 mt-0.5">
                PNG, JPG, or WebP · select multiple at once (max 12)
              </div>
            </div>
            <label className="px-4 py-2 rounded-xl bg-[#8B5CF6]/20 hover:bg-[#8B5CF6]/30 border border-[#8B5CF6]/40 text-purple-100 text-[12.5px] font-medium cursor-pointer">
              Choose Images
              <input
                ref={imgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => handleAddImages(e.target.files)}
              />
            </label>
          </div>

          <div className="rounded-2xl border border-dashed border-white/[0.16] bg-[#0B0D13]/70 p-5 flex flex-col items-center justify-center text-center gap-3">
            <Music className="w-6 h-6 text-blue-400" />
            <div className="max-w-full">
              <div className="text-[13.5px] font-medium text-white">
                {fullAudioFile ? fullAudioFile.name : 'Upload Full Audio Track (Optional)'}
              </div>
              <div className="text-[12px] text-slate-400 mt-0.5">
                {fullAudioFile
                  ? fullAudioDuration
                    ? `Detected length: ${fullAudioDuration}s`
                    : 'Audio ready'
                  : 'MP3, WAV, M4A, OGG, WebM, AAC — or attach audio per image below'}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <label className="px-4 py-2 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/40 text-blue-100 text-[12.5px] font-medium cursor-pointer">
                {fullAudioFile ? 'Replace Audio' : 'Choose Audio File'}
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                  className="hidden"
                  onChange={(e) => handleSetFullAudio(e.target.files?.[0])}
                />
              </label>
              {fullAudioFile && (
                <button
                  type="button"
                  onClick={clearFullAudio}
                  className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-slate-300 text-[12.5px] flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>
            {fullAudioUrl && (
              <audio src={fullAudioUrl} controls className="w-full max-w-xs h-8 mt-1" />
            )}
          </div>
        </div>

        {fullAudioFile && (
          <label className="flex items-center gap-2.5 text-[13px] text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncToAudio}
              onChange={(e) => setSyncToAudio(e.target.checked)}
              className="accent-[#8B5CF6] w-4 h-4 rounded"
            />
            Automatically divide the full audio duration evenly across all images
            {fullAudioDuration && slides.length > 0 && (
              <span className="text-slate-400 num-tab">
                (~{(fullAudioDuration / slides.length).toFixed(1)}s per slide)
              </span>
            )}
          </label>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={rendering || slides.length === 0}
            onClick={() => void handleCreateVideo()}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-45 text-white text-[13.5px] font-semibold flex items-center gap-2"
          >
            {rendering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
            {rendering ? 'Rendering MP4 Video...' : 'Create MP4 Video from My Files'}
          </button>
          {slides.length > 0 && (
            <button
              type="button"
              disabled={rendering}
              onClick={() => {
                slides.forEach((s) => URL.revokeObjectURL(s.previewUrl));
                setSlides([]);
              }}
              className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-slate-300 text-[13px]"
            >
              Clear All Images
            </button>
          )}
        </div>
      </div>

      {/* Ordered Slides Grid */}
      {slides.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center text-slate-400 text-[13.5px]">
          Upload one or more of your created images above to arrange slides, add optional captions &amp; audio, and build your video.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {slides.map((slide, idx) => (
            <div key={slide.id} className="glass-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-[13.5px] text-white num-tab">
                  Slide {idx + 1}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveSlide(idx, -1)}
                    className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-slate-300"
                    title="Move earlier"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === slides.length - 1}
                    onClick={() => moveSlide(idx, 1)}
                    className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-slate-300"
                    title="Move later"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSlide(slide.id)}
                    className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-red-500/20 text-slate-400 hover:text-red-300"
                    title="Remove slide"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#05060A] aspect-video flex items-center justify-center">
                <img
                  src={slide.previewUrl}
                  alt={`Slide ${idx + 1}`}
                  className={`w-full h-full ${fitMode === 'cover' ? 'object-cover' : 'object-contain'}`}
                />
              </div>

              <label className="block space-y-1 text-[11.5px] text-slate-400">
                <span>On-Screen Caption (optional)</span>
                <input
                  value={slide.caption}
                  onChange={(e) => updateSlide(slide.id, 'caption', e.target.value)}
                  placeholder="Optional caption text..."
                  className="w-full rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2.5 py-1.5 text-[12.5px] text-white"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] text-slate-400">
                  <span>Camera Motion</span>
                  <select
                    value={slide.cameraMotion}
                    onChange={(e) =>
                      updateSlide(slide.id, 'cameraMotion', e.target.value as StoryCameraMotion)
                    }
                    className="w-full rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2 py-1.5 text-[12px] text-white"
                  >
                    {MOTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-[11px] text-slate-400">
                  <span>Seconds</span>
                  <input
                    type="number"
                    min={1.5}
                    max={60}
                    step={0.5}
                    disabled={Boolean(fullAudioFile && syncToAudio)}
                    value={slide.durationSec}
                    onChange={(e) =>
                      updateSlide(
                        slide.id,
                        'durationSec',
                        Math.max(1.5, Math.min(60, Number(e.target.value) || 5))
                      )
                    }
                    className="w-full rounded-lg bg-[#0B0D13] border border-white/[0.1] disabled:opacity-45 px-2 py-1.5 text-[12px] text-white num-tab"
                  />
                </label>
              </div>

              {!fullAudioFile && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="text-[11.5px] px-2.5 py-1.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-200 cursor-pointer flex items-center gap-1.5 truncate max-w-[85%]">
                    <Music className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {slide.audioName ? slide.audioName : 'Attach slide audio'}
                    </span>
                    <input
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                      className="hidden"
                      onChange={(e) => handleSlideAudio(slide.id, e.target.files?.[0])}
                    />
                  </label>
                  {slide.audioFile && (
                    <button
                      type="button"
                      onClick={() => {
                        updateSlide(slide.id, 'audioFile', undefined);
                        updateSlide(slide.id, 'audioName', undefined);
                      }}
                      className="text-slate-400 hover:text-red-300"
                      title="Remove slide audio"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
