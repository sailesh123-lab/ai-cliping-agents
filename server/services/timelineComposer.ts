import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { z } from 'zod';
import { ENV, EXPORTS_DIR, TEMP_DIR } from '../config/env.ts';
import { newId } from '../config/store.ts';
import type { SubtitleStylePreset, TranscriptSegment } from '../../src/types.ts';
import { probeVideoFile, writeSubtitleFiles } from './ffmpeg.ts';

const execFileAsync = promisify(execFile);

export type TimelineTransition = 'cut' | 'fade';
export type TimelineColorGrade = 'none' | 'vibrant' | 'cinematic' | 'crisp';

export interface TimelineSegment {
  id: string;
  momentId: string;
  title: string;
  hook: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  transition: TimelineTransition;
}

export interface TimelineEditPlan {
  segments: TimelineSegment[];
  aspectRatio: '9:16' | '1:1' | '16:9';
  framingMode: 'fit_blur' | 'smart_crop';
  subtitleStyle: SubtitleStylePreset;
  burnSubtitles: boolean;
  hookTitleBanner: string;
  colorGrade: TimelineColorGrade;
  audioNormalize: boolean;
  totalDurationSec: number;
  updatedAt: string;
}

export interface EditedTimelineVideo {
  exportId: string;
  fileUrl: string;
  downloadUrl: string;
  srtUrl?: string;
  vttUrl?: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  framingMode: 'fit_blur' | 'smart_crop';
  width: number;
  height: number;
  durationSec: number;
  fileSizeBytes: number;
  segmentCount: number;
  createdAt: string;
}

export const TimelinePlanSchema = z.object({
  userId: z.string().trim().max(100).optional().default('guest'),
  segments: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(80).optional(),
        momentId: z.string().trim().min(1).max(80),
        title: z.string().trim().max(140).default('Highlight'),
        hook: z.string().trim().max(260).default(''),
        startSec: z.coerce.number().finite().min(0),
        endSec: z.coerce.number().finite().min(1),
        transition: z.enum(['cut', 'fade']).default('fade'),
      })
    )
    .min(1, 'Include at least 1 moment segment in the timeline.')
    .max(12),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']).default('9:16'),
  framingMode: z.enum(['fit_blur', 'smart_crop']).default('fit_blur'),
  subtitleStyle: z.enum(['clean', 'bold', 'gaming', 'minimal', 'highlighted']).default('bold'),
  burnSubtitles: z.boolean().default(true),
  hookTitleBanner: z.string().trim().max(80).optional().default(''),
  colorGrade: z.enum(['none', 'vibrant', 'cinematic', 'crisp']).default('vibrant'),
  audioNormalize: z.boolean().default(true),
});

const SUBTITLE_STYLES: Record<SubtitleStylePreset, string> = {
  clean: 'FontName=DejaVu Sans,FontSize=15,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Alignment=2,MarginV=120',
  bold: 'FontName=DejaVu Sans,FontSize=18,PrimaryColour=&H0000FFFF,OutlineColour=&H00000000,Outline=3,Bold=1,Alignment=2,MarginV=135',
  gaming: 'FontName=DejaVu Sans,FontSize=18,PrimaryColour=&H00FFF0A8,OutlineColour=&H00120A1E,Outline=4,Bold=1,Alignment=2,MarginV=145',
  minimal: 'FontName=DejaVu Sans,FontSize=13,PrimaryColour=&H00E2E8F0,Outline=1,Alignment=2,MarginV=95',
  highlighted: 'FontName=DejaVu Sans,FontSize=18,PrimaryColour=&H00F8BD38,Outline=3,Bold=1,Alignment=2,MarginV=140',
};

function getFfmpegBin(): string {
  return ENV.FFMPEG_PATH || 'ffmpeg';
}

function getTargetDimensions(aspectRatio: '9:16' | '1:1' | '16:9'): { w: number; h: number } {
  if (aspectRatio === '16:9') return { w: 1280, h: 720 };
  if (aspectRatio === '1:1') return { w: 1080, h: 1080 };
  return { w: 1080, h: 1920 };
}

