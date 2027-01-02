import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { ENV, TEMP_DIR } from '../config/env.ts';
import { newId } from '../config/store.ts';
import type { TranscriptSegment } from '../../src/types.ts';
import { getGroqConfig } from './groq.ts';
import { getMistralConfig } from './mistral.ts';
import { getLocalOpenSourceEndpoint } from './openSourceLlm.ts';

const execFileAsync = promisify(execFile);

export interface SceneBoundary {
  index: number;
  timeSec: number;
  label?: string;
}

export interface KeyframeInsight {
  timeSec: number;
  summary: string;
  hasSpeaker: boolean;
  visualType: 'talking_head' | 'action' | 'slide' | 'demo' | 'b_roll' | 'other';
}

export interface SilenceWindow {
  startSec: number;
  endSec: number;
}

export interface AudioClarityMetrics {
  meanVolumeDb: number;
  maxVolumeDb: number;
  clarityScore: number; // 0-100 estimated audio quality
  silenceRatio: number;
}

export interface FaceFramingHint {
  centerXRatio: number; // 0..1 normalized horizontal face center
  confidence: number;
}

function getFfmpegBin(): string {
  return ENV.FFMPEG_PATH || 'ffmpeg';
}

export async function detectSilenceWindows(videoPath: string): Promise<SilenceWindow[]> {
  try {
    const { stderr } = await execFileAsync(
      getFfmpegBin(),
      ['-i', videoPath, '-af', 'silencedetect=noise=-35dB:d=0.6', '-f', 'null', '-'],
      { timeout: 60000, maxBuffer: 8 * 1024 * 1024 }
    );
    const out: SilenceWindow[] = [];
    let currentStart: number | null = null;
    for (const line of String(stderr || '').split(/\r?\n/)) {
      const sMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (sMatch) {
        currentStart = Number(sMatch[1]);
        continue;
      }
      const eMatch = line.match(/silence_end:\s*([0-9.]+)/);
      if (eMatch && currentStart !== null) {
        out.push({ startSec: currentStart, endSec: Number(eMatch[1]) });
        currentStart = null;
      }
    }
    return out.slice(0, 120);
  } catch {
    return [];
  }
}

/**
 * Estimates real audio clarity (0-100) from FFmpeg volumedetect + detected silence ratio.
 */
export async function analyzeAudioClarity(
  videoPath: string,
  durationSec: number,
  silences: SilenceWindow[],
  hasAudio: boolean
): Promise<AudioClarityMetrics> {
  if (!hasAudio) {
    return { meanVolumeDb: -91, maxVolumeDb: -91, clarityScore: 15, silenceRatio: 1 };
  }
  const safeDur = Math.max(1, durationSec);
  const silentSec = silences.reduce((sum, s) => sum + Math.max(0, s.endSec - s.startSec), 0);
  const silenceRatio = Math.max(0, Math.min(1, silentSec / safeDur));

  let meanVolumeDb = -20;
  let maxVolumeDb = -3;
  try {
    const { stderr } = await execFileAsync(
      getFfmpegBin(),
      ['-i', videoPath, '-t', String(Math.min(600, Math.ceil(safeDur))), '-af', 'volumedetect', '-f', 'null', '-'],
      { timeout: 45000, maxBuffer: 6 * 1024 * 1024 }
    );
    const meanMatch = String(stderr || '').match(/mean_volume:\s*(-?[0-9.]+)\s*dB/);
    const maxMatch = String(stderr || '').match(/max_volume:\s*(-?[0-9.]+)\s*dB/);
    if (meanMatch) meanVolumeDb = Number(meanMatch[1]);
    if (maxMatch) maxVolumeDb = Number(maxMatch[1]);
  } catch {
    // keep conservative neutral defaults
  }

  let score = 78;
  if (meanVolumeDb < -36) score -= 28;
  else if (meanVolumeDb < -28) score -= 12;
  else if (meanVolumeDb > -10) score -= 10; // potential clipping/loudness distortion
  else if (meanVolumeDb >= -22 && meanVolumeDb <= -12) score += 10;

  if (maxVolumeDb > -0.3) score -= 8; // clipping penalty
  if (silenceRatio > 0.5) score -= 22;
  else if (silenceRatio > 0.3) score -= 10;
  else score += 6;

  return {
    meanVolumeDb: Number(meanVolumeDb.toFixed(1)),
    maxVolumeDb: Number(maxVolumeDb.toFixed(1)),
    clarityScore: Math.max(15, Math.min(98, Math.round(score))),
    silenceRatio: Number(silenceRatio.toFixed(2)),
  };
}

