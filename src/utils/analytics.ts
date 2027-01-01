import { PRODUCTION_SITE_URL, getSeoPageByPath, isPrivateNoindexPath } from '../seo/pages';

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

const SESSION_KEY = 'aiclip_anon_sid';
const REF_KEY = 'aiclip_ref_source';

function getAnonSessionId(): string {
  try {
    let existing = localStorage.getItem(SESSION_KEY);
    if (!existing) {
      existing = `s_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
      localStorage.setItem(SESSION_KEY, existing);
    }
    return existing;
  } catch {
    return 'mem_session';
  }
}

function getCapturedReferrer(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref') || params.get('utm_source');
    if (refParam) {
      localStorage.setItem(REF_KEY, refParam.slice(0, 80));
      return refParam.slice(0, 80);
    }
    const stored = localStorage.getItem(REF_KEY);
    if (stored) return stored;
    if (document.referrer && !document.referrer.startsWith(window.location.origin)) {
      return document.referrer.slice(0, 160);
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

let gaInitialized = false;

export function initOptionalGa4(): void {
  if (gaInitialized || typeof window === 'undefined') return;
  const measurementId = (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
  if (!measurementId || !/^G-[A-Z0-9]+$/i.test(measurementId)) return;
  gaInitialized = true;

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);

  window.dataLayer = window.dataLayer || [];
  window.gtag = function (...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', measurementId, { send_page_view: false });
}

export function trackEvent(
  event: FunnelEventType,
  opts?: { path?: string; userId?: string }
): void {
  if (typeof window === 'undefined') return;
  initOptionalGa4();
  const pagePath = opts?.path || window.location.pathname || '/';
  const referrer = getCapturedReferrer();

  try {
    if (window.gtag) {
      window.gtag('event', event, {
        page_path: pagePath,
        ...(referrer ? { traffic_source: referrer } : {}),
      });
    }
  } catch {
    // ignore GA errors
  }

  try {
    void fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        event,
        path: pagePath,
        sessionId: getAnonSessionId(),
        userId: opts?.userId,
        referrer: referrer || undefined,
      }),
    }).catch(() => {});
  } catch {
    // ignore network errors
  }
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function syncClientSeoForPath(pathname: string): void {
  if (typeof document === 'undefined') return;
  const page = getSeoPageByPath(pathname);
  const privatePage = isPrivateNoindexPath(pathname);
  const origin =
    typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
      ? PRODUCTION_SITE_URL
      : PRODUCTION_SITE_URL;
  const canonicalUrl = `${origin}${pathname === '/' ? '/' : pathname.replace(/\/+$/, '')}`;

  if (page) {
    document.title = page.title;
    upsertMeta('name', 'description', page.description);
    upsertMeta('name', 'robots', 'index, follow');
    upsertCanonical(canonicalUrl);
    upsertMeta('property', 'og:title', page.title);
    upsertMeta('property', 'og:description', page.description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('name', 'twitter:title', page.title);
    upsertMeta('name', 'twitter:description', page.description);
  } else if (privatePage) {
    upsertMeta('name', 'robots', 'noindex, nofollow');
    upsertCanonical(canonicalUrl);
  }
}
