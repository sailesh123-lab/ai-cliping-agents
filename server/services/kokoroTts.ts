export function getKokoroConfig() {
  return {
    kokoroUrl: (process.env.KOKORO_TTS_URL || '').trim().replace(/\/+$/, ''),
    ttsAiApiKey: (process.env.TTS_AI_API_KEY || '').trim(),
    ttsAiEndpoint: (process.env.TTS_AI_ENDPOINT || 'https://api.tts.ai/v1/audio/speech').trim(),
    defaultVoice: (process.env.KOKORO_DEFAULT_VOICE || 'af_heart').trim(),
  };
}

export function isKokoroOrTtsAiConfigured(): boolean {
  const cfg = getKokoroConfig();
  return Boolean(cfg.kokoroUrl || cfg.ttsAiApiKey);
}

const VOICE_MAP: Record<string, string> = {
  Puck: 'am_adam',
  Charon: 'bm_george',
  Kore: 'af_heart',
  Fenrir: 'am_michael',
  Aoede: 'af_bella',
  Zephyr: 'af_sky',
  Orbit: 'bm_lewis',
  Leda: 'bf_emma',
  Orus: 'am_fenrir',
};

export function mapToKokoroVoice(storyVoice: string, language?: string): string {
  const mapped = VOICE_MAP[storyVoice];
  if (mapped) return mapped;
  if (language === 'hindi' || language === 'hinglish') {
    return 'hf_alpha';
  }
  return getKokoroConfig().defaultVoice || 'af_heart';
}

export async function testKokoroTtsConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const cfg = getKokoroConfig();
  if (!cfg.kokoroUrl && !cfg.ttsAiApiKey) {
    return {
      ok: false,
      message:
        'KOKORO_TTS_URL or TTS_AI_API_KEY is not set. Add either in Settings > Secrets (or .env) — Gemini TTS stays active as fallback.',
    };
  }

  try {
    if (cfg.kokoroUrl) {
      const healthUrl = cfg.kokoroUrl.replace(/\/v1\/audio\/speech$/i, '') + '/v1/audio/voices';
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        return {
          ok: true,
          message: `Connected to Kokoro TTS server at ${cfg.kokoroUrl}.`,
        };
      }
      if (res.status >= 500) {
        return {
          ok: false,
          message: `Kokoro endpoint returned server error HTTP ${res.status} at ${cfg.kokoroUrl}.`,
        };
      }
      return {
        ok: true,
        message: `Kokoro endpoint responded HTTP ${res.status} (server reachable at ${cfg.kokoroUrl}).`,
      };
    }

    const res = await fetch(cfg.ttsAiEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.ttsAiApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'kokoro',
        voice: cfg.defaultVoice,
        input: 'Voice check',
        response_format: 'mp3',
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        message: `TTS.ai returned HTTP ${res.status}: ${errText.slice(0, 160)}`,
      };
    }
    return {
      ok: true,
      message: `Connected — TTS.ai / Kokoro synthesized audio successfully.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot reach Kokoro / TTS.ai endpoint: ${err instanceof Error ? err.message : 'offline'}.`,
    };
  }
}

export async function synthesizeWithKokoroOrTtsAi(params: {
  text: string;
  voice: string;
  language?: string;
  speed?: number;
}): Promise<{ buffer: Buffer; mimeType: 'audio/wav' | 'audio/mpeg'; voiceUsed: string }> {
  const cfg = getKokoroConfig();
  const cleanText = params.text.trim().slice(0, 1200);
  if (!cleanText) {
    throw new Error('Narration text is empty.');
  }

  const kokoroVoice = mapToKokoroVoice(params.voice, params.language);

  let endpoint = '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let modelName = 'kokoro';

  if (cfg.kokoroUrl) {
    endpoint = /\/audio\/speech$/i.test(cfg.kokoroUrl)
      ? cfg.kokoroUrl
      : `${cfg.kokoroUrl}/v1/audio/speech`;
    if (cfg.ttsAiApiKey) {
      headers.Authorization = `Bearer ${cfg.ttsAiApiKey}`;
    }
  } else if (cfg.ttsAiApiKey) {
    endpoint = cfg.ttsAiEndpoint;
    headers.Authorization = `Bearer ${cfg.ttsAiApiKey}`;
    modelName = 'kokoro';
  } else {
    throw new Error('KOKORO_TTS_URL or TTS_AI_API_KEY is not configured.');
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: modelName,
      voice: kokoroVoice,
      input: cleanText,
      response_format: 'mp3',
      speed: params.speed ?? 1.0,
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Kokoro/TTS.ai HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json') || ct.includes('text/html') || ct.includes('text/plain')) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Kokoro/TTS.ai returned unexpected ${ct} instead of audio: ${errText.slice(0, 140)}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 256) {
    throw new Error('Kokoro/TTS.ai returned empty audio data.');
  }
  const mimeType: 'audio/wav' | 'audio/mpeg' = ct.includes('wav') ? 'audio/wav' : 'audio/mpeg';
  return { buffer, mimeType, voiceUsed: kokoroVoice };
}
