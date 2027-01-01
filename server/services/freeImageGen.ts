import type { LanguageOption } from '../../src/types.ts';
import { runGeminiInteraction } from './geminiRunner.ts';

export const FREE_IMAGE_MODEL_IDS = [
  'auto_best_free',
  'pollinations_flux_realism',
  'hf_space_flux_krea',
  'hf_space_realvisxl',
  'hf_space_juggernaut_xl',
  'gemini_svg_art',
  'hf_space_flux_schnell',
  'hf_space_z_image_turbo',
  'hf_space_qwen_image',
  'hf_space_flux_merged',
  'hf_space_sdxl_lightning',
  'hf_flux_schnell',
  'hf_z_image_turbo',
  'hf_qwen_image',
  'hf_flux_dev',
  'hf_sd3_medium',
  'hf_sdxl_base',
  'builtin_canvas',
  'pollinations_flux',
  'aihorde_rev_animated',
  'aihorde_comic',
  'aihorde_animated',
  'aihorde_anime',
  'aihorde_pixel',
  'local_sd',
] as const;

export type FreeImageModelId = (typeof FREE_IMAGE_MODEL_IDS)[number];

export interface FreeImageModelInfo {
  id: FreeImageModelId;
  label: string;
  provider:
    | 'Smart Cascade'
    | 'Gemini Vector AI'
    | 'Hugging Face Space'
    | 'Hugging Face API'
    | 'Local Canvas'
    | 'Pollinations'
    | 'AI Horde'
    | 'Local SD';
  costNote: string;
  requiresEnv?: string;
  configured: boolean;
  description: string;
  speedNote: string;
  featured?: boolean;
}

const AI_HORDE_MODELS: Record<string, string> = {
  aihorde_rev_animated: 'Rev Animated',
  aihorde_comic: 'Comic-Diffusion',
  aihorde_animated: '526Mix-Animated',
  aihorde_anime: 'Anything v3',
  aihorde_pixel: 'AIO Pixel Art',
};

interface HfRouterSpec {
  repo: string;
  falEndpoint?: string;
  wavespeedEndpoint?: string;
  hfInferenceSupported?: boolean;
  steps: number;
  spaceFallback?: FreeImageModelId;
}

const HF_ROUTER_MODELS: Record<string, HfRouterSpec> = {
  hf_flux_schnell: {
    repo: 'black-forest-labs/FLUX.1-schnell',
    falEndpoint: 'fal-ai/fal-ai/flux/schnell',
    wavespeedEndpoint: 'wavespeed/wavespeed-ai/flux-schnell',
    hfInferenceSupported: false,
    steps: 4,
    spaceFallback: 'hf_space_flux_schnell',
  },
  hf_z_image_turbo: {
    repo: 'Tongyi-MAI/Z-Image-Turbo',
    falEndpoint: 'fal-ai/fal-ai/z-image/turbo',
    wavespeedEndpoint: 'wavespeed/wavespeed-ai/z-image/turbo',
    hfInferenceSupported: false,
    steps: 8,
    spaceFallback: 'hf_space_z_image_turbo',
  },
  hf_qwen_image: {
    repo: 'Qwen/Qwen-Image-2512',
    falEndpoint: 'fal-ai/fal-ai/qwen-image-2512',
    wavespeedEndpoint: 'wavespeed/wavespeed-ai/qwen-image/text-to-image-2512',
    hfInferenceSupported: false,
    steps: 28,
    spaceFallback: 'hf_space_qwen_image',
  },
  hf_flux_dev: {
    repo: 'black-forest-labs/FLUX.1-dev',
    falEndpoint: 'fal-ai/fal-ai/flux/dev',
    wavespeedEndpoint: 'wavespeed/wavespeed-ai/flux-dev',
    hfInferenceSupported: false,
    steps: 24,
    spaceFallback: 'hf_space_flux_merged',
  },
  hf_sd3_medium: {
    repo: 'stabilityai/stable-diffusion-3-medium-diffusers',
    hfInferenceSupported: true,
    steps: 20,
    spaceFallback: 'hf_space_flux_schnell',
  },
  hf_sdxl_base: {
    repo: 'stabilityai/stable-diffusion-xl-base-1.0',
    falEndpoint: 'fal-ai/fal-ai/fast-sdxl',
    hfInferenceSupported: true,
    steps: 22,
    spaceFallback: 'hf_space_sdxl_lightning',
  },
};

interface HfSpaceTarget {
  spaceUrl: string;
  queuePrefix: '/gradio_api/queue' | '/queue';
  fnIndex: number;
  triggerId?: number;
  buildData: (opts: {
    prompt: string;
    seed: number;
    width: number;
    height: number;
    aspectRatio: '9:16' | '16:9';
  }) => unknown[];
}

const HF_SPACE_TARGETS: Record<string, { label: string; routerFallback?: FreeImageModelId; mirrors: HfSpaceTarget[] }> = {
  hf_space_flux_schnell: {
    label: 'FLUX.1 Schnell (Hugging Face Space)',
    routerFallback: 'hf_flux_schnell',
    mirrors: [
      {
        spaceUrl: 'https://black-forest-labs-flux-1-schnell.hf.space',
        queuePrefix: '/gradio_api/queue',
        fnIndex: 2,
        triggerId: 4,
        buildData: ({ prompt, seed, width, height }) => [prompt, seed, false, width, height, 4],
      },
      {
        spaceUrl: 'https://evalstate-flux1-schnell.hf.space',
        queuePrefix: '/gradio_api/queue',
        fnIndex: 2,
        buildData: ({ prompt, seed, width, height }) => [prompt, seed, false, width, height, 4],
      },
    ],
  },
  hf_space_z_image_turbo: {
    label: 'Z-Image-Turbo (Tongyi-MAI HF Space)',
    routerFallback: 'hf_z_image_turbo',
    mirrors: [
      {
        spaceUrl: 'https://tongyi-mai-z-image-turbo.hf.space',
        queuePrefix: '/gradio_api/queue',
        fnIndex: 2,
        buildData: ({ prompt, seed, aspectRatio }) => [
          prompt,
          aspectRatio === '9:16' ? '720x1280 ( 9:16 )' : '1280x720 ( 16:9 )',
          seed,
          8,
          3,
          false,
          [],
        ],
      },
    ],
  },
  hf_space_qwen_image: {
    label: 'Qwen-Image 2512 (Hugging Face Space)',
    routerFallback: 'hf_qwen_image',
    mirrors: [
      {
        spaceUrl: 'https://qwen-qwen-image-2512.hf.space',
        queuePrefix: '/gradio_api/queue',
        fnIndex: 1,
        buildData: ({ prompt, seed, aspectRatio }) => [prompt, seed, false, aspectRatio, 4, 28, true],
      },
      {
        spaceUrl: 'https://qwen-qwen-image.hf.space',
        queuePrefix: '/gradio_api/queue',
        fnIndex: 1,
        buildData: ({ prompt, seed, aspectRatio }) => [prompt, seed, false, aspectRatio, 4, 28, true],
      },
    ],
  },
  hf_space_flux_merged: {
    label: 'FLUX.1 Merged (Hugging Face Space)',
    routerFallback: 'hf_flux_dev',
    mirrors: [
      {
        spaceUrl: 'https://multimodalart-flux-1-merged.hf.space',
        queuePrefix: '/gradio_api/queue',
        fnIndex: 2,
        buildData: ({ prompt, seed, width, height }) => [prompt, seed, false, width, height, 3.5, 8],
      },
    ],
  },
  hf_space_sdxl_lightning: {
    label: 'SDXL-Lightning 4-Step (HF Space)',
    routerFallback: 'hf_sdxl_base',
    mirrors: [
      {
        spaceUrl: 'https://bytedance-sdxl-lightning.hf.space',
        queuePrefix: '/queue',
        fnIndex: 0,
        buildData: ({ prompt }) => [prompt, '4-Step'],
      },
      {
        spaceUrl: 'https://ap123-sdxl-lightning.hf.space',
        queuePrefix: '/queue',
        fnIndex: 0,
        buildData: ({ prompt }) => [prompt, '4-Step'],
      },
    ],
  },
};

export function getLocalSdUrl(): string {
  return (process.env.LOCAL_SD_URL || '').trim().replace(/\/+$/, '');
}

