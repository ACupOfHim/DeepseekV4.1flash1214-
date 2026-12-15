/* LUMEN° — colour systems
 * Five hand-tuned spectra. Each palette carries a dark backdrop, five or six
 * light stops and a glow colour, so every generative form keeps its own mood.
 */

export const PALETTE_ORDER = ['dusk', 'aurora', 'abyss', 'blush', 'silver'];

export const PALETTES = {
  dusk: {
    id: 'dusk',
    name: '钠灯',
    en: 'SODIUM',
    note: '街灯熄灭前，最后一点暖',
    colors: ['#fff7e4', '#ffd88f', '#ffa263', '#ff6d83', '#c178ff', '#5ed9ff'],
    bg: [10, 8, 7],
    glow: '#ffb46b',
    soundRoot: 146.83,
  },
  aurora: {
    id: 'aurora',
    name: '磷光',
    en: 'PHOSPHOR',
    note: '暗处自己发光的颜色',
    colors: ['#f2fff9', '#b9ffe8', '#70f3cf', '#47d7ff', '#7e9dff', '#c9a0ff'],
    bg: [6, 9, 8],
    glow: '#58ecd0',
    soundRoot: 164.81,
  },
  abyss: {
    id: 'abyss',
    name: '蓝晒',
    en: 'CYANOTYPE',
    note: '阳光写给纸的蓝色情书',
    colors: ['#f0fdff', '#a6f1ff', '#52bdff', '#3e7dff', '#6f60ff', '#b592ff'],
    bg: [6, 8, 12],
    glow: '#4a93ff',
    soundRoot: 123.47,
  },
  blush: {
    id: 'blush',
    name: '赤灯',
    en: 'SAFELIGHT',
    note: '暗房里，唯一被允许的红',
    colors: ['#fff8f2', '#ffe2d5', '#ffc2cd', '#ffa0bf', '#d8a9ff', '#9fb9ff'],
    bg: [11, 7, 8],
    glow: '#ffa8c0',
    soundRoot: 174.61,
  },
  silver: {
    id: 'silver',
    name: '银盐',
    en: 'SILVER',
    note: '黑与白之间，还有一千种灰',
    colors: ['#ffffff', '#f1f4f7', '#c9d4df', '#98adbf', '#d9caba', '#8797a7'],
    bg: [9, 9, 8],
    glow: '#d5d0c4',
    soundRoot: 130.81,
  },
};

const LUT_SIZE = 160;

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function buildLut(colors) {
  const stops = colors.map(hexToRgb);
  const lut = new Float32Array(LUT_SIZE * 3);
  for (let i = 0; i < LUT_SIZE; i++) {
    const t = i / (LUT_SIZE - 1);
    const pos = t * (stops.length - 1);
    const a = Math.floor(pos);
    const b = Math.min(a + 1, stops.length - 1);
    const f = pos - a;
    // Smoothstep between stops keeps the warm mids from banding.
    const s = f * f * (3 - 2 * f);
    for (let c = 0; c < 3; c++) {
      lut[i * 3 + c] = stops[a][c] + (stops[b][c] - stops[a][c]) * s;
    }
  }
  return lut;
}

/**
 * Build a runtime palette with fast lookups and cached luminous sprites.
 * `sprite(t, size)` returns a soft radial glow tinted at palette position t.
 */
export function createPalette(id = 'dusk') {
  const def = PALETTES[id] || PALETTES.dusk;
  const lut = buildLut(def.colors);
  const sprites = new Map();

  const rgb = (t) => {
    const u = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0)) * (LUT_SIZE - 1);
    const i = Math.floor(u);
    const j = Math.min(i + 1, LUT_SIZE - 1);
    const f = u - i;
    return [
      lut[i * 3] + (lut[j * 3] - lut[i * 3]) * f,
      lut[i * 3 + 1] + (lut[j * 3 + 1] - lut[i * 3 + 1]) * f,
      lut[i * 3 + 2] + (lut[j * 3 + 2] - lut[i * 3 + 2]) * f,
    ];
  };

  const rgba = (t, alpha = 1) => {
    const [r, g, b] = rgb(t);
    return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
  };

  const bgCss = (alpha = 1) => `rgba(${def.bg[0]}, ${def.bg[1]}, ${def.bg[2]}, ${alpha})`;

  const sprite = (t, size = 96) => {
    const key = `${Math.round(t * 24)}:${size}`;
    if (sprites.has(key)) return sprites.get(key);
    const [r, g, b] = rgb(t);
    const s = Math.max(16, Math.ceil(size));
    const cv = document.createElement('canvas');
    cv.width = s;
    cv.height = s;
    const c = cv.getContext('2d');
    const half = s / 2;
    const grad = c.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,0.96)');
    grad.addColorStop(0.09, `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.94)`);
    grad.addColorStop(0.28, `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.42)`);
    grad.addColorStop(0.6, `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.1)`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, s, s);
    sprites.set(key, cv);
    return cv;
  };

  const soft = (t, size = 256) => {
    const key = `s:${Math.round(t * 24)}:${size}`;
    if (sprites.has(key)) return sprites.get(key);
    const [r, g, b] = rgb(t);
    const s = Math.max(32, Math.ceil(size));
    const cv = document.createElement('canvas');
    cv.width = s;
    cv.height = s;
    const c = cv.getContext('2d');
    const half = s / 2;
    const grad = c.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.55)`);
    grad.addColorStop(0.38, `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.2)`);
    grad.addColorStop(0.72, `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.04)`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, s, s);
    sprites.set(key, cv);
    return cv;
  };

  return { ...def, lut, rgb, rgba, bgCss, sprite, soft };
}

export function paletteSwatchCss(id) {
  const p = PALETTES[id] || PALETTES.dusk;
  return `linear-gradient(135deg, ${p.colors[1]} 0%, ${p.colors[3]} 48%, ${p.colors[5] || p.colors[4]} 100%)`;
}
