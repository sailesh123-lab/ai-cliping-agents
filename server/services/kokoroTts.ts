import type { StoryVoiceStyle } from '../../src/types.ts';

const KOKORO_HF_SPACE_BASE = 'https://remsky-kokoro-tts-zero.hf.space';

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

export function isKokoroVoiceId(voice: string): boolean {
  return voice.startsWith('kokoro:');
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
  Callirrhoe: 'af_nicole',
  Autonoe: 'af_sarah',
  Enceladus: 'bm_fable',
  Iapetus: 'am_echo',
  Umbriel: 'am_liam',
  Algieba: 'bm_daniel',
  Despina: 'bf_alice',
  Erinome: 'bf_isabella',
  Algenib: 'am_onyx',
  Rasalgethi: 'bm_lewis',
  Laomedeia: 'af_nova',
  Achernar: 'af_alloy',
  Alnilam: 'am_eric',
  Schedar: 'am_puck',
  Gacrux: 'bf_lily',
  Pulcherrima: 'af_jessica',
  Achird: 'am_santa',
  Zubenelgenubi: 'am_adam',
  Vindemiatrix: 'af_river',
  Sadachbia: 'am_michael',
  Sadaltager: 'bm_george',
  Sulafat: 'af_kore',
};

const VALID_KOKORO_VOICES = new Set([
  'af_heart',
  'af_bella',
  'af_sarah',
  'af_nicole',
  'af_sky',
  'af_nova',
  'af_alloy',
  'af_aoede',
  'af_jessica',
  'af_kore',
  'af_river',
  'am_adam',
  'am_echo',
  'am_eric',
  'am_fenrir',
  'am_liam',
  'am_michael',
  'am_onyx',
  'am_puck',
  'am_santa',
  'bf_alice',
  'bf_emma',
  'bf_isabella',
  'bf_lily',
  'bm_daniel',
  'bm_fable',
  'bm_george',
  'bm_lewis',
]);

export function mapToKokoroVoice(storyVoice: string, language?: string): string {
  if (storyVoice.startsWith('kokoro:')) {
    const raw = storyVoice.slice('kokoro:'.length).trim();
    if (VALID_KOKORO_VOICES.has(raw)) return raw;
  }
  if (VALID_KOKORO_VOICES.has(storyVoice)) return storyVoice;
  const mapped = VOICE_MAP[storyVoice];
  if (mapped) return mapped;
  if (language === 'hindi' || language === 'hinglish') {
    return 'hf_alpha';
  }
  return getKokoroConfig().defaultVoice || 'af_heart';
}

export function getKokoroSpeedForStyle(voiceStyle?: StoryVoiceStyle): number {
  switch (voiceStyle) {
    case 'hype_gamer':
      return 1.12;
    case 'energetic':
    case 'funny':
      return 1.06;
    case 'news_anchor':
      return 1.04;
    case 'dramatic':
      return 0.94;
    case 'suspense':
    case 'whisper_mystery':
    case 'calm':
      return 0.90;
    default:
      return 1.0;
  }
}

export async function testKokoroTtsConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const cfg = getKokoroConfig();
  try {
    if (cfg.kokoroUrl) {
      const healthUrl = cfg.kokoroUrl.replace(/\/v1\/audio\/speech$/i, '') + '/v1/audio/voices';
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        return {
          ok: true,
          message: `Connected to self-hosted Kokoro-82M server at ${cfg.kokoroUrl}.`,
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

    if (cfg.ttsAiApiKey) {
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
    }

    // No paid key or self-hosted server required: probe free public Kokoro-82M Space
    const probe = await fetch(`${KOKORO_HF_SPACE_BASE}/gradio_api/info`, {
      signal: AbortSignal.timeout(7000),
    });
    if (probe.ok) {
      return {
        ok: true,
        message: 'Kokoro-82M (hexgrad/kokoro) is ready via free public Space — no API key needed!',
      };
    }
    return {
      ok: false,
      message: `Free Kokoro-82M Space returned HTTP ${probe.status}. You can still use Free Neural voices or set KOKORO_TTS_URL.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot reach Kokoro endpoint: ${err instanceof Error ? err.message : 'offline'}.`,
    };
  }
}

/**
 * Generates real hexgrad/Kokoro-82M WAV audio via the free public Gradio Space
 * (zero local RAM overhead on Render free tier, zero API keys required).
 */
export async function synthesizeWithKokoroFreeSpace(params: {
  text: string;
  voice: string;
  voiceStyle?: StoryVoiceStyle;
  language?: string;
  speed?: number;
}): Promise<{ buffer: Buffer; mimeType: 'audio/wav'; voiceUsed: string }> {
  const cleanText = params.text.replace(/\s+/g, ' ').trim().slice(0, 600);
  if (!cleanText) {
    throw new Error('Narration text is empty.');
  }

  const rawVoice = mapToKokoroVoice(params.voice, params.language);
  const spaceVoice = VALID_KOKORO_VOICES.has(rawVoice) ? rawVoice : 'af_heart';
  const speed = Math.max(0.7, Math.min(1.4, params.speed ?? getKokoroSpeedForStyle(params.voiceStyle)));

  const startRes = await fetch(`${KOKORO_HF_SPACE_BASE}/gradio_api/call/generate_speech_from_ui`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: [cleanText, [spaceVoice], speed] }),
    signal: AbortSignal.timeout(12000),
  });
  if (!startRes.ok) {
    throw new Error(`Kokoro-82M Space returned HTTP ${startRes.status}.`);
  }
  const startJson = (await startRes.json()) as { event_id?: string };
  if (!startJson.event_id) {
    throw new Error('Kokoro-82M Space returned no event ID.');
  }

  const sseRes = await fetch(
    `${KOKORO_HF_SPACE_BASE}/gradio_api/call/generate_speech_from_ui/${encodeURIComponent(startJson.event_id)}`,
    { signal: AbortSignal.timeout(24000) }
  );
  if (!sseRes.ok) {
    throw new Error(`Kokoro-82M SSE returned HTTP ${sseRes.status}.`);
  }
  const sseText = await sseRes.text();
  if (/event:\s*error/i.test(sseText)) {
    throw new Error('Kokoro-82M Space reported a synthesis error.');
  }

  const dataLine = sseText
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .pop();
  if (!dataLine) {
    throw new Error('Kokoro-82M Space returned no audio event.');
  }

  const payload = JSON.parse(dataLine.slice(5).trim()) as Array<{ url?: string; path?: string }>;
  const audioMeta = Array.isArray(payload) ? payload[0] : undefined;
  const audioUrl =
    audioMeta?.url && audioMeta.url.startsWith(`${KOKORO_HF_SPACE_BASE}/`)
      ? audioMeta.url
      : audioMeta?.path
      ? `${KOKORO_HF_SPACE_BASE}/gradio_api/file=${audioMeta.path}`
      : '';

  if (!audioUrl || !audioUrl.startsWith(`${KOKORO_HF_SPACE_BASE}/`)) {
    throw new Error('Kokoro-82M Space returned an invalid audio URL.');
  }

  const wavRes = await fetch(audioUrl, { signal: AbortSignal.timeout(15000) });
  if (!wavRes.ok) {
    throw new Error(`Failed to download Kokoro-82M WAV (HTTP ${wavRes.status}).`);
  }
  const buffer = Buffer.from(await wavRes.arrayBuffer());
  if (buffer.length < 512) {
    throw new Error('Kokoro-82M Space returned empty WAV audio.');
  }
  return { buffer, mimeType: 'audio/wav', voiceUsed: spaceVoice };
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
