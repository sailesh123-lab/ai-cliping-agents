import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ZipArchive } from 'archiver';
import multer from 'multer';
import { z } from 'zod';
import {
  ENV,
  EXPORTS_DIR,
  FFMPEG_AVAILABLE,
  FFPROBE_AVAILABLE,
  SUBTITLES_DIR,
  TEMP_DIR,
  THUMBS_DIR,
  UPLOADS_DIR,
  getIntegrationStatus,
} from './server/config/env.ts';
import { DEFAULT_MONETIZATION_TRACKER, getStore, newId, saveStore } from './server/config/store.ts';
import { runClipIntelligencePipeline, runOrchestratorCommand } from './server/agents/orchestrator.ts';
import cookieParser from 'cookie-parser';
import { appAuthRouter } from './server/routes/appAuthRoutes.ts';
import { hookTimelineRouter } from './server/routes/hookTimelineRoutes.ts';
import { channelAgentRouter } from './server/routes/channelAgentRoutes.ts';
import { smartClipRouter } from './server/routes/smartClipRoutes.ts';
import { aiClipsRouter } from './server/routes/aiClipsRoutes.ts';
import { analyticsRouter } from './server/routes/analyticsRoutes.ts';
import { buildRobotsTxt, buildSitemapXml, injectSeoIntoHtml } from './server/seo/injectSeo.ts';
import { pipelineRouter } from './server/routes/pipelineRoutes.ts';
import { userPrefsRouter } from './server/routes/userPrefsRoutes.ts';
import { generateViralBlueprint, optimizeVideoGrowthMetadata } from './server/services/viralGrowthEngine.ts';
import {
  extractAudioSegmentMp3,
  extractThumbnail,
  parseSrtContent,
  probeVideoFile,
  renderClipWithFfmpeg,
  writeSubtitleFiles,
} from './server/services/ffmpeg.ts';
import {
  discoverGamingVideosWithSearchGrounding,
  testGeminiConnection,
  transcribeAudioWithGemini,
} from './server/services/gemini.ts';
import { testGroqConnection } from './server/services/groq.ts';
import { getKlingTaskStatus, startKlingImageToVideo, testKlingConnection } from './server/services/klingAi.ts';
import { testKokoroTtsConnection } from './server/services/kokoroTts.ts';
import { testMistralConnection } from './server/services/mistral.ts';
import { testPollinationsConnection } from './server/services/freeImageGen.ts';
import { listLocalModels, testLocalModel } from './server/services/localLlm.ts';
import { tavilySearch, testTavilyConnection } from './server/services/tavily.ts';
import {
  extractYouTubeVideoId,
  inspectYouTubeUrlMetadata,
  isValidYouTubeUrl,
  searchYouTubeGaming,
  testYouTubeConnection,
} from './server/services/youtube.ts';
import { autoProduceBestClips } from './server/services/autoProduce.ts';
import { downloadDirectPublicVideoUrl } from './server/services/safeMediaDownload.ts';
import { sendVideoToTelegramPhone, testTelegramConnection } from './server/services/telegram.ts';
import {
  generateYouTubeMetadata,
  testYouTubeUploadConnection,
  uploadVideoToYouTube,
} from './server/services/youtubeUpload.ts';
import { testColabMcpConnection } from './server/services/colabMcp.ts';
import {
  fetchTikTokUserInfo,
  generateTikTokMetadata,
  testTikTokConnection,
  uploadVideoToTikTok,
} from './server/services/tiktokUpload.ts';
import {
  generate2DStoryboard,
  generateStoryboardFromAudio,
  generateStoryboardFromImages,
  previewStoryVoice,
  render2DStoryVideo,
  renderCustomMediaVideo,
} from './server/services/storyEngine.ts';
import {
  FREE_IMAGE_MODEL_IDS,
  type FreeImageModelId,
  generateBatchSceneImages,
  generateFreeSceneImage,
  listFreeImageModels,
} from './server/services/freeImageGen.ts';
import { STORY_VOICE_IDS, STORY_VOICE_STYLE_IDS } from './src/constants/voices.ts';
import type {
  ClipCategory,
  DiscoveredVideo,
  ExportedClip,
  GamingChannel,
  LanguageOption,
  Project,
  StoryArtStyle,
  StoryProject,
  StoryScene,
  StoryVoiceStyle,
  SubtitleStylePreset,
  Transcript,
  TranscriptSegment,
  UploadedMedia,
  TikTokUploadRecord,
  YouTubeUploadRecord,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_VIDEO_EXTS = ['.mp4', '.mov', '.mkv', '.avi', '.webm'];

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_VIDEO_EXTS.includes(ext) ? ext : '.mp4';
    cb(null, `${newId('vid')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: ENV.MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_VIDEO_EXTS.includes(ext)) {
      cb(new Error(`Unsupported format "${ext}". Allowed: MP4, MOV, MKV, AVI, WebM.`));
      return;
    }
    cb(null, true);
  },
});

const ALLOWED_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];
const ALLOWED_AUDIO_EXTS = ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.aac'];

const customStoryStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, TEMP_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isAudio = file.fieldname === 'audio' || file.fieldname === 'sceneAudios';
    const safeExt = isAudio
      ? ALLOWED_AUDIO_EXTS.includes(ext)
        ? ext
        : '.mp3'
      : ALLOWED_IMAGE_EXTS.includes(ext)
      ? ext
      : '.png';
    cb(null, `${newId(isAudio ? 'caud' : 'cimg')}${safeExt}`);
  },
});

const customStoryUpload = multer({
  storage: customStoryStorage,
  limits: { fileSize: 80 * 1024 * 1024, files: 25 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === 'audio' || file.fieldname === 'sceneAudios') {
      if (!ALLOWED_AUDIO_EXTS.includes(ext)) {
        cb(new Error(`Unsupported audio format "${ext}". Allowed: MP3, WAV, M4A, OGG, WebM, AAC.`));
        return;
      }
      cb(null, true);
      return;
    }
    if (!ALLOWED_IMAGE_EXTS.includes(ext)) {
      cb(new Error(`Unsupported image format "${ext}". Allowed: PNG, JPG, JPEG, WebP.`));
      return;
    }
    cb(null, true);
  },
});

function sendSafeFile(
  res: express.Response,
  baseDir: string,
  rawName: string,
  asDownload = false
): void {
  const safeName = path.basename(rawName);
  if (!safeName || safeName !== rawName || safeName.includes('..')) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  const fullPath = path.join(baseDir, safeName);
  if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  if (asDownload) {
    res.download(fullPath, safeName);
  } else {
    const ext = path.extname(safeName).toLowerCase();
    if (ext === '.mp4') {
      res.setHeader('Content-Type', 'video/mp4');
    } else if (ext === '.webm') {
      res.setHeader('Content-Type', 'video/webm');
    }
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.sendFile(fullPath);
  }
}

function collectBlueprintFiles(): Array<{
  absPath: string;
  relPath: string;
  group: string;
  sizeBytes: number;
}> {
  const targets = [
    { rel: 'src', group: 'React Frontend (Web App)' },
    { rel: 'server', group: 'Node/Express Backend (Web App)' },
    { rel: 'server.ts', group: 'Node/Express Entry' },
    { rel: 'index.html', group: 'Web App Config' },
    { rel: 'package.json', group: 'Web App Config' },
    { rel: 'tsconfig.json', group: 'Web App Config' },
    { rel: 'vite.config.ts', group: 'Web App Config' },
    { rel: 'firebase-applet-config.json', group: 'Web App Config' },
    { rel: 'metadata.json', group: 'Web App Config' },
    { rel: '.env.example', group: 'Environment' },
    { rel: '.gitignore', group: 'Web App Config' },
    { rel: '.vscode', group: 'VS Code Config' },
    { rel: 'RUN_IN_VSCODE.md', group: 'Documentation' },
    { rel: 'README.md', group: 'Documentation' },
    { rel: 'backend', group: 'Python FastAPI Companion' },
    { rel: 'desktop', group: 'Tauri 2 Windows Desktop' },
    { rel: 'tests', group: 'Pytest Suite' },
  ];
  const excludedNames = new Set([
    '__pycache__',
    '.venv',
    'node_modules',
    'target',
    'dist',
    'storage',
    '.git',
    '.aistudio',
    '.env',
  ]);
  const files: Array<{ absPath: string; relPath: string; group: string; sizeBytes: number }> = [];

  const walk = (abs: string, relBase: string, group: string) => {
    if (!fs.existsSync(abs)) return;
    const base = path.basename(abs);
    if (excludedNames.has(base) || base.startsWith('.env.local')) return;
    const stat = fs.statSync(abs);
    if (stat.isFile()) {
      files.push({ absPath: abs, relPath: relBase.replace(/\\/g, '/'), group, sizeBytes: stat.size });
      return;
    }
    for (const entry of fs.readdirSync(abs)) {
      if (excludedNames.has(entry) || entry.startsWith('.env.local')) {
        continue;
      }
      walk(path.join(abs, entry), path.join(relBase, entry), group);
    }
  };

  for (const t of targets) {
    walk(path.resolve(__dirname, t.rel), t.rel, t.group);
  }
  return files;
}

const app = express();
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '25mb' }));
app.use(cookieParser());

// -------------------------
// Health & State
// -------------------------
app.get('/api/health', (_req, res) => {
  const store = getStore();
  res.json({
    status: 'ok',
    mode: 'autonomous-gaming-clip-agent',
    integrations: getIntegrationStatus(store.settings.localLlmBaseUrl, store.colabMcp.url),
  });
});

app.get('/api/state', (_req, res) => {
  const store = getStore();
  res.json({
    ...store,
    integrations: getIntegrationStatus(store.settings.localLlmBaseUrl, store.colabMcp.url),
  });
});

// -------------------------
// Projects
// -------------------------
app.post('/api/projects', (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(160),
    description: z.string().max(1500).default(''),
    gameFocus: z.string().max(120).default('GTA 6 / GTA 5'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project data.' });
    return;
  }
  const store = getStore();
  const project: Project = {
    id: newId('proj'),
    ...parsed.data,
    createdAt: new Date().toISOString(),
  };
  store.projects.unshift(project);
  saveStore(store);
  res.status(201).json(project);
});

app.delete('/api/projects/:id', (req, res) => {
  const store = getStore();
  store.projects = store.projects.filter((p) => p.id !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// Multi-Agent Orchestrator
// -------------------------
app.post('/api/agent/command', async (req, res) => {
  const schema = z.object({
    command: z.string().trim().min(2).max(1000),
    mediaId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a command for the AI clip agent.' });
    return;
  }
  try {
    const result = await runOrchestratorCommand(parsed.data.command, {
      mediaId: parsed.data.mediaId,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Agent command execution failed.',
    });
  }
});

app.post('/api/agent/runs/:id/cancel', (req, res) => {
  const store = getStore();
  const run = store.agentRuns.find((r) => r.id === req.params.id);
  if (!run) {
    res.status(404).json({ error: 'Agent run not found.' });
    return;
  }
  run.status = 'cancelled';
  run.summary = 'Cancelled by user.';
  run.steps = run.steps.map((st) =>
    st.status === 'running' || st.status === 'pending'
      ? { ...st, status: 'cancelled', finishedAt: new Date().toISOString() }
      : st
  );
  run.updatedAt = new Date().toISOString();
  saveStore(store);
  res.json(run);
});

// -------------------------
// Gaming Video Discovery (YouTube Data API v3 + Tavily + Search Grounding)
// -------------------------
app.post('/api/research/search', async (req, res) => {
  const schema = z.object({
    query: z.string().trim().min(2).max(200),
    order: z.enum(['relevance', 'date', 'viewCount']).default('relevance'),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default('hinglish'),
    gamingCategory: z.boolean().default(true),
    maxResults: z.number().int().min(1).max(20).default(8),
    useTavily: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a gaming search topic (at least 2 characters).' });
    return;
  }

  const { query, order, language, gamingCategory, maxResults, useTavily } = parsed.data;
  const store = getStore();
  const videos: DiscoveredVideo[] = [];
  const channels: GamingChannel[] = [];
  const sourcesUsed: string[] = [];
  const errors: string[] = [];

  if (process.env.YOUTUBE_API_KEY?.trim()) {
    try {
      const yt = await searchYouTubeGaming({ query, order, maxResults, language, gamingCategory });
      videos.push(...yt.videos);
      channels.push(...yt.channels);
      sourcesUsed.push('YouTube Data API v3 (videoCategoryId=20)');
    } catch (err) {
      errors.push(`YouTube API: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  if (useTavily && process.env.TAVILY_API_KEY?.trim()) {
    try {
      const hits = await tavilySearch(`${query} site:youtube.com`, {
        maxResults: Math.min(8, maxResults),
        includeDomains: ['youtube.com'],
      });
      for (const hit of hits) {
        if (!isValidYouTubeUrl(hit.url)) continue;
        if (videos.some((v) => v.youtubeUrl === hit.url)) continue;
        const vidId = extractYouTubeVideoId(hit.url) || '';
        videos.push({
          id: newId('ytv'),
          videoId: vidId,
          youtubeUrl: hit.url,
          title: hit.title.replace(/\s*-\s*YouTube$/i, '').trim(),
          channelName: 'YouTube (Tavily)',
          thumbnailUrl: vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : '',
          description: hit.content.slice(0, 320),
          publishedAt: '',
          language,
          category: 'Gaming',
          discoverySource: 'tavily',
          permissionStatus: 'permission_required',
          inLibrary: false,
          notes: '',
          createdAt: new Date().toISOString(),
        });
      }
      sourcesUsed.push('Tavily Search');
    } catch (err) {
      errors.push(`Tavily: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  if (videos.length === 0 && process.env.GEMINI_API_KEY?.trim()) {
    try {
      const grounded = await discoverGamingVideosWithSearchGrounding(query, maxResults, language);
      videos.push(...grounded.videos);
      channels.push(...grounded.channels);
      sourcesUsed.push('Google Search Grounding');
    } catch (err) {
      errors.push(`Search Grounding: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  if (videos.length === 0) {
    res.status(503).json({
      error:
        errors.join(' | ') ||
        'No gaming search providers are configured or returned results. Check API Connections.',
    });
    return;
  }

  const savedVideos: DiscoveredVideo[] = [];
  for (const v of videos.slice(0, maxResults)) {
    const existing = store.discoveredVideos.find((x) => x.youtubeUrl === v.youtubeUrl);
    if (existing) {
      savedVideos.push(existing);
    } else {
      store.discoveredVideos.unshift(v);
      savedVideos.push(v);
    }
  }
  for (const ch of channels) {
    if (!store.channels.some((c) => c.channelId === ch.channelId || c.channelTitle === ch.channelTitle)) {
      store.channels.unshift(ch);
    }
  }
  saveStore(store);

  res.json({ videos: savedVideos, channels, sourcesUsed, warnings: errors });
});

app.post('/api/research/inspect', async (req, res) => {
  const schema = z.object({ youtubeUrl: z.string().trim().min(8).max(500) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid YouTube video URL.' });
    return;
  }
  try {
    const meta = await inspectYouTubeUrlMetadata(parsed.data.youtubeUrl);
    const store = getStore();
    let video = store.discoveredVideos.find((v) => v.youtubeUrl === meta.youtubeUrl);
    if (!video) {
      video = {
        id: newId('ytv'),
        videoId: meta.videoId,
        youtubeUrl: meta.youtubeUrl,
        title: meta.title,
        channelName: meta.channelName,
        thumbnailUrl: meta.thumbnailUrl,
        description: meta.description,
        publishedAt: '',
        language: 'auto',
        category: 'Gaming',
        discoverySource: 'manual_url',
        permissionStatus: 'permission_required',
        inLibrary: false,
        notes: 'Metadata inspected safely (no video downloaded).',
        createdAt: new Date().toISOString(),
      };
      store.discoveredVideos.unshift(video);
      saveStore(store);
    }
    res.json(video);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid YouTube URL.' });
  }
});

app.post('/api/research/videos/:id/library', (req, res) => {
  const store = getStore();
  const vid = store.discoveredVideos.find((v) => v.id === req.params.id);
  if (!vid) {
    res.status(404).json({ error: 'Discovered video not found.' });
    return;
  }
  vid.inLibrary = true;
  if (vid.permissionStatus === 'metadata_only') {
    vid.permissionStatus = 'permission_required';
  }
  saveStore(store);
  res.json(vid);
});

app.delete('/api/research/videos/:id', (req, res) => {
  const store = getStore();
  store.discoveredVideos = store.discoveredVideos.filter((v) => v.id !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// YouTube Gaming Channels
// -------------------------
app.post('/api/channels', (req, res) => {
  const schema = z.object({
    channelTitle: z.string().trim().min(2).max(150),
    channelUrl: z.string().trim().url().max(400),
    language: z.string().max(40).default('hinglish'),
    gameFocus: z.string().max(120).default('GTA 6 / GTA 5'),
    notes: z.string().max(500).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Channel name and valid URL are required.' });
    return;
  }
  const store = getStore();
  const ch: GamingChannel = {
    id: newId('ch'),
    channelId: `manual-${newId('c')}`,
    channelTitle: parsed.data.channelTitle,
    channelUrl: parsed.data.channelUrl,
    language: parsed.data.language,
    gameFocus: parsed.data.gameFocus,
    source: 'manual',
    notes: parsed.data.notes,
    createdAt: new Date().toISOString(),
  };
  store.channels.unshift(ch);
  saveStore(store);
  res.status(201).json(ch);
});

app.delete('/api/channels/:id', (req, res) => {
  const store = getStore();
  store.channels = store.channels.filter((c) => c.id !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// Authorized Media Library (real disk upload via multer + FFprobe)
// -------------------------
app.post('/api/media/upload', (req, res) => {
  upload.single('video')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      res.status(400).json({
        error: uploadErr instanceof Error ? uploadErr.message : 'File upload failed.',
      });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please select a video file (MP4, MOV, MKV, AVI, WebM).' });
      return;
    }

    const authorized = req.body.authorizedSource === 'true' || req.body.authorizedSource === true;
    if (!authorized) {
      try {
        fs.unlinkSync(file.path);
      } catch {
        // Ignore cleanup failure
      }
      res.status(400).json({
        error: 'You must confirm you own or have permission to process this video file.',
      });
      return;
    }

    const mediaId = newId('media');
    let meta = { durationSec: 0, width: 0, height: 0, fps: 30, hasAudio: true };
    let thumbnailUrl: string | undefined;

    if (FFPROBE_AVAILABLE) {
      try {
        meta = await probeVideoFile(file.path);
      } catch (err) {
        console.warn('FFprobe failed on upload:', err);
      }
    }
    if (FFMPEG_AVAILABLE) {
      try {
        const atSec = meta.durationSec > 4 ? Math.min(3, meta.durationSec * 0.15) : 0.5;
        thumbnailUrl = await extractThumbnail(file.path, mediaId, atSec);
      } catch (err) {
        console.warn('Thumbnail extraction failed:', err);
      }
    }

    const store = getStore();
    const sourceVideoId =
      typeof req.body.sourceVideoId === 'string' && req.body.sourceVideoId.trim()
        ? req.body.sourceVideoId.trim()
        : undefined;

    const record: UploadedMedia = {
      id: mediaId,
      projectId: store.projects[0]?.id,
      sourceVideoId,
      filename: file.originalname,
      storedFilename: file.filename,
      mimeType: file.mimetype || 'video/mp4',
      fileSizeBytes: file.size,
      durationSec: meta.durationSec,
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      hasAudio: meta.hasAudio,
      authorizedSource: true,
      ownershipNote: String(req.body.ownershipNote || 'User confirmed source authorization.').slice(0, 300),
      thumbnailUrl,
      sourceType: 'upload',
      status: 'ready',
      createdAt: new Date().toISOString(),
    };

    store.media.unshift(record);
    if (sourceVideoId) {
      const ref = store.discoveredVideos.find((v) => v.id === sourceVideoId);
      if (ref) {
        ref.permissionStatus = 'authorized_upload';
        ref.inLibrary = true;
        ref.linkedMediaId = mediaId;
      }
    }
    saveStore(store);
    res.status(201).json(record);
  });
});

app.post('/api/media/import-url', async (req, res) => {
  const schema = z.object({
    url: z.string().trim().min(8, 'Enter a direct public video URL (https://...).').max(1500),
    authorizedSource: z.boolean(),
    ownershipNote: z.string().max(300).optional().default(''),
    sourceVideoId: z.string().trim().max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Provide a valid direct video URL.' });
    return;
  }
  if (!parsed.data.authorizedSource) {
    res.status(400).json({ error: 'Confirm you own or have permission to process this video.' });
    return;
  }
  try {
    const dl = await downloadDirectPublicVideoUrl(parsed.data.url);
    const mediaId = newId('media');
    let thumbnailUrl: string | undefined;
    if (FFMPEG_AVAILABLE) {
      try {
        const atSec = dl.durationSec > 4 ? Math.min(3, dl.durationSec * 0.15) : 0.5;
        thumbnailUrl = await extractThumbnail(dl.fullPath, mediaId, atSec);
      } catch (err) {
        console.warn('Thumbnail extraction failed on URL import:', err);
      }
    }

    const store = getStore();
    const sourceVideoId = parsed.data.sourceVideoId?.trim() || undefined;
    const record: UploadedMedia = {
      id: mediaId,
      projectId: store.projects[0]?.id,
      sourceVideoId,
      filename: dl.displayFilename,
      storedFilename: dl.storedFilename,
      mimeType: dl.mimeType,
      fileSizeBytes: dl.fileSizeBytes,
      durationSec: dl.durationSec,
      width: dl.width,
      height: dl.height,
      fps: dl.fps,
      hasAudio: dl.hasAudio,
      authorizedSource: true,
      ownershipNote: (parsed.data.ownershipNote || 'User confirmed authorized direct video URL import.').slice(0, 300),
      thumbnailUrl,
      sourceType: 'upload',
      status: 'ready',
      createdAt: new Date().toISOString(),
    };

    store.media.unshift(record);
    if (sourceVideoId) {
      const ref = store.discoveredVideos.find((v) => v.id === sourceVideoId || v.videoId === sourceVideoId);
      if (ref) {
        ref.permissionStatus = 'authorized_upload';
        ref.inLibrary = true;
        ref.linkedMediaId = mediaId;
      }
    }
    store.media = store.media.slice(0, 150);
    saveStore(store);
    res.status(201).json(record);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to import direct video URL.',
    });
  }
});

app.post('/api/media/transcript', (req, res) => {
  const schema = z.object({
    title: z.string().trim().min(2).max(200),
    content: z.string().trim().min(10).max(200_000),
    format: z.enum(['text', 'srt']).default('text'),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default('hinglish'),
    authorizedSource: z.boolean(),
    ownershipNote: z.string().max(300).default(''),
    sourceVideoId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a title and transcript / SRT content (min 10 chars).' });
    return;
  }
  if (!parsed.data.authorizedSource) {
    res.status(400).json({ error: 'Confirm authorization to analyze this transcript.' });
    return;
  }

  let segments: TranscriptSegment[] = [];
  if (parsed.data.format === 'srt' || parsed.data.content.includes('-->')) {
    segments = parseSrtContent(parsed.data.content);
  }
  if (segments.length === 0) {
    const lines = parsed.data.content
      .split(/\n+|(?<=[.!?।])\s+/)
      .map((l) => l.trim())
      .filter(Boolean);
    let cursor = 0;
    segments = lines.map((line) => {
      const words = line.split(/\s+/).length;
      const dur = Math.max(2.5, Number((words * 0.48).toFixed(2)));
      const seg: TranscriptSegment = {
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + dur).toFixed(2)),
        text: line,
      };
      cursor += dur;
      return seg;
    });
  }

  const totalDur = segments[segments.length - 1]?.end || 0;
  const mediaId = newId('media');
  const store = getStore();
  const media: UploadedMedia = {
    id: mediaId,
    projectId: store.projects[0]?.id,
    sourceVideoId: parsed.data.sourceVideoId,
    filename: parsed.data.title,
    storedFilename: '',
    mimeType: parsed.data.format === 'srt' ? 'application/x-subrip' : 'text/plain',
    fileSizeBytes: Buffer.byteLength(parsed.data.content, 'utf-8'),
    durationSec: totalDur,
    width: 0,
    height: 0,
    fps: 0,
    hasAudio: false,
    authorizedSource: true,
    ownershipNote: parsed.data.ownershipNote || 'Authorized transcript/SRT import.',
    sourceType: parsed.data.format === 'srt' ? 'srt_import' : 'transcript_only',
    status: 'ready',
    createdAt: new Date().toISOString(),
  };

  const transcript: Transcript = {
    id: newId('tr'),
    mediaId,
    language: parsed.data.language,
    engine: parsed.data.format === 'srt' ? 'srt_import' : 'manual_transcript',
    fullText: segments.map((s) => s.text).join(' '),
    segments,
    createdAt: new Date().toISOString(),
  };

  writeSubtitleFiles(mediaId, segments);
  store.media.unshift(media);
  store.transcripts.unshift(transcript);
  if (parsed.data.sourceVideoId) {
    const ref = store.discoveredVideos.find((v) => v.id === parsed.data.sourceVideoId);
    if (ref) {
      ref.permissionStatus = 'authorized_transcript';
      ref.inLibrary = true;
      ref.linkedMediaId = mediaId;
    }
  }
  saveStore(store);
  res.status(201).json({ media, transcript });
});

app.delete('/api/media/:id', (req, res) => {
  const store = getStore();
  const item = store.media.find((m) => m.id === req.params.id);
  if (item?.storedFilename) {
    const filePath = path.join(UPLOADS_DIR, path.basename(item.storedFilename));
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
  store.media = store.media.filter((m) => m.id !== req.params.id);
  store.transcripts = store.transcripts.filter((t) => t.mediaId !== req.params.id);
  store.candidates = store.candidates.filter((c) => c.mediaId !== req.params.id);
  store.youtubeQueue = store.youtubeQueue.filter((q) => q.mediaId !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// Transcription Studio (FFmpeg audio extract + Gemini 3.5 Transcribe preserving Hindi/Hinglish)
// -------------------------
app.post('/api/transcripts/transcribe', async (req, res) => {
  const schema = z.object({
    mediaId: z.string(),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default('hinglish'),
    maxSeconds: z.number().int().min(10).max(600).default(180),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select an uploaded media item to transcribe.' });
    return;
  }

  const store = getStore();
  const media = store.media.find((m) => m.id === parsed.data.mediaId);
  if (!media || !media.storedFilename) {
    res.status(404).json({ error: 'Uploaded video file not found for transcription.' });
    return;
  }
  if (!FFMPEG_AVAILABLE) {
    res.status(503).json({ error: 'FFmpeg is not available on the server to extract audio.' });
    return;
  }
  if (!process.env.GEMINI_API_KEY?.trim()) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured in server environment.' });
    return;
  }

  const inputPath = path.join(UPLOADS_DIR, path.basename(media.storedFilename));
  if (!fs.existsSync(inputPath)) {
    res.status(404).json({ error: 'Video file missing from server storage.' });
    return;
  }

  let mp3Path = '';
  try {
    media.status = 'transcribing';
    saveStore(store);

    mp3Path = await extractAudioSegmentMp3(inputPath, newId('aud'), parsed.data.maxSeconds);
    const audioBase64 = fs.readFileSync(mp3Path).toString('base64');
    const text = await transcribeAudioWithGemini(audioBase64, 'audio/mp3', parsed.data.language);
    if (!text) {
      throw new Error('Transcription engine returned empty text (check if audio track has speech).');
    }

    const totalDur = Math.min(media.durationSec || parsed.data.maxSeconds, parsed.data.maxSeconds);
    const sentences = text
      .split(/(?<=[.!?।])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const totalWords = Math.max(
      1,
      sentences.reduce((sum, s) => sum + s.split(/\s+/).length, 0)
    );
    let cursor = 0;
    const segments: TranscriptSegment[] = sentences.map((line) => {
      const words = line.split(/\s+/).length;
      const segDur = Math.max(1.8, (words / totalWords) * Math.max(totalDur, sentences.length * 2.5));
      const seg: TranscriptSegment = {
        start: Number(cursor.toFixed(2)),
        end: Number(Math.min(Math.max(totalDur, cursor + segDur), cursor + segDur).toFixed(2)),
        text: line,
      };
      cursor = seg.end;
      return seg;
    });

    const transcript: Transcript = {
      id: newId('tr'),
      mediaId: media.id,
      language: parsed.data.language,
      engine: 'gemini-3.5-transcribe (original language preserved)',
      fullText: text,
      segments,
      createdAt: new Date().toISOString(),
    };

    const subs = writeSubtitleFiles(media.id, segments);
    store.transcripts = store.transcripts.filter((t) => t.mediaId !== media.id);
    store.transcripts.unshift(transcript);
    media.status = 'ready';
    saveStore(store);

    res.json({ transcript, srtUrl: subs.srtUrl, vttUrl: subs.vttUrl });
  } catch (err) {
    media.status = 'error';
    saveStore(store);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription failed.' });
  } finally {
    if (mp3Path && fs.existsSync(mp3Path)) {
      try {
        fs.unlinkSync(mp3Path);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
});

app.put('/api/transcripts/:mediaId', (req, res) => {
  const schema = z.object({
    language: z.string().default('hinglish'),
    segments: z.array(
      z.object({
        start: z.number().nonnegative(),
        end: z.number().nonnegative(),
        text: z.string(),
        speaker: z.string().optional(),
      })
    ),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid transcript segments payload.' });
    return;
  }
  const store = getStore();
  const segments = parsed.data.segments.filter((s) => s.text.trim());
  const fullText = segments.map((s) => s.text.trim()).join(' ');
  const existing = store.transcripts.find((t) => t.mediaId === req.params.mediaId);
  const transcript: Transcript = existing
    ? { ...existing, language: parsed.data.language, segments, fullText }
    : {
        id: newId('tr'),
        mediaId: req.params.mediaId,
        language: parsed.data.language,
        engine: 'manual_edit',
        fullText,
        segments,
        createdAt: new Date().toISOString(),
      };
  store.transcripts = store.transcripts.filter((t) => t.mediaId !== req.params.mediaId);
  store.transcripts.unshift(transcript);
  const subs = writeSubtitleFiles(req.params.mediaId, segments);
  saveStore(store);
  res.json({ transcript, srtUrl: subs.srtUrl, vttUrl: subs.vttUrl });
});

// -------------------------
// Clip Intelligence & Virality Evaluation (20/20/15/15/10/10/10)
// -------------------------
app.post('/api/candidates/analyze', async (req, res) => {
  const store = getStore();
  const d = store.settings.discovery;
  const schema = z.object({
    mediaId: z.string(),
    requestedCount: z.number().int().min(1).max(20).default(d.clipCount),
    minDurationSec: z.number().min(5).max(120).default(d.minDurationSec),
    maxDurationSec: z.number().min(10).max(180).default(d.maxDurationSec),
    category: z
      .enum(['funny', 'unexpected', 'story', 'suspense', 'reactions', 'gameplay', 'conversations', 'mixed'])
      .default(d.category),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default(d.language),
    minViralScore: z.number().int().min(0).max(100).default(d.minViralScore),
    useGemmaSecondOpinion: z.boolean().default(d.useGemmaSecondOpinion),
    useGeminiFallback: z.boolean().default(d.useGeminiFallback),
    deduplicateOverlap: z.boolean().default(d.deduplicateOverlap),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid analysis settings.' });
    return;
  }

  const transcript = store.transcripts.find((t) => t.mediaId === parsed.data.mediaId);
  if (!transcript || transcript.segments.length === 0) {
    res.status(400).json({
      error: 'No transcript found for this source. Transcribe audio or import SRT/text first.',
    });
    return;
  }

  try {
    const result = await runClipIntelligencePipeline({
      mediaId: parsed.data.mediaId,
      segments: transcript.segments,
      requestedCount: parsed.data.requestedCount,
      minDurationSec: parsed.data.minDurationSec,
      maxDurationSec: parsed.data.maxDurationSec,
      category: parsed.data.category as ClipCategory,
      language: parsed.data.language as LanguageOption,
      minViralScore: parsed.data.minViralScore,
      useGemmaSecondOpinion: parsed.data.useGemmaSecondOpinion,
      useGeminiFallback: parsed.data.useGeminiFallback,
      deduplicateOverlap: parsed.data.deduplicateOverlap,
    });

    store.candidates.unshift(...result.candidates);
    const media = store.media.find((m) => m.id === parsed.data.mediaId);
    if (media) media.status = 'analyzed';
    saveStore(store);

    // Optional automatic best-edit FFmpeg render + Telegram push + YouTube draft queueing
    let autoProduced = undefined;
    if (store.settings.automation.autoRenderBestClip && result.candidates.length > 0) {
      autoProduced = await autoProduceBestClips(result.candidates);
    }

    res.json({ ...result, autoProduced });
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : 'Clip analysis failed.' });
  }
});

app.patch('/api/candidates/:id', (req, res) => {
  const store = getStore();
  const cand = store.candidates.find((c) => c.id === req.params.id);
  if (!cand) {
    res.status(404).json({ error: 'Candidate not found.' });
    return;
  }
  if (typeof req.body.title === 'string') cand.title = req.body.title.trim().slice(0, 180);
  if (typeof req.body.startSec === 'number') cand.startSec = Math.max(0, req.body.startSec);
  if (typeof req.body.endSec === 'number') cand.endSec = Math.max(cand.startSec + 2, req.body.endSec);
  if (['pending', 'approved', 'rejected', 'rendered'].includes(req.body.status)) {
    cand.status = req.body.status;
  }
  cand.durationSec = Number((cand.endSec - cand.startSec).toFixed(2));
  saveStore(store);
  res.json(cand);
});

app.delete('/api/candidates/:id', (req, res) => {
  const store = getStore();
  store.candidates = store.candidates.filter((c) => c.id !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// Real FFmpeg Video Clip Production
// -------------------------
app.post('/api/render', async (req, res) => {
  const schema = z.object({
    mediaId: z.string(),
    candidateId: z.string().optional(),
    title: z.string().trim().min(1).max(160),
    startSec: z.number().nonnegative(),
    endSec: z.number().positive(),
    aspectRatio: z.enum(['9:16', '16:9', '1:1']).default('9:16'),
    cropOffsetX: z.number().min(-0.5).max(0.5).default(0),
    zoom: z.number().min(1).max(2).default(1),
    subtitleStyle: z.enum(['clean', 'bold', 'gaming', 'minimal', 'highlighted']).default('gaming'),
    textOverlay: z.string().max(120).default(''),
    burnSubtitles: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid render settings.' });
    return;
  }
  if (!FFMPEG_AVAILABLE) {
    res.status(503).json({ error: 'FFmpeg is not installed on the server.' });
    return;
  }

  const store = getStore();
  const media = store.media.find((m) => m.id === parsed.data.mediaId);
  if (!media || !media.storedFilename) {
    res.status(400).json({
      error: 'Upload an authorized video file (MP4/MOV/MKV/AVI/WebM) to render real MP4 exports.',
    });
    return;
  }
  const inputVideoPath = path.join(UPLOADS_DIR, path.basename(media.storedFilename));
  if (!fs.existsSync(inputVideoPath)) {
    res.status(404).json({ error: 'Source video file is missing from server storage.' });
    return;
  }

  const transcript = store.transcripts.find((t) => t.mediaId === media.id);
  const clipSubs: TranscriptSegment[] = (transcript?.segments ?? [])
    .filter((s) => s.end > parsed.data.startSec && s.start < parsed.data.endSec)
    .map((s) => ({
      start: Number(Math.max(0, s.start - parsed.data.startSec).toFixed(2)),
      end: Number(
        Math.min(parsed.data.endSec - parsed.data.startSec, Math.max(0.5, s.end - parsed.data.startSec)).toFixed(2)
      ),
      text: s.text,
    }));

  const exportId = newId('exp');
  try {
    const rendered = await renderClipWithFfmpeg({
      exportId,
      inputVideoPath,
      startSec: parsed.data.startSec,
      endSec: parsed.data.endSec,
      aspectRatio: parsed.data.aspectRatio,
      cropOffsetX: parsed.data.cropOffsetX,
      zoom: parsed.data.zoom,
      subtitleStyle: parsed.data.subtitleStyle as SubtitleStylePreset,
      subtitleSegments: clipSubs,
      textOverlay: parsed.data.textOverlay,
      burnSubtitles: parsed.data.burnSubtitles,
      preset: store.settings.ffmpegPreset || 'veryfast',
    });

    const exported: ExportedClip = {
      id: exportId,
      candidateId: parsed.data.candidateId,
      mediaId: media.id,
      title: parsed.data.title,
      filename: rendered.filename,
      downloadUrl: `/api/files/exports/${rendered.filename}`,
      srtUrl: rendered.srtUrl,
      vttUrl: rendered.vttUrl,
      startSec: parsed.data.startSec,
      endSec: parsed.data.endSec,
      durationSec: Number((parsed.data.endSec - parsed.data.startSec).toFixed(2)),
      width: rendered.width,
      height: rendered.height,
      aspectRatio: parsed.data.aspectRatio,
      subtitleStyle: parsed.data.subtitleStyle as SubtitleStylePreset,
      textOverlay: parsed.data.textOverlay,
      fileSizeBytes: rendered.fileSizeBytes,
      renderedWith: 'ffmpeg',
      status: 'completed',
      createdAt: new Date().toISOString(),
    };

    store.exportedClips.unshift(exported);
    if (parsed.data.candidateId) {
      const cand = store.candidates.find((c) => c.id === parsed.data.candidateId);
      if (cand) {
        cand.status = 'rendered';
        cand.exportedClipId = exportId;
      }
    }
    saveStore(store);
    res.status(201).json(exported);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'FFmpeg render failed.' });
  }
});

app.delete('/api/exports/:id', (req, res) => {
  const store = getStore();
  const item = store.exportedClips.find((e) => e.id === req.params.id);
  if (item?.filename) {
    const p = path.join(EXPORTS_DIR, path.basename(item.filename));
    if (fs.existsSync(p)) {
      try {
        fs.unlinkSync(p);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
  store.exportedClips = store.exportedClips.filter((e) => e.id !== req.params.id);
  store.youtubeQueue = store.youtubeQueue.filter((q) => q.exportedClipId !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// Auto-Produce Best Clip(s), Phone Push (Telegram), & YouTube Approval Queue
// -------------------------
app.post('/api/exports/auto-produce', async (req, res) => {
  const schema = z.object({
    candidateIds: z.array(z.string()).optional(),
    topN: z.number().int().min(1).max(5).default(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid auto-produce request.' });
    return;
  }
  const store = getStore();
  const pool =
    parsed.data.candidateIds && parsed.data.candidateIds.length > 0
      ? store.candidates.filter((c) => parsed.data.candidateIds!.includes(c.id))
      : store.candidates;
  if (pool.length === 0) {
    res.status(400).json({ error: 'No clip candidates available to auto-produce.' });
    return;
  }
  const result = await autoProduceBestClips(pool, { forceTopN: parsed.data.topN });
  res.json(result);
});

app.post('/api/exports/:id/send-telegram', async (req, res) => {
  const store = getStore();
  const clip = store.exportedClips.find((e) => e.id === req.params.id);
  if (!clip) {
    res.status(404).json({ error: 'Exported clip not found.' });
    return;
  }
  const videoPath = path.join(EXPORTS_DIR, path.basename(clip.filename));
  const result = await sendVideoToTelegramPhone({
    videoPath,
    caption: `${clip.title}\n${clip.aspectRatio} · ${clip.durationSec}s · Rendered by AI Clip Studio`,
  });
  clip.telegramStatus = result.message;
  if (result.ok) clip.telegramSentAt = new Date().toISOString();
  saveStore(store);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/youtube-queue', async (req, res) => {
  const schema = z.object({
    exportedClipId: z.string().optional(),
    mediaId: z.string().optional(),
    uploadFormat: z.enum(['short', 'long']).optional(),
    privacyStatus: z.enum(['private', 'unlisted', 'public']).default('private'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.exportedClipId && !parsed.data.mediaId)) {
    res.status(400).json({ error: 'Select an exported clip or an uploaded video from your library.' });
    return;
  }
  const store = getStore();

  if (parsed.data.exportedClipId) {
    const clip = store.exportedClips.find((e) => e.id === parsed.data.exportedClipId);
    if (!clip) {
      res.status(404).json({ error: 'Exported clip not found.' });
      return;
    }
    const inferredFormat: 'short' | 'long' =
      parsed.data.uploadFormat ??
      (clip.aspectRatio === '16:9' || clip.durationSec > 180 ? 'long' : 'short');

    const existing = store.youtubeQueue.find((q) => q.exportedClipId === clip.id);
    if (existing) {
      if (parsed.data.uploadFormat && existing.uploadFormat !== parsed.data.uploadFormat && existing.status !== 'uploaded') {
        existing.uploadFormat = parsed.data.uploadFormat;
        if (parsed.data.uploadFormat === 'long') {
          existing.title = existing.title.replace(/\s*#shorts\b/gi, '').trim();
          existing.hashtags = existing.hashtags.filter((h) => h.toLowerCase() !== '#shorts');
        } else if (!/#shorts\b/i.test(existing.title)) {
          existing.title = `${existing.title.slice(0, 88)} #Shorts`.trim();
        }
        saveStore(store);
      }
      res.json(existing);
      return;
    }

    const cand = clip.candidateId ? store.candidates.find((c) => c.id === clip.candidateId) : undefined;
    const meta = await generateYouTubeMetadata(cand ?? { title: clip.title }, inferredFormat);
    const record: YouTubeUploadRecord = {
      id: newId('ytq'),
      exportedClipId: clip.id,
      sourceLabel: clip.title,
      candidateId: clip.candidateId,
      uploadFormat: inferredFormat,
      title: meta.title,
      description: meta.description,
      hashtags: meta.hashtags,
      categoryId: '20',
      privacyStatus: parsed.data.privacyStatus,
      status: 'awaiting_approval',
      createdAt: new Date().toISOString(),
    };
    clip.youtubeUploadId = record.id;
    store.youtubeQueue.unshift(record);
    saveStore(store);
    res.status(201).json(record);
    return;
  }

  const media = store.media.find((m) => m.id === parsed.data.mediaId);
  if (!media || !media.storedFilename) {
    res.status(404).json({ error: 'Uploaded video file not found in Media Library.' });
    return;
  }
  const format: 'short' | 'long' = parsed.data.uploadFormat ?? 'long';
  const existing = store.youtubeQueue.find((q) => q.mediaId === media.id && !q.exportedClipId);
  if (existing) {
    if (parsed.data.uploadFormat && existing.uploadFormat !== parsed.data.uploadFormat && existing.status !== 'uploaded') {
      existing.uploadFormat = parsed.data.uploadFormat;
      saveStore(store);
    }
    res.json(existing);
    return;
  }

  const cleanName = media.filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const transcript = store.transcripts.find((t) => t.mediaId === media.id);
  const sampleDialogue = transcript?.segments
    ?.slice(0, 6)
    .map((s) => s.text)
    .join(' ');
  const meta = await generateYouTubeMetadata(
    { title: cleanName || media.filename, originalDialogue: sampleDialogue },
    format
  );
  const record: YouTubeUploadRecord = {
    id: newId('ytq'),
    mediaId: media.id,
    sourceLabel: media.filename,
    uploadFormat: format,
    title: meta.title,
    description: meta.description,
    hashtags: meta.hashtags,
    categoryId: '20',
    privacyStatus: parsed.data.privacyStatus,
    status: 'awaiting_approval',
    createdAt: new Date().toISOString(),
  };
  store.youtubeQueue.unshift(record);
  saveStore(store);
  res.status(201).json(record);
});

app.patch('/api/youtube-queue/:id', (req, res) => {
  const store = getStore();
  const item = store.youtubeQueue.find((q) => q.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'YouTube draft not found.' });
    return;
  }
  if (typeof req.body.title === 'string') item.title = req.body.title.trim().slice(0, 100);
  if (typeof req.body.description === 'string') item.description = req.body.description.slice(0, 4800);
  if (Array.isArray(req.body.hashtags)) item.hashtags = req.body.hashtags.map(String).slice(0, 10);
  if (['private', 'unlisted', 'public'].includes(req.body.privacyStatus)) {
    item.privacyStatus = req.body.privacyStatus;
  }
  if (req.body.uploadFormat === 'short' || req.body.uploadFormat === 'long') {
    item.uploadFormat = req.body.uploadFormat;
  }
  saveStore(store);
  res.json(item);
});

app.post('/api/youtube-queue/:id/approve-upload', async (req, res) => {
  const store = getStore();
  const item = store.youtubeQueue.find((q) => q.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'YouTube draft not found.' });
    return;
  }
  if (!req.body.explicitUserApproval) {
    res.status(400).json({ error: 'Explicit user approval is required before uploading to YouTube.' });
    return;
  }

  let videoPath = '';
  if (item.exportedClipId) {
    const clip = store.exportedClips.find((e) => e.id === item.exportedClipId);
    if (!clip) {
      res.status(404).json({ error: 'Linked exported MP4 clip not found.' });
      return;
    }
    videoPath = path.join(EXPORTS_DIR, path.basename(clip.filename));
  } else if (item.mediaId) {
    const media = store.media.find((m) => m.id === item.mediaId);
    if (!media || !media.storedFilename) {
      res.status(404).json({ error: 'Linked Media Library video file not found.' });
      return;
    }
    videoPath = path.join(UPLOADS_DIR, path.basename(media.storedFilename));
  } else {
    res.status(404).json({ error: 'No linked video file found for this YouTube draft.' });
    return;
  }

  item.approvedAt = new Date().toISOString();
  item.status = 'uploading';
  saveStore(store);

  const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim() || undefined;
  const result = await uploadVideoToYouTube({
    record: item,
    videoPath,
    accessTokenOverride: bearer,
  });
  if (result.ok) {
    item.status = 'uploaded';
    item.youtubeVideoId = result.videoId;
    item.youtubeUrl = result.youtubeUrl;
    item.uploadedAt = new Date().toISOString();
    item.errorMessage = undefined;
    saveStore(store);
    res.json({ ok: true, record: item });
  } else {
    item.status = 'failed';
    item.errorMessage = result.error;
    saveStore(store);
    res.status(result.authError ? 401 : 400).json({
      ok: false,
      error: result.error,
      authError: Boolean(result.authError),
      record: item,
    });
  }
});

app.delete('/api/youtube-queue/:id', (req, res) => {
  const store = getStore();
  store.youtubeQueue = store.youtubeQueue.filter((q) => q.id !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// Safe Static Media Serving Routes (path traversal protected)
// -------------------------
app.get('/api/files/uploads/:name', (req, res) => {
  sendSafeFile(res, UPLOADS_DIR, req.params.name, false);
});
app.get('/api/files/exports/:name', (req, res) => {
  sendSafeFile(res, EXPORTS_DIR, req.params.name, req.query.download === '1');
});
app.get('/api/files/subtitles/:name', (req, res) => {
  sendSafeFile(res, SUBTITLES_DIR, req.params.name, true);
});
app.get('/api/files/thumbs/:name', (req, res) => {
  sendSafeFile(res, THUMBS_DIR, req.params.name, false);
});

// -------------------------
// Model Manager
// -------------------------
app.put('/api/models/:id', (req, res) => {
  const schema = z.object({
    modelId: z.string().trim().min(1).max(200).optional(),
    endpoint: z.string().trim().min(1).max(300).optional(),
    enabled: z.boolean().optional(),
    temperature: z.number().min(0).max(2).optional(),
    maxOutputTokens: z.number().int().min(128).max(8192).optional(),
    timeoutSec: z.number().int().min(5).max(300).optional(),
    retries: z.number().int().min(0).max(5).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid model configuration values.' });
    return;
  }
  const store = getStore();
  const model = store.modelConfigs.find((m) => m.id === req.params.id);
  if (!model) {
    res.status(404).json({ error: 'Model not found.' });
    return;
  }
  Object.assign(model, parsed.data);
  if (parsed.data.endpoint && model.provider === 'local_openai') {
    store.settings.localLlmBaseUrl = parsed.data.endpoint;
  }
  saveStore(store);
  res.json(model);
});

app.post('/api/models/:id/test', async (req, res) => {
  const store = getStore();
  const model = store.modelConfigs.find((m) => m.id === req.params.id);
  if (!model) {
    res.status(404).json({ error: 'Model not found.' });
    return;
  }
  const result =
    model.provider === 'gemini' ? await testGeminiConnection() : await testLocalModel(model);
  model.lastStatus = result.ok ? 'connected' : 'unavailable';
  model.lastMessage = result.message;
  model.lastCheckedAt = new Date().toISOString();
  saveStore(store);
  res.json({ model, ...result });
});

// -------------------------
// API Connections Live Tester (no secret keys exposed to client)
// -------------------------
app.post('/api/integrations/test/:service', async (req, res) => {
  const store = getStore();
  const service = req.params.service;
  if (service === 'tavily') {
    res.json(await testTavilyConnection());
    return;
  }
  if (service === 'youtube') {
    res.json(await testYouTubeConnection());
    return;
  }
  if (service === 'gemini') {
    res.json(await testGeminiConnection());
    return;
  }
  if (service === 'groq') {
    res.json(await testGroqConnection());
    return;
  }
  if (service === 'mistral') {
    res.json(await testMistralConnection());
    return;
  }
  if (service === 'kokoro_tts') {
    res.json(await testKokoroTtsConnection());
    return;
  }
  if (service === 'pollinations') {
    res.json(await testPollinationsConnection());
    return;
  }
  if (service === 'kling') {
    res.json(await testKlingConnection());
    return;
  }
  if (service === 'local_llm') {
    try {
      const models = await listLocalModels(store.settings.localLlmBaseUrl);
      res.json({
        ok: true,
        message: `Reachable — ${models.length} model(s) listed: ${models.slice(0, 6).join(', ') || 'none'}.`,
      });
    } catch (err) {
      res.json({
        ok: false,
        message: `Cannot reach ${store.settings.localLlmBaseUrl} (${err instanceof Error ? err.message : 'offline'}).`,
      });
    }
    return;
  }
  if (service === 'ffmpeg') {
    res.json({
      ok: FFMPEG_AVAILABLE && FFPROBE_AVAILABLE,
      message: FFMPEG_AVAILABLE
        ? 'FFmpeg & FFprobe are ready on the server for real MP4 clipping and 9:16 exports.'
        : 'FFmpeg binary not found in server PATH.',
    });
    return;
  }
  if (service === 'telegram') {
    res.json(await testTelegramConnection());
    return;
  }
  if (service === 'youtube_upload') {
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim() || undefined;
    res.json(await testYouTubeUploadConnection(bearer));
    return;
  }
  if (service === 'colab_mcp') {
    res.json(await testColabMcpConnection(store.colabMcp.url));
    return;
  }
  res.status(404).json({ ok: false, message: 'Unknown integration service.' });
});

// -------------------------
// Google Colab 15 GB RAM MCP Worker Bridge
// -------------------------
app.put('/api/colab', (req, res) => {
  const schema = z.object({
    enabled: z.boolean().optional(),
    url: z
      .string()
      .trim()
      .max(300)
      .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Tunnel URL must start with https:// or http://')
      .optional(),
    preferredTool: z.string().trim().min(1).max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Colab MCP settings.' });
    return;
  }
  const store = getStore();
  store.colabMcp = {
    ...store.colabMcp,
    ...parsed.data,
  };
  saveStore(store);
  res.json(store.colabMcp);
});

app.post('/api/colab/test', async (req, res) => {
  const store = getStore();
  const candidateUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : store.colabMcp.url;
  if (candidateUrl && !/^https?:\/\//i.test(candidateUrl)) {
    res.status(400).json({ ok: false, message: 'Tunnel URL must start with https:// or http://.' });
    return;
  }
  if (typeof req.body?.url === 'string') {
    store.colabMcp.url = candidateUrl;
  }
  const result = await testColabMcpConnection(store.colabMcp.url);
  store.colabMcp = {
    ...store.colabMcp,
    lastStatus: result.ok ? 'connected' : 'unavailable',
    lastMessage: result.message,
    ramTotalMb: result.ramTotalMb,
    ramFreeMb: result.ramFreeMb,
    gpuName: result.gpuName,
    latencyMs: result.latencyMs,
    tools: result.tools,
    lastCheckedAt: new Date().toISOString(),
  };
  saveStore(store);
  res.json({ colabMcp: store.colabMcp, ...result });
});

app.get('/api/colab/notebook', (_req, res) => {
  const nbPath = path.resolve(__dirname, 'backend', 'colab_15gb_mcp_worker.ipynb');
  if (!fs.existsSync(nbPath)) {
    res.status(404).json({ error: 'Colab worker notebook not found on server.' });
    return;
  }
  res.download(nbPath, 'colab_15gb_mcp_worker.ipynb');
});

// -------------------------
// 2D Storytelling Video Studio (up to 60s + Real Voice Narration TTS)
// -------------------------
app.post('/api/stories/storyboard', async (req, res) => {
  const schema = z.object({
    prompt: z.string().trim().min(5).max(1200),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default('hinglish'),
    artStyle: z
      .enum(['cinematic_photo', 'unreal_3d', 'comic_neon', 'anime_sunset', 'pixel_retro', 'minimal_flat', 'mystery_dark', 'watercolor_story', 'paper_cutout'])
      .default('cinematic_photo'),
    targetDurationSec: z.number().min(15).max(90).default(30),
    voice: z.enum(STORY_VOICE_IDS).default('en-US-AndrewMultilingualNeural'),
    voiceStyle: z.enum(STORY_VOICE_STYLE_IDS).default('energetic'),
    voiceEnabled: z.boolean().default(true),
    aspectRatio: z.enum(['9:16', '16:9']).default('9:16'),
    autoGenerateImages: z.boolean().default(true),
    imageModelId: z.string().default('auto_best_free'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid story parameters.' });
    return;
  }
  try {
    const generated = await generate2DStoryboard({
      prompt: parsed.data.prompt,
      language: parsed.data.language as LanguageOption,
      artStyle: parsed.data.artStyle as StoryArtStyle,
      targetDurationSec: parsed.data.targetDurationSec,
    });

    const validImageModels = new Set(listFreeImageModels().map((m) => m.id));
    const activeModel = (
      validImageModels.has(parsed.data.imageModelId as FreeImageModelId)
        ? parsed.data.imageModelId
        : 'auto_best_free'
    ) as FreeImageModelId;
    const imageWarnings: string[] = [];

    if (parsed.data.autoGenerateImages && activeModel !== 'builtin_canvas' && generated.scenes.length > 0) {
      const batch = await generateBatchSceneImages({
        modelId: activeModel,
        prompts: generated.scenes.map((sc) => (sc.visualDescription || sc.caption || sc.narration || '').trim()),
        artStyle: parsed.data.artStyle,
        aspectRatio: parsed.data.aspectRatio,
      });
      imageWarnings.push(...batch.warnings);
      generated.scenes = generated.scenes.map((sc, idx) =>
        batch.dataUrls[idx] ? { ...sc, customImageDataUrl: batch.dataUrls[idx] } : sc
      );
    }

    const store = getStore();
    const project: StoryProject = {
      id: newId('story'),
      title: generated.title,
      prompt: parsed.data.prompt,
      language: parsed.data.language as LanguageOption,
      artStyle: parsed.data.artStyle as StoryArtStyle,
      voice: parsed.data.voice,
      voiceStyle: parsed.data.voiceStyle as StoryVoiceStyle,
      voiceEnabled: parsed.data.voiceEnabled,
      aspectRatio: parsed.data.aspectRatio,
      targetDurationSec: Math.round(parsed.data.targetDurationSec),
      scenes: generated.scenes,
      createdAt: new Date().toISOString(),
    };
    store.stories.unshift(project);
    saveStore(store);
    res.status(201).json({ ...project, imageWarnings });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Could not generate 2D storyboard.',
    });
  }
});

app.post('/api/stories/voice-preview', async (req, res) => {
  const schema = z.object({
    text: z.string().trim().min(1).max(450),
    voice: z.enum(STORY_VOICE_IDS).default('en-US-AndrewMultilingualNeural'),
    voiceStyle: z.enum(STORY_VOICE_STYLE_IDS).default('energetic'),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default('hinglish'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid voice preview input.' });
    return;
  }
  try {
    const preview = await previewStoryVoice({
      text: parsed.data.text,
      voice: parsed.data.voice,
      voiceStyle: parsed.data.voiceStyle as StoryVoiceStyle,
      language: parsed.data.language as LanguageOption,
    });
    res.json(preview);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Voice preview generation failed.',
    });
  }
});

app.get('/api/stories/image-models', (_req, res) => {
  res.json({ models: listFreeImageModels() });
});

app.post('/api/stories/generate-image', async (req, res) => {
  const schema = z.object({
    modelId: z.enum(FREE_IMAGE_MODEL_IDS),
    prompt: z.string().trim().min(3).max(800),
    artStyle: z.string().default('cinematic_photo'),
    aspectRatio: z.enum(['9:16', '16:9']).default('9:16'),
    seed: z.number().int().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: parsed.error.issues[0]?.message || 'Invalid image request.' });
    return;
  }
  const result = await generateFreeSceneImage({
    modelId: parsed.data.modelId as FreeImageModelId,
    prompt: parsed.data.prompt,
    artStyle: parsed.data.artStyle,
    aspectRatio: parsed.data.aspectRatio,
    seed: parsed.data.seed,
  });
  res.status(result.ok ? 200 : 200).json(result);
});

app.put('/api/stories/:id', (req, res) => {
  const store = getStore();
  const story = store.stories.find((s) => s.id === req.params.id);
  if (!story) {
    res.status(404).json({ error: 'Story project not found.' });
    return;
  }
  if (typeof req.body.title === 'string') story.title = req.body.title.trim().slice(0, 120);
  if (['hindi', 'hinglish', 'english', 'auto'].includes(req.body.language)) {
    story.language = req.body.language as LanguageOption;
  }
  if (['cinematic_photo', 'unreal_3d', 'comic_neon', 'anime_sunset', 'pixel_retro', 'minimal_flat', 'mystery_dark', 'watercolor_story', 'paper_cutout'].includes(req.body.artStyle)) {
    story.artStyle = req.body.artStyle as StoryArtStyle;
  }
  if ((STORY_VOICE_IDS as readonly string[]).includes(req.body.voice)) {
    story.voice = req.body.voice;
  }
  if ((STORY_VOICE_STYLE_IDS as readonly string[]).includes(req.body.voiceStyle)) {
    story.voiceStyle = req.body.voiceStyle as StoryVoiceStyle;
  }
  if (typeof req.body.voiceEnabled === 'boolean') {
    story.voiceEnabled = req.body.voiceEnabled;
  }
  if (['9:16', '16:9'].includes(req.body.aspectRatio)) {
    story.aspectRatio = req.body.aspectRatio;
  }
  if (Array.isArray(req.body.scenes)) {
    story.scenes = req.body.scenes.slice(0, 8) as StoryScene[];
  }
  saveStore(store);
  res.json(story);
});

app.post('/api/stories/:id/render', async (req, res) => {
  if (!FFMPEG_AVAILABLE) {
    res.status(503).json({ error: 'FFmpeg is not installed on the server.' });
    return;
  }
  const store = getStore();
  const story = store.stories.find((s) => s.id === req.params.id);
  if (!story) {
    res.status(404).json({ error: 'Story project not found.' });
    return;
  }
  const defaultLang: 'hindi' | 'hinglish' | 'english' | 'auto' =
    story.language === 'hindi' ||
    story.language === 'hinglish' ||
    story.language === 'english' ||
    story.language === 'auto'
      ? story.language
      : 'hinglish';
  const schema = z.object({
    voice: z.enum(STORY_VOICE_IDS).default(story.voice),
    voiceStyle: z
      .enum(STORY_VOICE_STYLE_IDS)
      .default(story.voiceStyle ?? 'energetic'),
    voiceEnabled: z.boolean().default(story.voiceEnabled !== false),
    aspectRatio: z.enum(['9:16', '16:9']).default(story.aspectRatio),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default(defaultLang),
    scenes: z
      .array(
        z.object({
          id: z.string(),
          sceneNumber: z.number(),
          narration: z.string(),
          caption: z.string(),
          visualDescription: z.string().default(''),
          backgroundType: z.enum(['city', 'forest', 'room', 'highway', 'rooftop', 'arcade']),
          characterPose: z.enum(['standing', 'running', 'surprised', 'talking', 'celebrating', 'sneaking']),
          cameraMotion: z.enum(['zoom_in', 'zoom_out', 'pan_left', 'pan_right']),
          primaryColor: z.string(),
          accentColor: z.string(),
          durationSec: z.number().min(2).max(20),
          frameDataUrl: z.string().startsWith('data:image/'),
        })
      )
      .min(1)
      .max(8),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid render payload.' });
    return;
  }

  const exportId = newId('exp');
  try {
    const rendered = await render2DStoryVideo({
      exportId,
      aspectRatio: parsed.data.aspectRatio,
      voice: parsed.data.voice,
      voiceStyle: parsed.data.voiceStyle as StoryVoiceStyle,
      voiceEnabled: parsed.data.voiceEnabled,
      language: parsed.data.language as LanguageOption,
      scenes: parsed.data.scenes as Array<StoryScene & { frameDataUrl: string }>,
      preset:
        ENV.FFMPEG_PRESET === 'ultrafast'
          ? 'ultrafast'
          : store.settings.ffmpegPreset || ENV.FFMPEG_PRESET || 'veryfast',
    });

    const exported: ExportedClip = {
      id: exportId,
      mediaId: story.id,
      title: `[2D Story] ${story.title}`,
      filename: rendered.filename,
      downloadUrl: `/api/files/exports/${rendered.filename}`,
      srtUrl: rendered.srtUrl,
      vttUrl: rendered.vttUrl,
      startSec: 0,
      endSec: rendered.totalDurationSec,
      durationSec: rendered.totalDurationSec,
      width: rendered.width,
      height: rendered.height,
      aspectRatio: parsed.data.aspectRatio,
      subtitleStyle: 'gaming',
      textOverlay: rendered.narrationGenerated ? `Voice: ${parsed.data.voice}` : '',
      fileSizeBytes: rendered.fileSizeBytes,
      renderedWith: 'ffmpeg',
      status: 'completed',
      createdAt: new Date().toISOString(),
    };

    store.exportedClips.unshift(exported);
    story.exportedClipId = exportId;
    story.voice = parsed.data.voice;
    story.voiceStyle = parsed.data.voiceStyle as StoryVoiceStyle;
    story.voiceEnabled = parsed.data.voiceEnabled;
    story.aspectRatio = parsed.data.aspectRatio;
    story.language = parsed.data.language as LanguageOption;
    saveStore(store);

    res.status(201).json({
      story,
      exported,
      narrationGenerated: rendered.narrationGenerated,
      voiceWarnings: rendered.voiceWarnings,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '2D Story MP4 rendering failed.',
    });
  }
});

app.post(
  '/api/stories/render-custom',
  customStoryUpload.fields([
    { name: 'images', maxCount: 12 },
    { name: 'audio', maxCount: 1 },
    { name: 'sceneAudios', maxCount: 12 },
  ]),
  async (req, res) => {
    const filesMap = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
    const imageFiles = filesMap.images ?? [];
    const fullAudioFile = filesMap.audio?.[0];
    const sceneAudioFiles = filesMap.sceneAudios ?? [];
    const allUploadedPaths = [
      ...imageFiles.map((f) => f.path),
      ...(fullAudioFile ? [fullAudioFile.path] : []),
      ...sceneAudioFiles.map((f) => f.path),
    ];

    const cleanup = () => {
      for (const p of allUploadedPaths) {
        if (fs.existsSync(p)) {
          try {
            fs.unlinkSync(p);
          } catch {
            // Ignore temp cleanup
          }
        }
      }
    };

    try {
      if (!FFMPEG_AVAILABLE) {
        res.status(503).json({ error: 'FFmpeg is not installed on the server.' });
        return;
      }
      if (imageFiles.length === 0) {
        res.status(400).json({ error: 'Upload at least one image (PNG, JPG, or WebP).' });
        return;
      }

      const rawMeta = typeof req.body?.metadata === 'string' ? req.body.metadata : '{}';
      const metaSchema = z.object({
        title: z.string().trim().min(1).max(120).default('Custom 2D Story'),
        aspectRatio: z.enum(['9:16', '16:9']).default('9:16'),
        fitMode: z.enum(['cover', 'contain']).default('contain'),
        syncToAudio: z.boolean().default(true),
        slides: z
          .array(
            z.object({
              caption: z.string().max(180).default(''),
              cameraMotion: z.enum(['zoom_in', 'zoom_out', 'pan_left', 'pan_right']).default('zoom_in'),
              durationSec: z.number().min(1.5).max(60).default(5),
              sceneAudioIndex: z.number().int().min(0).optional(),
            })
          )
          .default([]),
      });

      let parsedJson: unknown = {};
      try {
        parsedJson = JSON.parse(rawMeta);
      } catch {
        res.status(400).json({ error: 'Invalid metadata JSON payload.' });
        return;
      }
      const parsed = metaSchema.safeParse(parsedJson);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid custom video settings.' });
        return;
      }

      const slides = imageFiles.map((img, idx) => {
        const meta = parsed.data.slides[idx];
        const audioIdx = meta?.sceneAudioIndex;
        const audioPath =
          typeof audioIdx === 'number' && sceneAudioFiles[audioIdx]
            ? sceneAudioFiles[audioIdx].path
            : undefined;
        return {
          imagePath: img.path,
          caption: meta?.caption ?? '',
          cameraMotion: meta?.cameraMotion ?? 'zoom_in',
          durationSec: meta?.durationSec ?? 5,
          audioPath,
        };
      });

      const store = getStore();
      const exportId = newId('exp');
      const rendered = await renderCustomMediaVideo({
        exportId,
        aspectRatio: parsed.data.aspectRatio,
        fitMode: parsed.data.fitMode,
        syncToAudio: parsed.data.syncToAudio,
        fullAudioPath: fullAudioFile?.path,
        slides,
        preset:
          ENV.FFMPEG_PRESET === 'ultrafast'
            ? 'ultrafast'
            : store.settings.ffmpegPreset || ENV.FFMPEG_PRESET || 'veryfast',
      });

      const exported: ExportedClip = {
        id: exportId,
        mediaId: exportId,
        title: `[Custom Video] ${parsed.data.title}`,
        filename: rendered.filename,
        downloadUrl: `/api/files/exports/${rendered.filename}`,
        srtUrl: rendered.srtUrl,
        vttUrl: rendered.vttUrl,
        startSec: 0,
        endSec: rendered.totalDurationSec,
        durationSec: rendered.totalDurationSec,
        width: rendered.width,
        height: rendered.height,
        aspectRatio: parsed.data.aspectRatio,
        subtitleStyle: 'gaming',
        textOverlay: rendered.hasAudio ? 'Custom Audio' : '',
        fileSizeBytes: rendered.fileSizeBytes,
        renderedWith: 'ffmpeg',
        status: 'completed',
        createdAt: new Date().toISOString(),
      };

      store.exportedClips.unshift(exported);
      saveStore(store);

      res.status(201).json({ exported, hasAudio: rendered.hasAudio });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Custom video rendering failed.',
      });
    } finally {
      cleanup();
    }
  }
);

app.post(
  '/api/stories/auto-plan',
  customStoryUpload.fields([
    { name: 'images', maxCount: 12 },
    { name: 'audio', maxCount: 1 },
  ]),
  async (req, res) => {
    const filesMap = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
    const imageFiles = filesMap.images ?? [];
    const audioFile = filesMap.audio?.[0];
    const allUploadedPaths = [
      ...imageFiles.map((f) => f.path),
      ...(audioFile ? [audioFile.path] : []),
    ];

    const cleanup = () => {
      for (const p of allUploadedPaths) {
        if (fs.existsSync(p)) {
          try {
            fs.unlinkSync(p);
          } catch {
            // Ignore temp cleanup
          }
        }
      }
    };

    try {
      const hasImages = imageFiles.length > 0;
      const hasAudio = Boolean(audioFile);
      const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const hasPrompt = rawPrompt.length >= 3;

      if (!hasImages && !hasAudio && !hasPrompt) {
        res.status(400).json({
          error: 'Provide at least one input: images, an audio file, or a story prompt.',
        });
        return;
      }

      const rawMeta = typeof req.body?.metadata === 'string' ? req.body.metadata : '{}';
      const metaSchema = z.object({
        language: z.enum(['hinglish', 'hindi', 'english', 'auto']).default('hinglish'),
        artStyle: z
          .enum([
            'cinematic_photo',
            'unreal_3d',
            'comic_neon',
            'anime_sunset',
            'pixel_retro',
            'minimal_flat',
            'mystery_dark',
            'watercolor_story',
            'paper_cutout',
          ])
          .default('cinematic_photo'),
        targetDurationSec: z.number().min(15).max(60).default(30),
        voice: z.enum(STORY_VOICE_IDS).default('en-US-AndrewMultilingualNeural'),
        voiceStyle: z
          .enum(STORY_VOICE_STYLE_IDS)
          .default('energetic'),
        voiceEnabled: z.boolean().default(true),
        aspectRatio: z.enum(['9:16', '16:9']).default('9:16'),
        imageModelId: z.string().default('auto_best_free'),
      });

      let parsedMetaJson: unknown = {};
      try {
        parsedMetaJson = JSON.parse(rawMeta);
      } catch {
        res.status(400).json({ error: 'Invalid metadata JSON.' });
        return;
      }
      const parsed = metaSchema.safeParse(parsedMetaJson);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid auto-create settings.',
        });
        return;
      }

      const opts = parsed.data;
      const mode: 'images' | 'audio' | 'prompt' | 'images_audio' =
        hasImages && hasAudio
          ? 'images_audio'
          : hasImages
          ? 'images'
          : hasAudio
          ? 'audio'
          : 'prompt';

      let title = '';
      let scenes: StoryScene[] = [];
      let transcript = '';
      let audioDurationSec: number | null = null;
      const imageWarnings: string[] = [];

      if (mode === 'images' || mode === 'images_audio') {
        const planned = await generateStoryboardFromImages({
          images: imageFiles.map((f) => ({
            path: f.path,
            mimeType: f.mimetype || 'image/jpeg',
            filename: f.originalname || 'image.png',
          })),
          language: opts.language,
          artStyle: opts.artStyle,
          userHint: rawPrompt || undefined,
        });
        title = planned.title;
        scenes = planned.scenes;
      } else if (mode === 'audio' && audioFile) {
        const planned = await generateStoryboardFromAudio({
          audioPath: audioFile.path,
          language: opts.language,
          artStyle: opts.artStyle,
          userHint: rawPrompt || undefined,
        });
        title = planned.title;
        transcript = planned.transcript;
        audioDurationSec = planned.audioDurationSec;
        scenes = planned.scenes;
      } else {
        const planned = await generate2DStoryboard({
          prompt: rawPrompt,
          language: opts.language,
          artStyle: opts.artStyle,
          targetDurationSec: opts.targetDurationSec,
        });
        title = planned.title;
        scenes = planned.scenes;
      }

      // For audio-only & prompt-only, generate AI scene art across all scenes cleanly
      const validImageModels = new Set(listFreeImageModels().map((m) => m.id));
      const activeModel = (
        validImageModels.has(opts.imageModelId as FreeImageModelId)
          ? opts.imageModelId
          : 'auto_best_free'
      ) as FreeImageModelId;
      let requestedModel = activeModel;

      if ((mode === 'audio' || mode === 'prompt') && activeModel !== 'builtin_canvas' && scenes.length > 0) {
        const batch = await generateBatchSceneImages({
          modelId: activeModel,
          prompts: scenes.map((sc) => (sc.visualDescription || sc.caption || sc.narration || '').trim()),
          artStyle: opts.artStyle,
          aspectRatio: opts.aspectRatio,
        });
        requestedModel = batch.modelUsed;
        imageWarnings.push(...batch.warnings);
        scenes = scenes.map((sc, idx) =>
          batch.dataUrls[idx] ? { ...sc, customImageDataUrl: batch.dataUrls[idx] } : sc
        );
      }

      const store = getStore();
      const totalDur = Math.min(
        180,
        Math.round(scenes.reduce((sum, s) => sum + (Number(s.durationSec) || 5), 0))
      );
      const story: StoryProject = {
        id: newId('sty'),
        title,
        prompt:
          rawPrompt ||
          (mode === 'images'
            ? `Auto story from ${imageFiles.length} image(s)`
            : mode === 'audio'
            ? `Auto story from audio (${audioFile?.originalname || 'audio'})`
            : `Auto story from images & audio`),
        language: opts.language,
        artStyle: opts.artStyle,
        voice: opts.voice,
        voiceStyle: opts.voiceStyle,
        voiceEnabled: mode === 'audio' || mode === 'images_audio' ? false : opts.voiceEnabled,
        aspectRatio: opts.aspectRatio,
        targetDurationSec: audioDurationSec ? Math.round(audioDurationSec) : totalDur,
        scenes,
        createdAt: new Date().toISOString(),
      };

      store.stories.unshift(story);
      saveStore(store);

      res.status(201).json({
        mode,
        story,
        transcript,
        audioDurationSec,
        imageWarnings,
        imageModelUsed: requestedModel,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Auto video planning failed.',
      });
    } finally {
      cleanup();
    }
  }
);

app.delete('/api/stories/:id', (req, res) => {
  const store = getStore();
  store.stories = store.stories.filter((s) => s.id !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// Viral Growth & Monetization AI Engine (YouTube + TikTok)
// -------------------------
app.post('/api/growth/blueprint', async (req, res) => {
  const schema = z.object({
    topic: z.string().trim().max(500).default(''),
    nicheId: z.string().trim().default('mystery_facts'),
    platformTarget: z.enum(['both_short', 'tiktok_rewards_60plus', 'youtube_long']).default('both_short'),
    monetizationGoal: z.enum(['adsense_rpm', 'tiktok_rewards', 'affiliate_product', 'sponsorship']).default('adsense_rpm'),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default('hinglish'),
    artStyle: z
      .enum(['cinematic_photo', 'unreal_3d', 'comic_neon', 'anime_sunset', 'pixel_retro', 'minimal_flat', 'mystery_dark', 'watercolor_story', 'paper_cutout'])
      .default('cinematic_photo'),
    targetDurationSec: z.number().min(15).max(90).optional(),
    autoGenerateImages: z.boolean().default(true),
    imageModelId: z.string().default('auto_best_free'),
    createStoryProject: z.boolean().default(true),
    voice: z.enum(STORY_VOICE_IDS).default('en-US-AndrewMultilingualNeural'),
    voiceStyle: z.enum(STORY_VOICE_STYLE_IDS).default('energetic'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid blueprint options.' });
    return;
  }

  try {
    const bp = await generateViralBlueprint({
      topic: parsed.data.topic,
      nicheId: parsed.data.nicheId,
      platformTarget: parsed.data.platformTarget,
      monetizationGoal: parsed.data.monetizationGoal,
      language: parsed.data.language as LanguageOption,
      artStyle: parsed.data.artStyle as StoryArtStyle,
      targetDurationSec: parsed.data.targetDurationSec,
    });

    const imageWarnings: string[] = [];
    const validImageModels = new Set(listFreeImageModels().map((m) => m.id));
    const activeModel = (
      validImageModels.has(parsed.data.imageModelId as FreeImageModelId)
        ? parsed.data.imageModelId
        : 'auto_best_free'
    ) as FreeImageModelId;

    if (parsed.data.autoGenerateImages && activeModel !== 'builtin_canvas' && bp.scenes.length > 0) {
      const batch = await generateBatchSceneImages({
        modelId: activeModel,
        prompts: bp.scenes.map((sc) => (sc.visualDescription || sc.caption || sc.narration || '').trim()),
        artStyle: parsed.data.artStyle,
        aspectRatio: bp.aspectRatio,
      });
      imageWarnings.push(...batch.warnings);
      bp.scenes = bp.scenes.map((sc, idx) =>
        batch.dataUrls[idx] ? { ...sc, customImageDataUrl: batch.dataUrls[idx] } : sc
      );
    }

    const store = getStore();
    let story: StoryProject | undefined;

    if (parsed.data.createStoryProject) {
      story = {
        id: newId('story'),
        title: bp.title,
        prompt: bp.topic,
        language: parsed.data.language as LanguageOption,
        artStyle: parsed.data.artStyle as StoryArtStyle,
        voice: parsed.data.voice,
        voiceStyle: parsed.data.voiceStyle as StoryVoiceStyle,
        voiceEnabled: true,
        aspectRatio: bp.aspectRatio,
        targetDurationSec: bp.recommendedDurationSec,
        scenes: bp.scenes,
        imageWarnings,
        createdAt: new Date().toISOString(),
      };
      bp.linkedStoryId = story.id;
      store.stories.unshift(story);
    }

    if (!Array.isArray(store.viralBlueprints)) store.viralBlueprints = [];
    store.viralBlueprints.unshift(bp);
    store.viralBlueprints = store.viralBlueprints.slice(0, 25);
    saveStore(store);

    res.status(201).json({ blueprint: bp, story, imageWarnings });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to generate viral blueprint.',
    });
  }
});

app.post('/api/growth/blueprints/:id/to-story', (req, res) => {
  const store = getStore();
  const bp = (store.viralBlueprints ?? []).find((b) => b.id === req.params.id);
  if (!bp) {
    res.status(404).json({ error: 'Viral blueprint not found.' });
    return;
  }
  const existing = bp.linkedStoryId
    ? store.stories.find((s) => s.id === bp.linkedStoryId)
    : undefined;
  if (existing) {
    res.json(existing);
    return;
  }
  const voice = (STORY_VOICE_IDS as readonly string[]).includes(req.body?.voice)
    ? req.body.voice
    : 'en-US-AndrewMultilingualNeural';
  const voiceStyle = (STORY_VOICE_STYLE_IDS as readonly string[]).includes(req.body?.voiceStyle)
    ? (req.body.voiceStyle as StoryVoiceStyle)
    : 'energetic';
  const story: StoryProject = {
    id: newId('story'),
    title: bp.title,
    prompt: bp.topic,
    language: bp.language,
    artStyle: bp.artStyle,
    voice,
    voiceStyle,
    voiceEnabled: true,
    aspectRatio: bp.aspectRatio,
    targetDurationSec: bp.recommendedDurationSec,
    scenes: bp.scenes,
    createdAt: new Date().toISOString(),
  };
  bp.linkedStoryId = story.id;
  store.stories.unshift(story);
  saveStore(store);
  res.status(201).json(story);
});

app.delete('/api/growth/blueprints/:id', (req, res) => {
  const store = getStore();
  store.viralBlueprints = (store.viralBlueprints ?? []).filter((b) => b.id !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

app.post('/api/growth/optimize', async (req, res) => {
  const schema = z.object({
    titleOrTopic: z.string().trim().min(2).max(300),
    scriptOrTranscript: z.string().max(3000).optional(),
    exportedClipId: z.string().optional(),
    language: z.enum(['hindi', 'hinglish', 'english', 'auto']).default('hinglish'),
    platformTarget: z.enum(['both_short', 'tiktok_rewards_60plus', 'youtube_long']).default('both_short'),
    monetizationGoal: z.enum(['adsense_rpm', 'tiktok_rewards', 'affiliate_product', 'sponsorship']).default('adsense_rpm'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a video title or topic.' });
    return;
  }

  let extraScript = parsed.data.scriptOrTranscript || '';
  if (!extraScript && parsed.data.exportedClipId) {
    const store = getStore();
    const clip = store.exportedClips.find((e) => e.id === parsed.data.exportedClipId);
    if (clip?.candidateId) {
      const cand = store.candidates.find((c) => c.id === clip.candidateId);
      if (cand?.originalDialogue) extraScript = cand.originalDialogue;
    } else if (clip?.mediaId) {
      const st = store.stories.find((s) => s.id === clip.mediaId);
      if (st?.scenes?.length) {
        extraScript = st.scenes.map((sc) => sc.narration).join(' ');
      }
    }
  }

  try {
    const optimized = await optimizeVideoGrowthMetadata({
      titleOrTopic: parsed.data.titleOrTopic,
      scriptOrTranscript: extraScript,
      language: parsed.data.language as LanguageOption,
      platformTarget: parsed.data.platformTarget,
      monetizationGoal: parsed.data.monetizationGoal,
    });
    res.json(optimized);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Could not optimize video metadata.',
    });
  }
});

app.put('/api/growth/tracker', (req, res) => {
  const schema = z.object({
    ytSubscribers: z.number().min(0).max(1000000000).optional(),
    ytWatchHours: z.number().min(0).max(100000000).optional(),
    ytShortsViews90d: z.number().min(0).max(100000000000).optional(),
    tiktokFollowers: z.number().min(0).max(1000000000).optional(),
    tiktokViews30d: z.number().min(0).max(100000000000).optional(),
    primaryNiche: z.string().max(120).optional(),
    affiliateOrProductOffer: z.string().max(200).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid monetization tracker metrics.' });
    return;
  }
  const store = getStore();
  store.monetizationTracker = {
    ...DEFAULT_MONETIZATION_TRACKER,
    ...(store.monetizationTracker ?? {}),
    ...parsed.data,
  };
  saveStore(store);
  res.json(store.monetizationTracker);
});

app.put('/api/settings', (req, res) => {
  const store = getStore();
  const body = req.body as Partial<typeof store.settings>;
  store.settings = {
    ...store.settings,
    ...body,
    discovery: {
      ...store.settings.discovery,
      ...(body.discovery ?? {}),
    },
    automation: {
      ...store.settings.automation,
      ...(body.automation ?? {}),
    },
  };
  saveStore(store);
  res.json(store.settings);
});

// -------------------------
// TikTok Direct Uploads
// -------------------------
app.post('/api/tiktok-queue', async (req, res) => {
  const schema = z.object({
    exportedClipId: z.string(),
    privacyLevel: z
      .enum(['SELF_ONLY', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'PUBLIC_TO_EVERYONE'])
      .default('PUBLIC_TO_EVERYONE'),
    uploadMode: z.enum(['direct', 'inbox']).default('direct'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select an exported clip to queue for TikTok.' });
    return;
  }
  const store = getStore();
  const clip = store.exportedClips.find((e) => e.id === parsed.data.exportedClipId);
  if (!clip) {
    res.status(404).json({ error: 'Exported clip not found.' });
    return;
  }

  const existing = store.tiktokQueue.find((q) => q.exportedClipId === clip.id);
  if (existing) {
    res.json(existing);
    return;
  }

  const cand = clip.candidateId ? store.candidates.find((c) => c.id === clip.candidateId) : undefined;
  const meta = await generateTikTokMetadata(cand ?? { title: clip.title });
  const record: TikTokUploadRecord = {
    id: newId('ttq'),
    exportedClipId: clip.id,
    candidateId: clip.candidateId,
    caption: `${meta.caption} ${meta.hashtags.join(' ')}`.trim().slice(0, 150),
    hashtags: meta.hashtags,
    privacyLevel: parsed.data.privacyLevel,
    uploadMode: parsed.data.uploadMode,
    status: 'awaiting_approval',
    createdAt: new Date().toISOString(),
  };

  if (!Array.isArray(store.tiktokQueue)) store.tiktokQueue = [];
  store.tiktokQueue.unshift(record);
  saveStore(store);
  res.status(201).json(record);
});

app.post('/api/tiktok-queue/:id/approve-upload', async (req, res) => {
  const store = getStore();
  const item = store.tiktokQueue.find((q) => q.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'TikTok draft not found.' });
    return;
  }
  const clip = store.exportedClips.find((e) => e.id === item.exportedClipId);
  if (!clip) {
    res.status(404).json({ error: 'Linked exported clip not found.' });
    return;
  }

  const videoPath = path.join(EXPORTS_DIR, path.basename(clip.filename));
  if (!fs.existsSync(videoPath)) {
    res.status(404).json({ error: 'Video file missing from server storage.' });
    return;
  }

  item.approvedAt = new Date().toISOString();
  item.status = 'uploading';
  saveStore(store);

  const sessionToken = process.env.TIKTOK_ACCESS_TOKEN;
  const result = await uploadVideoToTikTok({
    record: item,
    videoPath,
    accessTokenOverride: sessionToken,
  });

  if (result.ok) {
    item.status = 'uploaded';
    item.publishId = result.publishId;
    item.uploadedAt = new Date().toISOString();
    item.errorMessage = undefined;
    saveStore(store);
    res.json({ ok: true, record: item });
  } else {
    item.status = 'failed';
    item.errorMessage = result.error;
    saveStore(store);
    res.status(result.authError ? 401 : 400).json({
      ok: false,
      error: result.error,
      authError: Boolean(result.authError),
      record: item,
    });
  }
});

app.delete('/api/tiktok-queue/:id', (req, res) => {
  const store = getStore();
  store.tiktokQueue = (store.tiktokQueue ?? []).filter((q) => q.id !== req.params.id);
  saveStore(store);
  res.json({ deleted: true });
});

// -------------------------
// VS Code Python / Tauri Blueprint ZIP Exporter
// -------------------------
app.get('/api/export/files', (_req, res) => {
  res.json({
    files: collectBlueprintFiles().map((f) => ({
      path: f.relPath,
      group: f.group,
      sizeBytes: f.sizeBytes,
    })),
  });
});

app.get('/api/export/file', (req, res) => {
  const requested = String(req.query.path || '');
  const match = collectBlueprintFiles().find((f) => f.relPath === requested);
  if (!match) {
    res.status(404).json({ error: 'File not found in companion blueprint.' });
    return;
  }
  res.json({
    path: match.relPath,
    group: match.group,
    content: fs.readFileSync(match.absPath, 'utf-8'),
  });
});

app.get('/api/export/bundle', (_req, res) => {
  const files = collectBlueprintFiles();
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="ai-clip-studio-full-app.zip"');

  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    console.error('ZIP archive error:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Failed to create ZIP archive.' });
  });
  archive.pipe(res);
  for (const file of files) {
    archive.file(file.absPath, { name: `ai-clip-studio/${file.relPath}` });
  }
  void archive.finalize();
});

// Kling AI Backup Image-to-Video Routes
const KlingAnimateSchema = z.object({
  image: z.string().trim().min(16, 'Provide a generated image data URL or HTTPS URL.'),
  prompt: z.string().trim().max(1000).default('Smooth cinematic camera motion, subtle depth parallax'),
  durationSec: z.union([z.literal(5), z.literal(10)]).default(5),
  aspectRatio: z.enum(['9:16', '16:9']).default('9:16'),
});

app.post('/api/stories/kling-animate', async (req, res) => {
  const parsed = KlingAnimateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Kling AI request.' });
    return;
  }
  try {
    const task = await startKlingImageToVideo(parsed.data);
    res.json(task);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Kling AI animation failed.' });
  }
});

app.get('/api/stories/kling-status/:taskId', async (req, res) => {
  try {
    const status = await getKlingTaskStatus(req.params.taskId);
    res.json(status);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Kling AI status failed.';
    const statusCode = /invalid kling task id/i.test(msg) ? 400 : 502;
    res.status(statusCode).json({ error: msg });
  }
});

// SaileshGPT Review-First Clipping Pipeline (Supabase Postgres + Ollama qwen3.5:4b)
app.use('/api', pipelineRouter);
app.use('/api', hookTimelineRouter);
app.use('/api/channel-agent', channelAgentRouter);
app.use('/api/smart-clip', smartClipRouter);
app.use('/api/ai-clips', aiClipsRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/auth', appAuthRouter);
app.use('/api/user', userPrefsRouter);

// Return structured JSON 404 for unknown /api/* routes instead of falling through to index.html
app.all('/api/*', (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
});

// Ensure multer/API middleware errors always return structured JSON rather than HTML
app.use(
  '/api',
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      const code = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      if (!res.headersSent) {
        res.status(code).json({
          error:
            err.code === 'LIMIT_FILE_SIZE'
              ? 'Uploaded file exceeds the server size limit.'
              : err.message,
        });
      }
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
);

// Dynamic SEO endpoints matching the active domain (Render, custom domain, or preview host)
function resolveSiteOrigin(req: express.Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'ai-cliping-agents.onrender.com';
  return `${proto}://${host}`;
}

app.get('/robots.txt', (_req, res) => {
  res.type('text/plain; charset=utf-8').send(buildRobotsTxt());
});

app.get('/sitemap.xml', (_req, res) => {
  res.type('application/xml; charset=utf-8').send(buildSitemapXml());
});

app.get('/google55e2f6a155a6fe0c.html', (_req, res) => {
  res
    .status(200)
    .type('text/html; charset=utf-8')
    .send('google-site-verification: google55e2f6a155a6fe0c.html');
});

// -------------------------
// Vite Dev Middleware / Static Production Serving
// -------------------------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.get('*', async (req, res, next) => {
      try {
        const url = req.originalUrl;
        if (url.startsWith('/api/') || url.includes('.')) return next();
        const templatePath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(url, rawTemplate);
        const { html, status } = injectSeoIntoHtml(transformed, req.path);
        res.status(status).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    // index: false so "/" also passes through per-route SEO meta + crawlable fallback injection
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      try {
        const rawHtml = fs.readFileSync(indexHtmlPath, 'utf8');
        const { html, status } = injectSeoIntoHtml(rawHtml, req.path);
        res.status(status).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(html);
      } catch {
        res.sendFile(indexHtmlPath);
      }
    });
  }

  app.listen(ENV.PORT, '0.0.0.0', () => {
    console.log(`AI Clip Studio (Gaming Agent) listening on http://localhost:${ENV.PORT}`);
  });
}

void startServer();