export async function detectScenesWithFfmpeg(
  videoPath: string,
  durationSec: number
): Promise<SceneBoundary[]> {
  const safeDur = Math.max(1, durationSec);
  const times: number[] = [0];

  try {
    const { stderr } = await execFileAsync(
      getFfmpegBin(),
      [
        '-i',
        videoPath,
        '-filter:v',
        "select='gt(scene,0.32)',showinfo",
        '-vsync',
        'vfr',
        '-f',
        'null',
        '-',
      ],
      { timeout: 65000, maxBuffer: 10 * 1024 * 1024 }
    );
    for (const line of String(stderr || '').split(/\r?\n/)) {
      const m = line.match(/pts_time:([0-9.]+)/);
      if (m) {
        const t = Number(Number(m[1]).toFixed(2));
        if (t > 1 && t < safeDur - 0.5 && t - times[times.length - 1] >= 2.5) {
          times.push(t);
        }
      }
    }
  } catch {
    // Fall back to evenly spaced keyframe positions for single-shot / low-motion videos
  }

  if (times.length < 4) {
    const count = Math.min(6, Math.max(3, Math.floor(safeDur / 15) + 1));
    for (let i = 1; i < count; i++) {
      const t = Number(((safeDur * i) / count).toFixed(2));
      if (!times.some((x) => Math.abs(x - t) < 2)) {
        times.push(t);
      }
    }
    times.sort((a, b) => a - b);
  }

  return times.slice(0, 40).map((timeSec, index) => ({
    index,
    timeSec,
  }));
}

function parseVisionJson(rawText: string, pickedTimes: number[]): KeyframeInsight[] {
  const raw = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const s = raw.indexOf('{');
  const e = raw.lastIndexOf('}');
  if (s === -1 || e <= s) return [];
  const parsed = JSON.parse(raw.slice(s, e + 1)) as { frames?: unknown[] };
  const frames = Array.isArray(parsed.frames) ? parsed.frames : [];
  return frames
    .map((f, idx) => {
      if (!f || typeof f !== 'object') return null;
      const obj = f as Record<string, unknown>;
      const vt = String(obj.visualType || 'other');
      const safeVt: KeyframeInsight['visualType'] =
        vt === 'talking_head' || vt === 'action' || vt === 'slide' || vt === 'demo' || vt === 'b_roll'
          ? vt
          : 'other';
      return {
        timeSec: Number.isFinite(Number(obj.timeSec)) ? Number(obj.timeSec) : pickedTimes[idx] ?? 0,
        summary: String(obj.summary || '').slice(0, 220),
        hasSpeaker: Boolean(obj.hasSpeaker),
        visualType: safeVt,
      };
    })
    .filter((x): x is KeyframeInsight => Boolean(x && x.summary));
}

