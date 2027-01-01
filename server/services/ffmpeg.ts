import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { ENV, EXPORTS_DIR, SUBTITLES_DIR, TEMP_DIR, THUMBS_DIR } from '../config/env.ts';
import type { SubtitleStylePreset, TranscriptSegment } from '../../src/types.ts';

const execFileAsync = promisify(execFile);

export interface VideoProbeMeta {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
}

export async function probeVideoFile(filePath: string): Promise<VideoProbeMeta> {
  const { stdout } = await execFileAsync(
    ENV.FFPROBE_PATH,
    [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    { timeout: 15000 }
  );

  const info = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
    }>;
  };

  const vStream = (info.streams ?? []).find((s) => s.codec_type === 'video');
  const aStream = (info.streams ?? []).find((s) => s.codec_type === 'audio');
  let fps = 30;
  if (vStream?.r_frame_rate && vStream.r_frame_rate.includes('/')) {
    const [num, den] = vStream.r_frame_rate.split('/').map(Number);
    if (den > 0 && num > 0) fps = Number((num / den).toFixed(2));
  }

  return {
    durationSec: Number(Number(info.format?.duration || 0).toFixed(2)),
    width: vStream?.width || 0,
    height: vStream?.height || 0,
    fps,
    hasAudio: Boolean(aStream),
  };
}

export async function extractThumbnail(videoPath: string, thumbId: string, atSec = 1): Promise<string> {
  const outName = `${thumbId}.jpg`;
  const outPath = path.join(THUMBS_DIR, outName);
  await execFileAsync(
    ENV.FFMPEG_PATH,
    [
      '-y',
      '-ss',
      String(Math.max(0, atSec)),
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-vf',
      'scale=480:-1',
      '-q:v',
      '3',
      outPath,
    ],
    { timeout: 20000 }
  );
  return `/api/files/thumbs/${outName}`;
}

export async function extractAudioSegmentMp3(
  videoPath: string,
  outId: string,
  maxSeconds = 180
): Promise<string> {
  const outPath = path.join(TEMP_DIR, `${outId}.mp3`);
  await execFileAsync(
    ENV.FFMPEG_PATH,
    [
      '-y',
      '-i',
      videoPath,
      '-t',
      String(maxSeconds),
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-b:a',
      '48k',
      outPath,
    ],
    { timeout: 60000 }
  );
  return outPath;
}

export function formatSrtTime(seconds: number): string {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(msTotal / 3_600_000);
  const m = Math.floor((msTotal % 3_600_000) / 60_000);
  const s = Math.floor((msTotal % 60_000) / 1000);
  const ms = msTotal % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(',', '.');
}

export function writeSubtitleFiles(id: string, segments: TranscriptSegment[]): {
  srtPath: string;
  vttPath: string;
  srtUrl: string;
  vttUrl: string;
} {
  const valid = segments.filter((s) => s.text.trim());
  const srtText =
    valid
      .map(
        (s, i) =>
          `${i + 1}\n${formatSrtTime(s.start)} --> ${formatSrtTime(s.end)}\n${s.text.trim()}\n`
      )
      .join('\n')
      .trim() + '\n';
  const vttText =
    'WEBVTT\n\n' +
    valid
      .map((s) => `${formatVttTime(s.start)} --> ${formatVttTime(s.end)}\n${s.text.trim()}\n`)
      .join('\n')
      .trim() +
    '\n';

  const srtName = `${id}.srt`;
  const vttName = `${id}.vtt`;
  const srtPath = path.join(SUBTITLES_DIR, srtName);
  const vttPath = path.join(SUBTITLES_DIR, vttName);
  fs.writeFileSync(srtPath, srtText, 'utf-8');
  fs.writeFileSync(vttPath, vttText, 'utf-8');

  return {
    srtPath,
    vttPath,
    srtUrl: `/api/files/subtitles/${srtName}`,
    vttUrl: `/api/files/subtitles/${vttName}`,
  };
}

export function parseSrtContent(raw: string): TranscriptSegment[] {
  const blocks = raw.replace(/\r\n/g, '\n').split(/\n\n+/);
  const segments: TranscriptSegment[] = [];
  const toSec = (tc: string): number => {
    const m = tc.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) return 0;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  };
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const tcIdx = lines.findIndex((l) => l.includes('-->'));
    if (tcIdx < 0) continue;
    const [sRaw, eRaw] = lines[tcIdx].split('-->');
    const text = lines.slice(tcIdx + 1).join(' ').trim();
    if (!text) continue;
    segments.push({
      start: Number(toSec(sRaw).toFixed(2)),
      end: Number(toSec(eRaw).toFixed(2)),
      text,
    });
  }
  return segments;
}

const SUBTITLE_STYLES: Record<SubtitleStylePreset, string> = {
  clean: 'FontName=DejaVu Sans,FontSize=15,PrimaryColour=&H00FFFFFF,Outline=2,Alignment=2,MarginV=120',
  bold: 'FontName=DejaVu Sans,FontSize=19,PrimaryColour=&H00FFFFFF,Outline=4,Bold=1,Alignment=2,MarginV=145',
  gaming: 'FontName=DejaVu Sans,FontSize=18,PrimaryColour=&H00FFF0A8,OutlineColour=&H00120A1E,Outline=4,Bold=1,Alignment=2,MarginV=145',
  minimal: 'FontName=DejaVu Sans,FontSize=13,PrimaryColour=&H00E2E8F0,Outline=1,Alignment=2,MarginV=95',
  highlighted: 'FontName=DejaVu Sans,FontSize=18,PrimaryColour=&H00F8BD38,Outline=3,Bold=1,Alignment=2,MarginV=140',
};

