import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { ENV, EXPORTS_DIR, TEMP_DIR } from '../config/env.ts';
import { newId } from '../config/store.ts';
import { probeVideoFile, writeSubtitleFiles } from './ffmpeg.ts';
import { transcribeAudioWithGemini } from './gemini.ts';
import { runGeminiInteraction } from './geminiRunner.ts';
import { synthesizeWithFreeNeuralTts } from './freeEdgeTts.ts';
import {
  isKokoroOrTtsAiConfigured,
  isKokoroVoiceId,
  synthesizeWithKokoroFreeSpace,
  synthesizeWithKokoroOrTtsAi,
} from './kokoroTts.ts';
import type {
  LanguageOption,
  StoryArtStyle,
  StoryCameraMotion,
  StoryCharacterPose,
  StoryScene,
  StoryVoiceName,
  StoryVoiceStyle,
  TranscriptSegment,
} from '../../src/types.ts';

const execFileAsync = promisify(execFile);

export async function generate2DStoryboard(params: {
  prompt: string;
  language: LanguageOption;
  artStyle: StoryArtStyle;
  targetDurationSec: number;
}): Promise<{ title: string; scenes: StoryScene[] }> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in server environment (Settings > Secrets).');
  }

  const targetSec = Math.max(15, Math.min(90, Math.round(params.targetDurationSec)));
  const sceneCount = targetSec <= 20 ? 3 : targetSec <= 35 ? 4 : targetSec <= 50 ? 5 : targetSec <= 68 ? 6 : 7;
  const perScene = Math.max(4, Math.round(targetSec / sceneCount));

  const langRule =
    params.language === 'hindi'
      ? 'Write narration and captions in natural spoken Hindi (Devanagari or crisp Hinglish). Do NOT translate into English.'
      : params.language === 'hinglish'
      ? 'Write narration and captions in catchy natural Hinglish (Hindi + English mix).'
      : 'Write crisp, engaging narration and short punchy captions in English.';

  let parsed: { title?: string; scenes?: Array<Partial<StoryScene>> } = {};
  try {
    const { interaction: res } = await runGeminiInteraction({
      system_instruction:
        'You are an expert 2D animated YouTube Shorts storyboard writer. ' +
        'Create gripping, fast-paced short stories under 60 seconds with a strong opening hook in Scene 1 and a satisfying twist or takeaway in the final scene. ' +
        langRule,
      input:
        `Story idea: "${params.prompt}"\n` +
        `Visual style: ${params.artStyle}. Target total duration: ${targetSec}s across EXACTLY ${sceneCount} scenes (~${perScene}s each).\n` +
        `Choose valid backgroundType (city|forest|room|highway|rooftop|arcade), characterPose (standing|running|surprised|talking|celebrating|sneaking), cameraMotion (zoom_in|zoom_out|pan_left|pan_right), and vivid hex primaryColor/accentColor pairs matching the mood.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  narration: { type: 'string' },
                  caption: { type: 'string' },
                  visualDescription: { type: 'string' },
                  backgroundType: {
                    type: 'string',
                    enum: ['city', 'forest', 'room', 'highway', 'rooftop', 'arcade'],
                  },
                  characterPose: {
                    type: 'string',
                    enum: ['standing', 'running', 'surprised', 'talking', 'celebrating', 'sneaking'],
                  },
                  cameraMotion: {
                    type: 'string',
                    enum: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right'],
                  },
                  primaryColor: { type: 'string' },
                  accentColor: { type: 'string' },
                  durationSec: { type: 'number' },
                },
                required: [
                  'narration',
                  'caption',
                  'visualDescription',
                  'backgroundType',
                  'characterPose',
                  'cameraMotion',
                  'primaryColor',
                  'accentColor',
                  'durationSec',
                ],
              },
            },
          },
          required: ['title', 'scenes'],
        },
      },
      thinking_level: 'minimal',
      timeoutMs: 22000,
    });
    parsed = JSON.parse(res.output_text?.trim() || '{}') as {
      title?: string;
      scenes?: Array<Partial<StoryScene>>;
    };
  } catch (err) {
    console.warn('[storyEngine] Gemini storyboard failed/timed out; using built-in template:', err instanceof Error ? err.message : err);
    const topic = params.prompt.trim().slice(0, 90);
    const bgs: Array<StoryScene['backgroundType']> = ['city', 'rooftop', 'highway', 'arcade', 'room', 'forest'];
    const poses: StoryCharacterPose[] = ['surprised', 'talking', 'running', 'sneaking', 'celebrating', 'standing'];
    const motions: StoryCameraMotion[] = ['zoom_in', 'pan_right', 'zoom_out', 'pan_left'];
    const beats = [
      { cap: 'WAIT FOR THIS…', nar: `Nobody expected this to happen: ${topic}.` },
      { cap: 'IT STARTED FAST', nar: `Everything looked normal at first — until the first big twist hit.` },
      { cap: 'THE TURNING POINT', nar: `One split-second decision changed the entire direction of the story.` },
      { cap: 'THINGS ESCALATED', nar: `Suddenly the stakes doubled and there was no turning back.` },
      { cap: 'UNEXPECTED TWIST', nar: `Just when it seemed over, something even wilder happened.` },
      { cap: 'WHOA — WATCH', nar: `Every second counted right here as the climax kicked in.` },
      { cap: 'THE FINAL PAYOFF', nar: `And that is why people still talk about this story today.` },
    ];
    parsed = {
      title: topic.slice(0, 65) || 'Animated Story Short',
      scenes: Array.from({ length: sceneCount }, (_, idx) => {
        const beat = beats[idx === sceneCount - 1 ? beats.length - 1 : idx % (beats.length - 1)];
        return {
          narration: beat.nar,
          caption: beat.cap,
          visualDescription: `${topic} — scene ${idx + 1}, ${params.artStyle} dramatic lighting, dynamic composition`,
          backgroundType: bgs[idx % bgs.length],
          characterPose: poses[idx % poses.length],
          cameraMotion: motions[idx % motions.length],
          primaryColor: idx % 2 === 0 ? '#111114' : '#1E1B4B',
          accentColor: idx % 2 === 0 ? '#F97316' : '#F59E0B',
          durationSec: perScene,
        };
      }),
    };
  }
  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  if (rawScenes.length === 0) {
    throw new Error('Storyboard generator returned no scenes. Please try a clearer prompt.');
  }

  let total = 0;
  const scenes: StoryScene[] = rawScenes.slice(0, 8).map((s, idx) => {
    const dur = Math.max(3, Math.min(18, Math.round(Number(s.durationSec || perScene))));
    const clampedDur = total + dur > 90 ? Math.max(3, 90 - total) : dur;
    total += clampedDur;
    return {
      id: newId('sc'),
      sceneNumber: idx + 1,
      narration: String(s.narration || '').trim(),
      caption: String(s.caption || '').trim().slice(0, 90),
      visualDescription: String(s.visualDescription || '').trim(),
      backgroundType: (s.backgroundType as StoryScene['backgroundType']) || 'city',
      characterPose: (s.characterPose as StoryCharacterPose) || 'talking',
      cameraMotion: (s.cameraMotion as StoryCameraMotion) || 'zoom_in',
      primaryColor: /^#[0-9a-f]{6}$/i.test(String(s.primaryColor || '')) ? String(s.primaryColor) : '#1E1B4B',
      accentColor: /^#[0-9a-f]{6}$/i.test(String(s.accentColor || '')) ? String(s.accentColor) : '#8B5CF6',
      durationSec: clampedDur,
    };
  });

  return {
    title: String(parsed.title || params.prompt.slice(0, 60)).slice(0, 100),
    scenes,
  };
}

function getLanguageRule(language: LanguageOption): string {
  if (language === 'hindi') {
    return 'Write narration and captions in natural spoken Hindi (Devanagari or crisp Hinglish). Do NOT translate into English.';
  }
  if (language === 'hinglish') {
    return 'Write narration and captions in catchy natural Hinglish (Hindi + English mix).';
  }
  return 'Write crisp, engaging narration and short punchy captions in English.';
}

async function prepareCompactImageBase64(imagePath: string, mimeType: string): Promise<{
  data: string;
  mimeType: string;
}> {
  const stat = fs.statSync(imagePath);
  const safeMime =
    mimeType === 'image/png' || mimeType === 'image/webp' || mimeType === 'image/jpeg'
      ? mimeType
      : 'image/jpeg';

  if (stat.size <= 1.2 * 1024 * 1024) {
    return { data: fs.readFileSync(imagePath).toString('base64'), mimeType: safeMime };
  }

  const tmpOut = path.join(TEMP_DIR, `vis_${newId('img')}.jpg`);
  try {
    await execFileAsync(
      ENV.FFMPEG_PATH,
      ['-y', '-i', imagePath, '-vf', "scale='min(1024,iw)':-2", '-q:v', '4', tmpOut],
      { timeout: 30000 }
    );
    return { data: fs.readFileSync(tmpOut).toString('base64'), mimeType: 'image/jpeg' };
  } catch {
    return { data: fs.readFileSync(imagePath).toString('base64'), mimeType: safeMime };
  } finally {
    if (fs.existsSync(tmpOut)) {
      try {
        fs.unlinkSync(tmpOut);
      } catch {
        // Ignore temp cleanup
      }
    }
  }
}

export async function generateStoryboardFromImages(params: {
  images: Array<{ path: string; mimeType: string; filename: string }>;
  language: LanguageOption;
  artStyle: StoryArtStyle;
  userHint?: string;
}): Promise<{ title: string; scenes: StoryScene[] }> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in server environment (Settings > Secrets).');
  }
  if (params.images.length === 0) {
    throw new Error('Upload at least one image.');
  }

  const count = Math.min(12, params.images.length);
  const targetImages = params.images.slice(0, count);
  const totalBudget = Math.min(60, Math.max(12, count * 6));
  const perScene = Math.max(3, Math.round(totalBudget / count));

  const contentBlocks: Array<
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [];

  for (let i = 0; i < targetImages.length; i++) {
    const compact = await prepareCompactImageBase64(targetImages[i].path, targetImages[i].mimeType);
    contentBlocks.push({
      type: 'text',
      text: `Image ${i + 1} (${targetImages[i].filename}):`,
    });
    contentBlocks.push({
      type: 'image',
      mime_type: compact.mimeType,
      data: compact.data,
    });
  }

  const hintLine = params.userHint?.trim()
    ? `Creator story hint / theme: "${params.userHint.trim()}".\n`
    : '';

  contentBlocks.push({
    type: 'text',
    text:
      `${hintLine}Look closely at ALL ${count} images in exact order (Image 1 to Image ${count}). ` +
      `Weave them into one cohesive, engaging short story video (~${perScene}s per image, max 60s total). ` +
      `Return EXACTLY ${count} scenes in the same order as the images, each with:\n` +
      `- narration: natural spoken voiceover describing what happens in that image and moving the story forward (1-2 short punchy sentences)\n` +
      `- caption: short on-screen subtitle (max 85 chars)\n` +
      `- visualDescription: brief summary of what is visible in that image\n` +
      `- cameraMotion: zoom_in | zoom_out | pan_left | pan_right\n` +
      `- primaryColor & accentColor: matching hex colors\n` +
      `- durationSec: seconds to show that image (3-10)`,
  });

  const { interaction: res } = await runGeminiInteraction({
    system_instruction:
      'You are an expert short-form story director. Turn a sequence of user-provided images into a gripping narrated story video. ' +
      'Make Scene 1 a strong hook, connect every image smoothly, and end with a satisfying punchline or twist. ' +
      getLanguageRule(params.language),
    input: contentBlocks,
    thinking_level: 'minimal',
    timeoutMs: 22000,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          scenes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                narration: { type: 'string' },
                caption: { type: 'string' },
                visualDescription: { type: 'string' },
                cameraMotion: {
                  type: 'string',
                  enum: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right'],
                },
                primaryColor: { type: 'string' },
                accentColor: { type: 'string' },
                durationSec: { type: 'number' },
              },
              required: [
                'narration',
                'caption',
                'visualDescription',
                'cameraMotion',
                'primaryColor',
                'accentColor',
                'durationSec',
              ],
            },
          },
        },
        required: ['title', 'scenes'],
      },
    },
  });

  const parsed = JSON.parse(res.output_text?.trim() || '{}') as {
    title?: string;
    scenes?: Array<Partial<StoryScene>>;
  };
  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  const motions: StoryCameraMotion[] = ['zoom_in', 'pan_right', 'zoom_out', 'pan_left'];

  const scenes: StoryScene[] = targetImages.map((img, idx) => {
    const s = rawScenes[idx] ?? {};
    const dur = Math.max(3, Math.min(12, Math.round(Number(s.durationSec || perScene))));
    return {
      id: newId('sc'),
      sceneNumber: idx + 1,
      narration: String(s.narration || '').trim() || `Scene ${idx + 1}.`,
      caption: String(s.caption || s.narration || '').trim().slice(0, 90),
      visualDescription: String(s.visualDescription || img.filename).trim(),
      backgroundType: 'city',
      characterPose: 'talking',
      cameraMotion: (s.cameraMotion as StoryCameraMotion) || motions[idx % motions.length],
      primaryColor: /^#[0-9a-f]{6}$/i.test(String(s.primaryColor || '')) ? String(s.primaryColor) : '#1E1B4B',
      accentColor: /^#[0-9a-f]{6}$/i.test(String(s.accentColor || '')) ? String(s.accentColor) : '#8B5CF6',
      durationSec: dur,
    };
  });

  return {
    title: String(parsed.title || params.userHint?.trim() || 'Image Story Video').slice(0, 100),
    scenes,
  };
}

export async function generateStoryboardFromAudio(params: {
  audioPath: string;
  language: LanguageOption;
  artStyle: StoryArtStyle;
  userHint?: string;
}): Promise<{
  title: string;
  transcript: string;
  audioDurationSec: number;
  scenes: StoryScene[];
}> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in server environment (Settings > Secrets).');
  }

  const probe = await probeVideoFile(params.audioPath);
  const audioDurationSec = probe.durationSec > 0 ? Math.min(120, probe.durationSec) : 20;
  const sceneCount = Math.max(2, Math.min(8, Math.round(audioDurationSec / 6)));
  const perScene = Math.max(3, Number((audioDurationSec / sceneCount).toFixed(1)));

  // Convert uploaded audio to a small mono MP3 for reliable transcription
  const tmpMp3 = path.join(TEMP_DIR, `aud_${newId('tr')}.mp3`);
  let transcript = '';
  try {
    await execFileAsync(
      ENV.FFMPEG_PATH,
      [
        '-y',
        '-i',
        params.audioPath,
        '-t',
        '120',
        '-vn',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-b:a',
        '48k',
        tmpMp3,
      ],
      { timeout: 60000 }
    );
    const audioBase64 = fs.readFileSync(tmpMp3).toString('base64');
    transcript = await transcribeAudioWithGemini(audioBase64, 'audio/mp3', params.language);
  } catch (err) {
    console.warn('Audio transcription warning (continuing with audio metadata):', err);
  } finally {
    if (fs.existsSync(tmpMp3)) {
      try {
        fs.unlinkSync(tmpMp3);
      } catch {
        // Ignore temp cleanup
      }
    }
  }

  const hintLine = params.userHint?.trim()
    ? `Creator theme / visual direction: "${params.userHint.trim()}".\n`
    : '';
  const transcriptBlock = transcript.trim()
    ? `Transcribed audio (${audioDurationSec.toFixed(1)}s):\n"""${transcript.trim()}"""\n`
    : `Audio has no clear spoken words (instrumental / music track, ${audioDurationSec.toFixed(1)}s).\n`;

  const { interaction: res } = await runGeminiInteraction({
    system_instruction:
      'You are an expert 2D animated story director. Break the user audio into a visually rich sequence of 2D scenes ' +
      'that match the story beat-by-beat and span the exact audio duration. ' +
      getLanguageRule(params.language),
    input:
      `${hintLine}${transcriptBlock}` +
      `Visual art style: ${params.artStyle}. Split into EXACTLY ${sceneCount} scenes whose durationSec sum to ~${audioDurationSec.toFixed(1)}s (~${perScene}s each).\n` +
      `For each scene choose valid backgroundType (city|forest|room|highway|rooftop|arcade), characterPose (standing|running|surprised|talking|celebrating|sneaking), cameraMotion (zoom_in|zoom_out|pan_left|pan_right), vivid hex primaryColor/accentColor, short punchy caption, narration matching that beat of the transcript, and a detailed visualDescription suitable for generating 2D artwork.`,
    thinking_level: 'minimal',
    timeoutMs: 22000,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          scenes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                narration: { type: 'string' },
                caption: { type: 'string' },
                visualDescription: { type: 'string' },
                backgroundType: {
                  type: 'string',
                  enum: ['city', 'forest', 'room', 'highway', 'rooftop', 'arcade'],
                },
                characterPose: {
                  type: 'string',
                  enum: ['standing', 'running', 'surprised', 'talking', 'celebrating', 'sneaking'],
                },
                cameraMotion: {
                  type: 'string',
                  enum: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right'],
                },
                primaryColor: { type: 'string' },
                accentColor: { type: 'string' },
                durationSec: { type: 'number' },
              },
              required: [
                'narration',
                'caption',
                'visualDescription',
                'backgroundType',
                'characterPose',
                'cameraMotion',
                'primaryColor',
                'accentColor',
                'durationSec',
              ],
            },
          },
        },
        required: ['title', 'scenes'],
      },
    },
  });

  const parsed = JSON.parse(res.output_text?.trim() || '{}') as {
    title?: string;
    scenes?: Array<Partial<StoryScene>>;
  };
  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  if (rawScenes.length === 0) {
    throw new Error('Could not plan scenes from that audio file. Try adding a short theme hint.');
  }

  const motions: StoryCameraMotion[] = ['zoom_in', 'pan_right', 'zoom_out', 'pan_left'];
  const scenes: StoryScene[] = rawScenes.slice(0, 8).map((s, idx) => ({
    id: newId('sc'),
    sceneNumber: idx + 1,
    narration: String(s.narration || '').trim(),
    caption: String(s.caption || '').trim().slice(0, 90),
    visualDescription: String(s.visualDescription || s.caption || '').trim(),
    backgroundType: (s.backgroundType as StoryScene['backgroundType']) || 'city',
    characterPose: (s.characterPose as StoryCharacterPose) || 'talking',
    cameraMotion: (s.cameraMotion as StoryCameraMotion) || motions[idx % motions.length],
    primaryColor: /^#[0-9a-f]{6}$/i.test(String(s.primaryColor || '')) ? String(s.primaryColor) : '#1E1B4B',
    accentColor: /^#[0-9a-f]{6}$/i.test(String(s.accentColor || '')) ? String(s.accentColor) : '#8B5CF6',
    durationSec: Math.max(2, Math.min(30, Number(s.durationSec || perScene))),
  }));

  return {
    title: String(parsed.title || params.userHint?.trim() || 'Audio Story Video').slice(0, 100),
    transcript: transcript.trim(),
    audioDurationSec: Number(audioDurationSec.toFixed(1)),
    scenes,
  };
}

// Subtle pitch/tempo shaping per voice when using the zero-key backup TTS engine
const BACKUP_VOICE_FILTER: Record<string, { rateFactor: number; tempo: number }> = {
  'en-US-AndrewMultilingualNeural': { rateFactor: 0.90, tempo: 1.14 },
  'en-US-AvaMultilingualNeural': { rateFactor: 1.04, tempo: 0.99 },
  'en-US-BrianMultilingualNeural': { rateFactor: 0.85, tempo: 1.20 },
  'en-US-EmmaMultilingualNeural': { rateFactor: 1.00, tempo: 1.01 },
  'hi-IN-MadhurNeural': { rateFactor: 0.87, tempo: 1.17 },
  'hi-IN-SwaraNeural': { rateFactor: 1.02, tempo: 1.00 },
  'en-IN-PrabhatNeural': { rateFactor: 0.88, tempo: 1.16 },
  'en-IN-NeerjaNeural': { rateFactor: 1.03, tempo: 0.98 },
  'en-IN-NeerjaExpressiveNeural': { rateFactor: 1.06, tempo: 0.99 },
  'en-US-GuyNeural': { rateFactor: 0.89, tempo: 1.16 },
  'en-US-ChristopherNeural': { rateFactor: 0.80, tempo: 1.23 },
  'en-US-SteffanNeural': { rateFactor: 0.82, tempo: 1.20 },
  'en-US-EricNeural': { rateFactor: 0.86, tempo: 1.16 },
  'en-US-AriaNeural': { rateFactor: 1.05, tempo: 0.99 },
  'en-US-JennyNeural': { rateFactor: 1.07, tempo: 0.96 },
  'en-GB-OliverNeural': { rateFactor: 0.84, tempo: 1.18 },
  'en-GB-HollieNeural': { rateFactor: 1.01, tempo: 0.98 },
  Puck: { rateFactor: 0.90, tempo: 1.15 },
  Charon: { rateFactor: 0.78, tempo: 1.24 },
  Kore: { rateFactor: 1.00, tempo: 1.04 },
  Fenrir: { rateFactor: 0.84, tempo: 1.24 },
  Zephyr: { rateFactor: 1.08, tempo: 0.98 },
  Leda: { rateFactor: 1.12, tempo: 0.94 },
  Orus: { rateFactor: 0.81, tempo: 1.20 },
  Aoede: { rateFactor: 1.03, tempo: 0.98 },
  Callirrhoe: { rateFactor: 1.01, tempo: 0.96 },
  Autonoe: { rateFactor: 1.06, tempo: 0.99 },
  Enceladus: { rateFactor: 0.83, tempo: 1.15 },
  Iapetus: { rateFactor: 0.88, tempo: 1.15 },
  Umbriel: { rateFactor: 0.85, tempo: 1.12 },
  Algieba: { rateFactor: 0.86, tempo: 1.14 },
  Despina: { rateFactor: 1.05, tempo: 0.97 },
  Erinome: { rateFactor: 1.02, tempo: 1.00 },
  Algenib: { rateFactor: 0.75, tempo: 1.26 },
  Rasalgethi: { rateFactor: 0.87, tempo: 1.12 },
  Laomedeia: { rateFactor: 1.10, tempo: 0.97 },
  Achernar: { rateFactor: 1.04, tempo: 0.94 },
  Alnilam: { rateFactor: 0.82, tempo: 1.21 },
  Schedar: { rateFactor: 0.89, tempo: 1.08 },
  Gacrux: { rateFactor: 0.96, tempo: 1.01 },
  Pulcherrima: { rateFactor: 1.09, tempo: 0.98 },
  Achird: { rateFactor: 0.92, tempo: 1.09 },
  Zubenelgenubi: { rateFactor: 0.88, tempo: 1.16 },
  Vindemiatrix: { rateFactor: 1.02, tempo: 0.95 },
  Sadachbia: { rateFactor: 0.93, tempo: 1.14 },
  Sadaltager: { rateFactor: 0.84, tempo: 1.16 },
  Sulafat: { rateFactor: 1.00, tempo: 1.00 },
};

function chunkSpeechText(text: string, maxLen = 170): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned ? [cleaned] : [];
  const words = cleaned.split(' ');
  const chunks: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxLen) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) chunks.push(cur);
      cur = w.slice(0, maxLen);
    }
  }
  if (cur) chunks.push(cur);
  return chunks.slice(0, 8);
}

async function synthesizeBackupSpeechMp3(
  text: string,
  voice: StoryVoiceName,
  language: LanguageOption
): Promise<Buffer> {
  const tl = language === 'hindi' || language === 'hinglish' ? 'hi' : 'en';
  const chunks = chunkSpeechText(text);
  if (chunks.length === 0) throw new Error('Empty narration text.');
  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const url =
      `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}` +
      `&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      throw new Error(`Backup TTS returned HTTP ${res.status}.`);
    }
    buffers.push(Buffer.from(await res.arrayBuffer()));
  }
  const rawMp3 = Buffer.concat(buffers);
  const shaping = BACKUP_VOICE_FILTER[voice];
  if (!shaping || (Math.abs(shaping.rateFactor - 1) < 0.01 && Math.abs(shaping.tempo - 1) < 0.01)) {
    return rawMp3;
  }

  // Apply subtle voice-specific pitch/tempo shaping using FFmpeg so each voice feels distinct
  const inFile = path.join(TEMP_DIR, `btts_in_${newId('v')}.mp3`);
  const outFile = path.join(TEMP_DIR, `btts_out_${newId('v')}.mp3`);
  try {
    fs.writeFileSync(inFile, rawMp3);
    const sr = 24000;
    const asetrate = Math.round(sr * shaping.rateFactor);
    const tempo = Math.max(0.5, Math.min(2.0, shaping.tempo)).toFixed(3);
    await execFileAsync(
      ENV.FFMPEG_PATH,
      [
        '-y',
        '-i',
        inFile,
        '-af',
        `asetrate=${asetrate},aresample=${sr},atempo=${tempo}`,
        '-b:a',
        '128k',
        outFile,
      ],
      { timeout: 15000 }
    );
    return fs.readFileSync(outFile);
  } catch {
    return rawMp3;
  } finally {
    try {
      if (fs.existsSync(inFile)) fs.unlinkSync(inFile);
      if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
    } catch {
      // Ignore cleanup error
    }
  }
}

