import { GoogleGenAI } from '@google/genai';
import type {
  ClipCategory,
  DiscoveredVideo,
  GamingChannel,
  LanguageOption,
  TranscriptSegment,
} from '../../src/types.ts';
import { newId } from '../config/store.ts';
import { runGeminiInteraction } from './geminiRunner.ts';
import { extractYouTubeVideoId, isValidYouTubeUrl } from './youtube.ts';

function getAudioAi() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function ensureKey(): void {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in server environment (Settings > Secrets).');
  }
}

export async function testGeminiConnection(): Promise<{ ok: boolean; message: string }> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return { ok: false, message: 'GEMINI_API_KEY is not set in Settings > Secrets.' };
  }
  try {
    const { interaction: res, modelUsed } = await runGeminiInteraction({
      input: 'Reply with OK',
    });
    return { ok: true, message: `Connected — ${modelUsed} responded: ${(res.output_text || 'OK').trim().slice(0, 30)}` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Gemini request failed.' };
  }
}

export async function transcribeAudioWithGemini(
  audioBase64: string,
  mimeType: string,
  language: LanguageOption
): Promise<string> {
  ensureKey();
  const audioAi = getAudioAi();
  const langInstruction =
    language === 'hindi'
      ? 'Transcribe accurately in original Hindi (Devanagari or Romanized Hinglish as spoken). Do NOT translate into English.'
      : language === 'hinglish'
      ? 'Preserve exact Hinglish (Hindi + English mix) commentary and gaming slang as spoken. Do NOT translate into English.'
      : language === 'english'
      ? 'Transcribe accurately in English with natural punctuation.'
      : 'Preserve the original spoken language (Hindi, Hinglish, or English) without translating.';

  const res = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      { type: 'audio', data: audioBase64, mime_type: mimeType },
      { type: 'text', text: langInstruction },
    ],
    store: false,
  });
  return (res.output_text || '').trim();
}

export async function discoverGamingVideosWithSearchGrounding(
  query: string,
  maxResults: number,
  language: LanguageOption
): Promise<{ videos: DiscoveredVideo[]; channels: GamingChannel[] }> {
  ensureKey();
  const langHint =
    language === 'hindi' || language === 'hinglish'
      ? 'Prefer Hindi / Hinglish gaming creators.'
      : language === 'english'
      ? 'Prefer English gaming creators.'
      : '';

  const { interaction } = await runGeminiInteraction({
    input:
      `Search the web for up to ${maxResults} real YouTube gaming videos matching: "${query}". ${langHint} ` +
      `Only include real YouTube URLs found in web search results (never invent URLs). ` +
      `Respond with a \`\`\`json array of objects containing keys: youtubeUrl, title, channelName, description, publishedAt.`,
    tools: [{ type: 'google_search' }],
  });

  const text = interaction.output_text || '';
  const now = new Date().toISOString();
  const videos: DiscoveredVideo[] = [];
  const channels: GamingChannel[] = [];
  const seenUrls = new Set<string>();
  const seenChannels = new Set<string>();

  const pushVideo = (url: string, title: string, channelName: string, description: string, publishedAt = '') => {
    const cleanUrl = url.trim();
    if (!isValidYouTubeUrl(cleanUrl) || seenUrls.has(cleanUrl)) return;
    seenUrls.add(cleanUrl);
    const vidId = extractYouTubeVideoId(cleanUrl) || '';
    videos.push({
      id: newId('ytv'),
      videoId: vidId,
      youtubeUrl: cleanUrl,
      title: title.replace(/\s*-\s*YouTube$/i, '').trim() || 'Gaming Video',
      channelName: channelName || 'YouTube Gaming Creator',
      thumbnailUrl: vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : '',
      description: description || 'Discovered via grounded web search.',
      publishedAt,
      language,
      category: 'Gaming',
      discoverySource: 'google_search',
      permissionStatus: 'permission_required',
      inLibrary: false,
      notes: '',
      createdAt: now,
    });
    const chKey = (channelName || cleanUrl).toLowerCase();
    if (channelName && !seenChannels.has(chKey)) {
      seenChannels.add(chKey);
      channels.push({
        id: newId('ch'),
        channelId: `search-${newId('c')}`,
        channelTitle: channelName,
        channelUrl: cleanUrl,
        language,
        gameFocus: query,
        source: 'tavily',
        notes: 'Discovered during gaming research',
        createdAt: now,
      });
    }
  };

  // Parse structured JSON block if returned
  const match = text.match(/```json\s*([\s\S]*?)```/i) || text.match(/(\[[\s\S]*\])/);
  if (match?.[1]) {
    try {
      const arr = JSON.parse(match[1].trim());
      if (Array.isArray(arr)) {
        for (const row of arr) {
          pushVideo(
            String(row.youtubeUrl || ''),
            String(row.title || ''),
            String(row.channelName || ''),
            String(row.description || ''),
            String(row.publishedAt || '')
          );
        }
      }
    } catch {
      // Continue to url_citation extraction below
    }
  }

  // Extract grounded url_citation links directly from interaction.steps
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && isValidYouTubeUrl(ann.url)) {
              pushVideo(ann.url, ann.title || 'YouTube Gaming Video', 'YouTube Creator', 'Grounded YouTube citation.');
            }
          }
        }
      }
    }
  }

  return { videos: videos.slice(0, maxResults), channels };
}

