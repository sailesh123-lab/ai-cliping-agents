import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Clapperboard,
  Clock3,
  Film,
  Flame,
  FileVideo,
  Send,
  ShieldCheck,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import gamingHero from '../assets/images/gaming_agent_hero_1798094157599.jpg';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useStudio } from '../context/StudioContext';
import { formatTime, relativeDate } from '../utils/media';

const QUICK_COMMANDS = [
  'Find 5 GTA 6 Hindi gaming videos',
  'Find 5 funny moments between 20 and 45 seconds',
  'Search GTA 5 unexpected NPC reactions Hindi',
  'Pick the 3 highest-retention clips from my latest video',
];

const SHORTCUTS = [
  {
    to: '/hook-timeline',
    title: 'Hook Timeline',
    desc: 'Find best moments from any video URL',
    icon: Clock3,
  },
  {
    to: '/pipeline',
    title: 'Review Pipeline',
    desc: 'Rights-gated Supabase & Ollama queue',
    icon: ShieldCheck,
  },
  {
    to: '/stories',
    title: '2D Story Studio',
    desc: 'Build narrated vertical story reels',
    icon: Clapperboard,
  },
  {
    to: '/growth',
    title: 'Viral & Monetize',
    desc: 'Hooks, titles, and posting plans',
    icon: TrendingUp,
  },
];

