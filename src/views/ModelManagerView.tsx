import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cloud, Cpu, Download, Info, Loader2, Save, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { ModelConfig } from '../types';

function ModelCard({
  model,
  onSave,
  onTest,
}: {
  model: ModelConfig;
  onSave: (id: ModelConfig['id'], patch: Partial<ModelConfig>) => Promise<void>;
  onTest: (id: ModelConfig['id']) => Promise<{ ok: boolean; message: string }>;
}) {
  const [draft, setDraft] = useState(model);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setDraft(model);
  }, [model.lastStatus, model.lastMessage, model.enabled]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(model.id, {
        modelId: draft.modelId,
        endpoint: draft.endpoint,
        enabled: draft.enabled,
        temperature: draft.temperature,
        maxOutputTokens: draft.maxOutputTokens,
        timeoutSec: draft.timeoutSec,
        retries: draft.retries,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      // Save any edited Endpoint URL / Model ID before testing
      await onSave(model.id, {
        modelId: draft.modelId,
        endpoint: draft.endpoint,
        enabled: draft.enabled,
        temperature: draft.temperature,
        maxOutputTokens: draft.maxOutputTokens,
        timeoutSec: draft.timeoutSec,
        retries: draft.retries,
      });
      await onTest(model.id);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.1] flex items-center justify-center">
            <Cpu className="w-5 h-5 text-purple-300" />
          </div>
          <div>
            <div className="font-[var(--font-display)] font-semibold text-[15px] text-white">
              {model.name}
            </div>
            <div className="text-[12px] text-slate-400 capitalize">
              Role: {model.role} · Provider: {model.provider.replace('_', ' ')}
            </div>
          </div>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
            className="accent-purple-500"
          />
          Enabled
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
        <label className="space-y-1 text-slate-400">
          <div>Model ID</div>
          <input
            type="text"
            value={draft.modelId}
            onChange={(e) => setDraft({ ...draft, modelId: e.target.value })}
            className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-[12px] text-white"
          />
        </label>

        <label className="space-y-1 text-slate-400">
          <div>Endpoint URL</div>
          <input
            type="text"
            disabled={model.provider === 'gemini'}
            value={draft.endpoint}
            onChange={(e) => setDraft({ ...draft, endpoint: e.target.value })}
            className="w-full bg-[#08090D] border border-white/[0.12] disabled:opacity-60 rounded-xl px-3 py-2 font-mono text-[12px] text-white"
          />
        </label>

        <label className="space-y-1 text-slate-400">
          <div>Temperature ({draft.temperature})</div>
          <input
            type="range"
            min={0}
            max={1.2}
            step={0.05}
            value={draft.temperature}
            onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })}
            className="w-full accent-purple-500"
          />
        </label>

        <div className="grid grid-cols-3 gap-2">
          <label className="space-y-1 text-slate-400">
            <div>Max Tokens</div>
            <input
              type="number"
              value={draft.maxOutputTokens}
              onChange={(e) => setDraft({ ...draft, maxOutputTokens: Number(e.target.value) })}
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-lg px-2 py-1.5 num-tab text-white"
            />
          </label>
          <label className="space-y-1 text-slate-400">
            <div>Timeout (s)</div>
            <input
              type="number"
              value={draft.timeoutSec}
              onChange={(e) => setDraft({ ...draft, timeoutSec: Number(e.target.value) })}
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-lg px-2 py-1.5 num-tab text-white"
            />
          </label>
          <label className="space-y-1 text-slate-400">
            <div>Retries</div>
            <input
              type="number"
              min={0}
              max={5}
              value={draft.retries}
              onChange={(e) => setDraft({ ...draft, retries: Number(e.target.value) })}
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-lg px-2 py-1.5 num-tab text-white"
            />
          </label>
        </div>
      </div>

      <div className="text-[12px] rounded-xl bg-[#0B0D13] border border-white/[0.06] px-3 py-2 text-slate-300">
        Last check:{' '}
        <span
          className={
            model.lastStatus === 'connected'
              ? 'text-emerald-400 font-medium'
              : model.lastStatus === 'unavailable'
              ? 'text-amber-300 font-medium'
              : 'text-slate-400'
          }
        >
          {model.lastStatus ?? 'unknown'}
        </span>{' '}
        — {model.lastMessage || 'Not tested yet'}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-white text-[12.5px] font-medium flex items-center gap-1.5"
        >
          <Save className="w-3.5 h-3.5" /> Save Config
        </button>
        <button
          type="button"
          disabled={testing}
          onClick={() => void handleTest()}
          className="px-4 py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-[12.5px] font-medium flex items-center gap-1.5"
        >
          {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
          Test Connection
        </button>
      </div>
    </div>
  );
}