export interface RawCandidateFromLLM {
  title: string;
  hookLine: string;
  category: ClipCategory;
  startSec: number;
  endSec: number;
  originalDialogue: string;
  explanation: string;
  weaknesses: string;
  editingSuggestions: string;
  confidenceScore: number;
  breakdown: {
    hookStrength: number; // 0-20
    entertainment: number; // 0-20
    curiosity: number; // 0-15
    retentionPotential: number; // 0-15
    emotionalImpact: number; // 0-10
    relatability: number; // 0-10
    standaloneClarity: number; // 0-10
  };
}

export function buildClipIntelligencePrompt(params: {
  segments: TranscriptSegment[];
  requestedCount: number;
  minDurationSec: number;
  maxDurationSec: number;
  category: ClipCategory;
  language: LanguageOption;
  minViralScore: number;
}): { system: string; user: string } {
  const system =
    'You are an expert gaming Shorts producer specializing in GTA 5, GTA 6, Hindi and Hinglish gaming commentary, funny gameplay moments, reactions, NPC interactions, suspense, and storytelling. ' +
    'ALWAYS preserve the original Hindi/Hinglish/English dialogue verbatim — do NOT translate Hindi or Hinglish into English. ' +
    'Analyze the ENTIRE transcript from start to finish. Do NOT pick random dialogue or incomplete thoughts. ' +
    'If fewer genuinely strong moments exist than requested, return only the real strong moments and do NOT invent clips. ' +
    'Score each candidate honestly using this exact rubric (total 0–100): ' +
    'hookStrength (0–20), entertainment (0–20), curiosity (0–15), retentionPotential (0–15), emotionalImpact (0–10), relatability (0–10), standaloneClarity (0–10). ' +
    'Scores are editorial estimates, never guaranteed predictions of views.';

  const timeline = params.segments
    .map((s) => `[${s.start.toFixed(1)}s - ${s.end.toFixed(1)}s] ${s.text}`)
    .join('\n');

  const user =
    `Find up to ${params.requestedCount} distinct, non-overlapping clip candidates.\n` +
    `Target duration: ${params.minDurationSec}s to ${params.maxDurationSec}s.\n` +
    `Preferred category: ${params.category}. Spoken language: ${params.language}.\n` +
    `Minimum editorial score: ${params.minViralScore}/100.\n\n` +
    `Respond STRICTLY as JSON: { "candidates": [ { title, hookLine, category, startSec, endSec, originalDialogue, explanation, weaknesses, editingSuggestions, confidenceScore, breakdown: { hookStrength, entertainment, curiosity, retentionPotential, emotionalImpact, relatability, standaloneClarity } } ] }\n\n` +
    `FULL TIMESTAMPED TRANSCRIPT:\n${timeline}`;

  return { system, user };
}

