import type { ColabMcpConfig } from '../../src/types.ts';

function normalizeMcpUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

async function rpcRequest<T>(
  baseUrl: string,
  method: string,
  params: Record<string, unknown> = {},
  timeoutMs = 15000
): Promise<T> {
  const endpoint = baseUrl.endsWith('/mcp') ? baseUrl : `${baseUrl}/mcp`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      params,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Colab MCP HTTP ${res.status}: ${txt.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    result?: T;
    error?: { code?: number; message?: string };
  };
  if (data.error) {
    throw new Error(data.error.message || `MCP RPC error (${data.error.code})`);
  }
  return data.result as T;
}

export async function testColabMcpConnection(urlRaw: string): Promise<{
  ok: boolean;
  message: string;
  latencyMs?: number;
  tools?: string[];
  ramTotalMb?: number;
  ramFreeMb?: number;
  gpuName?: string;
}> {
  const baseUrl = normalizeMcpUrl(urlRaw);
  if (!baseUrl) {
    return {
      ok: false,
      message: 'Enter your Google Colab MCP tunnel URL (e.g. https://xxxx.trycloudflare.com).',
    };
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    return { ok: false, message: 'URL must start with https:// or http://.' };
  }

  const started = Date.now();
  try {
    // Standard MCP tools/list check
    const listRes = await rpcRequest<{ tools?: Array<{ name?: string }> }>(
      baseUrl,
      'tools/list',
      {},
      12000
    );
    const tools = (listRes?.tools ?? []).map((t) => String(t.name || '')).filter(Boolean);
    const latencyMs = Date.now() - started;

    let ramTotalMb: number | undefined;
    let ramFreeMb: number | undefined;
    let gpuName: string | undefined;

    if (tools.includes('get_system_info')) {
      try {
        const infoRes = await rpcRequest<{ content?: Array<{ type?: string; text?: string }> }>(
          baseUrl,
          'tools/call',
          { name: 'get_system_info', arguments: {} },
          10000
        );
        const rawText = infoRes?.content?.find((c) => c.type === 'text')?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText) as {
            ram_total_mb?: number;
            ram_free_mb?: number;
            gpu_name?: string;
          };
          ramTotalMb = parsed.ram_total_mb;
          ramFreeMb = parsed.ram_free_mb;
          gpuName = parsed.gpu_name;
        }
      } catch {
        // Non-fatal metadata fetch
      }
    }

    return {
      ok: true,
      latencyMs,
      tools,
      ramTotalMb,
      ramFreeMb,
      gpuName,
      message:
        `Connected to Colab MCP worker (${latencyMs}ms)` +
        (ramTotalMb ? ` · ${Math.round(ramTotalMb / 1024)} GB RAM (${ramFreeMb ?? '?'} MB free)` : '') +
        (gpuName ? ` · GPU: ${gpuName}` : '') +
        ` · Tools: ${tools.join(', ') || 'none'}.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot reach Colab MCP server at ${baseUrl}. Run backend/colab_15gb_mcp_worker.ipynb in Google Colab and paste the active tunnel URL. (${err instanceof Error ? err.message : 'offline'})`,
    };
  }
}

export async function callColabMcpLlm(
  config: ColabMcpConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const baseUrl = normalizeMcpUrl(config.url);
  if (!config.enabled || !baseUrl) {
    throw new Error('Colab MCP worker is not enabled or missing URL.');
  }
  const result = await rpcRequest<{ content?: Array<{ type?: string; text?: string }> }>(
    baseUrl,
    'tools/call',
    {
      name: config.preferredTool || 'run_llm_analysis',
      arguments: {
        system: systemPrompt,
        prompt: userPrompt,
      },
    },
    120000
  );
  const text = result?.content?.find((c) => c.type === 'text')?.text?.trim();
  if (!text) {
    throw new Error('Colab MCP worker returned an empty LLM response.');
  }
  return text;
}
