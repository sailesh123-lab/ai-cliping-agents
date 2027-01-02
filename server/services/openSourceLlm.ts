import { callGroqChat, getGroqConfig } from './groq.ts';
import { callMistralChat, isMistralConfigured } from './mistral.ts';

function normalizeBaseUrl(raw: string): string {
  const clean = raw.trim().replace(/\/+$/, '');
  if (!clean) return '';
  return /\/v\d+$/i.test(clean) ? clean : `${clean}/v1`;
}

function isLoopbackUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(url.trim());
}

export function getLocalOpenSourceEndpoint(): string {
  const raw =
    process.env.LOCAL_LLM_BASE_URL ||
    process.env.OLLAMA_URL ||
    process.env.VLLM_BASE_URL ||
    '';
  return normalizeBaseUrl(raw);
}

// Short cooldown cache so dead auth keys (401/402) or unreachable localhost Ollama
// do not stall every single request or burn rate limits.
const providerCooldowns = new Map<string, { until: number; reason: string }>();

function getCooldown(key: string): string | null {
  const entry = providerCooldowns.get(key);
  if (!entry) return null;
  if (Date.now() > entry.until) {
    providerCooldowns.delete(key);
    return null;
  }
  return entry.reason;
}

function setCooldown(key: string, ttlMs: number, reason: string): void {
  providerCooldowns.set(key, { until: Date.now() + ttlMs, reason });
}

export interface OpenSourceProviderAttempt {
  label: string;
  available: boolean;
  run: () => Promise<{ text: string; modelUsed: string }>;
}

/**
 * Builds a strictly open-source / open-weight LLM provider cascade (ZERO Gemini calls):
 * 1. Self-hosted Ollama / vLLM / llama.cpp (Qwen, Llama, Mistral, Gemma)
 * 2. Groq open-weight models (Llama 3.3 70B, Llama 4 Scout, Mixtral, Gemma 2)
 * 3. Mistral open-weight models (open-mistral-nemo, open-mistral-7b, open-mixtral-8x7b)
 * 4. Hugging Face Inference Router (Qwen/Qwen2.5-7B-Instruct or HF_LLM_MODEL)
 * 5. Pollinations Classic open-weight endpoint (single-shot to avoid burning 1-req/45s IP quota)
 */
export function buildOpenSourceProviders(params: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}): OpenSourceProviderAttempt[] {
  const temp = params.temperature ?? 0.35;
  const maxTokens = params.maxTokens ?? 2200;
  const timeoutMs = params.timeoutMs ?? 24000;
  const localEndpoint = getLocalOpenSourceEndpoint();
  const groqKey = getGroqConfig().apiKey;
  const mistralKey = (process.env.MISTRAL_API_KEY || '').trim();
  const hfToken = (process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '').trim();
  const polKey = (process.env.POLLINATIONS_API_KEY || '').trim();

  return [
    {
      label: 'Ollama/Local Open-Source',
      available: Boolean(localEndpoint),
      run: async () => {
        const cdKey = `local:${localEndpoint}`;
        const blocked = getCooldown(cdKey);
        if (blocked) throw new Error(blocked);

        const model =
          (process.env.LOCAL_LLM_MODEL || '').trim() || 'qwen2.5:7b-instruct';
        const effectiveTimeout = isLoopbackUrl(localEndpoint) ? 2000 : timeoutMs;
        try {
          const res = await fetch(`${localEndpoint}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model,
              temperature: temp,
              max_tokens: maxTokens,
              messages: [
                { role: 'system', content: params.systemPrompt },
                { role: 'user', content: params.userPrompt },
              ],
              ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
            }),
            signal: AbortSignal.timeout(effectiveTimeout),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const d = (await res.json()) as {
            model?: string;
            choices?: Array<{ message?: { content?: string } }>;
          };
          return {
            text: d.choices?.[0]?.message?.content?.trim() || '',
            modelUsed: d.model || model,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'unreachable';
          setCooldown(cdKey, 120_000, `skipped (${msg})`);
          throw err;
        }
      },
    },
    {
      label: 'Groq Open-Weight',
      available: Boolean(groqKey),
      run: async () => {
        const cdKey = `groq:${groqKey.slice(-6)}`;
        const blocked = getCooldown(cdKey);
        if (blocked) throw new Error(blocked);
        try {
          return await callGroqChat({
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            temperature: temp,
            maxTokens,
            jsonMode: params.jsonMode,
            timeoutMs,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/\b401\b|invalid api key/i.test(msg)) {
            setCooldown(cdKey, 300_000, 'invalid GROQ_API_KEY (401)');
          }
          throw err;
        }
      },
    },
    {
      label: 'Mistral Open-Weight',
      available: isMistralConfigured(),
      run: async () => {
        const cdKey = `mistral:${mistralKey.slice(-6)}`;
        const blocked = getCooldown(cdKey);
        if (blocked) throw new Error(blocked);
        try {
          return await callMistralChat({
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            temperature: temp,
            maxTokens,
            jsonMode: params.jsonMode,
            timeoutMs,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/\b401\b|\b402\b|no active api budget/i.test(msg)) {
            setCooldown(cdKey, 300_000, msg.slice(0, 80));
          }
          throw err;
        }
      },
    },
    {
      label: 'Hugging Face Router',
      available: Boolean(hfToken),
      run: async () => {
        const cdKey = `hf:${hfToken.slice(-6)}`;
        const blocked = getCooldown(cdKey);
        if (blocked) throw new Error(blocked);

        const model =
          (process.env.HF_LLM_MODEL || '').trim() || 'Qwen/Qwen2.5-7B-Instruct';
        const res = await fetch('https://router.huggingface.co/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${hfToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            temperature: temp,
            max_tokens: maxTokens,
            messages: [
              { role: 'system', content: params.systemPrompt },
              { role: 'user', content: params.userPrompt },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            setCooldown(cdKey, 300_000, `invalid HF_TOKEN (${res.status})`);
          }
          throw new Error(`HTTP ${res.status}`);
        }
        const d = (await res.json()) as {
          model?: string;
          choices?: Array<{ message?: { content?: string } }>;
        };
        return {
          text: d.choices?.[0]?.message?.content?.trim() || '',
          modelUsed: (d.model || model).split('/').pop() || model,
        };
      },
    },
    {
      label: 'Open-Weight Free (Pollinations)',
      available: true,
      run: async () => {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (polKey) headers.Authorization = `Bearer ${polKey}`;
        // Single-shot call: 'openai' and 'openai-fast' share the same Classic IP quota
        const res = await fetch('https://text.pollinations.ai/openai', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: 'openai',
            temperature: temp,
            messages: [
              { role: 'system', content: params.systemPrompt },
              { role: 'user', content: params.userPrompt },
            ],
          }),
          signal: AbortSignal.timeout(Math.max(timeoutMs, 26000)),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          throw new Error(
            `HTTP ${res.status}${
              errText.includes('FREE_LIMIT')
                ? ' (45s free quota)'
                : errText.includes('at its limit')
                ? ' (temporarily busy)'
                : ''
            }`
          );
        }
        const d = (await res.json()) as {
          model?: string;
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = d.choices?.[0]?.message?.content?.trim() || '';
        if (!text) throw new Error('empty response');
        return {
          text,
          modelUsed: (d.model || 'nemotron-lightning-30b').split('/').pop() || 'nemotron-lightning-30b',
        };
      },
    },
  ];
}
