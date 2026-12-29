const DEFAULT_MISTRAL_FALLBACKS = [
  'open-mistral-nemo',
  'ministral-8b-latest',
  'ministral-3b-latest',
  'mistral-small-latest',
  'open-mistral-7b',
  'open-mixtral-8x7b',
  'mistral-tiny',
];

const NON_CHAT_MODEL_RE = /(embed|moderation|ocr|voxtral|transcribe|tts|whisper|audio|codestral-embed|pixtral-embed)/i;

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

export function getMistralConfig() {
  return {
    apiKey: (process.env.MISTRAL_API_KEY || '').trim(),
    model: (process.env.MISTRAL_MODEL || 'open-mistral-nemo').trim(),
  };
}

export function isMistralConfigured(): boolean {
  return Boolean(getMistralConfig().apiKey);
}

function isModelAccessOrMissingError(status: number, errText: string): boolean {
  if (status === 404) return true;
  if (status === 403) {
    // Any 403 on chat/completions (including tier_not_allowed / code 1910) tries the next model;
    // invalid API keys return 401 and fail fast before reaching here.
    return true;
  }
  if (status === 400) {
    return /invalid.?model|model.*not found|does not exist|unsupported model|deprecated/i.test(errText);
  }
  return false;
}

function isRateLimitError(status: number): boolean {
  return status === 429 || status === 503;
}

function isJsonFormatError(status: number, errText: string): boolean {
  return status === 400 && /response_format|json_object/i.test(errText);
}

async function fetchMistralChatModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch('https://api.mistral.ai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{ id?: string; deprecation?: string | null; capabilities?: { completion_chat?: boolean } }>;
    };
    const all = data.data ?? [];
    const filtered = all
      .filter((m) => {
        const id = String(m.id || '').trim();
        if (!id || NON_CHAT_MODEL_RE.test(id)) return false;
        if (m.deprecation) return false;
        if (m.capabilities && m.capabilities.completion_chat === false) return false;
        return true;
      })
      .map((m) => String(m.id || '').trim());
    // Deduplicate while preferring open/free-tier-friendly models first
    const unique = Array.from(new Set(filtered));
    unique.sort((a, b) => {
      const score = (id: string) => {
        if (id.startsWith('open-mistral-nemo')) return 0;
        if (id.startsWith('ministral-3b')) return 1;
        if (id.startsWith('ministral-8b')) return 2;
        if (id.startsWith('open-mistral-7b')) return 3;
        if (id.startsWith('open-mixtral-8x7b')) return 4;
        if (id.startsWith('mistral-small')) return 5;
        if (id.startsWith('mistral-tiny')) return 6;
        if (id.startsWith('mistral-medium')) return 8;
        if (id.startsWith('mistral-large')) return 9;
        return 7;
      };
      return score(a) - score(b);
    });
    return unique;
  } catch {
    return [];
  }
}

function buildCandidateList(requestedModel: string | undefined, defaultModel: string): string[] {
  const ordered: string[] = [];
  const push = (m?: string | null) => {
    const clean = (m || '').trim();
    if (!clean || ordered.includes(clean)) return;
    ordered.push(clean);
  };
  push(requestedModel);
  push(cachedWorkingModel);
  push(defaultModel);
  for (const fallback of DEFAULT_MISTRAL_FALLBACKS) push(fallback);
  return ordered.filter((m) => !deniedModels.has(m) || m === requestedModel);
}

async function trySingleMistralChat(params: {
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

  const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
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
    // Retry once without json_object constraint if the model rejects response_format
    if (params.jsonMode && isJsonFormatError(res.status, errText)) {
      return trySingleMistralChat({ ...params, jsonMode: false });
    }
    return { ok: false, status: res.status, errText };
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content;
  const text =
    typeof rawContent === 'string'
      ? rawContent.trim()
      : Array.isArray(rawContent)
      ? rawContent.map((part) => part?.text || '').join('').trim()
      : '';

  if (!text) {
    return { ok: false, status: 502, errText: 'Mistral AI returned an empty response.' };
  }
  return { ok: true, text };
}

export async function testMistralConnection(): Promise<{
  ok: boolean;
  message: string;
  availableModels?: string[];
  workingModel?: string;
}> {
  const { apiKey, model } = getMistralConfig();
  if (!apiKey) {
    return {
      ok: false,
      message:
        'MISTRAL_API_KEY is not set in server environment. Add it in AI Studio Settings > Secrets (or your local .env file).',
    };
  }
  syncCacheForKey(apiKey);
  try {
    const listedModels = await fetchMistralChatModels(apiKey);
    // Probe actual chat completion so tier_not_allowed (403 / 1910) is caught and auto-resolved
    const result = await callMistralChat({
      systemPrompt: 'Reply with a single word: OK',
      userPrompt: 'ping',
      maxTokens: 16,
      temperature: 0,
      timeoutMs: 12000,
    });
    const switchedNote =
      result.modelUsed !== model
        ? ` (auto-switched from ${model} due to subscription tier limits)`
        : '';
    return {
      ok: true,
      message: `Connected — ${result.modelUsed} is active on your Mistral tier${switchedNote}.`,
      availableModels: listedModels,
      workingModel: result.modelUsed,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Mistral AI check failed: ${err instanceof Error ? err.message : 'network error'}.`,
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
  syncCacheForKey(apiKey);

  const tried = new Set<string>();
  const errors: string[] = [];
  const candidates = buildCandidateList(params.model, defaultModel);

  const runAttemptList = async (list: string[]) => {
    for (const candidate of list) {
      if (tried.has(candidate)) continue;
      tried.add(candidate);

      const attempt = await trySingleMistralChat({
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
        // Invalid API key — retrying other models will not help
        throw new Error(`Mistral API rejected your API key (401): ${shortErr}`);
      }

      if (attempt.status === 402) {
        throw new Error(
          `Mistral account has no active API budget or plan (402). Enable the free Experiment plan or add billing in your Mistral console — Gemini/Groq failover stays active.`
        );
      }

      if (isModelAccessOrMissingError(attempt.status, attempt.errText)) {
        deniedModels.add(candidate);
        continue;
      }

      if (isRateLimitError(attempt.status)) {
        continue;
      }

      // Unexpected non-model error (e.g. malformed payload) — fail fast
      throw new Error(`Mistral API failed (${attempt.status}) on ${candidate}: ${shortErr}`);
    }
    return null;
  };

  // Pass 1: prioritized free-tier-friendly static candidates
  const firstHit = await runAttemptList(candidates);
  if (firstHit) return firstHit;

  // Pass 2: dynamically discover chat models enabled on this API key's tier
  const dynamicModels = await fetchMistralChatModels(apiKey);
  const remaining = dynamicModels.filter((m) => !tried.has(m) && !deniedModels.has(m)).slice(0, 8);
  if (remaining.length > 0) {
    const secondHit = await runAttemptList(remaining);
    if (secondHit) return secondHit;
  }

  throw new Error(
    `Mistral API failed — no allowed chat model found on your subscription tier. Attempts: ${errors
      .slice(0, 3)
      .join(' | ')}`
  );
}
