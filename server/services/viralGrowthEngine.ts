import { newId } from '../config/store.ts';
import { runGeminiInteraction } from './geminiRunner.ts';
import type {
  LanguageOption,
  MonetizationGoal,
  StoryArtStyle,
  StoryCameraMotion,
  StoryCharacterPose,
  StoryScene,
  ViralBlueprint,
  ViralOptimizationResult,
  ViralPlatformTarget,
} from '../../src/types.ts';

const NICHE_GUIDANCE: Record<string, { label: string; rpmNote: string; focus: string }> = {
  mystery_facts: {
    label: 'Mystery, Unsolved & Dark History',
    rpmNote: 'High retention & loop replay value; $2–$6 Long RPM / $0.50–$1.10 TikTok Rewards RPM',
    focus: 'Start with a shocking unanswered question, layer escalating clues, and end with a mind-bending reveal.',
  },
  gaming_story: {
    label: 'GTA / Gaming Storytelling & Twists',
    rpmNote: 'Massive YouTube Shorts & TikTok Gaming reach; $1.50–$5 Long RPM + creator/gear sponsorships',
    focus: 'High-stakes mission twist, relatable gamer dialogue, dramatic betrayal or clutch comeback.',
  },
  finance_hustle: {
    label: 'Personal Finance, Money Psychology & Side Hustles',
    rpmNote: 'Top AdSense RPM niche ($6–$18+ YouTube Long RPM) + high-paying fintech/software affiliate links',
    focus: 'Lead with a specific money mistake or contrarian wealth rule, show concrete numbers, avoid get-rich-quick claims.',
  },
  ai_tech: {
    label: 'AI Tools, Tech Hacks & Future Stories',
    rpmNote: 'High SaaS affiliate commissions (20–40% recurring) + $5–$14 Long YouTube RPM',
    focus: 'Show an immediate before/after capability or time-saving AI workflow in the first 3 seconds.',
  },
  motivation_mindset: {
    label: 'Psychology, Discipline & Comeback Stories',
    rpmNote: 'Strong share/save rates on TikTok & Shorts; ideal for digital guides, courses & coaching offers',
    focus: 'Relatable struggle in second-person ("you"), sharp turning point, memorable one-line closing punch.',
  },
  horror_suspense: {
    label: 'Late-Night Horror & Thriller Micro-Stories',
    rpmNote: 'Very high completion & replay rates pushing algorithmic recommendations on Shorts & TikTok',
    focus: 'Eerie everyday setting, sensory sound/visual cue in beat 1, chilling final-second twist.',
  },
};

function getLanguageDirective(language: LanguageOption): string {
  if (language === 'hindi') {
    return 'Write all spoken narration, hooks, titles, and captions in crisp natural spoken Hindi (Devanagari or clean conversational Hindi).';
  }
  if (language === 'hinglish') {
    return 'Write spoken narration and short captions in energetic, natural Hinglish (Hindi + English everyday creator mix).';
  }
  return 'Write punchy, conversational, high-retention English suitable for global YouTube and TikTok audiences.';
}

function clampDurationForTarget(target: ViralPlatformTarget, requestedSec?: number): number {
  if (target === 'tiktok_rewards_60plus') {
    const val = requestedSec && requestedSec >= 62 ? requestedSec : 65;
    return Math.max(62, Math.min(85, Math.round(val)));
  }
  if (target === 'youtube_long') {
    const val = requestedSec && requestedSec >= 60 ? requestedSec : 75;
    return Math.max(45, Math.min(90, Math.round(val)));
  }
  const val = requestedSec && requestedSec >= 20 ? requestedSec : 38;
  return Math.max(20, Math.min(58, Math.round(val)));
}

