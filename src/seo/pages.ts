export const PRODUCTION_SITE_URL = 'https://ai-cliping-agents.onrender.com';

export interface SeoFaqItem {
  q: string;
  a: string;
}

export interface SeoSectionBlock {
  heading: string;
  body: string;
  bullets?: string[];
}

export interface SeoPageConfig {
  path: string;
  navLabel?: string;
  title: string; // 30-60 chars ideal
  description: string; // 120-160 chars ideal
  eyebrow: string;
  h1: string;
  subtitle: string;
  ctaLabel: string;
  ctaTo: string;
  secondaryCtaLabel?: string;
  secondaryCtaTo?: string;
  schemaType: 'WebApplication' | 'Article' | 'AboutPage' | 'ContactPage';
  sections: SeoSectionBlock[];
  faqs?: SeoFaqItem[];
  priority: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  showInFooter?: boolean;
  showInSitemap?: boolean;
}

export const PRIVATE_NOINDEX_PREFIXES = [
  '/dashboard',
  '/agent',
  '/discover',
  '/hook-timeline',
  '/pipeline',
  '/channels',
  '/library',
  '/transcripts',
  '/candidates',
  '/editor',
  '/exports',
  '/stories',
  '/growth',
  '/colab',
  '/models',
  '/connections',
  '/themes',
  '/subscription',
  '/admin',
  '/settings',
  '/login',
  '/signup',
  '/landing',
];

