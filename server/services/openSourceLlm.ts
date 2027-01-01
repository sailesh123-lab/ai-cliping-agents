import { callGroqChat, getGroqConfig } from './groq.ts';
import { callMistralChat, isMistralConfigured } from './mistral.ts';

function normalizeBaseUrl(raw: string): string {
  const clean = raw.trim().replace(/\/+$/, '');
  if (!clean) return '';
  return /\/v\d+$/i.test(clean) ? clean : `${clean}/v1`;
}

export function getLocalOpenSourceEndpoint(): string {
  const raw =
    process.env.LOCAL_LLM_BASE_URL ||
    process.env.OLLAMA_URL ||
    process.env.VLLM_BASE_URL ||
    '';
  return normalizeBaseUrl(raw);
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
 * 5. Pollinations Classic open-weight fallback (gpt-oss-20b / Nemotron 3.5 Lightning)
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
  const timeoutMs = params.timeoutMs ?? 26000;
  const localEndpoint = getLocalOpenSourceEndpoint();
  const hfToken = (process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '').trim();
  const polKey = (process.env.POLLINATIONS_API_KEY || '').trim();

  return [
    {
      label: 'Ollama/Local Open-Source',
      available: Boolean(localEndpoint),
      run: async () => {
        const model =
          (process.env.LOCAL_LLM_MODEL || '').trim() || 'qwen2.5:7b-instruct';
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
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const d = (await res.json()) as {
          model?: string;
          choices?: Array<{ message?: { content?: string } }>;
        };
        return {
          text: d.choices?.[0]?.message?.content?.trim() || '',
          modelUsed: d.model || model,
        };
      },
    },
    {
      label: 'Groq Open-Weight',
      available: Boolean(getGroqConfig().apiKey),
      run: () =>
        callGroqChat({
          systemPrompt: params.systemPrompt,
          userPrompt: params.userPrompt,
          temperature: temp,
          maxTokens,
          jsonMode: params.jsonMode,
          timeoutMs,
        }),
    },
    {
      label: 'Mistral Open-Weight',
      available: isMistralConfigured(),
      run: () =>
        callMistralChat({
          systemPrompt: params.systemPrompt,
          userPrompt: params.userPrompt,
          temperature: temp,
          maxTokens,
          jsonMode: params.jsonMode,
          timeoutMs,
        }),
    },
    {
      label: 'Hugging Face Router',
      available: Boolean(hfToken),
      run: async () => {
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
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
        const modelsToTry = ['openai', 'openai-fast'];
        let lastErr = '';
        for (let attempt = 0; attempt < 2; attempt++) {
          for (const model of modelsToTry) {
            const res = await fetch('https://text.pollinations.ai/openai', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                model,
                temperature: temp,
                messages: [
                  { role: 'system', content: params.systemPrompt },
                  { role: 'user', content: params.userPrompt },
                ],
              }),
              signal: AbortSignal.timeout(Math.max(timeoutMs, 26000)),
            });
            if (res.ok) {
              const d = (await res.json()) as {
                model?: string;
                choices?: Array<{ message?: { content?: string } }>;
              };
              const text = d.choices?.[0]?.message?.content?.trim() || '';
              if (text) {
                return {
                  text,
                  modelUsed: (d.model || 'gpt-oss-20b').split('/').pop() || 'gpt-oss-20b',
                };
              }
            }
            const errText = await res.text().catch(() => '');
            lastErr = `HTTP ${res.status}${errText.includes('FREE_LIMIT') ? ' (rate limit)' : errText.includes('at its limit') ? ' (busy)' : ''}`;
          }
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 4500));
          }
        }
        throw new Error(lastErr || 'Open-weight free endpoint busy — retry in ~15s');
      },
    },
  ];
}