export function listFreeImageModels(): FreeImageModelInfo[] {
  const hfConfigured = Boolean(process.env.HF_TOKEN?.trim());
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const localSdConfigured = Boolean(getLocalSdUrl());
  const hordeKeyConfigured = Boolean(process.env.AI_HORDE_API_KEY?.trim());

  return [
    {
      id: 'auto_best_free',
      label: 'Auto Best AI Art (FLUX.1-Krea-dev + Multi-Space Cascade — Recommended)',
      provider: 'Smart Cascade',
      costNote: hfConfigured
        ? 'HF Router + FLUX.1-Krea-dev Ready'
        : '100% Free · FLUX.1-Krea-dev + Qwen-Image + FLUX-Realism',
      configured: true,
      featured: true,
      description:
        'Tries flagship photorealistic open-source models in order (HF FLUX.1-Krea-dev → Qwen-Image 2512 → Pollinations FLUX-Realism → FLUX.1 Schnell → RealVisXL V5.0) before ever falling back to vector SVG.',
      speedNote: '~10–25s',
    },
    {
      id: 'hf_space_flux_krea',
      label: 'FLUX.1-Krea-dev (Flagship Photorealism — Free HF Space)',
      provider: 'Hugging Face Space',
      costNote: hfConfigured ? 'Free · HF Token Authenticated' : '100% Free · No API Key Needed',
      configured: true,
      featured: true,
      description:
        'Black Forest Labs FLUX.1-Krea-dev — tuned specifically for natural, non-plastic photography with realistic film grain, skin detail, and cinema lighting.',
      speedNote: '~16–26s',
    },
    {
      id: 'pollinations_flux_realism',
      label: 'Pollinations FLUX-Realism (Fast Photorealistic — Free)',
      provider: 'Pollinations',
      costNote: process.env.POLLINATIONS_API_KEY?.trim() ? 'Free + API Key Ready' : 'Free · Rate-Limited Anonymously',
      configured: true,
      featured: true,
      description:
        'Fast photorealistic model with automatic prompt enhancement for natural faces, DSLR lighting, cars, and cinematic scenes (best with optional POLLINATIONS_API_KEY).',
      speedNote: '~4–10s',
    },

    {
      id: 'hf_space_realvisxl',
      label: 'RealVisXL V5.0 (DSLR Photo Realism — HF Space)',
      provider: 'Hugging Face Space',
      costNote: hfConfigured ? 'Free · HF Token Authenticated' : 'Free · HF ZeroGPU Queue',
      configured: true,
      featured: true,
      description:
        'Community favorite RealVisXL V5.0 for sharp DSLR portraits, street scenes, and dramatic movie stills.',
      speedNote: '~10–25s',
    },
    {
      id: 'hf_space_juggernaut_xl',
      label: 'Juggernaut XL v9 (Cinematic Film — HF Space)',
      provider: 'Hugging Face Space',
      costNote: hfConfigured ? 'Free · HF Token Authenticated' : 'Free · HF ZeroGPU Queue',
      configured: true,
      description:
        'RunDiffusion Juggernaut XL v9 for rich cinema lighting, moody realism, and deep depth-of-field shots.',
      speedNote: '~12–28s',
    },
    {
      id: 'gemini_svg_art',
      label: 'Gemini AI 2D Scene Illustrator (HD Vector Art)',
      provider: 'Gemini Vector AI',
      costNote: geminiConfigured ? 'Free Tier · Uses GEMINI_API_KEY' : 'Needs GEMINI_API_KEY',
      requiresEnv: 'GEMINI_API_KEY',
      configured: geminiConfigured,
      featured: true,
      description: 'Generates custom multi-layer cel-shaded 2D SVG illustrations (sky, environment, expressive characters, lighting) tailored to each scene prompt.',
      speedNote: '~3–6s',
    },
    {
      id: 'hf_space_flux_schnell',
      label: 'FLUX.1 Schnell — Hugging Face ZeroGPU Space',
      provider: 'Hugging Face Space',
      costNote: hfConfigured ? 'Free · HF ZeroGPU Authenticated' : 'Free · Public ZeroGPU (best on local PC / w/ HF_TOKEN)',
      configured: true,
      featured: true,
      description: 'Official Black Forest Labs FLUX.1-schnell Space on Hugging Face with auto mirror failover for ultra-sharp 2D scenes.',
      speedNote: '~4–10s',
    },
    {
      id: 'hf_space_z_image_turbo',
      label: 'Z-Image-Turbo — Hugging Face Space (Tongyi-MAI)',
      provider: 'Hugging Face Space',
      costNote: hfConfigured ? 'Free · HF ZeroGPU Authenticated' : 'Free · Public ZeroGPU (best on local PC / w/ HF_TOKEN)',
      configured: true,
      featured: true,
      description: 'Top-ranked 8-step Z-Image-Turbo Space on Hugging Face — vivid colors, crisp anatomy, and fast 9:16 / 16:9 framing.',
      speedNote: '~5–12s',
    },
    {
      id: 'hf_space_qwen_image',
      label: 'Qwen-Image 2512 — Hugging Face Space',
      provider: 'Hugging Face Space',
      costNote: hfConfigured ? 'Free · HF ZeroGPU Authenticated' : 'Free · Public ZeroGPU (best on local PC / w/ HF_TOKEN)',
      configured: true,
      featured: true,
      description: 'Alibaba Qwen-Image 2512 Space on Hugging Face — exceptional storytelling composition, lighting, and prompt accuracy.',
      speedNote: '~10–22s',
    },
    {
      id: 'hf_space_flux_merged',
      label: 'FLUX.1 Merged — Hugging Face Space',
      provider: 'Hugging Face Space',
      costNote: hfConfigured ? 'Free · HF ZeroGPU Authenticated' : 'Free · Public ZeroGPU (best on local PC / w/ HF_TOKEN)',
      configured: true,
      featured: true,
      description: '8-step FLUX.1 Schnell/Dev merge hosted on Hugging Face ZeroGPU for richer stylized textures and dramatic lighting.',
      speedNote: '~6–14s',
    },
    {
      id: 'hf_space_sdxl_lightning',
      label: 'SDXL-Lightning 4-Step — Hugging Face Space',
      provider: 'Hugging Face Space',
      costNote: hfConfigured ? 'Free · HF ZeroGPU Authenticated' : 'Free · Public ZeroGPU (best on local PC / w/ HF_TOKEN)',
      configured: true,
      description: 'ByteDance distilled 4-step SDXL-Lightning Space with AP123 mirror fallback for fast illustrated frames.',
      speedNote: '~3–8s',
    },
    {
      id: 'hf_flux_schnell',
      label: 'FLUX.1 Schnell — Hugging Face Router API',
      provider: 'Hugging Face API',
      costNote: 'Free tier credits w/ HF_TOKEN',
      requiresEnv: 'HF_TOKEN',
      configured: hfConfigured,
      featured: true,
      description: 'Direct Hugging Face Inference Providers API (fal-ai / wavespeed) — no ZeroGPU queue wait when HF_TOKEN is configured.',
      speedNote: '~3–7s',
    },
    {
      id: 'hf_z_image_turbo',
      label: 'Z-Image-Turbo — Hugging Face Router API',
      provider: 'Hugging Face API',
      costNote: 'Free tier credits w/ HF_TOKEN',
      requiresEnv: 'HF_TOKEN',
      configured: hfConfigured,
      featured: true,
      description: 'Direct Hugging Face Inference Providers API for Tongyi-MAI/Z-Image-Turbo — ultra-sharp 2D storytelling art.',
      speedNote: '~4–8s',
    },
    {
      id: 'hf_qwen_image',
      label: 'Qwen-Image 2512 — Hugging Face Router API',
      provider: 'Hugging Face API',
      costNote: 'Free tier credits w/ HF_TOKEN',
      requiresEnv: 'HF_TOKEN',
      configured: hfConfigured,
      description: 'Direct Hugging Face Router access to Qwen/Qwen-Image-2512 for detailed cinematic comic and anime frames.',
      speedNote: '~6–14s',
    },
    {
      id: 'hf_flux_dev',
      label: 'FLUX.1 Dev — Hugging Face Router API',
      provider: 'Hugging Face API',
      costNote: 'Free tier credits w/ HF_TOKEN',
      requiresEnv: 'HF_TOKEN',
      configured: hfConfigured,
      description: 'Full 24-step FLUX.1-dev via Hugging Face Inference Providers for flagship composition and character detail.',
      speedNote: '~8–18s',
    },
    {
      id: 'hf_sd3_medium',
      label: 'Stable Diffusion 3 Medium — HF Inference',
      provider: 'Hugging Face API',
      costNote: 'Free tier w/ HF_TOKEN',
      requiresEnv: 'HF_TOKEN',
      configured: hfConfigured,
      description: 'Hosted directly on hf-inference — strong prompt adherence and clean stylized 2D illustrations.',
      speedNote: '~6–14s',
    },
    {
      id: 'hf_sdxl_base',
      label: 'Stable Diffusion XL 1.0 — HF Inference',
      provider: 'Hugging Face API',
      costNote: 'Free tier w/ HF_TOKEN',
      requiresEnv: 'HF_TOKEN',
      configured: hfConfigured,
      description: 'Classic high-detail SDXL 1.0 via Hugging Face Router & hf-inference.',
      speedNote: '~6–15s',
    },
    {
      id: 'builtin_canvas',
      label: 'Built-in 2D Cartoon Engine (7 Styles)',
      provider: 'Local Canvas',
      costNote: '100% Free · Unlimited · Instant',
      configured: true,
      description: 'Generates layered 2D comic, anime sunset, pixel retro, watercolor, paper-cut, minimal flat, and noir art offline.',
      speedNote: 'Instant (<1s)',
    },
    {
      id: 'pollinations_flux',
      label: 'Pollinations AI FLUX (Default — Free)',
      provider: 'Pollinations',
      costNote: process.env.POLLINATIONS_API_KEY?.trim() ? 'Free + API Key Ready' : 'Free · No API Key Required',
      configured: true,
      featured: true,
      description: 'Default AI image generator for stories and short videos via Pollinations AI FLUX (optional POLLINATIONS_API_KEY supported).',
      speedNote: '~4–12s',
    },
    {
      id: 'aihorde_rev_animated',
      label: 'Rev Animated (AI Horde Community)',
      provider: 'AI Horde',
      costNote: hordeKeyConfigured ? 'Free · Priority Kudos' : 'Free · Anonymous Community GPU',
      configured: true,
      description: 'Popular 2.5D/2D animated storytelling model via AI Horde open community GPUs (SFW filtered).',
      speedNote: hordeKeyConfigured ? '~15–40s' : 'Queue varies',
    },
    {
      id: 'aihorde_comic',
      label: 'Comic-Diffusion (AI Horde)',
      provider: 'AI Horde',
      costNote: hordeKeyConfigured ? 'Free · Priority Kudos' : 'Free · Anonymous Community GPU',
      configured: true,
      description: 'Community GPU model specialized in bold 2D comic book art (SFW filtered).',
      speedNote: hordeKeyConfigured ? '~15–45s' : 'Queue varies',
    },
    {
      id: 'aihorde_animated',
      label: '526Mix-Animated (AI Horde)',
      provider: 'AI Horde',
      costNote: hordeKeyConfigured ? 'Free · Priority Kudos' : 'Free · Anonymous Community GPU',
      configured: true,
      description: 'Stylized 2D animated cartoon character & background model (SFW filtered).',
      speedNote: hordeKeyConfigured ? '~15–45s' : 'Queue varies',
    },
    {
      id: 'aihorde_anime',
      label: 'Anything v3 Anime (AI Horde)',
      provider: 'AI Horde',
      costNote: hordeKeyConfigured ? 'Free · Priority Kudos' : 'Free · Anonymous Community GPU',
      configured: true,
      description: 'Classic crisp 2D anime illustration model via open community GPUs (SFW filtered).',
      speedNote: hordeKeyConfigured ? '~15–45s' : 'Queue varies',
    },
    {
      id: 'aihorde_pixel',
      label: 'AIO Pixel Art (AI Horde)',
      provider: 'AI Horde',
      costNote: hordeKeyConfigured ? 'Free · Priority Kudos' : 'Free · Anonymous Community GPU',
      configured: true,
      description: 'Retro pixel-art gaming visuals via open community GPUs (SFW filtered).',
      speedNote: hordeKeyConfigured ? '~15–45s' : 'Queue varies',
    },
    {
      id: 'local_sd',
      label: 'Local Stable Diffusion / WebUI',
      provider: 'Local SD',
      costNote: '100% Free · Your GPU / Colab',
      requiresEnv: 'LOCAL_SD_URL',
      configured: localSdConfigured,
      description: 'Connects to Automatic1111 / Forge / SD WebUI running locally or in Google Colab (--api).',
      speedNote: 'Depends on GPU',
    },
  ];
}

