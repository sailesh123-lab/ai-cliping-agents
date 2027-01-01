import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import type { AppAuthUser } from '../context/AuthContext';
import type { UserPreferences } from '../types';
import { db, handleFirestoreError, OperationType } from './firestore';

function sanitizeDisplayName(raw: string | null | undefined): string {
  return (raw || 'Creator').trim().slice(0, 120) || 'Creator';
}

function sanitizeHex(raw: string | undefined): string {
  const val = (raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(val) ? val : '';
}

export async function ensureFirestoreUserProfile(user: AppAuthUser): Promise<void> {
  if (user.provider !== 'firebase' || !user.emailVerified) return;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName: sanitizeDisplayName(user.displayName || user.email?.split('@')[0]),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.email) payload.email = user.email.slice(0, 180);
      if (user.photoURL) payload.photoURL = user.photoURL.slice(0, 500);
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function loadFirestoreUserPreferences(
  user: AppAuthUser
): Promise<Partial<UserPreferences> | null> {
  if (user.provider !== 'firebase' || !user.emailVerified) return null;
  const prefPath = `users/${user.uid}/preferences/settings`;
  const ref = doc(db, 'users', user.uid, 'preferences', 'settings');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      theme: data.theme as UserPreferences['theme'],
      themeId: data.themeId as string,
      accentColor: data.accentColor as UserPreferences['accentColor'],
      customAccentHex: typeof data.customAccentHex === 'string' ? data.customAccentHex : '',
      customBgHex: typeof data.customBgHex === 'string' ? data.customBgHex : '',
      fontSize: data.fontSize as UserPreferences['fontSize'],
      fontFamily: data.fontFamily as UserPreferences['fontFamily'],
      density: data.density as UserPreferences['density'],
      sidebarMode: data.sidebarMode as UserPreferences['sidebarMode'],
      sidebarPosition: data.sidebarPosition as UserPreferences['sidebarPosition'],
      animationsEnabled: Boolean(data.animationsEnabled),
      language: data.language as UserPreferences['language'],
      defaultAspectRatio: data.defaultAspectRatio as UserPreferences['defaultAspectRatio'],
      defaultCaptionStyle: data.defaultCaptionStyle as UserPreferences['defaultCaptionStyle'],
      defaultExportQuality: data.defaultExportQuality as UserPreferences['defaultExportQuality'],
      notificationsEnabled: Boolean(data.notificationsEnabled),
      widgets: data.widgets as UserPreferences['widgets'],
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, prefPath);
  }
}

export async function saveFirestoreUserPreferences(
  user: AppAuthUser,
  prefs: UserPreferences
): Promise<void> {
  if (user.provider !== 'firebase' || !user.emailVerified) return;
  await ensureFirestoreUserProfile(user);
  const prefPath = `users/${user.uid}/preferences/settings`;
  const ref = doc(db, 'users', user.uid, 'preferences', 'settings');
  const fields = {
    theme: prefs.theme,
    themeId: prefs.themeId,
    accentColor: prefs.accentColor,
    customAccentHex: sanitizeHex(prefs.customAccentHex),
    customBgHex: sanitizeHex(prefs.customBgHex),
    fontSize: prefs.fontSize,
    fontFamily: prefs.fontFamily,
    density: prefs.density,
    sidebarMode: prefs.sidebarMode,
    sidebarPosition: prefs.sidebarPosition,
    animationsEnabled: prefs.animationsEnabled,
    language: prefs.language,
    defaultAspectRatio: prefs.defaultAspectRatio,
    defaultCaptionStyle: prefs.defaultCaptionStyle,
    defaultExportQuality: prefs.defaultExportQuality,
    notificationsEnabled: prefs.notificationsEnabled,
    widgets: {
      showHero: prefs.widgets.showHero,
      showKpis: prefs.widgets.showKpis,
      showPipelineChart: prefs.widgets.showPipelineChart,
      showShortcuts: prefs.widgets.showShortcuts,
      showRecentRuns: prefs.widgets.showRecentRuns,
      showTopCandidates: prefs.widgets.showTopCandidates,
    },
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, fields);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, prefPath);
  }
}
