import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { getStudioThemeById } from '../constants/themes';
import { useAuth } from '../context/AuthContext';

interface AdminStatsResponse {
  adminGateConfigured: boolean;
  totals: {
    preferenceProfiles: number;
    projects: number;
    discoveredVideos: number;
    media: number;
    transcripts: number;
    candidates: number;
    exportedClips: number;
    stories: number;
    agentRuns: number;
    channels: number;
  };
  themeAdoption: Array<{ themeId: string; count: number }>;
  languageAdoption: Array<{ language: string; count: number }>;
  profiles: Array<{
    id: string;
    themeId: string;
    themeMode: string;
    language: string;
    sidebarPosition: string;
    updatedAt: string | null;
  }>;
}

export function AdminView() {
  const { user } = useAuth();
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers: Record<string, string> = {};
      if (user?.email) {
        headers['x-admin-email'] = user.email;
      }
      const res = await fetch('/api/user/admin/stats', { headers });
      const data = (await res.json()) as AdminStatsResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to load admin stats.');
        setStats(null);
      } else {
        setStats(data);
      }
    } catch {
      setError('Could not connect to admin stats endpoint.');
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, [user?.email]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const chartData = (stats?.themeAdoption ?? []).map((item) => ({
    name: getStudioThemeById(item.themeId).name,
    count: item.count,
  }));

  return (
    <div className="space-y-6">
      <section className="glass-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-accent">
            <ShieldCheck className="w-4 h-4" />
            <span>Admin Overview</span>
          </div>
          <h2 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-[var(--app-text)]">
            Workspace usage &amp; profile analytics
          </h2>
          <p className="text-xs text-[var(--app-text-muted)] max-w-2xl">
            Live metrics aggregated directly from server storage. Set{' '}
            <code className="num-tab text-[var(--app-text)]">ADMIN_EMAILS</code> as a comma-separated
            environment variable on Render to restrict this page to specific admin accounts.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadStats()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-sm font-medium text-[var(--app-text)] shrink-0 self-start"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </section>

      {error && (
        <div className="glass-card rounded-2xl p-5 border-rose-500/40 flex items-start gap-3 text-sm text-rose-500">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold">Admin access check failed</div>
            <div className="text-xs text-[var(--app-text-muted)]">{error}</div>
          </div>
        </div>
      )}

      {stats && (
        <>
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Saved Profiles', value: stats.totals.preferenceProfiles },
              { label: 'Uploaded Media', value: stats.totals.media },
              { label: 'Clip Candidates', value: stats.totals.candidates },
              { label: 'Transcripts', value: stats.totals.transcripts },
              { label: 'Exported Clips', value: stats.totals.exportedClips },
              { label: 'Discovered Videos', value: stats.totals.discoveredVideos },
              { label: 'Story Projects', value: stats.totals.stories },
              { label: 'Agent Runs', value: stats.totals.agentRuns },
              { label: 'Channels', value: stats.totals.channels },
              { label: 'Projects', value: stats.totals.projects },
            ].map((kpi) => (
              <div key={kpi.label} className="glass-card rounded-2xl p-4 space-y-1">
                <div className="text-xs text-[var(--app-text-subtle)]">{kpi.label}</div>
                <div className="num-tab text-2xl font-bold text-[var(--app-text)]">{kpi.value}</div>
              </div>
            ))}
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 glass-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-[var(--app-text)]">
                  Theme Adoption
                </h3>
                <span className="text-xs text-[var(--app-text-subtle)]">
                  {stats.adminGateConfigured ? 'ADMIN_EMAILS gate active' : 'Open (self-hosted default)'}
                </span>
              </div>

              {chartData.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: 'var(--app-text-muted)', fontSize: 11 }}
                        interval={0}
                        angle={-15}
                        textAnchor="end"
                        height={50}
                      />
                      <YAxis allowDecimals={false} tick={{ fill: 'var(--app-text-muted)', fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--app-surface)',
                          borderColor: 'var(--app-border)',
                          borderRadius: '12px',
                          color: 'var(--app-text)',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" fill="var(--app-accent)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-52 flex items-center justify-center text-sm text-[var(--app-text-muted)]">
                  No saved user preference profiles yet.
                </div>
              )}
            </div>

            <div className="lg:col-span-5 glass-card rounded-2xl overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-[var(--app-border)] flex items-center gap-2">
                <Users className="w-4 h-4 text-accent" />
                <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-[var(--app-text)]">
                  Preference Profiles
                </h3>
              </div>

              {stats.profiles.length > 0 ? (
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-[var(--app-border)] text-[var(--app-text-subtle)]">
                        <th className="py-2.5 px-4 font-medium">Profile</th>
                        <th className="py-2.5 px-4 font-medium">Theme</th>
                        <th className="py-2.5 px-4 font-medium">Lang</th>
                        <th className="py-2.5 px-4 font-medium">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--app-border)]">
                      {stats.profiles.map((p) => (
                        <tr key={`${p.id}-${p.updatedAt ?? ''}`}>
                          <td className="py-2.5 px-4 num-tab text-[var(--app-text)]">{p.id}</td>
                          <td className="py-2.5 px-4 text-[var(--app-text-muted)]">
                            {getStudioThemeById(p.themeId).name}
                          </td>
                          <td className="py-2.5 px-4 capitalize text-[var(--app-text-muted)]">
                            {p.language}
                          </td>
                          <td className="py-2.5 px-4 text-[var(--app-text-subtle)] whitespace-nowrap">
                            {p.updatedAt ? new Date(p.updatedAt).toLocaleDateString() : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-6 text-sm text-[var(--app-text-muted)]">
                  Sign in and customize a theme to see isolated user profile entries here.
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