export function enhancePrompt(rawPrompt: string, artStyle: string, _language?: LanguageOption): string {
  const styleHint: Record<string, string> = {
    cinematic_photo:
      'hyper-detailed 35mm cinematic photograph, shot on ARRI Alexa 35, natural realistic skin and fabric textures, dramatic volumetric lighting, subtle film grain, rich cinema color grading, shallow depth of field, tack-sharp focus, photorealistic, not cartoon, not illustration, not anime',
    unreal_3d:
      'ultra-detailed Unreal Engine 5 cinematic 3D render, ray-traced global illumination, dramatic studio rim lighting, realistic PBR textures, AAA movie trailer quality, crisp depth of field, not flat 2D cartoon',
    comic_neon:
      'cinematic 2D graphic novel keyframe, dramatic neon rim lighting, rich cel shading, crisp ink linework, vibrant violet and electric cyan atmosphere, dynamic rule-of-thirds composition, ultra-detailed background',
    anime_sunset:
      'high-budget 2D anime feature film keyframe, Makoto Shinkai inspired golden hour sky, volumetric sunbeams, expressive detailed anime characters, painterly clouds, crisp line art, atmospheric depth',
    pixel_retro:
      'masterpiece 16-bit modern indie pixel art keyframe, crisp clean pixels, rich atmospheric lighting, glowing arcade palette, high detail environment',
    minimal_flat:
      'polished modern editorial flat vector illustration, dynamic geometric composition, refined color harmony, crisp gradients, clean studio art direction',
    mystery_dark:
      'cinematic neo-noir thriller photograph, moody chiaroscuro lighting, rain-slicked street reflections, dramatic shadows, shallow depth of field, photorealistic film still',
    watercolor_story:
      'award-winning watercolor storybook illustration, luminous translucent washes, delicate ink outlines, warm golden highlights, charming rich atmosphere, crisp fine details',
    paper_cutout:
      'intricate layered 2D paper-cut shadowbox illustration, crisp soft depth shadows between layers, warm backlight, rich textured craft aesthetic, balanced composition',
  };
  const suffix = styleHint[artStyle] || styleHint.cinematic_photo;
  return `${rawPrompt.trim()}, ${suffix}, expressive focal subject, vivid contrast, clean composition, no text, no captions, no watermark, no blurry artifacts`;
}

// Short per-provider cooldowns so one busy free endpoint never stalls the whole cascade
const spaceCooldownUntil = new Map<string, number>();
let pollinationsCooldownUntil = 0;

function isSpaceCoolingDown(id: string): boolean {
  const until = spaceCooldownUntil.get(id) ?? 0;
  return Date.now() < until;
}

function markSpaceCooldown(id: string, ms = 60 * 1000) {
  spaceCooldownUntil.set(id, Date.now() + ms);
}

