import crypto from 'crypto';

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function getKlingConfig() {
  return {
    apiKey: (process.env.KLING_API_KEY || '').trim(),
    accessKey: (process.env.KLING_ACCESS_KEY || '').trim(),
    secretKey: (process.env.KLING_SECRET_KEY || '').trim(),
    baseUrl: (process.env.KLING_API_BASE_URL || 'https://api.klingai.com').trim().replace(/\/+$/, ''),
    model: (process.env.KLING_MODEL || 'kling-v1-6').trim(),
  };
}

export function isKlingConfigured(): boolean {
  const cfg = getKlingConfig();
  return Boolean(cfg.apiKey || (cfg.accessKey && cfg.secretKey));
}

function buildKlingBearerToken(): string {
  const cfg = getKlingConfig();
  if (cfg.apiKey) return cfg.apiKey;
  if (!cfg.accessKey || !cfg.secretKey) {
    throw new Error(
      'KLING_ACCESS_KEY & KLING_SECRET_KEY (or KLING_API_KEY) are not set in server environment (Settings > Secrets).'
    );
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: cfg.accessKey,
      exp: nowSec + 1800,
      nbf: nowSec - 5,
    })
  );
  const signature = crypto
    .createHmac('sha256', cfg.secretKey)
    .update(`${header}.${payload}`)
    .digest();
  return `${header}.${payload}.${base64Url(signature)}`;
}

export async function testKlingConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  if (!isKlingConfigured()) {
    return {
      ok: false,
      message:
        'KLING_ACCESS_KEY / KLING_SECRET_KEY (or KLING_API_KEY) is not set. Add it in Settings > Secrets (or .env) to enable backup cinematic image-to-video.',
    };
  }
  try {
    const cfg = getKlingConfig();
    const token = buildKlingBearerToken();
    const res = await fetch(`${cfg.baseUrl}/v1/videos/image2video?pageNum=1&pageSize=1`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message: `Kling AI rejected credentials (HTTP ${res.status}). Check your keys in Settings > Secrets.`,
      };
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        message: `Kling AI returned HTTP ${res.status}: ${errText.slice(0, 160)}`,
      };
    }
    const body = (await res.json().catch(() => null)) as { code?: number; message?: string } | null;
    if (body && typeof body.code === 'number' && body.code !== 0) {
      return {
        ok: false,
        message: `Kling AI error (code ${body.code}): ${body.message || 'request rejected'}.`,
      };
    }
    return {
      ok: true,
      message: `Connected — Kling AI (${cfg.model}) is ready for backup image-to-video generation.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot reach Kling AI API: ${err instanceof Error ? err.message : 'network error'}.`,
    };
  }
}

export async function startKlingImageToVideo(params: {
  image: string;
  prompt: string;
  durationSec?: 5 | 10;
  aspectRatio?: '9:16' | '16:9';
}): Promise<{ taskId: string; status: string; model: string }> {
  const cfg = getKlingConfig();
  const token = buildKlingBearerToken();

  // Kling expects either an https/http URL or raw base64 without data:... prefix
  const rawImg = params.image.trim();
  const isDataUri = /^data:image\/[a-z0-9+.-]+;base64,/i.test(rawImg);
  const isHttpUrl = /^https?:\/\//i.test(rawImg);
  if (!isDataUri && !isHttpUrl) {
    throw new Error('Kling AI requires a valid https:// image URL or base64 image data URL.');
  }
  const normalizedImage = isDataUri
    ? rawImg.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '')
    : rawImg;

  const res = await fetch(`${cfg.baseUrl}/v1/videos/image2video`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model_name: cfg.model,
      image: normalizedImage,
      prompt: params.prompt.trim().slice(0, 1000) || 'Subtle cinematic camera motion, smooth lighting',
      duration: String(params.durationSec === 10 ? 10 : 5),
      mode: 'std',
      aspect_ratio: params.aspectRatio === '16:9' ? '16:9' : '9:16',
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Kling AI video creation failed (HTTP ${res.status}): ${errText.slice(0, 220)}`);
  }

  const json = (await res.json()) as {
    code?: number;
    data?: { task_id?: string; task_status?: string };
    message?: string;
  };
  if (typeof json.code === 'number' && json.code !== 0) {
    throw new Error(`Kling AI error (code ${json.code}): ${json.message || 'video creation rejected'}`);
  }
  const taskId = json.data?.task_id;
  if (!taskId) {
    throw new Error(json.message || 'Kling AI did not return a task ID.');
  }
  return {
    taskId,
    status: json.data?.task_status || 'submitted',
    model: cfg.model,
  };
}

export async function getKlingTaskStatus(taskId: string): Promise<{
  taskId: string;
  status: string;
  videoUrl: string | null;
  errorMessage: string | null;
}> {
  const safeId = taskId.trim();
  if (!/^[a-zA-Z0-9_-]{4,120}$/.test(safeId)) {
    throw new Error('Invalid Kling task ID format.');
  }
  const cfg = getKlingConfig();
  const token = buildKlingBearerToken();

  const res = await fetch(`${cfg.baseUrl}/v1/videos/image2video/${encodeURIComponent(safeId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Kling status check failed (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }

  const json = (await res.json()) as {
    code?: number;
    message?: string;
    data?: {
      task_id?: string;
      task_status?: string;
      task_status_msg?: string;
      task_result?: { videos?: Array<{ url?: string }> };
    };
  };
  if (typeof json.code === 'number' && json.code !== 0) {
    throw new Error(`Kling AI status error (code ${json.code}): ${json.message || 'unknown error'}`);
  }
  const status = json.data?.task_status || 'processing';
  const videoUrl = json.data?.task_result?.videos?.[0]?.url || null;
  return {
    taskId: safeId,
    status,
    videoUrl,
    errorMessage: status === 'failed' ? json.data?.task_status_msg || 'Generation failed.' : null,
  };
}