export async function previewStoryVoice(params: {
  text: string;
  voice: StoryVoiceName;
  voiceStyle: StoryVoiceStyle;
  language: LanguageOption;
}): Promise<{ audioBase64: string; mimeType: 'audio/wav' | 'audio/mpeg'; voice: string; provider?: string }> {
  const clean = params.text.trim().slice(0, 450);
  if (!clean) {
    throw new Error('Enter narration text to preview the voice.');
  }

  // 1. Optional user-hosted Kokoro / TTS.ai when explicitly configured
  if (isKokoroOrTtsAiConfigured()) {
    try {
      const res = await synthesizeWithKokoroOrTtsAi({
        text: clean,
        voice: params.voice,
        language: params.language,
      });
      return {
        audioBase64: res.buffer.toString('base64'),
        mimeType: res.mimeType,
        voice: res.voiceUsed,
        provider: 'kokoro_tts',
      };
    } catch (err) {
      console.warn('Kokoro/TTS.ai preview failed, falling back:', err);
    }
  }

  // 2. Open-source hexgrad/Kokoro-82M via free ZeroGPU Space when a kokoro:* voice is picked
  const hasDevanagari = /[\u0900-\u097F]/.test(clean);
  if (isKokoroVoiceId(params.voice) && !hasDevanagari) {
    try {
      const kRes = await synthesizeWithKokoroFreeSpace({
        text: clean,
        voice: params.voice,
        voiceStyle: params.voiceStyle,
        language: params.language,
      });
      return {
        audioBase64: kRes.buffer.toString('base64'),
        mimeType: kRes.mimeType,
        voice: kRes.voiceUsed,
        provider: 'kokoro_82m_free',
      };
    } catch (err) {
      console.warn('Kokoro-82M free Space unavailable, falling back to Free Neural TTS:', err instanceof Error ? err.message : err);
    }
  }

  // 3. Primary ZERO-KEY engine: Free Microsoft Edge Neural TTS (17 real studio voices, no Gemini)
  try {
    const neural = await synthesizeWithFreeNeuralTts({
      text: clean,
      voice: params.voice,
      voiceStyle: params.voiceStyle,
      language: params.language,
    });
    return {
      audioBase64: neural.buffer.toString('base64'),
      mimeType: neural.mimeType,
      voice: neural.voiceUsed,
      provider: 'free_neural_tts',
    };
  } catch (err) {
    console.warn('Free Neural TTS unavailable, using backup free speech engine:', err instanceof Error ? err.message : err);
  }

  // 4. Final free zero-key backup speech engine
  const backupBuf = await synthesizeBackupSpeechMp3(clean, params.voice, params.language);
  return {
    audioBase64: backupBuf.toString('base64'),
    mimeType: 'audio/mpeg',
    voice: params.voice,
    provider: 'backup_tts',
  };
}

