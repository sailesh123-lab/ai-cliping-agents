import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '../..');
export const STORAGE_DIR = path.resolve(ROOT_DIR, process.env.STORAGE_ROOT || 'storage');
export const UPLOADS_DIR = path.join(STORAGE_DIR, 'uploads');
export const EXPORTS_DIR = path.join(STORAGE_DIR, 'exports');
export const SUBTITLES_DIR = path.join(STORAGE_DIR, 'subtitles');
export const THUMBS_DIR = path.join(STORAGE_DIR, 'thumbs');
export const TEMP_DIR = path.join(STORAGE_DIR, 'temp');
export const STATE_FILE = path.join(STORAGE_DIR, 'gaming_agent_state.json');

for (const dir of [STORAGE_DIR, UPLOADS_DIR, EXPORTS_DIR, SUBTITLES_DIR, THUMBS_DIR, TEMP_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export const ENV = {
  PORT: Number(process.env.PORT || 3000),
  TAVILY_API_KEY: (process.env.TAVILY_API_KEY || '').trim(),
  YOUTUBE_API_KEY: (process.env.YOUTUBE_API_KEY || '').trim(),
  GEMINI_API_KEY: (process.env.GEMINI_API_KEY || '').trim(),
  GROQ_API_KEY: (process.env.GROQ_API_KEY || '').trim(),
  GROQ_MODEL: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim(),
  MISTRAL_API_KEY: (process.env.MISTRAL_API_KEY || '').trim(),
  MISTRAL_MODEL: (process.env.MISTRAL_MODEL || 'mistral-small-latest').trim(),
  LOCAL_LLM_BASE_URL: (process.env.LOCAL_LLM_BASE_URL || 'http://localhost:11434/v1').trim(),
  PRIMARY_LOCAL_MODEL: (process.env.PRIMARY_LOCAL_MODEL || 'qwen3.5:4b').trim(),
  SECONDARY_LOCAL_MODEL: (
    process.env.SECONDARY_LOCAL_MODEL || 'hf.co/ggml-org/gemma-4-E4B-it-GGUF:Q4_0'
  ).trim(),
  FFMPEG_PATH: (process.env.FFMPEG_PATH || 'ffmpeg').trim(),
  FFPROBE_PATH: (process.env.FFPROBE_PATH || 'ffprobe').trim(),
  FFMPEG_PRESET: (
    process.env.FFMPEG_PRESET || (os.totalmem() < 1600 * 1024 * 1024 ? 'ultrafast' : 'veryfast')
  ).trim(),
  MAX_UPLOAD_MB: Math.max(50, Number(process.env.MAX_UPLOAD_MB || 512)),
};

function resolveBinary(configured: string, fallbacks: string[]): { path: string; available: boolean } {
  if (configured.includes(path.sep) && fs.existsSync(configured)) {
    return { path: configured, available: true };
  }
  for (const candidate of fallbacks) {
    if (fs.existsSync(candidate)) {
      return { path: candidate, available: true };
    }
  }
  try {
    const safeBin = configured.replace(/[^a-zA-Z0-9._:/\\-]/g, '');
    const lookupCmd = process.platform === 'win32' ? `where "${safeBin}"` : `command -v "${safeBin}"`;
    const found = execSync(lookupCmd, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split(/\r?\n/)[0]
      ?.trim();
    if (found) return { path: found, available: true };
  } catch {
    // Fallback below
  }
  return { path: configured, available: false };
}

const bundledFfmpeg = typeof ffmpegStatic === 'string' ? ffmpegStatic : '';
const bundledFfprobe =
  ffprobeStatic && typeof (ffprobeStatic as { path?: string }).path === 'string'
    ? (ffprobeStatic as { path: string }).path
    : '';

const resolvedFfmpeg = resolveBinary(
  ENV.FFMPEG_PATH,
  [bundledFfmpeg, '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/bin/ffmpeg'].filter(Boolean)
);
const resolvedFfprobe = resolveBinary(
  ENV.FFPROBE_PATH,
  [bundledFfprobe, '/usr/bin/ffprobe', '/usr/local/bin/ffprobe', '/bin/ffprobe'].filter(Boolean)
);
ENV.FFMPEG_PATH = resolvedFfmpeg.path;
ENV.FFPROBE_PATH = resolvedFfprobe.path;

export const FFMPEG_AVAILABLE = resolvedFfmpeg.available;
export const FFPROBE_AVAILABLE = resolvedFfprobe.available;

export function getIntegrationStatus(
  localLlmBaseUrl?: string,
  colabMcpUrl?: string,
  tiktokSessionActive = false
) {
  const tiktokClientConfigured = Boolean(
    process.env.TIKTOK_CLIENT_KEY?.trim() && process.env.TIKTOK_CLIENT_SECRET?.trim()
  );
  return {
    tavilyConfigured: Boolean(process.env.TAVILY_API_KEY?.trim()),
    youtubeConfigured: Boolean(process.env.YOUTUBE_API_KEY?.trim()),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
    mistralConfigured: Boolean(process.env.MISTRAL_API_KEY?.trim()),
    kokoroConfigured: Boolean(process.env.KOKORO_TTS_URL?.trim() || process.env.TTS_AI_API_KEY?.trim()),
    pollinationsConfigured: true,
    klingConfigured: Boolean(
      process.env.KLING_API_KEY?.trim() ||
        (process.env.KLING_ACCESS_KEY?.trim() && process.env.KLING_SECRET_KEY?.trim())
    ),
    telegramConfigured: Boolean(
      process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim()
    ),
    youtubeUploadConfigured: Boolean(process.env.YOUTUBE_OAUTH_ACCESS_TOKEN?.trim()),
    tiktokClientConfigured,
    tiktokConfigured: Boolean(tiktokSessionActive || process.env.TIKTOK_ACCESS_TOKEN?.trim()),
    colabMcpConfigured: Boolean((colabMcpUrl || process.env.COLAB_MCP_URL || '').trim()),
    localLlmBaseUrl: localLlmBaseUrl || ENV.LOCAL_LLM_BASE_URL,
    ffmpegAvailable: FFMPEG_AVAILABLE,
    ffprobeAvailable: FFPROBE_AVAILABLE,
    memoryTotalMb: Math.round(os.totalmem() / (1024 * 1024)),
    memoryFreeMb: Math.round(os.freemem() / (1024 * 1024)),
  };
}
