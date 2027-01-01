import { useMemo, useState } from 'react';
import {
  Check,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import {
  FONT_FAMILY_OPTIONS,
  STUDIO_THEMES,
  getStudioThemeById,
  type StudioThemeDefinition,
  type ThemeCategory,
} from '../constants/themes';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useStudio } from '../context/StudioContext';
import type {
  DensityMode,
  FontFamilyPreference,
  FontSizePreference,
  SidebarMode,
  SidebarPosition,
  SubtitleStylePreset,
} from '../types';

const CATEGORY_TABS: Array<{ id: ThemeCategory; label: string }> = [
  { id: 'all', label: 'All (20)' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'vibrant', label: 'Vibrant' },
  { id: 'minimal', label: 'Minimal' },
];

const CAPTION_PRESETS: Array<{ id: SubtitleStylePreset; label: string }> = [
  { id: 'clean', label: 'Clean' },
  { id: 'bold', label: 'Bold' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'highlighted', label: 'Highlighted' },
];

export function ThemesView() {
  const { user } = useAuth();
  const { preferences, prefsSyncing, updatePreferences, resetPreferences } = usePreferences();
  const { toast } = useStudio();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ThemeCategory>('all');

  const activeTheme = useMemo(
    () => getStudioThemeById(preferences.themeId),
    [preferences.themeId]
  );

  const filteredThemes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STUDIO_THEMES.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.mode.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const selectTheme = (t: StudioThemeDefinition) => {
    void updatePreferences({
      themeId: t.id,
      theme: t.mode,
      customAccentHex: '',
      customBgHex: '',
    });
  };

  const handleReset = () => {
    void resetPreferences();
    toast('Appearance and workspace preferences reset to defaults.', 'info');
  };

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-accent">
            <Palette className="w-4 h-4 shrink-0" />
            <span>Appearance &amp; Themes</span>
          </div>
          <h2 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-[var(--app-text)]">
            Customize your studio look and feel
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] max-w-2xl">
            Switch between 20 handcrafted themes instantaneously with zero page reload. Active theme:{' '}
            <span className="font-semibold text-[var(--app-text)]">{activeTheme.name}</span>.
            Saved strictly to{' '}
            <span className="font-medium text-[var(--app-text)]">
              {user ? user.email || 'your account' : 'this guest session'}
            </span>
            {prefsSyncing ? ' · Saving...' : '.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-sm font-medium text-[var(--app-text)] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Reset Theme
          </button>
        </div>
      </section>

      {/* Search + Category Filter Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 pb-0.5 -mx-1 px-1">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                  active
                    ? 'btn-accent border-transparent'
                    : 'bg-[var(--app-surface)] border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-elevated)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <label className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[var(--app-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search themes..."
            aria-label="Search themes"
            className="w-full min-h-[42px] pl-9 pr-3.5 py-2 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[15px] sm:text-sm text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)] focus:outline-none focus:border-[var(--app-accent)]"
          />
        </label>
      </section>

      {/* 20-Theme Gallery Grid (2 columns on mobile!) */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {filteredThemes.map((t) => {
          const isSelected = preferences.themeId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTheme(t)}
              className={`text-left rounded-2xl overflow-hidden border transition-all flex flex-col bg-[var(--app-surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                isSelected
                  ? 'border-[var(--app-accent)] ring-2 ring-[var(--app-accent-ring)]'
                  : 'border-[var(--app-border)] hover:border-[var(--app-accent)]/60'
              }`}
            >
              {/* Live Mini UI Preview */}
              <div
                className="h-20 sm:h-28 p-2 sm:p-2.5 flex gap-1.5 sm:gap-2 border-b"
                style={{
                  backgroundColor: t.vars.canvas,
                  borderColor: t.vars.border,
                }}
              >
                {/* Mini sidebar */}
                <div
                  className="hidden sm:flex w-10 rounded-lg p-1.5 flex-col gap-1.5 shrink-0"
                  style={{
                    backgroundColor: t.vars.sidebar,
                    border: `1px solid ${t.vars.border}`,
                  }}
                >
                  <div
                    className="w-full h-2.5 rounded-sm"
                    style={{ backgroundColor: t.vars.accent }}
                  />
                  <div
                    className="w-3/4 h-1.5 rounded-sm opacity-60"
                    style={{ backgroundColor: t.vars.textMuted }}
                  />
                  <div
                    className="w-full h-1.5 rounded-sm opacity-40"
                    style={{ backgroundColor: t.vars.textSubtle }}
                  />
                  <div
                    className="w-2/3 h-1.5 rounded-sm opacity-40"
                    style={{ backgroundColor: t.vars.textSubtle }}
                  />
                </div>

                {/* Mini main area */}
                <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                  <div
                    className="h-5 rounded-md px-2 flex items-center justify-between"
                    style={{
                      backgroundColor: t.vars.surface,
                      border: `1px solid ${t.vars.border}`,
                    }}
                  >
                    <div
                      className="w-12 h-1.5 rounded-full"
                      style={{ backgroundColor: t.vars.text }}
                    />
                    <div
                      className="w-6 h-2.5 rounded-sm"
                      style={{ backgroundColor: t.vars.accent }}
                    />
                  </div>
                  <div className="flex-1 grid grid-cols-2 gap-1.5">
                    <div
                      className="rounded-md p-1.5 flex flex-col justify-between"
                      style={{
                        backgroundColor: t.vars.surface,
                        border: `1px solid ${t.vars.border}`,
                      }}
                    >
                      <div
                        className="w-8 h-1.5 rounded-full"
                        style={{ backgroundColor: t.vars.textMuted }}
                      />
                      <div
                        className="w-full h-2 rounded-sm"
                        style={{ backgroundColor: t.vars.accentSoft }}
                      />
                    </div>
                    <div
                      className="rounded-md p-1.5 flex flex-col justify-between"
                      style={{
                        backgroundColor: t.vars.elevated,
                        border: `1px solid ${t.vars.border}`,
                      }}
                    >
                      <div
                        className="w-6 h-1.5 rounded-full"
                        style={{ backgroundColor: t.vars.accentSecondary }}
                      />
                      <div
                        className="w-10 h-1.5 rounded-full opacity-70"
                        style={{ backgroundColor: t.vars.text }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Card Meta */}
              <div className="p-3.5 space-y-1.5 flex-1 flex flex-col justify-between">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[var(--app-text)] truncate">
                      {t.name}
                    </span>
                    {isSelected ? (
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: t.vars.accent,
                          color: t.vars.accentFg,
                        }}
                        aria-label="Selected theme"
                      >
                        <Check className="w-3 h-3" strokeWidth={3} />
                      </span>
                    ) : t.mode === 'dark' ? (
                      <Moon className="w-3.5 h-3.5 text-[var(--app-text-subtle)] shrink-0" />
                    ) : (
                      <Sun className="w-3.5 h-3.5 text-[var(--app-text-subtle)] shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--app-text-muted)] line-clamp-2 leading-snug">
                    {t.description}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[var(--app-border)] text-[11px] text-[var(--app-text-subtle)] capitalize">
                  <span>
                    {t.mode} · {t.category}
                  </span>
                  <div className="flex items-center gap-1">
                    <span
                      className="w-3 h-3 rounded-full border border-black/15"
                      style={{ backgroundColor: t.vars.canvas }}
                    />
                    <span
                      className="w-3 h-3 rounded-full border border-black/15"
                      style={{ backgroundColor: t.vars.accent }}
                    />
                    <span
                      className="w-3 h-3 rounded-full border border-black/15"
                      style={{ backgroundColor: t.vars.accentSecondary }}
                    />
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {filteredThemes.length === 0 && (
        <div className="glass-card rounded-2xl p-8 text-center text-sm text-[var(--app-text-muted)]">
          No themes matched “{query}”. Try another keyword or switch category filter to All.
        </div>
      )}

      {/* Custom Colors & Typography */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-6">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-accent" />
          <h3 className="font-[var(--font-display)] text-lg font-semibold text-[var(--app-text)]">
            Custom Colors, Typography &amp; Layout
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Custom Accent Color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--app-text-muted)]">Custom Accent Color</span>
              {preferences.customAccentHex && (
                <button
                  type="button"
                  onClick={() => void updatePreferences({ customAccentHex: '' })}
                  className="text-accent hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="color"
                aria-label="Pick custom accent color"
                value={preferences.customAccentHex || activeTheme.vars.accent}
                onChange={(e) => void updatePreferences({ customAccentHex: e.target.value })}
                className="w-10 h-10 rounded-lg border border-[var(--app-border)] bg-transparent cursor-pointer shrink-0"
              />
              <input
                type="text"
                value={preferences.customAccentHex || ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '' || /^#[0-9a-fA-F]{0,6}$/.test(v)) {
                    void updatePreferences({ customAccentHex: v });
                  }
                }}
                placeholder={activeTheme.vars.accent}
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm num-tab text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
              />
            </div>
          </div>

          {/* Custom Background Color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--app-text-muted)]">Custom Canvas Background</span>
              {preferences.customBgHex && (
                <button
                  type="button"
                  onClick={() => void updatePreferences({ customBgHex: '' })}
                  className="text-accent hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="color"
                aria-label="Pick custom background color"
                value={preferences.customBgHex || activeTheme.vars.canvas}
                onChange={(e) => void updatePreferences({ customBgHex: e.target.value })}
                className="w-10 h-10 rounded-lg border border-[var(--app-border)] bg-transparent cursor-pointer shrink-0"
              />
              <input
                type="text"
                value={preferences.customBgHex || ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '' || /^#[0-9a-fA-F]{0,6}$/.test(v)) {
                    void updatePreferences({ customBgHex: v });
                  }
                }}
                placeholder={activeTheme.vars.canvas}
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm num-tab text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
              />
            </div>
          </div>

          {/* Font Family */}
          <label className="space-y-2 block">
            <span className="text-xs font-medium text-[var(--app-text-muted)]">Font Family</span>
            <select
              value={preferences.fontFamily}
              onChange={(e) =>
                void updatePreferences({ fontFamily: e.target.value as FontFamilyPreference })
              }
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
            >
              {FONT_FAMILY_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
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

          {/* Sidebar Mode */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--app-text-muted)]">Sidebar Mode</div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)]">
              {(['expanded', 'compact'] as SidebarMode[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void updatePreferences({ sidebarMode: s })}
                  className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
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

          {/* Sidebar Position */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--app-text-muted)]">Sidebar Position</div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)]">
              {(['left', 'right'] as SidebarPosition[]).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => void updatePreferences({ sidebarPosition: pos })}
                  className={`py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                    preferences.sidebarPosition === pos
                      ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm border border-[var(--app-border)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>

          {/* UI Animations */}
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-canvas)] cursor-pointer md:col-span-2 lg:col-span-2">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-[var(--app-text)]">
                Smooth interface animations
              </div>
              <div className="text-xs text-[var(--app-text-subtle)]">
                Disable for zero-transition instant snapping on slower devices or reduced motion preference.
              </div>
            </div>
            <input
              type="checkbox"
              checked={preferences.animationsEnabled}
              onChange={(e) => void updatePreferences({ animationsEnabled: e.target.checked })}
              className="w-4 h-4 accent-[var(--app-accent)] shrink-0"
            />
          </label>
        </div>
      </section>

      {/* Creator Defaults */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Monitor className="w-4 h-4 text-accent" />
          <h3 className="font-[var(--font-display)] text-lg font-semibold text-[var(--app-text)]">
            Creator Export &amp; Notification Defaults
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <label className="space-y-2 block">
            <span className="text-xs font-medium text-[var(--app-text-muted)]">Default Aspect Ratio</span>
            <select
              value={preferences.defaultAspectRatio}
              onChange={(e) =>
                void updatePreferences({
                  defaultAspectRatio: e.target.value as '9:16' | '16:9' | '1:1',
                })
              }
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
            >
              <option value="9:16">9:16 Vertical (Shorts/Reels)</option>
              <option value="16:9">16:9 Landscape (YouTube)</option>
              <option value="1:1">1:1 Square</option>
            </select>
          </label>

          <label className="space-y-2 block">
            <span className="text-xs font-medium text-[var(--app-text-muted)]">Default Caption Style</span>
            <select
              value={preferences.defaultCaptionStyle}
              onChange={(e) =>
                void updatePreferences({
                  defaultCaptionStyle: e.target.value as SubtitleStylePreset,
                })
              }
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
            >
              {CAPTION_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 block">
            <span className="text-xs font-medium text-[var(--app-text-muted)]">Default Export Quality</span>
            <select
              value={preferences.defaultExportQuality}
              onChange={(e) =>
                void updatePreferences({
                  defaultExportQuality: e.target.value as '720p' | '1080p',
                })
              }
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
            >
              <option value="1080p">1080p Full HD</option>
              <option value="720p">720p Fast Render</option>
            </select>
          </label>

          <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-canvas)] cursor-pointer self-end">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-[var(--app-text)]">Notifications</div>
              <div className="text-[11px] text-[var(--app-text-subtle)]">Render &amp; export alerts</div>
            </div>
            <input
              type="checkbox"
              checked={preferences.notificationsEnabled}
              onChange={(e) =>
                void updatePreferences({ notificationsEnabled: e.target.checked })
              }
              className="w-4 h-4 accent-[var(--app-accent)] shrink-0"
            />
          </label>
        </div>
      </section>
    </div>
  );
}
