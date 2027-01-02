export type ClipCategory =
  | 'funny'
  | 'unexpected'
  | 'story'
  | 'suspense'
  | 'reactions'
  | 'gameplay'
  | 'conversations'
  | 'mixed';

export type LanguageOption = 'hindi' | 'hinglish' | 'english' | 'auto';

export type SubtitleStylePreset = 'clean' | 'bold' | 'gaming' | 'minimal' | 'highlighted';

export type SourcePermissionStatus =
  | 'metadata_only'
  | 'permission_required'
  | 'authorized_upload'
  | 'authorized_transcript';

export interface Project {
  id: string;
  name: string;
  description: string;
  gameFocus: string;
  createdAt: string;
}

export interface GamingChannel {
  id: string;
  channelId: string;
  channelTitle: string;
  channelUrl: string;
  thumbnailUrl?: string;
  language: string;
  gameFocus: string;
  subscriberCount?: string;
  videoCount?: string;
  source: 'youtube_api' | 'tavily' | 'manual';
  notes: string;
  createdAt: string;
}

export interface DiscoveredVideo {
  id: string;
  videoId: string;
  youtubeUrl: string;
  title: string;
  channelName: string;
  channelId?: string;
  thumbnailUrl?: string;
  description: string;
  publishedAt: string;
  viewCount?: number;
  likeCount?: number;
  durationText?: string;
  language: string;
  category: string;
  discoverySource: 'youtube_api' | 'tavily' | 'google_search' | 'manual_url';
  permissionStatus: SourcePermissionStatus;
  inLibrary: boolean;
  linkedMediaId?: string;
  notes: string;
  createdAt: string;
}

export interface UploadedMedia {
  id: string;
  projectId?: string;
  sourceVideoId?: string;
  filename: string;
  storedFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  authorizedSource: boolean;
  ownershipNote: string;
  thumbnailUrl?: string;
  sourceType: 'upload' | 'transcript_only' | 'srt_import';
  status: 'ready' | 'transcribing' | 'analyzing' | 'analyzed' | 'error';
  createdAt: string;
}

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string;
  words?: TranscriptWord[];
}

export interface Transcript {
  id: string;
  mediaId: string;
  language: string;
  engine: string;
  fullText: string;
  segments: TranscriptSegment[];
  createdAt: string;
}

export interface ViralScoreBreakdown {
  hookStrength: number; // max 20
  entertainment: number; // max 20
  curiosity: number; // max 15
  retentionPotential: number; // max 15
  emotionalImpact: number; // max 10
  relatability: number; // max 10
  standaloneClarity: number; // max 10
}

export interface ClipCandidate {
  id: string;
  mediaId?: string;
  sourceVideoId?: string;
  clipNumber: number;
  title: string;
  hookLine: string;
  category: ClipCategory;
  language: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  originalDialogue: string;
  viralScore: number; // 0-100
  confidenceScore: number; // 0-100
  breakdown: ViralScoreBreakdown;
  explanation: string;
  weaknesses: string;
  editingSuggestions: string;
  gemmaReview?: string;
  modelUsed: string;
  thumbnailUrl?: string;
  status: 'pending' | 'approved' | 'rejected' | 'rendered';
  exportedClipId?: string;
  createdAt: string;
}

export interface ExportedClip {
  id: string;
  candidateId?: string;
  mediaId?: string;
  title: string;
  filename: string;
  downloadUrl: string;
  srtUrl?: string;
  vttUrl?: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  width: number;
  height: number;
  aspectRatio: '9:16' | '16:9' | '1:1';
  subtitleStyle: SubtitleStylePreset;
  textOverlay: string;
  fileSizeBytes: number;
  renderedWith: 'ffmpeg' | 'browser';
  isBrowserOnly?: boolean;
  mimeType?: string;
  status: 'completed' | 'failed';
  errorMessage?: string;
  telegramSentAt?: string;
  telegramStatus?: string;
  youtubeUploadId?: string;
  tiktokUploadId?: string;
  createdAt: string;
}

export type YouTubeUploadFormat = 'short' | 'long';

