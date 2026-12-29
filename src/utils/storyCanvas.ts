import type { StoryArtStyle, StoryCharacterPose, StoryScene } from '../types';

function hexToRgb(hex: string): [number, number, number] {
  const clean = /^#?[0-9a-f]{6}$/i.test(hex) ? hex.replace('#', '') : '1E1B4B';
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

function getStylePalette(style: StoryArtStyle, primary: string, accent: string) {
  switch (style) {
    case 'anime_sunset':
      return {
        skyTop: mixHex('#1B143B', primary, 0.35),
        skyMid: mixHex('#EC4899', accent, 0.4),
        skyBot: '#FDBA74',
        outline: '#1A1026',
        silhouette: '#231632',
        silhouetteFar: '#46264E',
        glow: accent || '#F59E0B',
        comicFrame: false,
        scanlines: false,
        stars: false,
        sun: true,
      };
    case 'pixel_retro':
      return {
        skyTop: mixHex('#070B1E', primary, 0.3),
        skyMid: mixHex('#1E295E', primary, 0.55),
        skyBot: mixHex('#0EA5E9', accent, 0.5),
        outline: '#090D16',
        silhouette: '#111827',
        silhouetteFar: '#1E293B',
        glow: accent || '#22D3EE',
        comicFrame: false,
        scanlines: true,
        stars: true,
        sun: false,
      };
    case 'minimal_flat':
      return {
        skyTop: mixHex('#172554', primary, 0.55),
        skyMid: mixHex('#334155', primary, 0.3),
        skyBot: mixHex('#E2E8F0', accent, 0.45),
        outline: '#0F172A',
        silhouette: '#1E293B',
        silhouetteFar: '#475569',
        glow: accent || '#38BDF8',
        comicFrame: false,
        scanlines: false,
        stars: false,
        sun: true,
      };
    case 'mystery_dark':
      return {
        skyTop: '#05070B',
        skyMid: mixHex('#0F172A', primary, 0.35),
        skyBot: mixHex('#1E1B4B', accent, 0.25),
        outline: '#020408',
        silhouette: '#090C12',
        silhouetteFar: '#141B29',
        glow: accent || '#A855F7',
        comicFrame: true,
        scanlines: false,
        stars: true,
        sun: false,
        watercolor: false,
        rain: true,
        paperCut: false,
      };
    case 'watercolor_story':
      return {
        skyTop: mixHex('#312E81', primary, 0.28),
        skyMid: mixHex('#C084FC', accent, 0.32),
        skyBot: '#FDE68A',
        outline: '#3B2F4A',
        silhouette: '#3F2B4E',
        silhouetteFar: '#6D4F7D',
        glow: accent || '#F472B6',
        comicFrame: false,
        scanlines: false,
        stars: false,
        sun: true,
        watercolor: true,
        rain: false,
        paperCut: false,
      };
    case 'paper_cutout':
      return {
        skyTop: mixHex('#0F766E', primary, 0.35),
        skyMid: mixHex('#14B8A6', primary, 0.2),
        skyBot: '#FEF3C7',
        outline: '#134E4A',
        silhouette: '#1E293B',
        silhouetteFar: '#0F766E',
        glow: accent || '#F97316',
        comicFrame: false,
        scanlines: false,
        stars: false,
        sun: true,
        watercolor: false,
        rain: false,
        paperCut: true,
      };
    case 'cinematic_photo':
    case 'unreal_3d':
      return {
        skyTop: mixHex('#09090B', primary, 0.35),
        skyMid: mixHex('#18181B', primary, 0.45),
        skyBot: mixHex('#7C2D12', accent, 0.45),
        outline: '#09090B',
        silhouette: '#111114',
        silhouetteFar: '#27272A',
        glow: accent || '#F97316',
        comicFrame: false,
        scanlines: false,
        stars: false,
        sun: true,
        watercolor: false,
        rain: false,
        paperCut: false,
      };
    case 'comic_neon':
    default:
      return {
        skyTop: mixHex('#0B061E', primary, 0.4),
        skyMid: mixHex('#241046', primary, 0.6),
        skyBot: mixHex('#0EA5E9', accent, 0.55),
        outline: '#07040F',
        silhouette: '#120B24',
        silhouetteFar: '#27174A',
        glow: accent || '#8B5CF6',
        comicFrame: true,
        scanlines: false,
        stars: true,
        sun: false,
        watercolor: false,
        rain: false,
        paperCut: false,
      };
  }
}

function deterministicRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bgType: StoryScene['backgroundType'],
  palette: ReturnType<typeof getStylePalette>,
  sceneNum: number
) {
  const rand = deterministicRand(sceneNum * 997 + bgType.length * 37);
  const horizon = h * 0.68;

  // Atmospheric gradient sky
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(0.55, palette.skyMid);
  sky.addColorStop(1, palette.skyBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Stars
  if (palette.stars) {
    for (let i = 0; i < 65; i++) {
      const sx = rand() * w;
      const sy = rand() * horizon * 0.78;
      const sr = rand() * (w * 0.0032) + 1;
      ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.65})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Moon or Sun glow
  const orbX = w * (0.28 + (sceneNum % 3) * 0.22);
  const orbY = h * 0.24;
  const orbR = Math.min(w, h) * 0.11;
  const halo = ctx.createRadialGradient(orbX, orbY, orbR * 0.3, orbX, orbY, orbR * 2.6);
  halo.addColorStop(0, palette.sun ? 'rgba(254, 215, 170, 0.75)' : `${palette.glow}66`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR * 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.sun ? '#FEF3C7' : '#F8FAFC';
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR * 0.72, 0, Math.PI * 2);
  ctx.fill();

  // Soft atmospheric clouds
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 5; i++) {
    const cx = rand() * w;
    const cy = h * (0.14 + rand() * 0.32);
    const cw = w * (0.18 + rand() * 0.22);
    const ch = h * 0.025;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (bgType === 'city' || bgType === 'rooftop') {
    // Far skyline
    ctx.fillStyle = palette.silhouetteFar;
    let x = -10;
    while (x < w + 40) {
      const bw = w * (0.07 + rand() * 0.09);
      const bh = h * (0.16 + rand() * 0.24);
      ctx.fillRect(x, horizon - bh, bw - 4, bh + h * 0.35);
      x += bw;
    }
    // Near skyline with glowing windows
    ctx.fillStyle = palette.silhouette;
    x = -15;
    while (x < w + 40) {
      const bw = w * (0.09 + rand() * 0.11);
      const bh = h * (0.12 + rand() * 0.21);
      ctx.fillRect(x, horizon - bh + 25, bw - 8, bh + h * 0.35);
      ctx.fillStyle = `${palette.glow}B0`;
      const cols = Math.max(2, Math.floor(bw / (w * 0.026)));
      const rows = Math.max(3, Math.floor(bh / (h * 0.032)));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rand() > 0.58) {
            ctx.fillRect(
              x + w * 0.014 + c * (w * 0.024),
              horizon - bh + 45 + r * (h * 0.028),
              w * 0.011,
              h * 0.013
            );
          }
        }
      }
      ctx.fillStyle = palette.silhouette;
      x += bw;
    }
    if (bgType === 'rooftop') {
      ctx.fillStyle = '#090D16';
      ctx.fillRect(0, horizon + h * 0.04, w, h);
      ctx.fillStyle = palette.glow;
      ctx.fillRect(0, horizon + h * 0.04, w, 4);
    }
  } else if (bgType === 'forest') {
    // Distant hills
    ctx.fillStyle = palette.silhouetteFar;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, horizon - h * 0.08);
    ctx.quadraticCurveTo(w * 0.3, horizon - h * 0.18, w * 0.6, horizon - h * 0.05);
    ctx.quadraticCurveTo(w * 0.85, horizon - h * 0.14, w, horizon - h * 0.04);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // Stylized pine trees
    ctx.fillStyle = palette.silhouette;
    for (let i = 0; i < 12; i++) {
      const tx = (i / 11) * w + (rand() - 0.5) * 40;
      const th = h * (0.18 + rand() * 0.22);
      const tw = w * (0.06 + rand() * 0.04);
      ctx.beginPath();
      ctx.moveTo(tx, horizon - th);
      ctx.lineTo(tx - tw, horizon + h * 0.08);
      ctx.lineTo(tx + tw, horizon + h * 0.08);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillRect(0, horizon + h * 0.06, w, h);
  } else if (bgType === 'highway') {
    // Mountains
    ctx.fillStyle = palette.silhouetteFar;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(w * 0.22, horizon - h * 0.16);
    ctx.lineTo(w * 0.48, horizon - h * 0.06);
    ctx.lineTo(w * 0.74, horizon - h * 0.2);
    ctx.lineTo(w, horizon - h * 0.05);
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
    // Perspective neon highway
    ctx.fillStyle = '#0B0F19';
    ctx.beginPath();
    ctx.moveTo(w * 0.44, horizon);
    ctx.lineTo(w * 0.56, horizon);
    ctx.lineTo(w * 1.15, h);
    ctx.lineTo(-w * 0.15, h);
    ctx.closePath();
    ctx.fill();
    // Glowing lane stripes
    ctx.strokeStyle = palette.glow;
    ctx.lineWidth = Math.max(4, w * 0.008);
    ctx.setLineDash([h * 0.04, h * 0.03]);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, horizon + 10);
    ctx.lineTo(w * 0.5, h);
    ctx.stroke();
    ctx.setLineDash([]);
    // Side neon rails
    ctx.strokeStyle = '#FFFFFF70';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.44, horizon);
    ctx.lineTo(-w * 0.15, h);
    ctx.moveTo(w * 0.56, horizon);
    ctx.lineTo(w * 1.15, h);
    ctx.stroke();
  } else if (bgType === 'arcade') {
    // Synthwave grid floor
    ctx.fillStyle = '#090717';
    ctx.fillRect(0, horizon, w, h - horizon);
    ctx.strokeStyle = `${palette.glow}80`;
    ctx.lineWidth = 2;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + i * (w * 0.03), horizon);
      ctx.lineTo(w * 0.5 + i * (w * 0.18), h);
      ctx.stroke();
    }
    for (let r = 0; r < 10; r++) {
      const y = horizon + Math.pow(r / 9, 1.8) * (h - horizon);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Arcade cabinet silhouettes
    ctx.fillStyle = palette.silhouette;
    for (const cx of [w * 0.06, w * 0.8]) {
      ctx.fillRect(cx, horizon - h * 0.22, w * 0.14, h * 0.25);
      ctx.fillStyle = `${palette.glow}CC`;
      ctx.fillRect(cx + w * 0.02, horizon - h * 0.18, w * 0.1, h * 0.07);
      ctx.fillStyle = palette.silhouette;
    }
  } else {
    // Cozy gaming room
    ctx.fillStyle = palette.silhouetteFar;
    ctx.fillRect(0, 0, w, h);
    // Window frame glowing sky
    ctx.fillStyle = palette.skyBot;
    ctx.fillRect(w * 0.56, h * 0.14, w * 0.34, h * 0.3);
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = 8;
    ctx.strokeRect(w * 0.56, h * 0.14, w * 0.34, h * 0.3);
    // Desk & monitor silhouette
    ctx.fillStyle = palette.silhouette;
    ctx.fillRect(0, horizon + h * 0.02, w, h);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(w * 0.1, horizon - h * 0.12, w * 0.32, h * 0.14);
    ctx.fillStyle = `${palette.glow}CC`;
    ctx.fillRect(w * 0.12, horizon - h * 0.1, w * 0.28, h * 0.1);
  }

  // Ground shading overlay
  const floorGrad = ctx.createLinearGradient(0, horizon, 0, h);
  floorGrad.addColorStop(0, 'rgba(0,0,0,0)');
  floorGrad.addColorStop(1, 'rgba(5,6,12,0.86)');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, horizon, w, h - horizon);
}

