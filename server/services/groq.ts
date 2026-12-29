const DEFAULT_GROQ_FALLBACKS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'gemma2-9b-it',
  'mixtral-8x7b-32768',
  'llama3-70b-8192',
];

const NON_CHAT_GROQ_RE = /(whisper|guard|tts|playai|orpheus|embed|distil-whisper)/i;

let cachedApiKeyFingerprint = '';
let cachedWorkingModel: string | null = null;
const deniedModels = new Set<string>();

function syncCacheForKey(apiKey: string) {
  const fp = `${apiKey.slice(0, 6)}:${apiKey.slice(-4)}:${apiKey.length}`;
  if (fp !== cachedApiKeyFingerprint) {
    cachedApiKeyFingerprint = fp;
    cachedWorkingModel = null;
    deniedModels.clear();
  }
}

export function getGroqConfig() {
  return {
    apiKey: (process.env.GROQ_API_KEY || '').trim(),
    model: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim(),
    whisperModel: (process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo').trim(),
  };
}

export function isGroqConfigured(): boolean {
  return Boolean(getGroqConfig().apiKey);
}

async function fetchGroqModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: Array<{ id?: string; active?: boolean }> };
    return (data.data ?? [])
      .filter((m) => m.active !== false && Boolean(m.id))
      .map((m) => String(m.id || '').trim())
      .filter((id) => id && !NON_CHAT_GROQ_RE.test(id));
  } catch {
    return [];
  }
}

function buildGroqCandidates(requestedModel: string | undefined, defaultModel: string): string[] {
  const ordered: string[] = [];
  const push = (m?: string | null) => {
    const clean = (m || '').trim();
    if (!clean || ordered.includes(clean)) return;
    ordered.push(clean);
  };
  push(requestedModel);
  push(cachedWorkingModel);
  push(defaultModel);
  for (const fallback of DEFAULT_GROQ_FALLBACKS) push(fallback);
  return ordered.filter((m) => !deniedModels.has(m) || m === requestedModel);
}

async function trySingleGroqChat(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxTokens: number;
  jsonMode: boolean;
  timeoutMs: number;
}): Promise<{ ok: true; text: string } | { ok: false; status: number; errText: string }> {
  const body: Record<string, unknown> = {
    model: params.model,
    messages: [
      { role: 'system', content: params.systemPrompt },
      { role: 'user', content: params.userPrompt },
    ],
    temperature: params.temperature,
    max_tokens: params.maxTokens,
  };
  if (params.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (params.jsonMode && res.status === 400 && /response_format|json/i.test(errText)) {
      return trySingleGroqChat({ ...params, jsonMode: false });
    }
    return { ok: false, status: res.status, errText };
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim() || '';
  if (!text) {
    return { ok: false, status: 502, errText: 'Groq returned an empty response.' };
  }
  return { ok: true, text };
}

export async function testGroqConnection(): Promise<{
  ok: boolean;
  message: string;
  availableModels?: string[];
  workingModel?: string;
}> {
  const { apiKey, model } = getGroqConfig();
  if (!apiKey) {
    return {
      ok: false,
      message:
        'GROQ_API_KEY is not set in server environment. Add it in AI Studio Settings > Secrets (or your local .env file).',
    };
  }
  syncCacheForKey(apiKey);
  try {
    const models = await fetchGroqModels(apiKey);
    const result = await callGroqChat({
      systemPrompt: 'Reply with a single word: OK',
      userPrompt: 'ping',
      maxTokens: 16,
      temperature: 0,
      timeoutMs: 12000,
    });
    const switchedNote =
      result.modelUsed !== model ? ` (auto-switched from ${model})` : '';
    return {
      ok: true,
      message: `Connected — ${result.modelUsed} is active on Groq${switchedNote}.`,
      availableModels: models,
      workingModel: result.modelUsed,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Groq check failed: ${err instanceof Error ? err.message : 'network error'}.`,
    };
  }
}

export async function callGroqChat(params: {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; modelUsed: string }> {
  const { apiKey, model: defaultModel } = getGroqConfig();
  if (!apiKey) {
    throw new Error(
      'GROQ_API_KEY is not configured in server environment (Settings > Secrets or .env).'
    );
  }
  syncCacheForKey(apiKey);

  const tried = new Set<string>();
  const errors: string[] = [];

  const runAttemptList = async (list: string[]) => {
    for (const candidate of list) {
      if (tried.has(candidate)) continue;
      tried.add(candidate);

      const attempt = await trySingleGroqChat({
        apiKey,
        model: candidate,
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        temperature: params.temperature ?? 0.35,
        maxTokens: params.maxTokens ?? 2048,
        jsonMode: Boolean(params.jsonMode),
        timeoutMs: params.timeoutMs ?? 25000,
      });

      if (attempt.ok) {
        cachedWorkingModel = candidate;
        return { text: attempt.text, modelUsed: candidate };
      }

      const shortErr = attempt.errText.replace(/\s+/g, ' ').slice(0, 180);
      errors.push(`${candidate} (${attempt.status}): ${shortErr}`);

      if (attempt.status === 401) {
        throw new Error(`Groq API rejected your API key (401): ${shortErr}`);
      }

      if (
        attempt.status === 403 ||
        attempt.status === 404 ||
        (attempt.status === 400 && /model|decommissioned|not found/i.test(attempt.errText))
      ) {
        deniedModels.add(candidate);
        continue;
      }

      if (attempt.status === 429 || attempt.status === 503) {
        continue;
      }

      throw new Error(`Groq API failed (${attempt.status}) on ${candidate}: ${shortErr}`);
    }
    return null;
  };

  const firstHit = await runAttemptList(buildGroqCandidates(params.model, defaultModel));
  if (firstHit) return firstHit;

  const dynamicModels = await fetchGroqModels(apiKey);
  const remaining = dynamicModels.filter((m) => !tried.has(m) && !deniedModels.has(m)).slice(0, 6);
  if (remaining.length > 0) {
    const secondHit = await runAttemptList(remaining);
    if (secondHit) return secondHit;
  }

  throw new Error(`Groq API failed on all candidate models: ${errors.slice(0, 3).join(' | ')}`);
}

export async function transcribeAudioWithGroq(params: {
  audioBuffer: Buffer;
  filename: string;
  mimeType: string;
  language?: string;
}): Promise<string> {
  const { apiKey, whisperModel } = getGroqConfig();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured in server environment.');
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(params.audioBuffer)], {
    type: params.mimeType || 'audio/mp3',
  });
  form.append('file', blob, params.filename || 'audio.mp3');
  form.append('model', whisperModel);
  if (params.language === 'hindi' || params.language === 'hinglish') {
    form.append('language', 'hi');
  } else if (params.language === 'english') {
    form.append('language', 'en');
  }

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Groq Whisper failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { text?: string };
  return (data.text || '').trim();
}
