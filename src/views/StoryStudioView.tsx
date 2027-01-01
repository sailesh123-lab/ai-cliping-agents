import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clapperboard,
  Copy,
  Film,
  ImagePlus,
  Loader2,
  Mic,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  UploadCloud,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { AutoVideoCreator } from '../components/AutoVideoCreator';
import { CustomMediaStoryBuilder } from '../components/CustomMediaStoryBuilder';
import { HuggingFaceImageLab } from '../components/HuggingFaceImageLab';
import { RenderedVideoPreviewCard } from '../components/RenderedVideoPreviewCard';
import { STORY_VOICE_OPTIONS, STORY_VOICE_STYLE_OPTIONS } from '../constants/voices';
import { useStudio } from '../context/StudioContext';
import { renderStoryInBrowser } from '../utils/browserVideoRender';
import { drawStoryScene, renderStorySceneToDataUrl } from '../utils/storyCanvas';
import type {
  ExportedClip,
  FreeImageModelInfo,
  LanguageOption,
  StoryArtStyle,
  StoryCameraMotion,
  StoryCharacterPose,
  StoryProject,
  StoryScene,
  StoryVoiceStyle,
} from '../types';

const EXAMPLE_PROMPTS = [
  {
    label: 'GTA 6 Heist Twist (Hinglish)',
    prompt: 'Ek gamer ko GTA 6 ki secret mission mein apna hi purana friend rival bank robber mil jata hai aur aakhir mein twist aa jata hai.',
    language: 'hinglish' as LanguageOption,
    artStyle: 'cinematic_photo' as StoryArtStyle,
    voiceStyle: 'energetic' as StoryVoiceStyle,
  },
  {
    label: 'Midnight Arcade Mystery (English)',
    prompt: 'A teenager stays past midnight in an empty arcade, beats a cursed high score, and realizes the cabinet is showing tomorrow morning outside.',
    language: 'english' as LanguageOption,
    artStyle: 'mystery_dark' as StoryArtStyle,
    voiceStyle: 'suspense' as StoryVoiceStyle,
  },
  {
    label: 'Funny Streamer Fail (Hindi)',
    prompt: 'Ek Hindi gamer apna pehla live stream karta hai, confident hokar bolta hai no damage challenge, aur 5 second baad apni hi gadi se takra jata hai.',
    language: 'hindi' as LanguageOption,
    artStyle: 'anime_sunset' as StoryArtStyle,
    voiceStyle: 'funny' as StoryVoiceStyle,
  },
];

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

const BACKGROUNDS: Array<{ value: StoryScene['backgroundType']; label: string }> = [
  { value: 'city', label: 'Neon City' },
  { value: 'rooftop', label: 'Rooftop' },
  { value: 'highway', label: 'Highway' },
  { value: 'arcade', label: 'Arcade' },
  { value: 'room', label: 'Gaming Room' },
  { value: 'forest', label: 'Forest' },
];

const POSES: Array<{ value: StoryCharacterPose; label: string }> = [
  { value: 'talking', label: 'Talking' },
  { value: 'surprised', label: 'Surprised' },
  { value: 'running', label: 'Running' },
  { value: 'celebrating', label: 'Celebrating' },
  { value: 'sneaking', label: 'Sneaking' },
  { value: 'standing', label: 'Standing' },
];

const MOTIONS: Array<{ value: StoryCameraMotion; label: string }> = [
  { value: 'zoom_in', label: 'Zoom In' },
  { value: 'zoom_out', label: 'Zoom Out' },
  { value: 'pan_left', label: 'Pan Left' },
  { value: 'pan_right', label: 'Pan Right' },
];

function SceneCanvasPreview({
  scene,
  artStyle,
  aspectRatio,
}: {
  scene: StoryScene;
  artStyle: StoryArtStyle;
  aspectRatio: '9:16' | '16:9';
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const w = aspectRatio === '9:16' ? 360 : 480;
  const h = aspectRatio === '9:16' ? 640 : 270;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    if (scene.customImageDataUrl) {
      const img = new Image();
      img.onload = () => {
        if (!cancelled) drawStoryScene(ctx, w, h, scene, artStyle, img);
      };
      img.onerror = () => {
        if (!cancelled) drawStoryScene(ctx, w, h, scene, artStyle, null);
      };
      img.src = scene.customImageDataUrl;
    } else {
      drawStoryScene(ctx, w, h, scene, artStyle, null);
    }
    return () => {
      cancelled = true;
    };
  }, [scene, artStyle, w, h]);

  return (
    <canvas
      ref={canvasRef}
      width={w}
      height={h}
      className={`rounded-xl border border-white/10 bg-[#05060A] mx-auto block ${
        aspectRatio === '9:16' ? 'w-[180px] h-[320px]' : 'w-full max-w-[320px] h-auto'
      }`}
    />
  );
}