export async function analyzeTranscriptWithGemini(params: {
  segments: TranscriptSegment[];
  requestedCount: number;
  minDurationSec: number;
  maxDurationSec: number;
  category: ClipCategory;
  language: LanguageOption;
  minViralScore: number;
}): Promise<RawCandidateFromLLM[]> {
  ensureKey();
  const { system, user } = buildClipIntelligencePrompt(params);

  const { interaction: res } = await runGeminiInteraction({
    system_instruction: system,
    input: user,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          candidates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                hookLine: { type: 'string' },
                category: {
                  type: 'string',
                  enum: ['funny', 'unexpected', 'story', 'suspense', 'reactions', 'gameplay', 'conversations', 'mixed'],
                },
                startSec: { type: 'number' },
                endSec: { type: 'number' },
                originalDialogue: { type: 'string' },
                explanation: { type: 'string' },
                weaknesses: { type: 'string' },
                editingSuggestions: { type: 'string' },
                confidenceScore: { type: 'integer' },
                breakdown: {
                  type: 'object',
                  properties: {
                    hookStrength: { type: 'integer' },
                    entertainment: { type: 'integer' },
                    curiosity: { type: 'integer' },
                    retentionPotential: { type: 'integer' },
                    emotionalImpact: { type: 'integer' },
                    relatability: { type: 'integer' },
                    standaloneClarity: { type: 'integer' },
                  },
                  required: [
                    'hookStrength',
                    'entertainment',
                    'curiosity',
                    'retentionPotential',
                    'emotionalImpact',
                    'relatability',
                    'standaloneClarity',
                  ],
                },
              },
              required: [
                'title',
                'hookLine',
                'category',
                'startSec',
                'endSec',
                'originalDialogue',
                'explanation',
                'weaknesses',
                'editingSuggestions',
                'confidenceScore',
                'breakdown',
              ],
            },
          },
        },
        required: ['candidates'],
      },
    },
  });

  const parsed = JSON.parse(res.output_text?.trim() || '{"candidates":[]}');
  return Array.isArray(parsed.candidates) ? (parsed.candidates as RawCandidateFromLLM[]) : [];
}

export async function parseCommandIntentWithGemini(command: string): Promise<{
  intent: 'discover' | 'analyze' | 'discover_and_analyze' | 'render' | 'general';
  searchQuery: string;
  requestedCount: number;
  minDurationSec: number;
  maxDurationSec: number;
  language: LanguageOption;
  category: ClipCategory;
}> {
  ensureKey();
  const { interaction: res } = await runGeminiInteraction({
    input:
      `Parse this user command for a gaming AI clip agent:\n"${command}"\n` +
      `Intent rules:\n` +
      `- Use "discover" when the user asks to search/find/collect YouTube gaming videos or channels (even if the query contains words like funny, Hindi, Hinglish, reactions, or missions).\n` +
      `- Use "analyze" when the user wants clip extraction/moments from an uploaded/current video (e.g. "this video", "find 5 clips between 20 and 45 seconds").\n` +
      `- Use "discover_and_analyze" ONLY when they explicitly ask to both search YouTube AND extract/score clips from the video.\n` +
      `Return JSON with: intent (discover|analyze|discover_and_analyze|render|general), searchQuery (string for YouTube/Tavily), requestedCount (int 1-20), minDurationSec (int), maxDurationSec (int), language (hindi|hinglish|english|auto), category (funny|unexpected|story|suspense|reactions|gameplay|conversations|mixed).`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          intent: { type: 'string', enum: ['discover', 'analyze', 'discover_and_analyze', 'render', 'general'] },
          searchQuery: { type: 'string' },
          requestedCount: { type: 'integer' },
          minDurationSec: { type: 'integer' },
          maxDurationSec: { type: 'integer' },
          language: { type: 'string', enum: ['hindi', 'hinglish', 'english', 'auto'] },
          category: { type: 'string', enum: ['funny', 'unexpected', 'story', 'suspense', 'reactions', 'gameplay', 'conversations', 'mixed'] },
        },
        required: ['intent', 'searchQuery', 'requestedCount', 'minDurationSec', 'maxDurationSec', 'language', 'category'],
      },
    },
  });
  return JSON.parse(res.output_text?.trim() || '{}');
}
