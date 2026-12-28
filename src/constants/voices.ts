export const STORY_VOICE_IDS = [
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

export type StoryVoiceId = (typeof STORY_VOICE_IDS)[number];

export interface StoryVoiceOption {
  value: StoryVoiceId;
  label: string;
}

export const STORY_VOICE_OPTIONS: StoryVoiceOption[] = [
  { value: 'Puck', label: 'Puck — Upbeat' },
  { value: 'Charon', label: 'Charon — Informative / Deep' },
  { value: 'Kore', label: 'Kore — Firm / Clear' },
  { value: 'Fenrir', label: 'Fenrir — Excitable / Bold' },
  { value: 'Zephyr', label: 'Zephyr — Bright / Crisp' },
  { value: 'Leda', label: 'Leda — Youthful' },
  { value: 'Orus', label: 'Orus — Firm / Strong' },
  { value: 'Aoede', label: 'Aoede — Breezy' },
  { value: 'Callirrhoe', label: 'Callirrhoe — Easy-going' },
  { value: 'Autonoe', label: 'Autonoe — Bright' },
  { value: 'Enceladus', label: 'Enceladus — Breathy' },
  { value: 'Iapetus', label: 'Iapetus — Clear' },
  { value: 'Umbriel', label: 'Umbriel — Easy-going' },
  { value: 'Algieba', label: 'Algieba — Smooth' },
  { value: 'Despina', label: 'Despina — Smooth' },
  { value: 'Erinome', label: 'Erinome — Clear' },
  { value: 'Algenib', label: 'Algenib — Gravelly' },
  { value: 'Rasalgethi', label: 'Rasalgethi — Informative' },
  { value: 'Laomedeia', label: 'Laomedeia — Upbeat' },
  { value: 'Achernar', label: 'Achernar — Soft' },
  { value: 'Alnilam', label: 'Alnilam — Firm' },
  { value: 'Schedar', label: 'Schedar — Even' },
  { value: 'Gacrux', label: 'Gacrux — Mature' },
  { value: 'Pulcherrima', label: 'Pulcherrima — Forward' },
  { value: 'Achird', label: 'Achird — Friendly' },
  { value: 'Zubenelgenubi', label: 'Zubenelgenubi — Casual' },
  { value: 'Vindemiatrix', label: 'Vindemiatrix — Gentle' },
  { value: 'Sadachbia', label: 'Sadachbia — Lively' },
  { value: 'Sadaltager', label: 'Sadaltager — Knowledgeable' },
  { value: 'Sulafat', label: 'Sulafat — Warm' },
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
