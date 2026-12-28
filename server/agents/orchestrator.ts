import fs from 'fs';
import path from 'path';
import { FFMPEG_AVAILABLE, UPLOADS_DIR } from '../config/env.ts';
import { getStore, newId, saveStore } from '../config/store.ts';
import type {
  AgentChatMessage,
  AgentRun,
  AgentTaskStep,
  ClipCandidate,
  ClipCategory,
  DiscoveredVideo,
  LanguageOption,
  Transcript,
  TranscriptSegment,
} from '../../src/types.ts';
import { extractAudioSegmentMp3, writeSubtitleFiles } from '../services/ffmpeg.ts';
import { callColabMcpLlm } from '../services/colabMcp.ts';
import { callLocalChatCompletion } from '../services/localLlm.ts';
import {
  analyzeTranscriptWithGemini,
  buildClipIntelligencePrompt,
  discoverGamingVideosWithSearchGrounding,
  parseCommandIntentWithGemini,
  transcribeAudioWithGemini,
  type RawCandidateFromLLM,
} from '../services/gemini.ts';
import { tavilySearch } from '../services/tavily.ts';
import {
  extractYouTubeVideoId,
  isValidYouTubeUrl,
  searchYouTubeGaming,
} from '../services/youtube.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(Number.isFinite(v) ? v : min)));
}

function sumBreakdown(b: RawCandidateFromLLM['breakdown']) {
  const clean = {
    hookStrength: clamp(b.hookStrength, 0, 20),
    entertainment: clamp(b.entertainment, 0, 20),
    curiosity: clamp(b.curiosity, 0, 15),
    retentionPotential: clamp(b.retentionPotential, 0, 15),
    emotionalImpact: clamp(b.emotionalImpact, 0, 10),
    relatability: clamp(b.relatability, 0, 10),
    standaloneClarity: clamp(b.standaloneClarity, 0, 10),
  };
  const total =
    clean.hookStrength +
    clean.entertainment +
    clean.curiosity +
    clean.retentionPotential +
    clean.emotionalImpact +
    clean.relatability +
    clean.standaloneClarity;
  return { breakdown: clean, viralScore: clamp(total, 0, 100) };
}

function removeOverlappingCandidates<T extends { startSec: number; endSec: number; viralScore: number }>(
  items: T[]
): T[] {
  const sorted = [...items].sort((a, b) => b.viralScore - a.viralScore);
  const kept: T[] = [];
  for (const item of sorted) {
    const overlaps = kept.some((k) => {
      const overlap = Math.min(k.endSec, item.endSec) - Math.max(k.startSec, item.startSec);
      if (overlap <= 0) return false;
      const minLen = Math.max(1, Math.min(k.endSec - k.startSec, item.endSec - item.startSec));
      return overlap / minLen > 0.45;
    });
    if (!overlaps) kept.push(item);
  }
  return kept;
}

