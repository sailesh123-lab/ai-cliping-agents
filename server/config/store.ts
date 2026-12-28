import crypto from 'crypto';
import fs from 'fs';
import { ENV, STATE_FILE } from './env.ts';
import type {
  ModelConfig,
  MonetizationTrackerState,
  StudioState,
  SystemSettings,
  ViralBlueprint,
} from '../../src/types.ts';

export const DEFAULT_MONETIZATION_TRACKER: MonetizationTrackerState = {
  ytSubscribers: 0,
  ytWatchHours: 0,
  ytShortsViews90d: 0,
  tiktokFollowers: 0,
  tiktokViews30d: 0,
  primaryNiche: 'AI Storytelling & Gaming',
  affiliateOrProductOffer: '',
};

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export const DEFAULT_MODEL_CONFIGS: ModelConfig[] = [
  {
    id: 'qwen',
    name: 'Qwen 3.5 4B',
    modelId: ENV.PRIMARY_LOCAL_MODEL,
    provider: 'local_openai',
    endpoint: ENV.LOCAL_LLM_BASE_URL,
    role: 'primary',
    enabled: true,
    temperature: 0.3,
    maxOutputTokens: 2048,
    timeoutSec: 90,
    retries: 1,
    lastStatus: 'unknown',
    lastMessage: 'Not tested yet',
  },
  {
    id: 'gemma',
    name: 'Gemma 4 E4B Q4_0',
    modelId: ENV.SECONDARY_LOCAL_MODEL,
    provider: 'local_openai',
    endpoint: ENV.LOCAL_LLM_BASE_URL,
    role: 'secondary',
    enabled: true,
    temperature: 0.25,
    maxOutputTokens: 1536,
    timeoutSec: 120,
    retries: 1,
    lastStatus: 'unknown',
    lastMessage: 'Optional second-opinion evaluator',
  },
  {
    id: 'gemini',
    name: 'Gemini Cloud Fallback (Auto)',
    modelId: 'gemini-3.5-flash-lite',
    provider: 'gemini',
    endpoint: 'server-side @google/genai',
    role: 'fallback',
    enabled: true,
    temperature: 0.3,
    maxOutputTokens: 4096,
    timeoutSec: 60,
    retries: 1,
    lastStatus: ENV.GEMINI_API_KEY ? 'connected' : 'unavailable',
    lastMessage: ENV.GEMINI_API_KEY ? 'Server key attached' : 'Not configured on server',
  },
];

export const DEFAULT_SETTINGS: SystemSettings = {
  localLlmBaseUrl: ENV.LOCAL_LLM_BASE_URL,
  singleLocalModelMode: true, // Intel i5 / 8 GB RAM safety default
  maxConcurrentJobs: 1,
  transcriptChunkChars: 4200,
  whisperModel: 'base',
  ffmpegPreset: 'veryfast',
  defaultAspectRatio: '9:16',
  defaultSubtitleStyle: 'gaming',
  maxUploadMb: ENV.MAX_UPLOAD_MB,
  discovery: {
    clipCount: 5,
    durationPreset: '30-45',
    minDurationSec: 20,
    maxDurationSec: 45,
    category: 'funny',
    language: 'hinglish',
    minViralScore: 60,
    useGemmaSecondOpinion: false,
    useGeminiFallback: true,
    deduplicateOverlap: true,
  },
  automation: {
    autoRenderBestClip: false,
    autoRenderTopN: 1,
    autoMinScore: 70,
    autoDownloadToDevice: false,
    autoSendToTelegram: false,
    autoQueueYouTubeDraft: true,
    autoQueueTikTokDraft: true,
    autoUploadTikTokOnProduce: false,
    defaultPrivacy: 'private',
    defaultTikTokPrivacy: 'SELF_ONLY',
    defaultTikTokMode: 'direct',
    bestEditZoom: 1.06,
    bestEditBurnSubtitles: true,
    bestEditHookOverlay: true,
  },
};

function createInitialState(): StudioState {
  const now = new Date().toISOString();
  return {
    projects: [
      {
        id: 'proj-gta-shorts',
        name: 'GTA 5 & GTA 6 Hindi Shorts',
        description: 'Gaming commentary discovery, funny reactions, unexpected NPC moments, and 9:16 Shorts production.',
        gameFocus: 'GTA 6 / GTA 5',
        createdAt: now,
      },
    ],
    channels: [],
    discoveredVideos: [],
    media: [],
    transcripts: [],
    candidates: [],
    exportedClips: [],
    youtubeQueue: [],
    tiktokQueue: [],
    stories: [],
    viralBlueprints: [],
    monetizationTracker: { ...DEFAULT_MONETIZATION_TRACKER },
    colabMcp: {
      enabled: false,
      url: (process.env.COLAB_MCP_URL || '').trim(),
      preferredTool: 'run_llm_analysis',
      lastStatus: 'unknown',
      lastMessage: 'Paste your Google Colab cloudflared MCP tunnel URL to offload heavy inference to 15 GB RAM.',
    },
    agentRuns: [],
    chatMessages: [
      {
        id: 'msg-welcome',
        role: 'agent',
        text:
          'Ready for gaming clip discovery and Shorts production. Try a command like "Find 5 GTA 6 Hindi gaming videos", paste a YouTube link to inspect metadata, or upload an authorized gameplay video to transcribe and cut real MP4 Shorts.',
        createdAt: now,
      },
    ],
    modelConfigs: DEFAULT_MODEL_CONFIGS.map((m) => ({ ...m })),
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as SystemSettings,
  };
}

let cachedState: StudioState | null = null;

export function getStore(): StudioState {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8')) as Partial<StudioState>;
      const initial = createInitialState();
      cachedState = {
        projects: raw.projects ?? initial.projects,
        channels: raw.channels ?? [],
        discoveredVideos: raw.discoveredVideos ?? [],
        media: raw.media ?? [],
        transcripts: raw.transcripts ?? [],
        candidates: raw.candidates ?? [],
        exportedClips: raw.exportedClips ?? [],
        youtubeQueue: raw.youtubeQueue ?? [],
        tiktokQueue: raw.tiktokQueue ?? [],
        stories: Array.isArray(raw.stories)
          ? raw.stories.filter((s) => Boolean(s && Array.isArray(s.scenes)))
          : [],
        viralBlueprints: Array.isArray(raw.viralBlueprints)
          ? raw.viralBlueprints.filter((b): b is ViralBlueprint => Boolean(b && Array.isArray(b.scenes)))
          : [],
        monetizationTracker: {
          ...DEFAULT_MONETIZATION_TRACKER,
          ...(raw.monetizationTracker ?? {}),
        },
        colabMcp: raw.colabMcp ?? initial.colabMcp,
        agentRuns: raw.agentRuns ?? [],
        chatMessages: raw.chatMessages?.length ? raw.chatMessages : initial.chatMessages,
        modelConfigs: raw.modelConfigs?.length ? raw.modelConfigs : initial.modelConfigs,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(raw.settings ?? {}),
          discovery: {
            ...DEFAULT_SETTINGS.discovery,
            ...(raw.settings?.discovery ?? {}),
          },
          automation: {
            ...DEFAULT_SETTINGS.automation,
            ...(raw.settings?.automation ?? {}),
          },
        },
      };
      return cachedState;
    }
  } catch (err) {
    console.error('State load error, resetting store:', err);
  }
  cachedState = createInitialState();
  saveStore(cachedState);
  return cachedState;
}

export function saveStore(state: StudioState): void {
  cachedState = state;
  const tmp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmp, STATE_FILE);
}
