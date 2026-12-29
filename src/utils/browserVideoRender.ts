import type { StoryScene } from '../types';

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

/**
 * Fallback renderer that compiles animated story scenes directly inside the browser
 * via HTML5 Canvas + MediaRecorder when a cloud server (like Render free tier)
 * returns 503 / runs out of memory / times out during FFmpeg encoding.
 */
export async function renderStoryInBrowser(params: {
  title: string;
  aspectRatio: '9:16' | '16:9';
  scenes: Array<StoryScene & { frameDataUrl: string }>;
  onProgress?: (label: string) => void;
}): Promise<{ blob: Blob; filename: string; mimeType: string }> {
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

  const loadedScenes = await Promise.all(
    validScenes.map(async (scene) => ({
      scene,
      img: await loadImage(scene.frameDataUrl),
      durationSec: Math.max(2, Math.min(15, Number(scene.durationSec) || 5)),
    }))
  );

  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  const selectedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const stream = canvas.captureStream(fps);
  const recorder = selectedMime
    ? new MediaRecorder(stream, { mimeType: selectedMime, videoBitsPerSecond: 2_800_000 })
    : new MediaRecorder(stream, { videoBitsPerSecond: 2_800_000 });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      const mimeType = selectedMime || recorder.mimeType || 'video/webm';
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      reject(new Error('Browser video recording failed.'));
    };
  });

  recorder.start(250);

  for (let i = 0; i < loadedScenes.length; i++) {
    const { scene, img, durationSec } = loadedScenes[i];
    params.onProgress?.(`Rendering scene ${i + 1}/${loadedScenes.length} in browser...`);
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
  const safeBase = params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'story-video';
  const ext = (selectedMime || '').includes('mp4') ? 'mp4' : 'webm';
  return {
    blob,
    filename: `${safeBase}.${ext}`,
    mimeType: blob.type || 'video/webm',
  };
}