async function callOpenAiCompatibleVision(params: {
  url: string;
  apiKey?: string;
  model: string;
  videoTitle: string;
  frames: Array<{ timeSec: number; base64: string }>;
  timeoutMs?: number;
}): Promise<KeyframeInsight[]> {
  const content: Array<Record<string, unknown>> = [];
  for (const fr of params.frames) {
    content.push({ type: 'text', text: `Sampled frame at ${Math.round(fr.timeSec)}s:` });
    content.push({
      type: 'image_url',
      image_url: { url: `data:image/jpeg;base64,${fr.base64}` },
    });
  }
  content.push({
    type: 'text',
    text:
      `Video title: "${params.videoTitle}". These are discrete sampled keyframes (NOT continuous video). ` +
      `For each frame, briefly describe who/what is visible (speaker, slide, demo, camera shot, action, dominant colors). ` +
      `Return ONLY JSON: {"frames":[{"timeSec":0,"summary":"...","hasSpeaker":true,"visualType":"talking_head|action|slide|demo|b_roll|other"}]}`,
  });

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;

  const res = await fetch(params.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: params.model,
      temperature: 0.2,
      max_tokens: 900,
      messages: [
        {
          role: 'system',
          content:
            'Return ONLY a valid JSON object describing discrete sampled video keyframes honestly. Do not invent off-screen events.',
        },
        { role: 'user', content },
      ],
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 24000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const d = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return parseVisionJson(
    d.choices?.[0]?.message?.content || '',
    params.frames.map((f) => f.timeSec)
  );
}

async function analyzeFrameWithFfmpegStats(
  framePath: string,
  timeSec: number,
  index: number
): Promise<KeyframeInsight> {
  try {
    const { stdout, stderr } = await execFileAsync(
      getFfmpegBin(),
      ['-i', framePath, '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-'],
      { timeout: 10000, maxBuffer: 4 * 1024 * 1024 }
    );
    const out = `${String(stdout || '')}\n${String(stderr || '')}`;
    const yMatch = out.match(/lavfi\.signalstats\.YAVG=([0-9.]+)/);
    const satMatch = out.match(/lavfi\.signalstats\.SATAVG=([0-9.]+)/);
    const uMatch = out.match(/lavfi\.signalstats\.UAVG=([0-9.]+)/);
    const vMatch = out.match(/lavfi\.signalstats\.VAVG=([0-9.]+)/);
    const luma = yMatch ? Math.round(Number(yMatch[1])) : 120;
    const sat = satMatch ? Math.round(Number(satMatch[1])) : 0;
    const u = uMatch ? Number(uMatch[1]) : 128;
    const v = vMatch ? Number(vMatch[1]) : 128;

    const brightness = luma < 75 ? 'low-key/dark' : luma > 180 ? 'bright' : 'balanced';
    const colorTone =
      sat < 12
        ? 'neutral/monochrome'
        : v > 145
        ? 'warm/red-magenta'
        : u > 145
        ? 'cool/blue'
        : u < 115 && v < 120
        ? 'green/teal'
        : 'mixed color';

    return {
      timeSec: Number(timeSec.toFixed(1)),
      summary: `Keyframe #${index + 1} measured locally via FFmpeg signalstats: ${brightness} lighting (luma ${luma}/255), ${colorTone} palette (saturation ${sat}).`,
      hasSpeaker: false,
      visualType: index === 0 ? 'b_roll' : 'other',
    };
  } catch {
    return {
      timeSec: Number(timeSec.toFixed(1)),
      summary: `Keyframe #${index + 1} sampled at scene boundary ${Math.round(timeSec)}s (FFmpeg local extraction).`,
      hasSpeaker: false,
      visualType: 'other',
    };
  }
}

/**
 * 100% Open-Source Keyframe Vision cascade (ZERO Gemini calls):
 * 1. Self-hosted Ollama/vLLM vision model (LOCAL_VISION_MODEL, e.g. qwen2.5vl:7b / llama3.2-vision)
 * 2. Groq Meta Llama 4 Scout Vision (meta-llama/llama-4-scout-17b-16e-instruct)
 * 3. Mistral Pixtral 12B (open-weight Apache 2.0 vision model)
 * 4. Offline FFmpeg signalstats local frame telemetry fallback (real brightness/saturation measurements)
 */
export async function analyzeKeyframesWithVision(params: {
  videoPath: string;
  durationSec: number;
  scenes: SceneBoundary[];
  videoTitle: string;
  maxFrames?: number;
}): Promise<{ insights: KeyframeInsight[]; modelUsed: string | null }> {
  const maxFrames = Math.min(6, Math.max(2, params.maxFrames ?? 5));
  const step = Math.max(1, Math.floor(params.scenes.length / maxFrames));
  const pickedTimes: number[] = [];
  for (let i = 0; i < params.scenes.length && pickedTimes.length < maxFrames; i += step) {
    pickedTimes.push(params.scenes[i].timeSec);
  }
  if (pickedTimes.length === 0) pickedTimes.push(0);

  const tempFiles: string[] = [];
  const extractedFrames: Array<{ timeSec: number; path: string; base64: string }> = [];

  try {
    for (const t of pickedTimes) {
      const framePath = path.join(TEMP_DIR, `${newId('kf')}.jpg`);
      tempFiles.push(framePath);
      const clampedT = Math.max(0, Math.min(Math.max(0, params.durationSec - 0.5), t));
      try {
        await execFileAsync(
          getFfmpegBin(),
          ['-y', '-ss', String(clampedT), '-i', params.videoPath, '-frames:v', '1', '-vf', "scale='min(640,iw)':-2", '-q:v', '6', framePath],
          { timeout: 15000 }
        );
        if (fs.existsSync(framePath) && fs.statSync(framePath).size > 200) {
          extractedFrames.push({
            timeSec: clampedT,
            path: framePath,
            base64: fs.readFileSync(framePath).toString('base64'),
          });
        }
      } catch {
        // skip unreadable single frame
      }
    }

    if (extractedFrames.length === 0) {
      return { insights: [], modelUsed: null };
    }

    // 1. Self-hosted Ollama/vLLM open-source vision model
    const localEndpoint = getLocalOpenSourceEndpoint();
    const localVisionModel = (process.env.LOCAL_VISION_MODEL || '').trim();
    if (localEndpoint && localVisionModel) {
      try {
        const insights = await callOpenAiCompatibleVision({
          url: `${localEndpoint}/chat/completions`,
          model: localVisionModel,
          videoTitle: params.videoTitle,
          frames: extractedFrames,
          timeoutMs: 30000,
        });
        if (insights.length > 0) return { insights, modelUsed: localVisionModel };
      } catch {
        // try next open-source vision model
      }
    }

    // 2. Groq Llama 4 Scout Vision (open-weight Meta Llama 4)
    const groqCfg = getGroqConfig();
    if (groqCfg.apiKey) {
      try {
        const model = 'meta-llama/llama-4-scout-17b-16e-instruct';
        const insights = await callOpenAiCompatibleVision({
          url: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: groqCfg.apiKey,
          model,
          videoTitle: params.videoTitle,
          frames: extractedFrames,
          timeoutMs: 24000,
        });
        if (insights.length > 0) return { insights, modelUsed: 'llama-4-scout-17b-vision' };
      } catch {
        // try next open-source vision model
      }
    }

    // 3. Mistral Pixtral 12B (open-weight Apache 2.0)
    const mistralCfg = getMistralConfig();
    if (mistralCfg.apiKey) {
      try {
        const model = 'pixtral-12b-2409';
        const insights = await callOpenAiCompatibleVision({
          url: 'https://api.mistral.ai/v1/chat/completions',
          apiKey: mistralCfg.apiKey,
          model,
          videoTitle: params.videoTitle,
          frames: extractedFrames,
          timeoutMs: 24000,
        });
        if (insights.length > 0) return { insights, modelUsed: 'pixtral-12b-2409' };
      } catch {
        // fall back to local FFmpeg telemetry
      }
    }

    // 4. Local FFmpeg signalstats frame telemetry (100% open-source, runs offline with zero keys)
    const localInsights: KeyframeInsight[] = [];
    for (let i = 0; i < extractedFrames.length; i++) {
      localInsights.push(
        await analyzeFrameWithFfmpegStats(extractedFrames[i].path, extractedFrames[i].timeSec, i)
      );
    }
    return { insights: localInsights, modelUsed: 'ffmpeg-signalstats-local' };
  } finally {
    for (const f of tempFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore cleanup error
        }
      }
    }
  }
}