async function runPhotorealGradioSpace(opts: {
  id: 'hf_space_flux_krea' | 'hf_space_realvisxl' | 'hf_space_juggernaut_xl' | 'hf_space_qwen_image' | 'hf_space_z_image_turbo';
  prompt: string;
  width: number;
  height: number;
  aspectRatio: '9:16' | '16:9';
  seed: number;
  fastSteps?: boolean;
}): Promise<{ ok: boolean; dataUrl?: string; message: string }> {
  const neg =
    'cartoon, anime, illustration, vector, 3d render, plastic skin, deformed hands, extra fingers, blurry, lowres, watermark, text, logo';

  const cfg =
    opts.id === 'hf_space_flux_krea'
      ? {
          label: 'FLUX.1-Krea-dev',
          base: 'https://black-forest-labs-flux-1-krea-dev.hf.space',
          endpoint: 'infer',
          data: [opts.prompt, opts.seed, false, opts.width, opts.height, 4.5, opts.fastSteps ? 18 : 24],
        }
      : opts.id === 'hf_space_qwen_image'
      ? {
          label: 'Qwen-Image 2512',
          base: 'https://qwen-qwen-image-2512.hf.space',
          endpoint: 'infer',
          data: [opts.prompt, opts.seed, false, opts.aspectRatio, 4, opts.fastSteps ? 24 : 32, true],
        }
      : opts.id === 'hf_space_z_image_turbo'
      ? {
          label: 'Z-Image-Turbo',
          base: 'https://tongyi-mai-z-image-turbo.hf.space',
          endpoint: 'generate',
          data: [
            opts.prompt,
            opts.aspectRatio === '9:16' ? '720x1280 ( 9:16 )' : '1280x720 ( 16:9 )',
            opts.seed,
            8,
            3,
            false,
            [],
          ],
        }
      : opts.id === 'hf_space_realvisxl'
      ? {
          label: 'RealVisXL V5.0',
          base: 'https://seawolf2357-realvisxl-v5.hf.space',
          endpoint: 'generate',
          data: ['REALVISXL V5.0', opts.prompt, neg, true, '3840 x 2160', opts.seed, opts.width, opts.height, 3.0, opts.fastSteps ? 22 : 26, false, 1],
        }
      : {
          label: 'Juggernaut XL v9',
          base: 'https://artificialguybr-juggernaut-xl-free-demo.hf.space',
          endpoint: 'run',
          data: [
            'RunDiffusion/Juggernaut-XL-v9',
            opts.prompt,
            neg,
            opts.seed,
            opts.width,
            opts.height,
            7,
            opts.fastSteps ? 22 : 26,
            'DPM++ 2M SDE Karras',
            opts.aspectRatio === '9:16' ? '896 x 1152' : '1152 x 896',
          ],
        };

  try {
    const hfTok = process.env.HF_TOKEN?.trim();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (hfTok) headers.Authorization = `Bearer ${hfTok}`;

    const callUrl = `${cfg.base}/gradio_api/call/${cfg.endpoint}`;
    const startRes = await fetch(callUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: cfg.data }),
      signal: AbortSignal.timeout(10000),
    });
    if (!startRes.ok) throw new Error(`HTTP ${startRes.status}`);
    const { event_id: eventId } = (await startRes.json()) as { event_id?: string };
    if (!eventId) throw new Error('No event_id returned');

    const sseRes = await fetch(`${callUrl}/${encodeURIComponent(eventId)}`, {
      headers: hfTok ? { Authorization: `Bearer ${hfTok}` } : {},
      signal: AbortSignal.timeout(opts.fastSteps ? 36000 : 45000),
    });
    const sseText = await sseRes.text();
    if (/event:\s*error/i.test(sseText)) {
      throw new Error('ZeroGPU quota busy');
    }
    const dataLine = sseText
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .pop();
    if (!dataLine) throw new Error('No image event returned');

    const rawParsed = JSON.parse(dataLine.slice(5).trim()) as unknown;
    const findImageObj = (val: unknown): { url?: string; path?: string } | undefined => {
      if (!val) return undefined;
      if (Array.isArray(val)) {
        for (const item of val) {
          const found = findImageObj(item);
          if (found) return found;
        }
        return undefined;
      }
      if (typeof val === 'object') {
        const obj = val as { url?: string; path?: string; image?: unknown };
        if (typeof obj.url === 'string' && obj.url.startsWith('http')) return obj;
        if (typeof obj.path === 'string' && obj.path.length > 0) return obj;
        if (obj.image) return findImageObj(obj.image);
      }
      return undefined;
    };

    const imgMeta = findImageObj(rawParsed);
    const imgUrl =
      imgMeta?.url && imgMeta.url.startsWith(`${cfg.base}/`)
        ? imgMeta.url
        : imgMeta?.path
        ? `${cfg.base}/gradio_api/file=${imgMeta.path}`
        : '';
    if (!imgUrl) throw new Error('No image URL returned');

    const dataUrl = await fetchImageUrlAsDataUrl(
      imgUrl,
      hfTok ? { Authorization: `Bearer ${hfTok}` } : {}
    );
    return {
      ok: true,
      dataUrl,
      message: `Generated high-resolution ${opts.width}×${opts.height} photo via ${cfg.label}.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `${cfg.label}: ${err instanceof Error ? err.message : 'Space unavailable.'}`,
    };
  }
}

function sanitizeAndSizeSvg(rawSvg: string, aspectRatio: '9:16' | '16:9'): string | null {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];

  // Strip potentially unsafe or canvas-tainting tags and inline event/external references
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|audio|video|meta|link|image)\b[\s\S]*?(?:\/>|<\/\1>)/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:href|xlink:href|src)\s*=\s*(?:"\s*(?:javascript:|https?:|\/\/)[^"]*"|'\s*(?:javascript:|https?:|\/\/)[^']*')/gi, '')
    .replace(/url\(\s*["']?\s*(?:https?:|javascript:|\/\/)[^)]*\)/gi, 'none');

  // Ensure enough actual vector shapes were produced
  const shapeCount = (svg.match(/<(?:path|rect|circle|ellipse|polygon|polyline)\b/gi) || []).length;
  if (shapeCount < 8 || svg.length < 450) {
    return null;
  }

  const targetW = aspectRatio === '9:16' ? 1080 : 1280;
  const targetH = aspectRatio === '9:16' ? 1920 : 720;

  svg = svg.replace(
    /<svg\b([^>]*)>/i,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${targetW}" height="${targetH}" viewBox="0 0 ${targetW} ${targetH}" preserveAspectRatio="xMidYMid slice">`
  );

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

async function generateGeminiVectorSceneArt(params: {
  prompt: string;
  artStyle: string;
  aspectRatio: '9:16' | '16:9';
}): Promise<{ ok: boolean; dataUrl?: string; message: string }> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return {
      ok: false,
      message: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    };
  }

  const targetW = params.aspectRatio === '9:16' ? 1080 : 1280;
  const targetH = params.aspectRatio === '9:16' ? 1920 : 720;
  const styleDesc: Record<string, string> = {
    comic_neon: 'vibrant neon cyberpunk comic book art with bold dark ink outlines (#090A14), electric cyan/violet rim lights, cel-shaded highlights',
    anime_sunset: 'Makoto Shinkai anime golden hour palette (deep indigo zenith #1B143B, magenta clouds #EC4899, warm amber horizon #FDBA74), glowing sunbeams',
    pixel_retro: 'crisp geometric arcade-inspired layered art with neon scan glow, deep navy shadows, vivid cyan and magenta accents',
    minimal_flat: 'modern editorial vector art with bold geometric color blocking, smooth gradient depth, balanced negative space',
    mystery_dark: 'moody cinematic graphic noir with slate rain streaks, deep shadows (#05070B), eerie violet/cyan backlight',
    watercolor_story: 'warm storybook illustration with soft overlapping translucent gradients, golden lantern/sun glow, gentle organic shapes',
    paper_cutout: 'layered shadowbox papercraft with stacked silhouette planes, warm cream highlights, teal/amber depth',
  };

  try {
    const { interaction, modelUsed } = await runGeminiInteraction({
      system_instruction:
        'You are an elite 2D anime and comic storyboard illustrator. ' +
        'Output ONLY valid JSON containing a self-contained, richly detailed <svg> scene illustration. ' +
        'Never draw stick figures, bare lines, or simple circles-on-rectangles for humans; construct proper stylized anime/comic characters with layered hair locks, expressive eyes/brows, shaded jacket/hoodie folds, dynamic arm/leg silhouettes, and environmental props. ' +
        'Do NOT include any <text>, <tspan>, captions, letters, or watermarks inside the SVG.',
      input:
        `Draw a full-bleed 2D illustration for this scene:\n` +
        `Scene description: "${params.prompt}"\n` +
        `Art style: ${styleDesc[params.artStyle] || styleDesc.comic_neon}\n` +
        `Canvas coordinates: viewBox="0 0 ${targetW} ${targetH}" (MUST cover 100% of 0,0 to ${targetW},${targetH} with no blank margins).\n` +
        `Required SVG structure (use 25–55 clean vector paths/shapes + <defs> gradients):\n` +
        `1) <defs> with multi-stop sky gradient, character rim-light radial gradient, and soft glow filter.\n` +
        `2) Full sky backdrop + glowing moon/sun/neon signage/clouds appropriate to the scene.\n` +
        `3) Far background silhouette & midground setting props matching the prompt (buildings, room monitors, arcade cabinets, trees, highway, vehicles, etc.).\n` +
        `4) Expressive 2D cel-shaded focal character(s) and key story objects occupying the center/upper-two-thirds (keep bottom 18% darker for caption readability).\n` +
        `5) Atmospheric foreground accents (light shafts, sparks, rain, reflections).`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            svg: { type: 'string' },
          },
          required: ['svg'],
        },
      },
      thinking_level: 'minimal',
      preferredModels: ['gemini-3.5-flash-lite', 'gemini-helium'],
      timeoutMs: 12000,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as { svg?: string };
    const dataUrl = parsed.svg ? sanitizeAndSizeSvg(parsed.svg, params.aspectRatio) : null;
    if (!dataUrl) {
      return {
        ok: false,
        message: 'Gemini SVG illustrator produced an incomplete graphic. Retrying fallback.',
      };
    }

    return {
      ok: true,
      dataUrl,
      message: `Generated HD ${targetW}×${targetH} custom 2D vector illustration via Gemini (${modelUsed}).`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gemini 2D illustration request failed.',
    };
  }
}

