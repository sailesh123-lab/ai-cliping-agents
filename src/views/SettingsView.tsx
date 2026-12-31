import { useEffect, useState } from 'react';
import { Download, FileCode2, Save } from 'lucide-react';
import { UserCustomizationPanel } from '../components/UserCustomizationPanel';
import { useStudio } from '../context/StudioContext';
import type { BlueprintFileInfo, SystemSettings } from '../types';
import { formatBytes } from '../utils/media';

export function SettingsView() {
  const { state, saveSettings, toast } = useStudio();
  const [draft, setDraft] = useState<SystemSettings | null>(state?.settings ?? null);
  const [saving, setSaving] = useState(false);

  const [files, setFiles] = useState<BlueprintFileInfo[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [fileContent, setFileContent] = useState<string>('');

  useEffect(() => {
    if (state?.settings) setDraft(state.settings);
  }, [state?.settings]);

  useEffect(() => {
    fetch('/api/export/files')
      .then((r) => r.json())
      .then((d: { files?: BlueprintFileInfo[] }) => setFiles(d.files ?? []))
      .catch(() => {});
  }, []);

  const loadBlueprintFile = async (p: string) => {
    setSelectedPath(p);
    try {
      const res = await fetch(`/api/export/file?path=${encodeURIComponent(p)}`);
      const data = (await res.json()) as { content?: string };
      setFileContent(data.content ?? '');
    } catch {
      toast('Could not load blueprint file.', 'error');
    }
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await saveSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  if (!draft) {
    return (
      <div className="space-y-6">
        <UserCustomizationPanel />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <UserCustomizationPanel />

      {/* System & 8 GB RAM Tuning */}
      <div className="glass-card rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-[var(--font-display)] font-semibold text-[15px] text-[var(--app-text)]">
              Performance &amp; Intel i5 / 8 GB RAM Defaults
            </h2>
            <p className="text-[12.5px] text-[var(--app-text-muted)]">
              Tunes local model concurrency, FFmpeg speed preset, upload limits, and transcript chunk
              size.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-4 py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-[13px] font-medium flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" /> Save Settings
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-[12.5px]">
          <label className="space-y-1 text-slate-400">
            <div>Whisper Model (Python Backend)</div>
            <select
              value={draft.whisperModel}
              onChange={(e) =>
                setDraft({ ...draft, whisperModel: e.target.value as SystemSettings['whisperModel'] })
              }
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
            >
              <option value="tiny">tiny (fastest)</option>
              <option value="base">base (recommended for 8 GB)</option>
              <option value="small">small (higher accuracy)</option>
            </select>
          </label>

          <label className="space-y-1 text-slate-400">
            <div>FFmpeg Preset</div>
            <select
              value={draft.ffmpegPreset}
              onChange={(e) =>
                setDraft({ ...draft, ffmpegPreset: e.target.value as SystemSettings['ffmpegPreset'] })
              }
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
            >
              <option value="ultrafast">ultrafast</option>
              <option value="veryfast">veryfast (balanced)</option>
              <option value="fast">fast</option>
            </select>
          </label>

          <label className="space-y-1 text-slate-400">
            <div>Default Aspect Ratio</div>
            <select
              value={draft.defaultAspectRatio}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  defaultAspectRatio: e.target.value as SystemSettings['defaultAspectRatio'],
                })
              }
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
            >
              <option value="9:16">9:16 (YouTube Shorts)</option>
              <option value="16:9">16:9 (Landscape)</option>
              <option value="1:1">1:1 (Square)</option>
            </select>
          </label>

          <label className="space-y-1 text-slate-400">
            <div>Transcript Chunk Chars</div>
            <input
              type="number"
              min={1500}
              max={12000}
              value={draft.transcriptChunkChars}
              onChange={(e) =>
                setDraft({ ...draft, transcriptChunkChars: Number(e.target.value) || 4200 })
              }
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 num-tab text-white"
            />
          </label>

          <label className="space-y-1 text-slate-400">
            <div>Max Concurrent Jobs</div>
            <input
              type="number"
              min={1}
              max={4}
              value={draft.maxConcurrentJobs}
              onChange={(e) =>
                setDraft({ ...draft, maxConcurrentJobs: Math.max(1, Number(e.target.value) || 1) })
              }
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 num-tab text-white"
            />
          </label>

          <label className="space-y-1 text-slate-400">
            <div>Max Upload Size (MB)</div>
            <input
              type="number"
              min={50}
              max={2048}
              value={draft.maxUploadMb}
              onChange={(e) => setDraft({ ...draft, maxUploadMb: Number(e.target.value) || 512 })}
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 num-tab text-white"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-[13px] text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.singleLocalModelMode}
            onChange={(e) => setDraft({ ...draft, singleLocalModelMode: e.target.checked })}
            className="accent-purple-500"
          />
          Keep Single-Local-Model Mode enabled (recommended for 8 GB RAM laptops)
        </label>
      </div>

      {/* VS Code Companion Export Browser */}
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-white flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-blue-400" /> VS Code Companion Stack (Python FastAPI
              + Supabase + Tauri 2)
            </h3>
            <p className="text-[12.5px] text-slate-400">
              Inspect bundled local backend files or download the complete ZIP package.
            </p>
          </div>
          <a
            href="/api/export/bundle"
            className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-[13px] font-medium flex items-center gap-2"
          >
            <Download className="w-4 h-4" /> Download Project ZIP
          </a>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-[#08090D] border border-white/[0.08] rounded-xl max-h-80 overflow-y-auto divide-y divide-white/[0.05]">
            {files.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => void loadBlueprintFile(f.path)}
                className={`w-full text-left px-3 py-2 text-[12px] hover:bg-white/[0.04] ${
                  selectedPath === f.path ? 'bg-[#8B5CF6]/15 text-white' : 'text-slate-300'
                }`}
              >
                <div className="font-mono truncate">{f.path}</div>
                <div className="text-[11px] text-slate-500">
                  {f.group} · {formatBytes(f.sizeBytes)}
                </div>
              </button>
            ))}
          </div>

          <pre className="lg:col-span-2 bg-[#08090D] border border-white/[0.08] rounded-xl p-4 text-[11.5px] font-mono text-slate-200 max-h-80 overflow-auto whitespace-pre">
            {fileContent || 'Select a file on the left to inspect its contents.'}
          </pre>
        </div>
      </div>
    </div>
  );
}