async function runOptionalPythonWorker(videoPath: string, language: string): Promise<{
  segments: TranscriptSegment[];
  scenes: SceneBoundary[];
  faceHint?: FaceFramingHint;
} | null> {
  if (process.env.PYTHON_WORKER_ENABLED !== '1') return null;
  const scriptPath = path.resolve(process.cwd(), 'worker', 'analyze_video.py');
  if (!fs.existsSync(scriptPath)) return null;
  try {
    const model = (process.env.WHISPER_MODEL || 'small').trim() || 'small';
    const { stdout } = await execFileAsync(
      process.env.PYTHON_BIN || 'python3',
      [scriptPath, '--input', videoPath, '--language', language || 'auto', '--model', model],
      { timeout: 600000, maxBuffer: 24 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout) as {
      segments?: Array<{
        start: number;
        end: number;
        text: string;
        words?: Array<{ word: string; start: number; end: number }>;
      }>;
      scenes?: Array<{ timeSec: number }>;
      face_center_x_ratio?: number;
      face_confidence?: number;
    };
    const segments: TranscriptSegment[] = (parsed.segments || [])
      .filter((s) => s?.text?.trim())
      .map((s) => ({
        start: Number(Number(s.start || 0).toFixed(2)),
        end: Number(Number(s.end || s.start + 1).toFixed(2)),
        text: String(s.text).trim(),
        words: Array.isArray(s.words)
          ? s.words
              .filter((w) => w && String(w.word || '').trim())
              .map((w) => ({
                word: String(w.word).trim(),
                start: Number(Number(w.start || 0).toFixed(2)),
                end: Number(Number(w.end || w.start + 0.1).toFixed(2)),
              }))
          : undefined,
      }));
    const scenes: SceneBoundary[] = (parsed.scenes || []).map((sc, i) => ({
      index: i,
      timeSec: Number(sc.timeSec || 0),
    }));
    const faceHint: FaceFramingHint | undefined =
      typeof parsed.face_center_x_ratio === 'number' && Number.isFinite(parsed.face_center_x_ratio)
        ? {
            centerXRatio: Math.max(0.15, Math.min(0.85, parsed.face_center_x_ratio)),
            confidence: Number(parsed.face_confidence || 0.5),
          }
        : undefined;
    return { segments, scenes, faceHint };
  } catch {
    return null;
  }
}

function mapWhisperLang(language: string): string | undefined {
  const l = (language || '').toLowerCase();
  if (l === 'hindi') return 'hi';
  if (l === 'english') return 'en';
  if (l === 'nepali') return 'ne';
  return undefined; // auto / hinglish
}

function deduplicateOverlappingSegments(segments: TranscriptSegment[]): TranscriptSegment[] {
  const sorted = [...segments].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: TranscriptSegment[] = [];
  for (const seg of sorted) {
    if (!seg.text.trim()) continue;
    const prev = out[out.length - 1];
    if (prev && seg.start < prev.end - 0.5) {
      // Skip duplicate segment from chunk overlap window
      const prevNorm = prev.text.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, '');
      const curNorm = seg.text.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, '');
      if (prevNorm === curNorm || (curNorm.length > 10 && prevNorm.includes(curNorm.slice(0, 14)))) {
        continue;
      }
      if (seg.end <= prev.end + 0.5) continue;
    }
    out.push(seg);
  }
  return out;
}

