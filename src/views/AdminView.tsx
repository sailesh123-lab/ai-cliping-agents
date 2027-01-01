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
import {
  AlertCircle,
  Check,
  Copy,
  Mail,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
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
  profiles: Array<{
    id: string;
    themeId: string;
    themeMode: string;
    language: string;
    sidebarPosition: string;
    updatedAt: string | null;
  }>;
}

interface FunnelSummaryResponse {
  totals: {
    uniqueVisitors: number;
    homepageVisits: number;
    pageViews: number;
    signupStarted: number;
    registrations: number;
    activeUsers7d: number;
    videoSubmissions: number;
    analysesCompleted: number;
    clipsGenerated: number;
    clipDownloads: number;
    sharesClicked: number;
    contactInquiries: number;
  };
  conversionRates: {
    visitorToSignupPct: number;
    signupToClipPct: number;
  };
  topPages: Array<{ route: string; views: number }>;
  topReferrers: Array<{ source: string; visits: number }>;
  recentContacts: Array<{
    id: string;
    name: string;
    email: string;
    message: string;
    createdAt: string;
  }>;
  totalEventsLogged: number;
}

const MARKETING_PLAYBOOK = [
  {
    channel: 'Instagram Reels',
    hook: '“Watch me turn a 20-minute YouTube video into 4 vertical Shorts in under 2 minutes — free.”',
    action: 'Screen-record pasting a channel handle → score breakdown → 9:16 blurred-fit preview. Link in bio with ?ref=ig_reels.',
  },
  {
    channel: 'YouTube Tutorial',
    hook: '“How to Repurpose Long Videos Into YouTube Shorts Without Cropping Faces (Free Tool)”',
    action: 'Record a 4-minute walkthrough showing Hook Timeline + Channel Analyzer + SRT subtitles. Put ?ref=yt_tutorial in description.',
  },
  {
    channel: 'TikTok Demo',
    hook: '“I built a free AI Shorts clipper that scores hooks 0–100 and checks monetization risk.”',
    action: 'Post side-by-side 16:9 original vs blurred-fit 9:16 output. Reply to comments with ?ref=tiktok.',
  },
  {
    channel: 'Reddit Communities',
    hook: 'Share genuinely helpful feedback posts in r/NewTubers, r/podcasting, and r/SideProject.',
    action: 'Offer to clip 1 authorized video free for the first 5 commenters in exchange for honest UI feedback (?ref=reddit).',
  },
  {
    channel: 'Product Hunt Launch',
    hook: 'Tagline: “Turn long videos into hook-scored 9:16 Shorts with AI & FFmpeg.”',
    action: 'Include a real screen-captured MP4 preview, honest free-tier note, and direct ?ref=producthunt link.',
  },
];

