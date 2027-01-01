import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Clapperboard,
  Clock3,
  Cloud,
  Cpu,
  CreditCard,
  Download,
  FileAudio,
  FileVideo,
  Film,
  Flame,
  Gamepad2,
  Globe,
  Info,
  LayoutDashboard,
  Menu,
  Moon,
  Palette,
  PlugZap,
  Radio,
  Scissors,
  Settings,
  Shield,
  ShieldCheck,
  Sun,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useStudio } from '../context/StudioContext';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/agent', label: 'AI Clip Agent', icon: Bot },
  { to: '/discover', label: 'Discover Gaming Videos', icon: Gamepad2 },
  { to: '/hook-timeline', label: 'Hook Timeline', icon: Clock3 },
  { to: '/pipeline', label: 'Review Pipeline', icon: ShieldCheck },
  { to: '/channels', label: 'YouTube Channels', icon: Radio },
  { to: '/library', label: 'My Video Library', icon: FileVideo },
  { to: '/transcripts', label: 'Transcript Studio', icon: FileAudio },
  { to: '/candidates', label: 'Clip Candidates', icon: Flame },
  { to: '/editor', label: 'Clip Editor', icon: Scissors },
  { to: '/exports', label: 'Exported Clips', icon: Film },
  { to: '/stories', label: '2D Story Studio', icon: Clapperboard },
  { to: '/growth', label: 'Viral & Monetize', icon: TrendingUp },
  { to: '/colab', label: 'Colab 15 GB MCP', icon: Cloud },
  { to: '/models', label: 'Model Manager', icon: Cpu },
  { to: '/connections', label: 'API Connections', icon: PlugZap },
  { to: '/themes', label: 'Appearance & Themes', icon: Palette },
  { to: '/subscription', label: 'Subscription', icon: CreditCard },
  { to: '/admin', label: 'Admin', icon: Shield },
  { to: '/settings', label: 'Settings & Theme', icon: Settings },
];