/**
 * 100% Open-Source Speech-to-Text cascade (ZERO mandatory paid APIs):
 * Processes the ENTIRE video (not just the first 30s or 10 min) using overlapping
 * 8-minute chunks (15s overlap) so long videos & podcasts preserve exact timestamps.
 * 1. Local Faster-Whisper + PySceneDetect + OpenCV Python worker (PYTHON_WORKER_ENABLED=1)
 * 2. Groq Whisper (whisper-large-v3-turbo open-weight model with word timestamps)
 * 3. Hugging Face Whisper (openai/whisper-large-v3-turbo open-weight model)
 */
export async function extractAudioAndTranscribe(params: {
  videoPath: string;
  durationSec: number;
  hasAudio: boolean;
  language: string;
}): Promise<{
  segments: TranscriptSegment[];
  source: 'faster_whisper' | 'groq_whisper' | 'hf_whisper' | 'none';
  workerScenes?: SceneBoundary[];
  faceHint?: FaceFramingHint;
  note?: string;
}> {
  if (!params.hasAudio) {
    return {
      segments: [],
      source: 'none',
      note: 'This video has no audio track — FFmpeg scene & keyframe analysis only.',
    };
  }

  // 1. Optional self-hosted Faster-Whisper + PySceneDetect + OpenCV Python worker (full video)
  const pyOut = await runOptionalPythonWorker(params.videoPath, params.language);
  if (pyOut && pyOut.segments.length > 0) {
    return {
      segments: pyOut.segments,
      source: 'faster_whisper',
      workerScenes: pyOut.scenes.length > 0 ? pyOut.scenes : undefined,
      faceHint: pyOut.faceHint,
    };
  }

  const groqCfg = getGroqConfig();
  const hfToken = (process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '').trim();
  if (!groqCfg.apiKey && !hfToken) {
    return {
      segments: [],
      source: 'none',
      note: 'Open-source Whisper is not enabled yet (set PYTHON_WORKER_ENABLED=1 with worker/requirements.txt, or add GROQ_API_KEY / HF_TOKEN for Whisper v3 Turbo). FFmpeg scene & local keyframe analysis ran.',
    };
  }

  // Split long videos/podcasts into overlapping 8-min chunks (15s overlap) so the ENTIRE video is transcribed
  const totalDur = Math.max(1, params.durationSec || 60);
  const chunkLen = 480;
  const overlap = 15;
  const maxTotalSec = Math.min(totalDur, 7200); // up to 2 hours safely
  const chunks: Array<{ start: number; dur: number }> = [];
  if (maxTotalSec <= chunkLen) {
    chunks.push({ start: 0, dur: Math.ceil(maxTotalSec) });
  } else {
    let cursor = 0;
    while (cursor < maxTotalSec) {
      const dur = Math.min(chunkLen, maxTotalSec - cursor);
      chunks.push({ start: cursor, dur: Math.ceil(dur) });
      if (cursor + dur >= maxTotalSec) break;
      cursor += chunkLen - overlap;
    }
  }

  const langCode = mapWhisperLang(params.language);
  const allGroqSegs: TranscriptSegment[] = [];
  const allHfSegs: TranscriptSegment[] = [];
  const tempAudioFiles: string[] = [];

  try {
    for (const ch of chunks) {
      const mp3Path = path.join(TEMP_DIR, `${newId('aud')}.mp3`);
      tempAudioFiles.push(mp3Path);
      await execFileAsync(
        getFfmpegBin(),
        [
          '-y',
          '-ss',
          ch.start.toFixed(2),
          '-i',
          params.videoPath,
          '-t',
          String(ch.dur),
          '-vn',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-b:a',
          '32k',
          mp3Path,
        ],
        { timeout: 60000 }
      );
      if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size < 256) continue;
      const audioBuf = fs.readFileSync(mp3Path);

      // 2. Groq Whisper (open-weight whisper-large-v3-turbo with word + segment timestamps)
      let chunkDone = false;
      if (groqCfg.apiKey) {
        try {
          const form = new FormData();
          form.append('file', new Blob([audioBuf], { type: 'audio/mpeg' }), 'audio.mp3');
          form.append('model', groqCfg.whisperModel || 'whisper-large-v3-turbo');
          form.append('response_format', 'verbose_json');
          form.append('timestamp_granularities[]', 'segment');
          form.append('timestamp_granularities[]', 'word');
          if (langCode) form.append('language', langCode);

          const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${groqCfg.apiKey}` },
            body: form,
            signal: AbortSignal.timeout(90000),
          });
          if (res.ok) {
            const json = (await res.json()) as {
              segments?: Array<{ start: number; end: number; text: string }>;
              words?: Array<{ word: string; start: number; end: number }>;
            };
            const chunkWords = (json.words || [])
              .filter((w) => w?.word?.trim())
              .map((w) => ({
                word: w.word.trim(),
                start: Number((ch.start + Number(w.start || 0)).toFixed(2)),
                end: Number((ch.start + Number(w.end || w.start + 0.1)).toFixed(2)),
              }));
            const segs: TranscriptSegment[] = (json.segments || [])
              .filter((s) => s.text?.trim())
              .map((s) => {
                const segStart = Number((ch.start + Number(s.start || 0)).toFixed(2));
                const segEnd = Number((ch.start + Number(s.end || s.start + 2)).toFixed(2));
                const segWords = chunkWords.filter((w) => w.end >= segStart && w.start <= segEnd);
                return {
                  start: segStart,
                  end: segEnd,
                  text: s.text.trim(),
                  ...(segWords.length > 0 ? { words: segWords } : {}),
                };
              });
            if (segs.length > 0) {
              allGroqSegs.push(...segs);
              chunkDone = true;
            }
          }
        } catch {
          // Fall through to Hugging Face Whisper for this chunk
        }
      }

      // 3. Hugging Face Inference open-weight Whisper (openai/whisper-large-v3-turbo)
      if (!chunkDone && hfToken && audioBuf.length <= 15 * 1024 * 1024) {
        try {
          const res = await fetch(
            'https://router.huggingface.co/hf-inference/models/openai/whisper-large-v3-turbo',
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${hfToken}`,
                'Content-Type': 'audio/mpeg',
              },
              body: new Uint8Array(audioBuf),
              signal: AbortSignal.timeout(90000),
            }
          );
          if (res.ok) {
            const d = (await res.json()) as {
              text?: string;
              chunks?: Array<{ timestamp?: [number, number | null]; text?: string }>;
            };
            const segs: TranscriptSegment[] = Array.isArray(d.chunks)
              ? d.chunks
                  .filter((c) => c?.text?.trim())
                  .map((c) => ({
                    start: Number((ch.start + (c.timestamp?.[0] ?? 0)).toFixed(2)),
                    end: Number((ch.start + (c.timestamp?.[1] ?? (c.timestamp?.[0] ?? 0) + 4)).toFixed(2)),
                    text: String(c.text).trim(),
                  }))
              : d.text?.trim()
              ? [{ start: ch.start, end: Math.min(totalDur, ch.start + ch.dur), text: d.text.trim() }]
              : [];
            if (segs.length > 0) {
              allHfSegs.push(...segs);
            }
          }
        } catch {
          // continue to next chunk
        }
      }
    }

    if (allGroqSegs.length > 0) {
      return { segments: deduplicateOverlappingSegments(allGroqSegs), source: 'groq_whisper' };
    }
    if (allHfSegs.length > 0) {
      return { segments: deduplicateOverlappingSegments(allHfSegs), source: 'hf_whisper' };
    }

    return {
      segments: [],
      source: 'none',
      note: 'Open-source Whisper is not enabled yet (set PYTHON_WORKER_ENABLED=1 with worker/requirements.txt, or verify GROQ_API_KEY / HF_TOKEN for Whisper v3 Turbo). FFmpeg scene & local keyframe analysis ran.',
    };
  } finally {
    for (const f of tempAudioFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore temp cleanup error
        }
      }
    }
  }
}
