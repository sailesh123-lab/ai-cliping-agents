import { useState } from 'react';
import { Check, CreditCard, Info } from 'lucide-react';
import { useStudio } from '../context/StudioContext';

const PLANS = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Everything needed to start clipping and publishing',
    monthly: 0,
    yearly: 0,
    cta: 'Current Plan',
    highlighted: false,
    features: [
      'Hook Timeline URL analysis',
      '31 built-in free Kokoro-82M & Neural voices',
      '25 free image models (FLUX-Realism default)',
      'Inline MP4 preview & browser fallback export',
      'All 20 themes & per-user UI customization',
    ],
  },
  {
    id: 'creator',
    name: 'Creator',
    tagline: 'Built for daily Shorts, Reels & TikTok channels',
    monthly: 19,
    yearly: 15,
    cta: 'Billing Not Enabled',
    highlighted: true,
    features: [
      'Higher batch render & transcription priority',
      'Dedicated cloud FFmpeg processing queue',
      'Multi-language Hinglish/Hindi caption presets',
      'YouTube & TikTok draft automation pipelines',
      'Cloud sync for large story projects',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'For agencies, gaming networks & self-hosted teams',
    monthly: 49,
    yearly: 39,
    cta: 'Billing Not Enabled',
    highlighted: false,
    features: [
      'Unlimited team workspaces & role controls',
      'Dedicated Colab 15 GB GPU & Ollama workers',
      'Priority Hugging Face & Kokoro-82M endpoints',
      'Full analytics & admin dashboard access',
      'Custom Render deployment & source export',
    ],
  },
];

const COMPARISON_ROWS = [
  { feature: 'Built-in free voices (Kokoro & Neural)', free: '31 voices', creator: '31 + priority', pro: 'Dedicated GPU' },
  { feature: 'Themes & UI personalization', free: 'All 20 themes', creator: 'All 20 themes', pro: 'All 20 + brand presets' },
  { feature: 'Hook Timeline URL analyzer', free: 'Included', creator: 'Included', pro: 'Included' },
  { feature: 'Inline MP4 preview', free: 'Included', creator: 'Included', pro: 'Included' },
  { feature: 'Export quality presets', free: '720p / 1080p', creator: '1080p priority', pro: '1080p + custom' },
  { feature: 'Custom server endpoints (ENV)', free: 'Supported', creator: 'Supported', pro: 'Managed / dedicated' },
];

export function SubscriptionView() {
  const { state, toast } = useStudio();
  const [billing, setBilling] = useState<'monthly' | 'yearly'>('monthly');

  const usageStats = [
    { label: 'Media Files', value: state?.media.length ?? 0 },
    { label: 'Clip Candidates', value: state?.candidates.length ?? 0 },
    { label: 'Exported Clips', value: state?.exportedClips.length ?? 0 },
    { label: 'Story Projects', value: state?.stories.length ?? 0 },
    { label: 'Agent Runs', value: state?.agentRuns.length ?? 0 },
    { label: 'Transcripts', value: state?.transcripts.length ?? 0 },
  ];

  const handlePlanAction = (planName: string, planId: string) => {
    if (planId === 'free') {
      toast('You are already on the Free plan with full core studio access.', 'info');
      return;
    }
    toast(
      `${planName} checkout activates once a live payment provider (Stripe or Razorpay) is configured on the server.`,
      'info'
    );
  };

  return (
    <div className="space-y-8">
      {/* Header & Honest Payment Notice */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-accent">
              <CreditCard className="w-4 h-4" />
              <span>Subscription &amp; Usage</span>
            </div>
            <h2 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-[var(--app-text)]">
              Current workspace usage &amp; plans
            </h2>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] shrink-0 self-start">
            {(['monthly', 'yearly'] as const).map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => setBilling(cycle)}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                  billing === cycle
                    ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm border border-[var(--app-border)]'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                {cycle === 'yearly' ? 'Yearly (save 20%)' : 'Monthly'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-xs text-[var(--app-text-muted)] leading-relaxed">
          <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <span>
            This workspace currently runs on the <strong className="text-[var(--app-text)]">Free</strong>{' '}
            plan. Paid plan upgrades are not simulated here—real billing unlocks only once a live
            payment provider (such as Stripe or Razorpay) is configured via server environment variables.
          </span>
        </div>
      </section>

      {/* Live Usage Metrics */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {usageStats.map((stat) => (
          <div key={stat.label} className="glass-card rounded-2xl p-4 space-y-1">
            <div className="text-xs text-[var(--app-text-subtle)]">{stat.label}</div>
            <div className="num-tab text-2xl font-bold text-[var(--app-text)]">{stat.value}</div>
          </div>
        ))}
      </section>

      {/* 3-Tier Plan Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {PLANS.map((plan) => {
          const price = billing === 'yearly' ? plan.yearly : plan.monthly;
          return (
            <article
              key={plan.id}
              className={`glass-card rounded-2xl p-6 flex flex-col justify-between gap-6 ${
                plan.highlighted ? 'ring-2 ring-[var(--app-accent-ring)] border-[var(--app-accent)]' : ''
              }`}
            >
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-[var(--font-display)] text-lg font-bold text-[var(--app-text)]">
                      {plan.name}
                    </h3>
                    {plan.id === 'free' && (
                      <span className="text-xs font-semibold text-accent">Active</span>
                    )}
                    {plan.highlighted && (
                      <span className="text-xs font-semibold text-accent">Most popular</span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--app-text-muted)]">{plan.tagline}</p>
                </div>

                <div className="flex items-baseline gap-1.5 pt-2">
                  <span className="num-tab text-4xl font-bold text-[var(--app-text)]">
                    ${price}
                  </span>
                  <span className="text-sm text-[var(--app-text-subtle)]">
                    {price === 0 ? 'forever' : billing === 'yearly' ? '/mo billed yearly' : '/month'}
                  </span>
                </div>

                <ul className="space-y-2.5 pt-4 border-t border-[var(--app-border)] text-sm text-[var(--app-text-muted)]">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handlePlanAction(plan.name, plan.id)}
                className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors ${
                  plan.id === 'free'
                    ? 'btn-accent'
                    : 'border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-[var(--app-text)]'
                }`}
              >
                {plan.cta}
              </button>
            </article>
          );
        })}
      </section>

      {/* Comparison Matrix */}
      <section className="glass-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--app-border)]">
          <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-[var(--app-text)]">
            Plan Feature Comparison
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-[var(--app-border)] text-xs text-[var(--app-text-subtle)]">
                <th className="py-3 px-5 font-medium">Capability</th>
                <th className="py-3 px-5 font-medium">Free</th>
                <th className="py-3 px-5 font-medium">Creator</th>
                <th className="py-3 px-5 font-medium">Pro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-border)]">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature}>
                  <td className="py-3 px-5 font-medium text-[var(--app-text)]">{row.feature}</td>
                  <td className="py-3 px-5 text-[var(--app-text-muted)]">{row.free}</td>
                  <td className="py-3 px-5 text-[var(--app-text-muted)]">{row.creator}</td>
                  <td className="py-3 px-5 text-[var(--app-text-muted)]">{row.pro}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