export interface YouTubeUploadRecord {
  id: string;
  exportedClipId?: string;
  mediaId?: string;
  sourceLabel?: string;
  candidateId?: string;
  uploadFormat?: YouTubeUploadFormat;
  title: string;
  description: string;
  hashtags: string[];
  categoryId: string; // '20' = Gaming
  privacyStatus: 'private' | 'unlisted' | 'public';
  status: 'awaiting_approval' | 'uploading' | 'uploaded' | 'failed';
  youtubeVideoId?: string;
  youtubeUrl?: string;
  errorMessage?: string;
  approvedAt?: string;
  uploadedAt?: string;
  createdAt: string;
}

export type TikTokPrivacyLevel =
  | 'SELF_ONLY'
  | 'MUTUAL_FOLLOW_FRIENDS'
  | 'FOLLOWER_OF_CREATOR'
  | 'PUBLIC_TO_EVERYONE';

export interface TikTokUploadRecord {
  id: string;
  exportedClipId: string;
  candidateId?: string;
  caption: string;
  hashtags: string[];
  privacyLevel: TikTokPrivacyLevel;
  uploadMode: 'direct' | 'inbox';
  status: 'awaiting_approval' | 'uploading' | 'uploaded' | 'failed';
  publishId?: string;
  errorMessage?: string;
  approvedAt?: string;
  uploadedAt?: string;
  createdAt: string;
}

export interface AutomationSettings {
  autoRenderBestClip: boolean;
  autoRenderTopN: number;
  autoMinScore: number;
  autoDownloadToDevice: boolean;
  autoSendToTelegram: boolean;
  autoQueueYouTubeDraft: boolean;
  autoQueueTikTokDraft: boolean;
  autoUploadTikTokOnProduce: boolean;
  defaultPrivacy: 'private' | 'unlisted' | 'public';
  defaultTikTokPrivacy: TikTokPrivacyLevel;
  defaultTikTokMode: 'direct' | 'inbox';
  bestEditZoom: number;
  bestEditBurnSubtitles: boolean;
  bestEditHookOverlay: boolean;
}