export function StoryStudioView() {
  const {
    state,
    generateStory,
    previewStoryVoice,
    updateStory,
    renderStory,
    listImageModels,
    generateSceneImage,
    deleteStory,
    addLocalExport,
    toast,
  } = useStudio();
  const navigate = useNavigate();

  const stories = (state?.stories ?? []).filter((s): s is StoryProject =>
    Boolean(s && Array.isArray(s.scenes))
  );
  const [mode, setMode] = useState<'auto' | 'ai' | 'hf_lab' | 'custom'>('auto');
  const [selectedId, setSelectedId] = useState<string | null>(stories[0]?.id ?? null);

  // Generator controls
  const [prompt, setPrompt] = useState('');
  const [language, setLanguage] = useState<LanguageOption>('hinglish');
  const [artStyle, setArtStyle] = useState<StoryArtStyle>('cinematic_photo');
  const [targetDuration, setTargetDuration] = useState(30);
  const [voice, setVoice] = useState<StoryProject['voice']>('en-US-AndrewMultilingualNeural');
  const [voiceStyle, setVoiceStyle] = useState<StoryVoiceStyle>('energetic');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderWarning, setRenderWarning] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<{
    clip: ExportedClip;
    hasAudio: boolean;
    note?: string;
  } | null>(null);

  // Voice preview playback state
  const [previewingKey, setPreviewingKey] = useState<string | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Draft editing state for the active story
  const activeStory = stories.find((s) => s.id === selectedId) ?? stories[0] ?? null;
  const [draftTitle, setDraftTitle] = useState('');
  const [draftScenes, setDraftScenes] = useState<StoryScene[]>([]);
  const [draftArtStyle, setDraftArtStyle] = useState<StoryArtStyle>('cinematic_photo');
  const [draftLanguage, setDraftLanguage] = useState<LanguageOption>('hinglish');
  const [draftVoice, setDraftVoice] = useState<StoryProject['voice']>('en-US-AndrewMultilingualNeural');
  const [draftVoiceStyle, setDraftVoiceStyle] = useState<StoryVoiceStyle>('energetic');
  const [draftVoiceEnabled, setDraftVoiceEnabled] = useState(true);
  const [draftAspect, setDraftAspect] = useState<'9:16' | '16:9'>('9:16');

  // AI image generation model state (defaults to Pollinations AI FLUX)
  const [imageModels, setImageModels] = useState<FreeImageModelInfo[]>([]);
  const [selectedImageModel, setSelectedImageModel] = useState<string>('auto_best_free');
  const [autoGenerateImages, setAutoGenerateImages] = useState(true);
  const [generatingImgKey, setGeneratingImgKey] = useState<string | null>(null);
  const [generatingAllImgs, setGeneratingAllImgs] = useState(false);

  useEffect(() => {
    void listImageModels()
      .then((models) => {
        setImageModels(models);
        if (models.some((m) => m.id === 'auto_best_free')) {
          setSelectedImageModel('auto_best_free');
        } else if (models.some((m) => m.id === 'pollinations_flux')) {
          setSelectedImageModel('pollinations_flux');
        }
      })
      .catch(() => {});
  }, [listImageModels]);

  const activeImageModel = imageModels.find((m) => m.id === selectedImageModel);

  const handleGenerateSceneArt = async (idx: number) => {
    const scene = draftScenes[idx];
    if (!scene) return;
    if (selectedImageModel === 'builtin_canvas') {
      updateSceneField(idx, 'customImageDataUrl', undefined);
      toast(`Scene ${scene.sceneNumber} set to Built-in 2D Cartoon Canvas.`, 'info');
      return;
    }
    const promptText = (scene.visualDescription || scene.caption || scene.narration || '').trim();
    if (promptText.length < 3) {
      toast('Add a visual description or caption for this scene first.', 'error');
      return;
    }
    setGeneratingImgKey(scene.id);
    try {
      const res = await generateSceneImage({
        modelId: selectedImageModel,
        prompt: promptText,
        artStyle: draftArtStyle,
        aspectRatio: draftAspect,
      });
      if (res.ok && res.dataUrl) {
        updateSceneField(idx, 'customImageDataUrl', res.dataUrl);
        toast(`Scene ${scene.sceneNumber}: ${res.message}`, 'success');
      } else {
        toast(res.message, res.queued ? 'info' : 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Image generation failed.', 'error');
    } finally {
      setGeneratingImgKey(null);
    }
  };

  const handleGenerateAllArt = async () => {
    if (selectedImageModel === 'builtin_canvas') {
      setDraftScenes((prev) => prev.map((s) => ({ ...s, customImageDataUrl: undefined })));
      toast('All scenes updated to Built-in 2D Cartoon Canvas.', 'info');
      return;
    }
    setGeneratingAllImgs(true);
    let okCount = 0;
    let activeModel = selectedImageModel;
    try {
      for (let i = 0; i < draftScenes.length; i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, 2200));
        const scene = draftScenes[i];
        const promptText = (scene.visualDescription || scene.caption || scene.narration || '').trim();
        if (promptText.length < 3) continue;
        setGeneratingImgKey(scene.id);
        let res = await generateSceneImage({
          modelId: activeModel,
          prompt: promptText,
          artStyle: draftArtStyle,
          aspectRatio: draftAspect,
        });
        if (!res.ok && activeModel !== 'auto_best_free') {
          toast(
            `${activeModel} was busy — switching remaining scenes to Real Photo / FLUX Auto Cascade.`,
            'info'
          );
          activeModel = 'auto_best_free';
          res = await generateSceneImage({
            modelId: activeModel,
            prompt: promptText,
            artStyle: draftArtStyle,
            aspectRatio: draftAspect,
          });
        }
        if (res.ok && res.dataUrl) {
          okCount++;
          updateSceneField(i, 'customImageDataUrl', res.dataUrl);
        } else {
          toast(`Scene ${scene.sceneNumber}: ${res.message}`, res.queued ? 'info' : 'error');
        }
      }
      if (okCount > 0) {
        toast(`Generated custom AI artwork for ${okCount} scene(s).`, 'success');
      }
    } finally {
      setGeneratingImgKey(null);
      setGeneratingAllImgs(false);
    }
  };

  useEffect(() => {
    if (!activeStory) return;
    setSelectedId(activeStory.id);
    setDraftTitle(activeStory.title || 'Untitled Story');
    setDraftScenes(Array.isArray(activeStory.scenes) ? activeStory.scenes : []);
    setDraftArtStyle(activeStory.artStyle);
    setDraftLanguage(activeStory.language);
    setDraftVoice(activeStory.voice);
    setDraftVoiceStyle(activeStory.voiceStyle ?? 'energetic');
    setDraftVoiceEnabled(activeStory.voiceEnabled !== false);
    setDraftAspect(activeStory.aspectRatio);
  }, [activeStory]);

  useEffect(() => {
    return () => {
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
    };
  }, [previewAudioUrl]);

  const totalDraftSec = draftScenes.reduce((acc, s) => acc + (Number(s.durationSec) || 0), 0);

  const playVoiceSample = async (
    key: string,
    text: string,
    useVoice: StoryProject['voice'],
    useStyle: StoryVoiceStyle,
    useLang: LanguageOption
  ) => {
    setPreviewingKey(key);
    try {
      const res = await previewStoryVoice({
        text:
          text.trim() ||
          (useLang === 'english'
            ? 'You will not believe what happened next in this game.'
            : 'Bhai, iske baad jo hua na, kisi ne expect nahi kiya tha!'),
        voice: useVoice,
        voiceStyle: useStyle,
        language: useLang,
      });
      const bytes = Uint8Array.from(atob(res.audioBase64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: res.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
      setPreviewAudioUrl(url);
      window.setTimeout(() => {
        if (audioRef.current) {
          audioRef.current.currentTime = 0;
          audioRef.current.load();
          void audioRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Voice preview failed.', 'error');
    } finally {
      setPreviewingKey(null);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length < 5) {
      toast('Enter a short story idea (at least 5 characters).', 'error');
      return;
    }
    setGenerating(true);
    setRenderWarning(null);
    try {
      const created = await generateStory({
        prompt: prompt.trim(),
        language,
        artStyle,
        targetDurationSec: targetDuration,
        voice,
        voiceStyle,
        voiceEnabled,
        aspectRatio,
        imageModelId: selectedImageModel,
        autoGenerateImages,
      });
      if (!created?.id || !Array.isArray(created.scenes)) {
        throw new Error('Could not load generated story scenes. Please try again.');
      }
      setSelectedId(created.id);
      if (created.imageWarnings && created.imageWarnings.length > 0) {
        setRenderWarning(created.imageWarnings[0]);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to generate storyboard.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const updateSceneField = <K extends keyof StoryScene>(
    idx: number,
    key: K,
    value: StoryScene[K]
  ) => {
    setDraftScenes((prev) => prev.map((s, i) => (i === idx ? { ...s, [key]: value } : s)));
  };

  const handleCustomArt = (idx: number, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Choose a PNG, JPG, or WebP image file.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSceneField(idx, 'customImageDataUrl', reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!activeStory) return;
    setSaving(true);
    try {
      await updateStory(activeStory.id, {
        title: draftTitle,
        language: draftLanguage,
        artStyle: draftArtStyle,
        voice: draftVoice,
        voiceStyle: draftVoiceStyle,
        voiceEnabled: draftVoiceEnabled,
        aspectRatio: draftAspect,
        scenes: draftScenes,
      });
      toast('Story edits saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save story.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRender = async () => {
    if (!activeStory || draftScenes.length === 0) return;
    setRendering(true);
    setRenderWarning(null);
    try {
      await updateStory(activeStory.id, {
        title: draftTitle,
        language: draftLanguage,
        artStyle: draftArtStyle,
        voice: draftVoice,
        voiceStyle: draftVoiceStyle,
        voiceEnabled: draftVoiceEnabled,
        aspectRatio: draftAspect,
        scenes: draftScenes,
      });

      const renderedScenes = await Promise.all(
        draftScenes.map(async (sc) => ({
          ...sc,
          frameDataUrl: await renderStorySceneToDataUrl(sc, draftArtStyle, draftAspect),
        }))
      );

      const res = await renderStory(activeStory.id, {
        voice: draftVoice,
        voiceStyle: draftVoiceStyle,
        voiceEnabled: draftVoiceEnabled,
        aspectRatio: draftAspect,
        language: draftLanguage,
        scenes: renderedScenes,
      });

      if (res.voiceWarnings.length > 0) {
        setRenderWarning(res.voiceWarnings.join(' · '));
      }
      navigate('/exports');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '2D video render failed.';
      const shouldFallback =
        /503|ffmpeg|timeout|timed out|unavailable|memory|failed to fetch|502|504/i.test(msg);
      if (shouldFallback && draftScenes.length > 0) {
        try {
          toast('Server render unavailable (503) — rendering directly in your browser...', 'info');
          const fallbackScenes = await Promise.all(
            draftScenes.map(async (sc) => ({
              ...sc,
              frameDataUrl: await renderStorySceneToDataUrl(sc, draftArtStyle, draftAspect),
            }))
          );
          const out = await renderStoryInBrowser({
            title: draftTitle || 'story-video',
            aspectRatio: draftAspect,
            scenes: fallbackScenes,
            voice: draftVoice,
            voiceStyle: draftVoiceStyle,
            voiceEnabled: draftVoiceEnabled,
            language: draftLanguage,
            onProgress: (label) => setRenderWarning(label),
          });
          const blobUrl = URL.createObjectURL(out.blob);
          const clip: ExportedClip = {
            id: `local_${Date.now()}`,
            title: draftTitle || 'Story Video',
            filename: out.filename,
            downloadUrl: blobUrl,
            startSec: 0,
            endSec: out.durationSec,
            durationSec: out.durationSec,
            width: out.width,
            height: out.height,
            aspectRatio: draftAspect,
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
          const note = out.hasAudio
            ? `Ready to preview with ${draftVoice} voice — click Download to save.`
            : 'Ready to preview (audio unavailable) — click Download to save.';
          setPreviewResult({ clip, hasAudio: out.hasAudio, note });
          setRenderWarning(note);
          toast(
            out.hasAudio
              ? `${out.filename} is ready! Play it below or download anytime.`
              : `${out.filename} is ready (no audio track).`,
            out.hasAudio ? 'success' : 'info'
          );
          return;
        } catch (fallbackErr) {
          const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : msg;
          setRenderWarning(fbMsg);
          toast(fbMsg, 'error');
          return;
        }
      }
      toast(msg, 'error');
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
      {/* Mode Switcher */}
      <div className="glass-card rounded-2xl p-1.5 inline-flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setMode('auto')}
          className={`px-4 py-2 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
            mode === 'auto'
              ? 'bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] text-white'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Wand2 className="w-4 h-4" />
          Auto Video (Any Input)
        </button>
        <button
          type="button"
          onClick={() => setMode('ai')}
          className={`px-4 py-2 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
            mode === 'ai'
              ? 'bg-[#8B5CF6] text-white'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          AI Story + Voice
        </button>
        <button
          type="button"
          onClick={() => setMode('hf_lab')}
          className={`px-4 py-2 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
            mode === 'hf_lab'
              ? 'bg-gradient-to-r from-[#8B5CF6] to-amber-500 text-white'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Wand2 className="w-4 h-4" />
          Hugging Face Image Studio
        </button>
        <button
          type="button"
          onClick={() => setMode('custom')}
          className={`px-4 py-2 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
            mode === 'custom'
              ? 'bg-[#3B82F6] text-white'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <UploadCloud className="w-4 h-4" />
          My Images &amp; Audio
        </button>
      </div>

      {mode === 'auto' ? (
        <AutoVideoCreator />
      ) : mode === 'hf_lab' ? (
        <HuggingFaceImageLab
          activeStoryTitle={activeStory?.title}
          activeScenes={draftScenes}
          onApplyToScene={(sceneIdx, dataUrl) => {
            updateSceneField(sceneIdx, 'customImageDataUrl', dataUrl);
          }}
        />
      ) : mode === 'custom' ? (
        <CustomMediaStoryBuilder />
      ) : (
        <>
      {/* Hidden shared audio player for instant TTS voice previews */}
      {previewAudioUrl && (
        <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border-[#8B5CF6]/30">
          <div className="flex items-center gap-2.5 text-[13px] text-white font-medium">
            <Volume2 className="w-4 h-4 text-[#8B5CF6]" />
            Narrator Voice Preview
          </div>
          <audio ref={audioRef} src={previewAudioUrl} controls className="h-9 max-w-full flex-1 min-w-[220px]" />
        </div>
      )}

      {/* Generator Panel */}
      <form onSubmit={(e) => void handleGenerate(e)} className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-display)] font-semibold text-[18px] text-white flex items-center gap-2">
              <Clapperboard className="w-5 h-5 text-[#8B5CF6]" />
              Create 2D Animated Story Video (up to 60s)
            </h2>
            <p className="text-[13px] text-slate-400 mt-1">
              Generates a multi-scene 2D cartoon storyboard, spoken narrator voiceover (Hindi, Hinglish, or English),
              camera zoom/pan motion, and exports a real MP4 to Exported Clips.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`px-3.5 py-2 rounded-xl text-[12.5px] font-medium border flex items-center gap-1.5 transition-colors ${
              voiceEnabled
                ? 'bg-[#8B5CF6]/15 border-[#8B5CF6]/40 text-purple-100'
                : 'bg-white/[0.04] border-white/[0.1] text-slate-400'
            }`}
          >
            {voiceEnabled ? <Mic className="w-3.5 h-3.5 text-[#8B5CF6]" /> : <VolumeX className="w-3.5 h-3.5" />}
            {voiceEnabled ? 'Voice Narration On' : 'Voice Narration Off'}
          </button>
        </div>

        <div className="space-y-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Describe your 2D story idea (e.g. GTA 6 funny mission fail, ghost arcade mystery, Hindi moral twist)..."
            className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] focus:border-[#8B5CF6]/60 focus:outline-none px-4 py-3 text-[13.5px] text-slate-100 placeholder:text-slate-500 resize-none"
          />
          <div className="flex flex-wrap gap-2">
            {EXAMPLE_PROMPTS.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setPrompt(ex.prompt);
                  setLanguage(ex.language);
                  setArtStyle(ex.artStyle);
                  setVoiceStyle(ex.voiceStyle);
                }}
                className="text-[12px] px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="space-y-1 text-[12px] text-slate-400">
            <span>Duration (max 1 min)</span>
            <select
              value={targetDuration}
              onChange={(e) => setTargetDuration(Number(e.target.value))}
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
            >
              <option value={15}>15 seconds (3 scenes)</option>
              <option value={30}>30 seconds (4 scenes)</option>
              <option value={45}>45 seconds (5 scenes)</option>
              <option value={60}>60 seconds (6 scenes — max)</option>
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
            <span>Free Voice ({VOICES.length} Voices)</span>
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
            <span>Voice Tone / Delivery</span>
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

          <label className="space-y-1 text-[12px] text-slate-400 sm:col-span-2">
            <span>Scene Artwork Engine</span>
            <select
              value={selectedImageModel}
              onChange={(e) => setSelectedImageModel(e.target.value)}
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
            >
              {imageModels.length === 0 ? (
                <option value="auto_best_free">Auto Best Free (FLUX.1-Krea-dev Cascade)</option>
              ) : (
                imageModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} [{m.configured ? 'Ready' : `Needs ${m.requiresEnv}`}]
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="flex items-center gap-2.5 rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3.5 py-2.5 text-[12.5px] text-slate-200 cursor-pointer self-end">
            <input
              type="checkbox"
              checked={autoGenerateImages}
              onChange={(e) => setAutoGenerateImages(e.target.checked)}
              className="rounded border-white/20 bg-[#121622] text-[#8B5CF6] focus:ring-0"
            />
            <span>Auto-generate AI scene art</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={generating}
            className="px-5 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-[13.5px] font-medium flex items-center gap-2"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {generating
              ? autoGenerateImages
                ? 'Creating Story & Scene Artwork...'
                : 'Generating Storyboard...'
              : 'Generate 2D Storyboard'}
          </button>

          <button
            type="button"
            disabled={previewingKey === 'sample'}
            onClick={() => void playVoiceSample('sample', prompt, voice, voiceStyle, language)}
            className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-50 text-white text-[13px] font-medium flex items-center gap-2"
          >
            {previewingKey === 'sample' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Volume2 className="w-4 h-4 text-blue-400" />
            )}
            Preview Voice ({voice})
          </button>
        </div>
      </form>

      {renderWarning && (
        <div className="glass-card rounded-xl px-4 py-3 border-amber-500/35 text-amber-200 text-[12.5px]">
          Voice note from last render: {renderWarning}
        </div>
      )}

      {/* Workspace Split: Saved Stories + Active Storyboard Editor */}
      {stories.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center text-slate-400 text-[13.5px]">
          No 2D stories yet. Enter an idea above and click <span className="text-white font-medium">Generate 2D Storyboard</span> to build your first voiced 2D video.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[260px_1fr] gap-5 items-start">
          {/* Saved stories sidebar */}
          <aside className="glass-card rounded-2xl p-4 space-y-2">
            <div className="text-[12px] font-semibold uppercase tracking-wider text-slate-400 px-1 pb-1">
              Saved Stories ({stories.length})
            </div>
            {stories.map((st) => (
              <div
                key={st.id}
                onClick={() => setSelectedId(st.id)}
                className={`rounded-xl p-3 cursor-pointer border transition-colors ${
                  activeStory?.id === st.id
                    ? 'bg-[#8B5CF6]/15 border-[#8B5CF6]/40 text-white'
                    : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.06] text-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium text-[13px] leading-snug line-clamp-2">{st.title}</div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteStory(st.id);
                    }}
                    className="text-slate-500 hover:text-red-400 shrink-0"
                    aria-label="Delete story"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-[11.5px] text-slate-400 mt-1.5 num-tab">
                  {st.scenes?.length ?? 0} scenes · {st.aspectRatio} · {st.voice}
                </div>
              </div>
            ))}
          </aside>

          {/* Active storyboard editor */}
          {activeStory && (
            <div className="space-y-4 min-w-0">
              <div className="glass-card rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <input
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="flex-1 min-w-[220px] rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3.5 py-2 text-[15px] font-semibold text-white"
                  />
                  <div className={`text-[13px] font-medium num-tab ${totalDraftSec > 60 ? 'text-amber-300' : 'text-slate-300'}`}>
                    Total: {totalDraftSec}s / 60s max
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <select
                    value={draftArtStyle}
                    onChange={(e) => setDraftArtStyle(e.target.value as StoryArtStyle)}
                    className="rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2.5 py-1.5 text-[12.5px] text-white"
                  >
                    {ART_STYLES.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={draftVoice}
                    onChange={(e) => setDraftVoice(e.target.value as StoryProject['voice'])}
                    className="rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2.5 py-1.5 text-[12.5px] text-white"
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
                  <select
                    value={draftVoiceStyle}
                    onChange={(e) => setDraftVoiceStyle(e.target.value as StoryVoiceStyle)}
                    className="rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2.5 py-1.5 text-[12.5px] text-white"
                  >
                    {VOICE_STYLES.map((vs) => (
                      <option key={vs.value} value={vs.value}>
                        {vs.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={draftAspect}
                    onChange={(e) => setDraftAspect(e.target.value as '9:16' | '16:9')}
                    className="rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2.5 py-1.5 text-[12.5px] text-white"
                  >
                    <option value="9:16">9:16</option>
                    <option value="16:9">16:9</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setDraftVoiceEnabled((v) => !v)}
                    className={`rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium border flex items-center justify-center gap-1.5 ${
                      draftVoiceEnabled
                        ? 'bg-[#8B5CF6]/15 border-[#8B5CF6]/40 text-purple-100'
                        : 'bg-white/[0.04] border-white/[0.1] text-slate-400'
                    }`}
                  >
                    {draftVoiceEnabled ? <Mic className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    {draftVoiceEnabled ? 'Voice On' : 'Muted'}
                  </button>
                </div>

                {/* Free Multi-Model 2D Image Generator Picker */}
                <div className="rounded-xl bg-[#0B0D13]/90 border border-white/[0.08] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[12.5px] font-medium text-white flex items-center gap-1.5">
                      <Wand2 className="w-4 h-4 text-[#8B5CF6]" />
                      Free 2D Image Generator Model
                    </div>
                    {activeImageModel && (
                      <span className="text-[11.5px] text-slate-400">
                        {activeImageModel.costNote} · {activeImageModel.speedNote}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      value={selectedImageModel}
                      onChange={(e) => setSelectedImageModel(e.target.value)}
                      className="flex-1 min-w-[230px] rounded-lg bg-[#121622] border border-white/[0.1] px-3 py-2 text-[12.5px] text-white"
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
                    <button
                      type="button"
                      disabled={generatingAllImgs || Boolean(generatingImgKey)}
                      onClick={() => void handleGenerateAllArt()}
                      className="px-3.5 py-2 rounded-lg bg-[#8B5CF6]/20 hover:bg-[#8B5CF6]/30 border border-[#8B5CF6]/40 disabled:opacity-50 text-purple-100 text-[12.5px] font-medium flex items-center gap-1.5"
                    >
                      {generatingAllImgs ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      {selectedImageModel === 'builtin_canvas'
                        ? 'Reset All to Cartoon'
                        : 'Generate All Scenes'}
                    </button>
                  </div>
                  {activeImageModel && (
                    <p className="text-[11.5px] text-slate-400 leading-relaxed">
                      {activeImageModel.description}
                      {!activeImageModel.configured && activeImageModel.requiresEnv && (
                        <>
                          {' '}Set <code className="font-mono text-purple-300">{activeImageModel.requiresEnv}</code> in
                          Settings &gt; Secrets (or local <code className="font-mono text-purple-300">.env</code>) to enable.
                        </>
                      )}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave()}
                    className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white text-[13px] font-medium flex items-center gap-1.5"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Save Edits
                  </button>
                  <button
                    type="button"
                    disabled={rendering}
                    onClick={() => void handleRender()}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-50 text-white text-[13px] font-semibold flex items-center gap-2"
                  >
                    {rendering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
                    {rendering
                      ? 'Rendering 2D Animation + Voice MP4...'
                      : draftVoiceEnabled
                      ? `Render Animated 2D MP4 (${draftVoice} Voice)`
                      : 'Render Animated 2D MP4 (Silent)'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {draftScenes.map((scene, idx) => (
                  <div key={scene.id} className="glass-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-[13.5px] text-white">
                        Scene {scene.sceneNumber}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={generatingImgKey === scene.id || generatingAllImgs}
                          onClick={() => void handleGenerateSceneArt(idx)}
                          className="px-2.5 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-200 text-[11.5px] font-medium flex items-center gap-1"
                          title="Generate art with selected free image model"
                        >
                          {generatingImgKey === scene.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Wand2 className="w-3 h-3" />
                          )}
                          AI Image
                        </button>
                        <button
                          type="button"
                          disabled={previewingKey === scene.id}
                          onClick={() =>
                            void playVoiceSample(
                              scene.id,
                              scene.narration,
                              draftVoice,
                              draftVoiceStyle,
                              draftLanguage
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#8B5CF6]/15 hover:bg-[#8B5CF6]/25 border border-[#8B5CF6]/30 text-purple-200 text-[11.5px] font-medium flex items-center gap-1"
                        >
                          {previewingKey === scene.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                          Voice
                        </button>
                        <label className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] text-slate-100 text-[11.5px] font-medium cursor-pointer flex items-center gap-1">
                          <ImagePlus className="w-3 h-3" />
                          Upload Image
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleCustomArt(idx, e.target.files?.[0])}
                          />
                        </label>
                        {scene.customImageDataUrl && (
                          <button
                            type="button"
                            onClick={() => updateSceneField(idx, 'customImageDataUrl', undefined)}
                            className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-slate-300 text-[11.5px]"
                            title="Reset to Built-in 2D Cartoon Canvas"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <SceneCanvasPreview scene={scene} artStyle={draftArtStyle} aspectRatio={draftAspect} />

                    <label className="block space-y-1 text-[11.5px] text-slate-400">
                      <span className="flex items-center justify-between gap-2">
                        <span>Image Prompt (for AI Image or external tools)</span>
                        <button
                          type="button"
                          onClick={() => {
                            const txt = (scene.visualDescription || scene.caption || scene.narration || '').trim();
                            if (!txt) return;
                            void navigator.clipboard.writeText(txt);
                            toast(`Copied Scene ${scene.sceneNumber} prompt!`, 'success');
                          }}
                          className="text-blue-300 hover:text-blue-200 flex items-center gap-1 text-[11px]"
                        >
                          <Copy className="w-3 h-3" /> Copy
                        </button>
                      </span>
                      <textarea
                        rows={2}
                        value={scene.visualDescription}
                        onChange={(e) => updateSceneField(idx, 'visualDescription', e.target.value)}
                        placeholder="Describe exact art you want for this scene..."
                        className="w-full rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2.5 py-1.5 text-[12px] text-slate-200 resize-none"
                      />
                    </label>

                    <label className="block space-y-1 text-[11.5px] text-slate-400">
                      <span>Voiceover Narration</span>
                      <textarea
                        rows={2}
                        value={scene.narration}
                        onChange={(e) => updateSceneField(idx, 'narration', e.target.value)}
                        className="w-full rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2.5 py-1.5 text-[12.5px] text-slate-100 resize-none"
                      />
                    </label>

                    <label className="block space-y-1 text-[11.5px] text-slate-400">
                      <span>On-Screen Caption</span>
                      <input
                        value={scene.caption}
                        onChange={(e) => updateSceneField(idx, 'caption', e.target.value)}
                        className="w-full rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2.5 py-1.5 text-[12.5px] text-white"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={scene.backgroundType}
                        onChange={(e) =>
                          updateSceneField(idx, 'backgroundType', e.target.value as StoryScene['backgroundType'])
                        }
                        className="rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2 py-1.5 text-[12px] text-white"
                      >
                        {BACKGROUNDS.map((b) => (
                          <option key={b.value} value={b.value}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={scene.characterPose}
                        onChange={(e) =>
                          updateSceneField(idx, 'characterPose', e.target.value as StoryCharacterPose)
                        }
                        className="rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2 py-1.5 text-[12px] text-white"
                      >
                        {POSES.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={scene.cameraMotion}
                        onChange={(e) =>
                          updateSceneField(idx, 'cameraMotion', e.target.value as StoryCameraMotion)
                        }
                        className="rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2 py-1.5 text-[12px] text-white"
                      >
                        {MOTIONS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={3}
                        max={18}
                        value={scene.durationSec}
                        onChange={(e) =>
                          updateSceneField(idx, 'durationSec', Math.max(3, Math.min(18, Number(e.target.value) || 5)))
                        }
                        className="rounded-lg bg-[#0B0D13] border border-white/[0.1] px-2 py-1.5 text-[12px] text-white num-tab"
                        title="Scene duration (seconds)"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}
