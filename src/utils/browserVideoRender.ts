import type { LanguageOption, StoryScene, StoryVoiceName, StoryVoiceStyle } from '../types';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode scene image for browser export.'));
    img.src = src;
  });
}

function wrapCaptionLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, 3);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function fetchSceneTtsBuffer(
  audioCtx: AudioContext,
  text: string,
  voice: StoryVoiceName,
  voiceStyle: StoryVoiceStyle,
  language: LanguageOption
): Promise<AudioBuffer | null> {
  const clean = text.trim();
  if (!clean) return null;
  try {
    const res = await fetch('/api/stories/voice-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: clean.slice(0, 450),
        voice,
        voiceStyle,
        language,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { audioBase64?: string };
    if (!data.audioBase64) return null;
    const buf = base64ToArrayBuffer(data.audioBase64);
    return await audioCtx.decodeAudioData(buf);
  } catch {
    return null;
  }
}

/**
 * Fallback renderer that compiles animated story scenes + real audio directly inside the browser
 * via HTML5 Canvas + Web Audio API + MediaRecorder when a cloud server (like Render free tier)
 * returns 502/503 / runs out of memory / times out during FFmpeg encoding.
 */
export async function renderStoryInBrowser(params: {
  title: string;
  aspectRatio: '9:16' | '16:9';
  scenes: Array<StoryScene & { frameDataUrl: string }>;
  voice?: StoryVoiceName;
  voiceStyle?: StoryVoiceStyle;
  voiceEnabled?: boolean;
  language?: LanguageOption;
  customAudioFile?: File | null;
  onProgress?: (label: string) => void;
}): Promise<{
  blob: Blob;
  filename: string;
  mimeType: string;
  hasAudio: boolean;
  durationSec: number;
  width: number;
  height: number;
  fileSizeBytes: number;
}> {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Browser video recording is not supported on this device.');
  }

  const width = params.aspectRatio === '9:16' ? 720 : 1280;
  const height = params.aspectRatio === '9:16' ? 1280 : 720;
  const fps = 24;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas context for video export.');
  }

  const validScenes = params.scenes.filter((s) => Boolean(s.frameDataUrl && s.frameDataUrl.trim()));
  if (validScenes.length === 0) {
    throw new Error('Generate at least one scene image before exporting video.');
  }

  // Decode scene images
  const loadedImages = await Promise.all(validScenes.map((scene) => loadImage(scene.frameDataUrl)));

  // Prepare Web Audio mixer so exported video keeps full voiceover / uploaded audio
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  let customAudioBuffer: AudioBuffer | null = null;
  const sceneAudioBuffers: Array<AudioBuffer | null> = validScenes.map(() => null);
  let hasAudio = false;

  const wantsAudio = Boolean(params.customAudioFile) || params.voiceEnabled !== false;
  if (AudioCtx && wantsAudio) {
    try {
      audioCtx = new AudioCtx();
      await audioCtx.resume().catch(() => {});
      audioDest = audioCtx.createMediaStreamDestination();

      if (params.customAudioFile) {
        params.onProgress?.('Preparing audio track for browser export...');
        const arr = await params.customAudioFile.arrayBuffer();
        customAudioBuffer = await audioCtx.decodeAudioData(arr);
        hasAudio = Boolean(customAudioBuffer);
      } else if (params.voiceEnabled !== false) {
        const useVoice = params.voice ?? 'en-US-AndrewMultilingualNeural';
        const useStyle = params.voiceStyle ?? 'energetic';
        const useLang = params.language ?? 'hinglish';
        for (let i = 0; i < validScenes.length; i++) {
          const narration = (validScenes[i].narration || '').trim();
          if (!narration) continue;
          params.onProgress?.(`Synthesizing voice ${i + 1}/${validScenes.length}...`);
          const decoded = await fetchSceneTtsBuffer(audioCtx, narration, useVoice, useStyle, useLang);
          if (decoded) {
            sceneAudioBuffers[i] = decoded;
            hasAudio = true;
          }
        }
      }
    } catch {
      hasAudio = false;
    }
  }

  const loadedScenes = validScenes.map((scene, i) => {
    const ownDur = Math.max(2, Math.min(18, Number(scene.durationSec) || 5));
    const ttsDur = sceneAudioBuffers[i]?.duration ?? 0;
    const syncedCustomDur =
      customAudioBuffer && validScenes.length > 0
        ? Math.max(2, customAudioBuffer.duration / validScenes.length)
        : 0;
    return {
      scene,
      img: loadedImages[i],
      audioBuffer: sceneAudioBuffers[i],
      durationSec: customAudioBuffer
        ? syncedCustomDur
        : ttsDur > 0
        ? Math.max(ownDur, ttsDur + 0.3)
        : ownDur,
    };
  });

  const mimeCandidates = hasAudio
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ]
    : [
        'video/mp4;codecs=avc1.42E01E',
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
  const selectedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...(hasAudio && audioDest ? audioDest.stream.getAudioTracks() : []),
  ]);

  const recorder = selectedMime
    ? new MediaRecorder(combinedStream, {
        mimeType: selectedMime,
        videoBitsPerSecond: 2_800_000,
        ...(hasAudio ? { audioBitsPerSecond: 128_000 } : {}),
      })
    : new MediaRecorder(combinedStream, { videoBitsPerSecond: 2_800_000 });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const cleanup = () => {
    canvasStream.getTracks().forEach((tr) => tr.stop());
    combinedStream.getTracks().forEach((tr) => tr.stop());
    if (audioCtx && audioCtx.state !== 'closed') {
      void audioCtx.close().catch(() => {});
    }
  };

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      cleanup();
      const mimeType = selectedMime || recorder.mimeType || 'video/webm';
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      cleanup();
      reject(new Error('Browser video recording failed.'));
    };
  });

  recorder.start(250);

  if (customAudioBuffer && audioCtx && audioDest) {
    const src = audioCtx.createBufferSource();
    src.buffer = customAudioBuffer;
    src.connect(audioDest);
    src.start(0);
  }

  for (let i = 0; i < loadedScenes.length; i++) {
    const { scene, img, audioBuffer, durationSec } = loadedScenes[i];
    params.onProgress?.(
      hasAudio
        ? `Rendering scene ${i + 1}/${loadedScenes.length} with audio...`
        : `Rendering scene ${i + 1}/${loadedScenes.length} in browser...`
    );

    if (!customAudioBuffer && audioBuffer && audioCtx && audioDest) {
      const src = audioCtx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(audioDest);
      src.start(0);
    }

    const totalFrames = Math.round(durationSec * fps);
    const frameIntervalMs = 1000 / fps;

    for (let f = 0; f < totalFrames; f++) {
      const t = totalFrames > 1 ? f / (totalFrames - 1) : 0;
      const motion = scene.cameraMotion || 'zoom_in';
      const zoom =
        motion === 'zoom_out' ? 1.12 - t * 0.1 : motion === 'zoom_in' ? 1.0 + t * 0.12 : 1.08;
      const panX = motion === 'pan_left' ? (0.5 - t) * 40 : motion === 'pan_right' ? (t - 0.5) * 40 : 0;

      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, width, height);

      const scale = Math.max(width / img.width, height / img.height) * zoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const drawX = (width - drawW) / 2 + panX;
      const drawY = (height - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      // Subtle bottom scrim + burned-in caption
      const caption = (scene.caption || scene.narration || '').trim();
      if (caption) {
        const grad = ctx.createLinearGradient(0, height * 0.72, 0, height);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.82)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, height * 0.72, width, height * 0.28);

        ctx.font = `700 ${Math.round(width * 0.052)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lines = wrapCaptionLines(ctx, caption, width * 0.84);
        const lineHeight = Math.round(width * 0.068);
        const startY = height * 0.87 - ((lines.length - 1) * lineHeight) / 2;

        lines.forEach((line, idx) => {
          const y = startY + idx * lineHeight;
          ctx.lineWidth = Math.max(4, Math.round(width * 0.01));
          ctx.strokeStyle = 'rgba(0,0,0,0.85)';
          ctx.strokeText(line, width / 2, y);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(line, width / 2, y);
        });
      }

      await new Promise((r) => setTimeout(r, frameIntervalMs));
    }
  }

  recorder.stop();
  const blob = await donePromise;
  const finalMime = blob.type || selectedMime || 'video/webm';
  const safeBase = params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'story-video';
  const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
  const totalDurationSec = Math.round(
    loadedScenes.reduce((acc, s) => acc + s.durationSec, 0)
  );
  return {
    blob,
    filename: `${safeBase}.${ext}`,
    mimeType: finalMime,
    hasAudio,
    durationSec: totalDurationSec,
    width,
    height,
    fileSizeBytes: blob.size,
  };
}
