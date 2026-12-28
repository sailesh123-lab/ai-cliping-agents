export function getMistralConfig() {
  return {
    apiKey: (process.env.MISTRAL_API_KEY || '').trim(),
    model: (process.env.MISTRAL_MODEL || 'mistral-small-latest').trim(),
  };
}

export function isMistralConfigured(): boolean {
  return Boolean(getMistralConfig().apiKey);
}

export async function testMistralConnection(): Promise<{
  ok: boolean;
  message: string;
  availableModels?: string[];
}> {
  const { apiKey, model } = getMistralConfig();
  if (!apiKey) {
    return {
      ok: false,
      message:
        'MISTRAL_API_KEY is not set in server environment. Add it in AI Studio Settings > Secrets (or your local .env file).',
    };
  }
  try {
    const res = await fetch('https://api.mistral.ai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        message: `Mistral API returned HTTP ${res.status}: ${errText.slice(0, 180)}`,
      };
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (data.data ?? []).map((m) => String(m.id || '')).filter(Boolean);
    const hasDefault = models.includes(model);
    return {
      ok: true,
      message: hasDefault
        ? `Connected — ${model} and ${models.length} model(s) available via Mistral AI.`
        : `Connected — ${models.length} Mistral model(s) available (configured default: ${model}).`,
      availableModels: models,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot reach Mistral API: ${err instanceof Error ? err.message : 'network error'}.`,
    };
  }
}

export async function callMistralChat(params: {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; modelUsed: string }> {
  const { apiKey, model: defaultModel } = getMistralConfig();
  if (!apiKey) {
    throw new Error(
      'MISTRAL_API_KEY is not configured in server environment (Settings > Secrets or .env).'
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

  const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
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
    throw new Error(`Mistral API failed (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim() || '';
  if (!text) {
    throw new Error('Mistral AI returned an empty response.');
  }
  return { text, modelUsed };
}