export function DashboardView() {
  const { state, sendAgentCommand, toast } = useStudio();
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const navigate = useNavigate();

  const w = preferences.widgets;
  const displayName = user?.displayName?.split(' ')[0] || '';
  const greetingPrefix =
    preferences.language === 'hindi'
      ? displayName
        ? `नमस्ते ${displayName}`
        : 'नमस्ते'
      : preferences.language === 'hinglish'
      ? displayName
        ? `Welcome back, ${displayName} — chalo naya clip banate hain`
        : 'Chalo naya viral clip banate hain'
      : displayName
      ? `Welcome back, ${displayName}`
      : 'Broadcast Editing Workspace';

  const handleLaunch = async (cmdText?: string) => {
    const command = (cmdText ?? prompt).trim();
    if (!command || running) return;
    setRunning(true);
    try {
      await sendAgentCommand(command);
      setPrompt('');
      navigate('/agent');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to start agent.', 'error');
    } finally {
      setRunning(false);
    }
  };

  const discoveredCount = state?.discoveredVideos.length ?? 0;
  const mediaCount = state?.media.length ?? 0;
  const transcriptCount = state?.transcripts.length ?? 0;
  const candidateCount = state?.candidates.length ?? 0;
  const approvedCount = state?.candidates.filter((c) => c.status === 'approved').length ?? 0;
  const exportCount = state?.exportedClips.length ?? 0;

  const kpis = [
    {
      label: 'Discovered Videos',
      value: discoveredCount,
      sub: `${state?.channels.length ?? 0} tracked channels`,
      to: '/discover',
    },
    {
      label: 'Authorized Media',
      value: mediaCount,
      sub: `${transcriptCount} transcripts ready`,
      to: '/library',
    },
    {
      label: 'Clip Candidates',
      value: candidateCount,
      sub: `${approvedCount} approved for export`,
      to: '/candidates',
    },
    {
      label: 'Exported MP4s',
      value: exportCount,
      sub: state?.integrations?.ffmpegAvailable ? 'FFmpeg ready' : 'FFmpeg not installed',
      to: '/exports',
    },
  ];

  const pipelineChartData = useMemo(
    () => [
      { stage: 'Discovered', count: discoveredCount, accent: false },
      { stage: 'Media', count: mediaCount, accent: false },
      { stage: 'Transcripts', count: transcriptCount, accent: false },
      { stage: 'Candidates', count: candidateCount, accent: true },
      { stage: 'Approved', count: approvedCount, accent: true },
      { stage: 'Exports', count: exportCount, accent: true },
    ],
    [discoveredCount, mediaCount, transcriptCount, candidateCount, approvedCount, exportCount]
  );

  const recentRuns = state?.agentRuns.slice(0, 5) ?? [];
  const topCandidates = [...(state?.candidates ?? [])]
    .sort((a, b) => b.viralScore - a.viralScore)
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Top Split Hero */}
      {w.showHero && (
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 rounded-2xl glass-card p-5 sm:p-8 flex flex-col justify-between gap-5 sm:gap-6">
          <div className="space-y-2.5 sm:space-y-3">
            <div className="text-[12px] font-medium text-accent">
              {greetingPrefix} · Shorts &amp; Long-Form
            </div>
            <h2
              className="font-[var(--font-display)] text-[1.6rem] sm:text-4xl font-bold text-[var(--app-text)] tracking-tight leading-[1.12]"
              style={{ textWrap: 'balance' }}
            >
              Find, review, and cut high-retention clips in one studio
            </h2>
            <p className="text-[13.5px] sm:text-[14.5px] text-[var(--app-text-muted)] leading-relaxed max-w-xl">
              Run discovery commands, verify source permissions in the Review Pipeline, score moments
              from transcripts, and render crisp 9:16 exports.
            </p>
          </div>

          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleLaunch();
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="flex-1 relative">
                <Bot className="w-4 h-4 text-[var(--app-text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder='Ask the agent: "Find 5 GTA 6 Hindi gaming videos"...'
                  className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] focus:border-[var(--app-accent)] focus:outline-none text-[15px] sm:text-[13.5px] text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)] transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={running || !prompt.trim()}
                className="min-h-[46px] px-5 py-2.5 rounded-xl btn-accent disabled:opacity-50 text-[13.5px] font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                {running ? 'Running…' : 'Run Command'}
              </button>
            </form>

            <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-0.5 -mx-1 px-1">
              {QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={running}
                  onClick={() => void handleLaunch(cmd)}
                  className="text-[12px] text-[var(--app-text-muted)] hover:text-[var(--app-text)] bg-[var(--app-elevated)]/70 hover:bg-[var(--app-elevated)] border border-[var(--app-border)] rounded-lg px-3 py-2 transition-colors text-left whitespace-nowrap sm:whitespace-normal shrink-0 sm:shrink"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Visual Anchor Card */}
        <div className="lg:col-span-5 relative overflow-hidden rounded-2xl border border-white/[0.08] min-h-[220px] sm:min-h-[260px] flex flex-col justify-end">
          <img
            src={gamingHero}
            alt="Video editing workstation showing timeline and clips"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/65 to-transparent" />
          <div className="relative z-10 p-5 sm:p-6 space-y-3.5 sm:space-y-4">
            <div className="space-y-1">
              <div className="text-[12px] text-zinc-300 font-medium">Review-First Workflow</div>
              <div className="font-[var(--font-display)] text-[17px] sm:text-lg font-semibold text-white leading-snug">
                Keep source rights verified before every render
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/pipeline"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-[13px] font-semibold transition-colors whitespace-nowrap"
              >
                Open Review Pipeline
                <ArrowUpRight className="w-4 h-4" />
              </Link>
              <Link
                to="/library"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-black/55 hover:bg-black/75 border border-white/15 text-white text-[13px] font-medium transition-colors whitespace-nowrap backdrop-blur-sm"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Video
              </Link>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Responsive 2×2 Mobile / 4-Column Desktop KPI Cards */}
      {w.showKpis && (
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map(({ label, value, sub, to }) => (
          <Link
            key={label}
            to={to}
            className="rounded-2xl glass-card p-4 sm:p-5 flex flex-col justify-between gap-1.5 hover:bg-[var(--app-elevated)]/60 transition-colors group min-w-0"
          >
            <div className="flex items-center justify-between gap-1 text-[11.5px] sm:text-[12.5px] text-[var(--app-text-muted)]">
              <span className="truncate">{label}</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-[var(--app-text-subtle)] group-hover:text-accent transition-colors" />
            </div>
            <div className="num-tab text-2xl sm:text-3xl font-bold text-[var(--app-text)] tracking-tight">{value}</div>
            <div className="text-[11px] sm:text-[12px] text-[var(--app-text-subtle)] truncate">{sub}</div>
          </Link>
        ))}
      </section>
      )}

      {/* Analytics + Quick Shortcuts */}
      {(w.showPipelineChart || w.showShortcuts) && (
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {w.showPipelineChart && (
        <div className={`${w.showShortcuts ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-xl glass-card p-5 sm:p-6 space-y-4`}>
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h3 className="font-[var(--font-display)] text-[15px] font-semibold text-[var(--app-text)]">
                Studio Pipeline Breakdown
              </h3>
              <p className="text-[12.5px] text-zinc-500 mt-0.5">
                Live item counts across every production stage
              </p>
            </div>
            <Link
              to="/candidates"
              className="text-[12.5px] text-accent hover:opacity-80 whitespace-nowrap shrink-0"
            >
              Inspect clips
            </Link>
          </div>

          <div className="h-[210px] sm:h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pipelineChartData} margin={{ top: 8, right: 4, left: -26, bottom: 0 }}>
                <XAxis
                  dataKey="stage"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--app-text-muted)', fontSize: 11 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--app-text-subtle)', fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--app-elevated)', opacity: 0.45 }}
                  contentStyle={{
                    backgroundColor: 'var(--app-surface)',
                    border: '1px solid var(--app-border)',
                    borderRadius: '12px',
                    color: 'var(--app-text)',
                    fontSize: '12px',
                    boxShadow: '0 8px 24px -10px rgba(0,0,0,0.25)',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {pipelineChartData.map((entry) => (
                    <Cell
                      key={entry.stage}
                      fill={entry.accent ? 'var(--app-accent)' : 'var(--app-text-subtle)'}
                      fillOpacity={entry.accent ? 1 : 0.4}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        )}

        {w.showShortcuts && (
        <div className={`${w.showPipelineChart ? 'lg:col-span-4' : 'lg:col-span-12'} rounded-xl glass-card p-5 sm:p-6 flex flex-col justify-between gap-4`}>
          <h3 className="font-[var(--font-display)] text-[15px] font-semibold text-[var(--app-text)]">
            Studio Shortcuts
          </h3>
          <div className="divide-y divide-[var(--app-border)] -mx-1">
            {SHORTCUTS.map(({ to, title, desc, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="flex items-center gap-3 py-3 px-1 hover:bg-[var(--app-elevated)]/60 rounded-md transition-colors group"
              >
                <Icon className="w-4 h-4 text-[var(--app-text-muted)] group-hover:text-accent shrink-0 transition-colors" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium text-[var(--app-text)] truncate">{title}</div>
                  <div className="text-[12px] text-[var(--app-text-subtle)] truncate">{desc}</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--app-text-subtle)] group-hover:text-accent shrink-0 transition-colors" />
              </Link>
            ))}
          </div>
        </div>
        )}
      </section>
      )}

      {/* Bottom Activity Split */}
      {(w.showRecentRuns || w.showTopCandidates) && (
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Agent Runs */}
        {w.showRecentRuns && (
        <div className={`${w.showTopCandidates ? '' : 'lg:col-span-2'} rounded-xl glass-card p-5 sm:p-6 space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-[var(--app-text)]">
              Recent Agent Runs
            </h3>
            <Link
              to="/agent"
              className="text-[12.5px] text-accent hover:opacity-80 flex items-center gap-1"
            >
              Open Agent <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {recentRuns.length === 0 ? (
            <div className="py-8 text-center space-y-3 border-t border-[var(--app-border)]">
              <FileVideo className="w-6 h-6 text-[var(--app-text-subtle)] mx-auto" />
              <p className="text-[13px] text-[var(--app-text-muted)]">
                No agent runs yet. Enter a command above or upload a video to begin.
              </p>
              <Link
                to="/library"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-[12.5px] font-medium text-[var(--app-text)] transition-colors"
              >
                <Upload className="w-3.5 h-3.5" /> Upload Video
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[var(--app-border)]">
              {recentRuns.map((run) => (
                <div key={run.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[13.5px] font-medium text-[var(--app-text)] truncate">
                      {run.command}
                    </div>
                    <div className="text-[12px] text-[var(--app-text-subtle)] line-clamp-1">{run.summary}</div>
                  </div>
                  <div className="text-right shrink-0 space-y-0.5">
                    <div
                      className={`text-[12px] font-medium capitalize ${
                        run.status === 'completed'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : run.status === 'failed'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {run.status.replace('_', ' ')}
                    </div>
                    <div className="text-[11px] text-[var(--app-text-subtle)] num-tab">{relativeDate(run.createdAt)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        )}

        {/* Top Scored Clips */}
        {w.showTopCandidates && (
        <div className={`${w.showRecentRuns ? '' : 'lg:col-span-2'} rounded-xl glass-card p-5 sm:p-6 space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-[var(--app-text)]">
              Top Scored Clips
            </h3>
            <Link
              to="/candidates"
              className="text-[12.5px] text-accent hover:opacity-80 flex items-center gap-1"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {topCandidates.length === 0 ? (
            <div className="py-8 text-center space-y-3 border-t border-[var(--app-border)]">
              <Flame className="w-6 h-6 text-[var(--app-text-subtle)] mx-auto" />
              <p className="text-[13px] text-[var(--app-text-muted)]">
                Analyze a transcript or video to surface ranked clip candidates.
              </p>
              <Link
                to="/exports"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-[12.5px] font-medium text-[var(--app-text)] transition-colors"
              >
                <Film className="w-3.5 h-3.5" /> View Exports
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[var(--app-border)]">
              {topCandidates.map((c) => (
                <Link
                  key={c.id}
                  to="/candidates"
                  className="py-3 flex items-center justify-between gap-4 hover:bg-[var(--app-elevated)]/60 rounded-md px-1 -mx-1 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[13.5px] font-medium text-[var(--app-text)] truncate">{c.title}</div>
                    <div className="text-[12px] text-[var(--app-text-subtle)] num-tab">
                      {formatTime(c.startSec)} – {formatTime(c.endSec)} · {c.category}
                    </div>
                  </div>
                  <span
                    className={`num-tab text-[14px] font-semibold shrink-0 ${
                      c.viralScore >= 80
                        ? 'text-accent'
                        : c.viralScore >= 60
                        ? 'text-amber-300'
                        : 'text-zinc-400'
                    }`}
                  >
                    {c.viralScore}/100
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
        )}
      </section>
      )}
    </div>
  );
}
