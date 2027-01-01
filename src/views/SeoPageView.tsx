import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Moon,
  Send,
  Share2,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useStudio } from '../context/StudioContext';
import { PUBLIC_SEO_PAGES, type SeoPageConfig } from '../seo/pages';
import { syncClientSeoForPath, trackEvent } from '../utils/analytics';

export function SeoPageView({ page }: { page: SeoPageConfig }) {
  const { user } = useAuth();
  const { preferences, updatePreferences } = usePreferences();
  const { toast } = useStudio();

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState('');
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    syncClientSeoForPath(page.path);
    trackEvent('page_view', { path: page.path, userId: user?.uid });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [page.path, user?.uid]);

  const handleShare = () => {
    const shareUrl = `${window.location.origin}${page.path}?ref=share`;
    trackEvent('share_clicked', { path: page.path, userId: user?.uid });
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(shareUrl).then(() => {
        setCopiedShare(true);
        toast('Page link copied to clipboard.', 'success');
        setTimeout(() => setCopiedShare(false), 2000);
      });
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSending(true);
    try {
      const res = await fetch('/api/analytics/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          message: contactMessage.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Could not send message.');
      }
      setSent(true);
      setContactName('');
      setContactEmail('');
      setContactMessage('');
      toast('Message saved! Thank you for reaching out.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const footerLinks = PUBLIC_SEO_PAGES.filter((p) => p.showInFooter);

  return (
    <div className="min-h-screen bg-[var(--app-canvas)] text-[var(--app-text)] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 h-16 border-b border-[var(--app-border)] bg-[var(--app-canvas)]/95 backdrop-blur-md">
        <div className="max-w-[1160px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="font-[var(--font-display)] text-lg font-bold tracking-tight text-[var(--app-text)] whitespace-nowrap shrink-0"
          >
            AI Clip Studio
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--app-text-muted)]">
            <Link to="/ai-clip-generator" className="hover:text-[var(--app-text)]">Features</Link>
            <Link to="/pricing" className="hover:text-[var(--app-text)]">Pricing</Link>
            <Link to="/blog" className="hover:text-[var(--app-text)]">Blog</Link>
            <Link to="/about" className="hover:text-[var(--app-text)]">About</Link>
            <Link to="/contact" className="hover:text-[var(--app-text)]">Contact</Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={() => {
                const nextMode = preferences.theme === 'dark' ? 'light' : 'dark';
                void updatePreferences({
                  theme: nextMode,
                  themeId: nextMode === 'dark' ? 'midnight-pro' : 'arctic-white',
                  customBgHex: '',
                  customAccentHex: '',
                });
              }}
              className="p-2 rounded-lg border border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] cursor-pointer"
            >
              {preferences.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to={user ? '/dashboard' : '/signup'}
              className="inline-flex items-center min-h-[40px] px-4 rounded-lg btn-accent text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {user ? 'Open Studio' : 'Start Free'}
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1000px] w-full mx-auto px-5 sm:px-8 py-12 sm:py-16 space-y-12">
        <section className="space-y-5">
          <div className="text-sm font-medium text-accent">{page.eyebrow}</div>
          <h1
            className="font-[var(--font-display)] font-bold tracking-tight text-[var(--app-text)] leading-[1.1]"
            style={{ fontSize: 'clamp(2rem, 4vw, 3.1rem)', textWrap: 'balance' }}
          >
            {page.h1}
          </h1>
          <p className="text-[16px] leading-relaxed text-[var(--app-text-muted)] max-w-2xl">
            {page.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to={user && page.ctaTo === '/signup' ? '/dashboard' : page.ctaTo}
              className="inline-flex items-center gap-2 min-h-[46px] px-6 rounded-xl btn-accent text-sm font-semibold"
            >
              {user && page.ctaTo === '/signup' ? 'Go to Dashboard' : page.ctaLabel}
              <ArrowRight className="w-4 h-4" />
            </Link>
            {page.secondaryCtaLabel && page.secondaryCtaTo && (
              <Link
                to={page.secondaryCtaTo}
                className="inline-flex items-center gap-2 min-h-[46px] px-5 rounded-xl border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-sm font-medium text-[var(--app-text)]"
              >
                {page.secondaryCtaLabel}
              </Link>
            )}
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-2 min-h-[46px] px-4 rounded-xl border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-sm text-[var(--app-text-muted)] hover:text-[var(--app-text)] cursor-pointer"
            >
              {copiedShare ? <Check className="w-4 h-4 text-emerald-500" /> : <Share2 className="w-4 h-4" />}
              {copiedShare ? 'Copied' : 'Share'}
            </button>
          </div>
        </section>

        {/* Rich Editorial Sections */}
        <section className="space-y-6">
          {page.sections.map((sec) => (
            <article key={sec.heading} className="glass-card rounded-2xl p-6 sm:p-7 space-y-3">
              <h2 className="font-[var(--font-display)] text-xl font-bold text-[var(--app-text)]">
                {sec.heading}
              </h2>
              <p className="text-[15px] text-[var(--app-text-muted)] leading-relaxed">{sec.body}</p>
              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="space-y-2 pt-2 text-sm text-[var(--app-text-muted)]">
                  {sec.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </section>

        {/* Real Contact Form on /contact */}
        {page.path === '/contact' && (
          <section className="glass-card rounded-2xl p-6 sm:p-8 space-y-4">
            <h2 className="font-[var(--font-display)] text-xl font-bold text-[var(--app-text)]">
              Send a message
            </h2>
            <form onSubmit={handleContactSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
                  <span>Name</span>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Your name"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
                  />
                </label>
                <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
                  <span>Email</span>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
                  />
                </label>
              </div>
              <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
                <span>Message</span>
                <textarea
                  rows={4}
                  required
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Share your feedback, YouTube channel, or question..."
                  className="w-full p-3.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
                />
              </label>
              {formError && <p className="text-xs text-rose-500">{formError}</p>}
              {sent && (
                <p className="text-xs text-emerald-500 font-medium">
                  Message saved on our server — thank you for reaching out!
                </p>
              )}
              <button
                type="submit"
                disabled={sending}
                className="min-h-[46px] px-6 rounded-xl btn-accent text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {sending ? 'Sending…' : 'Send Message'}
              </button>
            </form>
          </section>
        )}

        {/* FAQs */}
        {page.faqs && page.faqs.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-[var(--font-display)] text-2xl font-bold text-[var(--app-text)]">
              Frequently Asked Questions
            </h2>
            <div className="space-y-3">
              {page.faqs.map((f) => (
                <div key={f.q} className="glass-card rounded-2xl p-5 space-y-1.5">
                  <h3 className="font-semibold text-[15px] text-[var(--app-text)]">{f.q}</h3>
                  <p className="text-sm text-[var(--app-text-muted)] leading-relaxed">{f.a}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Footer with Internal SEO Links */}
      <footer className="border-t border-[var(--app-border)] py-8 px-5 sm:px-8">
        <div className="max-w-[1160px] mx-auto space-y-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--app-text-muted)]">
            <Link to="/" className="font-semibold text-[var(--app-text)]">AI Clip Studio</Link>
            {footerLinks.map((lnk) => (
              <Link key={lnk.path} to={lnk.path} className="hover:text-[var(--app-text)]">
                {lnk.navLabel || lnk.title}
              </Link>
            ))}
          </div>
          <div className="text-xs text-[var(--app-text-subtle)]">
            © {new Date().getFullYear()} AI Clip Studio — Turn long videos into vertical Shorts with AI.
          </div>
        </div>
      </footer>
    </div>
  );
}
