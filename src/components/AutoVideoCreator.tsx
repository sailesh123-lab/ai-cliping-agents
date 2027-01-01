import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Film,
  ImagePlus,
  Loader2,
  Mic,
  Music,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { RenderedVideoPreviewCard } from './RenderedVideoPreviewCard';
import { STORY_VOICE_OPTIONS, STORY_VOICE_STYLE_OPTIONS } from '../constants/voices';
import { useStudio } from '../context/StudioContext';
import { renderStoryInBrowser } from '../utils/browserVideoRender';
import { renderStorySceneToDataUrl } from '../utils/storyCanvas';
import type {
  ExportedClip,
  FreeImageModelInfo,
  LanguageOption,
  StoryArtStyle,
  StoryProject,
  StoryVoiceStyle,
} from '../types';

interface UploadedImageItem {
  id: string;
  file: File;
  previewUrl: string;
  dataUrl: string;
}

const ART_STYLES: Array<{ value: StoryArtStyle; label: string }> = [
  { value: 'cinematic_photo', label: 'Cinematic Realistic (Photo)' },
  { value: 'unreal_3d', label: '3D Unreal Render' },
  { value: 'comic_neon', label: 'Comic Neon' },
  { value: 'anime_sunset', label: 'Anime Sunset' },
  { value: 'pixel_retro', label: 'Pixel Retro' },
  { value: 'watercolor_story', label: 'Watercolor Storybook' },
  { value: 'paper_cutout', label: 'Flat Paper-Cut' },
  { value: 'minimal_flat', label: 'Minimal Flat' },
  { value: 'mystery_dark', label: 'Graphic Noir / Mystery' },
];

const VOICES = STORY_VOICE_OPTIONS;

