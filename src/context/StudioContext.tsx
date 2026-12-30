import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  clearYouTubeAccessToken,
  getYouTubeAccessToken,
  initYouTubeAuth,
  signInWithGoogleForYouTube,
  signOutYouTubeGoogle,
} from '../auth/youtubeAuth';
import type {
  AgentChatMessage,
  AgentRun,
  ClipCandidate,
  ClipCategory,
  ColabMcpConfig,
  DiscoveredVideo,
  ExportedClip,
  FreeImageModelInfo,
  GamingChannel,
  LanguageOption,
  ModelConfig,
  MonetizationGoal,
  MonetizationTrackerState,
  StoryArtStyle,
  StoryProject,
  StoryScene,
  StoryVoiceStyle,
  StudioState,
  SubtitleStylePreset,
  SystemSettings,
  Transcript,
  TranscriptSegment,
  UploadedMedia,
  ViralBlueprint,
  ViralOptimizationResult,
  ViralPlatformTarget,
  YouTubeUploadRecord,
} from '../types';

function triggerBrowserDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface StudioContextValue {
  state: StudioState | null;
  loading: boolean;
  error: string | null;
  activeMediaId: string | null;
  activeCandidateId: string | null;
  setActiveMediaId: (id: string | null) => void;
  setActiveCandidateId: (id: string | null) => void;
  toasts: ToastItem[];
  toast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  refreshState: () => Promise<void>;
  sendAgentCommand: (command: string, mediaId?: string) => Promise<{ run: AgentRun; message: AgentChatMessage }>;
  cancelAgentRun: (runId: string) => Promise<void>;
  searchGamingVideos: (payload: {
    query: string;
    order: 'relevance' | 'date' | 'viewCount';
    language: LanguageOption;
    gamingCategory: boolean;
    maxResults: number;
    useTavily: boolean;
  }) => Promise<{ videos: DiscoveredVideo[]; channels: GamingChannel[]; sourcesUsed: string[]; warnings: string[] }>;
  inspectYouTubeUrl: (youtubeUrl: string) => Promise<DiscoveredVideo>;
  addVideoToLibrary: (id: string) => Promise<void>;
  deleteDiscoveredVideo: (id: string) => Promise<void>;
  addChannel: (payload: {
    channelTitle: string;
    channelUrl: string;
    language: string;
    gameFocus: string;
    notes: string;
  }) => Promise<void>;
  deleteChannel: (id: string) => Promise<void>;
  uploadVideoFile: (formData: FormData) => Promise<UploadedMedia>;
  importTranscript: (payload: {
    title: string;
    content: string;
    format: 'text' | 'srt';
    language: LanguageOption;
    authorizedSource: boolean;
    ownershipNote: string;
    sourceVideoId?: string;
  }) => Promise<{ media: UploadedMedia; transcript: Transcript }>;
  deleteMedia: (id: string) => Promise<void>;
  transcribeMedia: (
    mediaId: string,
    language: LanguageOption,
    maxSeconds?: number
  ) => Promise<{ transcript: Transcript; srtUrl: string; vttUrl: string }>;
  saveTranscript: (mediaId: string, language: string, segments: TranscriptSegment[]) => Promise<void>;
  analyzeCandidates: (payload: {
    mediaId: string;
    requestedCount: number;
    minDurationSec: number;
    maxDurationSec: number;
    category: ClipCategory;
    language: LanguageOption;
    minViralScore: number;
    useGemmaSecondOpinion: boolean;
    useGeminiFallback: boolean;
    deduplicateOverlap: boolean;
  }) => Promise<{
    candidates: ClipCandidate[];
    modelUsed: string;
    shortageReason?: string;
    gemmaNote?: string;
    autoProduced?: {
      exported: ExportedClip[];
      youtubeDrafts: YouTubeUploadRecord[];
      telegramResults: Array<{ exportId: string; ok: boolean; message: string }>;
      skippedReason?: string;
    };
  }>;
  updateCandidate: (
    id: string,
    patch: Partial<Pick<ClipCandidate, 'title' | 'startSec' | 'endSec' | 'status'>>
  ) => Promise<void>;
  deleteCandidate: (id: string) => Promise<void>;
  renderClip: (payload: {
    mediaId: string;
    candidateId?: string;
    title: string;
    startSec: number;
    endSec: number;
    aspectRatio: '9:16' | '16:9' | '1:1';
    cropOffsetX: number;
    zoom: number;
    subtitleStyle: SubtitleStylePreset;
    textOverlay: string;
    burnSubtitles: boolean;
  }) => Promise<ExportedClip>;
  autoProduceBest: (topN?: number, candidateIds?: string[]) => Promise<{
    exported: ExportedClip[];
    youtubeDrafts: YouTubeUploadRecord[];
    telegramResults: Array<{ exportId: string; ok: boolean; message: string }>;
    skippedReason?: string;
  }>;
  sendExportToTelegram: (exportId: string) => Promise<{ ok: boolean; message: string }>;
  queueClipForYouTube: (payload: {
    exportedClipId?: string;
    mediaId?: string;
    uploadFormat?: 'short' | 'long';
    privacyStatus?: 'private' | 'unlisted' | 'public';
  }) => Promise<YouTubeUploadRecord>;
  updateYouTubeDraft: (
    id: string,
    patch: Partial<
      Pick<YouTubeUploadRecord, 'title' | 'description' | 'hashtags' | 'privacyStatus' | 'uploadFormat'>
    >
  ) => Promise<void>;
  approveYouTubeUpload: (id: string) => Promise<{ ok: boolean; error?: string; authError?: boolean }>;
  deleteYouTubeDraft: (id: string) => Promise<void>;
  youtubeAuthUser: User | null;
  youtubeAccessToken: string | null;
  youtubeChannelTitle: string | null;
  youtubeAuthBusy: boolean;
  youtubeAuthError: string | null;
  signInYouTube: () => Promise<void>;
  signOutYouTube: () => Promise<void>;
  localExports: ExportedClip[];
  addLocalExport: (clip: ExportedClip) => void;
  deleteExport: (id: string) => Promise<void>;
  updateModelConfig: (id: ModelConfig['id'], patch: Partial<ModelConfig>) => Promise<void>;
  testModelConfig: (id: ModelConfig['id']) => Promise<{ ok: boolean; message: string }>;
  testIntegration: (
    service:
      | 'tavily'
      | 'youtube'
      | 'gemini'
      | 'groq'
      | 'mistral'
      | 'kokoro_tts'
      | 'pollinations'
      | 'kling'
      | 'local_llm'
      | 'ffmpeg'
      | 'telegram'
      | 'youtube_upload'
      | 'colab_mcp'
  ) => Promise<{
    ok: boolean;
    message: string;
    channelTitle?: string;
    authError?: boolean;
  }>;
  updateColabMcp: (patch: Partial<Pick<ColabMcpConfig, 'enabled' | 'url' | 'preferredTool'>>) => Promise<ColabMcpConfig>;
  testColabMcp: (url?: string) => Promise<{
    ok: boolean;
    message: string;
    colabMcp: ColabMcpConfig;
  }>;
  generateStory: (payload: {
    prompt: string;
    language: LanguageOption;
    artStyle: StoryArtStyle;
    targetDurationSec: number;
    voice: StoryProject['voice'];
    voiceStyle: StoryVoiceStyle;
    voiceEnabled: boolean;
    aspectRatio: '9:16' | '16:9';
    imageModelId?: string;
    autoGenerateImages?: boolean;
  }) => Promise<StoryProject>;
  previewStoryVoice: (payload: {
    text: string;
    voice: StoryProject['voice'];
    voiceStyle: StoryVoiceStyle;
    language: LanguageOption;
  }) => Promise<{ audioBase64: string; mimeType: 'audio/wav' | 'audio/mpeg'; voice: string }>;
  updateStory: (
    id: string,
    patch: Partial<
      Pick<
        StoryProject,
        'title' | 'language' | 'artStyle' | 'voice' | 'voiceStyle' | 'voiceEnabled' | 'aspectRatio' | 'scenes'
      >
    >
  ) => Promise<StoryProject>;
  renderStory: (
    id: string,
    payload: {
      voice: StoryProject['voice'];
      voiceStyle: StoryVoiceStyle;
      voiceEnabled: boolean;
      aspectRatio: '9:16' | '16:9';
      language: LanguageOption;
      scenes: Array<StoryScene & { frameDataUrl: string }>;
    }
  ) => Promise<{
    story: StoryProject;
    exported: ExportedClip;
    narrationGenerated: boolean;
    voiceWarnings: string[];
  }>;
  renderCustomStory: (formData: FormData) => Promise<{ exported: ExportedClip; hasAudio: boolean }>;
  autoPlanStory: (formData: FormData) => Promise<{
    mode: 'images' | 'audio' | 'prompt' | 'images_audio';
    story: StoryProject;
    transcript: string;
    audioDurationSec: number | null;
    imageWarnings: string[];
    imageModelUsed: string;
  }>;
  listImageModels: () => Promise<FreeImageModelInfo[]>;
  generateSceneImage: (payload: {
    modelId: string;
    prompt: string;
    artStyle: string;
    aspectRatio: '9:16' | '16:9';
    seed?: number;
  }) => Promise<{ ok: boolean; dataUrl?: string; modelUsed: string; message: string; queued?: boolean }>;
  deleteStory: (id: string) => Promise<void>;
  generateViralBlueprint: (payload: {
    topic: string;
    nicheId: string;
    platformTarget: ViralPlatformTarget;
    monetizationGoal: MonetizationGoal;
    language: LanguageOption;
    artStyle: StoryArtStyle;
    targetDurationSec?: number;
    autoGenerateImages?: boolean;
    imageModelId?: string;
    createStoryProject?: boolean;
    voice?: StoryProject['voice'];
    voiceStyle?: StoryVoiceStyle;
  }) => Promise<{ blueprint: ViralBlueprint; story?: StoryProject; imageWarnings: string[] }>;
  deleteViralBlueprint: (id: string) => Promise<void>;
  optimizeGrowthMetadata: (payload: {
    titleOrTopic: string;
    scriptOrTranscript?: string;
    exportedClipId?: string;
    language: LanguageOption;
    platformTarget: ViralPlatformTarget;
    monetizationGoal: MonetizationGoal;
  }) => Promise<ViralOptimizationResult>;
  saveMonetizationTracker: (patch: Partial<MonetizationTrackerState>) => Promise<MonetizationTrackerState>;
  saveSettings: (patch: Partial<SystemSettings>) => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: init?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...init,
  });
  const rawText = await res.text();
  let data: (T & { error?: string }) | null = null;
  if (rawText.trim()) {
    try {
      data = JSON.parse(rawText) as T & { error?: string };
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Server returned an unexpected response while processing your request. Please retry.');
  }
  return data;
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<StudioState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeMediaId, setActiveMediaId] = useState<string | null>(null);
  const [activeCandidateId, setActiveCandidateId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [localExports, setLocalExports] = useState<ExportedClip[]>([]);
  const [youtubeAuthUser, setYoutubeAuthUser] = useState<User | null>(null);
  const [youtubeAccessToken, setYoutubeAccessToken] = useState<string | null>(null);
  const [youtubeChannelTitle, setYoutubeChannelTitle] = useState<string | null>(null);
  const [youtubeAuthBusy, setYoutubeAuthBusy] = useState(false);
  const [youtubeAuthError, setYoutubeAuthError] = useState<string | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
      window.setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast]
  );

  const refreshState = useCallback(async () => {
    try {
      const data = await apiJson<StudioState>('/api/state');
      const safeData: StudioState = {
        ...data,
        stories: Array.isArray(data.stories)
          ? data.stories.filter((s) => Boolean(s && Array.isArray(s.scenes)))
          : [],
        viralBlueprints: Array.isArray(data.viralBlueprints)
          ? data.viralBlueprints.filter((b) => Boolean(b && Array.isArray(b.scenes)))
          : [],
      };
      setState(safeData);
      setError(null);
      setActiveMediaId((prev) =>
        prev && safeData.media.some((m) => m.id === prev) ? prev : safeData.media[0]?.id ?? null
      );
      setActiveCandidateId((prev) =>
        prev && safeData.candidates.some((c) => c.id === prev) ? prev : safeData.candidates[0]?.id ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach studio server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  useEffect(() => {
    const unsubscribe = initYouTubeAuth(
      (signedInUser, accessToken) => {
        setYoutubeAuthUser(signedInUser);
        setYoutubeAccessToken(accessToken);
        setYoutubeAuthError(null);
      },
      () => {
        setYoutubeAuthUser(null);
        setYoutubeAccessToken(null);
        setYoutubeChannelTitle(null);
      }
    );
    return unsubscribe;
  }, []);

  const signInYouTube = useCallback(async () => {
    setYoutubeAuthBusy(true);
    setYoutubeAuthError(null);
    try {
      const { user, accessToken } = await signInWithGoogleForYouTube();
      setYoutubeAuthUser(user);
      setYoutubeAccessToken(accessToken);
      try {
        const res = await fetch('/api/integrations/test/youtube_upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
        });
        const info = (await res.json()) as { ok: boolean; message: string; channelTitle?: string };
        if (info.channelTitle) setYoutubeChannelTitle(info.channelTitle);
        toast(info.message || 'Signed in with Google for YouTube uploads.', info.ok ? 'success' : 'info');
      } catch {
        toast('Signed in with Google for YouTube uploads.', 'success');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked. Please allow pop-ups and try again.';
      setYoutubeAuthError(msg);
      toast(msg, 'error');
    } finally {
      setYoutubeAuthBusy(false);
    }
  }, [toast]);

  const signOutYouTube = useCallback(async () => {
    setYoutubeAuthBusy(true);
    try {
      await signOutYouTubeGoogle();
      setYoutubeAuthUser(null);
      setYoutubeAccessToken(null);
      setYoutubeChannelTitle(null);
      setYoutubeAuthError(null);
      toast('Signed out of YouTube account.', 'info');
    } finally {
      setYoutubeAuthBusy(false);
    }
  }, [toast]);

  const sendAgentCommand = useCallback(
    async (command: string, mediaId?: string) => {
      const data = await apiJson<{ run: AgentRun; message: AgentChatMessage }>('/api/agent/command', {
        method: 'POST',
        body: JSON.stringify({ command, mediaId }),
      });
      await refreshState();
      return data;
    },
    [refreshState]
  );

  const cancelAgentRun = useCallback(
    async (runId: string) => {
      await apiJson(`/api/agent/runs/${runId}/cancel`, { method: 'POST' });
      await refreshState();
      toast('Agent run cancelled.', 'info');
    },
    [refreshState, toast]
  );

  const searchGamingVideos = useCallback(
    async (payload: Parameters<StudioContextValue['searchGamingVideos']>[0]) => {
      const res = await apiJson<{
        videos: DiscoveredVideo[];
        channels: GamingChannel[];
        sourcesUsed: string[];
        warnings: string[];
      }>('/api/research/search', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshState();
      return res;
    },
    [refreshState]
  );

  const inspectYouTubeUrl = useCallback(
    async (youtubeUrl: string) => {
      const vid = await apiJson<DiscoveredVideo>('/api/research/inspect', {
        method: 'POST',
        body: JSON.stringify({ youtubeUrl }),
      });
      await refreshState();
      return vid;
    },
    [refreshState]
  );

  const addVideoToLibrary = useCallback(
    async (id: string) => {
      await apiJson(`/api/research/videos/${id}/library`, { method: 'POST' });
      await refreshState();
      toast('Video reference added to library.', 'success');
    },
    [refreshState, toast]
  );

  const deleteDiscoveredVideo = useCallback(
    async (id: string) => {
      await apiJson(`/api/research/videos/${id}`, { method: 'DELETE' });
      await refreshState();
      toast('Removed discovered video.', 'info');
    },
    [refreshState, toast]
  );

  const addChannel = useCallback(
    async (payload: Parameters<StudioContextValue['addChannel']>[0]) => {
      await apiJson('/api/channels', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshState();
      toast('Gaming channel saved.', 'success');
    },
    [refreshState, toast]
  );

  const deleteChannel = useCallback(
    async (id: string) => {
      await apiJson(`/api/channels/${id}`, { method: 'DELETE' });
      await refreshState();
      toast('Channel removed.', 'info');
    },
    [refreshState, toast]
  );

  const uploadVideoFile = useCallback(
    async (formData: FormData) => {
      const media = await apiJson<UploadedMedia>('/api/media/upload', {
        method: 'POST',
        body: formData,
      });
      await refreshState();
      setActiveMediaId(media.id);
      toast(`Uploaded ${media.filename}`, 'success');
      return media;
    },
    [refreshState, toast]
  );

  const importTranscript = useCallback(
    async (payload: Parameters<StudioContextValue['importTranscript']>[0]) => {
      const res = await apiJson<{ media: UploadedMedia; transcript: Transcript }>(
        '/api/media/transcript',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      await refreshState();
      setActiveMediaId(res.media.id);
      toast('Authorized transcript imported.', 'success');
      return res;
    },
    [refreshState, toast]
  );

  const deleteMedia = useCallback(
    async (id: string) => {
      await apiJson(`/api/media/${id}`, { method: 'DELETE' });
      await refreshState();
      toast('Media removed from library.', 'info');
    },
    [refreshState, toast]
  );

  const transcribeMedia = useCallback(
    async (mediaId: string, language: LanguageOption, maxSeconds = 180) => {
      const res = await apiJson<{ transcript: Transcript; srtUrl: string; vttUrl: string }>(
        '/api/transcripts/transcribe',
        {
          method: 'POST',
          body: JSON.stringify({ mediaId, language, maxSeconds }),
        }
      );
      await refreshState();
      toast('Audio transcribed (original language preserved).', 'success');
      return res;
    },
    [refreshState, toast]
  );

  const saveTranscript = useCallback(
    async (mediaId: string, language: string, segments: TranscriptSegment[]) => {
      await apiJson(`/api/transcripts/${mediaId}`, {
        method: 'PUT',
        body: JSON.stringify({ language, segments }),
      });
      await refreshState();
      toast('Transcript & SRT/VTT updated.', 'success');
    },
    [refreshState, toast]
  );

  const analyzeCandidates = useCallback(
    async (payload: Parameters<StudioContextValue['analyzeCandidates']>[0]) => {
      const res = await apiJson<{
        candidates: ClipCandidate[];
        modelUsed: string;
        shortageReason?: string;
        gemmaNote?: string;
        autoProduced?: {
          exported: ExportedClip[];
          youtubeDrafts: YouTubeUploadRecord[];
          telegramResults: Array<{ exportId: string; ok: boolean; message: string }>;
          skippedReason?: string;
        };
      }>('/api/candidates/analyze', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshState();
      if (res.candidates[0]) setActiveCandidateId(res.candidates[0].id);
      if (res.autoProduced?.exported.length && state?.settings.automation?.autoDownloadToDevice) {
        for (const clip of res.autoProduced.exported) {
          triggerBrowserDownload(clip.downloadUrl, clip.filename);
        }
      }
      return res;
    },
    [refreshState, state?.settings.automation?.autoDownloadToDevice]
  );

  const updateCandidate = useCallback(
    async (
      id: string,
      patch: Partial<Pick<ClipCandidate, 'title' | 'startSec' | 'endSec' | 'status'>>
    ) => {
      await apiJson(`/api/candidates/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await refreshState();
    },
    [refreshState]
  );

  const deleteCandidate = useCallback(
    async (id: string) => {
      await apiJson(`/api/candidates/${id}`, { method: 'DELETE' });
      await refreshState();
      toast('Candidate removed.', 'info');
    },
    [refreshState, toast]
  );

  const renderClip = useCallback(
    async (payload: Parameters<StudioContextValue['renderClip']>[0]) => {
      const exported = await apiJson<ExportedClip>('/api/render', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshState();
      if (state?.settings.automation?.autoDownloadToDevice) {
        triggerBrowserDownload(exported.downloadUrl, exported.filename);
      }
      toast(`Exported MP4 ready: ${exported.filename}`, 'success');
      return exported;
    },
    [refreshState, state?.settings.automation?.autoDownloadToDevice, toast]
  );

  const autoProduceBest = useCallback(
    async (topN = 1, candidateIds?: string[]) => {
      const res = await apiJson<{
        exported: ExportedClip[];
        youtubeDrafts: YouTubeUploadRecord[];
        telegramResults: Array<{ exportId: string; ok: boolean; message: string }>;
        skippedReason?: string;
      }>('/api/exports/auto-produce', {
        method: 'POST',
        body: JSON.stringify({ topN, candidateIds }),
      });
      await refreshState();
      if (res.exported.length > 0 && state?.settings.automation?.autoDownloadToDevice) {
        for (const clip of res.exported) {
          triggerBrowserDownload(clip.downloadUrl, clip.filename);
        }
      }
      return res;
    },
    [refreshState, state?.settings.automation?.autoDownloadToDevice]
  );

  const sendExportToTelegram = useCallback(
    async (exportId: string) => {
      const res = await fetch(`/api/exports/${exportId}/send-telegram`, { method: 'POST' });
      const data = (await res.json()) as { ok: boolean; message: string };
      await refreshState();
      toast(data.message, data.ok ? 'success' : 'error');
      return data;
    },
    [refreshState, toast]
  );

  const queueClipForYouTube = useCallback(
    async (payload: {
      exportedClipId?: string;
      mediaId?: string;
      uploadFormat?: 'short' | 'long';
      privacyStatus?: 'private' | 'unlisted' | 'public';
    }) => {
      const record = await apiJson<YouTubeUploadRecord>('/api/youtube-queue', {
        method: 'POST',
        body: JSON.stringify({
          privacyStatus: 'private',
          ...payload,
        }),
      });
      await refreshState();
      const fmtLabel = (record.uploadFormat || payload.uploadFormat) === 'long' ? 'Long Video' : 'YouTube Short';
      toast(`Queued ${fmtLabel} draft for approval.`, 'success');
      return record;
    },
    [refreshState, toast]
  );

  const updateYouTubeDraft = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<YouTubeUploadRecord, 'title' | 'description' | 'hashtags' | 'privacyStatus' | 'uploadFormat'>
      >
    ) => {
      await apiJson(`/api/youtube-queue/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await refreshState();
      toast('YouTube draft updated.', 'success');
    },
    [refreshState, toast]
  );

  const approveYouTubeUpload = useCallback(
    async (id: string) => {
      const token = getYouTubeAccessToken() || youtubeAccessToken;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(`/api/youtube-queue/${id}/approve-upload`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ explicitUserApproval: true }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string; authError?: boolean };
      if (res.status === 401 || data.authError) {
        clearYouTubeAccessToken();
        setYoutubeAccessToken(null);
        setYoutubeChannelTitle(null);
        setYoutubeAuthError(
          data.error || 'YouTube authorization expired or missing. Please click "Sign in with Google".'
        );
      }
      await refreshState();
      toast(
        data.ok ? 'Uploaded Short to YouTube!' : data.error || 'YouTube upload failed.',
        data.ok ? 'success' : 'error'
      );
      return data;
    },
    [refreshState, toast, youtubeAccessToken]
  );

  const deleteYouTubeDraft = useCallback(
    async (id: string) => {
      await apiJson(`/api/youtube-queue/${id}`, { method: 'DELETE' });
      await refreshState();
      toast('Removed YouTube draft.', 'info');
    },
    [refreshState, toast]
  );

  const addLocalExport = useCallback((clip: ExportedClip) => {
    setLocalExports((prev) => [clip, ...prev.filter((item) => item.id !== clip.id)]);
  }, []);

  const deleteExport = useCallback(
    async (id: string) => {
      const localMatch = localExports.find((item) => item.id === id);
      if (localMatch) {
        if (localMatch.downloadUrl.startsWith('blob:')) {
          URL.revokeObjectURL(localMatch.downloadUrl);
        }
        setLocalExports((prev) => prev.filter((item) => item.id !== id));
        toast('Exported clip removed.', 'info');
        return;
      }
      await apiJson(`/api/exports/${id}`, { method: 'DELETE' });
      await refreshState();
      toast('Exported clip deleted.', 'info');
    },
    [localExports, refreshState, toast]
  );

  const updateModelConfig = useCallback(
    async (id: ModelConfig['id'], patch: Partial<ModelConfig>) => {
      await apiJson(`/api/models/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await refreshState();
      toast('Model configuration saved.', 'success');
    },
    [refreshState, toast]
  );

  const testModelConfig = useCallback(
    async (id: ModelConfig['id']) => {
      const res = await apiJson<{ model: ModelConfig; ok: boolean; message: string }>(
        `/api/models/${id}/test`,
        { method: 'POST' }
      );
      await refreshState();
      return { ok: res.ok, message: res.message };
    },
    [refreshState]
  );

  const testIntegration = useCallback(
    async (
      service:
        | 'tavily'
        | 'youtube'
        | 'gemini'
        | 'groq'
        | 'mistral'
        | 'kokoro_tts'
        | 'pollinations'
        | 'kling'
        | 'local_llm'
        | 'ffmpeg'
        | 'telegram'
        | 'youtube_upload'
        | 'colab_mcp'
    ) => {
      const token = service === 'youtube_upload' ? getYouTubeAccessToken() || youtubeAccessToken : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await apiJson<{
        ok: boolean;
        message: string;
        channelTitle?: string;
        authError?: boolean;
      }>(`/api/integrations/test/${service}`, {
        method: 'POST',
        headers,
      });
      if (service === 'youtube_upload') {
        if (res.ok && res.channelTitle) setYoutubeChannelTitle(res.channelTitle);
        if (res.authError && token) {
          clearYouTubeAccessToken();
          setYoutubeAccessToken(null);
          setYoutubeChannelTitle(null);
        }
      }
      return res;
    },
    [youtubeAccessToken]
  );

  const updateColabMcp = useCallback(
    async (patch: Partial<Pick<ColabMcpConfig, 'enabled' | 'url' | 'preferredTool'>>) => {
      const updated = await apiJson<ColabMcpConfig>('/api/colab', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await refreshState();
      toast('Colab MCP settings saved.', 'success');
      return updated;
    },
    [refreshState, toast]
  );

  const testColabMcp = useCallback(
    async (url?: string) => {
      const res = await apiJson<{ ok: boolean; message: string; colabMcp: ColabMcpConfig }>(
        '/api/colab/test',
        {
          method: 'POST',
          body: JSON.stringify({ url }),
        }
      );
      await refreshState();
      toast(res.message, res.ok ? 'success' : 'error');
      return res;
    },
    [refreshState, toast]
  );

  const generateStory = useCallback(
    async (payload: Parameters<StudioContextValue['generateStory']>[0]) => {
      const project = await apiJson<StoryProject>('/api/stories/storyboard', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshState();
      toast(`Storyboard created: ${project.title}`, 'success');
      return project;
    },
    [refreshState, toast]
  );

  const previewStoryVoice = useCallback(
    async (payload: Parameters<StudioContextValue['previewStoryVoice']>[0]) => {
      return apiJson<{ audioBase64: string; mimeType: 'audio/wav' | 'audio/mpeg'; voice: string }>(
        '/api/stories/voice-preview',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    []
  );

  const updateStory = useCallback(
    async (id: string, patch: Parameters<StudioContextValue['updateStory']>[1]) => {
      const updated = await apiJson<StoryProject>(`/api/stories/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await refreshState();
      return updated;
    },
    [refreshState]
  );

  const renderStory = useCallback(
    async (id: string, payload: Parameters<StudioContextValue['renderStory']>[1]) => {
      const res = await apiJson<{
        story: StoryProject;
        exported: ExportedClip;
        narrationGenerated: boolean;
        voiceWarnings: string[];
      }>(`/api/stories/${id}/render`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshState();
      if (state?.settings.automation?.autoDownloadToDevice) {
        triggerBrowserDownload(res.exported.downloadUrl, res.exported.filename);
      }
      if (res.narrationGenerated) {
        toast(`Story MP4 with ${payload.voice} voice ready!`, 'success');
      } else if (payload.voiceEnabled) {
        toast(
          res.voiceWarnings[0]
            ? `Video rendered without audio: ${res.voiceWarnings[0]}`
            : 'Video rendered without audio (voice generation failed).',
          'error'
        );
      } else {
        toast('Story MP4 rendered (voice muted).', 'info');
      }
      return res;
    },
    [refreshState, state?.settings.automation?.autoDownloadToDevice, toast]
  );

  const renderCustomStory = useCallback(
    async (formData: FormData) => {
      const res = await apiJson<{ exported: ExportedClip; hasAudio: boolean }>(
        '/api/stories/render-custom',
        {
          method: 'POST',
          body: formData,
        }
      );
      await refreshState();
      if (state?.settings.automation?.autoDownloadToDevice) {
        triggerBrowserDownload(res.exported.downloadUrl, res.exported.filename);
      }
      toast(
        res.hasAudio
          ? `Video created with your images & audio: ${res.exported.filename}`
          : `Video created from your images: ${res.exported.filename}`,
        'success'
      );
      return res;
    },
    [refreshState, state?.settings.automation?.autoDownloadToDevice, toast]
  );

  const autoPlanStory = useCallback(
    async (formData: FormData) => {
      const res = await apiJson<{
        mode: 'images' | 'audio' | 'prompt' | 'images_audio';
        story: StoryProject;
        transcript: string;
        audioDurationSec: number | null;
        imageWarnings: string[];
        imageModelUsed: string;
      }>('/api/stories/auto-plan', {
        method: 'POST',
        body: formData,
      });
      await refreshState();
      return res;
    },
    [refreshState]
  );

  const listImageModels = useCallback(async () => {
    const res = await apiJson<{ models: FreeImageModelInfo[] }>('/api/stories/image-models');
    return res.models;
  }, []);

  const generateSceneImage = useCallback(
    async (payload: Parameters<StudioContextValue['generateSceneImage']>[0]) => {
      return apiJson<{
        ok: boolean;
        dataUrl?: string;
        modelUsed: string;
        message: string;
        queued?: boolean;
      }>('/api/stories/generate-image', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    []
  );

  const deleteStory = useCallback(
    async (id: string) => {
      await apiJson(`/api/stories/${id}`, { method: 'DELETE' });
      await refreshState();
      toast('Story deleted.', 'info');
    },
    [refreshState, toast]
  );

  const generateViralBlueprint = useCallback(
    async (payload: Parameters<StudioContextValue['generateViralBlueprint']>[0]) => {
      const res = await apiJson<{
        blueprint: ViralBlueprint;
        story?: StoryProject;
        imageWarnings: string[];
      }>('/api/growth/blueprint', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshState();
      toast(`Viral blueprint ready: ${res.blueprint.title}`, 'success');
      return res;
    },
    [refreshState, toast]
  );

  const deleteViralBlueprint = useCallback(
    async (id: string) => {
      await apiJson(`/api/growth/blueprints/${id}`, { method: 'DELETE' });
      await refreshState();
      toast('Blueprint removed.', 'info');
    },
    [refreshState, toast]
  );

  const optimizeGrowthMetadata = useCallback(
    async (payload: Parameters<StudioContextValue['optimizeGrowthMetadata']>[0]) => {
      return apiJson<ViralOptimizationResult>('/api/growth/optimize', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    []
  );

  const saveMonetizationTracker = useCallback(
    async (patch: Partial<MonetizationTrackerState>) => {
      const updated = await apiJson<MonetizationTrackerState>('/api/growth/tracker', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await refreshState();
      toast('Channel monetization milestones saved.', 'success');
      return updated;
    },
    [refreshState, toast]
  );

  const saveSettings = useCallback(
    async (patch: Partial<SystemSettings>) => {
      await apiJson('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await refreshState();
      toast('Settings saved.', 'success');
    },
    [refreshState, toast]
  );

  return (
    <StudioContext.Provider
      value={{
        state,
        loading,
        error,
        activeMediaId,
        activeCandidateId,
        setActiveMediaId,
        setActiveCandidateId,
        toasts,
        toast,
        dismissToast,
        refreshState,
        sendAgentCommand,
        cancelAgentRun,
        searchGamingVideos,
        inspectYouTubeUrl,
        addVideoToLibrary,
        deleteDiscoveredVideo,
        addChannel,
        deleteChannel,
        uploadVideoFile,
        importTranscript,
        deleteMedia,
        transcribeMedia,
        saveTranscript,
        analyzeCandidates,
        updateCandidate,
        deleteCandidate,
        renderClip,
        autoProduceBest,
        sendExportToTelegram,
        queueClipForYouTube,
        updateYouTubeDraft,
        approveYouTubeUpload,
        deleteYouTubeDraft,
        youtubeAuthUser,
        youtubeAccessToken,
        youtubeChannelTitle,
        youtubeAuthBusy,
        youtubeAuthError,
        signInYouTube,
        signOutYouTube,
        localExports,
        addLocalExport,
        deleteExport,
        updateModelConfig,
        testModelConfig,
        testIntegration,
        updateColabMcp,
        testColabMcp,
        generateStory,
        previewStoryVoice,
        updateStory,
        renderStory,
        renderCustomStory,
        autoPlanStory,
        listImageModels,
        generateSceneImage,
        deleteStory,
        generateViralBlueprint,
        deleteViralBlueprint,
        optimizeGrowthMetadata,
        saveMonetizationTracker,
        saveSettings,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio() {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