function colorGradeFilter(grade: TimelineColorGrade): string | null {
  if (grade === 'vibrant') return 'eq=saturation=1.18:contrast=1.06:brightness=0.01';
  if (grade === 'cinematic') return 'eq=contrast=1.12:saturation=0.92:brightness=-0.02';
  if (grade === 'crisp') return 'eq=contrast=1.08:saturation=1.05,unsharp=3:3:0.5:3:3:0.0';
  return null;
}

function sanitizeOverlayText(raw: string): string {
  return raw
    .trim()
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '')
    .replace(/'/g, '')
    .replace(/:/g, ' ')
    .replace(/%/g, ' pct')
    .slice(0, 68);
}

export function buildDefaultTimelinePlan(params: {
  moments: Array<{ id: string; title: string; hook: string; startSec: number; endSec: number; durationSec: number; viralScore: number }>;
  aspectRatio: '9:16' | '1:1' | '16:9';
  videoDurationSec: number;
}): TimelineEditPlan {
  // Select top-scoring moments up to ~90s total, then arrange chronologically for natural pacing
  const sortedByScore = [...params.moments].sort((a, b) => b.viralScore - a.viralScore);
  const picked: typeof sortedByScore = [];
  let accum = 0;
  for (const m of sortedByScore) {
    const dur = Math.max(2, Math.min(params.videoDurationSec, m.endSec - m.startSec));
    if (picked.length >= 4) break;
    if (picked.length > 0 && accum + dur > 95) continue;
    picked.push(m);
    accum += dur;
  }
  if (picked.length === 0 && params.moments[0]) {
    picked.push(params.moments[0]);
  }
  picked.sort((a, b) => a.startSec - b.startSec);

  const segments: TimelineSegment[] = picked.map((m, i) => {
    const startSec = Number(Math.max(0, m.startSec).toFixed(1));
    const endSec = Number(Math.min(params.videoDurationSec, Math.max(startSec + 2, m.endSec)).toFixed(1));
    return {
      id: newId('tseg'),
      momentId: m.id,
      title: m.title,
      hook: m.hook,
      startSec,
      endSec,
      durationSec: Number((endSec - startSec).toFixed(1)),
      transition: i === 0 ? 'cut' : 'fade',
    };
  });

  const bestHook = sortedByScore[0]?.hook || '';
  return {
    segments,
    aspectRatio: params.aspectRatio,
    framingMode: 'fit_blur',
    subtitleStyle: 'bold',
    burnSubtitles: true,
    hookTitleBanner: bestHook.slice(0, 56),
    colorGrade: 'vibrant',
    audioNormalize: true,
    totalDurationSec: Number(segments.reduce((s, x) => s + x.durationSec, 0).toFixed(1)),
    updatedAt: new Date().toISOString(),
  };
}