const VOICE_STYLES = STORY_VOICE_STYLE_OPTIONS;

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read image file.'));
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export function AutoVideoCreator() {
  const { autoPlanStory, renderStory, renderCustomStory, listImageModels, addLocalExport, toast } = useStudio();
  const navigate = useNavigate();

  const [prompt, setPrompt] = useState('');
  const [images, setImages] = useState<UploadedImageItem[]>([]);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number | null>(null);

  const [language, setLanguage] = useState<LanguageOption>('hinglish');
  const [artStyle, setArtStyle] = useState<StoryArtStyle>('cinematic_photo');
  const [targetDuration, setTargetDuration] = useState(30);
  const [voice, setVoice] = useState<StoryProject['voice']>('en-US-AndrewMultilingualNeural');
  const [voiceStyle, setVoiceStyle] = useState<StoryVoiceStyle>('energetic');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [imageModels, setImageModels] = useState<FreeImageModelInfo[]>([]);
  const [selectedImageModel, setSelectedImageModel] = useState('auto_best_free');

  const [running, setRunning] = useState(false);
  const [stepText, setStepText] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<{
    clip: ExportedClip;
    hasAudio: boolean;
    note?: string;
  } | null>(null);

  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void listImageModels()
      .then((models) => {
        setImageModels(models);
        if (models.some((m) => m.id === 'auto_best_free')) {
          setSelectedImageModel('auto_best_free');
        }
      })
      .catch(() => {});
  }, [listImageModels]);

  useEffect(() => {
    return () => {
      images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
    // Cleanup only on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasImages = images.length > 0;
  const hasAudio = Boolean(audioFile);
  const hasPrompt = prompt.trim().length >= 3;

  const detectedMode: 'none' | 'images' | 'audio' | 'prompt' | 'images_audio' =
    hasImages && hasAudio
      ? 'images_audio'
      : hasImages
      ? 'images'
      : hasAudio
      ? 'audio'
      : hasPrompt
      ? 'prompt'
      : 'none';

  const modeSummary =
    detectedMode === 'images'
      ? `Images only (${images.length}) → AI writes the story, generates ${voice} voiceover, adds captions & motion, and exports MP4`
      : detectedMode === 'audio'
      ? `Audio only (${audioDuration ? `${audioDuration}s` : 'ready'}) → AI transcribes your audio, creates matching 2D scenes, syncs timing, and exports MP4`
      : detectedMode === 'prompt'
      ? `Prompt only → AI writes the script, creates 2D scenes, generates ${voice} voiceover, and exports MP4`
      : detectedMode === 'images_audio'
      ? `Images + Audio → AI writes matching captions for your images, syncs them to your audio, and exports MP4`
      : 'Add any one input below — images, an audio file, or a prompt — and click Auto-Create Video.';

  const handleAddImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = Math.max(0, 12 - images.length);
    if (remaining === 0) {
      toast('Maximum 12 images per auto video.', 'info');
      return;
    }
    const picked = Array.from(fileList)
      .filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name) || f.type.startsWith('image/'))
      .slice(0, remaining);

    if (picked.length === 0) {
      toast('Choose PNG, JPG, or WebP images.', 'error');
      return;
    }

    const added: UploadedImageItem[] = [];
    for (let i = 0; i < picked.length; i++) {
      const file = picked[i];
      const dataUrl = await readFileAsDataUrl(file);
      added.push({
        id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        dataUrl,
      });
    }
    setImages((prev) => [...prev, ...added]);
    setErrorMsg(null);
    if (imgInputRef.current) imgInputRef.current.value = '';
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const item = prev.find((x) => x.id === id);
      if (item) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((x) => x.id !== id);
    });
  };

  const handleSetAudio = (file: File | undefined) => {
    if (!file) return;
    if (!/\.(mp3|wav|m4a|ogg|webm|aac)$/i.test(file.name) && !file.type.startsWith('audio/')) {
      toast('Select an MP3, WAV, M4A, OGG, WebM, or AAC audio file.', 'error');
      return;
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const url = URL.createObjectURL(file);
    setAudioFile(file);
    setAudioUrl(url);
    setAudioDuration(null);
    setErrorMsg(null);

    const probe = new Audio();
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setAudioDuration(Math.round(probe.duration * 10) / 10);
      }
    };
    probe.src = url;
    if (audioInputRef.current) audioInputRef.current.value = '';
  };

  const clearAudio = () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioFile(null);
    setAudioUrl(null);
    setAudioDuration(null);
  };

  const handleAutoCreate = async () => {
    if (detectedMode === 'none') {
      toast('Add images, an audio file, or a story prompt first.', 'error');
      return;
    }

    setRunning(true);
    setWarnings([]);
    setErrorMsg(null);

    try {
      setStepText(
        detectedMode === 'images'
          ? 'Step 1 of 3 — Analyzing your images and writing the story script...'
          : detectedMode === 'audio'
          ? 'Step 1 of 3 — Transcribing your audio and designing matching 2D scenes...'
          : detectedMode === 'images_audio'
          ? 'Step 1 of 3 — Analyzing your images and matching captions...'
          : 'Step 1 of 3 — Writing your story script and creating 2D scenes...'
      );

      const planForm = new FormData();
      if (prompt.trim()) planForm.append('prompt', prompt.trim());
      images.forEach((img) => planForm.append('images', img.file, img.file.name));
      if (audioFile) planForm.append('audio', audioFile, audioFile.name);
      planForm.append(
        'metadata',
        JSON.stringify({
          language,
          artStyle,
          targetDurationSec: targetDuration,
          voice,
          voiceStyle,
          voiceEnabled: detectedMode === 'images' || detectedMode === 'prompt',
          aspectRatio,
          imageModelId: selectedImageModel,
        })
      );

      const planned = await autoPlanStory(planForm);
      if (!planned?.story || !Array.isArray(planned.story.scenes) || planned.story.scenes.length === 0) {
        throw new Error('Could not generate story scenes from that input. Please retry.');
      }
      const collectedWarnings = [...(planned.imageWarnings ?? [])];
      if (collectedWarnings.length > 0) setWarnings(collectedWarnings);

      setStepText('Step 2 of 3 — Rendering crisp scene frames & captions...');

      // Attach uploaded user images for image-based modes
      const scenesWithArt = planned.story.scenes.map((sc, idx) => {
        if ((planned.mode === 'images' || planned.mode === 'images_audio') && images[idx]) {
          return { ...sc, customImageDataUrl: images[idx].dataUrl };
        }
        return sc;
      });

      const renderedFrames = await Promise.all(
        scenesWithArt.map(async (sc) => ({
          ...sc,
          frameDataUrl: await renderStorySceneToDataUrl(sc, artStyle, aspectRatio),
        }))
      );

      try {
        if (audioFile && (planned.mode === 'audio' || planned.mode === 'images_audio')) {
          setStepText('Step 3 of 3 — Syncing scenes to your audio and exporting MP4...');
          const renderForm = new FormData();
          const slideMeta = renderedFrames.map((sc) => ({
            caption: sc.caption,
            cameraMotion: sc.cameraMotion,
            durationSec: Math.max(1.5, Math.min(60, Number(sc.durationSec) || 5)),
          }));
          renderedFrames.forEach((sc, idx) => {
            renderForm.append('images', dataUrlToBlob(sc.frameDataUrl), `scene_${idx + 1}.png`);
          });
          renderForm.append('audio', audioFile, audioFile.name);
          renderForm.append(
            'metadata',
            JSON.stringify({
              title: planned.story.title,
              aspectRatio,
              fitMode: 'cover',
              syncToAudio: true,
              slides: slideMeta,
            })
          );
          await renderCustomStory(renderForm);
        } else {
          setStepText(`Step 3 of 3 — Generating ${voice} voice narration and exporting MP4...`);
          const res = await renderStory(planned.story.id, {
            voice,
            voiceStyle,
            voiceEnabled: true,
            aspectRatio,
            language,
            scenes: renderedFrames,
          });
          if ((res?.voiceWarnings?.length ?? 0) > 0) {
            collectedWarnings.push(...res.voiceWarnings);
            setWarnings(collectedWarnings);
          }
        }
        navigate('/exports');
      } catch (renderErr) {
        const msg = renderErr instanceof Error ? renderErr.message : 'Video export failed.';
        const shouldFallback = /502|503|504|ffmpeg|timeout|timed out|unavailable|memory|failed to fetch/i.test(msg);
        if (shouldFallback && renderedFrames.length > 0) {
          toast('Cloud render hit server limit (502/503) — rendering directly in your browser...', 'info');
          const out = await renderStoryInBrowser({
            title: planned.story.title || 'story-video',
            aspectRatio,
            scenes: renderedFrames,
            customAudioFile: audioFile,
            voice,
            voiceStyle,
            voiceEnabled: !audioFile,
            language,
            onProgress: (label) => setStepText(label),
          });
          const blobUrl = URL.createObjectURL(out.blob);
          const clip: ExportedClip = {
            id: `local_${Date.now()}`,
            title: planned.story.title || 'Story Video',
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
              ? 'Rendered right in your browser with audio — play below or click Download.'
              : 'Rendered right in your browser (no audio track) — play below or click Download.',
          });
          toast(
            out.hasAudio
              ? `${out.filename} is ready to play below!`
              : `${out.filename} is ready (no audio track).`,
            out.hasAudio ? 'success' : 'info'
          );
          return;
        }
        throw renderErr;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Automatic video creation failed.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setRunning(false);
      setStepText(null);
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
      <div className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-display)] font-semibold text-[18px] text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#8B5CF6]" />
              Auto-Create 2D Video from Any Single Input
            </h2>
            <p className="text-[13px] text-slate-400 mt-1">
              Give only <span className="text-slate-200 font-medium">images</span>, only{' '}
              <span className="text-slate-200 font-medium">audio</span>, or only a{' '}
              <span className="text-slate-200 font-medium">prompt</span> — the studio automatically
              builds the missing parts and exports a finished MP4.
            </p>
          </div>
          <div className="text-[12px] text-slate-400 num-tab whitespace-nowrap shrink-0">
            Images · Audio · Prompt
          </div>
        </div>

        {/* 3 Clear Automatic Input Channels */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Channel 1: Images */}
          <div className="rounded-2xl border border-dashed border-white/[0.15] bg-[#0B0D13]/70 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13.5px] font-medium text-white">
                <ImagePlus className="w-4 h-4 text-[#8B5CF6]" />
                Images Only (or add audio)
              </div>
              {images.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    images.forEach((x) => URL.revokeObjectURL(x.previewUrl));
                    setImages([]);
                  }}
                  className="text-[11.5px] text-slate-400 hover:text-red-300"
                >
                  Clear
                </button>
              )}
            </div>
            <p className="text-[12px] text-slate-400 leading-relaxed">
              Upload 1–12 images. AI reads them, writes a connected story script, adds spoken voiceover, and renders the video.
            </p>
            <label className="mt-auto px-4 py-2 rounded-xl bg-[#8B5CF6]/20 hover:bg-[#8B5CF6]/30 border border-[#8B5CF6]/40 text-purple-100 text-[12.5px] font-medium cursor-pointer text-center whitespace-nowrap">
              {images.length > 0 ? `Add More Images (${images.length}/12)` : 'Upload Images'}
              <input
                ref={imgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => void handleAddImages(e.target.files)}
              />
            </label>
          </div>

          {/* Channel 2: Audio */}
          <div className="rounded-2xl border border-dashed border-white/[0.15] bg-[#0B0D13]/70 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13.5px] font-medium text-white">
                <Music className="w-4 h-4 text-blue-400" />
                Audio Only (voice or music)
              </div>
              {audioFile && (
                <button
                  type="button"
                  onClick={clearAudio}
                  className="text-[11.5px] text-slate-400 hover:text-red-300 flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Remove
                </button>
              )}
            </div>
            <p className="text-[12px] text-slate-400 leading-relaxed">
              {audioFile
                ? `${audioFile.name}${audioDuration ? ` · ${audioDuration}s` : ''}`
                : 'Upload MP3, WAV, M4A, OGG, or WebM. AI transcribes it, creates matching 2D scenes, syncs timing, and exports MP4.'}
            </p>
            {audioUrl && <audio src={audioUrl} controls className="w-full h-8" />}
            <label className="mt-auto px-4 py-2 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/40 text-blue-100 text-[12.5px] font-medium cursor-pointer text-center whitespace-nowrap">
              {audioFile ? 'Replace Audio' : 'Upload Audio'}
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                className="hidden"
                onChange={(e) => handleSetAudio(e.target.files?.[0])}
              />
            </label>
          </div>

          {/* Channel 3: Prompt */}
          <div className="rounded-2xl border border-dashed border-white/[0.15] bg-[#0B0D13]/70 p-4 flex flex-col gap-2.5">
            <div className="flex items-center gap-2 text-[13.5px] font-medium text-white">
              <Wand2 className="w-4 h-4 text-emerald-400" />
              Prompt Only (or optional hint)
            </div>
            <textarea
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              rows={4}
              placeholder="Write your story idea (e.g. Ek gamer ko raat ko purana arcade cabinet milta hai...)"
              className="flex-1 w-full rounded-xl bg-[#07090F] border border-white/[0.1] focus:border-[#8B5CF6]/60 focus:outline-none px-3 py-2 text-[12.5px] text-slate-100 placeholder:text-slate-500 resize-none"
            />
          </div>
        </div>

        {/* Uploaded Images Thumbnail Strip */}
        {images.length > 0 && (
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            {images.map((img, idx) => (
              <div key={img.id} className="relative shrink-0 group">
                <img
                  src={img.previewUrl}
                  alt={`Uploaded frame ${idx + 1}`}
                  className="w-20 h-28 object-cover rounded-xl border border-white/10"
                />
                <span className="absolute bottom-1 left-1 text-[10px] font-semibold bg-black/75 text-white px-1.5 py-0.5 rounded num-tab">
                  #{idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeImage(img.id)}
                  className="absolute top-1 right-1 p-1 rounded-md bg-black/75 text-slate-200 hover:text-red-300"
                  aria-label="Remove image"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Settings Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="space-y-1 text-[12px] text-slate-400">
            <span>Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageOption)}
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
            >
              <option value="hinglish">Hinglish (Hindi + English)</option>
              <option value="hindi">Hindi</option>
              <option value="english">English</option>
            </select>
          </label>

          <label className="space-y-1 text-[12px] text-slate-400">
            <span>2D Art Style</span>
            <select
              value={artStyle}
              onChange={(e) => setArtStyle(e.target.value as StoryArtStyle)}
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
            >
              {ART_STYLES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[12px] text-slate-400">
            <span>Aspect Ratio</span>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as '9:16' | '16:9')}
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
            >
              <option value="9:16">9:16 Vertical (Shorts / Reels)</option>
              <option value="16:9">16:9 Landscape (YouTube)</option>
            </select>
          </label>

          {detectedMode !== 'audio' && detectedMode !== 'images_audio' && (
            <>
              <label className="space-y-1 text-[12px] text-slate-400">
                <span>Free Voiceover ({VOICES.length} Voices)</span>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value as StoryProject['voice'])}
                  className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
                >
                  <optgroup label="Kokoro-82M (Open-Source · Free)">
                    {VOICES.filter((v) => v.group === 'Kokoro-82M (Open-Source)').map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Free Neural (Hindi / Hinglish / EN)">
                    {VOICES.filter((v) => v.group === 'Free Neural (HI / EN)').map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>

              <label className="space-y-1 text-[12px] text-slate-400">
                <span>Voice Tone</span>
                <select
                  value={voiceStyle}
                  onChange={(e) => setVoiceStyle(e.target.value as StoryVoiceStyle)}
                  className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
                >
                  {VOICE_STYLES.map((vs) => (
                    <option key={vs.value} value={vs.value}>
                      {vs.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          {detectedMode === 'prompt' && (
            <label className="space-y-1 text-[12px] text-slate-400">
              <span>Target Duration</span>
              <select
                value={targetDuration}
                onChange={(e) => setTargetDuration(Number(e.target.value))}
                className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
              >
                <option value={15}>15 seconds (3 scenes)</option>
                <option value={30}>30 seconds (4 scenes)</option>
                <option value={45}>45 seconds (5 scenes)</option>
                <option value={60}>60 seconds (6 scenes)</option>
              </select>
            </label>
          )}

          {(detectedMode === 'audio' || detectedMode === 'prompt') && (
            <label className="space-y-1 text-[12px] text-slate-400">
              <span>Scene Image Generator</span>
              <select
                value={selectedImageModel}
                onChange={(e) => setSelectedImageModel(e.target.value)}
                className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
              >
                {imageModels.length === 0 ? (
                  <option value="auto_best_free">Auto Best AI Art (FLUX.1-Krea-dev Cascade — Recommended)</option>
                ) : (
                  imageModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} [{m.configured ? 'Ready' : `Needs ${m.requiresEnv}`}]
                    </option>
                  ))
                )}
              </select>
            </label>
          )}
        </div>

        {(detectedMode === 'audio' || detectedMode === 'prompt') &&
          imageModels.length > 0 &&
          !imageModels.some((m) => m.id === 'hf_flux_schnell' && m.configured) && (
            <div className="rounded-xl border border-blue-500/20 bg-blue-500/[0.06] px-3.5 py-2.5 text-[12px] text-slate-300 leading-relaxed">
              Tip: <span className="text-white font-medium">Auto Best AI Art</span> automatically uses{' '}
              <span className="text-purple-200 font-medium">Gemini 2D Vector AI</span> when public ZeroGPU servers are busy.
              To unlock <span className="text-white font-medium">FLUX.1 Schnell / Z-Image-Turbo HD art</span> for every scene, add a free{' '}
              <code className="font-mono text-purple-300">HF_TOKEN</code> in Settings &gt; Secrets.
            </div>
          )}

        {/* Live Detected Pipeline Summary + Primary CTA */}
        <div className="border-t border-white/[0.08] pt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-[13px] text-slate-300 flex items-start gap-2 max-w-2xl">
            <Mic className="w-4 h-4 text-[#8B5CF6] shrink-0 mt-0.5" />
            <span>{stepText || modeSummary}</span>
          </div>

          <button
            type="button"
            disabled={running || detectedMode === 'none'}
            onClick={() => void handleAutoCreate()}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-45 text-white text-[13.5px] font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
            {running ? 'Building Video...' : 'Auto-Create Video'}
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-[12.5px] text-red-200">
            {errorMsg}
          </div>
        )}

        {warnings.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-[12.5px] text-amber-200 space-y-1">
            {warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