export const PUBLIC_SEO_PAGES: SeoPageConfig[] = [
  {
    path: '/',
    navLabel: 'Home',
    title: 'AI Clip Studio — Turn Long Videos Into Viral Shorts',
    description:
      'Discover powerful moments, generate engaging hooks, add captions, and turn long videos into vertical 9:16 Shorts automatically with AI Clip Studio.',
    eyebrow: 'AI Viral Video Clip Generator',
    h1: 'Turn Long Videos Into Viral Shorts With AI',
    subtitle:
      'Discover powerful moments, generate engaging hooks, add captions, and transform long videos into short-form content automatically.',
    ctaLabel: 'Start Creating Free',
    ctaTo: '/signup',
    secondaryCtaLabel: 'Try Clip Analyzer',
    secondaryCtaTo: '/ai-clip-generator',
    schemaType: 'WebApplication',
    priority: '1.0',
    changefreq: 'weekly',
    showInSitemap: true,
    sections: [
      {
        heading: 'Smart Channel & Video Analysis',
        body: 'Paste a YouTube channel, playlist, or video URL to discover publicly accessible videos, review timestamps, and score standalone moments using hook strength, emotion, storytelling, and monetization suitability.',
      },
      {
        heading: 'Real FFmpeg Clip Rendering & Captions',
        body: 'Export authorized videos in crisp 9:16 vertical, 1:1 square, or 16:9 landscape formats with blurred-fit framing that keeps faces uncropped, burned-in captions, and downloadable SRT/VTT subtitles.',
      },
    ],
  },
  {
    path: '/ai-clip-generator',
    navLabel: 'AI Clip Generator',
    title: 'AI Clip Generator — Find Viral Moments & Export MP4',
    description:
      'Use AI Clip Studio to analyze videos, detect high-retention hooks, score monetizable moments 0–100, and render captioned 9:16 MP4 clips.',
    eyebrow: 'AI Clip Generator',
    h1: 'Find the Strongest Moments in Any Video With AI',
    subtitle:
      'Submit a YouTube channel, playlist, or authorized video file. AI Clip Studio scores candidate clips across six retention factors and exports real MP4 shorts.',
    ctaLabel: 'Open AI Clip Generator',
    ctaTo: '/signup',
    secondaryCtaLabel: 'Explore Studio First',
    secondaryCtaTo: '/agent',
    schemaType: 'WebApplication',
    priority: '0.9',
    changefreq: 'weekly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Six-Factor Weighted Moment Scoring',
        body: 'Instead of guessing timestamps, every candidate clip is evaluated across Hook Strength (25%), Emotional Engagement (20%), Information Value (20%), Storytelling (15%), Standalone Context (10%), and Audience Relevance (10%).',
        bullets: [
          'Separate monetization suitability check (Advertiser-Friendly, Needs Review, Limited Risk)',
          'Overlap protection prevents duplicate clips from the same timestamp window',
          'Configurable target durations: 15–30s, 30–45s, 45–60s, or 60–90s',
        ],
      },
      {
        heading: 'Rights-Safe Audio Transcription & FFmpeg Export',
        body: 'For your authorized uploads, AI Clip Studio extracts audio with FFmpeg, transcribes dialogue with timestamps, and renders vertical 9:16 MP4 clips with optional blurred background padding so heads and subjects stay in frame.',
        bullets: [
          'Inline browser preview before downloading any MP4',
          'Downloadable SRT and VTT subtitle files',
          'Ready for YouTube Shorts, Instagram Reels, and TikTok',
        ],
      },
    ],
    faqs: [
      {
        q: 'Can I paste a full YouTube channel URL?',
        a: 'Yes. Paste a channel handle (@handle), channel ID URL (/channel/UC...), playlist URL, or single video URL to discover publicly accessible videos and analyze them.',
      },
      {
        q: 'Does AI Clip Studio download DRM-protected or restricted videos?',
        a: 'No. To respect platform terms and creator copyrights, direct MP4 rendering requires an authorized video uploaded to your library or creator-supplied transcript.',
      },
    ],
  },
  {
    path: '/long-video-to-shorts',
    navLabel: 'Long Video to Shorts',
    title: 'Long Video to Shorts — Repurpose Videos With AI',
    description:
      'Convert long YouTube videos, streams, and webinars into bite-sized vertical 9:16 Shorts with hooks, subtitles, and blurred-fit framing.',
    eyebrow: 'Repurposing Workflow',
    h1: 'Turn One Long Video Into Multiple Ready-to-Post Shorts',
    subtitle:
      'Stop scrubbing hours of footage manually. Extract standalone takeaways, hooks, and engaging stories formatted for vertical feeds.',
    ctaLabel: 'Convert a Video Free',
    ctaTo: '/signup',
    secondaryCtaLabel: 'See How Pricing Works',
    secondaryCtaTo: '/pricing',
    schemaType: 'WebApplication',
    priority: '0.9',
    changefreq: 'weekly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Keep Every Frame Clean in 9:16 Vertical',
        body: 'Wide 16:9 gameplay, interviews, and tutorials often lose context when aggressively cropped. Use Blurred Fit vertical mode to preserve the entire frame cleanly inside a sharp 1080×1920 blurred canvas.',
      },
      {
        heading: 'Built for Consistent Weekly Publishing',
        body: 'Queue multiple candidate moments, approve the strongest picks, customize captions and top hooks, and preview every clip inline before saving.',
        bullets: [
          'Batch-review ranked clip candidates in one dashboard',
          'Generate titles, descriptions, tags, and search keywords',
          'Supports English, Hindi, and Hinglish workflows',
        ],
      },
    ],
    faqs: [
      {
        q: 'What clip lengths work best for repurposing?',
        a: 'AI Clip Studio lets you target 15–30s punchy hooks, 30–45s story beats, 45–60s Shorts/Reels, or 60–90s educational breakdowns.',
      },
    ],
  },
  {
    path: '/youtube-shorts-maker',
    navLabel: 'YouTube Shorts Maker',
    title: 'YouTube Shorts Maker — AI Hooks, Captions & 9:16',
    description:
      'Create vertical YouTube Shorts with AI hook suggestions, timestamped transcripts, burned-in captions, and fast MP4 previews.',
    eyebrow: 'For YouTube Creators',
    h1: 'Build Scroll-Stopping YouTube Shorts Faster',
    subtitle:
      'Pair your long-form YouTube workflow with automatic hook discovery, metadata suggestions, and clean 9:16 exports.',
    ctaLabel: 'Create YouTube Shorts',
    ctaTo: '/signup',
    secondaryCtaLabel: 'Try AI Clip Generator',
    secondaryCtaTo: '/ai-clip-generator',
    schemaType: 'WebApplication',
    priority: '0.9',
    changefreq: 'weekly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Hook-First Metadata That Matches the Opening Line',
        body: 'Every suggested clip includes an opening hook, YouTube-ready title, concise description, tags, search keywords, and thumbnail text idea so your Shorts packaging stays aligned with the spoken content.',
      },
      {
        heading: 'Channel Discovery Without Guessing',
        body: 'Inspect recent public videos from any channel handle, filter out unavailable entries, and track background analysis jobs with live progress indicators.',
      },
    ],
  },
  {
    path: '/podcast-to-shorts',
    navLabel: 'Podcast to Shorts',
    title: 'Podcast to Shorts — AI Clip & Caption Tool',
    description:
      'Turn long podcast episodes and interviews into engaging vertical video clips with clear subtitles, hook scores, and 9:16 framing.',
    eyebrow: 'For Podcasters & Interviews',
    h1: 'Transform Podcast Episodes Into Shareable Clips',
    subtitle:
      'Surface memorable quotes, practical lessons, and emotional stories from hour-long interviews and format them for Reels, Shorts, and TikTok.',
    ctaLabel: 'Clip a Podcast Free',
    ctaTo: '/signup',
    secondaryCtaLabel: 'View Features',
    secondaryCtaTo: '/ai-clip-generator',
    schemaType: 'WebApplication',
    priority: '0.8',
    changefreq: 'weekly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Standalone Context Checks',
        body: 'A great podcast clip must make sense to someone who has never heard the full episode. Our scoring model explicitly checks standalone clarity alongside emotional impact and practical information value.',
      },
      {
        heading: 'Captions Ready for Sound-Off Feeds',
        body: 'Export clips with burned-in readable caption presets or download clean SRT and VTT subtitle files to refine in your favorite editor.',
      },
    ],
  },
  {
    path: '/ai-video-editor',
    navLabel: 'AI Video Editor',
    title: 'AI Video Editor — Trim, Caption & Format Shorts',
    description:
      'Browser-friendly AI video studio with FFmpeg trimming, caption styles, text overlays, voiceovers, and 20 customizable themes.',
    eyebrow: 'Browser Editing Studio',
    h1: 'Edit, Caption, and Format Vertical Video in One Place',
    subtitle:
      'Go from raw transcript or uploaded video to polished 9:16 MP4 clips with live browser previews and customizable studio themes.',
    ctaLabel: 'Launch Editor Free',
    ctaTo: '/signup',
    secondaryCtaLabel: 'Read Creator Blog',
    secondaryCtaTo: '/blog',
    schemaType: 'WebApplication',
    priority: '0.8',
    changefreq: 'weekly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Essential Short-Form Tools Without Heavy Downloads',
        body: 'Trim exact start and end timestamps, choose 9:16, 1:1, or 16:9 output ratios, overlay concise hook text, and pick from five subtitle styles directly inside your browser.',
        bullets: [
          'Real FFmpeg rendering with inline HTML5 preview',
          '31 built-in free Kokoro-82M & Neural voiceover options in Story Studio',
          '20 personalized light and dark themes saved to your account',
        ],
      },
    ],
  },
  {
    path: '/pricing',
    navLabel: 'Pricing',
    title: 'Pricing — Free Plan & Creator Options | AI Clip Studio',
    description:
      'Start free on AI Clip Studio with no credit card required. Explore included clipping, voiceover, theme, and self-hosted scaling options.',
    eyebrow: 'Transparent Pricing',
    h1: 'Start Free. Upgrade Only When Your Workflow Grows.',
    subtitle:
      'Core video analysis, hook detection, free voices, custom themes, and browser-based clip previews are available on the free plan today.',
    ctaLabel: 'Start Free Account',
    ctaTo: '/signup',
    secondaryCtaLabel: 'Contact Us',
    secondaryCtaTo: '/contact',
    schemaType: 'WebApplication',
    priority: '0.8',
    changefreq: 'monthly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Free Plan — $0 Forever',
        body: 'Includes the Smart Channel & Video Analyzer, Hook Timeline, Story Studio with 31 free voices, photorealistic visual generation via free provider cascades, FFmpeg clip exports on authorized uploads, and all 20 customizable themes.',
      },
      {
        heading: 'Creator & Pro Tiers (Roadmap)',
        body: 'Paid billing is not yet charged on this deployment. If you need higher dedicated FFmpeg worker capacity or team onboarding, reach out via our Contact page.',
      },
    ],
  },
  {
    path: '/about',
    navLabel: 'About',
    title: 'About AI Clip Studio — Mission & Architecture',
    description:
      'Learn why AI Clip Studio was built to help solo YouTubers, podcasters, and gaming creators repurpose videos transparently and fast.',
    eyebrow: 'About Us',
    h1: 'Built to Help Small Creators Ship Great Shorts Consistently',
    subtitle:
      'AI Clip Studio combines practical FFmpeg video processing, transparent AI moment scoring, and rights-safe workflows without lock-in.',
    ctaLabel: 'Try the Studio Free',
    ctaTo: '/signup',
    secondaryCtaLabel: 'Get in Touch',
    secondaryCtaTo: '/contact',
    schemaType: 'AboutPage',
    priority: '0.6',
    changefreq: 'monthly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Honest, Rights-Safe AI Tooling',
        body: 'We never claim guaranteed virality or guaranteed monetization. Scores, hook lines, and suitability checks are practical editorial aids designed to save creators hours of repetitive scrubbing.',
      },
      {
        heading: 'Open, Transparent Media Processing',
        body: 'Every MP4 clip is produced by real FFmpeg encoding and previewed inline before download, ensuring you only publish footage you have reviewed and own rights to use.',
      },
    ],
  },
  {
    path: '/contact',
    navLabel: 'Contact',
    title: 'Contact AI Clip Studio — Support & Feedback',
    description:
      'Send feature requests, bug reports, creator partnership ideas, or Render self-hosting questions directly to the AI Clip Studio team.',
    eyebrow: 'Contact',
    h1: 'Talk to the AI Clip Studio Team',
    subtitle:
      'Found a bug, need help setting up your workflow, or want to share feedback after creating your first clip? Send us a message below.',
    ctaLabel: 'Start Creating Free',
    ctaTo: '/signup',
    schemaType: 'ContactPage',
    priority: '0.6',
    changefreq: 'monthly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'How We Can Help',
        body: 'Messages submitted through our contact form are stored directly on our server so nothing gets lost between sessions. Share your YouTube channel handle or feedback topic if you would like tailored workflow help.',
      },
    ],
  },
  {
    path: '/blog',
    navLabel: 'Blog',
    title: 'Creator Guides & Shorts Strategy | AI Clip Studio Blog',
    description:
      'Practical guides on writing strong 3-second video hooks, repurposing long podcasts into Shorts, vertical framing, and advertiser-safe clips.',
    eyebrow: 'Creator Guides',
    h1: 'Practical Guides for Short-Form Video Growth',
    subtitle:
      'No hype or empty promises — actionable workflows for YouTubers, podcasters, and gaming creators turning long videos into Shorts.',
    ctaLabel: 'Apply These in the Studio',
    ctaTo: '/signup',
    secondaryCtaLabel: 'Open AI Clip Generator',
    secondaryCtaTo: '/ai-clip-generator',
    schemaType: 'Article',
    priority: '0.7',
    changefreq: 'weekly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: '1. Cut the Intro — Open Inside the Tension',
        body: 'Most viewers decide whether to swipe away inside the first two seconds. Instead of keeping greetings or channel intros, start directly on a surprising statement, clear question, or high-stakes moment.',
      },
      {
        heading: '2. Use Blurred-Fit Vertical Framing When Subjects Move',
        body: 'Center-cropping a 16:9 interview or gameplay frame often slices off faces or HUD details. Blurred-fit 9:16 padding keeps the full frame readable while filling mobile screens naturally.',
      },
      {
        heading: '3. Prioritize Standalone Context Over Random Funny Lines',
        body: 'A clip that requires ten minutes of backstory will rarely hold new viewers. Before exporting, ask whether a stranger scrolling their feed can understand the setup, payoff, and takeaway in 30–45 seconds.',
      },
      {
        heading: '4. Always Check Rights & Monetization Suitability First',
        body: 'Only clip content you created or have explicit permission to repurpose. Add meaningful commentary, captions, and original editing, and double-check language and background audio before publishing.',
      },
    ],
  },
  {
    path: '/privacy',
    navLabel: 'Privacy Policy',
    title: 'Privacy Policy | AI Clip Studio',
    description:
      'Understand how AI Clip Studio handles account login, uploaded videos, analytics events, and user theme preferences.',
    eyebrow: 'Legal',
    h1: 'Privacy Policy',
    subtitle: 'Clear explanation of what data AI Clip Studio stores and why.',
    ctaLabel: 'Back to Home',
    ctaTo: '/',
    schemaType: 'AboutPage',
    priority: '0.4',
    changefreq: 'monthly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Account & Authentication Data',
        body: 'If you sign in with Google (Firebase OAuth 2.0) or email, we store only your profile identifier, email address, display name, and workspace customization preferences. We never see or store your Google password.',
      },
      {
        heading: 'Uploaded Media & Transcripts',
        body: 'Authorized videos, transcripts, and exported clips you submit are used solely to perform analysis, subtitle generation, and MP4 rendering inside your workspace.',
      },
      {
        heading: 'Aggregate Funnel Analytics',
        body: 'To understand whether visitors can sign up and generate their first clip, we log anonymous aggregate product events (such as page visits, signup completion, clip generation, and downloads) without selling personal data to third parties.',
      },
    ],
  },
  {
    path: '/terms',
    navLabel: 'Terms of Service',
    title: 'Terms of Service | AI Clip Studio',
    description:
      'Review the terms for using AI Clip Studio, including content rights, acceptable use, and service disclaimers.',
    eyebrow: 'Legal',
    h1: 'Terms of Service',
    subtitle: 'Simple, plain-language rules for using AI Clip Studio responsibly.',
    ctaLabel: 'Back to Home',
    ctaTo: '/',
    schemaType: 'AboutPage',
    priority: '0.4',
    changefreq: 'monthly',
    showInFooter: true,
    showInSitemap: true,
    sections: [
      {
        heading: 'Content Ownership & Permissions',
        body: 'You are responsible for ensuring you own or have explicit permission to upload, transcribe, clip, and redistribute any video, audio, or image submitted to AI Clip Studio.',
      },
      {
        heading: 'AI Scoring & Monetization Disclaimers',
        body: 'Viral scores, hook suggestions, and monetization suitability assessments are automated estimates intended for editorial review. AI Clip Studio does not guarantee views, virality, or platform monetization approval.',
      },
      {
        heading: 'Availability & Fair Use',
        body: 'Video processing runs on shared server resources. We reserve the right to rate-limit abusive traffic or temporarily queue large exports to keep the studio reliable for all creators.',
      },
    ],
  },
];

export function getSeoPageByPath(pathname: string): SeoPageConfig | null {
  const clean = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  return PUBLIC_SEO_PAGES.find((p) => p.path === clean) ?? null;
}

export function isPrivateNoindexPath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return PRIVATE_NOINDEX_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}
