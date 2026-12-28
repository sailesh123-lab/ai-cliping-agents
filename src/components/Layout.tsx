import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Bot,
  Clapperboard,
  Clock3,
  Cloud,
  Cpu,
  Download,
  FileAudio,
  Film,
  Flame,
  FileVideo,
  Gamepad2,
  LayoutDashboard,
  Menu,
  PlugZap,
  Radio,
  Scissors,
  Settings,
  ShieldCheck,
  TrendingUp,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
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
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { state, toasts, dismissToast } = useStudio();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const currentNav =
    NAV_ITEMS.find((n) => (n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to))) ??
    NAV_ITEMS[0];

  const renderNav = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-0.5 px-3 py-4 overflow-y-auto flex-1">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-orange-500/12 text-orange-400 border border-orange-500/25'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
            }`
          }
        >
          <Icon className="w-4 h-4 shrink-0" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-white/[0.07] bg-[#0D0D10] sticky top-0 h-screen z-20">
        <div className="px-5 h-16 flex items-center gap-3 border-b border-white/[0.07] shrink-0">
          <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center shrink-0">
            <Scissors className="w-4 h-4 text-zinc-950" strokeWidth={2.5} />
          </div>
          <div className="min-w-0">
            <div className="font-[var(--font-display)] font-bold text-[15px] tracking-tight text-white truncate">
              AI Clip Studio
            </div>
            <div className="text-[11px] text-zinc-500 truncate">Shorts Production Console</div>
          </div>
        </div>

        {renderNav()}

        <div className="p-3 border-t border-white/[0.07] shrink-0">
          <a
            href="/api/export/bundle"
            className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg text-[12.5px] font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Export VS Code ZIP
          </a>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-[#0D0D10] border-r border-white/[0.08] flex flex-col h-full z-10">
            <div className="px-5 h-16 flex items-center justify-between border-b border-white/[0.07]">
              <span className="font-bold text-white">AI Clip Studio</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNav(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-white/[0.07] bg-[#09090B]/95 backdrop-blur-md sticky top-0 z-20 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-zinc-300 hover:bg-white/5"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-[var(--font-display)] font-semibold text-[16px] sm:text-[18px] text-white truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-4 text-[12px] text-zinc-400 shrink-0">
            <span className="hidden md:inline whitespace-nowrap num-tab">
              {state?.media.length ?? 0} media · {state?.candidates.length ?? 0} candidates ·{' '}
              {state?.exportedClips.length ?? 0} exports
            </span>
            <NavLink
              to="/agent"
              className="px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-zinc-950 text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              Run Agent
            </NavLink>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl px-4 py-3 flex items-start gap-3 text-[13px] shadow-2xl border bg-[#111114] ${
              t.tone === 'error'
                ? 'border-rose-500/40 text-rose-100'
                : t.tone === 'success'
                ? 'border-emerald-500/35 text-emerald-100'
                : 'border-white/15 text-zinc-100'
            }`}
          >
            {t.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            ) : t.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-zinc-500 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
