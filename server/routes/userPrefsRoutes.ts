import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { STATE_FILE } from '../config/env.ts';
import { getStore } from '../config/store.ts';
import { DEFAULT_USER_PREFERENCES, type UserPreferences } from '../../src/types.ts';

const PREFS_FILE = path.join(path.dirname(STATE_FILE), 'user_preferences.json');

const UserIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{3,80}$/, 'Invalid user identifier.');

const OptionalHexSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || /^#[0-9a-fA-F]{6}$/.test(val), 'Color must be empty or a 6-digit hex code like #f97316.');

const PreferencesPatchSchema = z.object({
  userId: UserIdSchema,
  preferences: z.object({
    theme: z.enum(['dark', 'light']).optional(),
    themeId: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{2,40}$/)
      .optional(),
    accentColor: z.enum(['orange', 'cobalt', 'emerald', 'rose']).optional(),
    customAccentHex: OptionalHexSchema.optional(),
    customBgHex: OptionalHexSchema.optional(),
    fontSize: z.enum(['small', 'medium', 'large']).optional(),
    fontFamily: z.enum(['jakarta', 'manrope', 'system', 'mono']).optional(),
    density: z.enum(['comfortable', 'compact']).optional(),
    sidebarMode: z.enum(['expanded', 'compact']).optional(),
    sidebarPosition: z.enum(['left', 'right']).optional(),
    animationsEnabled: z.boolean().optional(),
    language: z.enum(['english', 'hinglish', 'hindi']).optional(),
    defaultAspectRatio: z.enum(['9:16', '16:9', '1:1']).optional(),
    defaultCaptionStyle: z
      .enum(['clean', 'bold', 'gaming', 'minimal', 'highlighted'])
      .optional(),
    defaultExportQuality: z.enum(['720p', '1080p']).optional(),
    notificationsEnabled: z.boolean().optional(),
    widgets: z
      .object({
        showHero: z.boolean().optional(),
        showKpis: z.boolean().optional(),
        showPipelineChart: z.boolean().optional(),
        showShortcuts: z.boolean().optional(),
        showRecentRuns: z.boolean().optional(),
        showTopCandidates: z.boolean().optional(),
      })
      .optional(),
  }),
});

function readPrefsMap(): Record<string, UserPreferences> {
  try {
    if (!fs.existsSync(PREFS_FILE)) return {};
    const raw = fs.readFileSync(PREFS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, UserPreferences>) : {};
  } catch {
    return {};
  }
}