function extractGradioImageRef(outputData: unknown, baseUrl: string): string | null {
  const walk = (node: unknown): string | null => {
    if (!node) return null;
    if (typeof node === 'string') {
      if (node.startsWith('http://') || node.startsWith('https://') || node.startsWith('data:image/')) {
        return node;
      }
      if (node.startsWith('/')) {
        return `${baseUrl}${node}`;
      }
      return null;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = walk(item);
        if (found) return found;
      }
      return null;
    }
    if (typeof node === 'object') {
      const rec = node as Record<string, unknown>;
      if (typeof rec.url === 'string') return rec.url;
      if (typeof rec.path === 'string') {
        if (rec.path.startsWith('http')) return rec.path;
        return `${baseUrl}/gradio_api/file=${rec.path}`;
      }
      for (const val of Object.values(rec)) {
        const found = walk(val);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(outputData);
}

async function fetchImageUrlAsDataUrl(url: string, headers: Record<string, string>): Promise<string> {
  if (url.startsWith('data:image/')) return url;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
  if (!res.ok) {
    throw new Error(`Image fetch returned HTTP ${res.status}`);
  }
  const ct = (res.headers.get('content-type') || 'image/webp').split(';')[0];
  if (!ct.startsWith('image/')) {
    throw new Error(`Unexpected response type (${ct})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return `data:${ct};base64,${buf.toString('base64')}`;
}

async function runHfGradioSpaceImage(params: {
  modelId: FreeImageModelId;
  prompt: string;
  aspectRatio: '9:16' | '16:9';
  width: number;
  height: number;
  seed: number;
  quickProbe?: boolean;
}): Promise<{ ok: boolean; dataUrl?: string; message: string }> {
  const spec = HF_SPACE_TARGETS[params.modelId];
  if (!spec) {
    return { ok: false, message: 'Unknown Hugging Face Space target.' };
  }

  const hfToken = process.env.HF_TOKEN?.trim();
  const baseHeaders: Record<string, string> = hfToken
    ? { Authorization: `Bearer ${hfToken}` }
    : {};

  let lastError = 'Space is busy.';
  const mirrors = params.quickProbe ? spec.mirrors.slice(0, 1) : spec.mirrors;
  const joinTimeoutMs = params.quickProbe ? 6000 : 15000;
  const streamTimeoutMs = params.quickProbe ? 8000 : 55000;

  for (const mirror of mirrors) {
    const sessionHash = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const joinUrl = `${mirror.spaceUrl}${mirror.queuePrefix}/join`;
    const dataUrl = `${mirror.spaceUrl}${mirror.queuePrefix}/data?session_hash=${encodeURIComponent(sessionHash)}`;
    const inputData = mirror.buildData({
      prompt: params.prompt,
      seed: params.seed,
      width: params.width,
      height: params.height,
      aspectRatio: params.aspectRatio,
    });

    try {
      const joinRes = await fetch(joinUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...baseHeaders,
        },
        body: JSON.stringify({
          data: inputData,
          event_data: null,
          fn_index: mirror.fnIndex,
          ...(typeof mirror.triggerId === 'number' ? { trigger_id: mirror.triggerId } : {}),
          session_hash: sessionHash,
        }),
        signal: AbortSignal.timeout(joinTimeoutMs),
      });

      if (!joinRes.ok) {
        lastError = `${mirror.spaceUrl.replace('https://', '')} queue returned HTTP ${joinRes.status}`;
        continue;
      }

      const streamRes = await fetch(dataUrl, {
        headers: { Accept: 'text/event-stream', ...baseHeaders },
        signal: AbortSignal.timeout(streamTimeoutMs),
      });

      if (!streamRes.ok) {
        lastError = `${mirror.spaceUrl.replace('https://', '')} stream returned HTTP ${streamRes.status}`;
        continue;
      }

      const rawSse = await streamRes.text();
      const lines = rawSse.split(/\r?\n/);
      let completedPayload: { success?: boolean; output?: { error?: string; data?: unknown[] } } | null = null;

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonPart = line.slice(5).trim();
        if (!jsonPart || jsonPart === 'null') continue;
        try {
          const evt = JSON.parse(jsonPart) as {
            msg?: string;
            success?: boolean;
            output?: { error?: string; data?: unknown[] };
          };
          if (evt.msg === 'process_completed') {
            completedPayload = evt;
            break;
          }
        } catch {
          // Ignore malformed SSE fragment
        }
      }

      if (!completedPayload) {
        lastError = `${mirror.spaceUrl.replace('https://', '')} did not return a completion event.`;
        continue;
      }

      if (completedPayload.success === false) {
        const errMsg = completedPayload.output?.error || 'Hugging Face Space execution failed.';
        lastError = errMsg.replace(/https:\/\/huggingface\.co\/settings\/tokens/g, 'Settings > Secrets (HF_TOKEN)');
        continue;
      }

      const imageRef = extractGradioImageRef(completedPayload.output?.data, mirror.spaceUrl);
      if (!imageRef) {
        lastError = `${mirror.spaceUrl.replace('https://', '')} finished without an image URL.`;
        continue;
      }

      const imgDataUrl = await fetchImageUrlAsDataUrl(imageRef, baseHeaders);
      return {
        ok: true,
        dataUrl: imgDataUrl,
        message: `Generated crisp art with ${spec.label}.`,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Space timeout';
    }
  }

  return {
    ok: false,
    message: lastError.includes('ZeroGPU')
      ? `Hugging Face Space ZeroGPU quota reached on this server IP. Add a free HF_TOKEN in Settings > Secrets (or .env when running locally in VS Code) for priority quota & HF Router API.`
      : `${spec.label}: ${lastError}`,
  };
}

async function runHfRouterImage(params: {
  modelId: FreeImageModelId;
  prompt: string;
  width: number;
  height: number;
  seed: number;
}): Promise<{ ok: boolean; dataUrl?: string; message: string }> {
  const token = process.env.HF_TOKEN?.trim();
  const spec = HF_ROUTER_MODELS[params.modelId];
  if (!spec) {
    return { ok: false, message: 'Unknown Hugging Face API model.' };
  }
  if (!token) {
    return {
      ok: false,
      message: `Add a free HF_TOKEN in Settings > Secrets (or .env in VS Code) to unlock ${spec.repo} on Hugging Face Router API.`,
    };
  }

  const attempts: Array<{ url: string; body: Record<string, unknown>; kind: 'json_or_bin' }> = [];

  if (spec.falEndpoint) {
    attempts.push({
      url: `https://router.huggingface.co/${spec.falEndpoint}`,
      body: {
        prompt: params.prompt,
        image_size: { width: params.width, height: params.height },
        num_inference_steps: spec.steps,
        seed: params.seed,
      },
      kind: 'json_or_bin',
    });
  }
  if (spec.wavespeedEndpoint) {
    attempts.push({
      url: `https://router.huggingface.co/${spec.wavespeedEndpoint}`,
      body: {
        prompt: params.prompt,
        size: `${params.width}*${params.height}`,
        seed: params.seed,
      },
      kind: 'json_or_bin',
    });
  }
  if (spec.hfInferenceSupported) {
    attempts.push({
      url: `https://router.huggingface.co/hf-inference/models/${spec.repo}`,
      body: {
        inputs: params.prompt,
        parameters: {
          width: params.width,
          height: params.height,
          num_inference_steps: spec.steps,
        },
      },
      kind: 'json_or_bin',
    });
  }

  let lastErr = '';
  for (const att of attempts) {
    try {
      const res = await fetch(att.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(att.body),
        signal: AbortSignal.timeout(50000),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        lastErr = `HTTP ${res.status}: ${txt.slice(0, 140)}`;
        continue;
      }

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.startsWith('image/')) {
        const buf = Buffer.from(await res.arrayBuffer());
        return {
          ok: true,
          dataUrl: `data:${ct.split(';')[0]};base64,${buf.toString('base64')}`,
          message: `Generated ${params.width}×${params.height} art with ${spec.repo} (Hugging Face).`,
        };
      }

      const json = (await res.json().catch(() => null)) as
        | { images?: Array<{ url?: string } | string>; image?: string; url?: string; error?: string }
        | null;

      const remoteUrl =
        (typeof json?.images?.[0] === 'string' ? json.images[0] : json?.images?.[0]?.url) ||
        json?.image ||
        json?.url;

      if (remoteUrl) {
        const dataUrl = await fetchImageUrlAsDataUrl(remoteUrl, {});
        return {
          ok: true,
          dataUrl,
          message: `Generated ${params.width}×${params.height} art with ${spec.repo} (Hugging Face).`,
        };
      }
      lastErr = json?.error || 'Model returned non-image JSON response.';
    } catch (err) {
      lastErr = err instanceof Error ? err.message : 'timeout';
    }
  }

  return {
    ok: false,
    message: `Hugging Face ${spec.repo} failed (${lastErr || 'unavailable'}).`,
  };
}

