import { useState } from 'react';
import { CheckCircle2, Loader2, PlugZap, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { useStudio } from '../context/StudioContext';

type ServiceKey =
  | 'tavily'
  | 'youtube'
  | 'gemini'
  | 'groq'
  | 'mistral'
  | 'kokoro_tts'
  | 'pollinations'
  | 'kling'
  | 'local_llm'
  | 'colab_mcp'
  | 'ffmpeg'
  | 'telegram'
  | 'youtube_upload';

interface ServiceResult {
  ok: boolean;
  message: string;
}

export function ApiConnectionsView() {
  const { state, testIntegration, youtubeAccessToken, youtubeChannelTitle, toast } = useStudio();
  const [testing, setTesting] = useState<Partial<Record<ServiceKey, boolean>>>({});
  const [results, setResults] = useState<Partial<Record<ServiceKey, ServiceResult>>>({});

  const integrations = state?.integrations;

  const services: Array<{
    key: ServiceKey;
    label: string;
    envVar: string;
    configured: boolean;
    purpose: string;
  }> = [
    {
      key: 'youtube',
      label: 'YouTube Data API v3',
      envVar: 'YOUTUBE_API_KEY',
      configured: Boolean(integrations?.youtubeConfigured),
      purpose: 'Primary structured gaming discovery using videoCategoryId=20, search.list & videos.list.',
    },
    {
      key: 'tavily',
      label: 'Tavily Search API',
      envVar: 'TAVILY_API_KEY',
      configured: Boolean(integrations?.tavilyConfigured),
      purpose: 'Web & channel discovery for GTA 5 / GTA 6 creators and YouTube references.',
    },
    {
      key: 'gemini',
      label: 'Gemini API (Server-Side)',
      envVar: 'GEMINI_API_KEY',
      configured: Boolean(integrations?.geminiConfigured),
      purpose: 'Hindi/Hinglish audio transcription (gemini-3.5-transcribe) & fallback clip analysis.',
    },
    {
      key: 'groq',
      label: 'Groq API (Llama 3.3 + Whisper v3 Turbo)',
      envVar: 'GROQ_API_KEY',
      configured: Boolean(integrations?.groqConfigured),
      purpose: 'Fast cloud inference & fallback for Hook Timeline analysis and audio transcription.',
    },
    {
      key: 'mistral',
      label: 'Mistral AI API (Fast Backup)',
      envVar: 'MISTRAL_API_KEY',
      configured: Boolean(integrations?.mistralConfigured),
      purpose: 'Automatic third-tier backup (Gemini → Groq → Mistral) to keep the live site working during rate limits.',
    },
    {
      key: 'kokoro_tts',
      label: 'Kokoro / TTS.ai (Default Voiceover)',
      envVar: 'KOKORO_TTS_URL / TTS_AI_API_KEY',
      configured: Boolean(integrations?.kokoroConfigured),
      purpose: 'Natural-sounding story voiceovers (defaults to Kokoro/TTS.ai when set, with automatic Gemini TTS fallback).',
    },
    {
      key: 'pollinations',
      label: 'Pollinations AI (Default Story Images)',
      envVar: 'POLLINATIONS_API_KEY (optional — works free)',
      configured: true,
      purpose: 'Default FLUX image generator for stories and short videos. Works keyless for free or with an optional API key.',
    },
    {
      key: 'kling',
      label: 'Kling AI (Backup Image-to-Video)',
      envVar: 'KLING_ACCESS_KEY + KLING_SECRET_KEY (or KLING_API_KEY)',
      configured: Boolean(integrations?.klingConfigured),
      purpose: 'Turns generated story images into cinematic 5s/10s vertical video clips as a backup video engine.',
    },
    {
      key: 'local_llm',
      label: 'Local LLM Endpoint (Ollama / llama.cpp)',
      envVar: 'LOCAL_LLM_BASE_URL',
      configured: Boolean(integrations?.localLlmBaseUrl),
      purpose: `OpenAI-compatible endpoint: ${integrations?.localLlmBaseUrl || 'http://localhost:11434/v1'}`,
    },
    {
      key: 'colab_mcp',
      label: 'Google Colab 15 GB RAM MCP Worker',
      envVar: 'COLAB_MCP_URL',
      configured: Boolean(integrations?.colabMcpConfigured),
      purpose: 'Remote JSON-RPC 2.0 MCP worker in Colab running Ollama (qwen3.5:4b) to offload heavy clip analysis.',
    },
    {
      key: 'ffmpeg',
      label: 'FFmpeg & FFprobe Media Engine',
      envVar: 'FFMPEG_PATH / FFPROBE_PATH',
      configured: Boolean(integrations?.ffmpegAvailable && integrations?.ffprobeAvailable),
      purpose: 'Real server-side video cutting, audio extraction, 9:16 1080×1920 scaling & SRT rendering.',
    },
    {
      key: 'telegram',
      label: 'Telegram Phone Push (Optional)',
      envVar: 'TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID',
      configured: Boolean(integrations?.telegramConfigured),
      purpose: 'Automatically sends finished 9:16 MP4 clips straight to your phone via Telegram Bot API.',
    },
    {
      key: 'youtube_upload',
      label: 'YouTube Shorts Direct Upload (Google Sign-In)',
      envVar: youtubeAccessToken
        ? `Signed in${youtubeChannelTitle ? `: ${youtubeChannelTitle}` : ''}`
        : 'Google Sign-In or YOUTUBE_OAUTH_ACCESS_TOKEN',
      configured: Boolean(youtubeAccessToken || integrations?.youtubeUploadConfigured),
      purpose: 'Resumable upload to your YouTube channel after explicit approval in Exported Clips.',
    },
  ];

  const handleTest = async (key: ServiceKey) => {
    setTesting((p) => ({ ...p, [key]: true }));
    try {
      const res = await testIntegration(key);
      setResults((p) => ({ ...p, [key]: res }));
      toast(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test failed';
      setResults((p) => ({ ...p, [key]: { ok: false, message: msg } }));
      toast(msg, 'error');
    } finally {
      setTesting((p) => ({ ...p, [key]: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="space-y-1 text-[13px] text-slate-300">
          <div className="font-semibold text-white">Server-Side Secret Protection</div>
          <p className="text-slate-400">
            API keys are never stored in browser inputs or exposed to frontend code. Configure
            secrets in AI Studio Settings &gt; Secrets (or inside your local <code className="font-mono text-purple-300">.env</code> file
            when running in VS Code) and use the live connection tests below.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {services.map((s) => {
          const r = results[s.key];
          return (
            <div key={s.key} className="glass-card rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-[var(--font-display)] font-semibold text-[15px] text-white">
                    {s.label}
                  </div>
                  <div className="text-[11.5px] font-mono text-amber-400 mt-0.5">{s.envVar}</div>
                </div>
                <span
                  className={`text-[12px] font-medium flex items-center gap-1 shrink-0 ${
                    s.configured ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {s.configured ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Configured
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5" /> Not set
                    </>
                  )}
                </span>
              </div>

              <p className="text-[12.5px] text-slate-400 leading-relaxed">{s.purpose}</p>

              {r && (() => {
                const urlMatch = r.message.match(/https:\/\/console\.(?:developers|cloud)\.google\.com\/[^\s]+/);
                const cleanMsg = urlMatch ? r.message.replace(urlMatch[0], '').trim() : r.message;
                return (
                  <div
                    className={`rounded-xl px-3 py-2 text-[12px] flex items-start gap-2 border ${
                      r.ok
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-red-500/10 border-red-500/30 text-red-200'
                    }`}
                  >
                    {r.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <span>{cleanMsg}</span>
                      {urlMatch && (
                        <div>
                          <a
                            href={urlMatch[0]}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-amber-300 hover:text-amber-200 underline"
                          >
                            Enable YouTube Data API v3 in Google Cloud Console
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-2.5">
                {s.key === 'youtube_upload' && <GoogleSignInButton compact />}
                <button
                  type="button"
                  disabled={Boolean(testing[s.key])}
                  onClick={() => void handleTest(s.key)}
                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-50 text-white text-[12.5px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {testing[s.key] ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PlugZap className="w-3.5 h-3.5" />
                  )}
                  Test Connection
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {integrations && (
        <div className="glass-card rounded-2xl p-5 flex flex-wrap gap-8 text-[13px]">
          <div>
            <div className="text-slate-400 text-[12px]">Server Memory Free</div>
            <div className="num-tab text-white font-semibold text-[16px]">
              {integrations.memoryFreeMb} MB
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[12px]">Server Memory Total</div>
            <div className="num-tab text-white font-semibold text-[16px]">
              {integrations.memoryTotalMb} MB
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[12px]">FFmpeg Binary</div>
            <div className="text-white font-semibold text-[16px]">
              {integrations.ffmpegAvailable ? 'Available' : 'Missing'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