const MOBILE_TABS = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/hook-timeline', label: 'Hooks', icon: Clock3 },
  { to: '/stories', label: 'Stories', icon: Clapperboard },
  { to: '/themes', label: 'Themes', icon: Palette },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { state, toasts, dismissToast } = useStudio();
  const { user } = useAuth();
  const { preferences, updatePreferences } = usePreferences();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const compactRail = preferences.sidebarMode === 'compact';

  const currentNav =
    NAV_ITEMS.find((n) =>
      n.to === '/dashboard'
        ? location.pathname === '/' || location.pathname === '/dashboard'
        : location.pathname.startsWith(n.to)
    ) ?? NAV_ITEMS[0];

  const isRouteActive = (to: string) =>
    to === '/dashboard'
      ? location.pathname === '/' || location.pathname === '/dashboard'
      : location.pathname.startsWith(to);

  const renderNav = (collapsed: boolean, onNavigate?: () => void) => (
    <nav className="flex flex-col gap-0.5 px-2.5 py-3 overflow-y-auto flex-1">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          title={collapsed ? label : undefined}
          onClick={onNavigate}
          className={({ isActive }) => {
            const active =
              isActive || (to === '/dashboard' && location.pathname === '/');
            return `flex items-center ${
              collapsed ? 'justify-center px-2' : 'gap-3 px-3'
            } min-h-[42px] lg:min-h-[38px] py-2 rounded-xl text-[13.5px] font-medium transition-colors whitespace-nowrap border ${
              active
                ? 'nav-item-active'
                : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-elevated)] border-transparent'
            }`;
          }}
        >
          <Icon className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">{label}</span>}
        </NavLink>
      ))}
    </nav>
  );

  const isRightSidebar = preferences.sidebarPosition === 'right';

  return (
    <div
      className={`min-h-screen bg-[var(--app-canvas)] text-[var(--app-text)] flex ${
        isRightSidebar ? 'lg:flex-row-reverse' : 'lg:flex-row'
      }`}
    >
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col ${
          compactRail ? 'w-[72px]' : 'w-64'
        } shrink-0 ${
          isRightSidebar ? 'border-l' : 'border-r'
        } border-[var(--app-border)] bg-[var(--app-sidebar)] sticky top-0 h-screen z-20 transition-[width] duration-150`}
      >
        <Link
          to="/landing"
          title="View public landing page"
          className={`h-16 flex items-center border-b border-[var(--app-border)] shrink-0 ${
            compactRail ? 'justify-center px-2' : 'px-5 gap-3'
          }`}
        >
          <div className="w-8 h-8 rounded-lg btn-accent flex items-center justify-center shrink-0">
            <Scissors className="w-4 h-4" strokeWidth={2.5} />
          </div>
          {!compactRail && (
            <div className="min-w-0">
              <div className="font-[var(--font-display)] font-bold text-[15px] tracking-tight text-[var(--app-text)] truncate">
                AI Clip Studio
              </div>
              <div className="text-[11px] text-[var(--app-text-subtle)] truncate">
                Creator Workspace
              </div>
            </div>
          )}
        </Link>

        {renderNav(compactRail)}

        <div className="p-2.5 border-t border-[var(--app-border)] shrink-0 space-y-1.5">
          <Link
            to="/landing"
            title="Public Home"
            className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg text-[12px] font-medium text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-elevated)] transition-colors whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            {!compactRail && 'Public Home'}
          </Link>
          <a
            href="/api/export/bundle"
            title="Export VS Code ZIP"
            className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg text-[12px] font-medium border border-[var(--app-border)] text-[var(--app-text)] hover:bg-[var(--app-elevated)] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            {!compactRail && 'Export Project ZIP'}
          </a>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[84vw] max-w-[300px] bg-[var(--app-sidebar)] border-r border-[var(--app-border)] flex flex-col h-full z-10 shadow-2xl rounded-r-2xl overflow-hidden">
            <div className="px-4 h-16 flex items-center justify-between border-b border-[var(--app-border)] pt-safe shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg btn-accent flex items-center justify-center shrink-0">
                  <Scissors className="w-4 h-4" strokeWidth={2.5} />
                </div>
                <div className="min-w-0">
                  <div className="font-[var(--font-display)] font-bold text-[15px] text-[var(--app-text)] truncate">
                    AI Clip Studio
                  </div>
                  <div className="text-[11px] text-[var(--app-text-subtle)] truncate">
                    {user ? user.email || user.displayName || 'Signed in' : 'Guest workspace'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-elevated)] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNav(false, () => setMobileOpen(false))}
            <div className="p-3 border-t border-[var(--app-border)] shrink-0 space-y-2 pb-safe">
              <Link
                to="/landing"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center gap-2 w-full min-h-[42px] px-3 py-2 rounded-xl text-[13px] font-medium text-[var(--app-text-muted)] bg-[var(--app-elevated)]/60 hover:text-[var(--app-text)] transition-colors"
              >
                <Globe className="w-4 h-4 shrink-0" />
                Public Home
              </Link>
              <a
                href="/api/export/bundle"
                className="flex items-center justify-center gap-2 w-full min-h-[42px] px-3 py-2 rounded-xl text-[13px] font-medium border border-[var(--app-border)] text-[var(--app-text)] hover:bg-[var(--app-elevated)] transition-colors"
              >
                <Download className="w-4 h-4 shrink-0" />
                Export Project ZIP
              </a>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 lg:h-16 border-b border-[var(--app-border)] bg-[var(--app-canvas)]/90 backdrop-blur-xl sticky top-0 z-30 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 pt-safe">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/dashboard"
              className="lg:hidden w-8 h-8 rounded-lg btn-accent flex items-center justify-center shrink-0"
              aria-label="Home"
            >
              <Scissors className="w-4 h-4" strokeWidth={2.5} />
            </Link>
            <h1 className="font-[var(--font-display)] font-semibold text-[15px] sm:text-[18px] tracking-tight text-[var(--app-text)] truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 text-[12px] text-[var(--app-text-muted)] shrink-0">
            <span className="hidden xl:inline whitespace-nowrap num-tab mr-1">
              {state?.media.length ?? 0} media · {state?.candidates.length ?? 0} candidates ·{' '}
              {state?.exportedClips.length ?? 0} exports
            </span>

            <button
              type="button"
              onClick={() => {
                const nextMode = preferences.theme === 'dark' ? 'light' : 'dark';
                void updatePreferences({
                  theme: nextMode,
                  themeId: nextMode === 'dark' ? 'midnight-pro' : 'arctic-white',
                  customBgHex: '',
                  customAccentHex: '',
                });
              }}
              title={preferences.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle theme"
              className="w-9 h-9 rounded-xl border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-[var(--app-text)] flex items-center justify-center transition-colors shrink-0"
            >
              {preferences.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <Link
              to={user ? '/settings' : '/login'}
              aria-label={user ? 'Account settings' : 'Sign in'}
              className="inline-flex items-center justify-center gap-2 h-9 px-2 sm:px-2.5 rounded-xl border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-[var(--app-text)] text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <User className="w-4 h-4 text-[var(--app-text-muted)]" />
              )}
              <span className="hidden sm:inline max-w-[110px] truncate">
                {user ? user.displayName?.split(' ')[0] || 'Account' : 'Sign In'}
              </span>
            </Link>

            <NavLink
              to="/agent"
              aria-label="Run AI Clip Agent"
              className="h-9 px-2.5 sm:px-3.5 rounded-xl btn-accent text-[12.5px] font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Bot className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">Run Agent</span>
            </NavLink>
          </div>
        </header>

        <main
          className={`flex-1 max-w-[1440px] w-full mx-auto pb-24 lg:pb-8 ${
            preferences.density === 'compact' ? 'px-3 pt-3 sm:p-4 lg:p-5' : 'px-3.5 pt-4 sm:p-6 lg:p-8'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Fixed Frosted Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 mobile-bottom-nav grid grid-cols-5 px-1 pt-1.5"
      >
        {MOBILE_TABS.map(({ to, label, icon: Icon }) => {
          const active = isRouteActive(to);
          return (
            <NavLink
              key={to}
              to={to}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[50px] rounded-xl transition-colors ${
                active ? 'text-accent' : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
              }`}
            >
              {active && (
                <span className="absolute top-0.5 w-6 h-0.5 rounded-full bg-[var(--app-accent)]" />
              )}
              <Icon className="w-5 h-5" strokeWidth={active ? 2.3 : 1.8} />
              <span className="text-[10.5px] font-medium leading-none tracking-tight">{label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open all studio sections"
          className="relative flex flex-col items-center justify-center gap-1 min-h-[50px] rounded-xl text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors"
        >
          <Menu className="w-5 h-5" strokeWidth={1.8} />
          <span className="text-[10.5px] font-medium leading-none tracking-tight">More</span>
        </button>
      </nav>

      {/* Toast Stack (lifted above bottom nav on mobile) */}
      <div className="fixed bottom-20 lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-50 flex flex-col gap-2 sm:max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-2xl px-4 py-3 flex items-start gap-3 text-[13px] shadow-2xl border bg-[var(--app-surface)] ${
              t.tone === 'error'
                ? 'border-rose-500/40 text-rose-600 dark:text-rose-100'
                : t.tone === 'success'
                ? 'border-emerald-500/35 text-emerald-700 dark:text-emerald-100'
                : 'border-[var(--app-border)] text-[var(--app-text)]'
            }`}
          >
            {t.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            ) : t.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-[var(--app-text-subtle)] hover:text-[var(--app-text)] shrink-0 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