export function AdminView() {
  const { user } = useAuth();
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [funnel, setFunnel] = useState<FunnelSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedRef, setCopiedRef] = useState('');

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers: Record<string, string> = {};
      if (user?.email) {
        headers['x-admin-email'] = user.email;
      }
      const [statsRes, funnelRes] = await Promise.all([
        fetch('/api/user/admin/stats', { headers }),
        fetch('/api/analytics/summary', { headers }),
      ]);
      const data = (await statsRes.json()) as AdminStatsResponse & { error?: string };
      if (!statsRes.ok) {
        setError(data.error || 'Unable to load admin stats.');
        setStats(null);
      } else {
        setStats(data);
      }
      if (funnelRes.ok) {
        setFunnel((await funnelRes.json()) as FunnelSummaryResponse);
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

  const copyChannelLink = (channelSlug: string) => {
    const url = `https://ai-cliping-agents.onrender.com/?ref=${encodeURIComponent(channelSlug)}`;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(url).then(() => {
        setCopiedRef(channelSlug);
        setTimeout(() => setCopiedRef(''), 1800);
      });
    }
  };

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
            <span>Admin &amp; Growth Analytics</span>
          </div>
          <h2 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-[var(--app-text)]">
            Real visitor funnel, signups &amp; clip activity
          </h2>
          <p className="text-xs text-[var(--app-text-muted)] max-w-2xl">
            Every metric below is read directly from live server logs—zero fabricated numbers. Set{' '}
            <code className="num-tab text-[var(--app-text)]">ADMIN_EMAILS</code> on Render to restrict
            this dashboard to your email.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadStats()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-sm font-medium text-[var(--app-text)] shrink-0 self-start cursor-pointer"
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

      {/* Real Funnel Conversion Metrics */}
      {funnel && (
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--app-text)]">
            <TrendingUp className="w-4 h-4 text-accent" />
            <span>Acquisition Funnel (Goal: First 10 Active Users)</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Unique Visitors', value: funnel.totals.uniqueVisitors },
              { label: 'Registrations', value: funnel.totals.registrations },
              { label: 'Active Users (7d)', value: funnel.totals.activeUsers7d },
              { label: 'Video Submissions', value: funnel.totals.videoSubmissions },
              { label: 'Analyses Completed', value: funnel.totals.analysesCompleted },
              { label: 'Clips Generated', value: funnel.totals.clipsGenerated },
              { label: 'Clip Downloads', value: funnel.totals.clipDownloads },
              { label: 'Visitor → Signup', value: `${funnel.conversionRates.visitorToSignupPct}%` },
            ].map((kpi) => (
              <div key={kpi.label} className="glass-card rounded-2xl p-4 space-y-1">
                <div className="text-xs text-[var(--app-text-subtle)]">{kpi.label}</div>
                <div className="num-tab text-2xl font-bold text-[var(--app-text)]">{kpi.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="glass-card rounded-2xl p-5 space-y-3">
              <h3 className="font-semibold text-[14px] text-[var(--app-text)]">Top Referrer Sources</h3>
              {funnel.topReferrers.length > 0 ? (
                <ul className="space-y-2 text-xs">
                  {funnel.topReferrers.map((r) => (
                    <li key={r.source} className="flex items-center justify-between border-b border-[var(--app-border)] pb-1.5">
                      <span className="text-[var(--app-text)] font-medium">{r.source}</span>
                      <span className="num-tab text-[var(--app-text-muted)]">{r.visits} visits</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--app-text-subtle)]">
                  No external referrals logged yet. Share your tracking links below to attribute signups.
                </p>
              )}
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-[14px] text-[var(--app-text)] flex items-center gap-2">
                  <Mail className="w-4 h-4 text-accent" />
                  Contact Inquiries ({funnel.totals.contactInquiries})
                </h3>
              </div>
              {funnel.recentContacts.length > 0 ? (
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {funnel.recentContacts.map((msg) => (
                    <div key={msg.id} className="rounded-xl p-3 bg-[var(--app-canvas)] border border-[var(--app-border)] text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--app-text)]">{msg.name}</span>
                        <span className="text-[var(--app-text-subtle)]">
                          {new Date(msg.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="text-accent">{msg.email}</div>
                      <p className="text-[var(--app-text-muted)] leading-snug">{msg.message}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--app-text-subtle)]">No messages submitted yet.</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Free Marketing Playbook for First 10 Active Users */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-accent" />
          <h3 className="font-[var(--font-display)] font-semibold text-[16px] text-[var(--app-text)]">
            First 10 Active Users — Free Marketing Playbook
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {MARKETING_PLAYBOOK.map((item) => {
            const slug = item.channel.toLowerCase().replace(/[^a-z0-9]+/g, '_');
            const isCopied = copiedRef === slug;
            return (
              <div
                key={item.channel}
                className="rounded-xl p-4 bg-[var(--app-canvas)] border border-[var(--app-border)] flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-accent">{item.channel}</div>
                  <p className="text-[13px] font-medium text-[var(--app-text)] leading-snug">
                    {item.hook}
                  </p>
                  <p className="text-xs text-[var(--app-text-muted)] leading-relaxed">{item.action}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copyChannelLink(slug)}
                  className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-elevated)] text-[11.5px] font-medium text-[var(--app-text)] cursor-pointer hover:border-[var(--app-accent)]"
                >
                  {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {isCopied ? 'Copied tracking URL' : `Copy ?ref=${slug}`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {stats && (
        <>
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Saved Profiles', value: stats.totals.preferenceProfiles },
              { label: 'Uploaded Media', value: stats.totals.media },
              { label: 'Clip Candidates', value: stats.totals.candidates },
              { label: 'Transcripts', value: stats.totals.transcripts },
              { label: 'Exported Clips', value: stats.totals.exportedClips },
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
