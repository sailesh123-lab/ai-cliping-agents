import type { TranscriptSegment } from '../../src/types.ts';
import type { KeyframeInsight, SceneBoundary } from './multimodalVideoEngine.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'you', 'your', 'from', 'have', 'was', 'were',
  'are', 'but', 'not', 'what', 'when', 'where', 'which', 'their', 'they', 'them', 'then',
  'than', 'into', 'just', 'about', 'more', 'some', 'like', 'very', 'been', 'will', 'would',
  'could', 'should', 'can', 'how', 'why', 'who', 'our', 'out', 'all', 'also', 'there', 'here',
  'been', 'its', 'it', 'is', 'in', 'on', 'at', 'to', 'of', 'a', 'an', 'be', 'as', 'by', 'or',
  'we', 'he', 'she', 'his', 'her', 'me', 'my', 'so', 'do', 'did', 'does', 'if', 'no', 'yes',
  'hai', 'hain', 'tha', 'thi', 'aur', 'par', 'mein', 'ko', 'ka', 'ki', 'ke', 'se', 'yeh', 'woh',
  'bhai', 'nahi', 'kya', 'kaise', 'kyu', 'toh', 'bhi', 'ab', 'ek', 'kar', 'ho', 'hota',
]);

const HOOK_WORDS = /\b(why|how|secret|never|always|stop|mistake|truth|crazy|best|worst|actually|literally|warning|listen|watch|imagine|biggest|most|nobody|everyone|shocking|hack|tip|step|reason|wtf|bro|bhai|ruko|dekho|sach|kasto|kina|kasari|suncha|hernu)\b/i;
const EMOTION_WORDS = /\b(love|hate|fear|scared|insane|amazing|wild|shocked|angry|happy|cry|laugh|funny|fail|win|clutch|heart|mind|blown|omg|wow|unbelievable|epic|crazy|sad|proud|panic|dead|khushi|dukh|dar|maya|ramro)\b/i;
const CURIOSITY_WORDS = /\b(surprise|unexpected|plot twist|turns out|nobody tells|hidden|revealed|wait until|believe|actually|secret|mystery|fact|shock|realized|revelation|aacharya|taha)\b/i;
const STORY_WORDS = /\b(then|because|suddenly|finally|started|ended|remember|happened|story|turns out|after|before|first|second|third|when i|we tried|decided|realized|phir|lekin|isliye|tab|tespachi|tara)\b/i;

function clamp(n: number): number {
  return Math.max(40, Math.min(96, Math.round(n)));
}

function extractTopKeywords(text: string, limit = 5): string[] {
  const counts = new Map<string, number>();
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));

  for (const w of words) {
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([w]) => w);
}

function cleanHookSnippet(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  const firstSent = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
  return firstSent.length > 130 ? `${firstSent.slice(0, 127).trim()}…` : firstSent;
}

export interface LocalExtractedMoment {
  start_time: number;
  end_time: number;
  hook: string;
  alternative_hooks: string[];
  title: string;
  description: string;
  main_topic: string;
  category: string;
  hashtags: string[];
  seo_keywords: string[];
  thumbnail_text: string;
  suggested_audience: string;
  suggested_platform: 'YouTube Shorts' | 'Instagram Reels' | 'TikTok' | 'YouTube Long-Form';
  hook_score: number;
  emotion_score: number;
  information_score: number;
  curiosity_score: number;
  storytelling_score: number;
  standalone_context: number;
  visual_score: number;
  audio_clarity_score: number;
  audience_relevance: number;
  penalties: string[];
  monetization_suitability: 'advertiser_friendly' | 'needs_review' | 'limited_risk';
  copyright_risk: 'low' | 'medium' | 'high';
  duplicate_risk: 'low' | 'medium' | 'high';
  originality_note: string;
  reason: string;
}

