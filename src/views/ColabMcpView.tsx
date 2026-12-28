import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  Info,
  Loader2,
  PlugZap,
  Server,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';

export function ColabMcpView() {
  const { state, updateColabMcp, testColabMcp, toast } = useStudio();
  const cfg = state?.colabMcp;

  const [enabled, setEnabled] = useState(Boolean(cfg?.enabled));
  const [url, setUrl] = useState(cfg?.url ?? '');
  const [preferredTool, setPreferredTool] = useState(cfg?.preferredTool || 'run_llm_analysis');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!cfg) return;
    setEnabled(Boolean(cfg.enabled));
    setUrl(cfg.url ?? '');
    setPreferredTool(cfg.preferredTool || 'run_llm_analysis');
  }, [cfg?.enabled, cfg?.url, cfg?.preferredTool]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateColabMcp({ enabled, url: url.trim(), preferredTool: preferredTool.trim() || 'run_llm_analysis' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save Colab MCP settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      await updateColabMcp({ enabled, url: url.trim(), preferredTool: preferredTool.trim() || 'run_llm_analysis' });
      await testColabMcp(url.trim());
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Colab MCP test failed.', 'error');
    } finally {
      setTesting(false);
    }
  };

  const isConnected = cfg?.lastStatus === 'connected';

  return (
    <div className="space-y-6">
      {/* Honest Architecture Explanation */}
      <div className="glass-card rounded-2xl p-5 flex items-start gap-3 border-blue-500/25">
        <Info className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-1 text-[13px] text-slate-300 leading-relaxed">
          <div className="font-semibold text-white">How Google Colab 15 GB RAM via MCP Works</div>
          <p className="text-slate-400">
            Cloud RAM in Google Colab cannot be mounted as physical RAM on your laptop or this server.
            Instead, this bridge connects AI Clip Studio to a real <span className="text-white">JSON-RPC 2.0 MCP worker</span> running
            inside Colab&apos;s free 12–15 GB RAM runtime (with Ollama <code className="font-mono text-purple-300">qwen3.5:4b</code>)
            so heavy transcript &amp; clip analysis runs remotely instead of slowing down your local machine.
          </p>
        </div>
      </div>

      {/* Live Config Form */}
      <div className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-[#8B5CF6]" />
            <h2 className="font-[var(--font-display)] font-semibold text-[17px] text-white">
              Remote Colab MCP Worker Bridge
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setEnabled((v) => !v)}
            className={`px-3.5 py-1.5 rounded-xl text-[12.5px] font-medium border transition-colors ${
              enabled
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                : 'bg-white/[0.04] border-white/[0.1] text-slate-400'
            }`}
          >
            {enabled ? 'Offloading Enabled' : 'Offloading Paused'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="md:col-span-2 space-y-1.5 text-[12.5px] text-slate-400">
            <span>Active Colab Cloudflare Tunnel URL (non-secret HTTPS endpoint)</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://your-session.trycloudflare.com"
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] focus:border-[#8B5CF6]/60 focus:outline-none px-3.5 py-2.5 text-[13.5px] text-white font-mono"
            />
          </label>
          <label className="space-y-1.5 text-[12.5px] text-slate-400">
            <span>MCP LLM Tool Name</span>
            <input
              value={preferredTool}
              onChange={(e) => setPreferredTool(e.target.value)}
              placeholder="run_llm_analysis"
              className="w-full rounded-xl bg-[#0B0D13] border border-white/[0.1] focus:border-[#8B5CF6]/60 focus:outline-none px-3.5 py-2.5 text-[13.5px] text-white font-mono"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTest()}
            className="px-5 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-[13px] font-medium flex items-center gap-2"
          >
            {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />}
            Save &amp; Test MCP Connection
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-50 text-white text-[13px] font-medium"
          >
            Save Only
          </button>
          <a
            href="/api/colab/notebook"
            className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-slate-100 text-[13px] font-medium flex items-center gap-2 ml-auto"
          >
            <Download className="w-4 h-4 text-blue-400" />
            Download Colab Notebook (.ipynb)
          </a>
        </div>

        {cfg?.lastMessage && (
          <div
            className={`rounded-xl px-4 py-3 text-[12.5px] flex items-start gap-2.5 border ${
              isConnected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : 'bg-red-500/10 border-red-500/30 text-red-200'
            }`}
          >
            {isConnected ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{cfg.lastMessage}</span>
          </div>
        )}
      </div>

      {/* Live Worker Telemetry (Only real values returned from MCP server) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-5 space-y-1">
          <div className="text-[12px] text-slate-400 flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-purple-400" /> Colab Total RAM
          </div>
          <div className="text-[20px] font-bold text-white num-tab">
            {cfg?.ramTotalMb ? `${(cfg.ramTotalMb / 1024).toFixed(1)} GB` : '—'}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-5 space-y-1">
          <div className="text-[12px] text-slate-400 flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-emerald-400" /> Colab Free RAM
          </div>
          <div className="text-[20px] font-bold text-white num-tab">
            {cfg?.ramFreeMb ? `${(cfg.ramFreeMb / 1024).toFixed(1)} GB` : '—'}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-5 space-y-1">
          <div className="text-[12px] text-slate-400 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-blue-400" /> Worker GPU
          </div>
          <div className="text-[15px] font-semibold text-white truncate">
            {cfg?.gpuName || 'Not connected'}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-5 space-y-1">
          <div className="text-[12px] text-slate-400 flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-amber-400" /> Latency / MCP Tools
          </div>
          <div className="text-[15px] font-semibold text-white num-tab">
            {cfg?.latencyMs != null ? `${cfg.latencyMs} ms` : '—'}
          </div>
          <div className="text-[11.5px] text-slate-400 font-mono truncate">
            {cfg?.tools?.length ? cfg.tools.join(', ') : 'No tools discovered'}
          </div>
        </div>
      </div>

      {/* 3-Step Setup Instructions */}
      <div className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="font-[var(--font-display)] font-semibold text-[15.5px] text-white">
          Quick 3-Step Setup in Google Colab
        </h3>
        <ol className="space-y-3 text-[13px] text-slate-300 list-decimal list-inside">
          <li>
            Click <span className="text-white font-medium">Download Colab Notebook (.ipynb)</span> above and upload it to{' '}
            <span className="text-purple-300">colab.research.google.com</span> (select T4 GPU or CPU runtime — free tier includes ~12–15 GB RAM).
          </li>
          <li>
            Run all cells in the notebook. It starts Ollama (<code className="font-mono text-purple-300">qwen3.5:4b</code>), launches the FastAPI MCP server
            (<code className="font-mono text-purple-300">get_system_info</code>, <code className="font-mono text-purple-300">run_llm_analysis</code>),
            and prints a temporary <code className="font-mono text-purple-300">https://….trycloudflare.com</code> URL.
          </li>
          <li>
            Paste that HTTPS URL above, toggle <span className="text-white font-medium">Offloading Enabled</span>, and click{' '}
            <span className="text-white font-medium">Save &amp; Test MCP Connection</span>. Clip Intelligence will route transcript analysis to your Colab worker first and fall back cleanly if the notebook sleeps.
          </li>
        </ol>
      </div>
    </div>
  );
}