function drawCharacter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pose: StoryCharacterPose,
  accent: string,
  outline: string
) {
  const s = Math.min(w, h) * 0.00255;
  const cx = w * 0.5;
  const groundY = h * 0.725;

  ctx.save();
  ctx.translate(cx, groundY);
  if (pose === 'sneaking') ctx.translate(0, 16 * s);
  if (pose === 'running') ctx.rotate(-0.07);
  if (pose === 'celebrating') ctx.translate(0, -14 * s);

  // Soft ground shadow + dramatic neon rim aura
  ctx.fillStyle = 'rgba(0,0,0,0.52)';
  ctx.beginPath();
  ctx.ellipse(0, 8 * s, 64 * s, 14 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  const glow = ctx.createRadialGradient(0, -135 * s, 14 * s, 0, -135 * s, 165 * s);
  glow.addColorStop(0, `${accent}66`);
  glow.addColorStop(0.55, `${accent}1A`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -135 * s, 165 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Styled tapered pants & sneakers helper
  const drawLeg = (x1: number, y1: number, x2: number, y2: number, shoeFlip = 1) => {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 27 * s;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 20 * s;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Sneaker
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.roundRect(x2 - 12 * s, y2 - 5 * s, 28 * s * shoeFlip, 14 * s, 6 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(x2 - 10 * s, y2 + 5 * s, 24 * s, 3.5 * s);
  };

  if (pose === 'running') {
    drawLeg(-14 * s, -72 * s, -54 * s, -10 * s, -1);
    drawLeg(14 * s, -72 * s, 50 * s, -20 * s, 1);
  } else if (pose === 'sneaking') {
    drawLeg(-16 * s, -68 * s, -32 * s, -6 * s, -1);
    drawLeg(16 * s, -68 * s, 36 * s, -6 * s, 1);
  } else {
    drawLeg(-18 * s, -74 * s, -24 * s, -6 * s, -1);
    drawLeg(18 * s, -74 * s, 24 * s, -6 * s, 1);
  }

  // Hood draped behind shoulders
  ctx.fillStyle = '#151B2E';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 5 * s;
  ctx.beginPath();
  ctx.ellipse(0, -158 * s, 44 * s, 20 * s, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Contoured jacket / hoodie torso with lapels & cel-shading
  const torsoGrad = ctx.createLinearGradient(-46 * s, -162 * s, 46 * s, -64 * s);
  torsoGrad.addColorStop(0, '#2B3654');
  torsoGrad.addColorStop(0.6, '#1B2236');
  torsoGrad.addColorStop(1, '#111625');
  ctx.fillStyle = torsoGrad;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 5.5 * s;
  ctx.beginPath();
  ctx.moveTo(-42 * s, -156 * s);
  ctx.quadraticCurveTo(0, -166 * s, 42 * s, -156 * s);
  ctx.lineTo(36 * s, -66 * s);
  ctx.quadraticCurveTo(0, -60 * s, -36 * s, -66 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner shirt + glowing zipper accent + pocket fold lines
  ctx.fillStyle = '#0B0F1A';
  ctx.beginPath();
  ctx.moveTo(-14 * s, -156 * s);
  ctx.lineTo(14 * s, -156 * s);
  ctx.lineTo(9 * s, -110 * s);
  ctx.lineTo(-9 * s, -110 * s);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.moveTo(0, -154 * s);
  ctx.lineTo(0, -67 * s);
  ctx.stroke();

  // Rim highlight along left shoulder
  ctx.strokeStyle = `${accent}AA`;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(-40 * s, -150 * s);
  ctx.lineTo(-35 * s, -84 * s);
  ctx.stroke();

  // Layered arms + hands
  const drawArm = (x1: number, y1: number, mx: number, my: number, x2: number, y2: number) => {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 22 * s;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();

    ctx.strokeStyle = '#252F4B';
    ctx.lineWidth = 15.5 * s;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();

    // Hand
    ctx.fillStyle = '#F5C4A1';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.arc(x2, y2, 9 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };

  if (pose === 'celebrating') {
    drawArm(-38 * s, -142 * s, -62 * s, -178 * s, -72 * s, -214 * s);
    drawArm(38 * s, -142 * s, 62 * s, -178 * s, 72 * s, -214 * s);
  } else if (pose === 'surprised') {
    drawArm(-38 * s, -142 * s, -68 * s, -152 * s, -76 * s, -174 * s);
    drawArm(38 * s, -142 * s, 68 * s, -152 * s, 76 * s, -174 * s);
  } else if (pose === 'running') {
    drawArm(-38 * s, -140 * s, -62 * s, -120 * s, -72 * s, -102 * s);
    drawArm(38 * s, -140 * s, 60 * s, -148 * s, 76 * s, -158 * s);
  } else if (pose === 'talking') {
    drawArm(-38 * s, -140 * s, -54 * s, -110 * s, -48 * s, -84 * s);
    drawArm(38 * s, -140 * s, 66 * s, -138 * s, 76 * s, -120 * s);
  } else {
    drawArm(-38 * s, -140 * s, -54 * s, -112 * s, -50 * s, -82 * s);
    drawArm(38 * s, -140 * s, 54 * s, -112 * s, 50 * s, -82 * s);
  }

  // Neck + chin shadow
  ctx.fillStyle = '#E5AF8B';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4.5 * s;
  ctx.beginPath();
  ctx.roundRect(-11 * s, -168 * s, 22 * s, 22 * s, 6 * s);
  ctx.fill();
  ctx.stroke();

  // Back hair silhouette behind head
  ctx.fillStyle = '#0D1323';
  ctx.beginPath();
  ctx.arc(0, -206 * s, 50 * s, Math.PI * 0.85, Math.PI * 2.15);
  ctx.fill();

  // Sculpted anime/comic jawline face
  const skinGrad = ctx.createLinearGradient(0, -242 * s, 0, -158 * s);
  skinGrad.addColorStop(0, '#FAD4B8');
  skinGrad.addColorStop(1, '#EEC09D');
  ctx.fillStyle = skinGrad;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 5.5 * s;
  ctx.beginPath();
  ctx.moveTo(-40 * s, -206 * s);
  ctx.quadraticCurveTo(-42 * s, -246 * s, 0, -246 * s);
  ctx.quadraticCurveTo(42 * s, -246 * s, 40 * s, -206 * s);
  ctx.quadraticCurveTo(36 * s, -172 * s, 0, -160 * s);
  ctx.quadraticCurveTo(-36 * s, -172 * s, -40 * s, -206 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Layered spiky anime hair bangs + sheen highlight
  ctx.fillStyle = '#0F172A';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4.5 * s;
  ctx.beginPath();
  ctx.moveTo(-44 * s, -198 * s);
  ctx.quadraticCurveTo(-46 * s, -252 * s, 0, -254 * s);
  ctx.quadraticCurveTo(46 * s, -252 * s, 44 * s, -198 * s);
  ctx.lineTo(30 * s, -214 * s);
  ctx.lineTo(18 * s, -196 * s);
  ctx.lineTo(5 * s, -218 * s);
  ctx.lineTo(-10 * s, -195 * s);
  ctx.lineTo(-24 * s, -214 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.arc(0, -228 * s, 26 * s, Math.PI * 1.15, Math.PI * 1.75);
  ctx.stroke();

  // Neon gaming headset band + glowing earcups
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 10 * s;
  ctx.beginPath();
  ctx.arc(0, -204 * s, 48 * s, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4.5 * s;
  ctx.beginPath();
  ctx.arc(0, -204 * s, 48 * s, Math.PI * 1.14, Math.PI * 1.86);
  ctx.stroke();

  for (const side of [-1, 1]) {
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.roundRect(side * 42 * s - 8 * s, -214 * s, 16 * s, 28 * s, 7 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(side * 42 * s - 2 * s, -208 * s, 4 * s, 16 * s);
  }

  // Expressive eyebrows
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 4.2 * s;
  ctx.beginPath();
  if (pose === 'surprised') {
    ctx.moveTo(-24 * s, -210 * s);
    ctx.quadraticCurveTo(-15 * s, -218 * s, -6 * s, -210 * s);
    ctx.moveTo(6 * s, -210 * s);
    ctx.quadraticCurveTo(15 * s, -218 * s, 24 * s, -210 * s);
  } else {
    ctx.moveTo(-24 * s, -208 * s);
    ctx.lineTo(-6 * s, -204 * s);
    ctx.moveTo(24 * s, -208 * s);
    ctx.lineTo(6 * s, -204 * s);
  }
  ctx.stroke();

  // Anime eyes with iris & dual specular catchlights
  const eyeH = pose === 'surprised' ? 10 * s : 8 * s;
  for (const ex of [-15 * s, 15 * s]) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(ex, -196 * s, 8.5 * s, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.ellipse(ex, -196 * s, 5.8 * s, eyeH * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(ex, -194 * s, 2.8 * s, 0, Math.PI);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex - 2.2 * s, -198.5 * s, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle nose & mouth expression
  ctx.strokeStyle = '#B87C58';
  ctx.lineWidth = 2.6 * s;
  ctx.beginPath();
  ctx.moveTo(-1.5 * s, -187 * s);
  ctx.lineTo(1.5 * s, -184 * s);
  ctx.stroke();

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 3.8 * s;
  ctx.beginPath();
  if (pose === 'surprised') {
    ctx.fillStyle = '#7F1D1D';
    ctx.ellipse(0, -173 * s, 9 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pose === 'celebrating' || pose === 'talking') {
    ctx.fillStyle = '#FFFFFF';
    ctx.arc(0, -176 * s, 12.5 * s, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (pose === 'sneaking') {
    ctx.moveTo(-11 * s, -173 * s);
    ctx.lineTo(11 * s, -176 * s);
    ctx.stroke();
  } else {
    ctx.arc(0, -178 * s, 10 * s, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  // Dynamic action lines
  if (pose === 'surprised' || pose === 'celebrating') {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4.2 * s;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 76 * s, -200 * s + Math.sin(ang) * 76 * s);
      ctx.lineTo(Math.cos(ang) * 102 * s, -200 * s + Math.sin(ang) * 102 * s);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function drawSceneProps(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  accent: string,
  sceneNum: number
) {
  const lower = text.toLowerCase();
  const rand = deterministicRand(sceneNum * 419 + lower.length);

  // Volumetric light shafts from upper corner
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 3; i++) {
    const startX = w * (0.12 + i * 0.28);
    const beamGrad = ctx.createLinearGradient(startX, 0, startX + w * 0.18, h * 0.72);
    beamGrad.addColorStop(0, `${accent}26`);
    beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX + w * 0.08, 0);
    ctx.lineTo(startX + w * 0.28, h * 0.72);
    ctx.lineTo(startX + w * 0.05, h * 0.72);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Floating atmospheric bokeh light particles
  for (let i = 0; i < 18; i++) {
    const bx = rand() * w;
    const by = h * (0.15 + rand() * 0.62);
    const br = Math.min(w, h) * (0.008 + rand() * 0.022);
    const bg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    bg.addColorStop(0, i % 3 === 0 ? 'rgba(255,255,255,0.28)' : `${accent}44`);
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Contextual silhouette / glowing prop based on story text
  const s = Math.min(w, h) * 0.0022;
  if (/(car|gta|heist|chase|highway|drive|truck|bike|race|speed|gadi)/.test(lower)) {
    // Sleek glowing sports car headlights in mid-ground
    const cy = h * 0.69;
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.roundRect(w * 0.14, cy - 22 * s, w * 0.26, 36 * s, 10 * s);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.ellipse(w * 0.36, cy - 4 * s, 10 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    const beam = ctx.createLinearGradient(w * 0.36, cy, w * 0.65, cy + 40 * s);
    beam.addColorStop(0, 'rgba(254, 240, 138, 0.38)');
    beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(w * 0.36, cy - 8 * s);
    ctx.lineTo(w * 0.68, cy + 28 * s);
    ctx.lineTo(w * 0.68, cy - 32 * s);
    ctx.closePath();
    ctx.fill();
  } else if (/(trophy|win|victory|crown|champion|boss|score|record|level)/.test(lower)) {
    // Glowing floating crown / trophy icon behind hero
    const tx = w * 0.78;
    const ty = h * 0.36;
    const glow = ctx.createRadialGradient(tx, ty, 6 * s, tx, ty, 70 * s);
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(tx, ty, 70 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(tx - 28 * s, ty + 16 * s);
    ctx.lineTo(tx - 34 * s, ty - 18 * s);
    ctx.lineTo(tx - 12 * s, ty - 2 * s);
    ctx.lineTo(tx, ty - 26 * s);
    ctx.lineTo(tx + 12 * s, ty - 2 * s);
    ctx.lineTo(tx + 34 * s, ty - 18 * s);
    ctx.lineTo(tx + 28 * s, ty + 16 * s);
    ctx.closePath();
    ctx.fill();
  } else if (/(fire|explosion|boom|crash|takra|blast|burn)/.test(lower)) {
    // Stylized layered energy burst
    const fx = w * 0.24;
    const fy = h * 0.58;
    for (const [r, col] of [
      [88, 'rgba(239, 68, 68, 0.45)'],
      [58, 'rgba(249, 115, 22, 0.65)'],
      [32, 'rgba(254, 240, 138, 0.85)'],
    ] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(fx, fy, r * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (/(money|cash|gold|coin|bank|rob|rich|rupee|treasure)/.test(lower)) {
    // Floating shimmering gold coins
    for (let i = 0; i < 6; i++) {
      const gx = w * (0.14 + (i % 3) * 0.34) + (rand() - 0.5) * 40;
      const gy = h * (0.28 + Math.floor(i / 3) * 0.16) + (rand() - 0.5) * 30;
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(gx, gy, 14 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF9C3';
      ctx.lineWidth = 2.5 * s;
      ctx.stroke();
    }
  } else if (/(portal|secret|token|magic|glow|curse|mystery|ghost|spirit|shadow)/.test(lower)) {
    // Ethereal glowing ring portal
    const px = w * 0.5;
    const py = h * 0.44;
    const pg = ctx.createRadialGradient(px, py, 30 * s, px, py, 165 * s);
    pg.addColorStop(0, 'rgba(0,0,0,0)');
    pg.addColorStop(0.65, `${accent}66`);
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, 165 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${accent}CC`;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.arc(px, py, 118 * s, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export function drawStoryScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: StoryScene,
  style: StoryArtStyle,
  customImg?: HTMLImageElement | null
): void {
  const palette = getStylePalette(style, scene.primaryColor, scene.accentColor);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (customImg) {
    // Preserve full sharpness & color fidelity of real AI / uploaded artwork!
    const imgRatio = customImg.width / Math.max(1, customImg.height);
    const canvasRatio = width / Math.max(1, height);
    let drawW = width;
    let drawH = height;
    let ox = 0;
    let oy = 0;
    if (imgRatio > canvasRatio) {
      drawW = height * imgRatio;
      ox = (width - drawW) / 2;
    } else {
      drawH = width / imgRatio;
      oy = (height - drawH) / 2;
    }
    ctx.drawImage(customImg, ox, oy, drawW, drawH);

    // Subtle bottom contrast scrim strictly behind the caption area
    const dim = ctx.createLinearGradient(0, height * 0.68, 0, height);
    dim.addColorStop(0, 'rgba(0,0,0,0)');
    dim.addColorStop(1, 'rgba(4,6,12,0.78)');
    ctx.fillStyle = dim;
    ctx.fillRect(0, height * 0.68, width, height * 0.32);
  } else {
    drawBackground(ctx, width, height, scene.backgroundType, palette, scene.sceneNumber);
    drawSceneProps(
      ctx,
      width,
      height,
      `${scene.visualDescription || ''} ${scene.caption || ''} ${scene.narration || ''}`,
      palette.glow,
      scene.sceneNumber
    );
    drawCharacter(ctx, width, height, scene.characterPose, palette.glow, palette.outline);

    // Retro scanlines if pixel_retro
    if (palette.scanlines) {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let y = 0; y < height; y += 6) {
        ctx.fillRect(0, y, width, 2);
      }
    }

    // Soft watercolor washes & organic blooms
    if ('watercolor' in palette && palette.watercolor) {
      const r = deterministicRand(scene.sceneNumber * 123);
      for (let i = 0; i < 6; i++) {
        const bx = r() * width;
        const by = r() * height * 0.8;
        const br = Math.min(width, height) * (0.2 + r() * 0.25);
        const wg = ctx.createRadialGradient(bx, by, br * 0.1, bx, by, br);
        wg.addColorStop(0, i % 2 === 0 ? 'rgba(253, 230, 138, 0.16)' : `${palette.glow}26`);
        wg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle paper cutout grain flecks
    if ('paperCut' in palette && palette.paperCut) {
      const r = deterministicRand(scene.sceneNumber * 311);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let i = 0; i < 200; i++) {
        ctx.fillRect(r() * width, r() * height, 2, 2);
      }
    }

    // Atmospheric diagonal rain streaks for mystery_dark
    if ('rain' in palette && palette.rain) {
      const r = deterministicRand(scene.sceneNumber * 577);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.2)';
      ctx.lineWidth = Math.max(1, width * 0.002);
      for (let i = 0; i < 70; i++) {
        const rx = r() * width;
        const ry = r() * height;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - width * 0.024, ry + height * 0.052);
        ctx.stroke();
      }
    }

    // Light cinematic vignette for procedural 2D scenes only
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.4,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.82
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Subtle clean panel border for comic style only
    if (palette.comicFrame) {
      const pad = Math.round(Math.min(width, height) * 0.022);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = Math.max(2, Math.round(pad * 0.12));
      ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
    }
  }

  // Clean, high-contrast bottom caption plate (compact so artwork shines)
  const captionText = (scene.caption || scene.narration || '').trim();
  if (captionText) {
    const capFont = Math.max(22, Math.round(Math.min(width, height) * 0.039));
    ctx.font = `700 ${capFont}px "Plus Jakarta Sans", "Space Grotesk", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const maxTextW = width * 0.82;
    const lines = wrapLines(ctx, captionText, maxTextW);
    const lineH = capFont * 1.26;
    const boxH = lines.length * lineH + capFont * 0.72;
    const boxY = height - boxH - height * 0.075;
    const boxX = width * 0.07;
    const boxW = width * 0.86;

    ctx.fillStyle = customImg ? 'rgba(6, 8, 14, 0.72)' : 'rgba(8, 9, 13, 0.78)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(capFont * 0.38));
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = Math.max(1.5, Math.round(capFont * 0.04));
    ctx.stroke();

    lines.forEach((line, idx) => {
      const ly = boxY + capFont * 1.15 + idx * lineH;
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillText(line, width / 2 + 1.5, ly + 1.5);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(line, width / 2, ly);
    });
    ctx.textAlign = 'left';
  }
}

export async function renderStorySceneToDataUrl(
  scene: StoryScene,
  style: StoryArtStyle,
  aspectRatio: '9:16' | '16:9'
): Promise<string> {
  const width = aspectRatio === '9:16' ? 1080 : 1280;
  const height = aspectRatio === '9:16' ? 1920 : 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  let img: HTMLImageElement | null = null;
  if (scene.customImageDataUrl) {
    img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = scene.customImageDataUrl!;
    });
  }

  drawStoryScene(ctx, width, height, scene, style, img);
  return canvas.toDataURL('image/png');
}

export async function renderCustomImageWithCaption(
  imageUrl: string,
  caption: string,
  aspectRatio: '9:16' | '16:9',
  fitMode: 'cover' | 'contain'
): Promise<Blob> {
  const width = aspectRatio === '9:16' ? 1080 : 1280;
  const height = aspectRatio === '9:16' ? 1920 : 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas context.');

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load uploaded image.'));
    el.src = imageUrl;
  });

  if (fitMode === 'contain') {
    // Soft blurred backdrop so no black bars appear on mismatched ratios
    ctx.save();
    ctx.filter = 'blur(28px) brightness(0.45)';
    const bgScale = Math.max(width / Math.max(1, img.width), height / Math.max(1, img.height)) * 1.1;
    const bgW = img.width * bgScale;
    const bgH = img.height * bgScale;
    ctx.drawImage(img, (width - bgW) / 2, (height - bgH) / 2, bgW, bgH);
    ctx.restore();

    const fgScale = Math.min(width / Math.max(1, img.width), height / Math.max(1, img.height));
    const fgW = img.width * fgScale;
    const fgH = img.height * fgScale;
    ctx.drawImage(img, (width - fgW) / 2, (height - fgH) / 2, fgW, fgH);
  } else {
    const scale = Math.max(width / Math.max(1, img.width), height / Math.max(1, img.height));
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.drawImage(img, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
  }

  const trimmed = caption.trim();
  if (trimmed) {
    const capFont = Math.max(24, Math.round(Math.min(width, height) * 0.042));
    ctx.font = `800 ${capFont}px "Space Grotesk", Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const lines = wrapLines(ctx, trimmed, width * 0.82);
    const lineH = capFont * 1.28;
    const boxH = lines.length * lineH + capFont * 0.85;
    const boxY = height - boxH - height * 0.085;
    const boxX = width * 0.06;
    const boxW = width * 0.88;

    ctx.fillStyle = 'rgba(8, 9, 13, 0.78)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(capFont * 0.45));
    ctx.fill();
    ctx.strokeStyle = 'rgba(139, 92, 246, 0.72)';
    ctx.lineWidth = Math.max(2, Math.round(capFont * 0.06));
    ctx.stroke();

    lines.forEach((line, idx) => {
      const ly = boxY + capFont * 1.22 + idx * lineH;
      ctx.fillStyle = '#000000';
      ctx.fillText(line, width / 2 + 2, ly + 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(line, width / 2, ly);
    });
    ctx.textAlign = 'left';
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode captioned image.'))),
      'image/png'
    );
  });
}

