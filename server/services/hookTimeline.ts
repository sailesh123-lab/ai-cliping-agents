import { z } from 'zod';
import { ENV } from '../config/env.ts';
import { runGeminiInteraction } from './geminiRunner.ts';
import { extractYouTubeVideoId, isValidYouTubeUrl } from './youtube.ts';

export const AnalyzeHookTimelineSchema = z.object({
  url: z.string().trim().min(8, 'Paste a valid video URL.').max(1500),
  language: z.enum(['auto', 'hinglish', 'hindi', 'english']).default('auto'),
  targetDurationSec: z.coerce.number().int().min(10).max(90).default(35),
  clipCount: z.coerce.number().int().min(3).max(8).default(5),
  manualTranscript: z.string().trim().max(24000).optional().default(''),
});

export type MomentType = 'hook' | 'peak' | 'funny' | 'twist' | 'payoff' | 'loop';

export interface TimelineChapter {
  timeSec: number;
  label: string;
}

export interface HookTimelineMoment {
  id: string;
  title: string;
  type: MomentType;
  startSec: number;
  endSec: number;
  durationSec: number;
  hookScore: number;
  retentionScore: number;
  openingHookLine: string;
  whyItWorks: string;
  suggestedCaption: string;
  jumpUrl: string | null;
  sourceHint: 'chapter' | 'transcript' | 'ai_timeline';
}

export interface HookBeat {
  window: string;
  label: string;
  direction: string;
}

export interface HookTimelineResult {
  videoId: string;
  url: string;
  isYouTube: boolean;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  durationSec: number;
  durationPrecision: 'exact' | 'estimated';
  viewCount?: number;
  likeCount?: number;
  chapters: TimelineChapter[];
  analysisSources: string[];
  modelUsed: string;
  overallHookSummary: string;
  bestMomentId: string;
  moments: HookTimelineMoment[];
  hookBeats: HookBeat[];
}

function assertPublicHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please paste a valid http:// or https:// video URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// video URLs are supported.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    throw new Error('Private or local network URLs are not allowed.');
  }
  return parsed;
}

function parseIsoDurationToSec(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

function parseTimestampToSec(ts: string): number {
  const parts = ts.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function extractChaptersFromText(text: string): TimelineChapter[] {
  const lines = text.split(/\r?\n/);
  const chapters: TimelineChapter[] = [];
  const seen = new Set<number>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length > 140) continue;
    const match = line.match(/^(?:[-*•]\s*)?(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—|:)]?\s*(.+)$/);
    if (!match) continue;
    const timeSec = parseTimestampToSec(match[1]);
    const label = match[2].replace(/^[\s\-–—|:]+/, '').trim();
    if (!label || seen.has(timeSec)) continue;
    seen.add(timeSec);
    chapters.push({ timeSec, label: label.slice(0, 90) });
  }

  return chapters.sort((a, b) => a.timeSec - b.timeSec).slice(0, 30);
}

