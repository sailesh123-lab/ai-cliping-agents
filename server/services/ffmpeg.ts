import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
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
  validated?: boolean;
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

  // Keep safe social-media margins (no text near bottom buttons or top notch)
  const tempSubFiles: string[] = [];
  let srtUrl: string | undefined;
  let vttUrl: string | undefined;
  const escapeFilterPath = (p: string) =>
    p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

  if (params.subtitleSegments.length > 0) {
    const subs = writeSubtitleFiles(params.exportId, params.subtitleSegments);
    srtUrl = subs.srtUrl;
    vttUrl = subs.vttUrl;
    if (params.burnSubtitles) {
      // Copy SRT to os.tmpdir() to avoid quoting/backslash issues in STORAGE_DIR paths
      const tmpSrt = path.join(os.tmpdir(), `aiclip_${params.exportId}.srt`);
      fs.copyFileSync(subs.srtPath, tmpSrt);
      tempSubFiles.push(tmpSrt);
      const subFilter = `subtitles='${escapeFilterPath(tmpSrt)}':force_style='${SUBTITLE_STYLES[params.subtitleStyle]}'`;
      if (useBlurPad) postFilters.push(subFilter);
      else filters.push(subFilter);
    }
  }

  // Use libass .ass overlay instead of drawtext (works even on FFmpeg builds without libfreetype/drawtext)
  if (params.textOverlay.trim()) {
    const cleanText = params.textOverlay
      .trim()
      .replace(/[\r\n]+/g, ' ')
      .replace(/[{}]/g, '')
      .slice(0, 72);
    const durAss = (() => {
      const total = Math.max(1, duration);
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = Math.floor(total % 60);
      const cs = Math.floor((total - Math.floor(total)) * 100);
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
    })();
    const assContent = [
      '[Script Info]',
      'ScriptType: v4.00+',
      `PlayResX: ${targetW}`,
      `PlayResY: ${targetH}`,
      'WrapStyle: 0',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: HookBanner,DejaVu Sans,44,&H00FFFFFF,&H0000FFFF,&H000B0E14,&HCC0B0E14,-1,0,0,0,100,100,0,0,3,12,0,8,60,60,125,1',
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      `Dialogue: 0,0:00:00.00,${durAss},HookBanner,,0,0,0,,${cleanText}`,
      '',
    ].join('\n');
    const tmpAss = path.join(os.tmpdir(), `aiclip_hook_${params.exportId}.ass`);
    fs.writeFileSync(tmpAss, assContent, 'utf8');
    tempSubFiles.push(tmpAss);
    const assFilter = `subtitles='${escapeFilterPath(tmpAss)}'`;
    if (useBlurPad) postFilters.push(assFilter);
    else filters.push(assFilter);
  }

  const filename = `${params.exportId}_${params.aspectRatio.replace(':', 'x')}.mp4`;
  const outputPath = path.join(EXPORTS_DIR, filename);

  // Fast 1/4-resolution blur background so 1080x1920 rendering stays fast & low-RAM on Render Free tier
  const blurW = Math.max(64, Math.round(targetW / 4 / 2) * 2);
  const blurH = Math.max(64, Math.round(targetH / 4 / 2) * 2);
  const filterArgs: string[] = useBlurPad
    ? [
        '-filter_complex',
        `[0:v]split=2[bg][fg];` +
          `[bg]scale=${blurW}:${blurH}:force_original_aspect_ratio=increase,crop=${blurW}:${blurH},boxblur=8:2,scale=${targetW}:${targetH}[bgblur];` +
          `[fg]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease[fgfit];` +
          `[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2,setsar=1` +
          (postFilters.length > 0 ? `,${postFilters.join(',')}` : ''),
      ]
    : ['-vf', [...filters, 'setsar=1'].join(',')];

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
    '-shortest',
    outputPath,
  ];

  try {
    try {
      await execFileAsync(ENV.FFMPEG_PATH, args, { timeout: 180000 });
    } catch (err) {
      // Retry without subtitle/banner overlay using safe blur-pad framing so faces aren't cropped
      const fallbackFilter = useBlurPad
        ? [
            '-filter_complex',
            `[0:v]split=2[bg][fg];` +
              `[bg]scale=${blurW}:${blurH}:force_original_aspect_ratio=increase,crop=${blurW}:${blurH},boxblur=8:2,scale=${targetW}:${targetH}[bgblur];` +
              `[fg]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease[fgfit];` +
              `[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2,setsar=1`,
          ]
        : [
            '-vf',
            `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},setsar=1`,
          ];
      const fallbackArgs = [
        '-y',
        '-ss',
        params.startSec.toFixed(2),
        '-i',
        params.inputVideoPath,
        '-t',
        duration.toFixed(2),
        ...fallbackFilter,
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
        '-shortest',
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

    if (!fs.existsSync(outputPath)) {
      throw new Error('FFmpeg finished without creating the output MP4 file.');
    }
    const stat = fs.statSync(outputPath);
    if (stat.size < 1024) {
      throw new Error('Generated MP4 file is empty or corrupted.');
    }
    // Validate playable MP4 metadata with ffprobe
    let validated = false;
    try {
      const probed = await probeVideoFile(outputPath);
      if (probed.durationSec <= 0 || probed.width <= 0 || probed.height <= 0) {
        throw new Error('Generated MP4 failed ffprobe stream validation.');
      }
      validated = true;
    } catch (probeErr) {
      throw new Error(
        probeErr instanceof Error ? probeErr.message : 'Generated MP4 failed ffprobe validation.'
      );
    }

    return {
      outputPath,
      filename,
      width: targetW,
      height: targetH,
      fileSizeBytes: stat.size,
      srtUrl,
      vttUrl,
      validated,
    };
  } finally {
    for (const f of tempSubFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore temp cleanup failure
        }
      }
    }
  }
}
