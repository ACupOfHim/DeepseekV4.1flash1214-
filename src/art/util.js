/* Small shared maths, seeded randomness and canvas helpers. */

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : clamp((v - a) / (b - a)));
export const mapRange = (v, a, b, c, d) => lerp(c, d, invLerp(a, b, v));
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const easeOutQuart = (t) => 1 - Math.pow(1 - clamp(t), 4);
export const easeInOutCubic = (t) => {
  const u = clamp(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
export const fract = (v) => v - Math.floor(v);

/** Deterministic PRNG (mulberry32). Same seed → same world. */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(seed, salt = 0) {
  let h = (seed >>> 0) ^ 0x9e3779b9 ^ Math.imul(salt + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

export function randRange(rng, a, b) {
  return a + (b - a) * rng();
}

export function pick(rng, arr) {
  return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
}

export function formatSeed(seed) {
  return String(Math.abs(Math.floor(seed)) % 10000).padStart(4, '0');
}

export function nextSeed(prev) {
  let n = prev;
  for (let i = 0; i < 20 && n === prev; i++) {
    n = Math.floor(Math.random() * 10000);
  }
  return n;
}

/** Shortest signed angular difference, a → b, in radians. */
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** Draw a soft glow sprite centred at x,y. */
export function drawGlow(ctx, sprite, x, y, size, alpha = 1) {
  if (alpha <= 0.002) return;
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
  ctx.globalAlpha = prev;
}

/** Fade the current frame toward the backdrop, leaving luminous after-images. */
export function fadeCanvas(ctx, w, h, bg, alpha) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = `rgba(${bg[0]}, ${bg[1]}, ${bg[2]}, ${alpha})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
}

export function clearCanvas(ctx, w, h, bg) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
}

export function fillOpaque(ctx, w, h, bg) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
}

/** Read a point on a rounded-rect-ish elliptical orbit. */
export function orbitPoint(cx, cy, rx, ry, angle, tilt = 0) {
  const x = Math.cos(angle) * rx;
  const y = Math.sin(angle) * ry;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  return [cx + x * ct - y * st, cy + x * st + y * ct];
}

export function rectsOverlap(a, b, pad = 0) {
  return !(a.right + pad < b.left || a.left - pad > b.right || a.bottom + pad < b.top || a.top - pad > b.bottom);
}

/** Sensitivity helpers: pointer coordinates → normalised 0..1. */
export function normPoint(x, y, w, h) {
  return [x / Math.max(1, w), y / Math.max(1, h)];
}