export async function generateFreeSceneImage(params: {
  modelId: FreeImageModelId;
  prompt: string;
  artStyle: string;
  aspectRatio: '9:16' | '16:9';
  seed?: number;
}): Promise<{
  ok: boolean;
  dataUrl?: string;
  modelUsed: FreeImageModelId;
  message: string;
  queued?: boolean;
}> {
  if (params.modelId === 'builtin_canvas') {
    return {
      ok: true,
      modelUsed: 'builtin_canvas',
      message: 'Using the built-in instant 2D Cartoon Canvas engine.',
    };
  }

  const prompt = enhancePrompt(params.prompt, params.artStyle);
  const baseSeed = params.seed ?? Math.floor(Math.random() * 999999);
  const width = params.aspectRatio === '9:16' ? 768 : 1344;
  const height = params.aspectRatio === '9:16' ? 1344 : 768;
  const polWidth = params.aspectRatio === '9:16' ? 720 : 1280;
  const polHeight = params.aspectRatio === '9:16' ? 1280 : 720;

  // 0A. Direct Gemini AI 2D Vector Scene Illustrator (custom per-scene artwork on free tier)
  if (params.modelId === 'gemini_svg_art') {
    const gem = await generateGeminiVectorSceneArt({
      prompt: params.prompt,
      artStyle: params.artStyle,
      aspectRatio: params.aspectRatio,
    });
    return {
      ok: gem.ok,
      dataUrl: gem.dataUrl,
      modelUsed: 'gemini_svg_art',
      message: gem.message,
    };
  }

  // 0B. Smart Cascade ("auto_best_free"): prioritize flagship real raster AI models before ever touching SVG
  if (params.modelId === 'auto_best_free') {
    // 1. Direct HF Router API if HF_TOKEN is configured (fastest, highest reliability)
    if (process.env.HF_TOKEN?.trim()) {
      for (const routerId of ['hf_flux_schnell', 'hf_z_image_turbo', 'hf_qwen_image'] as const) {
        const routerRes = await runHfRouterImage({
          modelId: routerId,
          prompt,
          width,
          height,
          seed: baseSeed,
        });
        if (routerRes.ok && routerRes.dataUrl) {
          return {
            ok: true,
            modelUsed: routerId,
            dataUrl: routerRes.dataUrl,
            message: routerRes.message,
          };
        }
      }
    }

    // 2. Proven free flagship open-source Space: FLUX.1-Krea-dev (ultra-natural photorealism)
    if (!isSpaceCoolingDown('hf_space_flux_krea')) {
      const kreaRes = await runPhotorealGradioSpace({
        id: 'hf_space_flux_krea',
        prompt,
        width,
        height,
        aspectRatio: params.aspectRatio,
        seed: baseSeed,
        fastSteps: true,
      });
      if (kreaRes.ok && kreaRes.dataUrl) {
        return {
          ok: true,
          modelUsed: 'hf_space_flux_krea',
          dataUrl: kreaRes.dataUrl,
          message: kreaRes.message,
        };
      }
      markSpaceCooldown('hf_space_flux_krea', 45 * 1000);
    }

    // 3. Pollinations FLUX-Realism (fast; skip paywalled anonymous `flux` model unless key is set)
    if (Date.now() > pollinationsCooldownUntil) {
      const polModels = process.env.POLLINATIONS_API_KEY?.trim()
        ? (['flux-realism', 'flux'] as const)
        : (['flux-realism'] as const);
      for (const polModel of polModels) {
        try {
          const url =
            `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
            `?model=${polModel}&width=${polWidth}&height=${polHeight}&seed=${baseSeed}&nologo=true&enhance=true`;
          const polHeaders: Record<string, string> = { 'User-Agent': 'Mozilla/5.0' };
          if (process.env.POLLINATIONS_API_KEY?.trim()) {
            polHeaders.Authorization = `Bearer ${process.env.POLLINATIONS_API_KEY.trim()}`;
          }
          const res = await fetch(url, {
            headers: polHeaders,
            signal: AbortSignal.timeout(22000),
          });
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.startsWith('image/')) {
            const buf = Buffer.from(await res.arrayBuffer());
            const modelUsed: FreeImageModelId =
              polModel === 'flux-realism' ? 'pollinations_flux_realism' : 'pollinations_flux';
            return {
              ok: true,
              modelUsed,
              dataUrl: `data:${ct.split(';')[0]};base64,${buf.toString('base64')}`,
              message: `Generated photorealistic ${polWidth}×${polHeight} image via Pollinations ${polModel === 'flux-realism' ? 'FLUX-Realism' : 'FLUX'}.`,
            };
          }
          if (res.status === 402 || res.status === 429 || res.status === 503) {
            pollinationsCooldownUntil = Date.now() + 60 * 1000;
          }
        } catch {
          pollinationsCooldownUntil = Date.now() + 30 * 1000;
        }
      }
    }

    // 4. Secondary free HF ZeroGPU photorealistic Spaces (independent per-space cooldowns)
    for (const spaceId of [
      'hf_space_qwen_image',
      'hf_space_z_image_turbo',
      'hf_space_realvisxl',
    ] as const) {
      if (isSpaceCoolingDown(spaceId)) continue;
      const spaceRes = await runPhotorealGradioSpace({
        id: spaceId,
        prompt,
        width,
        height,
        aspectRatio: params.aspectRatio,
        seed: baseSeed,
        fastSteps: true,
      });
      if (spaceRes.ok && spaceRes.dataUrl) {
        return {
          ok: true,
          modelUsed: spaceId,
          dataUrl: spaceRes.dataUrl,
          message: spaceRes.message,
        };
      }
      markSpaceCooldown(spaceId, 60 * 1000);
    }

    // 5. Fallback FLUX.1 Schnell Space
    if (!isSpaceCoolingDown('hf_space_flux_schnell')) {
      const spaceRes = await runHfGradioSpaceImage({
        modelId: 'hf_space_flux_schnell',
        prompt,
        aspectRatio: params.aspectRatio,
        width,
        height,
        seed: baseSeed,
        quickProbe: true,
      });
      if (spaceRes.ok && spaceRes.dataUrl) {
        return {
          ok: true,
          modelUsed: 'hf_space_flux_schnell',
          dataUrl: spaceRes.dataUrl,
          message: spaceRes.message,
        };
      }
      markSpaceCooldown('hf_space_flux_schnell', 60 * 1000);
    }

    // 6. Last-resort Gemini vector illustration so the scene is never blank
    if (process.env.GEMINI_API_KEY?.trim()) {
      const gemRes = await generateGeminiVectorSceneArt({
        prompt: params.prompt,
        artStyle: params.artStyle,
        aspectRatio: params.aspectRatio,
      });
      if (gemRes.ok && gemRes.dataUrl) {
        return {
          ok: true,
          modelUsed: 'gemini_svg_art',
          dataUrl: gemRes.dataUrl,
          message: `Real AI photo servers were busy — used backup vector illustration (${gemRes.message}).`,
        };
      }
    }

    return {
      ok: false,
      modelUsed: 'builtin_canvas',
      message:
        'Real AI image providers are temporarily busy. Wait a few seconds and retry scene generation.',
    };
  }

  // 1. Hugging Face Gradio Spaces (ZeroGPU Free + automatic Router failover if HF_TOKEN is set)
  if (params.modelId in HF_SPACE_TARGETS) {
    const spaceRes = await runHfGradioSpaceImage({
      modelId: params.modelId,
      prompt,
      aspectRatio: params.aspectRatio,
      width,
      height,
      seed: baseSeed,
    });
    if (spaceRes.ok && spaceRes.dataUrl) {
      return {
        ok: true,
        modelUsed: params.modelId,
        dataUrl: spaceRes.dataUrl,
        message: spaceRes.message,
      };
    }

    const fallbackRouterId = HF_SPACE_TARGETS[params.modelId].routerFallback;
    if (fallbackRouterId && process.env.HF_TOKEN?.trim()) {
      const routerRes = await runHfRouterImage({
        modelId: fallbackRouterId,
        prompt,
        width,
        height,
        seed: baseSeed,
      });
      if (routerRes.ok && routerRes.dataUrl) {
        return {
          ok: true,
          modelUsed: fallbackRouterId,
          dataUrl: routerRes.dataUrl,
          message: routerRes.message,
        };
      }
    }

    return {
      ok: false,
      modelUsed: params.modelId,
      message: spaceRes.message,
    };
  }

  // 2. Hugging Face Router Inference API (HF_TOKEN) with seamless HF Space fallback
  if (params.modelId in HF_ROUTER_MODELS) {
    const res = await runHfRouterImage({
      modelId: params.modelId,
      prompt,
      width,
      height,
      seed: baseSeed,
    });
    if (res.ok && res.dataUrl) {
      return {
        ok: true,
        modelUsed: params.modelId,
        dataUrl: res.dataUrl,
        message: res.message,
      };
    }
    const spaceFallback = HF_ROUTER_MODELS[params.modelId].spaceFallback;
    if (spaceFallback) {
      const spaceRes = await runHfGradioSpaceImage({
        modelId: spaceFallback,
        prompt,
        aspectRatio: params.aspectRatio,
        width,
        height,
        seed: baseSeed,
      });
      if (spaceRes.ok && spaceRes.dataUrl) {
        return {
          ok: true,
          modelUsed: spaceFallback,
          dataUrl: spaceRes.dataUrl,
          message: spaceRes.message,
        };
      }
    }
    return {
      ok: false,
      modelUsed: params.modelId,
      message: res.message,
    };
  }

  // 2.5 Photorealistic Open-Source HF ZeroGPU Spaces (FLUX.1-Krea-dev, RealVisXL V5.0, Juggernaut XL v9)
  if (
    params.modelId === 'hf_space_flux_krea' ||
    params.modelId === 'hf_space_realvisxl' ||
    params.modelId === 'hf_space_juggernaut_xl'
  ) {
    const res = await runPhotorealGradioSpace({
      id: params.modelId,
      prompt,
      width,
      height,
      aspectRatio: params.aspectRatio,
      seed: baseSeed,
    });
    return {
      ok: res.ok,
      modelUsed: params.modelId,
      dataUrl: res.dataUrl,
      message: res.message,
    };
  }

  // 3. Pollinations FLUX / FLUX-Realism (free keyless, with 1 retry on transient rate-limit/timeout)
  if (params.modelId === 'pollinations_flux' || params.modelId === 'pollinations_flux_realism') {
    const polModel = params.modelId === 'pollinations_flux_realism' ? 'flux-realism' : 'flux';
    let lastStatus = 0;
    let lastErrMsg = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const attemptSeed = attempt === 0 ? baseSeed : baseSeed + 777;
      const url =
        `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
        `?model=${polModel}&width=${polWidth}&height=${polHeight}&seed=${attemptSeed}&nologo=true&enhance=true`;
      try {
        const polHeaders: Record<string, string> = { 'User-Agent': 'Mozilla/5.0' };
        if (process.env.POLLINATIONS_API_KEY?.trim()) {
          polHeaders.Authorization = `Bearer ${process.env.POLLINATIONS_API_KEY.trim()}`;
        }
        const res = await fetch(url, {
          headers: polHeaders,
          signal: AbortSignal.timeout(40000),
        });
        if (!res.ok) {
          lastStatus = res.status;
          if ((res.status === 429 || res.status === 503 || res.status === 502) && attempt === 0) {
            await new Promise((r) => setTimeout(r, 2200));
            continue;
          }
          if (res.status === 402 || res.status === 429 || res.status === 503) {
            return {
              ok: false,
              modelUsed: params.modelId,
              message: `Pollinations free FLUX is currently rate-limited (HTTP ${res.status}). Switch to a Hugging Face Space model or add HF_TOKEN.`,
            };
          }
          return {
            ok: false,
            modelUsed: params.modelId,
            message: `Pollinations returned HTTP ${res.status}. Try again or switch image model.`,
          };
        }
        const ct = res.headers.get('content-type') || 'image/jpeg';
        if (!ct.startsWith('image/')) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 1800));
            continue;
          }
          return {
            ok: false,
            modelUsed: params.modelId,
            message: 'Pollinations did not return an image. Please retry or switch model.',
          };
        }
        const buf = Buffer.from(await res.arrayBuffer());
        return {
          ok: true,
          modelUsed: params.modelId,
          dataUrl: `data:${ct.split(';')[0]};base64,${buf.toString('base64')}`,
          message: `Generated crisp ${polWidth}×${polHeight} art with FLUX.1 (Pollinations Free).`,
        };
      } catch (err) {
        lastErrMsg = err instanceof Error ? err.message : 'timeout';
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
      }
    }
    return {
      ok: false,
      modelUsed: params.modelId,
      message: `Pollinations request failed (${lastErrMsg || `HTTP ${lastStatus}`}).`,
    };
  }

  // 4. AI Horde open community GPUs (anonymous max dimension <= 576px to avoid KudosUpfront 403)
  if (params.modelId in AI_HORDE_MODELS) {
    const modelName = AI_HORDE_MODELS[params.modelId];
    const hordeKey = process.env.AI_HORDE_API_KEY?.trim() || '0000000000';
    const hasCustomKey = Boolean(process.env.AI_HORDE_API_KEY?.trim());
    const hw = hasCustomKey
      ? params.aspectRatio === '9:16'
        ? 512
        : 768
      : params.aspectRatio === '9:16'
      ? 384
      : 512;
    const hh = hasCustomKey
      ? params.aspectRatio === '9:16'
        ? 768
        : 512
      : params.aspectRatio === '9:16'
      ? 512
      : 320;
    const steps = hasCustomKey ? 20 : 12;

    try {
      const submit = await fetch('https://stablehorde.net/api/v2/generate/async', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: hordeKey,
          'Client-Agent': 'AIClipStudio:1.0:webapp',
        },
        body: JSON.stringify({
          prompt,
          params: { width: hw, height: hh, steps, cfg_scale: 7, sampler_name: 'k_euler_a', n: 1 },
          nsfw: false,
          censor_nsfw: true,
          trusted_workers: false,
          slow_workers: true,
          models: [modelName],
          r2: true,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!submit.ok) {
        const txt = await submit.text().catch(() => '');
        return {
          ok: false,
          modelUsed: params.modelId,
          message: `AI Horde rejected request (HTTP ${submit.status}): ${txt.slice(0, 120)}`,
        };
      }
      const queued = (await submit.json()) as { id?: string; message?: string };
      if (!queued.id) {
        return {
          ok: false,
          modelUsed: params.modelId,
          message: queued.message || 'AI Horde did not return a job ID.',
        };
      }

      let lastPos: number | undefined;
      let lastWait: number | undefined;
      for (let attempt = 0; attempt < 8; attempt++) {
        await new Promise((r) => setTimeout(r, 3000));
        const check = await fetch(`https://stablehorde.net/api/v2/generate/check/${queued.id}`, {
          headers: { 'Client-Agent': 'AIClipStudio:1.0:webapp' },
          signal: AbortSignal.timeout(10000),
        });
        if (!check.ok) continue;
        const st = (await check.json()) as {
          done?: boolean;
          faulted?: boolean;
          queue_position?: number;
          wait_time?: number;
        };
        lastPos = st.queue_position;
        lastWait = st.wait_time;
        if (st.faulted) {
          return {
            ok: false,
            modelUsed: params.modelId,
            message: `AI Horde worker faulted while generating with ${modelName}. Try again or switch model.`,
          };
        }
        if (st.done) {
          const statusRes = await fetch(`https://stablehorde.net/api/v2/generate/status/${queued.id}`, {
            headers: { 'Client-Agent': 'AIClipStudio:1.0:webapp' },
            signal: AbortSignal.timeout(15000),
          });
          if (!statusRes.ok) break;
          const payload = (await statusRes.json()) as {
            generations?: Array<{ img?: string; censored?: boolean }>;
          };
          const gen = payload.generations?.[0];
          if (!gen?.img) break;
          if (gen.censored) {
            return {
              ok: false,
              modelUsed: params.modelId,
              message: 'AI Horde safety filter blocked that image. Please soften the scene prompt.',
            };
          }
          if (gen.img.startsWith('http')) {
            const imgRes = await fetch(gen.img, { signal: AbortSignal.timeout(15000) });
            const ct = imgRes.headers.get('content-type') || 'image/webp';
            const buf = Buffer.from(await imgRes.arrayBuffer());
            return {
              ok: true,
              modelUsed: params.modelId,
              dataUrl: `data:${ct.split(';')[0]};base64,${buf.toString('base64')}`,
              message: `Generated with ${modelName} (AI Horde).`,
            };
          }
          return {
            ok: true,
            modelUsed: params.modelId,
            dataUrl: `data:image/webp;base64,${gen.img}`,
            message: `Generated with ${modelName} (AI Horde).`,
          };
        }
      }

      return {
        ok: false,
        queued: true,
        modelUsed: params.modelId,
        message:
          `AI Horde (${modelName}) queue is busy right now` +
          (lastPos ? ` (position #${lastPos}, est. ~${Math.max(1, Math.round((lastWait ?? 60) / 60))} min)` : '') +
          `. Try a Hugging Face model or Built-in 2D Cartoon Engine.`,
      };
    } catch (err) {
      return {
        ok: false,
        modelUsed: params.modelId,
        message: `AI Horde error: ${err instanceof Error ? err.message : 'offline'}.`,
      };
    }
  }

  // 5. Local Stable Diffusion WebUI / Automatic1111 (--api)
  if (params.modelId === 'local_sd') {
    const base = getLocalSdUrl();
    if (!base) {
      return {
        ok: false,
        modelUsed: 'local_sd',
        message: 'Set LOCAL_SD_URL (e.g. http://127.0.0.1:7860) in .env to use your local Stable Diffusion WebUI or Colab SD.',
      };
    }
    try {
      const res = await fetch(`${base}/sdapi/v1/txt2img`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          negative_prompt: 'blurry, low quality, text, watermark, deformed',
          steps: 20,
          width,
          height,
          seed: baseSeed,
        }),
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) {
        return {
          ok: false,
          modelUsed: 'local_sd',
          message: `Local SD WebUI returned HTTP ${res.status}. Make sure it is started with --api.`,
        };
      }
      const data = (await res.json()) as { images?: string[] };
      const b64 = data.images?.[0];
      if (!b64) {
        return { ok: false, modelUsed: 'local_sd', message: 'Local SD WebUI returned no image.' };
      }
      return {
        ok: true,
        modelUsed: 'local_sd',
        dataUrl: `data:image/png;base64,${b64}`,
        message: 'Generated with your Local Stable Diffusion WebUI.',
      };
    } catch (err) {
      return {
        ok: false,
        modelUsed: 'local_sd',
        message: `Cannot reach Local SD WebUI at ${base} (${err instanceof Error ? err.message : 'offline'}).`,
      };
    }
  }

  return { ok: false, modelUsed: params.modelId, message: 'Unknown image model.' };
}

