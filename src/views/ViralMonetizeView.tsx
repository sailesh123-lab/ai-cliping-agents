import { useState } from 'react';
import {
  DollarSign,
  Flame,
  Globe,
  Layers,
  Loader2,
  Lock,
  Rocket,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Video,
  Wand2,
} from 'lucide-react';
import { STORY_VOICE_OPTIONS, STORY_VOICE_STYLE_OPTIONS } from '../constants/voices';
import { useStudio } from '../context/StudioContext';
import type {
  FreeImageModelInfo,
  LanguageOption,
  MonetizationGoal,
  StoryArtStyle,
  StoryVoiceName,
  StoryVoiceStyle,
  ViralBlueprint,
  ViralOptimizationResult,
  ViralPlatformTarget,
} from '../types';

const NICHES = [
  { id: 'mystery_facts', label: 'Mystery, Unsolved & Dark History', icon: '🔍' },
  { id: 'gaming_story', label: 'GTA / Gaming Storytelling & Twists', icon: '🎮' },
  { id: 'finance_hustle', label: 'Personal Finance, Money & Side Hustles', icon: '💵' },
  { id: 'ai_tech', label: 'AI Tools, Tech Hacks & Future Stories', icon: '⚡' },
  { id: 'motivation_mindset', label: 'Psychology, Discipline & Comeback Stories', icon: '🧠' },
  { id: 'horror_suspense', label: 'Late-Night Horror & Thriller Micro-Stories', icon: '🌙' },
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

export function ViralMonetizeView() {
  const { state, generateViralBlueprint, deleteViralBlueprint, optimizeGrowthMetadata, saveMonetizationTracker, listImageModels, toast } =
    useStudio();

  const blueprints = state?.viralBlueprints ?? [];
  const tracker = state?.monetizationTracker ?? {
    ytSubscribers: 0,
    ytWatchHours: 0,
    ytShortsViews90d: 0,
    tiktokFollowers: 0,
    tiktokViews30d: 0,
    primaryNiche: 'AI Storytelling & Gaming',
    affiliateOrProductOffer: '',
  };
  const exportedClips = state?.exportedClips ?? [];

  const [activeTab, setActiveTab] = useState<'blueprint' | 'seo' | 'calculator'>('blueprint');

  // Blueprint Form state
  const [topic, setTopic] = useState('');
  const [selectedNiche, setSelectedNiche] = useState('mystery_facts');
  const [platformTarget, setPlatformTarget] = useState<ViralPlatformTarget>('both_short');
  const [monetizationGoal, setMonetizationGoal] = useState<MonetizationGoal>('adsense_rpm');
  const [language, setLanguage] = useState<LanguageOption>('hinglish');
  const [artStyle, setArtStyle] = useState<StoryArtStyle>('cinematic_photo');
  const [voice, setVoice] = useState<StoryVoiceName>('en-US-AndrewMultilingualNeural');
  const [voiceStyle, setVoiceStyle] = useState<StoryVoiceStyle>('energetic');
  const [imageModels, setImageModels] = useState<FreeImageModelInfo[]>([]);
  const [selectedImageModel, setSelectedImageModel] = useState('auto_best_free');
  const [generatingBp, setGeneratingBp] = useState(false);
  const [activeBlueprintId, setActiveBlueprintId] = useState<string | null>(blueprints[0]?.id ?? null);

  // SEO Optimizer state
  const [seoTitle, setSeoTitle] = useState('');
  const [seoClipId, setSeoClipId] = useState('');
  const [optimizing, setOptimizing] = useState(false);
  const [seoResult, setSeoResult] = useState<ViralOptimizationResult | null>(null);

  // Tracker state
  const [ytSubsInput, setYtSubsInput] = useState(String(tracker.ytSubscribers));
  const [ytHoursInput, setYtHoursInput] = useState(String(tracker.ytWatchHours));
  const [ytShortsViewsInput, setYtShortsViewsInput] = useState(String(tracker.ytShortsViews90d));
  const [tiktokFollowersInput, setTiktokFollowersInput] = useState(String(tracker.tiktokFollowers));
  const [tiktokViewsInput, setTiktokViewsInput] = useState(String(tracker.tiktokViews30d));
  const [savingTracker, setSavingTracker] = useState(false);

  // Load image models on mount
  useState(() => {
    void listImageModels()
      .then((models) => {
        setImageModels(models);
        if (models.some((m) => m.id === 'auto_best_free')) setSelectedImageModel('auto_best_free');
      })
      .catch(() => {});
  });

  const activeBlueprint = blueprints.find((b) => b.id === activeBlueprintId) ?? blueprints[0] ?? null;

  const handleGenerateBlueprint = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingBp(true);
    try {
      const res = await generateViralBlueprint({
        topic: topic.trim(),
        nicheId: selectedNiche,
        platformTarget,
        monetizationGoal,
        language,
        artStyle,
        autoGenerateImages: true,
        imageModelId: selectedImageModel,
        createStoryProject: true,
        voice,
        voiceStyle,
      });
      setActiveBlueprintId(res.blueprint.id);
      toast(`Generated viral video blueprint: ${res.blueprint.title}`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Blueprint generation failed.', 'error');
    } finally {
      setGeneratingBp(false);
    }
  };

  const handleOptimizeSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seoTitle.trim() && !seoClipId) {
      toast('Enter a video title or select an exported clip.', 'error');
      return;
    }
    setOptimizing(true);
    try {
      const res = await optimizeGrowthMetadata({
        titleOrTopic: seoTitle.trim() || 'Untitled Video',
        exportedClipId: seoClipId || undefined,
        language,
        platformTarget,
        monetizationGoal,
      });
      setSeoResult(res);
      toast('Metadata optimized successfully!', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Optimization failed.', 'error');
    } finally {
      setOptimizing(false);
    }
  };

  const handleSaveTracker = async () => {
    setSavingTracker(true);
    try {
      await saveMonetizationTracker({
        ytSubscribers: Number(ytSubsInput) || 0,
        ytWatchHours: Number(ytHoursInput) || 0,
        ytShortsViews90d: Number(ytShortsViewsInput) || 0,
        tiktokFollowers: Number(tiktokFollowersInput) || 0,
        tiktokViews30d: Number(tiktokViewsInput) || 0,
      });
    } finally {
      setSavingTracker(false);
    }
  };

  // Eligibility calculation rules
  const ytPartnerEligible = tracker.ytSubscribers >= 1000 && (tracker.ytWatchHours >= 4000 || tracker.ytShortsViews90d >= 10000000);
  const tiktokRewardsEligible = tracker.tiktokFollowers >= 10000 && tracker.tiktokViews30d >= 100000;

  return (
    <div className="space-y-6">
      {/* Header Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-white flex items-center gap-2.5">
            <Rocket className="w-6 h-6 text-[#8B5CF6]" />
            Viral Growth &amp; Monetization Studio
          </h2>
          <p className="text-[13.5px] text-slate-400 mt-1">
            Build 60s+ TikTok Creator Rewards &amp; YouTube Partner-eligible video blueprints, optimize SEO &amp; retention hooks, and track monetization milestones.
          </p>
        </div>

        <div className="glass-card rounded-xl p-1 inline-flex gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('blueprint')}
            className={`px-4 py-2 rounded-lg text-[13px] font-medium flex items-center gap-2 transition-colors ${
              activeTab === 'blueprint' ? 'bg-[#8B5CF6] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-4 h-4" /> AI Viral Blueprints ({blueprints.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('seo')}
            className={`px-4 py-2 rounded-lg text-[13px] font-medium flex items-center gap-2 transition-colors ${
              activeTab === 'seo' ? 'bg-[#8B5CF6] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <TrendingUp className="w-4 h-4" /> SEO &amp; Hook Optimizer
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calculator')}
            className={`px-4 py-2 rounded-lg text-[13px] font-medium flex items-center gap-2 transition-colors ${
              activeTab === 'calculator' ? 'bg-[#8B5CF6] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <DollarSign className="w-4 h-4" /> Monetization Eligibility &amp; RPM
          </button>
        </div>
      </div>

      {activeTab === 'blueprint' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Generator Form */}
          <form onSubmit={(e) => void handleGenerateBlueprint(e)} className="lg:col-span-5 glass-card rounded-2xl p-6 space-y-4">
            <h3 className="font-[var(--font-display)] font-semibold text-[16px] text-white flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-purple-400" />
              Generate 60s+ Viral Video Blueprint
            </h3>

            <div className="space-y-1.5">
              <label className="text-[12.5px] text-slate-300 font-medium">Select Profitable Niche</label>
              <div className="grid grid-cols-1 gap-2">
                {NICHES.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelectedNiche(n.id)}
                    className={`px-3.5 py-2.5 rounded-xl text-left text-[12.5px] flex items-center gap-2.5 border transition-colors ${
                      selectedNiche === n.id
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/50 text-white font-medium'
                        : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.06] text-slate-300'
                    }`}
                  >
                    <span className="text-base">{n.icon}</span>
                    <span className="truncate">{n.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12.5px] text-slate-300 font-medium">Specific Topic / Hook Idea (Optional)</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., The forbidden library in Antarctica or GTA 6 hidden subway..."
                className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3.5 py-2.5 text-[13px] text-white placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-[12px] text-slate-400">
                <span>Platform Target</span>
                <select
                  value={platformTarget}
                  onChange={(e) => setPlatformTarget(e.target.value as ViralPlatformTarget)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-[12.5px] text-white"
                >
                  <option value="both_short">YouTube Shorts &amp; TikTok (Fast)</option>
                  <option value="tiktok_rewards_60plus">TikTok Creator Rewards (60s+)</option>
                  <option value="youtube_long">YouTube Long-Form (16:9)</option>
                </select>
              </label>

              <label className="space-y-1 text-[12px] text-slate-400">
                <span>Monetization Goal</span>
                <select
                  value={monetizationGoal}
                  onChange={(e) => setMonetizationGoal(e.target.value as MonetizationGoal)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-[12.5px] text-white"
                >
                  <option value="adsense_rpm">YouTube AdSense / Shorts RPM</option>
                  <option value="tiktok_rewards">TikTok Creator Rewards (1m+)</option>
                  <option value="affiliate_product">Affiliate / Digital Product</option>
                  <option value="sponsorship">Brand Sponsorship</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-[12px] text-slate-400">
                <span>Language</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-[12.5px] text-white"
                >
                  <option value="hinglish">Hinglish (Hindi + English)</option>
                  <option value="hindi">Hindi</option>
                  <option value="english">English</option>
                </select>
              </label>

              <label className="space-y-1 text-[12px] text-slate-400">
                <span>Visual Art Style</span>
                <select
                  value={artStyle}
                  onChange={(e) => setArtStyle(e.target.value as StoryArtStyle)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-[12.5px] text-white"
                >
                  {ART_STYLES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-[12px] text-slate-400">
                <span>Free Voice ({STORY_VOICE_OPTIONS.length})</span>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value as StoryVoiceName)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-[12.5px] text-white"
                >
                  <optgroup label="Kokoro-82M (Open-Source · Free)">
                    {STORY_VOICE_OPTIONS.filter((v) => v.group === 'Kokoro-82M (Open-Source)').map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Free Neural (Hindi / Hinglish / EN)">
                    {STORY_VOICE_OPTIONS.filter((v) => v.group === 'Free Neural (HI / EN)').map((v) => (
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
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-[12.5px] text-white"
                >
                  {STORY_VOICE_STYLE_OPTIONS.map((vs) => (
                    <option key={vs.value} value={vs.value}>
                      {vs.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={generatingBp}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-50 text-white text-[13.5px] font-semibold flex items-center justify-center gap-2 shadow-lg shadow-purple-500/20"
            >
              {generatingBp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generatingBp ? 'Synthesizing Viral Blueprint & AI Art...' : 'Generate Viral Blueprint & Story'}
            </button>
          </form>

          {/* Blueprint Detail View */}
          <div className="lg:col-span-7 space-y-4">
            {blueprints.length === 0 ? (
              <div className="glass-card rounded-2xl p-12 text-center text-slate-400 text-[13.5px]">
                No viral blueprints generated yet. Choose a niche and click Generate above!
              </div>
            ) : (
              <>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {blueprints.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => setActiveBlueprintId(bp.id)}
                      className={`px-3.5 py-2 rounded-xl text-[12.5px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                        activeBlueprint?.id === bp.id
                          ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/50 text-white'
                          : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.06] text-slate-400'
                      }`}
                    >
                      {bp.title}
                    </button>
                  ))}
                </div>

                {activeBlueprint && (
                  <div className="glass-card rounded-2xl p-6 space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11.5px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300">
                            {activeBlueprint.nicheLabel}
                          </span>
                          <span className="text-[11.5px] text-slate-400 num-tab">
                            {activeBlueprint.recommendedDurationSec}s · {activeBlueprint.aspectRatio}
                          </span>
                        </div>
                        <h3 className="font-[var(--font-display)] text-xl font-bold text-white mt-1.5">
                          {activeBlueprint.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        {activeBlueprint.linkedStoryId && (
                          <a
                            href="/stories"
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[12px] font-medium flex items-center gap-1.5"
                          >
                            <Video className="w-3.5 h-3.5" /> Open in 2D Story Studio
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void deleteViralBlueprint(activeBlueprint.id)}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-slate-300 hover:text-red-300 text-[12px]"
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    {/* Hook & Retention Strategy */}
                    <div className="space-y-3">
                      <div className="text-[13px] font-semibold text-white flex items-center gap-2">
                        <Flame className="w-4 h-4 text-amber-400" />
                        Irresistible 0-3s Hook Script:
                      </div>
                      <div className="rounded-xl bg-[#08090D] border border-white/[0.1] p-3.5 text-[13.5px] text-slate-100 italic">
                        &ldquo;{activeBlueprint.hookLine}&rdquo;
                      </div>
                    </div>

                    {/* Monetization & Policy Safety */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-2">
                        <div className="text-[12.5px] font-semibold text-purple-300 flex items-center gap-1.5">
                          <DollarSign className="w-4 h-4" /> Monetization Potential
                        </div>
                        <div className="text-[12px] text-slate-300">
                          <strong>Strategy:</strong> {activeBlueprint.monetizationStrategy.primaryMethod}
                        </div>
                        <div className="text-[12px] text-slate-300">
                          <strong>Estimated RPM:</strong> {activeBlueprint.monetizationStrategy.estimatedRpmRange}
                        </div>
                      </div>

                      <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-2">
                        <div className="text-[12.5px] font-semibold text-emerald-300 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4" /> Platform Safety Checklist
                        </div>
                        <ul className="text-[11.5px] text-slate-300 space-y-1 list-disc pl-4">
                          {activeBlueprint.monetizationStrategy.originalityChecklist.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* YouTube & TikTok Export Metadata */}
                    <div className="space-y-3">
                      <div className="text-[13px] font-semibold text-white flex items-center gap-2">
                        <Globe className="w-4 h-4 text-blue-400" />
                        Ready-to-Use Titles, Captions &amp; Tags:
                      </div>

                      <div className="space-y-2 text-[12.5px]">
                        <div className="rounded-xl bg-[#0B0D13] p-3 space-y-1">
                          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                            YouTube Title Options
                          </div>
                          {activeBlueprint.youtubeTitleVariants.map((t, idx) => (
                            <div key={idx} className="text-white font-medium">
                              • {t}
                            </div>
                          ))}
                        </div>

                        <div className="rounded-xl bg-[#0B0D13] p-3 space-y-1">
                          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                            TikTok Search Caption
                          </div>
                          <div className="text-slate-200">{activeBlueprint.tiktokCaption}</div>
                          <div className="text-purple-300 text-[12px] mt-1">
                            {activeBlueprint.tiktokHashtags.join(' ')}
                          </div>
                        </div>

                        <div className="rounded-xl bg-[#0B0D13] p-3 space-y-1">
                          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                            Pinned Comment CTA (Affiliate / Engagement)
                          </div>
                          <div className="text-amber-200">{activeBlueprint.pinnedCommentCta}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {activeTab === 'seo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={(e) => void handleOptimizeSeo(e)} className="lg:col-span-5 glass-card rounded-2xl p-6 space-y-4">
            <h3 className="font-[var(--font-display)] font-semibold text-[16px] text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-purple-400" />
              AI SEO &amp; Retention Hook Optimizer
            </h3>

            <div className="space-y-1.5">
              <label className="text-[12.5px] text-slate-300 font-medium">Video Title or Topic</label>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="e.g. Why GTA 6 map size changes everything..."
                className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3.5 py-2.5 text-[13px] text-white placeholder:text-slate-500"
              />
            </div>

            {exportedClips.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-[12.5px] text-slate-300 font-medium">Or Select Exported MP4 Clip</label>
                <select
                  value={seoClipId}
                  onChange={(e) => setSeoClipId(e.target.value)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3.5 py-2 text-[13px] text-white"
                >
                  <option value="">-- Choose Exported Clip --</option>
                  {exportedClips.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.durationSec}s)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={optimizing}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-50 text-white text-[13.5px] font-semibold flex items-center justify-center gap-2"
            >
              {optimizing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {optimizing ? 'Optimizing CTR & Hook...' : 'Optimize SEO & Retention'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {!seoResult ? (
              <div className="glass-card rounded-2xl p-12 text-center text-slate-400 text-[13.5px]">
                Enter a title or choose an exported clip on the left to generate high-CTR titles, retention hooks, and monetization compliance checks.
              </div>
            ) : (
              <div className="glass-card rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <div className="font-semibold text-white text-[15px]">Optimization Results</div>
                  <span
                    className={`text-[12px] font-semibold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                      seoResult.policySafetyStatus === 'pass'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    Policy Safety: {seoResult.policySafetyStatus}
                  </span>
                </div>

                <div className="space-y-4 text-[13px]">
                  <div className="space-y-1.5">
                    <div className="text-[11.5px] font-semibold text-purple-300 uppercase tracking-wider">
                      Optimized 0-3s Hook Script
                    </div>
                    <div className="rounded-xl bg-[#08090D] border border-white/[0.1] p-3 text-white italic">
                      &ldquo;{seoResult.hookRewrite}&rdquo;
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11.5px] font-semibold text-blue-300 uppercase tracking-wider">
                      High-CTR YouTube Title Variations
                    </div>
                    <div className="space-y-1">
                      {seoResult.youtubeTitles.map((t, idx) => (
                        <div key={idx} className="rounded-lg bg-[#0B0D13] px-3 py-2 text-white font-medium">
                          {t}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11.5px] font-semibold text-emerald-300 uppercase tracking-wider">
                      TikTok Search Caption &amp; Tags
                    </div>
                    <div className="rounded-xl bg-[#0B0D13] p-3 space-y-1">
                      <div className="text-white">{seoResult.tiktokCaption}</div>
                      <div className="text-purple-300 text-[12px]">{seoResult.tiktokHashtags.join(' ')}</div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11.5px] font-semibold text-amber-300 uppercase tracking-wider">
                      Monetization &amp; Compliance Notes
                    </div>
                    <ul className="space-y-1 text-slate-300 text-[12px] list-disc pl-4">
                      {seoResult.monetizationNotes.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Milestone Inputs */}
          <div className="lg:col-span-5 glass-card rounded-2xl p-6 space-y-4">
            <h3 className="font-[var(--font-display)] font-semibold text-[16px] text-white flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              Channel Monetization Tracker
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-[12px] text-slate-400">
                <span>YouTube Subscribers</span>
                <input
                  type="number"
                  value={ytSubsInput}
                  onChange={(e) => setYtSubsInput(e.target.value)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-white num-tab"
                />
              </label>

              <label className="space-y-1 text-[12px] text-slate-400">
                <span>YT Watch Hours (365d)</span>
                <input
                  type="number"
                  value={ytHoursInput}
                  onChange={(e) => setYtHoursInput(e.target.value)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-white num-tab"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-[12px] text-slate-400">
                <span>YT Shorts Views (90d)</span>
                <input
                  type="number"
                  value={ytShortsViewsInput}
                  onChange={(e) => setYtShortsViewsInput(e.target.value)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-white num-tab"
                />
              </label>

              <label className="space-y-1 text-[12px] text-slate-400">
                <span>TikTok Followers</span>
                <input
                  type="number"
                  value={tiktokFollowersInput}
                  onChange={(e) => setTiktokFollowersInput(e.target.value)}
                  className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-white num-tab"
                />
              </label>
            </div>

            <label className="block space-y-1 text-[12px] text-slate-400">
              <span>TikTok Views (Last 30 Days)</span>
              <input
                type="number"
                value={tiktokViewsInput}
                onChange={(e) => setTiktokViewsInput(e.target.value)}
                className="w-full bg-[#0B0D13] border border-white/[0.1] rounded-xl px-3 py-2 text-white num-tab"
              />
            </label>

            <button
              type="button"
              disabled={savingTracker}
              onClick={() => void handleSaveTracker()}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[13.5px] font-semibold flex items-center justify-center gap-2"
            >
              {savingTracker ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Save Channel Milestones
            </button>
          </div>

          {/* Eligibility Breakdown */}
          <div className="lg:col-span-7 space-y-4">
            <div className="glass-card rounded-2xl p-6 space-y-6">
              <div className="font-[var(--font-display)] font-semibold text-lg text-white">
                Platform Monetization Eligibility Status
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* YouTube Partner Program */}
                <div className="rounded-xl bg-[#0B0D13] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white text-[14px]">YouTube Partner Program</span>
                    <span
                      className={`text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full ${
                        ytPartnerEligible ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {ytPartnerEligible ? 'Eligible!' : 'In Progress'}
                    </span>
                  </div>

                  <div className="space-y-2 text-[12px]">
                    <div className="flex justify-between text-slate-300">
                      <span>Subscribers (1,000 req):</span>
                      <span className="num-tab font-medium">{tracker.ytSubscribers} / 1,000</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Watch Hours (4k) OR Shorts Views (10M):</span>
                      <span className="num-tab font-medium">
                        {tracker.ytWatchHours}h / 4,000h or {tracker.ytShortsViews90d} / 10M
                      </span>
                    </div>
                  </div>
                </div>

                {/* TikTok Creator Rewards Program */}
                <div className="rounded-xl bg-[#0B0D13] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white text-[14px]">TikTok Creator Rewards</span>
                    <span
                      className={`text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full ${
                        tiktokRewardsEligible ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {tiktokRewardsEligible ? 'Eligible!' : 'In Progress'}
                    </span>
                  </div>

                  <div className="space-y-2 text-[12px]">
                    <div className="flex justify-between text-slate-300">
                      <span>Followers (10k req):</span>
                      <span className="num-tab font-medium">{tracker.tiktokFollowers} / 10,000</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Views in last 30 days (100k req):</span>
                      <span className="num-tab font-medium">{tracker.tiktokViews30d} / 100,000</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* RPM & Revenue Estimates */}
              <div className="rounded-xl bg-purple-500/[0.06] border border-purple-500/20 p-4 space-y-2 text-[13px] text-slate-200">
                <div className="font-semibold text-purple-200 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-[#8B5CF6]" /> Estimated RPM &amp; Earnings Guide
                </div>
                <p className="text-[12px] text-slate-300 leading-relaxed">
                  By producing original 60s+ stories and gaming clips via the AI Viral Studio, your videos qualify for YouTube Shorts Ad Revenue sharing and TikTok Creator Rewards (which pays higher RPM for original videos over 1 minute with high completion rates).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