function parseIntentHeuristic(command: string) {
  const lower = command.toLowerCase();
  const countMatch = lower.match(/\b(\d{1,2})\s*(?:funny|best|viral|hindi|hinglish|gta|gaming|clips?|videos?|moments?)\b/);
  const durMatch = lower.match(/(\d{1,2})\s*(?:to|-|and|–)\s*(\d{1,2})\s*(?:s|sec|seconds)/);

  const wantsDiscover =
    /\b(find|search|go to|discover|collect|youtube|channel|gaming section|look up)\b/.test(lower);
  const mentionsThisVideo = /\b(this video|uploaded video|my video|selected video|from this)\b/.test(lower);
  const wantsClipExtraction =
    /\b(analyz|clip|clips|cut|extract|seconds|timestamps?|viral-worthy)\b/.test(lower);
  const mentionsVideosOnly =
    /\b(videos?|channels?|youtubers?|creators?)\b/.test(lower) && !mentionsThisVideo && !wantsClipExtraction;

  let intent: 'discover' | 'analyze' | 'discover_and_analyze' | 'render' | 'general' = 'discover';
  if (/\b(render|export|ffmpeg)\b/.test(lower) && !wantsDiscover) {
    intent = 'render';
  } else if (mentionsThisVideo || (!wantsDiscover && (wantsClipExtraction || /\bmoments?\b/.test(lower)))) {
    intent = 'analyze';
  } else if (mentionsVideosOnly) {
    intent = 'discover';
  } else if (wantsDiscover && wantsClipExtraction) {
    intent = 'discover_and_analyze';
  } else if (wantsDiscover) {
    intent = 'discover';
  }

  let language: LanguageOption = 'auto';
  if (lower.includes('hinglish')) language = 'hinglish';
  else if (lower.includes('hindi')) language = 'hindi';
  else if (lower.includes('english')) language = 'english';

  let category: ClipCategory = 'mixed';
  if (lower.includes('funny') || lower.includes('comedy')) category = 'funny';
  else if (lower.includes('reaction')) category = 'reactions';
  else if (lower.includes('story')) category = 'story';
  else if (lower.includes('suspense')) category = 'suspense';
  else if (lower.includes('unexpected') || lower.includes('npc')) category = 'unexpected';

  const searchQuery = command
    .replace(/find|search|collect|analyze|give me|go to the gaming section on youtube|\d+ clips?|\d+ videos?|between \d+ and \d+ seconds/gi, '')
    .trim();

  return {
    intent,
    searchQuery: searchQuery || 'GTA 6 gameplay Hindi funny moments',
    requestedCount: countMatch ? Math.min(20, Math.max(1, Number(countMatch[1]))) : 5,
    minDurationSec: durMatch ? Math.max(5, Number(durMatch[1])) : 20,
    maxDurationSec: durMatch ? Math.min(90, Number(durMatch[2])) : 45,
    language,
    category,
  };
}

