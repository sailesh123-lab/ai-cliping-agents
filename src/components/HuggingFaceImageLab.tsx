import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { FreeImageModelInfo, StoryArtStyle, StoryScene } from '../types';

interface GeneratedHfItem {
  id: string;
  prompt: string;
  modelId: string;
  modelLabel: string;
  artStyle: StoryArtStyle;
  aspectRatio: '9:16' | '16:9';
  dataUrl: string;
  createdAt: string;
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

const STARTER_PROMPTS = [
  {
    label: 'Cyberpunk Gamer Rooftop',
    prompt: 'Young Indian gamer standing on a neon Tokyo-Mumbai cyber rooftop overlooking glowing rain-slicked streets, headphones glowing violet, dramatic anime lighting',
    style: 'comic_neon' as StoryArtStyle,
  },
  {
    label: 'Golden Hour Anime Train',
    prompt: 'Two friends waiting at an empty countryside train station under blazing sunset clouds, cinematic wind, warm golden rim light',
    style: 'anime_sunset' as StoryArtStyle,
  },
  {
    label: 'Cursed Midnight Arcade',
    prompt: 'Vintage glowing arcade cabinet inside a shadowy midnight room, eerie violet CRT glow illuminating a startled teenager',
    style: 'mystery_dark' as StoryArtStyle,
  },
  {
    label: 'Storybook Forest Lantern',
    prompt: 'Small explorer holding a floating warm lantern on a misty moss bridge surrounded by fireflies',
    style: 'watercolor_story' as StoryArtStyle,
  },
];

export function HuggingFaceImageLab({
  activeStoryTitle,
  activeScenes,
  onApplyToScene,
}: {
  activeStoryTitle?: string;
  activeScenes: StoryScene[];
  onApplyToScene: (sceneIndex: number, dataUrl: string) => void;
}) {
  const { listImageModels, generateSceneImage, toast } = useStudio();

  const [hfModels, setHfModels] = useState<FreeImageModelInfo[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string>('hf_space_flux_schnell');
  const [prompt, setPrompt] = useState('');
  const [artStyle, setArtStyle] = useState<StoryArtStyle>('cinematic_photo');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [generating, setGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GeneratedHfItem[]>([]);
  const [appliedMap, setAppliedMap] = useState<Record<string, number>>({});

  useEffect(() => {
    void listImageModels()
      .then((all) => {
        const relevant = all.filter(
          (m) =>
            m.provider.startsWith('Hugging Face') ||
            m.id === 'auto_best_free' ||
            m.id === 'gemini_svg_art'
        );
        setHfModels(relevant);
        const preferred =
          relevant.find((m) => m.id === 'hf_flux_schnell' && m.configured) ??
          relevant.find((m) => m.id === 'auto_best_free') ??
          relevant.find((m) => m.id === 'hf_space_flux_schnell');
        if (preferred) {
          setSelectedModelId(preferred.id);
        } else if (relevant.length > 0) {
          setSelectedModelId(relevant[0].id);
        }
      })
      .catch(() => {});
  }, [listImageModels]);

  const activeModel = hfModels.find((m) => m.id === selectedModelId) ?? hfModels[0];
  const spaceModels = hfModels.filter(
    (m) => m.provider === 'Hugging Face Space' || m.id === 'auto_best_free' || m.id === 'gemini_svg_art'
  );
  const apiModels = hfModels.filter((m) => m.provider === 'Hugging Face API');
  const hfTokenReady = apiModels.some((m) => m.configured);

  const runGeneration = async (customPrompt?: string, customModelId?: string) => {
    const cleanPrompt = (customPrompt ?? prompt).trim();
    const useModelId = customModelId ?? selectedModelId;
    if (cleanPrompt.length < 3) {
      toast('Enter a scene prompt (at least 3 characters).', 'error');
      return;
    }

    setGenerating(true);
    setErrorMessage(null);
    setStatusMessage(`Generating high-res 2D artwork via ${activeModel?.label ?? useModelId}...`);

    try {
      const res = await generateSceneImage({
        modelId: useModelId,
        prompt: cleanPrompt,
        artStyle,
        aspectRatio,
        seed: Math.floor(Math.random() * 999999),
      });

      if (res.ok && res.dataUrl) {
        const usedModel = hfModels.find((m) => m.id === res.modelUsed) ?? activeModel;
        const item: GeneratedHfItem = {
          id: `hf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          prompt: cleanPrompt,
          modelId: res.modelUsed,
          modelLabel: usedModel?.label ?? res.modelUsed,
          artStyle,
          aspectRatio,
          dataUrl: res.dataUrl,
          createdAt: new Date().toLocaleTimeString(),
        };
        setGallery((prev) => [item, ...prev].slice(0, 18));
        setStatusMessage(res.message);
        toast('Generated high-res artwork with Hugging Face.', 'success');
      } else {
        setErrorMessage(res.message);
        setStatusMessage(null);
        toast(res.message, 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Hugging Face image generation failed.';
      setErrorMessage(msg);
      setStatusMessage(null);
      toast(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = (item: GeneratedHfItem, index: number) => {
    const a = document.createElement('a');
    a.href = item.dataUrl;
    a.download = `hf_2d_art_${index + 1}.png`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-display)] font-semibold text-[18px] text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#8B5CF6]" />
              Hugging Face 2D Image Studio
            </h2>
            <p className="text-[13px] text-slate-400 mt-1">
              Generate high-resolution 2D story artwork with flagship open models from Hugging Face
              (FLUX.1 Schnell, Z-Image-Turbo, Qwen-Image 2512, FLUX.1 Merged, SDXL-Lightning) and apply directly to any scene.
            </p>
          </div>
          <div className="text-[12px] text-slate-400 num-tab whitespace-nowrap shrink-0">
            {hfModels.length} HF Models · {aspectRatio === '9:16' ? '768×1344' : '1344×768'}
          </div>
        </div>

        {/* Model Selector Cards Grid */}
        <div className="space-y-3">
          <div className="text-[12px] font-medium text-slate-300 flex items-center justify-between gap-2">
            <span>Select Hugging Face Model</span>
            {activeModel && (
              <span className="text-[11.5px] text-slate-400 num-tab">
                {activeModel.costNote} · {activeModel.speedNote}
              </span>
            )}
          </div>

          {!hfTokenReady && (
            <div className="rounded-xl border border-blue-500/25 bg-blue-500/[0.07] px-4 py-3 text-[12px] text-slate-200 leading-relaxed">
              Shared cloud server IPs often hit <span className="text-white font-medium">HF ZeroGPU daily limits</span>.{' '}
              Add a free <code className="font-mono text-purple-300">HF_TOKEN</code> in{' '}
              <span className="text-white font-medium">Settings &gt; Secrets</span> to unlock instant{' '}
              <span className="text-white font-medium">768×1344 FLUX.1 Schnell / Z-Image-Turbo / Qwen-Image 2512</span>{' '}
              via HF Router API — or pick <span className="text-purple-200 font-medium">Auto Best AI Art</span> /{' '}
              <span className="text-purple-200 font-medium">Gemini AI 2D Scene Illustrator</span> right now with zero wait.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {spaceModels.map((m) => {
              const active = selectedModelId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedModelId(m.id)}
                  className={`text-left rounded-xl p-3.5 border transition-colors ${
                    active
                      ? 'bg-[#8B5CF6]/15 border-[#8B5CF6]/50 text-white'
                      : 'bg-[#0B0D13]/80 hover:bg-white/[0.04] border-white/[0.08] text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold truncate">{m.label.replace(' — Hugging Face ZeroGPU Space', '').replace(' — Hugging Face Space', '')}</span>
                    <span className="text-[11px] text-slate-400 num-tab whitespace-nowrap shrink-0">
                      {m.speedNote}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-slate-400 mt-1 line-clamp-2">{m.description}</div>
                  <div className="text-[11px] text-purple-300/90 mt-1.5">{m.provider}</div>
                </button>
              );
            })}

            {apiModels.map((m) => {
              const active = selectedModelId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedModelId(m.id)}
                  className={`text-left rounded-xl p-3.5 border transition-colors ${
                    active
                      ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-white'
                      : 'bg-[#0B0D13]/80 hover:bg-white/[0.04] border-white/[0.08] text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold truncate">{m.label.replace(' — Hugging Face Router API', '').replace(' — HF Inference', '')}</span>
                    <span className="text-[11px] text-slate-400 num-tab whitespace-nowrap shrink-0">
                      {m.configured ? m.speedNote : 'HF_TOKEN'}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-slate-400 mt-1 line-clamp-2">{m.description}</div>
                  <div className="text-[11px] text-blue-300/90 mt-1.5">
                    {m.configured ? 'HF Inference API (Ready)' : 'HF Inference API (Needs HF_TOKEN)'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Prompt + Style Controls */}
        <div className="space-y-3">
          <textarea
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            rows={3}
            placeholder="Describe the 2D character, setting, lighting, and camera angle you want Hugging Face to generate..."
            className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] focus:border-[#8B5CF6]/60 focus:outline-none px-4 py-3 text-[13.5px] text-slate-100 placeholder:text-slate-500 resize-none"
          />

          <div className="flex flex-wrap gap-2">
            {STARTER_PROMPTS.map((st) => (
              <button
                key={st.label}
                type="button"
                onClick={() => {
                  setPrompt(st.prompt);
                  setArtStyle(st.style);
                }}
                className="text-[12px] px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 whitespace-nowrap shrink-0"
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="space-y-1 text-[12px] text-slate-400">
              <span>2D Art Style Preset</span>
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
              <span>Output Aspect Ratio</span>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as '9:16' | '16:9')}
                className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] px-3 py-2 text-[13px] text-white"
              >
                <option value="9:16">9:16 Vertical (768×1344 Shorts / Reels)</option>
                <option value="16:9">16:9 Landscape (1344×768 YouTube)</option>
              </select>
            </label>

            <div className="flex items-end">
              <button
                type="button"
                disabled={generating || prompt.trim().length < 3}
                onClick={() => void runGeneration()}
                className="w-full px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-45 text-white text-[13.5px] font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                {generating ? 'Generating Artwork...' : 'Generate with Hugging Face'}
              </button>
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-[12.5px] text-emerald-200">
            {statusMessage}
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-[12.5px] text-amber-200 leading-relaxed">
            {errorMessage}
          </div>
        )}
      </div>

      {/* Generated Images Gallery */}
      {gallery.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center text-slate-400 text-[13.5px] space-y-2">
          <ImageIcon className="w-8 h-8 mx-auto text-slate-500" />
          <div>
            Your Hugging Face generated 2D artwork appears here. Generate images above, download them, or apply them directly to any scene in{' '}
            <span className="text-white font-medium">{activeStoryTitle || 'your active 2D story'}</span>.
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-[14px] font-semibold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#8B5CF6]" />
              Generated Hugging Face Artwork ({gallery.length})
            </h3>
            <button
              type="button"
              onClick={() => setGallery([])}
              className="text-[12px] text-slate-400 hover:text-red-300"
            >
              Clear Gallery
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {gallery.map((item, idx) => (
              <div key={item.id} className="glass-card rounded-2xl p-4 space-y-3">
                <div className="rounded-xl overflow-hidden bg-[#05060A] border border-white/[0.08]">
                  <img
                    src={item.dataUrl}
                    alt={item.prompt}
                    className={`w-full object-contain ${
                      item.aspectRatio === '9:16' ? 'max-h-[360px]' : 'max-h-[220px]'
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-400">
                    <span className="truncate font-medium text-slate-200">{item.modelLabel}</span>
                    <span className="num-tab shrink-0">{item.createdAt}</span>
                  </div>
                  <p className="text-[12px] text-slate-400 line-clamp-2">{item.prompt}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void runGeneration(item.prompt, item.modelId)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-slate-200 text-[12px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Variation
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(item, idx)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-slate-200 text-[12px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                  <button
                    type="button"
                    onClick={() => setGallery((prev) => prev.filter((x) => x.id !== item.id))}
                    className="ml-auto p-1.5 rounded-lg text-slate-500 hover:text-red-300"
                    aria-label="Remove artwork"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {activeScenes.length > 0 && (
                  <div className="pt-2 border-t border-white/[0.07] space-y-1.5">
                    <div className="text-[11px] text-slate-400">Apply directly to active story scene:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeScenes.map((sc, sIdx) => {
                        const isApplied = appliedMap[item.id] === sc.sceneNumber;
                        return (
                          <button
                            key={sc.id}
                            type="button"
                            onClick={() => {
                              onApplyToScene(sIdx, item.dataUrl);
                              setAppliedMap((prev) => ({ ...prev, [item.id]: sc.sceneNumber }));
                              toast(`Applied image to Scene ${sc.sceneNumber} of "${activeStoryTitle || 'Story'}"!`, 'success');
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium border flex items-center gap-1 whitespace-nowrap shrink-0 ${
                              isApplied
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                                : 'bg-[#8B5CF6]/15 hover:bg-[#8B5CF6]/25 border-[#8B5CF6]/35 text-purple-100'
                            }`}
                          >
                            {isApplied && <Check className="w-3 h-3" />}
                            Scene {sc.sceneNumber}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
