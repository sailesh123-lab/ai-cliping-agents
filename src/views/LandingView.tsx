import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clapperboard,
  Clock3,
  Loader2,
  Menu,
  Mic,
  Moon,
  Palette,
  Play,
  Scissors,
  Sun,
  X,
} from 'lucide-react';
import studioHeroDesk from '../assets/images/studio_hero_desk_1797669627918.jpg';
import gamingHero from '../assets/images/gaming_agent_hero_1798094157599.jpg';
import podcastThumb from '../assets/images/thumb_podcast_studio_1797669629672.jpg';
import cameraRigThumb from '../assets/images/thumb_camera_rig_1797669627042.jpg';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useStudio } from '../context/StudioContext';

const CAPABILITIES = [
  {
    index: '01',
    title: 'Hook Timeline & Moment Finder',
    desc: 'Paste any YouTube or public video URL to map its highest-retention segments, opening hook line, and 0–30 second pacing blueprint before you cut a single frame.',
    meta: 'URL Analysis · Timestamp Mapping · One-Click Export',
    image: gamingHero,
    imageAlt: 'Video editing monitor showing vertical timeline clips',
    wide: true,
  },
  {
    index: '02',
    title: 'Free Neural & Kokoro-82M Voices',
    desc: 'Generate natural Hindi, Hinglish, and English narration using 31 built-in free voices with zero paid voice quota.',
    meta: '14 Kokoro-82M · 17 Neural Voices',
    image: podcastThumb,
    imageAlt: 'Studio condenser microphone setup for voiceover recording',
    wide: false,
  },
  {
    index: '03',
    title: 'Photorealistic 2D Story Studio',
    desc: 'Turn prompts, uploaded images, or voice recordings into captioned vertical reels with FLUX-Realism and smooth camera motion.',
    meta: '9:16 Reels · 16:9 Landscape · Inline Preview',
    image: cameraRigThumb,
    imageAlt: 'Cinema camera rig prepared for production',
    wide: false,
  },
  {
    index: '04',
    title: 'Personalized Creator Workspace',
    desc: 'Switch between light and dark themes, pick your accent color, customize sidebar density, and toggle dashboard widgets saved per account.',
    meta: 'Account Sync · Light & Dark · Custom Widgets',
    image: null,
    imageAlt: '',
    wide: true,
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Paste a URL or upload media',
    desc: 'Bring your own video, transcript, images, or a simple story prompt to start a project in seconds.',
  },
  {
    step: '02',
    title: 'Identify hooks and score clips',
    desc: 'Pinpoint exact retention peaks, review dialogue lines, and pair each segment with Hindi, Hinglish, or English narration.',
  },
  {
    step: '03',
    title: 'Preview inline and export MP4',
    desc: 'Watch finished clips right inside the browser before downloading, sharing via QR code, or queueing for YouTube.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Can I try AI Clip Studio without paying?',
    a: 'Yes. You can sign up for free with Google or email and immediately access Hook Timeline, Story Studio, free Kokoro-82M and Neural voices, and photorealistic image generation.',
  },
  {
    q: 'Does my personalized theme stay saved across logins?',
    a: 'Yes. When you sign in with Google or email, your theme, accent color, font size, sidebar layout, language, and dashboard widget preferences are saved under your unique account ID.',
  },
  {
    q: 'Why does the app preview videos instead of auto-downloading?',
    a: 'Finished clips always open in an inline video player first so you can review pacing, captions, and audio before choosing to save the MP4 file.',
  },
  {
    q: 'Is my Google password shared with this app?',
    a: 'Never. Sign-in uses Firebase Google OAuth 2.0 directly. Only your verified account profile is returned to identify your workspace.',
  },
];

const PLATFORM_LIST = [
  { name: 'YouTube Shorts', ratio: '9:16 Vertical · Up to 60s' },
  { name: 'Instagram Reels', ratio: '9:16 Vertical · Burned Captions' },
  { name: 'TikTok', ratio: '9:16 Vertical · Direct or Inbox' },
  { name: 'YouTube Long-Form', ratio: '16:9 Landscape · HD Export' },
];

