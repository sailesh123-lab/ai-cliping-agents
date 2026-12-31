import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, LogOut, MailCheck, Moon, Palette, RotateCcw, Sun, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useStudio } from '../context/StudioContext';
import type {
  AccentColor,
  DashboardWidgetPrefs,
  DensityMode,
  FontSizePreference,
  SidebarMode,
  UiLanguagePreference,
} from '../types';

const ACCENT_OPTIONS: Array<{ id: AccentColor; label: string; swatch: string }> = [
  { id: 'orange', label: 'Studio Orange', swatch: '#f97316' },
  { id: 'cobalt', label: 'Electric Cobalt', swatch: '#3b82f6' },
  { id: 'emerald', label: 'Forest Emerald', swatch: '#10b981' },
  { id: 'rose', label: 'Signal Rose', swatch: '#fb7185' },
];

const WIDGET_LABELS: Array<{ key: keyof DashboardWidgetPrefs; label: string; desc: string }> = [
  { key: 'showHero', label: 'Hero command panel', desc: 'Top prompt bar and visual anchor card' },
  { key: 'showKpis', label: 'Metric strip', desc: 'Discovered, media, candidates, and exports counts' },
  { key: 'showPipelineChart', label: 'Pipeline chart', desc: 'Live bar chart breakdown across stages' },
  { key: 'showShortcuts', label: 'Studio shortcuts', desc: 'Quick jump links to main tools' },
  { key: 'showRecentRuns', label: 'Recent agent runs', desc: 'Latest autonomous agent activity list' },
  { key: 'showTopCandidates', label: 'Top scored clips', desc: 'Highest viral-score clip moments' },
];