export function buildLocalOpenSourceMoments(params: {
  videoTitle: string;
  durationSec: number;
  minSec: number;
  maxSec: number;
  targetSec: number;
  clipCount: number;
  segments: TranscriptSegment[];
  scenes: SceneBoundary[];
  visionInsights: KeyframeInsight[];
  audioClarityScore?: number;
}): { moments: LocalExtractedMoment[]; modelUsed: string } {
  const safeDur = Math.max(8, params.durationSec || params.targetSec || 30);
  const clipCount = Math.max(1, Math.min(8, params.clipCount));
  const titleKeywords = extractTopKeywords(params.videoTitle, 4);

  // Case A: Real transcript exists -> extractive local NLP window ranking (verbatim quotes only!)
  if (params.segments.length >= 2) {
    const scored: Array<{
      start: number;
      end: number;
      text: string;
      hookScore: number;
      emotionScore: number;
      infoScore: number;
      curiosityScore: number;
      storyScore: number;
      contextScore: number;
      visualScore: number;
      audioScore: number;
      relevanceScore: number;
      penalties: string[];
      total: number;
    }> = [];

    const baseAudioScore = clamp(params.audioClarityScore ?? 76);

    for (let i = 0; i < params.segments.length; i++) {
      const start = Math.max(0, params.segments[i].start);
      let j = i;
      while (j + 1 < params.segments.length && params.segments[j].end - start < params.targetSec) {
        if (params.segments[j + 1].end - start > params.maxSec) break;
        j++;
      }
      const end = Math.min(safeDur, Math.max(start + 5, params.segments[j].end));
      const span = end - start;
      if (span < Math.min(params.minSec, Math.max(8, safeDur * 0.4))) continue;

      const sliceText = params.segments
        .slice(i, j + 1)
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join(' ');
      if (!sliceText) continue;

      const opening = sliceText.slice(0, 120);
      const questionHits = (opening.match(/\?/g) || []).length;
      const exclHits = (sliceText.match(/!/g) || []).length;
      const hookHits = (opening.match(HOOK_WORDS) || []).length;
      const curiosityHits = (sliceText.match(CURIOSITY_WORDS) || []).length;
      const numHits = (sliceText.match(/\b\d+\b/g) || []).length;
      const emotionHits = (sliceText.match(EMOTION_WORDS) || []).length;
      const storyHits = (sliceText.match(STORY_WORDS) || []).length;
      const uniqueWords = new Set(extractTopKeywords(sliceText, 20)).size;
      const kwOverlap = titleKeywords.filter((k) => sliceText.toLowerCase().includes(k)).length;
      const endsClean = /[.!?।]$/.test(sliceText.trim());
      const startsClean = i === 0 || /[.!?।]$/.test(params.segments[i - 1].text.trim());
      const sceneHits = params.scenes.filter((s) => s.timeSec >= start && s.timeSec <= end).length;
      const hasVision = params.visionInsights.some((v) => v.timeSec >= start - 1 && v.timeSec <= end + 1);

      const penalties: string[] = [];
      let penaltyPts = 0;
      if (!startsClean) {
        penalties.push('weak_opening');
        penaltyPts += 4;
      }
      if (!endsClean) {
        penalties.push('incomplete_ending');
        penaltyPts += 5;
      }
      if (baseAudioScore < 50) {
        penalties.push('poor_audio');
        penaltyPts += 6;
      }

      const hookScore = clamp(62 + hookHits * 10 + questionHits * 10 + numHits * 4 + (exclHits > 0 ? 5 : 0));
      const emotionScore = clamp(58 + emotionHits * 9 + exclHits * 6);
      const infoScore = clamp(58 + Math.min(24, uniqueWords * 2) + numHits * 5);
      const curiosityScore = clamp(58 + curiosityHits * 11 + questionHits * 8 + storyHits * 4);
      const storyScore = clamp(60 + storyHits * 9 + (span >= 18 && span <= 55 ? 8 : 0));
      const contextScore = clamp(64 + (startsClean ? 12 : 0) + (endsClean ? 12 : 0));
      const visualScore = clamp(60 + Math.min(20, sceneHits * 6) + (hasVision ? 8 : 0));
      const relevanceScore = clamp(64 + kwOverlap * 8 + (span <= 60 ? 6 : 0));
      const rawTotal =
        hookScore * 0.25 +
        emotionScore * 0.2 +
        infoScore * 0.15 +
        curiosityScore * 0.15 +
        contextScore * 0.1 +
        visualScore * 0.1 +
        baseAudioScore * 0.05;
      const total = Math.max(0, Math.min(100, Math.round(rawTotal - penaltyPts)));

      scored.push({
        start: Number(start.toFixed(1)),
        end: Number(end.toFixed(1)),
        text: sliceText,
        hookScore,
        emotionScore,
        infoScore,
        curiosityScore,
        storyScore,
        contextScore,
        visualScore,
        audioScore: baseAudioScore,
        relevanceScore,
        penalties,
        total,
      });
    }

    scored.sort((a, b) => b.total - a.total);
    const chosen: typeof scored = [];
    for (const cand of scored) {
      const overlaps = chosen.some((c) => {
        const inter = Math.max(0, Math.min(c.end, cand.end) - Math.max(c.start, cand.start));
        const minLen = Math.min(c.end - c.start, cand.end - cand.start);
        return minLen > 0 && inter / minLen > 0.35;
      });
      if (overlaps) continue;
      chosen.push(cand);
      if (chosen.length >= clipCount) break;
    }

    if (chosen.length > 0) {
      const moments: LocalExtractedMoment[] = chosen.map((c, idx) => {
        const kws = extractTopKeywords(c.text, 5);
        const topKw = kws[0] ? kws[0][0].toUpperCase() + kws[0].slice(1) : 'Key Moment';
        const hook = cleanHookSnippet(c.text);
        const sentences = c.text.split(/(?<=[.!?।])\s+/).filter((s) => s.trim().length > 10);
        const altHooks = [
          hook,
          sentences[1] ? cleanHookSnippet(sentences[1]) : `Watch this moment at ${Math.floor(c.start)}s`,
          `${topKw} takeaway from "${params.videoTitle.slice(0, 40)}"`,
        ].slice(0, 3);
        const tags = Array.from(new Set(['#shorts', '#reels', ...kws.slice(0, 4).map((k) => `#${k}`)])).slice(0, 6);
        const shortTopic = kws.slice(0, 2).join(' ') || 'highlight';
        return {
          start_time: c.start,
          end_time: c.end,
          hook,
          alternative_hooks: altHooks,
          title: `${topKw} Highlight #${idx + 1} (${Math.round(c.end - c.start)}s)`,
          description: `Real spoken excerpt (${Math.floor(c.start)}s–${Math.floor(c.end)}s) extracted locally from "${params.videoTitle}".`,
          main_topic: shortTopic,
          category: 'highlight',
          hashtags: tags,
          seo_keywords: kws.length ? kws : titleKeywords,
          thumbnail_text: kws.slice(0, 3).join(' ').toUpperCase() || 'KEY MOMENT',
          suggested_audience: 'Short-form viewers interested in ' + shortTopic,
          suggested_platform: 'YouTube Shorts',
          hook_score: c.hookScore,
          emotion_score: c.emotionScore,
          information_score: c.infoScore,
          curiosity_score: c.curiosityScore,
          storytelling_score: c.storyScore,
          standalone_context: c.contextScore,
          visual_score: c.visualScore,
          audio_clarity_score: c.audioScore,
          audience_relevance: c.relevanceScore,
          penalties: c.penalties,
          monetization_suitability: 'needs_review',
          copyright_risk: 'low',
          duplicate_risk: 'low',
          originality_note:
            'Estimated engagement-potential score computed locally using verbatim transcript NLP & FFmpeg signals (remote open-weight LLMs were busy or unconfigured).',
          reason: `Strong opening signals, ${Math.round(c.end - c.start)}s speech window, and top topic density (${kws.slice(0, 3).join(', ') || 'key dialogue'}).`,
        };
      });
      return { moments, modelUsed: 'local-open-nlp-extractor' };
    }
  }

  // Case B: No transcript available -> real FFmpeg scene-cut + signalstats segmentation
  const cutTimes = Array.from(
    new Set([
      0,
      ...params.scenes.map((s) => Math.max(0, Math.min(safeDur - 1, s.timeSec))),
    ])
  ).sort((a, b) => a - b);

  const windows: Array<{ start: number; end: number; cuts: number }> = [];
  if (safeDur <= params.maxSec) {
    windows.push({ start: 0, end: Number(safeDur.toFixed(1)), cuts: Math.max(1, cutTimes.length) });
  } else {
    const winLen = Math.max(10, Math.min(params.maxSec, params.targetSec));
    for (let i = 0; i < clipCount; i++) {
      const idealStart =
        cutTimes.length > 1
          ? cutTimes[Math.min(cutTimes.length - 1, Math.floor((i * cutTimes.length) / clipCount))]
          : (i * (safeDur - winLen)) / Math.max(1, clipCount - 1);
      const start = Math.max(0, Math.min(safeDur - winLen, idealStart));
      const end = Math.min(safeDur, start + winLen);
      const overlaps = windows.some((w) => {
        const inter = Math.max(0, Math.min(w.end, end) - Math.max(w.start, start));
        return inter / winLen > 0.35;
      });
      if (overlaps) continue;
      const cuts = cutTimes.filter((t) => t >= start && t <= end).length;
      windows.push({ start: Number(start.toFixed(1)), end: Number(end.toFixed(1)), cuts });
    }
  }

  const moments: LocalExtractedMoment[] = windows.slice(0, clipCount).map((w, idx) => {
    const nearbyVision = params.visionInsights.find(
      (v) => v.timeSec >= w.start - 1 && v.timeSec <= w.end + 1
    );
    const pacingBonus = Math.min(18, w.cuts * 5);
    const baseTags = Array.from(
      new Set(['#shorts', '#video', ...titleKeywords.slice(0, 3).map((k) => `#${k}`)])
    ).slice(0, 6);
    const desc = nearbyVision
      ? `${nearbyVision.summary} Window: ${Math.floor(w.start)}s–${Math.floor(w.end)}s.`
      : `Scene-anchored segment (${Math.floor(w.start)}s–${Math.floor(w.end)}s) measured locally with FFmpeg.`;

    return {
      start_time: w.start,
      end_time: w.end,
      hook: nearbyVision
        ? `Visual shift at ${Math.floor(w.start)}s (${w.cuts} scene cut${w.cuts === 1 ? '' : 's'} detected)`
        : `Scene segment starting at ${Math.floor(w.start)}s`,
      alternative_hooks: [
        `Scene shift at ${Math.floor(w.start)}s`,
        `Key visual cut from "${params.videoTitle.slice(0, 38)}"`,
        `${Math.round(w.end - w.start)}s highlight window`,
      ],
      title: `${params.videoTitle.slice(0, 42)} — Scene #${idx + 1}`,
      description: desc,
      main_topic: titleKeywords.slice(0, 2).join(' ') || 'visual scene',
      category: 'highlight',
      hashtags: baseTags,
      seo_keywords: titleKeywords.length ? titleKeywords : ['shorts', 'clip'],
      thumbnail_text: `SCENE ${idx + 1}`,
      suggested_audience: 'Short-form viewers',
      suggested_platform: 'YouTube Shorts',
      hook_score: clamp(62 + pacingBonus),
      emotion_score: clamp(60 + (nearbyVision ? 6 : 0)),
      information_score: clamp(58 + pacingBonus),
      curiosity_score: clamp(60 + Math.min(14, w.cuts * 4)),
      storytelling_score: clamp(62 + Math.min(14, w.cuts * 4)),
      standalone_context: clamp(70),
      visual_score: clamp(64 + pacingBonus + (nearbyVision ? 6 : 0)),
      audio_clarity_score: clamp(params.audioClarityScore ?? 72),
      audience_relevance: clamp(66),
      penalties: ['no_transcript_visual_only'],
      monetization_suitability: 'needs_review',
      copyright_risk: 'low',
      duplicate_risk: 'low',
      originality_note:
        'Segmented locally from real FFmpeg scene cuts and signalstats (remote open-weight LLMs were busy or unconfigured). Edit title/hook or enable Whisper for speech-based scoring.',
      reason: `Anchored to ${w.cuts} real FFmpeg scene transition${w.cuts === 1 ? '' : 's'} inside ${Math.floor(w.start)}s–${Math.floor(w.end)}s.`,
    };
  });

  return { moments, modelUsed: 'local-ffmpeg-scene-ranker' };
}