function buildJumpUrl(url: string, isYouTube: boolean, videoId: string, startSec: number): string | null {
  const sec = Math.max(0, Math.floor(startSec));
  if (isYouTube && videoId) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${sec}s`;
  }
  return url;
}

interface RichVideoMetadata {
  videoId: string;
  isYouTube: boolean;
  title: string;
  channelName: string;
  description: string;
  thumbnailUrl: string;
  durationSec: number;
  durationPrecision: 'exact' | 'estimated';
  viewCount?: number;
  likeCount?: number;
  chapters: TimelineChapter[];
  sources: string[];
}

async function fetchVideoMetadata(parsed: URL, manualTranscript: string): Promise<RichVideoMetadata> {
  const urlStr = parsed.toString();
  const isYouTube = isValidYouTubeUrl(urlStr);
  const videoId = isYouTube ? extractYouTubeVideoId(urlStr) || '' : '';
  const sources: string[] = [];

  let title = '';
  let channelName = '';
  let description = '';
  let thumbnailUrl = isYouTube && videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
  let durationSec = 0;
  let durationPrecision: 'exact' | 'estimated' = 'estimated';
  let viewCount: number | undefined;
  let likeCount: number | undefined;

  if (isYouTube && videoId) {
    // 1. oEmbed metadata (fast, no API key needed)
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(urlStr)}&format=json`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (oembedRes.ok) {
        const oJson = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        title = oJson.title || title;
        channelName = oJson.author_name || channelName;
        if (oJson.thumbnail_url) thumbnailUrl = oJson.thumbnail_url;
        sources.push('YouTube oEmbed');
      }
    } catch {
      // Non-fatal
    }

    // 2. YouTube Data API v3 (full description, exact duration, stats)
    const ytKey = (process.env.YOUTUBE_API_KEY || ENV.YOUTUBE_API_KEY).trim();
    if (ytKey) {
      try {
        const apiUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
        apiUrl.searchParams.set('part', 'snippet,contentDetails,statistics');
        apiUrl.searchParams.set('id', videoId);
        apiUrl.searchParams.set('key', ytKey);
        const ytRes = await fetch(apiUrl, { signal: AbortSignal.timeout(8000) });
        if (ytRes.ok) {
          const ytJson = (await ytRes.json()) as {
            items?: Array<{
              snippet?: { title?: string; channelTitle?: string; description?: string };
              contentDetails?: { duration?: string };
              statistics?: { viewCount?: string; likeCount?: string };
            }>;
          };
          const item = ytJson.items?.[0];
          if (item) {
            title = item.snippet?.title || title;
            channelName = item.snippet?.channelTitle || channelName;
            description = (item.snippet?.description || '').slice(0, 4000);
            const parsedDur = item.contentDetails?.duration
              ? parseIsoDurationToSec(item.contentDetails.duration)
              : 0;
            if (parsedDur > 0) {
              durationSec = parsedDur;
              durationPrecision = 'exact';
            }
            if (item.statistics?.viewCount) viewCount = Number(item.statistics.viewCount);
            if (item.statistics?.likeCount) likeCount = Number(item.statistics.likeCount);
            sources.push('YouTube Data API v3');
          }
        }
      } catch {
        // Non-fatal
      }
    }
  } else {
    title = parsed.pathname.split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ') || parsed.hostname;
    channelName = parsed.hostname.replace(/^www\./, '');
    sources.push('URL Metadata');
  }

  const descChapters = extractChaptersFromText(description);
  const transcriptChapters = manualTranscript ? extractChaptersFromText(manualTranscript) : [];
  const chapters = descChapters.length >= transcriptChapters.length ? descChapters : transcriptChapters;

  if (descChapters.length > 0) sources.push('Description Chapters');
  if (manualTranscript.trim().length > 0) sources.push('Transcript / Notes');

  if (!durationSec) {
    const maxChapter = chapters.reduce((m, c) => Math.max(m, c.timeSec), 0);
    if (maxChapter > 0) {
      durationSec = Math.max(120, maxChapter + 90);
    } else if (manualTranscript.trim().length > 0) {
      const wordCount = manualTranscript.trim().split(/\s+/).length;
      durationSec = Math.max(60, Math.round((wordCount / 140) * 60));
    } else {
      durationSec = 480;
    }
  }

  return {
    videoId,
    isYouTube,
    title: title || 'Video Reference',
    channelName: channelName || 'Creator',
    description,
    thumbnailUrl,
    durationSec,
    durationPrecision,
    viewCount,
    likeCount,
    chapters,
    sources,
  };
}

function parseModelJson(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('AI response did not return structured JSON for the hook timeline.');
  }
  return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
}

const VALID_TYPES = new Set<MomentType>(['hook', 'peak', 'funny', 'twist', 'payoff', 'loop']);