export async function renderClipWithFfmpeg(params: {
  exportId: string;
  inputVideoPath: string;
  startSec: number;
  endSec: number;
  aspectRatio: '9:16' | '16:9' | '1:1';
  cropOffsetX: number;
  zoom: number;
  framingMode?: 'smart_crop' | 'fit_blur';
  subtitleStyle: SubtitleStylePreset;
  subtitleSegments: TranscriptSegment[];
  textOverlay: string;
  burnSubtitles: boolean;
  preset: string;
}): Promise<{
  outputPath: string;
  filename: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  srtUrl?: string;
  vttUrl?: string;
}> {
  if (!fs.existsSync(params.inputVideoPath)) {
    throw new Error('Authorized source video file is missing from server storage.');
  }

  const duration = Math.max(1, params.endSec - params.startSec);
  let targetW = 1080;
  let targetH = 1920;
  if (params.aspectRatio === '16:9') {
    targetW = 1280;
    targetH = 720;
  } else if (params.aspectRatio === '1:1') {
    targetW = 1080;
    targetH = 1080;
  }

  const zoom = Math.max(1, Math.min(2, params.zoom || 1));
  const scaledW = Math.round(targetW * zoom);
  const scaledH = Math.round(targetH * zoom);
  const offset = Math.max(-0.5, Math.min(0.5, params.cropOffsetX || 0));

  const useBlurPad = params.framingMode === 'fit_blur' && params.aspectRatio !== '16:9';
  const postFilters: string[] = [];
  const filters: string[] = useBlurPad
    ? []
    : [
        `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase`,
        `crop=${targetW}:${targetH}:x='(iw-${targetW})/2 + (iw-${targetW})*${offset.toFixed(3)}':y='(ih-${targetH})/2'`,
      ];

  // Always write downloadable SRT/VTT files
  let srtUrl: string | undefined;
  let vttUrl: string | undefined;
  if (params.subtitleSegments.length > 0) {
    const subs = writeSubtitleFiles(params.exportId, params.subtitleSegments);
    srtUrl = subs.srtUrl;
    vttUrl = subs.vttUrl;
    if (params.burnSubtitles) {
      const escaped = subs.srtPath.replace(/\\/g, '/').replace(/:/g, '\\:');
      const subFilter = `subtitles='${escaped}':force_style='${SUBTITLE_STYLES[params.subtitleStyle]}'`;
      if (useBlurPad) postFilters.push(subFilter);
      else filters.push(subFilter);
    }
  }

  if (params.textOverlay.trim()) {
    const safeOverlay = params.textOverlay
      .trim()
      .replace(/\\/g, '')
      .replace(/'/g, '')
      .replace(/:/g, ' ');
    const txtFilter = `drawtext=text='${safeOverlay}':fontcolor=white:fontsize=38:box=1:boxcolor=0x0b0e14cc:boxborderw=14:x=(w-text_w)/2:y=110`;
    if (useBlurPad) postFilters.push(txtFilter);
    else filters.push(txtFilter);
  }

  const filename = `${params.exportId}_${params.aspectRatio.replace(':', 'x')}.mp4`;
  const outputPath = path.join(EXPORTS_DIR, filename);

  // Zero platform watermark added; preserves original source content & audio
  const filterArgs: string[] = useBlurPad
    ? [
        '-filter_complex',
        `[0:v]split=2[bg][fg];` +
          `[bg]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},boxblur=20:5[bgblur];` +
          `[fg]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease[fgfit];` +
          `[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2` +
          (postFilters.length > 0 ? `,${postFilters.join(',')}` : ''),
      ]
    : ['-vf', filters.join(',')];

  const args = [
    '-y',
    '-ss',
    params.startSec.toFixed(2),
    '-i',
    params.inputVideoPath,
    '-t',
    duration.toFixed(2),
    ...filterArgs,
    '-c:v',
    'libx264',
    '-preset',
    params.preset || 'veryfast',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    outputPath,
  ];

  try {
    await execFileAsync(ENV.FFMPEG_PATH, args, { timeout: 180000 });
  } catch (err) {
    // Retry without subtitle/drawtext filters if libass/freetype unavailable in a minimal FFmpeg build
    const fallbackArgs = [
      '-y',
      '-ss',
      params.startSec.toFixed(2),
      '-i',
      params.inputVideoPath,
      '-t',
      duration.toFixed(2),
      '-vf',
      `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      outputPath,
    ];
    try {
      await execFileAsync(ENV.FFMPEG_PATH, fallbackArgs, { timeout: 180000 });
    } catch {
      throw new Error(
        `FFmpeg rendering failed: ${err instanceof Error ? err.message.slice(0, 260) : 'unknown error'}`
      );
    }
  }

  const stat = fs.statSync(outputPath);
  return {
    outputPath,
    filename,
    width: targetW,
    height: targetH,
    fileSizeBytes: stat.size,
    srtUrl,
    vttUrl,
  };
}