function writePrefsMap(map: Record<string, UserPreferences>): void {
  const dir = path.dirname(PREFS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmp = `${PREFS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(map, null, 2), 'utf8');
  fs.renameSync(tmp, PREFS_FILE);
}

function mergePrefs(existing: Partial<UserPreferences> | undefined): UserPreferences {
  return {
    theme: existing?.theme ?? DEFAULT_USER_PREFERENCES.theme,
    themeId: existing?.themeId ?? DEFAULT_USER_PREFERENCES.themeId,
    accentColor: existing?.accentColor ?? DEFAULT_USER_PREFERENCES.accentColor,
    customAccentHex: existing?.customAccentHex ?? DEFAULT_USER_PREFERENCES.customAccentHex,
    customBgHex: existing?.customBgHex ?? DEFAULT_USER_PREFERENCES.customBgHex,
    fontSize: existing?.fontSize ?? DEFAULT_USER_PREFERENCES.fontSize,
    fontFamily: existing?.fontFamily ?? DEFAULT_USER_PREFERENCES.fontFamily,
    density: existing?.density ?? DEFAULT_USER_PREFERENCES.density,
    sidebarMode: existing?.sidebarMode ?? DEFAULT_USER_PREFERENCES.sidebarMode,
    sidebarPosition: existing?.sidebarPosition ?? DEFAULT_USER_PREFERENCES.sidebarPosition,
    animationsEnabled: existing?.animationsEnabled ?? DEFAULT_USER_PREFERENCES.animationsEnabled,
    language: existing?.language ?? DEFAULT_USER_PREFERENCES.language,
    defaultAspectRatio: existing?.defaultAspectRatio ?? DEFAULT_USER_PREFERENCES.defaultAspectRatio,
    defaultCaptionStyle: existing?.defaultCaptionStyle ?? DEFAULT_USER_PREFERENCES.defaultCaptionStyle,
    defaultExportQuality:
      existing?.defaultExportQuality ?? DEFAULT_USER_PREFERENCES.defaultExportQuality,
    notificationsEnabled:
      existing?.notificationsEnabled ?? DEFAULT_USER_PREFERENCES.notificationsEnabled,
    widgets: {
      ...DEFAULT_USER_PREFERENCES.widgets,
      ...(existing?.widgets ?? {}),
    },
    updatedAt: existing?.updatedAt,
  };
}

function parseAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function maskUserId(id: string): string {
  if (id.length <= 8) return id;
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}

export const userPrefsRouter = express.Router();

userPrefsRouter.get('/preferences', (req, res) => {
  const rawUserId = String(req.query.userId ?? '').trim();
  const parsedId = UserIdSchema.safeParse(rawUserId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Valid userId query parameter is required.' });
    return;
  }
  const map = readPrefsMap();
  const prefs = mergePrefs(map[parsedId.data]);
  res.json({ userId: parsedId.data, preferences: prefs });
});

userPrefsRouter.put('/preferences', (req, res) => {
  const parsed = PreferencesPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid preferences payload.',
    });
    return;
  }
  const { userId, preferences } = parsed.data;
  const map = readPrefsMap();
  const current = mergePrefs(map[userId]);
  const updated: UserPreferences = {
    ...current,
    ...preferences,
    widgets: {
      ...current.widgets,
      ...(preferences.widgets ?? {}),
    },
    updatedAt: new Date().toISOString(),
  };
  map[userId] = updated;
  writePrefsMap(map);
  res.json({ userId, preferences: updated });
});

userPrefsRouter.get('/admin/stats', (req, res) => {
  const adminEmails = parseAdminEmails();
  const adminGateConfigured = adminEmails.length > 0;
  if (adminGateConfigured) {
    const reqEmail = String(req.header('x-admin-email') || '').trim().toLowerCase();
    if (!reqEmail || !adminEmails.includes(reqEmail)) {
      res.status(403).json({
        error: 'Access restricted. Sign in with an email listed in ADMIN_EMAILS on the server.',
        adminGateConfigured: true,
      });
      return;
    }
  }

  const prefsMap = readPrefsMap();
  const entries = Object.entries(prefsMap);
  const themeCounts: Record<string, number> = {};
  const languageCounts: Record<string, number> = {};

  const profiles = entries
    .map(([id, rawPrefs]) => {
      const p = mergePrefs(rawPrefs);
      themeCounts[p.themeId] = (themeCounts[p.themeId] || 0) + 1;
      languageCounts[p.language] = (languageCounts[p.language] || 0) + 1;
      return {
        id: maskUserId(id),
        themeId: p.themeId,
        themeMode: p.theme,
        language: p.language,
        sidebarPosition: p.sidebarPosition,
        updatedAt: p.updatedAt ?? null,
      };
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, 50);

  const store = getStore();
  res.json({
    adminGateConfigured,
    totals: {
      preferenceProfiles: entries.length,
      projects: store.projects.length,
      discoveredVideos: store.discoveredVideos.length,
      media: store.media.length,
      transcripts: store.transcripts.length,
      candidates: store.candidates.length,
      exportedClips: store.exportedClips.length,
      stories: store.stories.length,
      agentRuns: store.agentRuns.length,
      channels: store.channels.length,
    },
    themeAdoption: Object.entries(themeCounts)
      .map(([themeId, count]) => ({ themeId, count }))
      .sort((a, b) => b.count - a.count),
    languageAdoption: Object.entries(languageCounts)
      .map(([language, count]) => ({ language, count }))
      .sort((a, b) => b.count - a.count),
    profiles,
  });
});