export async function generateViralBlueprint(params: {
  topic: string;
  nicheId: string;
  platformTarget: ViralPlatformTarget;
  monetizationGoal: MonetizationGoal;
  language: LanguageOption;
  artStyle: StoryArtStyle;
  targetDurationSec?: number;
}): Promise<ViralBlueprint> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is not configured on the server (Settings > Secrets).');
  }

  const niche = NICHE_GUIDANCE[params.nicheId] ?? {
    label: 'Original AI Storytelling',
    rpmNote: 'Original AI voice + 2D visuals eligible for YouTube Partner & TikTok monetization',
    focus: 'Hook fast in the first 3 seconds, build curiosity every 6-8 seconds, and close with a loop or clear takeaway.',
  };

  const durationSec = clampDurationForTarget(params.platformTarget, params.targetDurationSec);
  const sceneCount = durationSec >= 60 ? 6 : durationSec >= 40 ? 5 : 4;
  const perScene = Math.max(5, Math.round(durationSec / sceneCount));
  const aspectRatio: '9:16' | '16:9' = params.platformTarget === 'youtube_long' ? '16:9' : '9:16';

  const platformInstruction =
    params.platformTarget === 'tiktok_rewards_60plus'
      ? `Target Platform: TikTok Creator Rewards (MUST be > 60 seconds, target ${durationSec}s total) AND YouTube Shorts dual-ready (9:16 vertical). Pace 6 scenes across ~${durationSec}s so it qualifies for TikTok 1-minute+ Creator Rewards RPM.`
      : params.platformTarget === 'youtube_long'
      ? `Target Platform: YouTube Long-Form 16:9 (${durationSec}s opening chapter / mini-documentary). Optimize for high CTR title/thumbnail and AdSense RPM.`
      : `Target Platform: YouTube Shorts & TikTok 9:16 (${durationSec}s fast-paced viral short). Optimize for 100%+ completion rate and loop replay.`;

  const monetizationDirective =
    params.monetizationGoal === 'affiliate_product'
      ? 'Monetization focus: Organic affiliate / digital product recommendation via pinned comment + bio link without sounding spammy.'
      : params.monetizationGoal === 'sponsorship'
      ? 'Monetization focus: Brand-safe, sponsor-ready storytelling angle with high audience trust.'
      : params.monetizationGoal === 'tiktok_rewards'
      ? 'Monetization focus: TikTok Creator Rewards (1+ minute original high-watch-time video, zero watermarks, original narration).'
      : 'Monetization focus: YouTube AdSense / Shorts ad-pool RPM maximization with advertiser-friendly language.';

  const { interaction: res } = await runGeminiInteraction({
    system_instruction:
      'You are an elite YouTube & TikTok viral strategist and creative director. ' +
      'Create an original, high-retention AI video blueprint engineered for real watch time, search discovery, and platform monetization safety (passes YouTube Reused Content and TikTok Unoriginal Content policies because every visual and voiceover is original). ' +
      'Avoid fake income guarantees or spammy clickbait. ' +
      getLanguageDirective(params.language),
    input:
      `Topic / Idea: "${params.topic.trim() || niche.label}"\n` +
      `Niche: ${niche.label} (${niche.focus})\n` +
      `Visual Art Style: ${params.artStyle}\n` +
      `${platformInstruction}\n` +
      `${monetizationDirective}\n\n` +
      `Build EXACTLY ${sceneCount} scenes (~${perScene}s each, summing to ~${durationSec}s). Scene 1 MUST deliver an irresistible 0-3s hook.\n` +
      `For each scene provide: narration, caption (short <= 80 chars on-screen punch text), visualDescription (vivid, specific 2D illustration prompt matching ${params.artStyle} style without text in image), backgroundType (city|forest|room|highway|rooftop|arcade), characterPose (standing|running|surprised|talking|celebrating|sneaking), cameraMotion (zoom_in|zoom_out|pan_left|pan_right), primaryColor (#hex), accentColor (#hex), and durationSec.`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          hookLine: { type: 'string' },
          visualHookPrompt: { type: 'string' },
          youtubeTitleVariants: { type: 'array', items: { type: 'string' } },
          youtubeDescription: { type: 'string' },
          youtubeTags: { type: 'array', items: { type: 'string' } },
          tiktokCaption: { type: 'string' },
          tiktokHashtags: { type: 'array', items: { type: 'string' } },
          pinnedCommentCta: { type: 'string' },
          thumbnailConcept: { type: 'string' },
          monetizationStrategy: {
            type: 'object',
            properties: {
              primaryMethod: { type: 'string' },
              estimatedRpmRange: { type: 'string' },
              originalityChecklist: { type: 'array', items: { type: 'string' } },
              brandDealAngle: { type: 'string' },
            },
            required: ['primaryMethod', 'estimatedRpmRange', 'originalityChecklist', 'brandDealAngle'],
          },
          retentionBeats: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                timeRange: { type: 'string' },
                beatName: { type: 'string' },
                goal: { type: 'string' },
              },
              required: ['timeRange', 'beatName', 'goal'],
            },
          },
          scenes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                narration: { type: 'string' },
                caption: { type: 'string' },
                visualDescription: { type: 'string' },
                backgroundType: {
                  type: 'string',
                  enum: ['city', 'forest', 'room', 'highway', 'rooftop', 'arcade'],
                },
                characterPose: {
                  type: 'string',
                  enum: ['standing', 'running', 'surprised', 'talking', 'celebrating', 'sneaking'],
                },
                cameraMotion: {
                  type: 'string',
                  enum: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right'],
                },
                primaryColor: { type: 'string' },
                accentColor: { type: 'string' },
                durationSec: { type: 'number' },
              },
              required: [
                'narration',
                'caption',
                'visualDescription',
                'backgroundType',
                'characterPose',
                'cameraMotion',
                'primaryColor',
                'accentColor',
                'durationSec',
              ],
            },
          },
        },
        required: [
          'title',
          'hookLine',
          'visualHookPrompt',
          'youtubeTitleVariants',
          'youtubeDescription',
          'youtubeTags',
          'tiktokCaption',
          'tiktokHashtags',
          'pinnedCommentCta',
          'thumbnailConcept',
          'monetizationStrategy',
          'retentionBeats',
          'scenes',
        ],
      },
    },
    thinking_level: 'low',
    timeoutMs: 30000,
  });

  const parsed = JSON.parse(res.output_text?.trim() || '{}') as Partial<ViralBlueprint> & {
    scenes?: Array<Partial<StoryScene>>;
  };

  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  if (rawScenes.length === 0) {
    throw new Error('Could not generate scenes for this viral blueprint. Try refining your topic.');
  }

  let runningDur = 0;
  const maxAllowed = 88;
  const motions: StoryCameraMotion[] = ['zoom_in', 'pan_right', 'zoom_out', 'pan_left'];
  const scenes: StoryScene[] = rawScenes.slice(0, 8).map((s, idx) => {
    const dur = Math.max(4, Math.min(20, Math.round(Number(s.durationSec || perScene))));
    const clamped = runningDur + dur > maxAllowed ? Math.max(4, maxAllowed - runningDur) : dur;
    runningDur += clamped;
    return {
      id: newId('sc'),
      sceneNumber: idx + 1,
      narration: String(s.narration || '').trim(),
      caption: String(s.caption || '').trim().slice(0, 90),
      visualDescription: String(s.visualDescription || s.caption || '').trim(),
      backgroundType: (s.backgroundType as StoryScene['backgroundType']) || 'city',
      characterPose: (s.characterPose as StoryCharacterPose) || 'talking',
      cameraMotion: (s.cameraMotion as StoryCameraMotion) || motions[idx % motions.length],
      primaryColor: /^#[0-9a-f]{6}$/i.test(String(s.primaryColor || ''))
        ? String(s.primaryColor)
        : '#1E1B4B',
      accentColor: /^#[0-9a-f]{6}$/i.test(String(s.accentColor || ''))
        ? String(s.accentColor)
        : '#8B5CF6',
      durationSec: clamped,
    };
  });

  const cleanTags = (tags: unknown, fallback: string[]) =>
    Array.isArray(tags) && tags.length > 0
      ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10)
      : fallback;

  const cleanHashtags = (tags: unknown, fallback: string[]) =>
    cleanTags(tags, fallback).map((t) => (t.startsWith('#') ? t : `#${t.replace(/\s+/g, '')}`));

  return {
    id: newId('vbp'),
    topic: params.topic.trim() || niche.label,
    nicheLabel: niche.label,
    language: params.language,
    artStyle: params.artStyle,
    platformTarget: params.platformTarget,
    monetizationGoal: params.monetizationGoal,
    aspectRatio,
    recommendedDurationSec: runningDur || durationSec,
    title: String(parsed.title || params.topic || niche.label).slice(0, 110),
    hookLine: String(parsed.hookLine || scenes[0]?.narration || '').slice(0, 220),
    visualHookPrompt: String(parsed.visualHookPrompt || scenes[0]?.visualDescription || '').slice(0, 300),
    youtubeTitleVariants: cleanTags(parsed.youtubeTitleVariants, [String(parsed.title || params.topic)]),
    youtubeDescription: String(parsed.youtubeDescription || '').slice(0, 2500),
    youtubeTags: cleanTags(parsed.youtubeTags, ['ai video', 'shorts', 'storytelling']),
    tiktokCaption: String(parsed.tiktokCaption || parsed.hookLine || '').slice(0, 220),
    tiktokHashtags: cleanHashtags(parsed.tiktokHashtags, ['#fyp', '#storytime', '#viral']),
    pinnedCommentCta: String(parsed.pinnedCommentCta || 'What would you do in this situation? Comment below!').slice(0, 280),
    thumbnailConcept: String(parsed.thumbnailConcept || '').slice(0, 350),
    monetizationStrategy: {
      primaryMethod: String(parsed.monetizationStrategy?.primaryMethod || niche.rpmNote),
      estimatedRpmRange: String(parsed.monetizationStrategy?.estimatedRpmRange || niche.rpmNote),
      originalityChecklist: cleanTags(parsed.monetizationStrategy?.originalityChecklist, [
        '100% original AI voice narration + custom 2D artwork (safe from Reused Content flags)',
        'Zero third-party TikTok/Reels watermarks',
        'Advertiser-safe wording without shock/profanity triggers',
      ]),
      brandDealAngle: String(parsed.monetizationStrategy?.brandDealAngle || 'Creator tools, gaming peripherals, or productivity apps.'),
    },
    retentionBeats: Array.isArray(parsed.retentionBeats)
      ? parsed.retentionBeats.slice(0, 6).map((b) => ({
          timeRange: String(b.timeRange || ''),
          beatName: String(b.beatName || ''),
          goal: String(b.goal || ''),
        }))
      : [],
    scenes,
    createdAt: new Date().toISOString(),
  };
}