export interface AgentTaskStep {
  id: string;
  agent:
    | 'Master Orchestrator'
    | 'Internet Research Agent'
    | 'Video Ingestion Agent'
    | 'Transcription Agent'
    | 'Clip Intelligence Agent'
    | 'Virality Evaluation Agent'
    | 'Clip Production Agent';
  tool: string;
  title: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'needs_input' | 'cancelled';
  progress: number;
  detail: string;
  errorMessage?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface AgentRun {
  id: string;
  command: string;
  intent: 'discover' | 'analyze' | 'discover_and_analyze' | 'render' | 'general';
  status: 'running' | 'completed' | 'partial' | 'needs_source' | 'failed' | 'cancelled';
  progress: number;
  summary: string;
  requestedCount?: number;
  returnedCount?: number;
  shortageReason?: string;
  steps: AgentTaskStep[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  runId?: string;
  permissionPrompt?: {
    message: string;
    actionType: 'upload_source' | 'approve_clips';
  };
  discoveredVideoIds?: string[];
  candidateIds?: string[];
  createdAt: string;
}

export interface ModelConfig {
  id: 'qwen' | 'gemma' | 'gemini';
  name: string;
  modelId: string;
  provider: 'local_openai' | 'gemini';
  endpoint: string;
  role: 'primary' | 'secondary' | 'fallback';
  enabled: boolean;
  temperature: number;
  maxOutputTokens: number;
  timeoutSec: number;
  retries: number;
  lastStatus?: 'unknown' | 'connected' | 'unavailable';
  lastMessage?: string;
  lastCheckedAt?: string;
}

export interface DiscoverySettings {
  clipCount: number;
  durationPreset: '10-20' | '20-30' | '30-45' | '45-60' | 'custom';
  minDurationSec: number;
  maxDurationSec: number;
  category: ClipCategory;
  language: LanguageOption;
  minViralScore: number;
  useGemmaSecondOpinion: boolean;
  useGeminiFallback: boolean;
  deduplicateOverlap: boolean;
}

export interface SystemSettings {
  localLlmBaseUrl: string;
  singleLocalModelMode: boolean;
  maxConcurrentJobs: number;
  transcriptChunkChars: number;
  whisperModel: 'tiny' | 'base' | 'small';
  ffmpegPreset: 'ultrafast' | 'veryfast' | 'fast';
  defaultAspectRatio: '9:16' | '16:9' | '1:1';
  defaultSubtitleStyle: SubtitleStylePreset;
  maxUploadMb: number;
  discovery: DiscoverySettings;
  automation: AutomationSettings;
}

export interface ColabMcpConfig {
  enabled: boolean;
  url: string;
  preferredTool: string;
  lastStatus?: 'unknown' | 'connected' | 'unavailable';
  lastMessage?: string;
  ramTotalMb?: number;
  ramFreeMb?: number;
  gpuName?: string;
  latencyMs?: number;
  tools?: string[];
  lastCheckedAt?: string;
}

export type StoryArtStyle =
  | 'cinematic_photo'
  | 'unreal_3d'
  | 'comic_neon'
  | 'anime_sunset'
  | 'pixel_retro'
  | 'minimal_flat'
  | 'mystery_dark'
  | 'watercolor_story'
  | 'paper_cutout';

export interface FreeImageModelInfo {
  id: string;
  label: string;
  provider: string;
  costNote: string;
  requiresEnv?: string;
  configured: boolean;
  description: string;
  speedNote: string;
  featured?: boolean;
}

export type StoryCameraMotion = 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right';

export type StoryCharacterPose = 'standing' | 'running' | 'surprised' | 'talking' | 'celebrating' | 'sneaking';

export interface StoryScene {
  id: string;
  sceneNumber: number;
  narration: string;
  caption: string;
  visualDescription: string;
  backgroundType: 'city' | 'forest' | 'room' | 'highway' | 'rooftop' | 'arcade';
  characterPose: StoryCharacterPose;
  cameraMotion: StoryCameraMotion;
  primaryColor: string;
  accentColor: string;
  durationSec: number;
  customImageDataUrl?: string;
}

export type StoryVoiceName = import('./constants/voices').StoryVoiceId;

export type StoryVoiceStyle =
  | 'energetic'
  | 'dramatic'
  | 'funny'
  | 'calm'
  | 'suspense'
  | 'hype_gamer'
  | 'news_anchor'
  | 'whisper_mystery'
  | 'motivational'
  | 'kids_storybook';

export interface StoryProject {
  id: string;
  title: string;
  prompt: string;
  language: LanguageOption;
  artStyle: StoryArtStyle;
  voice: StoryVoiceName;
  voiceStyle?: StoryVoiceStyle;
  voiceEnabled?: boolean;
  aspectRatio: '9:16' | '16:9';
  targetDurationSec: number;
  scenes: StoryScene[];
  exportedClipId?: string;
  imageWarnings?: string[];
  createdAt: string;
}

export type ViralPlatformTarget = 'both_short' | 'tiktok_rewards_60plus' | 'youtube_long';

export type MonetizationGoal = 'adsense_rpm' | 'tiktok_rewards' | 'affiliate_product' | 'sponsorship';

export interface ViralRetentionBeat {
  timeRange: string;
  beatName: string;
  goal: string;
}

export interface ViralMonetizationStrategy {
  primaryMethod: string;
  estimatedRpmRange: string;
  originalityChecklist: string[];
  brandDealAngle: string;
}

export interface ViralBlueprint {
  id: string;
  topic: string;
  nicheLabel: string;
  language: LanguageOption;
  artStyle: StoryArtStyle;
  platformTarget: ViralPlatformTarget;
  monetizationGoal: MonetizationGoal;
  aspectRatio: '9:16' | '16:9';
  recommendedDurationSec: number;
  title: string;
  hookLine: string;
  visualHookPrompt: string;
  youtubeTitleVariants: string[];
  youtubeDescription: string;
  youtubeTags: string[];
  tiktokCaption: string;
  tiktokHashtags: string[];
  pinnedCommentCta: string;
  thumbnailConcept: string;
  monetizationStrategy: ViralMonetizationStrategy;
  retentionBeats: ViralRetentionBeat[];
  scenes: StoryScene[];
  linkedStoryId?: string;
  exportedClipId?: string;
  createdAt: string;
}

export interface ViralOptimizationResult {
  hookRewrite: string;
  youtubeTitles: string[];
  youtubeDescription: string;
  youtubeHashtags: string[];
  tiktokCaption: string;
  tiktokHashtags: string[];
  pinnedCommentCta: string;
  monetizationNotes: string[];
  policySafetyStatus: 'pass' | 'caution';
  policySafetyNotes: string[];
}

export interface MonetizationTrackerState {
  ytSubscribers: number;
  ytWatchHours: number;
  ytShortsViews90d: number;
  tiktokFollowers: number;
  tiktokViews30d: number;
  primaryNiche: string;
  affiliateOrProductOffer: string;
}

export interface IntegrationStatus {
  tavilyConfigured: boolean;
  youtubeConfigured: boolean;
  geminiConfigured: boolean;
  groqConfigured?: boolean;
  mistralConfigured?: boolean;
  kokoroConfigured?: boolean;
  pollinationsConfigured?: boolean;
  klingConfigured?: boolean;
  telegramConfigured: boolean;
  youtubeUploadConfigured: boolean;
  tiktokConfigured: boolean;
  tiktokClientConfigured: boolean;
  colabMcpConfigured: boolean;
  localLlmBaseUrl: string;
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  memoryTotalMb: number;
  memoryFreeMb: number;
}

export interface StudioState {
  projects: Project[];
  channels: GamingChannel[];
  discoveredVideos: DiscoveredVideo[];
  media: UploadedMedia[];
  transcripts: Transcript[];
  candidates: ClipCandidate[];
  exportedClips: ExportedClip[];
  youtubeQueue: YouTubeUploadRecord[];
  tiktokQueue: TikTokUploadRecord[];
  stories: StoryProject[];
  viralBlueprints?: ViralBlueprint[];
  monetizationTracker?: MonetizationTrackerState;
  colabMcp: ColabMcpConfig;
  agentRuns: AgentRun[];
  chatMessages: AgentChatMessage[];
  modelConfigs: ModelConfig[];
  settings: SystemSettings;
  integrations?: IntegrationStatus;
}

export interface BlueprintFileInfo {
  path: string;
  group: string;
  sizeBytes: number;
}

export type ThemeMode = 'dark' | 'light';
export type AccentColor = 'orange' | 'cobalt' | 'emerald' | 'rose';
export type FontSizePreference = 'small' | 'medium' | 'large';
export type FontFamilyPreference = 'jakarta' | 'manrope' | 'system' | 'mono';
export type DensityMode = 'comfortable' | 'compact';
export type SidebarMode = 'expanded' | 'compact';
export type SidebarPosition = 'left' | 'right';
export type UiLanguagePreference = 'english' | 'hinglish' | 'hindi';

export interface DashboardWidgetPrefs {
  showHero: boolean;
  showKpis: boolean;
  showPipelineChart: boolean;
  showShortcuts: boolean;
  showRecentRuns: boolean;
  showTopCandidates: boolean;
}

export interface UserPreferences {
  theme: ThemeMode;
  themeId: string;
  accentColor: AccentColor;
  customAccentHex?: string;
  customBgHex?: string;
  fontSize: FontSizePreference;
  fontFamily: FontFamilyPreference;
  density: DensityMode;
  sidebarMode: SidebarMode;
  sidebarPosition: SidebarPosition;
  animationsEnabled: boolean;
  language: UiLanguagePreference;
  defaultAspectRatio: '9:16' | '16:9' | '1:1';
  defaultCaptionStyle: SubtitleStylePreset;
  defaultExportQuality: '720p' | '1080p';
  notificationsEnabled: boolean;
  widgets: DashboardWidgetPrefs;
  updatedAt?: string;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'dark',
  themeId: 'midnight-pro',
  accentColor: 'orange',
  customAccentHex: '',
  customBgHex: '',
  fontSize: 'medium',
  fontFamily: 'jakarta',
  density: 'comfortable',
  sidebarMode: 'expanded',
  sidebarPosition: 'left',
  animationsEnabled: true,
  language: 'english',
  defaultAspectRatio: '9:16',
  defaultCaptionStyle: 'gaming',
  defaultExportQuality: '1080p',
  notificationsEnabled: true,
  widgets: {
    showHero: true,
    showKpis: true,
    showPipelineChart: true,
    showShortcuts: true,
    showRecentRuns: true,
    showTopCandidates: true,
  },
};


