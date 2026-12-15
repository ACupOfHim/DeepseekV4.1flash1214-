/* 2× darkroom print export.
 *
 * The current seed is re-rendered at print resolution on an offscreen canvas,
 * then mounted on warm cotton paper with crop marks, a numbered edition line and
 * the full exposure recipe. Nothing is a screenshot of the UI — the artwork is
 * developed again, from the same seed, at 2608 × 1630.
 */

import { createEngine, createPalette } from './art/index.js';
import { MODES, FORMS_COPY } from './content.js';
import { formatSeed } from './art/util.js';
import { PALETTES } from './art/palette.js';

const PRINT_W = 2800;
const PRINT_H = 2000;
const MARGIN = 96;
const ART_W = PRINT_W - MARGIN * 2;
const ART_H = 1630;
const PAPER = '#ede6d6';
const INK = '#0b0908';
const VERMILION = '#ff4a1c';

function rgbaInk(a) {
  return `rgba(11, 9, 8, ${a})`;
}

function makeGrainPattern(ctx, seed = 7) {
  const size = 256;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext('2d');
  const img = tctx.createImageData(size, size);
  let s = seed >>> 0;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < size * size; i++) {
    const v = Math.floor(rand() * 255);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = Math.floor(rand() * 26);
  }
  tctx.putImageData(img, 0, 0);
  return ctx.createPattern(tile, 'repeat');
}

function cropMarks(ctx, x, y, w, h) {
  const len = 22;
  const gap = 9;
  ctx.save();
  ctx.strokeStyle = rgbaInk(0.5);
  ctx.lineWidth = 1.4;
  const corners = [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x, y + h, -1, 1],
    [x + w, y + h, 1, 1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * gap, cy);
    ctx.lineTo(cx + sx * (gap + len), cy);
    ctx.moveTo(cx, cy + sy * gap);
    ctx.lineTo(cx, cy + sy * (gap + len));
    ctx.stroke();
  }
  ctx.restore();
}

