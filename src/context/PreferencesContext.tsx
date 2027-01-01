import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  FONT_FAMILY_OPTIONS,
  contrastTextForHex,
  getStudioThemeById,
} from '../constants/themes';
import {
  DEFAULT_USER_PREFERENCES,
  type DashboardWidgetPrefs,
  type UserPreferences,
} from '../types';
import { testFirestoreConnection } from '../firebase/firestore';
import {
  ensureFirestoreUserProfile,
  loadFirestoreUserPreferences,
  saveFirestoreUserPreferences,
} from '../firebase/userSync';
import { useAuth } from './AuthContext';

function sanitizeUserKey(uid: string | undefined): string {
  if (!uid) return 'guest';
  return uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'guest';
}

function storageKeyFor(userKey: string): string {
  return `aiclip_prefs_${userKey}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(249,115,22,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function mergeWithDefaults(partial?: Partial<UserPreferences> | null): UserPreferences {
  const themeDef = getStudioThemeById(partial?.themeId);
  const resolvedThemeId = partial?.themeId ? themeDef.id : DEFAULT_USER_PREFERENCES.themeId;
  return {
    theme: partial?.theme ?? themeDef.mode ?? DEFAULT_USER_PREFERENCES.theme,
    themeId: resolvedThemeId,
    accentColor: partial?.accentColor ?? DEFAULT_USER_PREFERENCES.accentColor,
    customAccentHex: partial?.customAccentHex ?? DEFAULT_USER_PREFERENCES.customAccentHex,
    customBgHex: partial?.customBgHex ?? DEFAULT_USER_PREFERENCES.customBgHex,
    fontSize: partial?.fontSize ?? DEFAULT_USER_PREFERENCES.fontSize,
    fontFamily: partial?.fontFamily ?? DEFAULT_USER_PREFERENCES.fontFamily,
    density: partial?.density ?? DEFAULT_USER_PREFERENCES.density,
    sidebarMode: partial?.sidebarMode ?? DEFAULT_USER_PREFERENCES.sidebarMode,
    sidebarPosition: partial?.sidebarPosition ?? DEFAULT_USER_PREFERENCES.sidebarPosition,
    animationsEnabled: partial?.animationsEnabled ?? DEFAULT_USER_PREFERENCES.animationsEnabled,
    language: partial?.language ?? DEFAULT_USER_PREFERENCES.language,
    defaultAspectRatio: partial?.defaultAspectRatio ?? DEFAULT_USER_PREFERENCES.defaultAspectRatio,
    defaultCaptionStyle: partial?.defaultCaptionStyle ?? DEFAULT_USER_PREFERENCES.defaultCaptionStyle,
    defaultExportQuality:
      partial?.defaultExportQuality ?? DEFAULT_USER_PREFERENCES.defaultExportQuality,
    notificationsEnabled:
      partial?.notificationsEnabled ?? DEFAULT_USER_PREFERENCES.notificationsEnabled,
    widgets: {
      ...DEFAULT_USER_PREFERENCES.widgets,
      ...(partial?.widgets ?? {}),
    },
    updatedAt: partial?.updatedAt,
  };
}

function applyPreferencesToDom(prefs: UserPreferences) {
  const root = document.documentElement;
  const theme = getStudioThemeById(prefs.themeId);

  if (theme.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  root.style.colorScheme = theme.mode;
  root.style.setProperty('--app-canvas', theme.vars.canvas);
  root.style.setProperty('--app-surface', theme.vars.surface);
  root.style.setProperty('--app-sidebar', theme.vars.sidebar);
  root.style.setProperty('--app-elevated', theme.vars.elevated);
  root.style.setProperty('--app-border', theme.vars.border);
  root.style.setProperty('--app-text', theme.vars.text);
  root.style.setProperty('--app-text-muted', theme.vars.textMuted);
  root.style.setProperty('--app-text-subtle', theme.vars.textSubtle);
  root.style.setProperty('--app-accent', theme.vars.accent);
  root.style.setProperty('--app-accent-hover', theme.vars.accentHover);
  root.style.setProperty('--app-accent-secondary', theme.vars.accentSecondary);
  root.style.setProperty('--app-accent-soft', theme.vars.accentSoft);
  root.style.setProperty('--app-accent-ring', theme.vars.accentRing);
  root.style.setProperty('--app-accent-fg', theme.vars.accentFg);

  if (prefs.customBgHex && /^#[0-9a-fA-F]{6}$/.test(prefs.customBgHex)) {
    root.style.setProperty('--app-canvas', prefs.customBgHex);
  }

  if (prefs.customAccentHex && /^#[0-9a-fA-F]{6}$/.test(prefs.customAccentHex)) {
    root.style.setProperty('--app-accent', prefs.customAccentHex);
    root.style.setProperty('--app-accent-hover', prefs.customAccentHex);
    root.style.setProperty('--app-accent-soft', hexToRgba(prefs.customAccentHex, 0.16));
    root.style.setProperty('--app-accent-ring', hexToRgba(prefs.customAccentHex, 0.36));
    root.style.setProperty('--app-accent-fg', contrastTextForHex(prefs.customAccentHex));
  }

  const fontEntry =
    FONT_FAMILY_OPTIONS.find((f) => f.id === prefs.fontFamily) ?? FONT_FAMILY_OPTIONS[0];
  root.style.setProperty('--app-font-family', fontEntry.css);

  root.setAttribute('data-theme-id', theme.id);
  root.setAttribute('data-accent', prefs.accentColor);
  root.setAttribute('data-font-size', prefs.fontSize);
  root.setAttribute('data-density', prefs.density);
  root.setAttribute('data-animations', prefs.animationsEnabled ? 'on' : 'off');

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const activeBg =
      prefs.customBgHex && /^#[0-9a-fA-F]{6}$/.test(prefs.customBgHex)
        ? prefs.customBgHex
        : theme.vars.canvas;
    metaTheme.setAttribute('content', activeBg);
  }
}

interface PreferencesContextValue {
  preferences: UserPreferences;
  userKey: string;
  prefsSyncing: boolean;
  updatePreferences: (patch: Partial<Omit<UserPreferences, 'widgets'>> & { widgets?: Partial<DashboardWidgetPrefs> }) => Promise<void>;
  resetPreferences: () => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userKey = sanitizeUserKey(user?.uid);

  const [preferences, setPreferences] = useState<UserPreferences>(() => {
    try {
      const saved = localStorage.getItem(storageKeyFor('guest'));
      if (saved) return mergeWithDefaults(JSON.parse(saved) as Partial<UserPreferences>);
    } catch {
      // Ignore parse errors
    }
    return DEFAULT_USER_PREFERENCES;
  });
  const [prefsSyncing, setPrefsSyncing] = useState(false);

  // Immediately apply DOM attributes whenever preferences change
  useEffect(() => {
    applyPreferencesToDom(preferences);
  }, [preferences]);

  // Verify Firestore connectivity once on startup
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Restore isolated per-user preferences when active user changes
  useEffect(() => {
    let cancelled = false;
    try {
      const localRaw = localStorage.getItem(storageKeyFor(userKey));
      if (localRaw) {
        const parsed = mergeWithDefaults(JSON.parse(localRaw) as Partial<UserPreferences>);
        setPreferences(parsed);
      } else {
        setPreferences(DEFAULT_USER_PREFERENCES);
      }
    } catch {
      setPreferences(DEFAULT_USER_PREFERENCES);
    }

    if (userKey !== 'guest') {
      if (user?.provider === 'firebase' && user.emailVerified) {
        void ensureFirestoreUserProfile(user)
          .then(() => loadFirestoreUserPreferences(user))
          .then((cloudPrefs) => {
            if (cancelled || !cloudPrefs) return;
            const merged = mergeWithDefaults(cloudPrefs);
            setPreferences(merged);
            try {
              localStorage.setItem(storageKeyFor(userKey), JSON.stringify(merged));
            } catch {
              // Ignore
            }
          })
          .catch(() => {});
      }

      void fetch(`/api/user/preferences?userId=${encodeURIComponent(userKey)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { preferences?: Partial<UserPreferences> } | null) => {
          if (cancelled || !data?.preferences) return;
          const merged = mergeWithDefaults(data.preferences);
          setPreferences(merged);
          try {
            localStorage.setItem(storageKeyFor(userKey), JSON.stringify(merged));
          } catch {
            // Ignore
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [user, userKey]);

  const updatePreferences = useCallback(
    async (patch: Partial<Omit<UserPreferences, 'widgets'>> & { widgets?: Partial<DashboardWidgetPrefs> }) => {
      const next: UserPreferences = {
        ...preferences,
        ...patch,
        widgets: {
          ...preferences.widgets,
          ...(patch.widgets ?? {}),
        },
        updatedAt: new Date().toISOString(),
      };
      setPreferences(next);
      try {
        localStorage.setItem(storageKeyFor(userKey), JSON.stringify(next));
      } catch {
        // Ignore
      }

      if (userKey !== 'guest') {
        setPrefsSyncing(true);
        try {
          await Promise.allSettled([
            fetch('/api/user/preferences', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ userId: userKey, preferences: patch }),
            }),
            user?.provider === 'firebase' && user.emailVerified
              ? saveFirestoreUserPreferences(user, next)
              : Promise.resolve(),
          ]);
        } catch {
          // Non-fatal: local preference stays applied
        } finally {
          setPrefsSyncing(false);
        }
      }
    },
    [preferences, user, userKey]
  );

  const resetPreferences = useCallback(async () => {
    await updatePreferences(DEFAULT_USER_PREFERENCES);
  }, [updatePreferences]);

  return (
    <PreferencesContext.Provider
      value={{
        preferences,
        userKey,
        prefsSyncing,
        updatePreferences,
        resetPreferences,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used inside PreferencesProvider');
  return ctx;
}
