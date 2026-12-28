import { ENV } from '../config/env.ts';

export interface TavilySearchHit {
  title: string;
  url: string;
  content: string;
  score?: number;
}

export async function tavilySearch(
  query: string,
  options?: { maxResults?: number; includeDomains?: string[] }
): Promise<TavilySearchHit[]> {
  const apiKey = (process.env.TAVILY_API_KEY || ENV.TAVILY_API_KEY).trim();
  if (!apiKey) {
    throw new Error('TAVILY_API_KEY is not configured on the server.');
  }

  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: 'basic',
      max_results: options?.maxResults ?? 6,
      include_domains: options?.includeDomains,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Tavily Search failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string; score?: number }>;
  };
  return (data.results ?? [])
    .filter((r) => r.url)
    .map((r) => ({
      title: String(r.title || 'Web result'),
      url: String(r.url),
      content: String(r.content || ''),
      score: r.score,
    }));
}

export async function tavilyExtract(urls: string[]): Promise<Array<{ url: string; rawContent: string }>> {
  const apiKey = (process.env.TAVILY_API_KEY || ENV.TAVILY_API_KEY).trim();
  if (!apiKey) {
    throw new Error('TAVILY_API_KEY is not configured on the server.');
  }
  const res = await fetch('https://api.tavily.com/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey, urls: urls.slice(0, 5) }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    throw new Error(`Tavily Extract failed (${res.status})`);
  }
  const data = (await res.json()) as {
    results?: Array<{ url?: string; raw_content?: string }>;
  };
  return (data.results ?? []).map((r) => ({
    url: String(r.url || ''),
    rawContent: String(r.raw_content || '').slice(0, 6000),
  }));
}

export async function testTavilyConnection(): Promise<{ ok: boolean; message: string }> {
  const apiKey = (process.env.TAVILY_API_KEY || ENV.TAVILY_API_KEY).trim();
  if (!apiKey) {
    return { ok: false, message: 'TAVILY_API_KEY is not set in server environment (.env).' };
  }
  try {
    const hits = await tavilySearch('GTA 6 gameplay YouTube', { maxResults: 1 });
    return { ok: true, message: `Connected — returned ${hits.length} live result(s).` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Connection failed.' };
  }
}
