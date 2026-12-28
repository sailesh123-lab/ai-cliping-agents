import type { ModelConfig } from '../../src/types.ts';

function normalizeEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://localhost:11434/v1';
  // If user pastes a bare Ollama or Cloudflare tunnel URL (e.g. https://xxx.trycloudflare.com), append /v1
  if (!/\/v\d+$/i.test(trimmed)) {
    return `${trimmed}/v1`;
  }
  return trimmed;
}

function isLoopbackUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(url.trim());
}

export async function listLocalModels(baseUrl: string, timeoutMs = 5000): Promise<string[]> {
  const url = `${normalizeEndpoint(baseUrl)}/models`;
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    throw new Error(`Local endpoint responded with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { data?: Array<{ id?: string }> };
  return (data.data ?? []).map((m) => String(m.id || '')).filter(Boolean);
}

export async function testLocalModel(config: ModelConfig): Promise<{
  ok: boolean;
  message: string;
  availableModels?: string[];
}> {
  const endpoint = normalizeEndpoint(config.endpoint);
  try {
    const models = await listLocalModels(endpoint, Math.min(8000, config.timeoutSec * 1000));
    const found = models.some(
      (m) => m === config.modelId || m.startsWith(config.modelId.split(':')[0])
    );
    if (found) {
      return {
        ok: true,
        message: `Connected — ${config.modelId} is available at ${endpoint} (${models.length} model(s) loaded).`,
        availableModels: models,
      };
    }
    return {
      ok: false,
      message: `Endpoint reachable at ${endpoint}, but "${config.modelId}" was not found. Available: ${models.slice(0, 6).join(', ') || 'none'}.`,
      availableModels: models,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'offline';
    if (isLoopbackUrl(endpoint)) {
      return {
        ok: false,
        message:
          `Cannot reach ${endpoint} from this cloud preview — "localhost" points to Google's cloud server, not your PC. ` +
          `Use Gemini Cloud Fallback right now, connect Google Colab 15 GB MCP, paste a public cloudflared tunnel URL (https://....trycloudflare.com/v1), or export to VS Code to run Ollama locally. (${reason})`,
      };
    }
    return {
      ok: false,
      message: `Cannot reach ${endpoint}. Check that your Ollama/llama.cpp server or Cloudflare tunnel is running and public. (${reason})`,
    };
  }
}

export async function callLocalChatCompletion(
  config: ModelConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const url = `${normalizeEndpoint(config.endpoint)}/chat/completions`;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= config.retries; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config.modelId,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: config.temperature,
          max_tokens: config.maxOutputTokens,
        }),
        signal: AbortSignal.timeout(config.timeoutSec * 1000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Local LLM HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error('Local LLM returned an empty response.');
      return content;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Local LLM call failed.');
}