export function ModelManagerView() {
  const { state, updateModelConfig, testModelConfig, saveSettings, toast } = useStudio();
  const [activatingGemini, setActivatingGemini] = useState(false);

  const handleTest = async (id: ModelConfig['id']) => {
    const res = await testModelConfig(id);
    toast(res.message, res.ok ? 'success' : 'error');
    return res;
  };

  const handleUseGeminiNow = async () => {
    if (!state) return;
    setActivatingGemini(true);
    try {
      await updateModelConfig('gemini', { enabled: true });
      await saveSettings({
        discovery: {
          ...state.settings.discovery,
          useGeminiFallback: true,
        },
      });
      const res = await testModelConfig('gemini');
      toast(
        res.ok
          ? 'Gemini Cloud AI is active and ready for clip analysis!'
          : res.message,
        res.ok ? 'success' : 'error'
      );
    } finally {
      setActivatingGemini(false);
    }
  };

  const hasOfflineLocal = (state?.modelConfigs ?? []).some(
    (m) =>
      m.provider === 'local_openai' &&
      /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(m.endpoint || '')
  );

  return (
    <div className="space-y-6">
      {/* Honest Cloud Preview vs Local Laptop Ollama Explanation */}
      {hasOfflineLocal && (
        <div className="glass-card rounded-2xl p-5 border-blue-500/30 space-y-4">
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5 text-[13px] text-slate-300 leading-relaxed">
              <div className="font-semibold text-white">
                Why <code className="font-mono text-purple-300">localhost:11434/v1</code> Cannot Connect in This Web Preview
              </div>
              <p className="text-slate-400">
                This app runs inside a <span className="text-white">cloud server</span>, so <code className="font-mono text-purple-300">localhost</code> points
                to the cloud container (not your laptop). To use AI right now, pick any of the 3 real options below:
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[12.5px]">
            <div className="rounded-xl bg-[#0B0D13] border border-white/[0.08] p-3.5 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="font-semibold text-white">1. Use Gemini Cloud (Instant)</div>
                <p className="text-slate-400 leading-snug">
                  Works immediately inside this preview with zero setup.
                </p>
              </div>
              <button
                type="button"
                disabled={activatingGemini}
                onClick={() => void handleUseGeminiNow()}
                className="w-full px-3 py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white font-medium flex items-center justify-center gap-1.5"
              >
                {activatingGemini ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Enable Gemini Now
              </button>
            </div>

            <div className="rounded-xl bg-[#0B0D13] border border-white/[0.08] p-3.5 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="font-semibold text-white">2. Free 15 GB Colab Qwen</div>
                <p className="text-slate-400 leading-snug">
                  Run <code className="font-mono text-purple-300">qwen3.5:4b</code> free on Google Colab GPU via MCP tunnel.
                </p>
              </div>
              <Link
                to="/colab"
                className="w-full px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-white font-medium flex items-center justify-center gap-1.5"
              >
                <Cloud className="w-3.5 h-3.5 text-blue-400" />
                Open Colab 15 GB MCP
              </Link>
            </div>

            <div className="rounded-xl bg-[#0B0D13] border border-white/[0.08] p-3.5 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="font-semibold text-white">3. Run Ollama on Your PC</div>
                <p className="text-slate-400 leading-snug">
                  Export to VS Code to use local <code className="font-mono text-purple-300">localhost:11434/v1</code>, or tunnel it:
                </p>
                <code className="block text-[11px] font-mono text-purple-300 bg-black/40 rounded px-2 py-1 overflow-x-auto whitespace-nowrap">
                  cloudflared tunnel --url http://localhost:11434
                </code>
              </div>
              <a
                href="/api/export/bundle"
                className="w-full px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-white font-medium flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Export VS Code ZIP
              </a>
            </div>
          </div>
        </div>
      )}

      <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-[var(--font-display)] font-semibold text-[15px] text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" /> Intel i5 / 8 GB RAM Single-Model
            Protection
          </h2>
          <p className="text-[12.5px] text-slate-400">
            Runs Qwen 3.5 4B first, releases context before optionally invoking Gemma 4 E4B Q4_0,
            and falls back cleanly to Gemini only when enabled. Never loads both local models
            simultaneously.
          </p>
        </div>
        <label className="flex items-center gap-2 text-[13px] text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={state?.settings.singleLocalModelMode ?? true}
            onChange={(e) => void saveSettings({ singleLocalModelMode: e.target.checked })}
            className="accent-purple-500"
          />
          Single-Model Mode
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {(state?.modelConfigs ?? []).map((m) => (
          <ModelCard key={m.id} model={m} onSave={updateModelConfig} onTest={handleTest} />
        ))}
      </div>
    </div>
  );
}