export function UserCustomizationPanel() {
  const { user, resendVerification, logout, formatError } = useAuth();
  const { preferences, prefsSyncing, updatePreferences, resetPreferences } = usePreferences();
  const { toast } = useStudio();
  const [verifying, setVerifying] = useState(false);

  const handleResendVerification = async () => {
    setVerifying(true);
    try {
      await resendVerification();
      toast('Verification email sent. Check your inbox.', 'success');
    } catch (err) {
      toast(formatError(err), 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      toast('Signed out.', 'info');
    } catch (err) {
      toast(formatError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Account Profile Card */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'User profile'}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-[var(--app-border)] shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-[var(--app-elevated)] border border-[var(--app-border)] flex items-center justify-center text-[var(--app-text-muted)] shrink-0">
              <User className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-[15px] text-[var(--app-text)] truncate">
              {user ? user.displayName || user.email || 'Signed-in Creator' : 'Guest Workspace'}
            </div>
            <div className="text-xs text-[var(--app-text-muted)] truncate">
              {user ? (
                <>
                  {user.email}
                  <span aria-hidden="true"> · </span>
                  {user.emailVerified ? 'Verified account' : 'Email not verified yet'}
                </>
              ) : (
                'Sign in with Google or email to sync preferences under your own account.'
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {user ? (
            <>
              {user.provider === 'firebase' && !user.emailVerified && (
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleResendVerification()}
                  className="px-3.5 py-2 rounded-lg border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-xs font-medium text-[var(--app-text)] inline-flex items-center gap-1.5"
                >
                  <MailCheck className="w-3.5 h-3.5" />
                  {verifying ? 'Sending...' : 'Verify Email'}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="px-3.5 py-2 rounded-lg border border-[var(--app-border)] hover:bg-rose-500/10 hover:text-rose-500 text-xs font-medium text-[var(--app-text-muted)] inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <Link
              to="/signup"
              className="px-4 py-2 rounded-lg btn-accent text-xs font-semibold whitespace-nowrap"
            >
              Sign Up with Google
            </Link>
          )}
        </div>
      </section>

      {/* Personalization Controls */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-display)] font-semibold text-[16px] text-[var(--app-text)]">
              Personalize Your Interface
            </h2>
            <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
              Changes apply immediately and stay isolated to{' '}
              <span className="text-[var(--app-text)] font-medium">
                {user ? user.email || 'your account' : 'this guest session'}
              </span>
              {prefsSyncing ? ' · Saving...' : '.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/themes"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg btn-accent text-xs font-semibold whitespace-nowrap"
            >
              <Palette className="w-3.5 h-3.5" />
              Browse 20 Themes
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => {
                void resetPreferences();
                toast('Interface preferences reset to default.', 'info');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-xs font-medium text-[var(--app-text-muted)] hover:text-[var(--app-text)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Defaults
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Theme Mode */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--app-text-muted)]">Theme Mode</div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)]">
              {(['dark', 'light'] as const).map((t) => {
                const active = preferences.theme === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      void updatePreferences({
                        theme: t,
                        themeId: t === 'dark' ? 'midnight-pro' : 'arctic-white',
                        customBgHex: '',
                        customAccentHex: '',
                      })
                    }
                    className={`py-2 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm border border-[var(--app-border)]'
                        : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                    }`}
                  >
                    {t === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                    {t === 'dark' ? 'Dark' : 'Light'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--app-text-muted)]">Quick Accent Color</div>
            <div className="flex items-center gap-2.5 flex-wrap pt-1">
              {ACCENT_OPTIONS.map((opt) => {
                const active = preferences.customAccentHex === opt.swatch || (!preferences.customAccentHex && preferences.accentColor === opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-label={opt.label}
                    title={opt.label}
                    onClick={() =>
                      void updatePreferences({
                        accentColor: opt.id,
                        customAccentHex: opt.swatch,
                      })
                    }
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform ${
                      active ? 'ring-2 ring-offset-2 ring-offset-[var(--app-surface)] scale-105' : 'hover:scale-105'
                    }`}
                    style={{
                      backgroundColor: opt.swatch,
                      borderColor: opt.swatch,
                    }}
                  >
                    {active && <span className="w-2.5 h-2.5 rounded-full bg-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Language Preference */}
          <label className="space-y-2 block">
            <span className="text-xs font-medium text-[var(--app-text-muted)]">Language Preference</span>
            <select
              value={preferences.language}
              onChange={(e) =>
                void updatePreferences({ language: e.target.value as UiLanguagePreference })
              }
              className="w-full px-3 py-2 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
            >
              <option value="english">English</option>
              <option value="hinglish">Hinglish</option>
              <option value="hindi">Hindi (हिन्दी)</option>
            </select>
          </label>

          {/* Font Size */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--app-text-muted)]">Font Size</div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)]">
              {(['small', 'medium', 'large'] as FontSizePreference[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => void updatePreferences({ fontSize: size })}
                  className={`py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                    preferences.fontSize === size
                      ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm border border-[var(--app-border)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {/* Layout Density */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--app-text-muted)]">Layout Density</div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)]">
              {(['comfortable', 'compact'] as DensityMode[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => void updatePreferences({ density: d })}
                  className={`py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                    preferences.density === d
                      ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm border border-[var(--app-border)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Sidebar Style */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--app-text-muted)]">Desktop Sidebar</div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)]">
              {(['expanded', 'compact'] as SidebarMode[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void updatePreferences({ sidebarMode: s })}
                  className={`py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                    preferences.sidebarMode === s
                      ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm border border-[var(--app-border)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {s === 'expanded' ? 'Expanded' : 'Icon Rail'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Dashboard Widget Visibility */}
        <div className="pt-5 border-t border-[var(--app-border)] space-y-3">
          <div className="text-xs font-medium text-[var(--app-text-muted)]">
            Dashboard Widget Visibility
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {WIDGET_LABELS.map(({ key, label, desc }) => {
              const checked = preferences.widgets[key];
              return (
                <label
                  key={key}
                  className="flex items-start gap-3 p-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-canvas)] cursor-pointer hover:border-[var(--app-accent)] transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      void updatePreferences({ widgets: { [key]: e.target.checked } })
                    }
                    className="mt-0.5 accent-[var(--app-accent)]"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--app-text)]">{label}</div>
                    <div className="text-xs text-[var(--app-text-subtle)]">{desc}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