export async function generateBatchSceneImages(params: {
  modelId: FreeImageModelId;
  prompts: string[];
  artStyle: string;
  aspectRatio: '9:16' | '16:9';
}): Promise<{ dataUrls: Array<string | undefined>; warnings: string[]; modelUsed: FreeImageModelId }> {
  const count = params.prompts.length;
  const dataUrls: Array<string | undefined> = Array.from({ length: count }, () => undefined);
  const warnings: string[] = [];

  if (count === 0 || params.modelId === 'builtin_canvas') {
    return { dataUrls, warnings, modelUsed: 'builtin_canvas' };
  }

  let activeModel: FreeImageModelId = params.modelId;

  // Sequential Gemini SVG generation (1 at a time prevents free-tier 503 concurrency throttling: ~2-3s/scene)
  const runGeminiBatch = async (indices: number[]) => {
    if (indices.length === 0 || !process.env.GEMINI_API_KEY?.trim()) return;
    let firstWarned = false;
    for (const origIdx of indices) {
      const item = await generateGeminiVectorSceneArt({
        prompt: params.prompts[origIdx] || '',
        artStyle: params.artStyle,
        aspectRatio: params.aspectRatio,
      });
      if (item.ok && item.dataUrl) {
        dataUrls[origIdx] = item.dataUrl;
      } else if (!firstWarned) {
        firstWarned = true;
        warnings.push(item.message);
      }
    }
  };

  if (activeModel === 'gemini_svg_art') {
    await runGeminiBatch(params.prompts.map((_, i) => i));
    return { dataUrls, warnings, modelUsed: 'gemini_svg_art' };
  }

  const firstPrompt = (params.prompts[0] || '').trim();
  if (firstPrompt.length >= 3) {
    const first = await generateFreeSceneImage({
      modelId: activeModel,
      prompt: firstPrompt,
      artStyle: params.artStyle,
      aspectRatio: params.aspectRatio,
    });
    if (first.ok && first.dataUrl) {
      dataUrls[0] = first.dataUrl;
      activeModel = first.modelUsed;
    } else {
      warnings.push(
        `${activeModel} was temporarily busy (${first.message}); trying real AI fallback.`
      );
      const fallbackTry = await generateFreeSceneImage({
        modelId: 'hf_space_flux_schnell',
        prompt: firstPrompt,
        artStyle: params.artStyle,
        aspectRatio: params.aspectRatio,
      });
      if (fallbackTry.ok && fallbackTry.dataUrl) {
        dataUrls[0] = fallbackTry.dataUrl;
        activeModel = fallbackTry.modelUsed;
      } else {
        activeModel = 'gemini_svg_art';
        await runGeminiBatch(params.prompts.map((_, i) => i));
        return { dataUrls, warnings, modelUsed: activeModel };
      }
    }
  }

  const remainingIndices = params.prompts.map((_, i) => i).slice(1);
  if (remainingIndices.length === 0) {
    return { dataUrls, warnings, modelUsed: activeModel };
  }

  if (activeModel === 'gemini_svg_art') {
    await runGeminiBatch(remainingIndices);
    return { dataUrls, warnings, modelUsed: 'gemini_svg_art' };
  }

  // For HF Router with HF_TOKEN, parallelize remaining scenes
  if (activeModel.startsWith('hf_') && process.env.HF_TOKEN?.trim()) {
    await Promise.all(
      remainingIndices.map(async (idx) => {
        const res = await generateFreeSceneImage({
          modelId: activeModel,
          prompt: params.prompts[idx] || '',
          artStyle: params.artStyle,
          aspectRatio: params.aspectRatio,
        });
        if (res.ok && res.dataUrl) {
          dataUrls[idx] = res.dataUrl;
        }
      })
    );
  } else {
    // Space requests slightly so free Pollinations FLUX does not trigger burst 402/429 limits
    for (const idx of remainingIndices) {
      const isPollinations =
        activeModel === 'pollinations_flux' || activeModel === 'pollinations_flux_realism';
      await new Promise((r) => setTimeout(r, isPollinations ? 2200 : 800));
      const res = await generateFreeSceneImage({
        modelId: activeModel,
        prompt: params.prompts[idx] || '',
        artStyle: params.artStyle,
        aspectRatio: params.aspectRatio,
      });
      if (res.ok && res.dataUrl) {
        dataUrls[idx] = res.dataUrl;
      } else if (isPollinations && !isSpaceCoolingDown('hf_space_flux_krea')) {
        const spaceFallback = await generateFreeSceneImage({
          modelId: 'hf_space_flux_krea',
          prompt: params.prompts[idx] || '',
          artStyle: params.artStyle,
          aspectRatio: params.aspectRatio,
        });
        if (spaceFallback.ok && spaceFallback.dataUrl) {
          dataUrls[idx] = spaceFallback.dataUrl;
          activeModel = spaceFallback.modelUsed;
        } else {
          markSpaceCooldown('hf_space_flux_krea', 60 * 1000);
          warnings.push(`Scene ${idx + 1}: ${res.message}`);
        }
      } else {
        warnings.push(`Scene ${idx + 1}: ${res.message}`);
      }
    }
  }

  const missingAfter = remainingIndices.filter((idx) => !dataUrls[idx]);
  if (missingAfter.length > 0) {
    await runGeminiBatch(missingAfter);
  }

  return { dataUrls, warnings, modelUsed: activeModel };
}

export async function testPollinationsConnection(): Promise<{ ok: boolean; message: string }> {
  try {
    const headers: Record<string, string> = { 'User-Agent': 'Mozilla/5.0' };
    if (process.env.POLLINATIONS_API_KEY?.trim()) {
      headers.Authorization = `Bearer ${process.env.POLLINATIONS_API_KEY.trim()}`;
    }
    const res = await fetch(
      'https://image.pollinations.ai/prompt/minimal%20studio%20camera?model=flux&width=256&height=256&nologo=true',
      { headers, signal: AbortSignal.timeout(12000) }
    );
    if (res.ok) {
      return {
        ok: true,
        message: process.env.POLLINATIONS_API_KEY?.trim()
          ? 'Connected — Pollinations AI FLUX is ready with your API key.'
          : 'Connected — Pollinations AI FLUX free endpoint is ready (no API key needed).',
      };
    }
    return {
      ok: false,
      message: `Pollinations AI responded HTTP ${res.status}. Add POLLINATIONS_API_KEY in Settings > Secrets for higher limits.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot reach Pollinations AI: ${err instanceof Error ? err.message : 'network error'}.`,
    };
  }
}
