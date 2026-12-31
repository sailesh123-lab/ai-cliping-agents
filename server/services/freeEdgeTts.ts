import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { LanguageOption, StoryVoiceStyle } from '../../src/types.ts';

// 16 verified, live, 100% free Neural voices (no API key, no Gemini quota)
export const FREE_NEURAL_VOICE_IDS = new Set<string>([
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
]);

// Map any legacy or kokoro:* voice IDs seamlessly to distinct Free Neural voices
const LEGACY_TO_FREE_VOICE: Record<string, string> = {
  'kokoro:af_heart': 'en-US-EmmaMultilingualNeural',
  'kokoro:af_bella': 'en-US-AriaNeural',
  'kokoro:af_sarah': 'en-US-AvaMultilingualNeural',
  'kokoro:af_nicole': 'en-US-JennyNeural',
  'kokoro:af_sky': 'en-US-AvaMultilingualNeural',
  'kokoro:af_nova': 'en-US-AriaNeural',
  'kokoro:am_adam': 'en-US-AndrewMultilingualNeural',
  'kokoro:am_michael': 'en-US-BrianMultilingualNeural',
  'kokoro:am_fenrir': 'en-US-SteffanNeural',
  'kokoro:am_onyx': 'en-US-ChristopherNeural',
  'kokoro:bf_emma': 'en-GB-HollieNeural',
  'kokoro:bf_isabella': 'en-GB-HollieNeural',
  'kokoro:bm_george': 'en-GB-OliverNeural',
  'kokoro:bm_lewis': 'en-GB-OliverNeural',
  Puck: 'en-US-AndrewMultilingualNeural',
  Charon: 'en-US-ChristopherNeural',
  Kore: 'en-US-EmmaMultilingualNeural',
  Fenrir: 'en-US-BrianMultilingualNeural',
  Zephyr: 'en-US-AvaMultilingualNeural',
  Leda: 'en-US-JennyNeural',
  Orus: 'en-US-SteffanNeural',
  Aoede: 'en-US-AriaNeural',
  Callirrhoe: 'en-IN-NeerjaNeural',
  Autonoe: 'en-IN-NeerjaExpressiveNeural',
  Enceladus: 'en-GB-OliverNeural',
  Iapetus: 'en-IN-PrabhatNeural',
  Umbriel: 'en-US-EricNeural',
  Algieba: 'hi-IN-MadhurNeural',
  Despina: 'hi-IN-SwaraNeural',
  Erinome: 'en-GB-HollieNeural',
  Algenib: 'en-US-ChristopherNeural',
  Rasalgethi: 'en-IN-PrabhatNeural',
  Laomedeia: 'en-US-AriaNeural',
  Achernar: 'en-IN-NeerjaNeural',
  Alnilam: 'en-US-GuyNeural',
  Schedar: 'en-GB-OliverNeural',
  Gacrux: 'en-GB-HollieNeural',
  Pulcherrima: 'en-IN-NeerjaExpressiveNeural',
  Achird: 'en-US-AndrewMultilingualNeural',
  Zubenelgenubi: 'en-US-BrianMultilingualNeural',
  Vindemiatrix: 'en-US-AvaMultilingualNeural',
  Sadachbia: 'hi-IN-MadhurNeural',
  Sadaltager: 'en-US-SteffanNeural',
  Sulafat: 'hi-IN-SwaraNeural',
};

const STYLE_PROSODY: Record<StoryVoiceStyle, { rate: string; pitch: string }> = {
  energetic: { rate: '+10%', pitch: '+2%' },
  hype_gamer: { rate: '+16%', pitch: '+4%' },
  dramatic: { rate: '-4%', pitch: '-4%' },
  funny: { rate: '+12%', pitch: '+5%' },
  suspense: { rate: '-8%', pitch: '-6%' },
  whisper_mystery: { rate: '-12%', pitch: '-5%' },
  news_anchor: { rate: '+6%', pitch: '+0%' },
  motivational: { rate: '+2%', pitch: '-1%' },
  kids_storybook: { rate: '+4%', pitch: '+6%' },
  calm: { rate: '-8%', pitch: '-2%' },
};

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function resolveFreeNeuralVoice(voice: string, language?: LanguageOption): string {
  if (FREE_NEURAL_VOICE_IDS.has(voice)) return voice;
  if (LEGACY_TO_FREE_VOICE[voice]) return LEGACY_TO_FREE_VOICE[voice];
  if (language === 'hindi' || language === 'hinglish') return 'hi-IN-MadhurNeural';
  return 'en-US-AndrewMultilingualNeural';
}

export async function synthesizeWithFreeNeuralTts(params: {
  text: string;
  voice: string;
  voiceStyle?: StoryVoiceStyle;
  language?: LanguageOption;
}): Promise<{ buffer: Buffer; mimeType: 'audio/mpeg'; voiceUsed: string }> {
  const cleanText = params.text.replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    throw new Error('Enter narration text to generate voice audio.');
  }

  const resolvedVoice = resolveFreeNeuralVoice(params.voice, params.language);
  const prosody = STYLE_PROSODY[params.voiceStyle ?? 'energetic'] ?? STYLE_PROSODY.energetic;

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 15000, synthesisTimeoutMs: 30000 });
    try {
      const format =
        attempt === 0
          ? OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3
          : OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3;
      await tts.setMetadata(resolvedVoice, format);
      const { audioStream } = tts.toStream(escapeXml(cleanText), {
        rate: prosody.rate,
        pitch: prosody.pitch,
      });

      const chunks: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        let isDone = false;
        const timer = setTimeout(() => {
          if (!isDone) {
            isDone = true;
            try {
              audioStream.destroy();
            } catch {}
            if (chunks.length > 300) {
              resolve(); // accept partial accumulated audio if timeout reached
            } else {
              reject(new Error('Stream synthesis timeout (no turn.end received).'));
            }
          }
        }, 22000);

        audioStream.on('data', (chunk: Buffer) => {
          if (!isDone) chunks.push(chunk);
        });
        audioStream.on('end', () => {
          if (!isDone) {
            isDone = true;
            clearTimeout(timer);
            resolve();
          }
        });
        audioStream.on('error', (err: Error) => {
          if (!isDone) {
            isDone = true;
            clearTimeout(timer);
            reject(err);
          }
        });
      });

      const buffer = Buffer.concat(chunks);
      if (buffer.length < 300) {
        throw new Error('Free neural TTS returned empty audio stream.');
      }
      return { buffer, mimeType: 'audio/mpeg', voiceUsed: resolvedVoice };
    } catch (err) {
      lastErr = err;
    } finally {
      try {
        tts.close();
      } catch {
        // Ignore close error
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Free neural TTS failed.');
}