export async function runClipIntelligencePipeline(params: {
  mediaId?: string;
  segments: TranscriptSegment[];
  requestedCount: number;
  minDurationSec: number;
  maxDurationSec: number;
  category: ClipCategory;
  language: LanguageOption;
  minViralScore: number;
  useGemmaSecondOpinion: boolean;
  useGeminiFallback: boolean;
  deduplicateOverlap: boolean;
}): Promise<{
  candidates: ClipCandidate[];
  modelUsed: string;
  shortageReason?: string;
  gemmaNote?: string;
}> {
  const store = getStore();
  const qwen = store.modelConfigs.find((m) => m.id === 'qwen');
  const gemma = store.modelConfigs.find((m) => m.id === 'gemma');
  const media = params.mediaId ? store.media.find((m) => m.id === params.mediaId) : undefined;

  let rawCandidates: RawCandidateFromLLM[] = [];
  let modelUsed = '';
  const errors: string[] = [];

  // 0. Optional Google Colab 15 GB RAM MCP Worker (offloads heavy inference from 8 GB laptop)
  if (store.colabMcp?.enabled && store.colabMcp.url) {
    try {
      const { system, user } = buildClipIntelligencePrompt(params);
      const output = await callColabMcpLlm(store.colabMcp, system, user);
      const match = output.match(/```json\s*([\s\S]*?)```/i) || output.match(/(\{[\s\S]*\})/);
      const parsed = JSON.parse(match?.[1] || output);
      if (Array.isArray(parsed.candidates)) {
        rawCandidates = parsed.candidates as RawCandidateFromLLM[];
        modelUsed = 'colab-15gb-mcp';
      }
    } catch (err) {
      errors.push(`Colab MCP: ${err instanceof Error ? err.message : 'unavailable'}`);
    }
  }

  // 1. Primary local model: qwen3.5:4b (single local model at a time for 8 GB RAM safety)
  if (rawCandidates.length === 0 && qwen?.enabled) {
    try {
      const { system, user } = buildClipIntelligencePrompt(params);
      const output = await callLocalChatCompletion(qwen, system, user);
      const match = output.match(/```json\s*([\s\S]*?)```/i) || output.match(/(\{[\s\S]*\})/);
      const parsed = JSON.parse(match?.[1] || output);
      if (Array.isArray(parsed.candidates)) {
        rawCandidates = parsed.candidates as RawCandidateFromLLM[];
        modelUsed = `local:${qwen.modelId}`;
      }
    } catch (err) {
      errors.push(`Qwen local (${qwen.modelId}): ${err instanceof Error ? err.message : 'unavailable'}`);
    }
  }

  // 2. Fallback to Gemini API if enabled and Qwen unavailable
  if (rawCandidates.length === 0 && params.useGeminiFallback && process.env.GEMINI_API_KEY?.trim()) {
    try {
      rawCandidates = await analyzeTranscriptWithGemini(params);
      modelUsed = 'gemini-free-auto';
    } catch (err) {
      errors.push(`Gemini fallback: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  if (!modelUsed) {
    throw new Error(
      `No clip intelligence model responded. ${errors.join(' | ') || 'Configure Ollama (qwen3.5:4b) or GEMINI_API_KEY.'}`
    );
  }

  // 3. Optional second-opinion review using Gemma 4 E4B (only AFTER Qwen completes to save RAM)
  let gemmaNote: string | undefined;
  if (params.useGemmaSecondOpinion && gemma?.enabled && rawCandidates.length > 0) {
    try {
      const reviewPrompt =
        `Review these ${Math.min(5, rawCandidates.length)} candidate gaming clips for hook strength and retention. Provide a concise 1-sentence editorial verdict per clip title.\n` +
        rawCandidates
          .slice(0, 5)
          .map((c, i) => `${i + 1}. ${c.title}: ${c.originalDialogue.slice(0, 160)}`)
          .join('\n');
      gemmaNote = await callLocalChatCompletion(
        gemma,
        'You are a concise gaming Shorts editor giving honest second-opinion feedback.',
        reviewPrompt
      );
    } catch (err) {
      gemmaNote = `Gemma second opinion unavailable (${err instanceof Error ? err.message : 'offline'}).`;
    }
  }

  const now = new Date().toISOString();
  let evaluated: ClipCandidate[] = rawCandidates.map((c, idx) => {
    const { breakdown, viralScore } = sumBreakdown(c.breakdown);
    const startSec = Math.max(0, Number(c.startSec || 0));
    const endSec = Math.max(startSec + 4, Number(c.endSec || startSec + 25));
    return {
      id: newId('cand'),
      mediaId: media?.id,
      sourceVideoId: media?.sourceVideoId,
      clipNumber: idx + 1,
      title: String(c.title || `Clip ${idx + 1}`).slice(0, 180),
      hookLine: String(c.hookLine || '').slice(0, 180),
      category: c.category || params.category,
      language: params.language,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      durationSec: Number((endSec - startSec).toFixed(2)),
      originalDialogue: String(c.originalDialogue || ''),
      viralScore,
      confidenceScore: clamp(c.confidenceScore ?? 72, 0, 100),
      breakdown,
      explanation: String(c.explanation || ''),
      weaknesses: String(c.weaknesses || ''),
      editingSuggestions: String(c.editingSuggestions || ''),
      gemmaReview: gemmaNote ? gemmaNote.slice(0, 320) : undefined,
      modelUsed,
      thumbnailUrl: media?.thumbnailUrl,
      status: 'pending' as const,
      createdAt: now,
    };
  });

  // Filter minimum viral score
  evaluated = evaluated.filter((c) => c.viralScore >= params.minViralScore);

  // Deduplicate overlapping windows
  if (params.deduplicateOverlap) {
    evaluated = removeOverlappingCandidates(evaluated);
  }

  evaluated = evaluated
    .sort((a, b) => b.viralScore - a.viralScore)
    .slice(0, params.requestedCount)
    .map((c, idx) => ({ ...c, clipNumber: idx + 1 }));

  let shortageReason: string | undefined;
  if (evaluated.length < params.requestedCount) {
    shortageReason = `Found ${evaluated.length} strong clip(s) meeting the ${params.minViralScore}/100 threshold (requested ${params.requestedCount}). No filler clips were invented.`;
  }

  return { candidates: evaluated, modelUsed, shortageReason, gemmaNote };
}

export async function runOrchestratorCommand(
  command: string,
  options?: { mediaId?: string }
): Promise<{ run: AgentRun; message: AgentChatMessage }> {
  const store = getStore();
  const now = new Date().toISOString();

  // Save user message immediately
  store.chatMessages.push({
    id: newId('msg'),
    role: 'user',
    text: command,
    createdAt: now,
  });

  const runId = newId('run');
  const steps: AgentTaskStep[] = [];
  const pushStep = (step: AgentTaskStep) => {
    steps.push(step);
    return step;
  };

  // Step 1: Parse intent
  const parseStep = pushStep({
    id: newId('st'),
    agent: 'Master Orchestrator',
    tool: 'intent_parser',
    title: 'Understand natural language command',
    status: 'running',
    progress: 20,
    detail: 'Extracting intent, game topic, clip count, duration, and language preferences.',
    startedAt: now,
  });

  let parsed: {
    intent: 'discover' | 'analyze' | 'discover_and_analyze' | 'render' | 'general';
    searchQuery: string;
    requestedCount: number;
    minDurationSec: number;
    maxDurationSec: number;
    language: LanguageOption;
    category: ClipCategory;
  } = parseIntentHeuristic(command);
  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      const llmIntent = await parseCommandIntentWithGemini(command);
      if (llmIntent.intent) parsed = llmIntent;
    } catch {
      // Keep heuristic intent cleanly
    }
  }
  parseStep.status = 'completed';
  parseStep.progress = 100;
  parseStep.detail = `Intent: ${parsed.intent} · Target: ${parsed.requestedCount} items · ${parsed.minDurationSec}-${parsed.maxDurationSec}s · ${parsed.language}`;
  parseStep.finishedAt = new Date().toISOString();

  const discoveredIds: string[] = [];
  const candidateIds: string[] = [];
  let shortageReason: string | undefined;
  let needsSourcePrompt = false;
  const notes: string[] = [];

  // Step 2: Internet Research Agent (YouTube API v3 + Tavily + Search Grounding)
  if (parsed.intent === 'discover' || parsed.intent === 'discover_and_analyze') {
    const researchStep = pushStep({
      id: newId('st'),
      agent: 'Internet Research Agent',
      tool: 'youtube_api / tavily / web_search',
      title: `Discover gaming videos for "${parsed.searchQuery}"`,
      status: 'running',
      progress: 35,
      detail: 'Searching YouTube Gaming category (videoCategoryId=20) and web sources.',
      startedAt: new Date().toISOString(),
    });

    let foundVideos: DiscoveredVideo[] = [];
    const errors: string[] = [];

    if (process.env.YOUTUBE_API_KEY?.trim()) {
      try {
        const yt = await searchYouTubeGaming({
          query: parsed.searchQuery,
          maxResults: Math.max(5, parsed.requestedCount),
          language: parsed.language,
          gamingCategory: true,
        });
        foundVideos.push(...yt.videos);
        for (const ch of yt.channels) {
          if (!store.channels.some((c) => c.channelId === ch.channelId)) {
            store.channels.unshift(ch);
          }
        }
      } catch (err) {
        errors.push(`YouTube API: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }

    if (process.env.TAVILY_API_KEY?.trim()) {
      try {
        const hits = await tavilySearch(`${parsed.searchQuery} site:youtube.com`, {
          maxResults: 6,
          includeDomains: ['youtube.com'],
        });
        for (const hit of hits) {
          if (!isValidYouTubeUrl(hit.url)) continue;
          const vidId = extractYouTubeVideoId(hit.url) || '';
          if (foundVideos.some((v) => v.youtubeUrl === hit.url)) continue;
          foundVideos.push({
            id: newId('ytv'),
            videoId: vidId,
            youtubeUrl: hit.url,
            title: hit.title,
            channelName: 'YouTube (Tavily)',
            thumbnailUrl: vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : '',
            description: hit.content.slice(0, 320),
            publishedAt: '',
            language: parsed.language,
            category: 'Gaming',
            discoverySource: 'tavily',
            permissionStatus: 'permission_required',
            inLibrary: false,
            notes: '',
            createdAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        errors.push(`Tavily: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }

    if (foundVideos.length === 0 && process.env.GEMINI_API_KEY?.trim()) {
      try {
        const grounded = await discoverGamingVideosWithSearchGrounding(
          parsed.searchQuery,
          Math.max(5, parsed.requestedCount),
          parsed.language
        );
        foundVideos.push(...grounded.videos);
        for (const ch of grounded.channels) {
          if (!store.channels.some((c) => c.channelTitle.toLowerCase() === ch.channelTitle.toLowerCase())) {
            store.channels.unshift(ch);
          }
        }
      } catch (err) {
        errors.push(`Web Search Grounding: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }

    if (foundVideos.length > 0) {
      for (const v of foundVideos.slice(0, parsed.requestedCount)) {
        const existing = store.discoveredVideos.find((x) => x.youtubeUrl === v.youtubeUrl);
        if (existing) {
          discoveredIds.push(existing.id);
        } else {
          store.discoveredVideos.unshift(v);
          discoveredIds.push(v.id);
        }
      }
      researchStep.status = 'completed';
      researchStep.progress = 100;
      researchStep.detail = `Collected ${discoveredIds.length} YouTube gaming link(s). Source permission required before analyzing third-party video files.`;
      notes.push(`Discovered ${discoveredIds.length} real gaming videos for "${parsed.searchQuery}".`);
    } else {
      researchStep.status = 'failed';
      researchStep.progress = 0;
      researchStep.errorMessage = errors.join(' | ') || 'No discovery APIs responded.';
      researchStep.detail = 'Could not discover videos without live search response.';
      notes.push(`Research could not return videos: ${researchStep.errorMessage}`);
    }
    researchStep.finishedAt = new Date().toISOString();
  }

  // Step 3: Video Ingestion + Auto-Transcription + Clip Intelligence
  if (parsed.intent === 'analyze' || parsed.intent === 'discover_and_analyze') {
    const targetMedia =
      (options?.mediaId ? store.media.find((m) => m.id === options.mediaId) : undefined) ??
      store.media.find((m) => m.authorizedSource && store.transcripts.some((t) => t.mediaId === m.id)) ??
      store.media.find((m) => m.authorizedSource && Boolean(m.storedFilename));
    let transcript = targetMedia
      ? store.transcripts.find((t) => t.mediaId === targetMedia.id)
      : undefined;

    // Auto-transcribe if user uploaded an authorized video that doesn't have a transcript yet
    if (
      targetMedia &&
      targetMedia.storedFilename &&
      (!transcript || transcript.segments.length === 0) &&
      FFMPEG_AVAILABLE &&
      process.env.GEMINI_API_KEY?.trim()
    ) {
      const trStep = pushStep({
        id: newId('st'),
        agent: 'Transcription Agent',
        tool: 'ffmpeg + gemini-3.5-transcribe',
        title: `Transcribe "${targetMedia.filename}" (${parsed.language})`,
        status: 'running',
        progress: 40,
        detail: 'Extracting audio track and preserving original Hindi/Hinglish/English dialogue.',
        startedAt: new Date().toISOString(),
      });
      let mp3Path = '';
      try {
        const inputPath = path.join(UPLOADS_DIR, path.basename(targetMedia.storedFilename));
        if (!fs.existsSync(inputPath)) {
          throw new Error('Uploaded video file is missing from server storage.');
        }
        const maxSec = Math.min(180, Math.max(30, Math.ceil(targetMedia.durationSec || 180)));
        mp3Path = await extractAudioSegmentMp3(inputPath, newId('aud'), maxSec);
        const audioBase64 = fs.readFileSync(mp3Path).toString('base64');
        const text = await transcribeAudioWithGemini(audioBase64, 'audio/mp3', parsed.language);
        if (!text) throw new Error('No speech detected in audio track.');

        const sentences = text
          .split(/(?<=[.!?।])\s+|\n+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const totalWords = Math.max(
          1,
          sentences.reduce((sum, s) => sum + s.split(/\s+/).length, 0)
        );
        const spanDur = Math.max(
          Math.min(targetMedia.durationSec || maxSec, maxSec),
          sentences.length * 2.5
        );
        let cursor = 0;
        const segments: TranscriptSegment[] = sentences.map((line) => {
          const words = line.split(/\s+/).length;
          const segDur = Math.max(1.8, (words / totalWords) * spanDur);
          const seg: TranscriptSegment = {
            start: Number(cursor.toFixed(2)),
            end: Number((cursor + segDur).toFixed(2)),
            text: line,
          };
          cursor = seg.end;
          return seg;
        });

        const newTr: Transcript = {
          id: newId('tr'),
          mediaId: targetMedia.id,
          language: parsed.language,
          engine: 'gemini-3.5-transcribe (original language preserved)',
          fullText: text,
          segments,
          createdAt: new Date().toISOString(),
        };
        writeSubtitleFiles(targetMedia.id, segments);
        store.transcripts = store.transcripts.filter((t) => t.mediaId !== targetMedia.id);
        store.transcripts.unshift(newTr);
        transcript = newTr;
        trStep.status = 'completed';
        trStep.progress = 100;
        trStep.detail = `Transcribed ${segments.length} segments preserving original commentary.`;
        trStep.finishedAt = new Date().toISOString();
      } catch (err) {
        trStep.status = 'failed';
        trStep.progress = 0;
        trStep.errorMessage = err instanceof Error ? err.message : 'Auto-transcription failed.';
        trStep.detail = trStep.errorMessage;
        trStep.finishedAt = new Date().toISOString();
      } finally {
        if (mp3Path && fs.existsSync(mp3Path)) {
          try {
            fs.unlinkSync(mp3Path);
          } catch {
            // Ignore cleanup failure
          }
        }
      }
    }

    if (!targetMedia || !transcript || transcript.segments.length === 0) {
      needsSourcePrompt = true;
      pushStep({
        id: newId('st'),
        agent: 'Video Ingestion Agent',
        tool: 'authorization_gate',
        title: targetMedia
          ? `Transcript needed for "${targetMedia.filename}"`
          : 'Waiting for an authorized video or transcript',
        status: 'needs_input',
        progress: 0,
        detail: targetMedia
          ? 'This uploaded video does not have a transcript yet. Open Transcript Studio or paste an SRT/transcript below to continue.'
          : 'Source rights check (not a crash): third-party YouTube URLs are never auto-downloaded. Upload your own MP4/MOV/MKV file or paste an SRT/transcript right below to analyze clips.',
      });
      notes.push(
        targetMedia
          ? `Paused: "${targetMedia.filename}" needs a transcript first.`
          : 'Paused for source rights: upload an authorized gameplay video or paste a transcript/SRT below to generate real clips. To only search YouTube videos, click "Find GTA 6 Hindi videos".'
      );
    } else {
      const intelStep = pushStep({
        id: newId('st'),
        agent: 'Clip Intelligence Agent',
        tool: store.settings.discovery.useGeminiFallback ? 'qwen3.5:4b / gemini-free-auto' : 'qwen3.5:4b',
        title: 'Analyze full transcript for gaming moments',
        status: 'running',
        progress: 50,
        detail: `Scanning ${transcript.segments.length} segments from ${targetMedia.filename}.`,
        startedAt: new Date().toISOString(),
      });
      try {
        const result = await runClipIntelligencePipeline({
          mediaId: targetMedia.id,
          segments: transcript.segments,
          requestedCount: parsed.requestedCount,
          minDurationSec: parsed.minDurationSec,
          maxDurationSec: parsed.maxDurationSec,
          category: parsed.category,
          language: parsed.language,
          minViralScore: store.settings.discovery.minViralScore,
          useGemmaSecondOpinion: store.settings.discovery.useGemmaSecondOpinion,
          useGeminiFallback: store.settings.discovery.useGeminiFallback,
          deduplicateOverlap: store.settings.discovery.deduplicateOverlap,
        });
        store.candidates.unshift(...result.candidates);
        candidateIds.push(...result.candidates.map((c) => c.id));
        shortageReason = result.shortageReason;

        intelStep.status = 'completed';
        intelStep.progress = 100;
        intelStep.detail = `Generated ${result.candidates.length} ranked clip candidate(s) using ${result.modelUsed}.`;
        intelStep.finishedAt = new Date().toISOString();

        pushStep({
          id: newId('st'),
          agent: 'Virality Evaluation Agent',
          tool: 'rubric_scorer_100',
          title: 'Score clips (20/20/15/15/10/10/10) & remove duplicates',
          status: 'completed',
          progress: 100,
          detail: result.shortageReason || `Ranked ${result.candidates.length} standalone clips.`,
          finishedAt: new Date().toISOString(),
        });

        notes.push(
          `Found ${result.candidates.length} scored clip candidate(s) from "${targetMedia.filename}" (${result.modelUsed}).`
        );
        if (result.shortageReason) notes.push(result.shortageReason);
      } catch (err) {
        intelStep.status = 'failed';
        intelStep.errorMessage = err instanceof Error ? err.message : 'Analysis failed.';
        intelStep.detail = intelStep.errorMessage;
        intelStep.finishedAt = new Date().toISOString();
        notes.push(`Clip intelligence failed: ${intelStep.errorMessage}`);
      }
    }
  }

  const anyFailed = steps.some((s) => s.status === 'failed');
  const status: AgentRun['status'] = needsSourcePrompt
    ? 'needs_source'
    : anyFailed && discoveredIds.length === 0 && candidateIds.length === 0
    ? 'failed'
    : anyFailed
    ? 'partial'
    : 'completed';

  const run: AgentRun = {
    id: runId,
    command,
    intent: parsed.intent,
    status,
    progress: status === 'completed' ? 100 : status === 'needs_source' ? 50 : 0,
    summary: notes.join(' ') || 'Command processed.',
    requestedCount: parsed.requestedCount,
    returnedCount: candidateIds.length || discoveredIds.length,
    shortageReason,
    steps,
    createdAt: now,
    updatedAt: new Date().toISOString(),
  };

  store.agentRuns.unshift(run);

  const agentMsg: AgentChatMessage = {
    id: newId('msg'),
    role: 'agent',
    text: run.summary,
    runId,
    discoveredVideoIds: discoveredIds.length ? discoveredIds : undefined,
    candidateIds: candidateIds.length ? candidateIds : undefined,
    permissionPrompt: needsSourcePrompt
      ? {
          message:
            'To protect creator rights and never bypass YouTube restrictions, please upload an authorized video file or import a timestamped SRT/transcript in My Video Library.',
          actionType: 'upload_source',
        }
      : undefined,
    createdAt: new Date().toISOString(),
  };
  store.chatMessages.push(agentMsg);
  saveStore(store);

  return { run, message: agentMsg };
}
