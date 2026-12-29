import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export const FREE_TEXT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-helium',
] as const;

export type FreeTextModel = (typeof FREE_TEXT_MODELS)[number];

// In-memory cooldowns so rate-limited (429), overloaded (503), or timed-out models are skipped immediately
const cooldownUntil = new Map<string, number>();

function isCoolingDown(model: string): boolean {
  const until = cooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldownUntil.delete(model);
    return false;
  }
  return true;
}

function classifyTransientError(msg: string): { is429: boolean; is503: boolean; is404: boolean } {
  const lower = msg.toLowerCase();
  return {
    is429:
      lower.includes('429') ||
      lower.includes('rate limit') ||
      lower.includes('quota') ||
      lower.includes('too_many_requests'),
    is503:
      lower.includes('503') ||
      lower.includes('502') ||
      lower.includes('504') ||
      lower.includes('high demand') ||
      lower.includes('unavailable') ||
      lower.includes('overloaded') ||
      lower.includes('timed out') ||
      lower.includes('timeout'),
    is404: lower.includes('404') || lower.includes('not_found'),
  };
}

export interface GeminiInteractionParams {
  input: unknown;
  system_instruction?: string;
  response_format?: Record<string, unknown>;
  tools?: Array<Record<string, unknown>>;
  thinking_level?: 'minimal' | 'low' | 'medium' | 'high';
  preferredModels?: readonly string[];
  /** Total wall-clock timeout budget shared across all fallback models (prevents proxy 502s). */
  timeoutMs?: number;
}

export type NonStreamingInteraction = Exclude<
  Awaited<ReturnType<typeof ai.interactions.create>>,
  AsyncIterable<unknown>
>;

export async function runGeminiInteraction(
  params: GeminiInteractionParams
): Promise<{ interaction: NonStreamingInteraction; modelUsed: string }> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in server environment (Settings > Secrets).');
  }

  const baseList = params.preferredModels?.length ? [...params.preferredModels] : [...FREE_TEXT_MODELS];
  const ready = baseList.filter((m) => !isCoolingDown(m));
  const candidates = ready.length > 0 ? ready : baseList;

  // Enforce a shared total wall-clock budget so sequential model fallbacks never exceed gateway 502 timeouts
  const totalBudgetMs = Math.min(Math.max(6000, params.timeoutMs ?? 24000), 25000);
  const deadline = Date.now() + totalBudgetMs;

  let lastError: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const remainingMs = deadline - Date.now();
    if (remainingMs < 3000) {
      break;
    }
    const modelsLeft = candidates.length - i;
    const attemptTimeoutMs =
      modelsLeft === 1
        ? remainingMs
        : Math.max(5000, Math.min(remainingMs - 2000, Math.floor(totalBudgetMs / Math.max(1.5, modelsLeft * 0.85))));

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const payload: Record<string, unknown> = {
        model,
        input: params.input,
        store: false,
      };
      if (params.system_instruction) {
        payload.system_instruction = params.system_instruction;
      }
      if (params.response_format) {
        payload.response_format = params.response_format;
      }
      if (params.tools) {
        payload.tools = params.tools;
      }
      if (params.thinking_level) {
        // gemini-4-hydrogen rejects 'minimal', while 'low' works across flash-lite, helium, and hydrogen
        const safeLevel =
          model === 'gemini-4-hydrogen' && params.thinking_level === 'minimal'
            ? 'low'
            : params.thinking_level;
        payload.generation_config = { thinking_level: safeLevel };
      }

      const interactionPromise = ai.interactions.create(
        payload as unknown as Parameters<typeof ai.interactions.create>[0]
      );
      // Prevent unhandled rejections if the request finishes/fails after losing Promise.race
      interactionPromise.catch(() => undefined);

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Gemini ${model} timed out after ${Math.round(attemptTimeoutMs / 1000)}s`));
        }, attemptTimeoutMs);
      });

      const interaction = await Promise.race([interactionPromise, timeoutPromise]);
      return { interaction: interaction as NonStreamingInteraction, modelUsed: model };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const { is429, is503, is404 } = classifyTransientError(msg);
      if (is429) {
        cooldownUntil.set(model, Date.now() + 15 * 60 * 1000);
        console.warn(`[geminiRunner] ${model} rate-limited (429); cooling down 15m and trying next model.`);
        continue;
      }
      if (is503) {
        cooldownUntil.set(model, Date.now() + 90 * 1000);
        console.warn(`[geminiRunner] ${model} busy/timeout (${msg.slice(0, 60)}); cooling down 90s and trying next model.`);
        continue;
      }
      if (is404) {
        cooldownUntil.set(model, Date.now() + 60 * 60 * 1000);
        continue;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini timed out while overloaded. Please retry in a moment.');
}
