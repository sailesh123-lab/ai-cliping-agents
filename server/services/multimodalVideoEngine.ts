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
} | null> {
  if (process.env.PYTHON_WORKER_ENABLED !== '1') return null;
  const scriptPath = path.resolve(process.cwd(), 'worker', 'analyze_video.py');
  if (!fs.existsSync(scriptPath)) return null;
  try {
    const { stdout } = await execFileAsync(
      process.env.PYTHON_BIN || 'python3',
      [scriptPath, '--input', videoPath, '--language', language || 'auto'],
      { timeout: 180000, maxBuffer: 12 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout) as {
      segments?: Array<{ start: number; end: number; text: string }>;
      scenes?: Array<{ timeSec: number }>;
    };
    const segments: TranscriptSegment[] = (parsed.segments || [])
      .filter((s) => s?.text?.trim())
      .map((s) => ({
        start: Number(Number(s.start || 0).toFixed(2)),
        end: Number(Number(s.end || s.start + 1).toFixed(2)),
        text: String(s.text).trim(),
      }));
    const scenes: SceneBoundary[] = (parsed.scenes || []).map((sc, i) => ({
      index: i,
      timeSec: Number(sc.timeSec || 0),
    }));
    return { segments, scenes };
  } catch {
    return null;
  }
}

/**
 * 100% Open-Source Speech-to-Text cascade (ZERO Gemini calls):
 * 1. Local Faster-Whisper + PySceneDetect Python worker (PYTHON_WORKER_ENABLED=1)
 * 2. Groq Whisper (whisper-large-v3-turbo open-weight model)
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
  note?: string;
}> {
  if (!params.hasAudio) {
    return {
      segments: [],
      source: 'none',
      note: 'This video has no audio track — FFmpeg scene & keyframe analysis only.',
    };
  }

  // 1. Optional self-hosted Faster-Whisper + PySceneDetect Python worker
  const pyOut = await runOptionalPythonWorker(params.videoPath, params.language);
  if (pyOut && pyOut.segments.length > 0) {
    return {
      segments: pyOut.segments,
      source: 'faster_whisper',
      workerScenes: pyOut.scenes.length > 0 ? pyOut.scenes : undefined,
    };
  }

  const mp3Path = path.join(TEMP_DIR, `${newId('aud')}.mp3`);
  const maxSec = Math.min(600, Math.ceil(params.durationSec || 600));
  try {
    await execFileAsync(
      getFfmpegBin(),
      ['-y', '-i', params.videoPath, '-t', String(maxSec), '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', mp3Path],
      { timeout: 60000 }
    );
    if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size < 256) {
      return { segments: [], source: 'none', note: 'Could not extract audio stream from video.' };
    }

    // 2. Groq Whisper (open-weight whisper-large-v3-turbo)
    const groqCfg = getGroqConfig();
    if (groqCfg.apiKey) {
      try {
        const audioBuf = fs.readFileSync(mp3Path);
        const form = new FormData();
        form.append('file', new Blob([audioBuf], { type: 'audio/mpeg' }), 'audio.mp3');
        form.append('model', groqCfg.whisperModel || 'whisper-large-v3-turbo');
        form.append('response_format', 'verbose_json');
        form.append('timestamp_granularities[]', 'segment');
        if (params.language === 'hindi') form.append('language', 'hi');
        else if (params.language === 'english') form.append('language', 'en');

        const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${groqCfg.apiKey}` },
          body: form,
          signal: AbortSignal.timeout(90000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            segments?: Array<{ start: number; end: number; text: string }>;
          };
          const segs = (json.segments || [])
            .filter((s) => s.text?.trim())
            .map((s) => ({
              start: Number(Number(s.start || 0).toFixed(2)),
              end: Number(Number(s.end || s.start + 2).toFixed(2)),
              text: s.text.trim(),
            }));
          if (segs.length > 0) {
            return { segments: segs, source: 'groq_whisper' };
          }
        }
      } catch {
        // Fall through to Hugging Face Whisper
      }
    }

    // 3. Hugging Face Inference open-weight Whisper (openai/whisper-large-v3-turbo)
    const hfToken = (process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '').trim();
    if (hfToken && fs.statSync(mp3Path).size <= 15 * 1024 * 1024) {
      try {
        const audioBuf = fs.readFileSync(mp3Path);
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
                  start: Number((c.timestamp?.[0] ?? 0).toFixed(2)),
                  end: Number((c.timestamp?.[1] ?? (c.timestamp?.[0] ?? 0) + 4).toFixed(2)),
                  text: String(c.text).trim(),
                }))
            : d.text?.trim()
            ? [{ start: 0, end: Math.min(maxSec, params.durationSec), text: d.text.trim() }]
            : [];
          if (segs.length > 0) {
            return { segments: segs, source: 'hf_whisper' };
          }
        }
      } catch {
        // Fall through to honest empty transcript note
      }
    }

    return {
      segments: [],
      source: 'none',
      note: 'Open-source Whisper is not enabled yet (set PYTHON_WORKER_ENABLED=1 with worker/requirements.txt, or add GROQ_API_KEY / HF_TOKEN for Whisper v3 Turbo). FFmpeg scene & local keyframe analysis ran.',
    };
  } finally {
    if (fs.existsSync(mp3Path)) {
      try {
        fs.unlinkSync(mp3Path);
      } catch {
        // ignore temp cleanup error
      }
    }
  }
}