export async function optimizeVideoGrowthMetadata(params: {
  titleOrTopic: string;
  scriptOrTranscript?: string;
  language: LanguageOption;
  platformTarget: ViralPlatformTarget;
  monetizationGoal: MonetizationGoal;
}): Promise<ViralOptimizationResult> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is not configured on the server (Settings > Secrets).');
  }

  const { interaction: res } = await runGeminiInteraction({
    system_instruction:
      'You are a YouTube & TikTok growth, SEO, and monetization compliance specialist. ' +
      'Optimize titles, hooks, descriptions, TikTok search captions, and monetization CTAs while checking for YouTube Reused Content / TikTok Unoriginality / Demonetization risks. ' +
      getLanguageDirective(params.language),
    input:
      `Video Title / Topic: "${params.titleOrTopic}"\n` +
      `Target Format: ${params.platformTarget}\n` +
      `Monetization Focus: ${params.monetizationGoal}\n` +
      (params.scriptOrTranscript?.trim()
        ? `Script / Dialogue / Notes:\n"""${params.scriptOrTranscript.trim().slice(0, 1800)}"""\n`
        : '') +
      `Return JSON with: hookRewrite (punchy 0-3s spoken opener), youtubeTitles (3 high-CTR options), youtubeDescription (SEO description), youtubeHashtags (6 tags starting with #), tiktokCaption (keyword-rich TikTok search caption <= 150 chars), tiktokHashtags (6 tags starting with #), pinnedCommentCta (engagement + monetization CTA), monetizationNotes (3 concrete revenue tips), policySafetyStatus ("pass" | "caution"), and policySafetyNotes (2-3 actionable compliance notes).`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          hookRewrite: { type: 'string' },
          youtubeTitles: { type: 'array', items: { type: 'string' } },
          youtubeDescription: { type: 'string' },
          youtubeHashtags: { type: 'array', items: { type: 'string' } },
          tiktokCaption: { type: 'string' },
          tiktokHashtags: { type: 'array', items: { type: 'string' } },
          pinnedCommentCta: { type: 'string' },
          monetizationNotes: { type: 'array', items: { type: 'string' } },
          policySafetyStatus: { type: 'string', enum: ['pass', 'caution'] },
          policySafetyNotes: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'hookRewrite',
          'youtubeTitles',
          'youtubeDescription',
          'youtubeHashtags',
          'tiktokCaption',
          'tiktokHashtags',
          'pinnedCommentCta',
          'monetizationNotes',
          'policySafetyStatus',
          'policySafetyNotes',
        ],
      },
    },
    thinking_level: 'low',
    timeoutMs: 25000,
  });

  const parsed = JSON.parse(res.output_text?.trim() || '{}') as Partial<ViralOptimizationResult>;
  const fixTags = (arr: unknown, fallback: string[]) =>
    Array.isArray(arr) && arr.length > 0
      ? arr.map((t) => {
          const clean = String(t).trim();
          return clean.startsWith('#') ? clean : `#${clean.replace(/\s+/g, '')}`;
        })
      : fallback;

  return {
    hookRewrite: String(parsed.hookRewrite || params.titleOrTopic),
    youtubeTitles: Array.isArray(parsed.youtubeTitles) && parsed.youtubeTitles.length > 0
      ? parsed.youtubeTitles.map(String).slice(0, 4)
      : [params.titleOrTopic],
    youtubeDescription: String(parsed.youtubeDescription || ''),
    youtubeHashtags: fixTags(parsed.youtubeHashtags, ['#Shorts', '#YouTube', '#AI']),
    tiktokCaption: String(parsed.tiktokCaption || params.titleOrTopic).slice(0, 200),
    tiktokHashtags: fixTags(parsed.tiktokHashtags, ['#fyp', '#tiktok', '#viral']),
    pinnedCommentCta: String(parsed.pinnedCommentCta || ''),
    monetizationNotes: Array.isArray(parsed.monetizationNotes)
      ? parsed.monetizationNotes.map(String).slice(0, 5)
      : [],
    policySafetyStatus: parsed.policySafetyStatus === 'caution' ? 'caution' : 'pass',
    policySafetyNotes: Array.isArray(parsed.policySafetyNotes)
      ? parsed.policySafetyNotes.map(String).slice(0, 4)
      : [],
  };
}
