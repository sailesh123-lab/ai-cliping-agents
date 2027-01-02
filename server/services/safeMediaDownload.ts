import dns from 'dns/promises';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { ENV, UPLOADS_DIR } from '../config/env.ts';
import { newId } from '../config/store.ts';
import { probeVideoFile } from './ffmpeg.ts';
import { isValidYouTubeUrl } from './youtube.ts';

const ALLOWED_VIDEO_MIMES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'video/x-msvideo',
  'application/octet-stream',
];

function isPrivateIpAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (family === 6) {
    const norm = ip.toLowerCase();
    if (norm === '::1' || norm === '::' || norm.startsWith('fc') || norm.startsWith('fd')) return true;
    if (norm.startsWith('fe80') || norm.startsWith('::ffff:127.') || norm.startsWith('::ffff:10.')) return true;
    if (norm.startsWith('::ffff:169.254.') || norm.startsWith('::ffff:192.168.')) return true;
    return false;
  }
  return true;
}

function isRestrictedPlatformUrl(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (isValidYouTubeUrl(url.toString())) {
    return 'YouTube watch/channel URLs cannot be downloaded directly due to platform terms. For your own video, export it from YouTube Studio → Content → Download and upload the MP4, or paste a direct .mp4/.mov/.webm/.mkv/.avi link.';
  }
  if (host.includes('tiktok.com') || host.includes('instagram.com') || host.includes('netflix.com') || host.includes('vimeo.com')) {
    return 'This video platform URL is not directly downloadable due to access restrictions. Please upload an authorized MP4/MOV file instead.';
  }
  return null;
}

async function assertPublicSafeUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid direct https:// MP4 video URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// direct video URLs are allowed.');
  }
  const platformMsg = isRestrictedPlatformUrl(parsed);
  if (platformMsg) {
    throw new Error(platformMsg);
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or local network URLs are blocked for security.');
  }
  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      throw new Error('Private or loopback IP addresses are blocked for security.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true }).catch(() => []);
  if (records.length === 0) {
    throw new Error('Could not resolve video host domain.');
  }
  for (const rec of records) {
    if (isPrivateIpAddress(rec.address)) {
      throw new Error('Target URL resolves to a private/internal network address and was blocked.');
    }
  }
  return parsed;
}

export interface DownloadedMediaResult {
  storedFilename: string;
  fullPath: string;
  displayFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
}

export async function downloadDirectPublicVideoUrl(rawUrl: string): Promise<DownloadedMediaResult> {
  const maxBytes = Math.max(50, Math.min(512, ENV.MAX_UPLOAD_MB || 256)) * 1024 * 1024;
  let currentUrl = await assertPublicSafeUrl(rawUrl);
  let res: Response | null = null;

  // Manually follow up to 3 redirects and re-validate every hop against SSRF rules
  for (let hop = 0; hop <= 3; hop++) {
    res = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': 'AIClipStudio-MediaVerifier/1.0' },
      signal: AbortSignal.timeout(45000),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Video URL returned an invalid redirect.');
      const nextUrl = new URL(loc, currentUrl).toString();
      currentUrl = await assertPublicSafeUrl(nextUrl);
      continue;
    }
    break;
  }

  if (!res || !res.ok || !res.body) {
    throw new Error(`Could not download direct video URL (HTTP ${res?.status ?? 'error'}). Ensure the link is publicly accessible.`);
  }

  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const pathLower = currentUrl.pathname.toLowerCase();
  const hasVideoExt = ['.mp4', '.mov', '.webm', '.mkv', '.avi'].some((ext) => pathLower.endsWith(ext));
  if (contentType && !ALLOWED_VIDEO_MIMES.some((m) => contentType.startsWith(m.split(';')[0])) && !hasVideoExt) {
    throw new Error(`URL returned "${contentType}" instead of a direct video file (MP4/MOV/WebM/MKV/AVI).`);
  }

  const contentLen = Number(res.headers.get('content-length') || 0);
  if (contentLen > maxBytes) {
    throw new Error(`Video exceeds the maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }

  const ext = pathLower.endsWith('.mov')
    ? '.mov'
    : pathLower.endsWith('.webm')
    ? '.webm'
    : pathLower.endsWith('.mkv')
    ? '.mkv'
    : pathLower.endsWith('.avi')
    ? '.avi'
    : '.mp4';
  const storedFilename = `${newId('urlvid')}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, storedFilename);
  const displayFilename = path.basename(currentUrl.pathname) || `remote_video${ext}`;

  let bytesRead = 0;
  const nodeReadable = Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream);
  const byteGuard = new (await import('stream')).Transform({
    transform(chunk, _enc, cb) {
      bytesRead += chunk.length;
      if (bytesRead > maxBytes) {
        cb(new Error(`Downloaded file exceeded ${Math.round(maxBytes / (1024 * 1024))} MB limit.`));
        return;
      }
      cb(null, chunk);
    },
  });

  try {
    await pipeline(nodeReadable, byteGuard, fs.createWriteStream(fullPath));
    const probed = await probeVideoFile(fullPath);
    if (!probed || probed.durationSec <= 0) {
      throw new Error('Downloaded file is not a valid playable video.');
    }
    return {
      storedFilename,
      fullPath,
      displayFilename: displayFilename.slice(0, 120),
      mimeType: contentType.startsWith('video/') ? contentType : 'video/mp4',
      fileSizeBytes: bytesRead,
      durationSec: probed.durationSec,
      width: probed.width,
      height: probed.height,
      fps: probed.fps,
      hasAudio: probed.hasAudio,
    };
  } catch (err) {
    if (fs.existsSync(fullPath)) {
      try {
        fs.unlinkSync(fullPath);
      } catch {
        // ignore cleanup error
      }
    }
    throw err;
  }
}
