import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  FileText,
  Flame,
  Gamepad2,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  StopCircle,
  Upload,
  Wand2,
  Youtube,
} from 'lucide-react';
import { ChannelAnalysisPanel } from '../components/ChannelAnalysisPanel';
import { VizardQuickClipper } from '../components/VizardQuickClipper';
import { useStudio } from '../context/StudioContext';
import type { AgentTaskStep, LanguageOption } from '../types';
import { formatTime, scoreTone } from '../utils/media';

const EXAMPLE_COMMANDS = [
  'Find 5 GTA 6 Hindi gaming videos',
  'Search YouTube for GTA 5 funny NPC moments',
  'Find 5 funny moments between 20 and 45 seconds from this video',
  'Analyze this video and give me the 3 most viral-worthy clips',
];

function stepIcon(status: AgentTaskStep['status']) {
  if (status === 'completed') return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
  if (status === 'failed') return <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />;
  if (status === 'needs_input') return <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />;
  if (status === 'running') return <Loader2 className="w-4 h-4 text-purple-400 animate-spin shrink-0" />;
  return <StopCircle className="w-4 h-4 text-slate-500 shrink-0" />;
}

export function AgentChatView() {
  const {
    state,
    activeMediaId,
    setActiveMediaId,
    sendAgentCommand,
    importTranscript,
    cancelAgentRun,
    toast,
  } = useStudio();
  const [activeTab, setActiveTab] = useState<'quick' | 'channel' | 'chat'>('quick');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  // Inline quick transcript import modal inside chat when source is needed
  const [showQuickImport, setShowQuickImport] = useState(false);
  const [trTitle, setTrTitle] = useState('');
  const [trLang, setTrLang] = useState<LanguageOption>('hinglish');
  const [trText, setTrText] = useState('');
  const [trAuthorized, setTrAuthorized] = useState(false);
  const [importing, setImporting] = useState(false);

  const runCommand = async (text: string, overrideMediaId?: string) => {
    const cmd = text.trim();
    if (!cmd || busy) return;
    setBusy(true);
    try {
      await sendAgentCommand(cmd, overrideMediaId ?? (activeMediaId || undefined));
      setInput('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Agent command failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickImportAndRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trAuthorized) {
      toast('Please confirm you have permission to analyze this transcript.', 'error');
      return;
    }
    setImporting(true);
    try {
      const res = await importTranscript({
        title: trTitle.trim() || 'Authorized Gaming Transcript',
        content: trText.trim(),
        format: trText.includes('-->') ? 'srt' : 'text',
        language: trLang,
        authorizedSource: true,
        ownershipNote: 'Quick inline import from AI Clip Agent.',
      });
      setShowQuickImport(false);
      setTrTitle('');
      setTrText('');
      setTrAuthorized(false);
      await runCommand('Analyze this video and find the 5 best clips between 20 and 45 seconds.', res.media.id);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Transcript import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const latestRun = state?.agentRuns[0];
  const hasAuthorizedMedia = (state?.media?.length ?? 0) > 0;

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl glass-card w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('quick')}
          className={`min-h-[42px] px-4 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer flex-1 sm:flex-initial justify-center ${
            activeTab === 'quick'
              ? 'shadow-sm'
              : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
          }`}
          style={
            activeTab === 'quick'
              ? { background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }
              : undefined
          }
        >
          <Wand2 className="w-4 h-4 shrink-0" />
          <span>Quick Clip Studio</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('channel')}
          className={`min-h-[42px] px-4 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer flex-1 sm:flex-initial justify-center ${
            activeTab === 'channel'
              ? 'shadow-sm'
              : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
          }`}
          style={
            activeTab === 'channel'
              ? { background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }
              : undefined
          }
        >
          <Youtube className="w-4 h-4 shrink-0" />
          <span>Channel Analyzer</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`min-h-[42px] px-4 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer flex-1 sm:flex-initial justify-center ${
            activeTab === 'chat'
              ? 'shadow-sm'
              : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
          }`}
          style={
            activeTab === 'chat'
              ? { background: 'var(--app-accent)', color: 'var(--app-accent-fg)' }
              : undefined
          }
        >
          <Bot className="w-4 h-4 shrink-0" />
          <span>Orchestrator Chat</span>
        </button>
      </div>

      {activeTab === 'quick' ? (
        <VizardQuickClipper />
      ) : activeTab === 'channel' ? (
        <ChannelAnalysisPanel />
      ) : (
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      {/* Chat Conversation */}
      <div className="xl:col-span-2 flex flex-col glass-card rounded-2xl overflow-hidden min-h-[620px] max-h-[80vh]">
        <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bot className="w-4 h-4 text-purple-400" />
            <span className="font-semibold text-[14px] text-white">Master Orchestrator Agent</span>
          </div>
          <div className="flex items-center gap-2 text-[12px]">
            <span className="text-slate-400">Active Source:</span>
            <select
              value={activeMediaId ?? ''}
              onChange={(e) => setActiveMediaId(e.target.value || null)}
              className="bg-[#0B0D13] border border-white/[0.1] rounded-lg px-2.5 py-1 text-slate-200 max-w-[200px]"
            >
              <option value="">
                {hasAuthorizedMedia ? 'Auto-select authorized' : 'None uploaded yet'}
              </option>
              {(state?.media ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.filename}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {(state?.chatMessages ?? []).map((msg) => {
            const linkedVideos = (msg.discoveredVideoIds ?? [])
              .map((id) => state?.discoveredVideos.find((v) => v.id === id))
              .filter(Boolean);
            const linkedCands = (msg.candidateIds ?? [])
              .map((id) => state?.candidates.find((c) => c.id === id))
              .filter(Boolean);

            return (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-4 py-3 text-[13.5px] space-y-3 ${
                    msg.role === 'user'
                      ? 'bg-[#8B5CF6]/20 border border-[#8B5CF6]/35 text-white'
                      : 'bg-white/[0.04] border border-white/[0.08] text-slate-200'
                  }`}
                >
                  <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>

                  {msg.permissionPrompt && (
                    <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 p-3 space-y-2.5">
                      <div className="flex items-start gap-2 text-[12.5px] text-amber-200">
                        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          <strong>Rights Check (Not a Crash):</strong> {msg.permissionPrompt.message}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          to="/library"
                          className="inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 text-amber-100"
                        >
                          <Upload className="w-3.5 h-3.5" /> Upload Authorized Video
                        </Link>
                        <button
                          type="button"
                          onClick={() => setShowQuickImport(true)}
                          className="inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white"
                        >
                          <FileText className="w-3.5 h-3.5" /> Paste Transcript / SRT Here
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runCommand('Find 5 GTA 6 Hindi gaming videos')}
                          className="inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 text-blue-200"
                        >
                          <Gamepad2 className="w-3.5 h-3.5" /> Just Search YouTube Videos
                        </button>
                      </div>
                    </div>
                  )}

                  {linkedVideos.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="text-[11.5px] uppercase tracking-wider text-slate-400">
                        Discovered YouTube Links
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {linkedVideos.map((v) =>
                          v ? (
                            <a
                              key={v.id}
                              href={v.youtubeUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="flex gap-2.5 p-2 rounded-lg bg-[#0B0D13] border border-white/[0.07] hover:border-blue-400/40 transition-colors"
                            >
                              {v.thumbnailUrl && (
                                <img
                                  src={v.thumbnailUrl}
                                  alt=""
                                  className="w-16 h-10 object-cover rounded shrink-0"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="text-[12px] font-medium text-white line-clamp-1">
                                  {v.title}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                                  {v.channelName}
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </div>
                              </div>
                            </a>
                          ) : null
                        )}
                      </div>
                    </div>
                  )}

                  {linkedCands.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between text-[11.5px] uppercase tracking-wider text-slate-400">
                        <span>Scored Clip Candidates</span>
                        <Link to="/candidates" className="text-purple-300 normal-case">
                          Open all
                        </Link>
                      </div>
                      <div className="space-y-1.5">
                        {linkedCands.map((c) =>
                          c ? (
                            <Link
                              key={c.id}
                              to="/candidates"
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0B0D13] border border-white/[0.07] hover:border-purple-400/40"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <Flame className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                                <span className="text-[12.5px] text-white truncate">{c.title}</span>
                              </div>
                              <span className={`num-tab text-[12px] font-semibold ${scoreTone(c.viralScore)}`}>
                                {c.viralScore}/100 · {formatTime(c.startSec)}–{formatTime(c.endSec)}
                              </span>
                            </Link>
                          ) : null
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {busy && (
            <div className="flex items-center gap-2.5 text-[13px] text-purple-300 px-3 py-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Master Orchestrator is dispatching specialist agents…
            </div>
          )}
        </div>

        {/* Inline Quick Transcript / SRT Importer */}
        {showQuickImport && (
          <form
            onSubmit={handleQuickImportAndRun}
            className="p-4 border-t border-amber-500/25 bg-[#0D1018] space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-white">
                Quick Authorized Transcript / SRT Import
              </span>
              <button
                type="button"
                onClick={() => setShowQuickImport(false)}
                className="text-[12px] text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={trTitle}
                onChange={(e) => setTrTitle(e.target.value)}
                placeholder="Session title (e.g. GTA 6 Funny Run)"
                className="sm:col-span-2 bg-[#08090D] border border-white/[0.12] rounded-lg px-3 py-1.5 text-[12.5px] text-white"
              />
              <select
                value={trLang}
                onChange={(e) => setTrLang(e.target.value as LanguageOption)}
                className="bg-[#08090D] border border-white/[0.12] rounded-lg px-2.5 py-1.5 text-[12.5px] text-white"
              >
                <option value="hinglish">Hinglish</option>
                <option value="hindi">Hindi</option>
                <option value="english">English</option>
                <option value="auto">Auto</option>
              </select>
            </div>
            <textarea
              rows={4}
              required
              value={trText}
              onChange={(e) => setTrText(e.target.value)}
              placeholder="Paste timestamped SRT subtitles or Hindi/Hinglish gameplay dialogue…"
              className="w-full bg-[#08090D] border border-white/[0.12] rounded-lg p-2.5 text-[12px] font-mono text-white"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[12px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trAuthorized}
                  onChange={(e) => setTrAuthorized(e.target.checked)}
                  className="accent-purple-500"
                />
                I confirm I have permission to analyze this transcript
              </label>
              <button
                type="submit"
                disabled={importing || !trText.trim()}
                className="px-4 py-1.5 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-[12.5px] font-medium"
              >
                {importing ? 'Importing & Analyzing…' : 'Import & Analyze Clips'}
              </button>
            </div>
          </form>
        )}

        {/* Example Commands + Input */}
        <div className="p-4 border-t border-white/[0.07] bg-[#0B0D13]/60 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_COMMANDS.slice(0, 4).map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={busy}
                onClick={() => void runCommand(cmd)}
                className="text-[11.5px] px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-slate-300 truncate max-w-[300px]"
              >
                {cmd}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runCommand(input);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Give the agent a natural language instruction…"
              className="flex-1 bg-[#08090D] border border-white/[0.12] focus:border-[#8B5CF6] focus:outline-none rounded-xl px-4 py-2.5 text-[13.5px] text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-[13px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" /> Send
            </button>
          </form>
        </div>
      </div>

      {/* Live Multi-Agent Step Tracker */}
      <aside className="space-y-4">
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-white">
              Agent Execution Trace
            </h3>
            {latestRun && latestRun.status === 'running' && (
              <button
                type="button"
                onClick={() => void cancelAgentRun(latestRun.id)}
                className="text-[12px] text-red-400 hover:text-red-300"
              >
                Cancel
              </button>
            )}
          </div>

          {!latestRun ? (
            <p className="text-[13px] text-slate-400">
              Send a command to inspect each specialist agent, tool invocation, progress, and honest
              error/retry state.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="capitalize font-medium text-slate-200">
                    {latestRun.status.replace('_', ' ')}
                  </span>
                  <span className="num-tab text-slate-400">{latestRun.progress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      latestRun.status === 'failed'
                        ? 'bg-red-500'
                        : latestRun.status === 'needs_source'
                        ? 'bg-amber-400'
                        : 'bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6]'
                    }`}
                    style={{ width: `${Math.max(8, latestRun.progress)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-3">
                {latestRun.steps.map((st) => (
                  <div
                    key={st.id}
                    className="rounded-xl bg-[#0B0D13] border border-white/[0.07] p-3 space-y-1.5"
                  >
                    <div className="flex items-start gap-2">
                      {stepIcon(st.status)}
                      <div className="min-w-0 flex-1">
                        <div className="text-[12.5px] font-medium text-white">{st.agent}</div>
                        <div className="text-[11px] font-mono text-purple-300 truncate">{st.tool}</div>
                      </div>
                      <span className="num-tab text-[11px] text-slate-400">{st.progress}%</span>
                    </div>
                    <p className="text-[12px] text-slate-300 leading-snug">{st.detail}</p>
                    {st.errorMessage && (
                      <p className="text-[11.5px] text-red-400 leading-snug">{st.errorMessage}</p>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void runCommand(latestRun.command)}
                className="w-full py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-[12.5px] text-slate-200 flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Retry Last Command
              </button>
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-2 text-[12.5px]">
          <div className="font-semibold text-white">7 Specialist Agents</div>
          <ul className="space-y-1 text-slate-400">
            <li>1. Master Orchestrator</li>
            <li>2. Internet Research (YouTube v3 + Tavily)</li>
            <li>3. Video Ingestion (Authorization Gate)</li>
            <li>4. Transcription (Hindi/Hinglish Preserved)</li>
            <li>5. Clip Intelligence (Qwen 3.5 / Gemma / Gemini)</li>
            <li>6. Virality Evaluation (100-pt Rubric)</li>
            <li>7. Clip Production (Real FFmpeg MP4)</li>
          </ul>
        </div>
      </aside>
    </div>
      )}
    </div>
  );
}
