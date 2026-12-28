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

export async function testGroqConnection(): Promise<{
  ok: boolean;
  message: string;
  availableModels?: string[];
}> {
  const { apiKey, model } = getGroqConfig();
  if (!apiKey) {
    return {
      ok: false,
      message:
        'GROQ_API_KEY is not set in server environment. Add it in AI Studio Settings > Secrets (or your local .env file).',
    };
  }
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        message: `Groq API returned HTTP ${res.status}: ${errText.slice(0, 180)}`,
      };
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (data.data ?? []).map((m) => String(m.id || '')).filter(Boolean);
    const hasDefault = models.includes(model);
    return {
      ok: true,
      message: hasDefault
        ? `Connected — ${model} and ${models.length} model(s) available via Groq.`
        : `Connected — ${models.length} Groq model(s) available (configured default: ${model}).`,
      availableModels: models,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot reach Groq API: ${err instanceof Error ? err.message : 'network error'}.`,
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
  const modelUsed = (params.model || defaultModel).trim();
  const body: Record<string, unknown> = {
    model: modelUsed,
    messages: [
      { role: 'system', content: params.systemPrompt },
      { role: 'user', content: params.userPrompt },
    ],
    temperature: params.temperature ?? 0.35,
    max_tokens: params.maxTokens ?? 2048,
  };
  if (params.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(params.timeoutMs ?? 25000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Groq API failed (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim() || '';
  if (!text) {
    throw new Error('Groq returned an empty response.');
  }
  return { text, modelUsed };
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