async function synthesizeSceneAudio(
  text: string,
  voice: StoryVoiceName,
  voiceStyle: StoryVoiceStyle,
  language: LanguageOption,
  baseOutPath: string
): Promise<{ audioPath: string | null; durationSec: number | null; warning?: string }> {
  if (!text.trim()) {
    return { audioPath: null, durationSec: null };
  }

  // 1. Optional user-hosted Kokoro / TTS.ai when explicitly configured
  if (isKokoroOrTtsAiConfigured()) {
    try {
      const res = await synthesizeWithKokoroOrTtsAi({
        text: text.trim(),
        voice,
        language,
      });
      const ext = res.mimeType === 'audio/mpeg' ? '.mp3' : '.wav';
      const outPath = `${baseOutPath}${ext}`;
      fs.writeFileSync(outPath, res.buffer);
      const probe = await probeVideoFile(outPath);
      if (probe.durationSec > 0) {
        return { audioPath: outPath, durationSec: probe.durationSec };
      }
    } catch (err) {
      console.warn('Kokoro/TTS.ai synthesis failed, falling back:', err);
    }
  }

  // 2. Open-source hexgrad/Kokoro-82M via free ZeroGPU Space when a kokoro:* voice is picked
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (isKokoroVoiceId(voice) && !hasDevanagari) {
    try {
      const kRes = await synthesizeWithKokoroFreeSpace({
        text: text.trim(),
        voice,
        voiceStyle,
        language,
      });
      const outPath = `${baseOutPath}.wav`;
      fs.writeFileSync(outPath, kRes.buffer);
      const probe = await probeVideoFile(outPath);
      if (probe.durationSec > 0) {
        return { audioPath: outPath, durationSec: probe.durationSec };
      }
    } catch (err) {
      console.warn('Kokoro-82M free Space scene failed, falling back to Free Neural TTS:', err instanceof Error ? err.message : err);
    }
  }

  // 3. Free Microsoft Edge Neural TTS (17 real studio voices, no Gemini)
  try {
    const neural = await synthesizeWithFreeNeuralTts({
      text: text.trim(),
      voice,
      voiceStyle,
      language,
    });
    const outPath = `${baseOutPath}.mp3`;
    fs.writeFileSync(outPath, neural.buffer);
    const probe = await probeVideoFile(outPath);
    if (probe.durationSec > 0) {
      return { audioPath: outPath, durationSec: probe.durationSec };
    }
  } catch (err) {
    console.warn('Free Neural TTS scene failed, using backup free speech engine:', err instanceof Error ? err.message : err);
  }

  // 4. Final free zero-key backup speech engine so videos never export silently
  try {
    const backupBuf = await synthesizeBackupSpeechMp3(text.trim(), voice, language);
    const outPath = `${baseOutPath}.mp3`;
    fs.writeFileSync(outPath, backupBuf);
    const probe = await probeVideoFile(outPath);
    if (probe.durationSec > 0) {
      return { audioPath: outPath, durationSec: probe.durationSec };
    }
    return { audioPath: null, durationSec: null, warning: 'Backup voice audio had zero duration.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('All free TTS engines failed for scene:', msg);
    return { audioPath: null, durationSec: null, warning: msg };
  }
}

function getRenderProfile(aspectRatio: '9:16' | '16:9', requestedPreset?: string) {
  const lowRam = os.totalmem() < 1600 * 1024 * 1024 || ENV.FFMPEG_PRESET === 'ultrafast';
  if (lowRam) {
    return {
      width: aspectRatio === '9:16' ? 720 : 960,
      height: aspectRatio === '9:16' ? 1280 : 540,
      fps: 20,
      preset: 'ultrafast',
      threads: '1',
      crf: '25',
    };
  }
  return {
    width: aspectRatio === '9:16' ? 1080 : 1280,
    height: aspectRatio === '9:16' ? 1920 : 720,
    fps: 25,
    preset: requestedPreset || ENV.FFMPEG_PRESET || 'veryfast',
    threads: '0',
    crf: '23',
  };
}

function buildZoompanFilter(
  motion: StoryCameraMotion,
  frames: number,
  width: number,
  height: number,
  fps = 25
): string {
  const f = Math.max(fps, frames);
  switch (motion) {
    case 'zoom_out':
      return `zoompan=z='if(lte(zoom,1.0),1.16,max(1.0,zoom-0.0018))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=${width}x${height}:fps=${fps}`;
    case 'pan_left':
      return `zoompan=z='1.12':x='if(eq(on,1),(iw-iw/zoom),max(0,x-1.6))':y='ih/2-(ih/zoom/2)':d=${f}:s=${width}x${height}:fps=${fps}`;
    case 'pan_right':
      return `zoompan=z='1.12':x='min(iw-iw/zoom,x+1.6)':y='ih/2-(ih/zoom/2)':d=${f}:s=${width}x${height}:fps=${fps}`;
    case 'zoom_in':
    default:
      return `zoompan=z='min(zoom+0.0016,1.16)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=${width}x${height}:fps=${fps}`;
  }
}

export async function render2DStoryVideo(params: {
  exportId: string;
  aspectRatio: '9:16' | '16:9';
  voice: StoryVoiceName;
  voiceStyle?: StoryVoiceStyle;
  voiceEnabled?: boolean;
  language: LanguageOption;
  scenes: Array<StoryScene & { frameDataUrl: string }>;
  preset: string;
}): Promise<{
  outputPath: string;
  filename: string;
  width: number;
  height: number;
  totalDurationSec: number;
  fileSizeBytes: number;
  srtUrl: string;
  vttUrl: string;
  narrationGenerated: boolean;
  voiceWarnings: string[];
}> {
  const profile = getRenderProfile(params.aspectRatio, params.preset);
  const { width, height, fps } = profile;
  const voiceEnabled = params.voiceEnabled !== false;
  const voiceStyle: StoryVoiceStyle = params.voiceStyle ?? 'energetic';
  const tempFiles: string[] = [];
  const segmentPaths: string[] = [];
  const subtitleSegments: TranscriptSegment[] = [];
  const voiceWarnings: string[] = [];
  let cursor = 0;
  let anyTts = false;

  try {
    for (let i = 0; i < params.scenes.length; i++) {
      if (cursor >= 90) break;
      const sc = params.scenes[i];
      const base64 = sc.frameDataUrl.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '');
      const imgPath = path.join(TEMP_DIR, `${params.exportId}_f${i}.png`);
      fs.writeFileSync(imgPath, Buffer.from(base64, 'base64'));
      tempFiles.push(imgPath);

      const baseAudioPath = path.join(TEMP_DIR, `${params.exportId}_a${i}`);
      let ttsDur: number | null = null;
      let sceneAudioPath: string | null = null;
      if (voiceEnabled) {
        const tts = await synthesizeSceneAudio(
          sc.narration,
          params.voice,
          voiceStyle,
          params.language,
          baseAudioPath
        );
        ttsDur = tts.durationSec;
        sceneAudioPath = tts.audioPath;
        if (tts.warning) voiceWarnings.push(`Scene ${i + 1}: ${tts.warning}`);
      }
      const hasAudio = Boolean(ttsDur && sceneAudioPath && fs.existsSync(sceneAudioPath));
      if (hasAudio && sceneAudioPath) {
        anyTts = true;
        tempFiles.push(sceneAudioPath);
      }

      const rawDur = ttsDur ? Math.max(3, ttsDur + 0.35) : Math.max(3, sc.durationSec || 6);
      const dur = Math.min(rawDur, Math.max(2, 90 - cursor));
      const frames = Math.round(dur * fps);

      const segPath = path.join(TEMP_DIR, `${params.exportId}_seg${i}.mp4`);
      tempFiles.push(segPath);
      const zp = buildZoompanFilter(sc.cameraMotion, frames, width, height, fps);

      // Keep identical audio codec params (AAC LC 128k, 44.1kHz stereo) across ALL segments
      // so stream-copy concat plays cleanly on every phone, browser, and social app.
      const args = hasAudio && sceneAudioPath
        ? [
            '-y',
            '-loop',
            '1',
            '-i',
            imgPath,
            '-i',
            sceneAudioPath,
            '-vf',
            `${zp},format=yuv420p`,
            '-t',
            dur.toFixed(2),
            '-c:v',
            'libx264',
            '-preset',
            profile.preset,
            '-crf',
            profile.crf,
            '-threads',
            profile.threads,
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-ar',
            '44100',
            '-ac',
            '2',
            '-shortest',
            segPath,
          ]
        : [
            '-y',
            '-loop',
            '1',
            '-i',
            imgPath,
            '-f',
            'lavfi',
            '-i',
            'anullsrc=channel_layout=stereo:sample_rate=44100',
            '-vf',
            `${zp},format=yuv420p`,
            '-t',
            dur.toFixed(2),
            '-c:v',
            'libx264',
            '-preset',
            profile.preset,
            '-crf',
            profile.crf,
            '-threads',
            profile.threads,
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-ar',
            '44100',
            '-ac',
            '2',
            '-shortest',
            segPath,
          ];

      await execFileAsync(ENV.FFMPEG_PATH, args, { timeout: 120000 });
      segmentPaths.push(segPath);

      subtitleSegments.push({
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + dur).toFixed(2)),
        text: sc.caption || sc.narration.slice(0, 80),
      });
      cursor += dur;
    }

    if (segmentPaths.length === 0) {
      throw new Error('No scenes could be rendered.');
    }

    const listPath = path.join(TEMP_DIR, `${params.exportId}_list.txt`);
    tempFiles.push(listPath);
    fs.writeFileSync(
      listPath,
      segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf-8'
    );

    const subs = writeSubtitleFiles(params.exportId, subtitleSegments);
    const filename = `${params.exportId}_2d_story_${params.aspectRatio.replace(':', 'x')}.mp4`;
    const outputPath = path.join(EXPORTS_DIR, filename);

    // Stream-copy concat: all segments already share codec/resolution/audio format,
    // avoiding a heavy second H.264 re-encode that causes Render 502/OOM kills at the final step.
    await execFileAsync(
      ENV.FFMPEG_PATH,
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        '-t',
        '90',
        outputPath,
      ],
      { timeout: 60000 }
    );

    const stat = fs.statSync(outputPath);
    return {
      outputPath,
      filename,
      width,
      height,
      totalDurationSec: Number(Math.min(90, cursor).toFixed(2)),
      fileSizeBytes: stat.size,
      srtUrl: subs.srtUrl,
      vttUrl: subs.vttUrl,
      narrationGenerated: anyTts,
      voiceWarnings,
    };
  } finally {
    for (const f of tempFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // Ignore temp cleanup
        }
      }
    }
  }
}