export async function renderTimelineVideoWithFfmpeg(params: {
  exportId: string;
  inputVideoPath: string;
  plan: TimelineEditPlan;
  transcriptSegments: TranscriptSegment[];
  hasAudio: boolean;
  preset?: string;
}): Promise<EditedTimelineVideo> {
  if (!fs.existsSync(params.inputVideoPath)) {
    throw new Error('Source video file is missing from server storage.');
  }
  if (!params.plan.segments.length) {
    throw new Error('Timeline has no segments to render.');
  }

  const { w: targetW, h: targetH } = getTargetDimensions(params.plan.aspectRatio);
  const useBlurPad = params.plan.framingMode === 'fit_blur' && params.plan.aspectRatio !== '16:9';
  const grade = colorGradeFilter(params.plan.colorGrade);
  const encPreset = params.preset || process.env.FFMPEG_PRESET || 'veryfast';

  const tempPaths: string[] = [];
  const segFiles: string[] = [];
  const combinedSubs: TranscriptSegment[] = [];
  let cursor = 0;

  try {
    // 1. Render each timeline segment to a normalized intermediate MP4
    for (let i = 0; i < params.plan.segments.length; i++) {
      const seg = params.plan.segments[i];
      const dur = Math.max(1.5, Number((seg.endSec - seg.startSec).toFixed(2)));
      const segPath = path.join(TEMP_DIR, `${params.exportId}_seg${i}.mp4`);
      tempPaths.push(segPath);

      const postFilters: string[] = ['fps=30', 'setsar=1'];
      if (grade) postFilters.push(grade);

      // Smooth dip-to-black fade transition when requested
      if (seg.transition === 'fade' && dur >= 2) {
        const fadeDur = Math.min(0.35, dur / 6);
        postFilters.push(`fade=t=in:st=0:d=${fadeDur.toFixed(2)}`);
      }
      if (i === params.plan.segments.length - 1 && dur >= 2.5) {
        const outDur = Math.min(0.4, dur / 6);
        postFilters.push(`fade=t=out:st=${Math.max(0, dur - outDur).toFixed(2)}:d=${outDur.toFixed(2)}`);
      }
      postFilters.push('format=yuv420p');

      // Blur at 1/4 resolution then upscale: visually identical smooth blur, ~12x faster & low RAM
      const blurW = Math.max(160, Math.round(targetW / 4 / 2) * 2);
      const blurH = Math.max(160, Math.round(targetH / 4 / 2) * 2);
      const vFilter = useBlurPad
        ? `[0:v]split=2[bg][fg];` +
          `[bg]scale=${blurW}:${blurH}:force_original_aspect_ratio=increase,crop=${blurW}:${blurH},boxblur=8:2,scale=${targetW}:${targetH}[bgb];` +
          `[fg]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease[fgb];` +
          `[bgb][fgb]overlay=(W-w)/2:(H-h)/2,${postFilters.join(',')}[vout]`
        : `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},${postFilters.join(',')}[vout]`;

      const args: string[] = [
        '-y',
        '-ss',
        String(seg.startSec),
        '-t',
        String(dur),
        '-i',
        params.inputVideoPath,
        '-filter_complex',
        vFilter,
        '-map',
        '[vout]',
      ];

      if (params.hasAudio) {
        const aFilters: string[] = ['aresample=48000'];
        if (params.plan.audioNormalize) {
          aFilters.push('afade=t=in:st=0:d=0.15');
          aFilters.push(`afade=t=out:st=${Math.max(0, dur - 0.2).toFixed(2)}:d=0.2`);
        }
        args.push('-map', '0:a:0?', '-af', aFilters.join(','), '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '128k');
      } else {
        args.push('-an');
      }

      args.push(
        '-c:v',
        'libx264',
        '-preset',
        encPreset,
        '-crf',
        '23',
        '-movflags',
        '+faststart',
        segPath
      );

      await execFileAsync(getFfmpegBin(), args, { timeout: 180000, maxBuffer: 12 * 1024 * 1024 });
      if (!fs.existsSync(segPath) || fs.statSync(segPath).size <= 0) {
        throw new Error(`Failed to render timeline segment #${i + 1}.`);
      }
      segFiles.push(segPath);

      // Map source transcript lines into cumulative final timeline timestamps
      const localSubs = params.transcriptSegments
        .filter((ts) => ts.end > seg.startSec && ts.start < seg.endSec)
        .map((ts) => ({
          start: Number((cursor + Math.max(0, ts.start - seg.startSec)).toFixed(2)),
          end: Number((cursor + Math.min(dur, ts.end - seg.startSec)).toFixed(2)),
          text: ts.text.trim(),
        }))
        .filter((ts) => ts.end > ts.start && ts.text);
      combinedSubs.push(...localSubs);
      cursor += dur;
    }

    // 2. Concatenate normalized segments cleanly via concat demuxer
    const concatListPath = path.join(TEMP_DIR, `${params.exportId}_concat.txt`);
    const stitchedPath = path.join(TEMP_DIR, `${params.exportId}_stitched.mp4`);
    tempPaths.push(concatListPath, stitchedPath);
    const listContent = segFiles
      .map((f) => `file '${f.replace(/'/g, "'\\''")}'`)
      .join('\n');
    fs.writeFileSync(concatListPath, listContent, 'utf8');

    await execFileAsync(
      getFfmpegBin(),
      ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', stitchedPath],
      { timeout: 120000, maxBuffer: 8 * 1024 * 1024 }
    );

    // 3. Write combined SRT/VTT files for the full edited timeline
    let srtUrl: string | undefined;
    let vttUrl: string | undefined;
    let srtPath: string | undefined;
    if (combinedSubs.length > 0) {
      const subs = writeSubtitleFiles(params.exportId, combinedSubs);
      srtUrl = subs.srtUrl;
      vttUrl = subs.vttUrl;
      srtPath = subs.srtPath;
    }

    // 4. Apply global burned captions + opening hook banner via libass (compatible with ffmpeg-static!)
    const filename = `${params.exportId}_edited_${params.plan.aspectRatio.replace(':', 'x')}.mp4`;
    const outputPath = path.join(EXPORTS_DIR, filename);

    const finalVideoFilters: string[] = [];
    if (params.plan.burnSubtitles && srtPath && fs.existsSync(srtPath)) {
      const safeSrtTmp = path.join(os.tmpdir(), `${params.exportId}_subs.srt`);
      fs.copyFileSync(srtPath, safeSrtTmp);
      tempPaths.push(safeSrtTmp);
      const escaped = safeSrtTmp.replace(/\\/g, '/').replace(/:/g, '\\:');
      finalVideoFilters.push(`subtitles='${escaped}':force_style='${SUBTITLE_STYLES[params.plan.subtitleStyle]}'`);
    }
    const cleanBanner = sanitizeOverlayText(params.plan.hookTitleBanner || '');
    if (cleanBanner) {
      const bannerAssPath = path.join(os.tmpdir(), `${params.exportId}_banner.ass`);
      tempPaths.push(bannerAssPath);
      const assSafe = cleanBanner.replace(/[{}\\]/g, '');
      const assContent = [
        '[Script Info]',
        'ScriptType: v4.00+',
        `PlayResX: ${targetW}`,
        `PlayResY: ${targetH}`,
        '',
        '[V4+ Styles]',
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
        `Style: Banner,DejaVu Sans,${params.plan.aspectRatio === '16:9' ? 32 : 40},&H00FFFFFF,&H00FFFFFF,&H0009090B,&HBB09090B,1,0,0,0,100,100,0,0,3,16,0,8,48,48,${params.plan.aspectRatio === '16:9' ? 42 : 110},1`,
        '',
        '[Events]',
        'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
        `Dialogue: 0,0:00:00.00,0:00:04.20,Banner,,0,0,0,,${assSafe}`,
        '',
      ].join('\n');
      fs.writeFileSync(bannerAssPath, assContent, 'utf8');
      const escapedBanner = bannerAssPath.replace(/\\/g, '/').replace(/:/g, '\\:');
      finalVideoFilters.push(`subtitles='${escapedBanner}'`);
    }

    if (finalVideoFilters.length > 0) {
      const finalArgs: string[] = [
        '-y',
        '-i',
        stitchedPath,
        '-vf',
        finalVideoFilters.join(','),
        '-c:v',
        'libx264',
        '-preset',
        encPreset,
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        ...(params.hasAudio ? ['-c:a', 'copy'] : ['-an']),
        '-movflags',
        '+faststart',
        outputPath,
      ];
      await execFileAsync(getFfmpegBin(), finalArgs, { timeout: 180000, maxBuffer: 12 * 1024 * 1024 });
    } else {
      fs.copyFileSync(stitchedPath, outputPath);
    }

    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size <= 0) {
      throw new Error('FFmpeg did not produce a valid non-empty edited MP4.');
    }

    const stat = fs.statSync(outputPath);
    const probed = await probeVideoFile(outputPath).catch(() => null);

    return {
      exportId: params.exportId,
      fileUrl: `/api/files/exports/${filename}`,
      downloadUrl: `/api/files/exports/${filename}?download=1`,
      srtUrl,
      vttUrl,
      aspectRatio: params.plan.aspectRatio,
      framingMode: params.plan.framingMode,
      width: probed?.width || targetW,
      height: probed?.height || targetH,
      durationSec: Number((probed?.durationSec || cursor).toFixed(1)),
      fileSizeBytes: stat.size,
      segmentCount: params.plan.segments.length,
      createdAt: new Date().toISOString(),
    };
  } finally {
    for (const f of tempPaths) {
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