function todayStamp() {
  try {
    const parts = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}.${map.month}.${map.day}`;
  } catch {
    return new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  }
}

export async function renderPrint({ mode, paletteId, seed, params }) {
  // `document.fonts.ready` only waits for faces already in use in the DOM.
  // The print uses a couple of faces that the page itself never renders (e.g.
  // JetBrains Mono 500), so request them explicitly before setting canvas type.
  const faces = [
    '500 68px "Noto Serif SC"',
    '400 28px "Noto Serif SC"',
    '400 19px "Noto Serif SC"',
    'italic 400 68px "Instrument Serif"',
    '400 23px "Noto Sans SC"',
    '500 17px "JetBrains Mono"',
    '500 16px "JetBrains Mono"',
    '500 14px "JetBrains Mono"',
  ];
  try {
    await Promise.all(faces.map((f) => document.fonts.load(f).catch(() => null)));
    await document.fonts.ready;
  } catch {
    /* fall back to system faces */
  }
  const modeInfo = MODES[mode] || MODES.silk;
  const formInfo = FORMS_COPY[mode] || FORMS_COPY.silk;
  const palette = PALETTES[paletteId] || PALETTES.dusk;
  const seedStr = formatSeed(seed);

  // ── 1. Re-develop the artwork at print resolution ─────────────────────────
  const art = document.createElement('canvas');
  art.width = ART_W;
  art.height = ART_H;
  const actx = art.getContext('2d', { alpha: false });
  const runtime = createPalette(paletteId);
  const engine = createEngine(mode, actx, {
    width: ART_W,
    height: ART_H,
    seed,
    palette: runtime,
    params: { ...params },
    compact: false,
    printMode: true,
  });
  // Let the exposure settle — trails, orbit trails and ghosted facets need a
  // few dozen frames to reach their steady state.
  const settle = mode === 'ripple' ? 20 : mode === 'silk' ? 24 : mode === 'orbit' ? 30 : 18;
  for (let i = 0; i < settle; i++) engine.update(1 / 60);

  // ── 2. Mount it on paper ──────────────────────────────────────────────────
  const print = document.createElement('canvas');
  print.width = PRINT_W;
  print.height = PRINT_H;
  const p = print.getContext('2d');
  p.fillStyle = PAPER;
  p.fillRect(0, 0, PRINT_W, PRINT_H);

  // Cotton-paper grain.
  try {
    const grain = makeGrainPattern(p, seed + 11);
    p.save();
    p.globalAlpha = 0.62;
    p.fillStyle = grain;
    p.fillRect(0, 0, PRINT_W, PRINT_H);
    p.restore();
  } catch {
    /* texture is optional */
  }

  // Tiny header in the top margin.
  p.textBaseline = 'alphabetic';
  p.fillStyle = rgbaInk(0.72);
  p.font = '500 17px "JetBrains Mono", "Noto Sans SC", "Consolas", monospace';
  p.textAlign = 'left';
  p.fillText('LUMEN° / 光学暗房', MARGIN, 64);
  p.textAlign = 'right';
  p.fillText(`2× PRINT — ${todayStamp()}`, PRINT_W - MARGIN, 64);

  // Artwork with a hairline keyline.
  p.drawImage(art, MARGIN, MARGIN, ART_W, ART_H);
  // Lift the exposure a touch toward the steady-state live canvas (the live
  // stage accumulates trails while the print settles from the same seed).
  p.save();
  p.globalCompositeOperation = 'lighter';
  p.globalAlpha = 0.12;
  p.drawImage(art, MARGIN, MARGIN, ART_W, ART_H);
  p.restore();
  p.strokeStyle = rgbaInk(0.38);
  p.lineWidth = 1.5;
  p.strokeRect(MARGIN + 0.75, MARGIN + 0.75, ART_W - 1.5, ART_H - 1.5);
  cropMarks(p, MARGIN, MARGIN, ART_W, ART_H);

  // A whisper of grain over the image too, so it sits in the paper.
  try {
    const grain = makeGrainPattern(p, seed + 23);
    p.save();
    p.globalAlpha = 0.22;
    p.fillStyle = grain;
    p.fillRect(MARGIN, MARGIN, ART_W, ART_H);
    p.restore();
  } catch {
    /* noop */
  }

  // Caption plate.
  const capTop = MARGIN + ART_H; // 1726
  p.strokeStyle = rgbaInk(0.34);
  p.lineWidth = 1.4;
  p.beginPath();
  p.moveTo(MARGIN, capTop + 22);
  p.lineTo(PRINT_W - MARGIN, capTop + 22);
  p.stroke();

  // Edition marker.
  p.fillStyle = VERMILION;
  p.fillRect(MARGIN, capTop + 36, 13, 13);
  p.fillStyle = rgbaInk(0.66);
  p.font = '500 16px "JetBrains Mono", "Consolas", monospace';
  p.textAlign = 'left';
  p.fillText(`EDITION ${seedStr} / 2×`, MARGIN + 28, capTop + 50);

  // Title row.
  p.fillStyle = INK;
  p.font = '500 68px "Noto Serif SC", "Songti SC", "SimSun", serif';
  p.textAlign = 'left';
  p.fillText(modeInfo.name, MARGIN, capTop + 116);
  const nameWidth = p.measureText(modeInfo.name).width;
  p.font = 'italic 400 68px "Instrument Serif", Georgia, serif';
  p.fillStyle = rgbaInk(0.82);
  p.fillText(modeInfo.en, MARGIN + nameWidth + 24, capTop + 116);

  // Palette, right aligned.
  p.textAlign = 'right';
  p.fillStyle = INK;
  p.font = '400 28px "Noto Serif SC", "Songti SC", serif';
  p.fillText(palette.name, PRINT_W - MARGIN, capTop + 98);
  p.fillStyle = rgbaInk(0.6);
  p.font = '500 16px "JetBrains Mono", "Consolas", monospace';
  p.fillText(`${palette.en} — ${formInfo.plate}`, PRINT_W - MARGIN, capTop + 124);

  // Poem + recipe row.
  p.textAlign = 'left';
  p.fillStyle = rgbaInk(0.78);
  p.font = '400 23px "Noto Sans SC", "Microsoft YaHei", sans-serif';
  p.fillText(formInfo.poem, MARGIN, capTop + 160);

  p.textAlign = 'right';
  p.fillStyle = rgbaInk(0.56);
  p.font = '400 16px "JetBrains Mono", "Consolas", monospace';
  p.fillText(
    `ENERGY ${params.energy} · DENSITY ${params.density} · AFTERGLOW ${params.trail} · SEED ${seedStr}`,
    PRINT_W - MARGIN,
    capTop + 160
  );

  // Bottom colophon.
  p.strokeStyle = rgbaInk(0.2);
  p.lineWidth = 1.2;
  p.beginPath();
  p.moveTo(MARGIN, capTop + 182);
  p.lineTo(PRINT_W - MARGIN, capTop + 182);
  p.stroke();

  p.textAlign = 'left';
  p.fillStyle = rgbaInk(0.62);
  p.font = '400 19px "Noto Serif SC", "Songti SC", serif';
  p.fillText('每一束光，只活一次。所以，把它留下。', MARGIN, capTop + 212);

  p.textAlign = 'right';
  p.fillStyle = rgbaInk(0.48);
  p.font = '500 14px "JetBrains Mono", "Noto Sans SC", "Consolas", monospace';
  p.fillText('LUMEN 流明 · LIGHT IS A MATERIAL · DEVELOPED IN-BROWSER', PRINT_W - MARGIN, capTop + 212);

  // ── 3. Deliver ────────────────────────────────────────────────────────────
  const blob = await new Promise((resolve) => print.toBlob(resolve, 'image/png'));
  const filename = `lumen-${mode}-${paletteId}-${seedStr}-print.png`;
  if (!blob) throw new Error('toBlob failed');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
  return { blob, filename, width: PRINT_W, height: PRINT_H };
}