export async function renderCustomMediaVideo(params: {
  exportId: string;
  aspectRatio: '9:16' | '16:9';
  fitMode: 'cover' | 'contain';
  syncToAudio: boolean;
  fullAudioPath?: string;
  slides: Array<{
    imagePath: string;
    cameraMotion: StoryCameraMotion;
    durationSec: number;
    caption?: string;
    audioPath?: string;
  }>;
  preset: string;
}): Promise<{
  outputPath: string;
  filename: string;
  width: number;
  height: number;
  totalDurationSec: number;
  fileSizeBytes: number;
  srtUrl: string;
  vttUrl: string;
  hasAudio: boolean;
}> {
  if (params.slides.length === 0) {
    throw new Error('Upload at least one image to create a video.');
  }
  const profile = getRenderProfile(params.aspectRatio, params.preset);
  const { width, height, fps } = profile;
  const tempFiles: string[] = [];
  const segmentPaths: string[] = [];
  const subtitleSegments: TranscriptSegment[] = [];

  try {
    let fullAudioDur: number | null = null;
    if (params.fullAudioPath && fs.existsSync(params.fullAudioPath)) {
      const probed = await probeVideoFile(params.fullAudioPath);
      if (probed.durationSec > 0) {
        fullAudioDur = Math.min(180, probed.durationSec);
      }
    }

    const useFullAudio = Boolean(fullAudioDur && params.fullAudioPath);
    const anyPerSlideAudio = !useFullAudio && params.slides.some((s) => s.audioPath && fs.existsSync(s.audioPath));
    const perSlideAutoDur =
      useFullAudio && params.syncToAudio && fullAudioDur
        ? Math.max(1.5, fullAudioDur / params.slides.length)
        : null;

    let cursor = 0;

    for (let i = 0; i < params.slides.length; i++) {
      if (cursor >= 180) break;
      const slide = params.slides[i];

      let slideAudioDur: number | null = null;
      const hasOwnAudio = !useFullAudio && Boolean(slide.audioPath && fs.existsSync(slide.audioPath));
      if (hasOwnAudio && slide.audioPath) {
        const probed = await probeVideoFile(slide.audioPath);
        if (probed.durationSec > 0) {
          slideAudioDur = Math.min(60, probed.durationSec);
        }
      }

      const rawDur = perSlideAutoDur
        ? perSlideAutoDur
        : slideAudioDur
        ? Math.max(2, slideAudioDur + 0.15)
        : Math.max(1.5, Math.min(60, Number(slide.durationSec) || 5));
      const dur = Math.min(rawDur, Math.max(1, 180 - cursor));
      const frames = Math.max(fps, Math.round(dur * fps));

      const segPath = path.join(TEMP_DIR, `${params.exportId}_cseg${i}.mp4`);
      tempFiles.push(segPath);
      const zp = buildZoompanFilter(slide.cameraMotion, frames, width, height, fps);

      // Build fit-mode preprocessing before zoompan so any image ratio looks crisp
      const filterComplex =
        params.fitMode === 'contain'
          ? `[0:v]split=2[bg][fg];` +
            `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=20:2[bgb];` +
            `[fg]scale=${width}:${height}:force_original_aspect_ratio=decrease[fgs];` +
            `[bgb][fgs]overlay=(W-w)/2:(H-h)/2,${zp},format=yuv420p[vout]`
          : `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},${zp},format=yuv420p[vout]`;

      const args: string[] = ['-y', '-loop', '1', '-i', slide.imagePath];
      if (hasOwnAudio && slide.audioPath) {
        args.push(
          '-i',
          slide.audioPath,
          '-filter_complex',
          filterComplex,
          '-map',
          '[vout]',
          '-map',
          '1:a:0',
          '-t',
          dur.toFixed(2),
          '-c:v',
          'libx264',
          '-preset',
          profile.preset,
          '-crf',
          profile.crf,
          '-threads',
          profile.threads,
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-shortest',
          segPath
        );
      } else {
        args.push(
          '-f',
          'lavfi',
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-filter_complex',
          filterComplex,
          '-map',
          '[vout]',
          '-map',
          '1:a:0',
          '-t',
          dur.toFixed(2),
          '-c:v',
          'libx264',
          '-preset',
          profile.preset,
          '-crf',
          profile.crf,
          '-threads',
          profile.threads,
          '-c:a',
          'aac',
          '-b:a',
          '96k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-shortest',
          segPath
        );
      }

      await execFileAsync(ENV.FFMPEG_PATH, args, { timeout: 120000 });
      segmentPaths.push(segPath);

      subtitleSegments.push({
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + dur).toFixed(2)),
        text: (slide.caption || '').trim() || `Slide ${i + 1}`,
      });
      cursor += dur;
    }

    if (segmentPaths.length === 0) {
      throw new Error('Could not render any slide segments.');
    }

    const listPath = path.join(TEMP_DIR, `${params.exportId}_clist.txt`);
    tempFiles.push(listPath);
    fs.writeFileSync(
      listPath,
      segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf-8'
    );

    const subs = writeSubtitleFiles(params.exportId, subtitleSegments);
    const filename = `${params.exportId}_custom_story_${params.aspectRatio.replace(':', 'x')}.mp4`;
    const outputPath = path.join(EXPORTS_DIR, filename);

    if (useFullAudio && params.fullAudioPath) {
      const concatPath = path.join(TEMP_DIR, `${params.exportId}_ccat.mp4`);
      tempFiles.push(concatPath);

      // Instant stream-copy concat avoids second H.264 re-encode / Render 502 OOM kill
      await execFileAsync(
        ENV.FFMPEG_PATH,
        [
          '-y',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          listPath,
          '-c:v',
          'copy',
          '-an',
          concatPath,
        ],
        { timeout: 60000 }
      );

      const finalDur = Math.min(180, Math.max(cursor, fullAudioDur || cursor));
      await execFileAsync(
        ENV.FFMPEG_PATH,
        [
          '-y',
          '-i',
          concatPath,
          '-i',
          params.fullAudioPath,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          '-t',
          finalDur.toFixed(2),
          outputPath,
        ],
        { timeout: 180000 }
      );

      const stat = fs.statSync(outputPath);
      return {
        outputPath,
        filename,
        width,
        height,
        totalDurationSec: Number(Math.min(finalDur, fullAudioDur || cursor).toFixed(2)),
        fileSizeBytes: stat.size,
        srtUrl: subs.srtUrl,
        vttUrl: subs.vttUrl,
        hasAudio: true,
      };
    }

    // Instant stream-copy concat avoids second H.264 re-encode / Render 502 OOM kill
    await execFileAsync(
      ENV.FFMPEG_PATH,
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        '-t',
        '180',
        outputPath,
      ],
      { timeout: 180000 }
    );

    const stat = fs.statSync(outputPath);
    return {
      outputPath,
      filename,
      width,
      height,
      totalDurationSec: Number(Math.min(180, cursor).toFixed(2)),
      fileSizeBytes: stat.size,
      srtUrl: subs.srtUrl,
      vttUrl: subs.vttUrl,
      hasAudio: anyPerSlideAudio,
    };
  } finally {
    for (const f of tempFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // Ignore temp cleanup
        }
      }
    }
  }
}

