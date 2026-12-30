// 14 real open-source hexgrad/Kokoro-82M voices (100% Free, no API key required)
export const KOKORO_VOICE_IDS = [
  'kokoro:af_heart',
  'kokoro:af_bella',
  'kokoro:af_sarah',
  'kokoro:af_nicole',
  'kokoro:af_sky',
  'kokoro:af_nova',
  'kokoro:am_adam',
  'kokoro:am_michael',
  'kokoro:am_fenrir',
  'kokoro:am_onyx',
  'kokoro:bf_emma',
  'kokoro:bf_isabella',
  'kokoro:bm_george',
  'kokoro:bm_lewis',
] as const;

// 17 verified FREE Neural Voices (Hindi, Hinglish, Indian English, US, UK — no API key required)
export const FREE_NEURAL_VOICE_IDS = [
  'hi-IN-MadhurNeural',
  'hi-IN-SwaraNeural',
  'en-IN-PrabhatNeural',
  'en-IN-NeerjaNeural',
  'en-IN-NeerjaExpressiveNeural',
  'en-US-AndrewMultilingualNeural',
  'en-US-AvaMultilingualNeural',
  'en-US-BrianMultilingualNeural',
  'en-US-EmmaMultilingualNeural',
  'en-US-GuyNeural',
  'en-US-ChristopherNeural',
  'en-US-SteffanNeural',
  'en-US-EricNeural',
  'en-US-AriaNeural',
  'en-US-JennyNeural',
  'en-GB-OliverNeural',
  'en-GB-HollieNeural',
] as const;

// Keep legacy IDs valid so existing saved stories continue working cleanly
export const LEGACY_VOICE_IDS = [
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Zephyr',
  'Leda',
  'Orus',
  'Aoede',
  'Callirrhoe',
  'Autonoe',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Despina',
  'Erinome',
  'Algenib',
  'Rasalgethi',
  'Laomedeia',
  'Achernar',
  'Alnilam',
  'Schedar',
  'Gacrux',
  'Pulcherrima',
  'Achird',
  'Zubenelgenubi',
  'Vindemiatrix',
  'Sadachbia',
  'Sadaltager',
  'Sulafat',
] as const;

export const STORY_VOICE_IDS = [
  ...KOKORO_VOICE_IDS,
  ...FREE_NEURAL_VOICE_IDS,
  ...LEGACY_VOICE_IDS,
] as const;

export type StoryVoiceId = (typeof STORY_VOICE_IDS)[number];

export interface StoryVoiceOption {
  value: StoryVoiceId;
  label: string;
  group: 'Kokoro-82M (Open-Source)' | 'Free Neural (HI / EN)';
}

// 31 genuinely distinct FREE voices (14 Kokoro-82M + 17 Neural) — zero Gemini, zero API key
export const STORY_VOICE_OPTIONS: StoryVoiceOption[] = [
  // Open-source hexgrad/Kokoro-82M voices
  { value: 'kokoro:af_heart', label: 'Kokoro Heart — US Female · Natural Warm', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:af_bella', label: 'Kokoro Bella — US Female · Expressive', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:af_sarah', label: 'Kokoro Sarah — US Female · Crisp', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:af_nicole', label: 'Kokoro Nicole — US Female · Smooth', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:af_sky', label: 'Kokoro Sky — US Female · Bright', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:af_nova', label: 'Kokoro Nova — US Female · Upbeat', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:am_adam', label: 'Kokoro Adam — US Male · Natural', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:am_michael', label: 'Kokoro Michael — US Male · Bold Narrator', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:am_fenrir', label: 'Kokoro Fenrir — US Male · Dramatic', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:am_onyx', label: 'Kokoro Onyx — US Male · Deep', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:bf_emma', label: 'Kokoro Emma — UK Female · Clear', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:bf_isabella', label: 'Kokoro Isabella — UK Female · Warm', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:bm_george', label: 'Kokoro George — UK Male · Documentary', group: 'Kokoro-82M (Open-Source)' },
  { value: 'kokoro:bm_lewis', label: 'Kokoro Lewis — UK Male · Storyteller', group: 'Kokoro-82M (Open-Source)' },

  // Free Multilingual / Hindi / English Neural voices
  { value: 'en-US-AndrewMultilingualNeural', label: 'Andrew — Free · Male (Hindi + English)', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-AvaMultilingualNeural', label: 'Ava — Free · Female (Hindi + English)', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-BrianMultilingualNeural', label: 'Brian — Free · Bold Male (Hindi + English)', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-EmmaMultilingualNeural', label: 'Emma — Free · Warm Female (Hindi + English)', group: 'Free Neural (HI / EN)' },
  { value: 'hi-IN-MadhurNeural', label: 'Madhur — Free · Hindi Male (Natural)', group: 'Free Neural (HI / EN)' },
  { value: 'hi-IN-SwaraNeural', label: 'Swara — Free · Hindi Female (Natural)', group: 'Free Neural (HI / EN)' },
  { value: 'en-IN-PrabhatNeural', label: 'Prabhat — Free · Indian English Male', group: 'Free Neural (HI / EN)' },
  { value: 'en-IN-NeerjaNeural', label: 'Neerja — Free · Indian English Female', group: 'Free Neural (HI / EN)' },
  { value: 'en-IN-NeerjaExpressiveNeural', label: 'Neerja Expressive — Free · Indian Female', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-GuyNeural', label: 'Guy — Free · US Male (Upbeat)', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-ChristopherNeural', label: 'Christopher — Free · US Male (Deep)', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-SteffanNeural', label: 'Steffan — Free · US Male (Strong)', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-EricNeural', label: 'Eric — Free · US Male (Clear)', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-AriaNeural', label: 'Aria — Free · US Female (Expressive)', group: 'Free Neural (HI / EN)' },
  { value: 'en-US-JennyNeural', label: 'Jenny — Free · US Female (Friendly)', group: 'Free Neural (HI / EN)' },
  { value: 'en-GB-OliverNeural', label: 'Oliver — Free · UK Male (Documentary)', group: 'Free Neural (HI / EN)' },
  { value: 'en-GB-HollieNeural', label: 'Hollie — Free · UK Female (Smooth)', group: 'Free Neural (HI / EN)' },
];

export const STORY_VOICE_STYLE_IDS = [
  'energetic',
  'dramatic',
  'funny',
  'suspense',
  'calm',
  'hype_gamer',
  'news_anchor',
  'whisper_mystery',
  'motivational',
  'kids_storybook',
] as const;

export type StoryVoiceStyleId = (typeof STORY_VOICE_STYLE_IDS)[number];

export const STORY_VOICE_STYLE_OPTIONS: Array<{ value: StoryVoiceStyleId; label: string }> = [
  { value: 'energetic', label: 'Energetic Storyteller' },
  { value: 'hype_gamer', label: 'Hype Esports Caster' },
  { value: 'dramatic', label: 'Dramatic Cinema' },
  { value: 'funny', label: 'Funny Gaming Creator' },
  { value: 'suspense', label: 'Dark Suspense' },
  { value: 'whisper_mystery', label: 'Whispered Mystery' },
  { value: 'news_anchor', label: 'Breaking News Anchor' },
  { value: 'motivational', label: 'Motivational Speaker' },
  { value: 'kids_storybook', label: 'Playful Storybook' },
  { value: 'calm', label: 'Calm & Warm' },
];