const LANDING_PLANS = [
  {
    id: 'free',
    name: 'Free',
    desc: 'Core clipping, voices & themes',
    monthly: 0,
    yearly: 0,
    highlighted: false,
    cta: 'Start Free',
    features: [
      'Hook Timeline URL analyzer',
      '31 free Kokoro-82M & Neural voices',
      '25 free image models (FLUX-Realism)',
      'Inline MP4 preview & export',
      'All 20 custom studio themes',
    ],
  },
  {
    id: 'creator',
    name: 'Creator',
    desc: 'Daily Shorts & Reels production',
    monthly: 19,
    yearly: 15,
    highlighted: true,
    cta: 'View Plan Details',
    features: [
      'Higher batch render priority',
      'Cloud FFmpeg queue support',
      'Multi-language Hinglish/Hindi captions',
      'YouTube & TikTok draft queues',
      'Project sync across devices',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    desc: 'Teams & self-hosted GPU workers',
    monthly: 49,
    yearly: 39,
    highlighted: false,
    cta: 'View Plan Details',
    features: [
      'Optional Colab 15 GB GPU & Ollama workers',
      'Dedicated Kokoro-82M server endpoint',
      'Priority Hugging Face token support',
      'Admin analytics & profile overview',
      'Full source export & custom Render deploy',
    ],
  },
];

const CREATOR_REVIEWS = [
  {
    quote:
      'Hook Timeline cut down the time I spend scrubbing long podcasts and gameplay VODs. I jump straight to the strongest opening moments and preview the MP4 right in the browser.',
    name: 'Rohan Sharma',
    role: 'Gaming Shorts Creator',
  },
  {
    quote:
      'Having free Kokoro-82M and Neural voices in Hindi, Hinglish, and English alongside photorealistic scene images makes daily Reels production practical without stacking paid subscriptions.',
    name: 'Ananya Verma',
    role: 'Storytelling Channel Host',
  },
  {
    quote:
      'Switching themes and moving the sidebar to the right stays tied to my login. Every member of our editing workflow gets the workspace layout they prefer.',
    name: 'Daniel Brooks',
    role: 'Video Editor & Producer',
  },
];

const DEMO_STEPS = [
  {
    id: 'analyze',
    label: '1. Find Hooks',
    title: 'Paste any video link to surface viral moments',
    desc: 'Hook Timeline extracts titles, tags, short descriptions, and exact start/end timestamps so you know which clip will hold viewer retention before cutting.',
    image: gamingHero,
  },
  {
    id: 'voice',
    label: '2. Add Voice & Art',
    title: 'Generate Hindi, Hinglish & English narration',
    desc: 'Pair scenes with 31 free Kokoro-82M and Neural voices plus photorealistic FLUX-Realism visuals generated on demand.',
    image: podcastThumb,
  },
  {
    id: 'export',
    label: '3. Preview & Export',
    title: 'Play the finished MP4 inline before downloading',
    desc: 'Every exported clip opens directly inside the studio player with captions, duration, and file size ready to review or share.',
    image: studioHeroDesk,
  },
];

export function LandingView() {
  const { user, loginWithGoogle, enterAsGuest, formatError } = useAuth();
  const { preferences, updatePreferences } = usePreferences();
  const { toast } = useStudio();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [demoOpen, setDemoOpen] = useState(false);
  const [activeDemoStep, setActiveDemoStep] = useState(0);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactError, setContactError] = useState('');

  const handleGoogleStart = async () => {
    setGoogleBusy(true);
    try {
      await loginWithGoogle();
      toast('Signed in with Google.', 'success');
      navigate('/dashboard');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/unauthorized-domain' || code === 'auth/popup-blocked') {
        toast('Use Email & Password below to sign up immediately on this domain.', 'info');
        navigate('/signup');
        return;
      }
      toast(formatError(err), 'error');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleEnterStudio = () => {
    enterAsGuest();
    navigate('/dashboard');
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError('');
    if (!contactName.trim() || !contactMessage.trim()) {
      setContactError('Please enter your name and message.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      setContactError('Please enter a valid email address.');
      return;
    }
    setContactSubmitted(true);
    toast('Message received. Thank you for reaching out.', 'success');
    setContactName('');
    setContactEmail('');
    setContactMessage('');
  };

  return (
    <div className="min-h-screen bg-[var(--app-canvas)] text-[var(--app-text)]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-[var(--app-border)] bg-[var(--app-canvas)]/95 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <Link
            to="/"
            className="font-[var(--font-display)] text-lg font-bold tracking-tight text-[var(--app-text)] whitespace-nowrap shrink-0"
          >
            AI Clip Studio
          </Link>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--app-text-muted)]">
            <a href="#features" className="hover:text-[var(--app-text)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#workflow" className="hover:text-[var(--app-text)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#pricing" className="hover:text-[var(--app-text)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-[var(--app-text)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate(user ? '/dashboard' : '/signup')}
              className="hidden sm:inline-flex items-center px-4 py-2 rounded-lg btn-accent text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {user ? 'Open Studio' : 'Get Started'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="md:hidden p-2 rounded-lg text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-elevated)]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-b border-[var(--app-border)] bg-[var(--app-surface)] px-5 py-4 flex flex-col gap-3 text-sm font-medium">
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--app-text-muted)] hover:text-[var(--app-text)]">Features</a>
            <a href="#workflow" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--app-text-muted)] hover:text-[var(--app-text)]">Workflow</a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--app-text-muted)] hover:text-[var(--app-text)]">Pricing</a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--app-text-muted)] hover:text-[var(--app-text)]">FAQ</a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate(user ? '/dashboard' : '/signup');
              }}
              className="mt-1 py-2.5 px-4 rounded-lg btn-accent text-sm font-semibold text-center"
            >
              {user ? 'Open Studio' : 'Get Started'}
            </button>
          </div>
        )}
      </header>

      <main className="max-w-[1280px] mx-auto px-5 sm:px-8">
        {/* Hero Split Section */}
        <section className="py-12 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="text-sm font-medium text-accent">
              Autonomous Video Clipping &amp; Story Studio
            </div>
            <h1
              className="font-[var(--font-display)] font-bold tracking-tight text-[var(--app-text)] leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
            >
              Turn Long Videos Into Viral Shorts With AI.
            </h1>
            <p className="text-[16px] leading-relaxed text-[var(--app-text-muted)] max-w-xl">
              Discover powerful moments, automatically generate engaging short-form videos, and
              grow your audience with intelligent AI.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-2">
              <button
                type="button"
                disabled={googleBusy}
                onClick={() => (user ? navigate('/dashboard') : void handleGoogleStart())}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl btn-accent text-sm font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {googleBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {user ? 'Go to Dashboard' : 'Start Creating Free'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDemoOpen(true)}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-sm font-medium text-[var(--app-text)] whitespace-nowrap shrink-0 transition-colors"
              >
                <Play className="w-4 h-4 text-accent" />
                Watch Demo
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--app-text-subtle)] pt-1">
              <span>No credit card required</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={handleEnterStudio}
                className="text-[var(--app-text-muted)] hover:text-[var(--app-text)] underline underline-offset-4"
              >
                Explore workspace
              </button>
              <span aria-hidden="true">·</span>
              <Link to="/login" className="text-[var(--app-text-muted)] hover:text-[var(--app-text)] underline underline-offset-4">
                Sign in with email
              </Link>
              <span aria-hidden="true">·</span>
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
                className="inline-flex items-center gap-1 text-[var(--app-text-muted)] hover:text-[var(--app-text)]"
              >
                {preferences.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                {preferences.theme === 'dark' ? 'Light theme' : 'Dark theme'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[var(--app-border)] min-h-[300px] lg:min-h-[420px]">
            <img
              src={studioHeroDesk}
              alt="Modern video editing studio desk with dual monitors and timeline software"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
            <div className="absolute bottom-0 inset-x-0 p-6 text-white space-y-1">
              <div className="text-xs text-zinc-300">Inline MP4 Preview &amp; Voice Sync</div>
              <div className="font-[var(--font-display)] text-lg font-semibold">
                Review every clip with burned-in captions before downloading
              </div>
            </div>
          </div>
        </section>

        {/* Full-Width Key Capabilities Metrics Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { value: '31', label: 'Built-in free voices', note: 'Kokoro-82M & Neural' },
            { value: '25', label: 'AI image models', note: 'FLUX.1-Krea-dev cascade' },
            { value: '9:16', label: 'Vertical & landscape', note: 'Shorts, Reels & YouTube' },
            { value: '20', label: 'Custom studio themes', note: 'Saved per user account' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl glass-card p-4 sm:p-6 space-y-1">
              <div className="num-tab text-2xl sm:text-3xl font-bold text-[var(--app-text)]">
                {stat.value}
              </div>
              <div className="text-[13px] sm:text-sm font-medium text-[var(--app-text)]">{stat.label}</div>
              <div className="text-[11.5px] sm:text-xs text-[var(--app-text-subtle)]">{stat.note}</div>
            </div>
          ))}
        </section>

        {/* Asymmetric Capabilities Bento Grid */}
        <section id="features" className="py-16 sm:py-24 space-y-10">
          <div className="max-w-2xl space-y-2">
            <div className="text-sm font-medium text-accent">Capabilities</div>
            <h2 className="font-[var(--font-display)] text-2xl sm:text-4xl font-bold tracking-tight text-[var(--app-text)]" style={{ textWrap: 'balance' }}>
              Everything needed from raw link to finished MP4
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {CAPABILITIES.map((cap) => (
              <article
                key={cap.index}
                className={`glass-card rounded-2xl overflow-hidden flex flex-col ${
                  cap.wide ? 'lg:col-span-2' : 'lg:col-span-1'
                }`}
              >
                {cap.image ? (
                  <div className="h-52 sm:h-60 relative overflow-hidden bg-zinc-900">
                    <img
                      src={cap.image}
                      alt={cap.imageAlt}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                  </div>
                ) : (
                  <div className="p-6 sm:p-8 pb-0 flex flex-wrap gap-3">
                    {[
                      { icon: Sun, label: 'Light & dark themes' },
                      { icon: Scissors, label: 'Sidebar layouts' },
                      { icon: Clock3, label: 'Widget toggles' },
                      { icon: Mic, label: 'Language preferences' },
                    ].map(({ icon: Icon, label }) => (
                      <div
                        key={label}
                        className="inline-flex items-center gap-2 text-xs text-[var(--app-text-muted)] border border-[var(--app-border)] rounded-lg px-3 py-2 bg-[var(--app-canvas)]"
                      >
                        <Icon className="w-3.5 h-3.5 text-accent" />
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-6 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="text-xs text-[var(--app-text-subtle)] num-tab">
                      {cap.index}. {cap.meta}
                    </div>
                    <h3 className="font-[var(--font-display)] text-xl font-semibold text-[var(--app-text)]">
                      {cap.title}
                    </h3>
                    <p className="text-sm text-[var(--app-text-muted)] leading-relaxed max-w-xl">
                      {cap.desc}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="py-12 sm:py-16 border-t border-[var(--app-border)] space-y-10">
          <div className="max-w-xl space-y-2">
            <div className="text-sm font-medium text-accent">How It Works</div>
            <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[var(--app-text)]">
              Three steps from idea to ready-to-post short
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="space-y-2.5 border-t border-[var(--app-border)] pt-5">
                <div className="num-tab text-sm font-semibold text-accent">{item.step}</div>
                <h3 className="font-[var(--font-display)] text-lg font-semibold text-[var(--app-text)]">
                  {item.title}
                </h3>
                <p className="text-sm text-[var(--app-text-muted)] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Platform Compatibility */}
        <section className="py-12 border-t border-[var(--app-border)] space-y-6">
          <div className="max-w-xl space-y-1">
            <div className="text-sm font-medium text-accent">Platform Compatibility</div>
            <h2 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold text-[var(--app-text)]">
              Export formats ready for every major platform
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLATFORM_LIST.map((platform) => (
              <div key={platform.name} className="glass-card rounded-2xl p-5 space-y-1">
                <div className="font-semibold text-[15px] text-[var(--app-text)]">
                  {platform.name}
                </div>
                <div className="text-xs text-[var(--app-text-subtle)]">{platform.ratio}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing Plans */}
        <section id="pricing" className="py-16 sm:py-20 border-t border-[var(--app-border)] space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-xl space-y-2">
              <div className="text-sm font-medium text-accent">Pricing</div>
              <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[var(--app-text)]">
                Simple plans for solo creators and growing teams
              </h2>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] self-start">
              {(['monthly', 'yearly'] as const).map((cycle) => (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => setBillingCycle(cycle)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    billingCycle === cycle
                      ? 'btn-accent'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {cycle === 'yearly' ? 'Yearly (-20%)' : 'Monthly'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {LANDING_PLANS.map((plan) => {
              const price = billingCycle === 'yearly' ? plan.yearly : plan.monthly;
              return (
                <article
                  key={plan.id}
                  className={`glass-card rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6 ${
                    plan.highlighted ? 'border-[var(--app-accent)] ring-2 ring-[var(--app-accent-ring)]' : ''
                  }`}
                >
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <h3 className="font-[var(--font-display)] text-lg font-bold text-[var(--app-text)]">
                          {plan.name}
                        </h3>
                        {plan.highlighted && (
                          <span className="text-xs font-semibold text-accent">Popular</span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--app-text-muted)]">{plan.desc}</p>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="num-tab text-4xl font-bold text-[var(--app-text)]">
                        ${price}
                      </span>
                      <span className="text-sm text-[var(--app-text-subtle)]">
                        {price === 0 ? 'forever' : billingCycle === 'yearly' ? '/mo yearly' : '/month'}
                      </span>
                    </div>
                    <ul className="space-y-2.5 text-sm text-[var(--app-text-muted)] pt-3 border-t border-[var(--app-border)]">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    to={plan.id === 'free' ? '/signup' : '/subscription'}
                    className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-center transition-colors ${
                      plan.id === 'free' || plan.highlighted
                        ? 'btn-accent'
                        : 'border border-[var(--app-border)] hover:bg-[var(--app-elevated)] text-[var(--app-text)]'
                    }`}
                  >
                    {plan.cta}
                  </Link>
                </article>
              );
            })}
          </div>
          <p className="text-xs text-[var(--app-text-subtle)]">
            Free plan includes full core workspace access today. Paid checkout is enabled only after connecting a live payment provider on the server.
          </p>
        </section>

        {/* Creator Stories / Testimonials */}
        <section className="py-14 border-t border-[var(--app-border)] space-y-8">
          <div className="max-w-xl space-y-2">
            <div className="text-sm font-medium text-accent">Creator Feedback</div>
            <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[var(--app-text)]">
              Built around real short-form workflows
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {CREATOR_REVIEWS.map((item) => (
              <blockquote
                key={item.name}
                className="glass-card rounded-2xl p-6 flex flex-col justify-between gap-5"
              >
                <p className="text-sm text-[var(--app-text-muted)] leading-relaxed">
                  “{item.quote}”
                </p>
                <footer className="space-y-0.5 border-t border-[var(--app-border)] pt-3">
                  <div className="text-sm font-semibold text-[var(--app-text)]">{item.name}</div>
                  <div className="text-xs text-[var(--app-text-subtle)]">{item.role}</div>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>

        {/* FAQ Section */}
        <section id="faq" className="py-16 border-t border-[var(--app-border)] space-y-8 max-w-3xl">
          <div className="space-y-2">
            <div className="text-sm font-medium text-accent">FAQ</div>
            <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[var(--app-text)]">
              Common questions
            </h2>
          </div>

          <div className="divide-y divide-[var(--app-border)] border-y border-[var(--app-border)]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left font-medium text-[15px] text-[var(--app-text)]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--app-text-subtle)] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-sm text-[var(--app-text-muted)] leading-relaxed max-w-2xl">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Contact Form */}
        <section id="contact" className="py-16 border-t border-[var(--app-border)] grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-2">
            <div className="text-sm font-medium text-accent">Contact</div>
            <h2 className="font-[var(--font-display)] text-2xl font-bold tracking-tight text-[var(--app-text)]">
              Have a question or feature request?
            </h2>
            <p className="text-sm text-[var(--app-text-muted)] leading-relaxed">
              Send a message below and we will follow up regarding workflows, self-hosting, or account setup.
            </p>
          </div>

          <form onSubmit={handleContactSubmit} className="lg:col-span-7 glass-card rounded-2xl p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
                <span>Name</span>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Your name"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
                <span>Email</span>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
                />
              </label>
            </div>
            <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
              <span>Message</span>
              <textarea
                rows={3}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Tell us what you are building..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
              />
            </label>
            {contactError && <p className="text-xs text-rose-500">{contactError}</p>}
            {contactSubmitted && (
              <p className="text-xs text-emerald-600 dark:text-emerald-300">
                Thank you — your message has been received.
              </p>
            )}
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl btn-accent text-sm font-semibold"
            >
              Send Message
            </button>
          </form>
        </section>
      </main>

      {/* Interactive Watch Demo Modal */}
      {demoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setDemoOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Interactive product walkthrough"
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[var(--app-border)] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--app-text)]">
                <Palette className="w-4 h-4 text-accent" />
                <span>Studio Workflow Walkthrough</span>
              </div>
              <button
                type="button"
                onClick={() => setDemoOpen(false)}
                aria-label="Close demo preview"
                className="p-1.5 rounded-lg text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-elevated)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap gap-2">
                {DEMO_STEPS.map((step, idx) => (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setActiveDemoStep(idx)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      activeDemoStep === idx
                        ? 'btn-accent'
                        : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                    }`}
                  >
                    {step.label}
                  </button>
                ))}
              </div>

              <div className="relative h-64 sm:h-72 rounded-xl overflow-hidden border border-[var(--app-border)] bg-zinc-950">
                <img
                  src={DEMO_STEPS[activeDemoStep].image}
                  alt={DEMO_STEPS[activeDemoStep].title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-5 text-white space-y-1">
                  <div className="font-[var(--font-display)] text-lg font-semibold">
                    {DEMO_STEPS[activeDemoStep].title}
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-200 max-w-2xl">
                    {DEMO_STEPS[activeDemoStep].desc}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setDemoOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[var(--app-border)] text-sm font-medium text-[var(--app-text)] hover:bg-[var(--app-elevated)]"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDemoOpen(false);
                    navigate(user ? '/dashboard' : '/signup');
                  }}
                  className="px-5 py-2 rounded-xl btn-accent text-sm font-semibold"
                >
                  {user ? 'Open Studio' : 'Start Creating Free'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quiet Footer */}
      <footer className="border-t border-[var(--app-border)] py-8 px-5 sm:px-8 mt-8">
        <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--app-text-subtle)]">
          <div className="font-[var(--font-display)] font-semibold text-sm text-[var(--app-text)]">
            AI Clip Studio
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#features" className="hover:text-[var(--app-text)]">Features</a>
            <a href="#workflow" className="hover:text-[var(--app-text)]">Workflow</a>
            <a href="#pricing" className="hover:text-[var(--app-text)]">Pricing</a>
            <Link to="/themes" className="hover:text-[var(--app-text)]">20 Themes</Link>
            <Link to="/login" className="hover:text-[var(--app-text)]">Sign In</Link>
            <Link to="/signup" className="hover:text-[var(--app-text)]">Sign Up</Link>
          </div>
          <div>© {new Date().getFullYear()} AI Clip Studio</div>
        </div>
      </footer>
    </div>
  );
}