export async function analyzeVideoUrlHookTimeline(
  input: z.infer<typeof AnalyzeHookTimelineSchema>
): Promise<HookTimelineResult> {
  const parsedUrl = assertPublicHttpUrl(input.url);
  const meta = await fetchVideoMetadata(parsedUrl, input.manualTranscript || '');

  const languageNote =
    input.language === 'hindi'
      ? 'Write hook lines and captions in natural Hindi (or Romanized Hindi).'
      : input.language === 'hinglish'
      ? 'Write hook lines and captions in punchy Hinglish (Hindi + English creator style).'
      : input.language === 'english'
      ? 'Write hook lines and captions in crisp English.'
      : 'Match the language of the video title/transcript (Hindi, Hinglish, or English).';

  const chapterSummary = meta.chapters.length
    ? meta.chapters.map((c) => `${Math.floor(c.timeSec / 60)}:${String(c.timeSec % 60).padStart(2, '0')} - ${c.label}`).join('\n')
    : 'None found in description.';

  const prompt = [
    `Analyze this video and construct a high-retention BEST MOMENTS & HOOK TIMELINE.`,
    `Video URL: ${parsedUrl.toString()}`,
    `Title: ${meta.title}`,
    `Channel: ${meta.channelName}`,
    `Duration (seconds): ${meta.durationSec} (${meta.durationPrecision})`,
    `Target Short Duration: ~${input.targetDurationSec}s`,
    `Number of Moments to Output: ${input.clipCount}`,
    languageNote,
    '',
    'Extracted Chapters:',
    chapterSummary,
    '',
    meta.description ? `Description excerpt:\n${meta.description.slice(0, 1800)}` : '',
    input.manualTranscript
      ? `Creator Transcript / Timestamped Notes:\n${input.manualTranscript.slice(0, 8000)}`
      : '',
    '',
    'CRITICAL RULES:',
    '- Every moment startSec and endSec MUST stay strictly between 0 and Duration seconds.',
    '- When chapters or timestamped transcript lines exist, anchor moments directly to those real timestamps.',
    '- Make sure moment types span strong hooks, peaks, twists, funny/reaction moments, payoff, or loop endings.',
    '- Respond ONLY with a single JSON object (no markdown outside ```json) with keys:',
    '{',
    '  "overallHookSummary": "1-2 sentences on the strongest hook angle",',
    '  "bestMomentIndex": 0,',
    '  "moments": [',
    '    {',
    '      "title": "short punchy moment name",',
    '      "type": "hook | peak | funny | twist | payoff | loop",',
    '      "startSec": 45,',
    '      "endSec": 80,',
    '      "hookScore": 91,',
    '      "retentionScore": 87,',
    '      "openingHookLine": "exact 0-3 second opening line to grab viewers",',
    '      "whyItWorks": "concise retention rationale",',
    '      "suggestedCaption": "scroll-stopping vertical video title"',
    '    }',
    '  ],',
    '  "hookBeats": [',
    '    { "window": "0–3s", "label": "Pattern Interrupt", "direction": "..." },',
    '    { "window": "3–10s", "label": "Curiosity Loop", "direction": "..." },',
    '    { "window": "10–25s", "label": "Escalation", "direction": "..." },',
    '    { "window": "Final 3s", "label": "Payoff & Loop", "direction": "..." }',
    '  ]',
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  const shouldGround = meta.isYouTube && !input.manualTranscript?.trim();
  const analysisSources = [...meta.sources];
  let modelUsed = '';
  let rawModelOutput = '';

  const systemInstruction =
    'You are an expert short-form video retention editor. Return only valid JSON following the requested schema.';

  const providers: Array<{
    name: string;
    available: boolean;
    run: () => Promise<{ text: string; modelUsed: string; grounded?: boolean }>;
  }> = [
    {
      name: 'Gemini',
      available: Boolean(process.env.GEMINI_API_KEY?.trim()),
      run: async () => {
        const res = await runGeminiInteraction({
          input: prompt,
          system_instruction: systemInstruction,
          tools: shouldGround ? [{ type: 'google_search' }] : undefined,
          timeoutMs: 18000,
        });
        return {
          text: res.interaction.output_text || '',
          modelUsed: res.modelUsed,
          grounded: shouldGround,
        };
      },
    },
    {
      name: 'Free Open-Source AI',
      available: true,
      run: async () => {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (process.env.POLLINATIONS_API_KEY?.trim()) {
          headers.Authorization = `Bearer ${process.env.POLLINATIONS_API_KEY.trim()}`;
        }
        const res = await fetch('https://text.pollinations.ai/openai', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: 'openai-fast',
            temperature: 0.4,
            messages: [
              { role: 'system', content: systemInstruction },
              { role: 'user', content: prompt },
            ],
          }),
          signal: AbortSignal.timeout(22000),
        });
        if (!res.ok) {
          throw new Error(`Free open-source LLM returned HTTP ${res.status}.`);
        }
        const json = (await res.json()) as {
          model?: string;
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content || '';
        const cleanModel = (json.model || 'nemotron-lightning-30b')
          .split('/')
          .pop() || 'open-source-llm';
        return {
          text: content,
          modelUsed: cleanModel,
          grounded: false,
        };
      },
    },
  ];

  const availableProviders = providers.filter((p) => p.available);
  let parsedJson: Record<string, unknown> | null = null;
  let rawMoments: unknown[] = [];

  for (let i = 0; i < availableProviders.length; i++) {
    const provider = availableProviders[i];
    try {
      const out = await provider.run();
      if (!out.text.trim()) {
        throw new Error(`${provider.name} returned an empty response.`);
      }
      const candidateJson = parseModelJson(out.text);
      const candidateMoments = Array.isArray(candidateJson.moments) ? candidateJson.moments : [];
      if (candidateMoments.length === 0) {
        throw new Error(`${provider.name} returned zero moments.`);
      }
      modelUsed = out.modelUsed;
      rawModelOutput = out.text;
      parsedJson = candidateJson;
      rawMoments = candidateMoments;
      if (out.grounded) analysisSources.push('Google Search Grounding');
      analysisSources.push(
        i === 0 ? `${provider.name} (${modelUsed})` : `${provider.name} backup (${modelUsed})`
      );
      break;
    } catch {
      // Try next available provider silently; fall back to built-in analyzer below if all fail
    }
  }

  // Zero-key built-in fallback using chapters, transcript cues, or proportional pacing
  if (!rawModelOutput || !parsedJson || rawMoments.length === 0) {
    modelUsed = 'built-in-timeline';
    analysisSources.push('Built-in Timeline Analyzer (No Extra Key Required)');

    const targetLen = Math.min(Math.max(15, input.targetDurationSec), Math.max(15, meta.durationSec));
    const count = Math.max(1, input.clipCount);
    const fallbackMoments: Array<Record<string, unknown>> = [];

    if (meta.chapters.length > 0) {
      const step = Math.max(1, Math.floor(meta.chapters.length / count));
      for (let i = 0; i < meta.chapters.length && fallbackMoments.length < count; i += step) {
        const ch = meta.chapters[i];
        const start = Math.max(0, Math.min(ch.timeSec, Math.max(0, meta.durationSec - 12)));
        const end = Math.min(meta.durationSec, Math.max(start + 10, start + targetLen));
        const types: MomentType[] = ['hook', 'peak', 'twist', 'funny', 'payoff', 'loop'];
        fallbackMoments.push({
          title: ch.label || `Highlight #${fallbackMoments.length + 1}`,
          type: types[fallbackMoments.length % types.length],
          startSec: start,
          endSec: end,
          hookScore: i === 0 ? 84 : Math.max(72, 88 - fallbackMoments.length * 2),
          retentionScore: Math.max(70, 85 - fallbackMoments.length * 2),
          openingHookLine: `Wait for what happens in "${ch.label}" — don't blink.`,
          whyItWorks: 'Anchored directly to a real chapter transition inside the video timeline.',
          suggestedCaption: `${ch.label} | ${meta.title}`.slice(0, 140),
        });
      }
    }

    if (fallbackMoments.length === 0) {
      const fractions = [0.02, 0.22, 0.48, 0.72, 0.88, 0.35, 0.62, 0.12];
      const labels = ['Opening Hook', 'First Spike', 'Mid-Video Turning Point', 'Peak Reaction', 'Payoff Ending', 'Build-Up Clip', 'Tension Beat', 'Setup Teaser'];
      const types: MomentType[] = ['hook', 'peak', 'twist', 'funny', 'payoff', 'loop'];
      for (let i = 0; i < count; i++) {
        const start = Math.max(
          0,
          Math.min(Math.round(meta.durationSec * (fractions[i % fractions.length] ?? 0.2)), Math.max(0, meta.durationSec - 12))
        );
        const end = Math.min(meta.durationSec, Math.max(start + 10, start + targetLen));
        fallbackMoments.push({
          title: `${labels[i % labels.length]} (${meta.title.slice(0, 40)})`,
          type: types[i % types.length],
          startSec: start,
          endSec: end,
          hookScore: i === 0 ? 85 : Math.max(72, 84 - i * 2),
          retentionScore: Math.max(70, 82 - i * 2),
          openingHookLine: `Watch the opening 3 seconds of "${meta.title.slice(0, 55)}" closely.`,
          whyItWorks: 'Proportional high-retention window mapped across the full video arc.',
          suggestedCaption: `${labels[i % labels.length]} — ${meta.title}`.slice(0, 140),
        });
      }
    }

    parsedJson = {
      overallHookSummary:
        meta.chapters.length > 0
          ? `Mapped ${fallbackMoments.length} moments directly from video chapters without needing extra API keys.`
          : `Mapped ${fallbackMoments.length} recommended short-form windows across the full video timeline.`,
      moments: fallbackMoments,
    };
    rawMoments = fallbackMoments;
  }

  const parseSecValue = (val: unknown, fallback: number): number => {
    if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(trimmed)) return parseTimestampToSec(trimmed);
      const num = Number(trimmed.replace(/s$/i, ''));
      if (Number.isFinite(num)) return Math.max(0, num);
    }
    return fallback;
  };

  const clampScore = (val: unknown, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(100, Math.round(n)));
  };

  const normalizedMoments: HookTimelineMoment[] = rawMoments.slice(0, input.clipCount).map((row, idx) => {
    const obj = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
    const rawStart = parseSecValue(obj.startSec, idx * 45);
    const clampedStart = Math.min(rawStart, Math.max(0, meta.durationSec - 10));
    const rawEnd = parseSecValue(obj.endSec, clampedStart + input.targetDurationSec);
    const clampedEnd = Math.min(meta.durationSec, Math.max(clampedStart + 8, rawEnd));
    const rawType = String(obj.type || 'peak').toLowerCase() as MomentType;
    const type: MomentType = VALID_TYPES.has(rawType) ? rawType : 'peak';

    const matchesChapter = meta.chapters.some((c) => Math.abs(c.timeSec - clampedStart) <= 15);
    const sourceHint: HookTimelineMoment['sourceHint'] = input.manualTranscript?.trim()
      ? 'transcript'
      : matchesChapter
      ? 'chapter'
      : 'ai_timeline';

    return {
      id: `mom_${idx + 1}`,
      title: String(obj.title || `Moment #${idx + 1}`).slice(0, 120),
      type,
      startSec: Math.round(clampedStart),
      endSec: Math.round(clampedEnd),
      durationSec: Math.round(clampedEnd - clampedStart),
      hookScore: clampScore(obj.hookScore, 80),
      retentionScore: clampScore(obj.retentionScore, 78),
      openingHookLine: String(obj.openingHookLine || '').slice(0, 220),
      whyItWorks: String(obj.whyItWorks || '').slice(0, 320),
      suggestedCaption: String(obj.suggestedCaption || obj.title || '').slice(0, 160),
      jumpUrl: buildJumpUrl(parsedUrl.toString(), meta.isYouTube, meta.videoId, clampedStart),
      sourceHint,
    };
  });

  normalizedMoments.sort((a, b) => a.startSec - b.startSec);

  const highestScored = normalizedMoments.reduce(
    (best, cur) =>
      cur.hookScore + cur.retentionScore > best.hookScore + best.retentionScore ? cur : best,
    normalizedMoments[0]
  );

  const rawBeats = Array.isArray(parsedJson.hookBeats) ? parsedJson.hookBeats : [];
  const hookBeats: HookBeat[] =
    rawBeats.length > 0
      ? rawBeats.slice(0, 4).map((b, i) => {
          const obj = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
          return {
            window: String(obj.window || ['0–3s', '3–10s', '10–25s', 'Final 3s'][i] || 'Beat'),
            label: String(obj.label || 'Retention Beat').slice(0, 60),
            direction: String(obj.direction || '').slice(0, 240),
          };
        })
      : [
          {
            window: '0–3s',
            label: 'Pattern Interrupt',
            direction: highestScored.openingHookLine || 'Open mid-action on the sharpest frame.',
          },
          {
            window: '3–10s',
            label: 'Curiosity Loop',
            direction: 'Tease the outcome before revealing how the moment plays out.',
          },
          {
            window: '10–25s',
            label: 'Escalation',
            direction: 'Cut dead pauses and build momentum with tight captions.',
          },
          {
            window: 'Final 3s',
            label: 'Payoff & Loop',
            direction: 'Deliver the reaction or twist and loop back into the opening line.',
          },
        ];

  return {
    videoId: meta.videoId,
    url: parsedUrl.toString(),
    isYouTube: meta.isYouTube,
    title: meta.title,
    channelName: meta.channelName,
    thumbnailUrl: meta.thumbnailUrl,
    durationSec: meta.durationSec,
    durationPrecision: meta.durationPrecision,
    viewCount: meta.viewCount,
    likeCount: meta.likeCount,
    chapters: meta.chapters,
    analysisSources,
    modelUsed,
    overallHookSummary:
      String(parsedJson.overallHookSummary || '').trim() ||
      `Strongest vertical window starts at ${Math.floor(highestScored.startSec / 60)}:${String(highestScored.startSec % 60).padStart(2, '0')} (${highestScored.title}).`,
    bestMomentId: highestScored.id,
    moments: normalizedMoments,
    hookBeats,
  };
}
