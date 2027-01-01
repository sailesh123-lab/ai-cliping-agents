import fs from 'fs';
import path from 'path';
import { STORAGE_DIR } from '../config/env.ts';
import { newId } from '../config/store.ts';

const ANALYTICS_FILE = path.join(STORAGE_DIR, 'funnel_analytics.json');
const CONTACTS_FILE = path.join(STORAGE_DIR, 'contact_messages.json');

export type FunnelEventType =
  | 'homepage_visit'
  | 'page_view'
  | 'signup_started'
  | 'signup_completed'
  | 'first_video_submitted'
  | 'analysis_completed'
  | 'first_clip_generated'
  | 'clip_downloaded'
  | 'share_clicked';

export interface FunnelEventRecord {
  id: string;
  event: FunnelEventType;
  path: string;
  sessionHash: string; // Anonymous non-PII session hash
  userId?: string;
  referrer?: string;
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  message: string;
  createdAt: string;
}

interface AnalyticsFileShape {
  events: FunnelEventRecord[];
}

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

export function recordFunnelEvent(params: {
  event: FunnelEventType;
  path?: string;
  sessionHash?: string;
  userId?: string;
  referrer?: string;
}): FunnelEventRecord {
  const data = readJson<AnalyticsFileShape>(ANALYTICS_FILE, { events: [] });
  const events = Array.isArray(data.events) ? data.events : [];
  const rec: FunnelEventRecord = {
    id: newId('ev'),
    event: params.event,
    path: (params.path || '/').slice(0, 160),
    sessionHash: (params.sessionHash || 'server').slice(0, 64),
    userId: params.userId ? params.userId.slice(0, 80) : undefined,
    referrer: params.referrer ? params.referrer.slice(0, 180) : undefined,
    createdAt: new Date().toISOString(),
  };
  events.push(rec);
  // Keep latest 10,000 events bounded for disk safety
  const trimmed = events.length > 10000 ? events.slice(-10000) : events;
  writeJsonAtomic(ANALYTICS_FILE, { events: trimmed });
  return rec;
}

export function saveContactInquiry(params: {
  name: string;
  email: string;
  message: string;
}): ContactInquiry {
  const list = readJson<ContactInquiry[]>(CONTACTS_FILE, []);
  const item: ContactInquiry = {
    id: newId('msg'),
    name: params.name.trim().slice(0, 120),
    email: params.email.trim().toLowerCase().slice(0, 180),
    message: params.message.trim().slice(0, 3000),
    createdAt: new Date().toISOString(),
  };
  const next = [item, ...(Array.isArray(list) ? list : [])].slice(0, 500);
  writeJsonAtomic(CONTACTS_FILE, next);
  return item;
}

export function getAnalyticsSummary(registeredUsersCount: number) {
  const data = readJson<AnalyticsFileShape>(ANALYTICS_FILE, { events: [] });
  const events = Array.isArray(data.events) ? data.events : [];
  const contacts = readJson<ContactInquiry[]>(CONTACTS_FILE, []);

  const since7d = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const counts: Record<FunnelEventType, number> = {
    homepage_visit: 0,
    page_view: 0,
    signup_started: 0,
    signup_completed: 0,
    first_video_submitted: 0,
    analysis_completed: 0,
    first_clip_generated: 0,
    clip_downloaded: 0,
    share_clicked: 0,
  };

  const uniqueVisitorSessions = new Set<string>();
  const activeUsers7d = new Set<string>();
  const topPages: Record<string, number> = {};
  const topReferrers: Record<string, number> = {};

  for (const ev of events) {
    if (ev.event in counts) {
      counts[ev.event] += 1;
    }
    if (ev.sessionHash && ev.sessionHash !== 'server') {
      uniqueVisitorSessions.add(ev.sessionHash);
    }
    const ts = Date.parse(ev.createdAt);
    if (!Number.isNaN(ts) && ts >= since7d) {
      if (ev.userId && ev.userId !== 'guest') {
        activeUsers7d.add(ev.userId);
      } else if (ev.sessionHash && ev.sessionHash !== 'server') {
        activeUsers7d.add(`sess:${ev.sessionHash}`);
      }
    }
    if (ev.event === 'page_view' || ev.event === 'homepage_visit') {
      const p = ev.path || '/';
      topPages[p] = (topPages[p] || 0) + 1;
    }
    if (ev.referrer) {
      try {
        const refHost = ev.referrer.startsWith('http')
          ? new URL(ev.referrer).hostname.replace(/^www\./, '')
          : ev.referrer;
        if (refHost) {
          topReferrers[refHost] = (topReferrers[refHost] || 0) + 1;
        }
      } catch {
        // ignore invalid referrer strings
      }
    }
  }

  const totalVisitors = uniqueVisitorSessions.size;
  const totalRegistrations = Math.max(registeredUsersCount, counts.signup_completed);
  const signupConversionPct =
    totalVisitors > 0 ? Math.min(100, Math.round((totalRegistrations / totalVisitors) * 1000) / 10) : 0;
  const activationRatePct =
    totalRegistrations > 0
      ? Math.min(100, Math.round((counts.first_clip_generated / totalRegistrations) * 1000) / 10)
      : 0;

  return {
    totals: {
      uniqueVisitors: totalVisitors,
      homepageVisits: counts.homepage_visit,
      pageViews: counts.page_view + counts.homepage_visit,
      signupStarted: counts.signup_started,
      registrations: totalRegistrations,
      activeUsers7d: activeUsers7d.size,
      videoSubmissions: counts.first_video_submitted,
      analysesCompleted: counts.analysis_completed,
      clipsGenerated: counts.first_clip_generated,
      clipDownloads: counts.clip_downloaded,
      sharesClicked: counts.share_clicked,
      contactInquiries: Array.isArray(contacts) ? contacts.length : 0,
    },
    conversionRates: {
      visitorToSignupPct: signupConversionPct,
      signupToClipPct: activationRatePct,
    },
    topPages: Object.entries(topPages)
      .map(([route, views]) => ({ route, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 10),
    topReferrers: Object.entries(topReferrers)
      .map(([source, visits]) => ({ source, visits }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10),
    recentContacts: (Array.isArray(contacts) ? contacts : []).slice(0, 20),
    totalEventsLogged: events.length,
  };
}
