/* LUMEN° 流明 — 光学暗房
 * Application controller: state, optics stage, controls, archive, command
 * palette, print export, sound, scroll choreography and input handling.
 */

import {
  MODE_ORDER,
  MODES,
  DEFAULT_PARAMS,
  FORMS_COPY,
  NOTES,
  STATS,
  SHORTCUTS,
  TOASTS,
} from './content.js';
import { PALETTES, PALETTE_ORDER, paletteSwatchCss } from './art/index.js';
import { Stage } from './art/stage.js';
import { Previews } from './art/previews.js';
import { Soundscape } from './audio.js';
import { renderPrint } from './print.js';
import { formatSeed, nextSeed, clamp } from './art/util.js';

/* ── Tiny helpers ────────────────────────────────────────────────────────── */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const titleCase = (s) => s.charAt(0) + s.slice(1).toLowerCase();
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STORAGE_STATE = 'lumen.state.v1';
const STORAGE_ARCHIVE = 'lumen.archive.v1';
const ARCHIVE_MAX = 12;

const PARAM_DEFS = [
  { key: 'energy', label: '能量', en: 'ENERGY', min: 40, max: 200, step: 1, unit: '' },
  { key: 'density', label: '密度', en: 'DENSITY', min: 30, max: 160, step: 1, unit: '%' },
  { key: 'trail', label: '余韵', en: 'AFTERGLOW', min: 0, max: 100, step: 1, unit: '' },
];

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
let reducedMotion = reducedMotionQuery.matches;
let finePointer = finePointerQuery.matches;

/* ── DOM references ──────────────────────────────────────────────────────── */
const els = {
  html: document.documentElement,
  body: document.body,
  preloader: $('#preloader'),
  preloaderNum: $('#preloader-num'),
  preloaderBar: $('#preloader-bar'),
  preloaderLabel: $('#preloader-label'),
  preloaderSkip: $('#preloader-skip'),
  stage: $('#stage'),
  canvas: $('#stage-canvas'),
  ghost: $('#stage-ghost'),
  cursor: $('#focus-cursor'),
  topbar: $('#topbar'),
  nav: $('#primary-nav'),
  soundToggle: $('#sound-toggle'),
  soundIconUse: $('#sound-icon-use'),
  archiveToggle: $('#archive-toggle'),
  archiveCount: $('#archive-count'),
  commandToggle: $('#command-toggle'),
  heroMode: $('#hero-mode'),
  heroPalette: $('#hero-palette'),
  heroSeed: $('#hero-seed'),
  workbench: $('#workbench'),
  workbenchTitle: $('#workbench-title'),
  rail: $('#mode-rail'),
  railCount: $('#rail-count'),
  benchIndex: $('#bench-index'),
  benchName: $('#bench-name'),
  benchEn: $('#bench-en'),
  benchTagline: $('#bench-tagline'),
  benchHint: $('#bench-hint'),
  benchHintPill: $('#bench-hint-pill'),
  canvasSrDesc: $('#canvas-sr-desc'),
  palettePicker: $('#palette-picker'),
  mPalettePicker: $('#m-palette-picker'),
  paletteName: $('#palette-name'),
  paletteEn: $('#palette-en'),
  mPaletteName: $('#m-palette-name'),
  seedReadout: $('#seed-readout'),
  mSeedReadout: $('#m-seed-readout'),
  randomizeBtn: $('#randomize-btn'),
  sliders: $('#sliders'),
  mSliders: $('#m-sliders'),
  pauseBtn: $('#pause-btn'),
  pauseIconUse: $('#pause-icon-use'),
  immersiveBtn: $('#immersive-btn'),
  exportBtn: $('#export-btn'),
  saveBtn: $('#save-btn'),
  mModeStrip: $('#m-mode-strip'),
  mconsole: $('#mconsole'),
  tuneSheet: $('#tune-sheet'),
  tuneToggle: $('#tune-toggle'),
  tuneClose: $('#tune-close'),
  mRandomizeSheet: $('#m-randomize-sheet'),
  mRandomizeTray: $('#m-randomize-tray'),
  mExportBtn: $('#m-export-btn'),
  mPauseBtn: $('#m-pause-btn'),
  mImmersiveBtn: $('#m-immersive-btn'),
  mSaveBtn: $('#m-save-btn'),
  forms: $('#forms'),
  plates: $('#plates'),
  notes: $('#notes'),
  notesList: $('#notes-list'),
  stats: $('#stats'),
  footer: $('#footer'),
  footerCount: $('#footer-count'),
  footerSound: $('#footer-sound'),
  footerClock: $('#footer-clock'),
  footerMode: $('#footer-mode'),
  backToTop: $('#back-to-top'),
  commandDialog: $('#command-dialog'),
  cmdInput: $('#cmd-input'),
  cmdList: $('#cmd-list'),
  cmdClose: $('#cmd-close'),
  archiveDialog: $('#archive-dialog'),
  archiveBody: $('#archive-body'),
  archiveSub: $('#archive-sub'),
  archiveStatus: $('#archive-status'),
  archiveClose: $('#archive-close'),
  archiveWorkbench: $('#archive-workbench'),
  shortcutsDialog: $('#shortcuts-dialog'),
  shortcutsBody: $('#shortcuts-body'),
  shortcutsClose: $('#shortcuts-close'),
  developing: $('#developing'),
  developingMeta: $('#developing-meta'),
  immersiveExit: $('#immersive-exit'),
  toast: $('#toast'),
  toastText: $('#toast-text'),
  toastIconUse: $('#toast-icon-use'),
  skipLink: $('.skip-link'),
};

/* ── State ───────────────────────────────────────────────────────────────── */
const DEFAULT_STATE = {
  mode: 'silk',
  palette: 'dusk',
  seed: 417,
  params: { ...DEFAULT_PARAMS },
};
let state = {
  ...DEFAULT_STATE,
  params: { ...DEFAULT_PARAMS },
  paused: false,
  sound: false,
  immersive: false,
  tuning: false,
  exporting: false,
  soundBusy: false,
};
let archive = [];
let activeAct = 'hero';
let booted = false;
let preloaderDone = false;
let pendingRemove = null;
let pendingRemoveTimer = 0;
let toastTimer = 0;
let archiveStatusTimer = 0;
let clockTimer = 0;
let immersiveScrollY = 0;
let stage = null;
let previews = null;
const sound = new Soundscape();

/* ── State loading & persistence ─────────────────────────────────────────── */
function sanitizeParams(input, base = DEFAULT_PARAMS) {
  const out = { ...base };
  if (!input || typeof input !== 'object') return out;
  for (const def of PARAM_DEFS) {
    const raw = Number(input[def.key]);
    if (Number.isFinite(raw)) out[def.key] = clamp(Math.round(raw), def.min, def.max);
  }
  return out;
}

function loadInitialState() {
  let next = { ...DEFAULT_STATE, params: { ...DEFAULT_PARAMS } };
  try {
    const raw = localStorage.getItem(STORAGE_STATE);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && MODES[saved.mode] && PALETTES[saved.palette]) {
        next = {
          mode: saved.mode,
          palette: saved.palette,
          seed: Number.isFinite(Number(saved.seed)) ? clamp(Math.round(Number(saved.seed)), 0, 9999) : next.seed,
          params: sanitizeParams(saved.params),
        };
      }
    }
  } catch {
    /* storage can be unavailable; defaults are fine */
  }
  try {
    const q = new URLSearchParams(location.search);
    const hasAny = ['m', 'p', 's', 'e', 'd', 't'].some((k) => q.has(k));
    if (hasAny) {
      const mode = MODES[q.get('m')] ? q.get('m') : next.mode;
      const palette = PALETTES[q.get('p')] ? q.get('p') : MODES[mode].palette;
      const seed = q.has('s') && Number.isFinite(Number(q.get('s'))) ? clamp(Math.round(Number(q.get('s'))), 0, 9999) : MODES[mode].seed;
      const params = sanitizeParams({
        energy: q.get('e') ?? DEFAULT_PARAMS.energy,
        density: q.get('d') ?? DEFAULT_PARAMS.density,
        trail: q.get('t') ?? DEFAULT_PARAMS.trail,
      });
      next = { mode, palette, seed, params };
    }
  } catch {
    /* malformed URL is harmless */
  }
  return next;
}

function loadArchive() {
  try {
    const raw = localStorage.getItem(STORAGE_ARCHIVE);
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return;
    archive = arr
      .filter(
        (it) =>
          it &&
          typeof it.id === 'string' &&
          MODES[it.mode] &&
          PALETTES[it.palette] &&
          Number.isFinite(Number(it.seed)) &&
          typeof it.thumb === 'string' &&
          it.thumb.startsWith('data:image/')
      )
      .map((it) => ({
        id: it.id,
        mode: it.mode,
        palette: it.palette,
        seed: clamp(Math.round(Number(it.seed)), 0, 9999),
        params: sanitizeParams(it.params),
        thumb: it.thumb,
        createdAt: Number(it.createdAt) || Date.now(),
      }))
      .slice(0, ARCHIVE_MAX);
  } catch {
    archive = [];
  }
}

function saveArchive() {
  try {
    localStorage.setItem(STORAGE_ARCHIVE, JSON.stringify(archive));
    return true;
  } catch {
    return false;
  }
}

function queryStringForState() {
  const q = new URLSearchParams();
  q.set('m', state.mode);
  q.set('p', state.palette);
  q.set('s', String(state.seed));
  q.set('e', String(state.params.energy));
  q.set('d', String(state.params.density));
  q.set('t', String(state.params.trail));
  return q.toString();
}

let persistTimer = 0;
function schedulePersist() {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(persistNow, 200);
}

function persistNow() {
  window.clearTimeout(persistTimer);
  try {
    localStorage.setItem(
      STORAGE_STATE,
      JSON.stringify({ mode: state.mode, palette: state.palette, seed: state.seed, params: state.params })
    );
  } catch {
    /* private mode etc. */
  }
  try {
    const qs = queryStringForState();
    const hash = location.hash || '';
    try {
      history.replaceState(null, '', `${location.pathname}?${qs}${hash}`);
    } catch {
      history.replaceState(null, '', `?${qs}${hash}`);
    }
  } catch {
    /* file:// or restricted history — the experience still works */
  }
}

function currentShareUrl() {
  const qs = queryStringForState();
  const base = `${location.origin && location.origin !== 'null' ? location.origin + location.pathname : location.href.split('?')[0].split('#')[0]}`;
  return `${base}?${qs}`;
}

/* ── Rendering: static UI from content ───────────────────────────────────── */
function buildModeControls() {
  els.rail.innerHTML = MODE_ORDER.map((id) => {
    const md = MODES[id];
    return `<button type="button" class="rail__item" data-mode="${id}" aria-pressed="false">
      <span class="rail__idx">${md.index}</span>
      <span><span class="rail__cn">${md.name}</span><span class="rail__en">${md.en}</span></span>
    </button>`;
  }).join('');
  els.mModeStrip.innerHTML = MODE_ORDER.map((id) => {
    const md = MODES[id];
    return `<button type="button" class="mode-chip" data-mode="${id}" aria-pressed="false"><span class="idx">${md.index}</span><span>${md.name}</span></button>`;
  }).join('');
}

function paletteMarkup() {
  return PALETTE_ORDER.map((id) => {
    const p = PALETTES[id];
    return `<button type="button" class="swatch" data-palette="${id}" aria-pressed="false" aria-label="${p.name} ${p.en}" data-tip="${p.name} · ${p.en}">
      <span class="swatch__fill" style="background:${paletteSwatchCss(id)}"></span>
    </button>`;
  }).join('');
}

function buildPalettes() {
  els.palettePicker.innerHTML = paletteMarkup();
  els.mPalettePicker.innerHTML = paletteMarkup();
}

function buildSliders() {
  const markup = (prefix) =>
    PARAM_DEFS.map(
      (def) => `<label class="slider" for="${prefix}-${def.key}">
        <span class="slider__top">
          <span class="slider__label">${def.label}<em>${def.en}</em></span>
          <output class="slider__value" for="${prefix}-${def.key}" data-output="${def.key}"></output>
        </span>
        <input class="range" type="range" id="${prefix}-${def.key}" data-param="${def.key}" min="${def.min}" max="${def.max}" step="${def.step}" value="${state.params[def.key]}" aria-label="${def.label} ${def.en}">
      </label>`
    ).join('');
  els.sliders.innerHTML = markup('sl');
  els.mSliders.innerHTML = markup('ms');
}

function buildPlates() {
  els.plates.innerHTML = MODE_ORDER.map((id) => {
    const md = MODES[id];
    const copy = FORMS_COPY[id];
    const pal = PALETTES[md.palette];
    const tags = copy.stats.map((t) => `<span class="plate__tag">${t}</span>`).join('');
    return `<article class="plate plate--${id}" data-plate="${id}">
      <div class="plate__frame">
        <canvas class="plate__canvas" data-preview="${id}" width="16" height="10" aria-hidden="true"></canvas>
        <div class="plate__shade" aria-hidden="true"></div>
        <div class="plate__top"><span>${copy.plate}</span><span class="plate__live"><i class="live-dot" aria-hidden="true"></i>LIVE</span></div>
        <div class="plate__title"><h3>${md.name}</h3><em>${titleCase(md.en)}</em></div>
        <span class="plate__open" aria-hidden="true">在暗房打开 ${icon('arrow-up-right')}</span>
        <button type="button" class="plate__hit" data-open-mode="${id}" aria-label="在暗房中打开 ${md.name} ${md.en}"></button>
      </div>
      <div class="plate__caption">
        <div>
          <p class="plate__poem">${copy.poem}</p>
          <p class="plate__note">${copy.note}</p>
        </div>
        <div class="plate__meta">
          <span class="plate__tags">${tags}</span>
          <span>${pal.name} / ${pal.en}</span>
        </div>
      </div>
    </article>`;
  }).join('');
}

function buildNotes() {
  els.notesList.innerHTML = NOTES.map(
    (n) => `<li class="note">
      <div class="note__side"><span class="note__idx">${n.index}</span><span class="note__en">${n.en}</span></div>
      <div><h3 class="note__title">${n.title}</h3><p class="note__body">${n.body}</p></div>
    </li>`
  ).join('');
  els.stats.innerHTML = STATS.map(
    (s) => `<div class="stat"><span class="stat__value">${s.value}</span><span class="stat__label">${s.label}</span><span class="stat__en">${s.en}</span></div>`
  ).join('');
}

function buildShortcuts() {
  const groups = [];
  for (const s of SHORTCUTS) {
    let g = groups.find((x) => x.name === s.group);
    if (!g) {
      g = { name: s.group, items: [] };
      groups.push(g);
    }
    g.items.push(s);
  }
  const enGroup = { 光场: 'LIGHT FIELD', 暗房: 'DARKROOM', 声音: 'SOUND', 导航: 'NAVIGATION' };
  els.shortcutsBody.innerHTML = groups
    .map(
      (g) => `<div class="shortcut-group">
        <h3 class="shortcut-group__title"><span>${g.name}</span><span>${enGroup[g.name] || ''}</span></h3>
        ${g.items
          .map(
            (it) => `<div class="shortcut"><span class="shortcut__label">${it.label}</span><span class="shortcut__keys">${it.keys
              .map((k) => `<kbd class="kbd kbd--sm">${k}</kbd>`)
              .join('')}</span></div>`
          )
          .join('')}
      </div>`
    )
    .join('');
}

/* ── UI sync ─────────────────────────────────────────────────────────────── */
function hexToRgbString(hex) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return '255, 180, 107';
  const n = parseInt(h, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function syncModeUI() {
  const md = MODES[state.mode];
  $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)));
  els.railCount.textContent = `${md.index} / 04`;
  els.benchIndex.textContent = md.index;
  els.benchName.textContent = md.name;
  els.benchEn.textContent = titleCase(md.en);
  els.benchTagline.textContent = md.tagline;
  els.benchHint.textContent = md.hint;
  els.heroMode.textContent = `${md.index} ${md.name} ${md.en}`;
  els.footerMode.textContent = `${md.index} ${md.name} ${md.en}`;
  els.canvasSrDesc.textContent = `画布正在实时生成${md.name}形态的抽象光绘：${md.description} 指针在画布上移动可以拨动光场，按住进行曝光，松开完成显影。所有参数、形态与光谱都可以通过控制台和命令面板用键盘操作。`;
}

function syncPaletteUI() {
  const p = PALETTES[state.palette];
  $$('[data-palette]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.palette === state.palette)));
  els.paletteName.textContent = p.name;
  els.paletteEn.textContent = p.en;
  els.mPaletteName.textContent = p.name;
  els.heroPalette.textContent = `${p.name} ${p.en}`;
}

function syncSeedUI() {
  const html = `<span class="seed__no">No.</span> ${formatSeed(state.seed)}`;
  els.seedReadout.innerHTML = html;
  els.mSeedReadout.innerHTML = html;
  els.heroSeed.textContent = `No. ${formatSeed(state.seed)}`;
}

function syncParamsUI() {
  for (const def of PARAM_DEFS) {
    const value = state.params[def.key];
    $$(`[data-param="${def.key}"]`).forEach((input) => {
      input.value = String(value);
      const pct = ((value - def.min) / (def.max - def.min)) * 100;
      input.style.setProperty('--fill', `${pct}%`);
      input.setAttribute('aria-valuetext', `${def.label} ${value}${def.unit}`);
    });
    $$(`[data-output="${def.key}"]`).forEach((out) => {
      out.textContent = `${value}${def.unit}`;
    });
  }
}

function syncPauseUI() {
  const paused = state.paused;
  els.pauseIconUse.setAttribute('href', paused ? '#i-play' : '#i-pause');
  els.pauseBtn.setAttribute('aria-pressed', String(paused));
  els.pauseBtn.setAttribute('aria-label', paused ? '继续生成' : '暂停生成');
  els.pauseBtn.setAttribute('data-tip', paused ? '继续生成 · Space' : '暂停生成 · Space');
  const mUse = els.mPauseBtn.querySelector('use');
  if (mUse) mUse.setAttribute('href', paused ? '#i-play' : '#i-pause');
  const mLabel = els.mPauseBtn.querySelector('span');
  if (mLabel) mLabel.textContent = paused ? '继续' : '暂停';
  els.mPauseBtn.setAttribute('aria-pressed', String(paused));
  els.mPauseBtn.setAttribute('aria-label', paused ? '继续生成' : '暂停生成');
}

function syncSoundUI() {
  els.soundToggle.setAttribute('aria-pressed', String(state.sound));
  els.soundToggle.setAttribute('aria-label', state.sound ? '声音：关闭环境音' : '声音：开启环境音');
  els.soundToggle.setAttribute('data-tip', state.sound ? '关闭环境音 · M' : '开启环境音 · M');
  els.soundIconUse.setAttribute('href', state.sound ? '#i-sound-on' : '#i-sound-off');
  els.footerSound.textContent = state.sound ? '环境音 · 开' : '环境音 · 关';
  els.footerSound.setAttribute('aria-pressed', String(state.sound));
}

function syncArchiveUI() {
  const n = archive.length;
  els.archiveCount.textContent = String(n);
  els.archiveCount.classList.toggle('has-items', n > 0);
  els.footerCount.textContent = String(n);
  els.archiveToggle.setAttribute('aria-label', `打开暗房 · ${n} 张印样`);
  els.archiveSub.textContent = `${n} 张印样`;
}

function syncAllUI() {
  syncModeUI();
  syncPaletteUI();
  syncSeedUI();
  syncParamsUI();
  syncPauseUI();
  syncSoundUI();
  syncArchiveUI();
}

function onPaletteChange(pal) {
  els.stage.style.setProperty('--p-glow-rgb', hexToRgbString(pal.glow));
}

/* ── Toast ───────────────────────────────────────────────────────────────── */
function showToast(text, { iconName = 'check', tone = 'default', duration = 2600 } = {}) {
  // A native <dialog> lives in the top layer, above any z-indexed toast. While
  // the darkroom is open, route transient feedback into an inline status strip
  // inside the dialog so it is never dimmed behind the backdrop.
  if (els.archiveDialog?.open) {
    window.clearTimeout(archiveStatusTimer);
    els.archiveStatus.textContent = text;
    archiveStatusTimer = window.setTimeout(() => {
      if (els.archiveStatus) els.archiveStatus.textContent = '';
    }, Math.max(2400, duration));
    return;
  }
  window.clearTimeout(toastTimer);
  els.toastText.textContent = text;
  els.toastIconUse.setAttribute('href', `#i-${iconName}`);
  els.toast.classList.toggle('is-error', tone === 'error');
  els.toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove('is-visible');
  }, duration);
}

/* ── Stage-backed actions ────────────────────────────────────────────────── */
function cancelExposure() {
  if (pressState.active) {
    pressState.active = false;
    els.cursor.classList.remove('is-pressing');
    stage?.pointerLeave?.();
    sound.holdCancel?.();
  }
}

function applyMode(mode) {
  if (!MODES[mode] || mode === state.mode) return false;
  cancelExposure();
  state.mode = mode;
  stage?.setMode(mode);
  syncModeUI();
  schedulePersist();
  return true;
}

function applyPalette(id) {
  if (!PALETTES[id] || id === state.palette) return false;
  state.palette = id;
  stage?.setPalette(id);
  sound.setPalette(id);
  syncPaletteUI();
  schedulePersist();
  return true;
}

function applySeed(seed) {
  const s = clamp(Math.round(Number(seed) || 0), 0, 9999);
  if (s === state.seed) return false;
  cancelExposure();
  state.seed = s;
  stage?.setSeed(s);
  syncSeedUI();
  schedulePersist();
  return true;
}

function applyParam(key, raw) {
  const def = PARAM_DEFS.find((d) => d.key === key);
  if (!def) return;
  const value = clamp(Math.round(Number(raw) || 0), def.min, def.max);
  if (state.params[key] === value) {
    syncParamsUI();
    return;
  }
  state.params[key] = value;
  stage?.setParams(state.params);
  syncParamsUI();
  schedulePersist();
}

function applyParams(params) {
  state.params = sanitizeParams(params);
  stage?.setParams(state.params);
  syncParamsUI();
  schedulePersist();
}

function presetFor(mode) {
  const md = MODES[mode] || MODES.silk;
  return { mode: md.id, palette: PALETTES[md.palette] ? md.palette : 'dusk', seed: md.seed, params: { ...DEFAULT_PARAMS } };
}

function applyConfig(cfg, { scrollTo = null, focusMode = false } = {}) {
  cancelExposure();
  const mode = MODES[cfg.mode] ? cfg.mode : state.mode;
  const palette = PALETTES[cfg.palette] ? cfg.palette : state.palette;
  const seed = clamp(Math.round(Number(cfg.seed) || 0), 0, 9999);
  const params = sanitizeParams(cfg.params);
  const modeChanged = mode !== state.mode;
  const paletteChanged = palette !== state.palette;
  const seedChanged = seed !== state.seed;
  state.mode = mode;
  state.palette = palette;
  state.seed = seed;
  state.params = params;
  if (modeChanged) stage?.setMode(mode);
  if (paletteChanged) {
    stage?.setPalette(palette);
    sound.setPalette(palette);
  }
  if (seedChanged) stage?.setSeed(seed);
  stage?.setParams(state.params);
  syncModeUI();
  syncPaletteUI();
  syncSeedUI();
  syncParamsUI();
  schedulePersist();
  if (scrollTo) scrollToSection(scrollTo);
  if (focusMode) {
    window.setTimeout(() => focusWorkbenchHeading(), scrollTo ? 420 : 30);
  }
}

function focusWorkbenchHeading() {
  if (document.querySelector('dialog[open]')) return;
  els.workbenchTitle?.focus?.({ preventScroll: true });
}

function chooseMode(mode, { scroll = false } = {}) {
  if (!MODES[mode]) return;
  if (mode !== state.mode) {
    applyMode(mode);
    if (scroll || !(activeAct === 'hero' || activeAct === 'workbench')) scrollToSection('workbench');
  } else if (scroll) {
    scrollToSection('workbench');
  }
}

function randomizeSeed() {
  if (state.exporting) return;
  const s = nextSeed(state.seed);
  applySeed(s);
  showToast(TOASTS.random(formatSeed(s)), { iconName: 'shuffle', duration: 1800 });
}

function cyclePalette() {
  const i = PALETTE_ORDER.indexOf(state.palette);
  const next = PALETTE_ORDER[(i + 1) % PALETTE_ORDER.length];
  applyPalette(next);
}

function togglePause(announce = true) {
  if (state.exporting) return;
  cancelExposure();
  state.paused = !state.paused;
  stage?.setPaused(state.paused);
  syncPauseUI();
  if (announce) showToast(state.paused ? TOASTS.paused : TOASTS.playing, { iconName: state.paused ? 'pause' : 'play', duration: 1900 });
}

async function toggleSound(announce = true) {
  if (state.soundBusy) return;
  if (!sound.supported) {
    if (announce) showToast(TOASTS.unsupportedSound, { iconName: 'info', tone: 'error' });
    return;
  }
  state.soundBusy = true;
  try {
    if (!state.sound) {
      const ok = await sound.enable();
      if (ok) {
        state.sound = true;
        syncSoundUI();
        if (announce) showToast(TOASTS.soundOn, { iconName: 'sound-on', duration: 2400 });
      } else if (announce) {
        showToast(TOASTS.unsupportedSound, { iconName: 'info', tone: 'error' });
      }
    } else {
      sound.disable();
      state.sound = false;
      syncSoundUI();
      if (announce) showToast(TOASTS.soundOff, { iconName: 'sound-off', duration: 1800 });
    }
  } finally {
    state.soundBusy = false;
  }
}

/* ── Immersive mode ──────────────────────────────────────────────────────── */
let immersiveReturnFocus = null;

function updateImmersiveButtons() {
  const on = state.immersive;
  if (els.immersiveBtn) {
    els.immersiveBtn.querySelector('use')?.setAttribute('href', on ? '#i-collapse' : '#i-expand');
    els.immersiveBtn.setAttribute('aria-label', on ? '退出沉浸模式' : '进入沉浸模式');
    els.immersiveBtn.setAttribute('data-tip', on ? '退出沉浸 · Esc' : '沉浸模式 · I');
  }
  if (els.mImmersiveBtn) {
    els.mImmersiveBtn.querySelector('use')?.setAttribute('href', on ? '#i-collapse' : '#i-expand');
    const label = els.mImmersiveBtn.querySelector('span');
    if (label) label.textContent = on ? '退出' : '沉浸';
    els.mImmersiveBtn.setAttribute('aria-label', on ? '退出沉浸模式' : '进入沉浸模式');
  }
}

function enterImmersive() {
  if (state.exporting || state.immersive) return;
  const fromWorkbench = activeAct === 'workbench';
  const active = document.activeElement;
  const returnFocus = active instanceof HTMLElement && active !== document.body && active !== document.documentElement ? active : null;
  closeTune();
  if (activeAct !== 'workbench') {
    window.scrollTo({ top: els.workbench.offsetTop, behavior: 'auto' });
    updateScrollState(true);
  }
  immersiveScrollY = window.scrollY || 0;
  immersiveReturnFocus = fromWorkbench ? returnFocus : null;
  state.immersive = true;
  state.paused = false;
  stage?.setPaused(false);
  syncPauseUI();
  els.body.classList.add('is-immersive');
  setInert(true);
  updateImmersiveButtons();
  updateScrollState(true);
  stage?.setActive(true);
  window.setTimeout(() => els.immersiveExit?.focus({ preventScroll: true }), 60);
}

function exitImmersive({ restoreFocus = true } = {}) {
  if (!state.immersive) return;
  cancelExposure();
  state.immersive = false;
  setInert(false);
  els.body.classList.remove('is-immersive');
  updateImmersiveButtons();
  if (Number.isFinite(immersiveScrollY)) window.scrollTo(0, immersiveScrollY);
  updateScrollState(true);
  hideCursorRing();
  if (restoreFocus) {
    const isVisible = (el) => {
      if (!(el instanceof HTMLElement) || !document.contains(el)) return false;
      if (el === document.body || el === document.documentElement) return false;
      const s = getComputedStyle(el);
      return s.display !== 'none' && s.visibility !== 'hidden' && el.getClientRects().length > 0;
    };
    const target = [immersiveReturnFocus, els.immersiveBtn, els.mImmersiveBtn, els.tuneToggle].find(isVisible) || els.workbenchTitle;
    target?.focus?.({ preventScroll: true });
  }
}

function toggleImmersive() {
  if (state.immersive) exitImmersive();
  else enterImmersive();
}

/* ── Tune sheet (compact console) ────────────────────────────────────────── */
function openTune() {
  if (state.tuning) return;
  state.tuning = true;
  els.tuneSheet.hidden = false;
  els.tuneToggle.setAttribute('aria-expanded', 'true');
  els.body.classList.add('is-tuning');
  hideCursorRing();
  window.setTimeout(() => {
    const first = els.mSliders.querySelector('input[type="range"]');
    first?.focus({ preventScroll: true });
  }, 80);
}

function closeTune({ restoreFocus = false } = {}) {
  if (!state.tuning) return;
  state.tuning = false;
  els.tuneSheet.hidden = true;
  els.tuneToggle.setAttribute('aria-expanded', 'false');
  els.body.classList.remove('is-tuning');
  if (restoreFocus) els.tuneToggle?.focus?.({ preventScroll: true });
}

function toggleTune() {
  if (state.tuning) closeTune({ restoreFocus: true });
  else openTune();
}

/* ── Dialogs ─────────────────────────────────────────────────────────────── */
function removeModalClassIfNeeded() {
  if (!document.querySelector('dialog[open]')) els.html.classList.remove('is-modal');
  hideCursorRing();
}

function prepareDialogOpen(dialog) {
  if (state.immersive) exitImmersive({ restoreFocus: false });
  cancelExposure();
  closeTune();
  hideCursorRing();
  window.clearTimeout(toastTimer);
  els.toast.classList.remove('is-visible');
  els.html.classList.add('is-modal');
  for (const d of [els.commandDialog, els.archiveDialog, els.shortcutsDialog]) {
    if (d !== dialog && d.open) d.close();
  }
}

function bindDialog(dialog) {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', removeModalClassIfNeeded);
  // Native <dialog> handles Escape and focus trapping, but a lone close button
  // can still let Tab wander to the document in some engines. Keep the loop
  // inside the dialog explicitly.
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const focusables = Array.from(
      dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter((el) => {
      if (el.hasAttribute('hidden') || el.closest('[hidden]')) return false;
      const style = getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
    });
    if (!focusables.length) {
      e.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      }
    } else if (active === last || !dialog.contains(active)) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    }
  });
}

/* ── Archive ─────────────────────────────────────────────────────────────── */
function captureThumb() {
  try {
    const src = els.canvas;
    if (!src || !src.width || !src.height) return '';
    const tw = 640;
    const th = 400;
    const cv = document.createElement('canvas');
    cv.width = tw;
    cv.height = th;
    const ctx = cv.getContext('2d');
    const targetRatio = tw / th;
    const srcRatio = src.width / src.height;
    let sx = 0;
    let sy = 0;
    let sw = src.width;
    let sh = src.height;
    if (srcRatio > targetRatio) {
      sw = src.height * targetRatio;
      sx = (src.width - sw) / 2;
    } else {
      sh = src.width / targetRatio;
      sy = (src.height - sh) / 2;
    }
    ctx.fillStyle = '#0b0908';
    ctx.fillRect(0, 0, tw, th);
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, tw, th);
    return cv.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  }
}

function saveCurrent() {
  if (state.exporting) return;
  const cfg = { mode: state.mode, palette: state.palette, seed: state.seed, params: { ...state.params } };
  const duplicateIndex = archive.findIndex(
    (it) =>
      it.mode === cfg.mode &&
      it.palette === cfg.palette &&
      it.seed === cfg.seed &&
      it.params.energy === cfg.params.energy &&
      it.params.density === cfg.params.density &&
      it.params.trail === cfg.params.trail
  );
  if (duplicateIndex === -1 && archive.length >= ARCHIVE_MAX) {
    showToast(TOASTS.savedFull, { iconName: 'info', tone: 'error', duration: 3200 });
    return;
  }
  const thumb = captureThumb();
  if (!thumb) {
    showToast('收藏失败 · 画布尚未准备完成', { iconName: 'info', tone: 'error' });
    return;
  }
  if (duplicateIndex >= 0) archive.splice(duplicateIndex, 1);
  const id = `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  archive.unshift({
    id,
    ...cfg,
    thumb,
    createdAt: Date.now(),
  });
  archive = archive.slice(0, ARCHIVE_MAX);
  const stored = saveArchive();
  if (!stored) {
    archive.shift();
    showToast('收藏失败 · 浏览器存储空间不足', { iconName: 'info', tone: 'error', duration: 3200 });
    return;
  }
  syncArchiveUI();
  if (els.archiveDialog.open) renderArchive();
  sound.save();
  showToast(TOASTS.saved(formatSeed(state.seed)), { iconName: 'bookmark', duration: 2400 });
  // A little confirmation on the primary buttons.
  [els.saveBtn, els.mSaveBtn].forEach((btn) => {
    if (!btn) return;
    const use = btn.querySelector('use');
    const prev = use?.getAttribute('href');
    if (use) use.setAttribute('href', '#i-check');
    btn.classList.add('is-saved');
    window.setTimeout(() => {
      if (use && prev) use.setAttribute('href', prev);
      btn.classList.remove('is-saved');
    }, 1300);
  });
}

function renderArchive(focusTarget = null) {
  const n = archive.length;
  els.archiveSub.textContent = `${n} 张印样`;
  if (!n) {
    els.archiveBody.innerHTML = `<div class="archive__empty">
      <svg class="icon" aria-hidden="true"><use href="#i-aperture"/></svg>
      <p class="archive__empty-title">暗房还空着。先洗一张。</p>
      <p class="archive__empty-sub">按 <kbd class="kbd kbd--sm">S</kbd> 收下当前的光，或回到工作台按一次快门。</p>
      <button type="button" class="btn btn--primary btn--sm" data-archive-cta>${icon('aperture')}<span>回到工作台</span></button>
    </div>`;
    if (focusTarget === 'auto') window.setTimeout(() => els.archiveBody.querySelector('[data-archive-cta]')?.focus({ preventScroll: true }), 30);
    return;
  }
  els.archiveBody.innerHTML = `<div class="archive__grid">${archive
    .map((it, idx) => {
      const md = MODES[it.mode];
      const p = PALETTES[it.palette];
      const confirming = pendingRemove === it.id;
      return `<article class="work" data-work-id="${it.id}">
        <div class="work__thumb">
          <img src="${it.thumb}" alt="${md.name} ${md.en} 印样 No. ${formatSeed(it.seed)}" loading="lazy" decoding="async">
          <span class="work__no">No. ${formatSeed(it.seed)} · ${String(idx + 1).padStart(2, '0')}</span>
        </div>
        <div class="work__info">
          <span class="work__name">${md.name}<em>${titleCase(md.en)}</em></span>
          <span class="work__meta">${p.name} ${p.en}</span>
        </div>
        <div class="work__actions">
          <button type="button" class="work__btn work__btn--load" data-work-action="load" data-work-id="${it.id}" aria-label="取出 ${md.name} No. ${formatSeed(it.seed)}">${icon('arrow-up-right')}<span>取出</span></button>
          <button type="button" class="work__btn" data-work-action="export" data-work-id="${it.id}" aria-label="冲洗 ${md.name} No. ${formatSeed(it.seed)} 的版画">${icon('download')}<span>冲洗</span></button>
          <button type="button" class="work__btn work__btn--remove${confirming ? ' is-confirming' : ''}" data-work-action="remove" data-work-id="${it.id}" aria-label="${confirming ? '再次点击确认移除' : '从暗房移除'}">${icon('trash')}<span>${confirming ? '确认移除？' : '移除'}</span></button>
        </div>
      </article>`;
    })
    .join('')}</div>`;
  if (focusTarget === 'auto') {
    window.setTimeout(() => els.archiveBody.querySelector('[data-work-action="load"]')?.focus({ preventScroll: true }), 30);
  } else if (focusTarget) {
    window.setTimeout(() => {
      const el = els.archiveBody.querySelector(`[data-work-action="${focusTarget.action}"][data-work-id="${focusTarget.id}"]`) || els.archiveBody.querySelector('[data-work-action="load"]');
      el?.focus({ preventScroll: true });
    }, 30);
  }
}

function openArchive() {
  if (state.exporting) return;
  if (els.archiveDialog.open) return;
  pendingRemove = null;
  window.clearTimeout(pendingRemoveTimer);
  window.clearTimeout(archiveStatusTimer);
  if (els.archiveStatus) els.archiveStatus.textContent = '';
  prepareDialogOpen(els.archiveDialog);
  els.archiveSub.textContent = `${archive.length} 张印样`;
  renderArchive();
  els.archiveDialog.showModal();
  window.setTimeout(() => els.archiveClose?.focus({ preventScroll: true }), 40);
}

function closeArchive() {
  window.clearTimeout(archiveStatusTimer);
  if (els.archiveStatus) els.archiveStatus.textContent = '';
  if (els.archiveDialog.open) els.archiveDialog.close();
}

function loadWork(item, viaKeyboard = false) {
  if (!item) return;
  pendingRemove = null;
  closeArchive();
  applyConfig({ mode: item.mode, palette: item.palette, seed: item.seed, params: item.params }, { scrollTo: 'workbench', focusMode: true });
  showToast(`已从暗房取出 · No. ${formatSeed(item.seed)}`, { iconName: 'aperture', duration: 2100 });
}

function removeWork(id) {
  const before = archive.length;
  archive = archive.filter((it) => it.id !== id);
  if (archive.length === before) return;
  pendingRemove = null;
  window.clearTimeout(pendingRemoveTimer);
  saveArchive();
  syncArchiveUI();
  renderArchive(archive.length ? { action: 'load', id: archive[0].id } : 'auto');
  showToast(`已取出一张 · 暗房剩余 ${archive.length} 张`, { iconName: 'trash', duration: 2000 });
}

function handleArchiveClick(e) {
  const cta = e.target.closest('[data-archive-cta]');
  if (cta) {
    closeArchive();
    scrollToSection('workbench');
    return;
  }
  const btn = e.target.closest('[data-work-action]');
  if (!btn) return;
  const action = btn.dataset.workAction;
  const id = btn.dataset.workId;
  const item = archive.find((it) => it.id === id);
  if (!item) return;

  if (action === 'load') {
    pendingRemove = null;
    loadWork(item);
  } else if (action === 'export') {
    pendingRemove = null;
    closeArchive();
    exportWork(item);
  } else if (action === 'remove') {
    if (pendingRemove === id) {
      removeWork(id);
    } else {
      pendingRemove = id;
      window.clearTimeout(pendingRemoveTimer);
      pendingRemoveTimer = window.setTimeout(() => {
        if (pendingRemove === id) {
          pendingRemove = null;
          if (els.archiveDialog.open) renderArchive({ action: 'remove', id });
        }
      }, 3200);
      renderArchive({ action: 'remove', id });
    }
  }
}

/* ── Print export ────────────────────────────────────────────────────────── */
async function exportConfig(cfg, { afterFocus = null } = {}) {
  if (state.exporting) return;
  const md = MODES[cfg.mode] || MODES.silk;
  const p = PALETTES[cfg.palette] || PALETTES.dusk;
  state.exporting = true;
  cancelExposure();
  closeTune();
  hideCursorRing();
  // Give the whole machine to the darkroom: stop the live stage and previews
  // while the 2× print is developed.
  const wasPaused = state.paused;
  stage?.setPaused(true);
  previews?.setSuspended?.(true);
  els.developingMeta.textContent = `${md.name} ${md.en} / ${p.name} ${p.en}`;
  els.developing.hidden = false;
  els.developing.setAttribute('aria-hidden', 'false');
  els.body.classList.add('is-developing');
  [els.exportBtn, els.mExportBtn].forEach((b) => {
    if (b) {
      b.disabled = true;
      b.setAttribute('aria-busy', 'true');
    }
  });
  sound.shutter(0.9);
  try {
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 90)));
    await renderPrint({
      mode: cfg.mode,
      paletteId: cfg.palette,
      seed: cfg.seed,
      params: { ...cfg.params },
    });
    await wait(160);
    showToast(TOASTS.exportDone, { iconName: 'download', duration: 3200 });
    sound.save();
  } catch (err) {
    console.error('print export failed', err);
    showToast(TOASTS.exportFail, { iconName: 'info', tone: 'error', duration: 3200 });
  } finally {
    state.exporting = false;
    stage?.setPaused(wasPaused);
    previews?.setSuspended?.(false);
    els.developing.hidden = true;
    els.developing.setAttribute('aria-hidden', 'true');
    els.body.classList.remove('is-developing');
    [els.exportBtn, els.mExportBtn].forEach((b) => {
      if (b) {
        b.disabled = false;
        b.removeAttribute('aria-busy');
      }
    });
    if (afterFocus instanceof HTMLElement) {
      window.setTimeout(() => {
        if (!document.querySelector('dialog[open]')) afterFocus.focus?.({ preventScroll: true });
      }, 40);
    }
  }
}

function exportCurrent() {
  exportConfig({ mode: state.mode, palette: state.palette, seed: state.seed, params: { ...state.params } });
}

function exportWork(item) {
  if (!item) return;
  exportConfig({ mode: item.mode, palette: item.palette, seed: item.seed, params: { ...item.params } }, { afterFocus: els.archiveToggle });
}

/* ── Copy link ───────────────────────────────────────────────────────────── */
async function copyLink() {
  const url = currentShareUrl();
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
      showToast(TOASTS.copyLink, { iconName: 'copy', duration: 2200 });
      return;
    }
  } catch {
    /* fall through to legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    showToast(ok ? TOASTS.copyLink : TOASTS.copyFail, { iconName: ok ? 'copy' : 'info', tone: ok ? 'default' : 'error' });
  } catch {
    showToast(TOASTS.copyFail, { iconName: 'info', tone: 'error' });
  }
}

/* ── Shortcuts dialog ────────────────────────────────────────────────────── */
function openShortcuts() {
  if (state.exporting) return;
  if (els.shortcutsDialog.open) return;
  prepareDialogOpen(els.shortcutsDialog);
  els.shortcutsDialog.showModal();
  window.setTimeout(() => els.shortcutsClose?.focus({ preventScroll: true }), 40);
}

/* ── Command palette ─────────────────────────────────────────────────────── */
let cmdAll = [];
let cmdFiltered = [];
let cmdActive = 0;
let cmdQuery = '';

function buildCommands() {
  const items = [];
  MODE_ORDER.forEach((id, idx) => {
    const md = MODES[id];
    const current = state.mode === id;
    items.push({
      group: '形态 / FORMS',
      mark: md.index,
      label: `切换到「${md.name}」`,
      hint: current ? `当前形态 · ${md.en}` : `${md.en} · ${md.tagline}`,
      kbd: String(idx + 1),
      keywords: `mode form 形态 切换 ${md.name} ${md.en} ${md.id}`,
      run: () => {
        chooseMode(id, { scroll: true });
      },
    });
  });
  PALETTE_ORDER.forEach((id) => {
    const p = PALETTES[id];
    const current = state.palette === id;
    items.push({
      group: '光谱 / SPECTRA',
      swatch: paletteSwatchCss(id),
      label: `切换光谱「${p.name}」`,
      hint: current ? `当前光谱 · ${p.en} · ${p.note}` : `${p.en} · ${p.note}`,
      keywords: `palette spectrum colour color 光谱 颜色 切换 ${p.name} ${p.en} ${id}`,
      run: () => {
        applyPalette(id);
        if (!(activeAct === 'hero' || activeAct === 'workbench')) scrollToSection('workbench');
      },
    });
  });
  items.push(
    {
      group: '动作 / ACTIONS',
      icon: 'shuffle',
      label: '换一颗新种子',
      hint: '同一套规则，另一个宇宙',
      kbd: 'R',
      keywords: 'seed random 随机 种子 换一个',
      run: () => randomizeSeed(),
    },
    {
      group: '动作 / ACTIONS',
      icon: state.paused ? 'play' : 'pause',
      label: state.paused ? '继续生成' : '暂停生成',
      hint: state.paused ? '让光重新流动' : '把这一刻停住',
      kbd: 'Space',
      keywords: 'pause play 暂停 继续 停止 播放',
      run: () => togglePause(),
    },
    {
      group: '动作 / ACTIONS',
      icon: 'bookmark',
      label: '收下这张光',
      hint: '存入暗房 · 最多 12 张',
      kbd: 'S',
      keywords: 'save collect archive 收藏 保存 收下 暗房',
      run: () => saveCurrent(),
    },
    {
      group: '动作 / ACTIONS',
      icon: 'download',
      label: '冲洗 2× 版画',
      hint: '2800 × 2000 · 按当前种子重新显影',
      kbd: 'E',
      keywords: 'export print png download 导出 冲洗 版画 下载',
      run: () => exportCurrent(),
    },
    {
      group: '动作 / ACTIONS',
      icon: 'spark',
      label: '重置当前形态',
      hint: '回到这张印样的初始光谱与种子',
      keywords: 'reset restore 重置 恢复 初始',
      run: () => {
        const cfg = presetFor(state.mode);
        applyConfig(cfg, { scrollTo: 'workbench', focusMode: true });
        showToast(`已重置 · ${MODES[cfg.mode].name} ${MODES[cfg.mode].en}`, { iconName: 'spark', duration: 1900 });
      },
    },
    {
      group: '动作 / ACTIONS',
      icon: state.immersive ? 'collapse' : 'expand',
      label: state.immersive ? '退出沉浸模式' : '进入沉浸模式',
      hint: '只留下光与你的手',
      kbd: 'I',
      keywords: 'immersive fullscreen 沉浸 全屏 专注',
      run: () => toggleImmersive(),
    },
    {
      group: '动作 / ACTIONS',
      icon: 'copy',
      label: '复制这张光的链接',
      hint: '形态、光谱、种子与参数一并带走',
      keywords: 'copy link share url 复制 链接 分享',
      run: () => copyLink(),
    },
    {
      group: '动作 / ACTIONS',
      icon: state.sound ? 'sound-on' : 'sound-off',
      label: state.sound ? '关闭环境音' : '开启环境音',
      hint: '暗房电流、低频垫与曝光回声',
      kbd: 'M',
      keywords: 'sound audio mute 声音 环境音 音乐 开启 关闭',
      run: () => toggleSound(),
    },
    {
      group: '导航 / NAVIGATION',
      icon: 'aperture',
      label: '打开暗房',
      hint: `已收藏 ${archive.length} 张印样`,
      kbd: 'G',
      keywords: 'archive darkroom collection works 暗房 作品 收藏 印样',
      run: () => openArchive(),
    },
    {
      group: '导航 / NAVIGATION',
      icon: 'keyboard',
      label: '查看快捷键',
      hint: '把所有手势收进指尖',
      kbd: '?',
      keywords: 'shortcuts keys help 快捷键 帮助',
      run: () => openShortcuts(),
    },
    {
      group: '导航 / NAVIGATION',
      icon: 'arrow-down',
      label: '前往四种光',
      hint: '四张可以走进去的印样',
      keywords: 'forms plates gallery 四种光 印样 展览',
      run: () => scrollToSection('forms'),
    },
    {
      group: '导航 / NAVIGATION',
      icon: 'arrow-down',
      label: '前往手记',
      hint: '关于种子、曝光与建造',
      keywords: 'notes journal about 手记 关于 笔记',
      run: () => scrollToSection('notes'),
    },
    {
      group: '导航 / NAVIGATION',
      icon: 'arrow-up',
      label: '回到序章',
      hint: '回到那束光刚出现的地方',
      keywords: 'top hero home 序章 顶部 首页',
      run: () => scrollToSection('top'),
    }
  );
  return items;
}

function filterCommands() {
  const q = cmdQuery.trim().toLowerCase();
  const base = cmdAll;
  if (!q) return base;
  const terms = q.split(/\s+/).filter(Boolean);
  return base.filter((it) => {
    const hay = `${it.label} ${it.hint || ''} ${it.keywords || ''} ${it.group}`.toLowerCase();
    return terms.every((term) => hay.includes(term));
  });
}

function renderCommandList() {
  cmdFiltered = filterCommands();
  if (!cmdFiltered.length) {
    els.cmdList.innerHTML = `<div class="cmd__empty">没有找到这条命令。<small>试试“流光”“种子”“暗房”或“print”</small></div>`;
    els.cmdInput.setAttribute('aria-activedescendant', '');
    return;
  }
  cmdActive = clamp(cmdActive, 0, cmdFiltered.length - 1);
  let html = '';
  let lastGroup = '';
  cmdFiltered.forEach((it, i) => {
    if (it.group !== lastGroup) {
      lastGroup = it.group;
      html += `<div class="cmd__group"><span>${it.group}</span><span>${cmdFiltered.filter((x) => x.group === it.group).length}</span></div>`;
    }
    let marker = '';
    if (it.mark) marker = `<span class="cmd__item-mark" aria-hidden="true">${it.mark}</span>`;
    else if (it.swatch) marker = `<span class="cmd__swatch" style="background:${it.swatch}" aria-hidden="true"></span>`;
    else marker = icon(it.icon || 'spark');
    html += `<button type="button" class="cmd__item${i === cmdActive ? ' is-active' : ''}" role="option" id="cmd-opt-${i}" data-index="${i}" aria-selected="${i === cmdActive}">
      ${marker}
      <span class="cmd__item-label">${escapeHtml(it.label)}</span>
      <span class="cmd__item-hint">${escapeHtml(it.hint || '')}</span>
      ${it.kbd ? `<kbd class="kbd kbd--sm">${escapeHtml(it.kbd)}</kbd>` : ''}
    </button>`;
  });
  els.cmdList.innerHTML = html;
  els.cmdInput.setAttribute('aria-activedescendant', `cmd-opt-${cmdActive}`);
  const activeEl = els.cmdList.querySelector('.cmd__item.is-active');
  activeEl?.scrollIntoView({ block: 'nearest' });
}

function setCommandActive(index, scroll = true) {
  if (!cmdFiltered.length) return;
  const next = (index + cmdFiltered.length) % cmdFiltered.length;
  if (next === cmdActive && scroll) return;
  cmdActive = next;
  $$('.cmd__item', els.cmdList).forEach((el) => {
    const on = Number(el.dataset.index) === cmdActive;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-selected', String(on));
  });
  els.cmdInput.setAttribute('aria-activedescendant', `cmd-opt-${cmdActive}`);
  if (scroll) els.cmdList.querySelector('.cmd__item.is-active')?.scrollIntoView({ block: 'nearest' });
}

function runCommand(index) {
  const it = cmdFiltered[index];
  if (!it) return;
  closeCommand();
  // Defer so the dialog can finish closing and focus can return cleanly first.
  window.setTimeout(() => {
    try {
      it.run();
    } catch (err) {
      console.error('command failed', err);
    }
  }, 10);
}

function closeCommand() {
  if (els.commandDialog.open) els.commandDialog.close();
}

function openCommand() {
  if (state.exporting) return;
  if (els.commandDialog.open) return;
  prepareDialogOpen(els.commandDialog);
  cmdAll = buildCommands();
  cmdQuery = '';
  cmdActive = 0;
  els.cmdInput.value = '';
  renderCommandList();
  els.commandDialog.showModal();
  window.setTimeout(() => els.cmdInput?.focus({ preventScroll: true }), 40);
}

/* ── Scroll choreography & section act ───────────────────────────────────── */
function computeSections() {
  const y = window.scrollY || window.pageYOffset || 0;
  const vh = window.innerHeight;
  const heroTop = 0;
  const heroBottom = els.workbench.offsetTop;
  const studioBottom = heroBottom + els.workbench.offsetHeight;
  const notesTop = els.notes.offsetTop;
  const footerTop = els.footer.offsetTop;
  let act;
  if (y < heroBottom - vh * 0.5) act = 'hero';
  else if (y < studioBottom - vh * 0.58) act = 'workbench';
  else if (y + vh * 0.52 < notesTop) act = 'forms';
  else if (y + vh * 0.52 < footerTop) act = 'notes';
  else act = 'footer';
  if (state.immersive) act = 'workbench';
  return { act, y, vh, heroBottom, studioBottom, notesTop, footerTop };
}

let scrollTicking = false;
function updateScrollState(force = false) {
  const info = computeSections();
  const nextAct = info.act;
  if (force || nextAct !== activeAct) {
    const prev = activeAct;
    activeAct = nextAct;
    els.body.dataset.act = activeAct;
    // Header nav.
    $$('a[data-nav]', els.nav).forEach((a) => {
      if (a.dataset.nav === activeAct) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    if (prev !== activeAct) {
      if (activeAct !== 'workbench') {
        closeTune();
        if (state.immersive) exitImmersive({ restoreFocus: false });
      }
      if (activeAct !== 'hero' && activeAct !== 'workbench') {
        cancelExposure();
        hideCursorRing();
      }
    }
  }
  const stageShouldRun = activeAct === 'hero' || activeAct === 'workbench' || state.immersive;
  stage?.setActive(stageShouldRun);
  if (activeAct === 'workbench' || activeAct === 'hero') {
    // Nothing extra; cursor ring is managed by pointer events.
  }
  return info;
}

function onScroll() {
  if (scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(() => {
    scrollTicking = false;
    updateScrollState();
    if (state.tuning && activeAct !== 'workbench') closeTune();
  });
}

function scrollToSection(id) {
  if (id === 'top') {
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    setSectionHash('top');
    return;
  }
  const target = document.getElementById(id);
  if (!target) return;
  window.scrollTo({ top: target.offsetTop, behavior: reducedMotion ? 'auto' : 'smooth' });
  setSectionHash(id);
  if (id === 'workbench') {
    window.setTimeout(() => {
      if (activeAct === 'workbench') focusWorkbenchHeading();
    }, reducedMotion ? 10 : 620);
  }
}

function setSectionHash(id) {
  try {
    const qs = queryStringForState();
    const hash = id === 'top' ? '' : `#${id}`;
    const url = `${location.pathname}?${qs}${hash}`;
    history.replaceState(null, '', url);
  } catch {
    /* ignore */
  }
}

/* ── Focus ring cursor ───────────────────────────────────────────────────── */
let cursorVisible = false;
let cursorRaf = 0;
let cursorX = window.innerWidth / 2;
let cursorY = window.innerHeight / 2;
let cursorTX = cursorX;
let cursorTY = cursorY;
let lastPointerTarget = null;
let pressState = { active: false, id: null, startedAt: 0, x: 0, y: 0 };

function ringAllowed(target) {
  if (!finePointer || reducedMotion || state.exporting) return false;
  if (document.querySelector('dialog[open]')) return false;
  if (state.immersive) return !(target instanceof Element && target.closest('.immersive-exit, .immersive-hint, .toast'));
  if (!(activeAct === 'hero' || activeAct === 'workbench')) return false;
  if (!(target instanceof Element)) return true;
  return !target.closest(
    'a, button, input, label, select, textarea, [role="button"], .topbar, .rail, .console, .mconsole, .sheet, .bench-meta, .immersive-exit, .immersive-hint, .toast, dialog, .preloader, .plate'
  );
}

function ensureCursorLoop() {
  if (cursorRaf) return;
  cursorRaf = requestAnimationFrame(stepCursor);
}

function stepCursor() {
  cursorRaf = 0;
  cursorX += (cursorTX - cursorX) * 0.36;
  cursorY += (cursorTY - cursorY) * 0.36;
  els.cursor.style.transform = `translate3d(${cursorX.toFixed(1)}px, ${cursorY.toFixed(1)}px, 0)`;
  if (cursorVisible) {
    if (Math.abs(cursorTX - cursorX) > 0.2 || Math.abs(cursorTY - cursorY) > 0.2) ensureCursorLoop();
  }
}

function setCursorVisible(visible) {
  if (visible === cursorVisible) return;
  cursorVisible = visible;
  els.cursor.classList.toggle('is-visible', visible);
  els.body.classList.toggle('has-focus-cursor', visible);
  if (visible) {
    cursorX = cursorTX;
    cursorY = cursorTY;
    els.cursor.style.transform = `translate3d(${cursorX.toFixed(1)}px, ${cursorY.toFixed(1)}px, 0)`;
    ensureCursorLoop();
  }
}

function hideCursorRing() {
  setCursorVisible(false);
  els.cursor.classList.remove('is-pressing');
}

function onPointerMove(e) {
  lastPointerTarget = e.target;
  const allowed = ringAllowed(e.target);
  cursorTX = e.clientX;
  cursorTY = e.clientY;
  if (allowed) {
    if (!cursorVisible) {
      cursorX = e.clientX;
      cursorY = e.clientY;
      els.cursor.style.transform = `translate3d(${cursorX}px, ${cursorY}px, 0)`;
    }
    setCursorVisible(true);
    ensureCursorLoop();
  } else {
    setCursorVisible(false);
  }
  if (state.exporting) return;
  if (activeAct === 'hero' || activeAct === 'workbench' || state.immersive) {
    const interactive = e.target instanceof Element && e.target.closest('a, button, input, label, select, textarea, [role="button"], .rail, .console, .mconsole, .sheet, .topbar, .immersive-exit, .immersive-hint, .toast, dialog');
    stage?.pointerMove(e.clientX, e.clientY, !interactive);
  } else {
    stage?.pointerLeave?.();
  }
}

function isStagePointerTarget(target) {
  if (state.exporting) return false;
  if (!(activeAct === 'hero' || activeAct === 'workbench' || state.immersive)) return false;
  if (!(target instanceof Element)) return true;
  if (target.closest('a, button, input, label, select, textarea, [role="button"], .topbar, .rail, .console, .mconsole, .sheet, dialog, .immersive-exit, .immersive-hint, .toast, .plate, .preloader')) return false;
  return true;
}

function onPointerDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (!isStagePointerTarget(e.target)) return;
  if (state.paused) return;
  cancelExposure();
  pressState = { active: true, id: e.pointerId, startedAt: performance.now(), x: e.clientX, y: e.clientY };
  // Move focus off any control so Space / shortcuts react to the canvas, not to
  // a button the visitor happened to click earlier.
  if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body && document.activeElement.closest('button, a, input, [role="button"]')) {
    document.activeElement.blur();
  }
  els.cursor.classList.add('is-pressing');
  stage?.pointerDown(e.clientX, e.clientY);
  if (state.sound) sound.holdStart();
  els.benchHintPill?.classList.add('is-hidden');
}

function finishPress(e, cancelled = false) {
  if (!pressState.active) return;
  if (e && pressState.id != null && e.pointerId !== pressState.id) return;
  const hold = (performance.now() - pressState.startedAt) / 1000;
  const x = e?.clientX ?? pressState.x;
  const y = e?.clientY ?? pressState.y;
  pressState.active = false;
  els.cursor.classList.remove('is-pressing');
  if (cancelled) {
    stage?.pointerLeave?.();
    sound.holdCancel?.();
  } else {
    stage?.pointerUp(x, y);
    if (state.sound) sound.holdEnd(hold);
  }
}

function onPointerUp(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  finishPress(e, false);
}

function onPointerCancel(e) {
  finishPress(e, true);
}

/* ── Keyboard shortcuts ──────────────────────────────────────────────────── */
function isEditableTarget(t) {
  if (!(t instanceof Element)) return false;
  return !!t.closest('input, textarea, select, [contenteditable="true"]');
}

function stageRelevant() {
  return activeAct === 'hero' || activeAct === 'workbench' || state.immersive;
}

function onGlobalKeydown(e) {
  if (!booted) return;
  const key = e.key;
  const lower = key.toLowerCase();
  // Command palette is available everywhere.
  if ((e.metaKey || e.ctrlKey) && lower === 'k') {
    if (state.exporting) return;
    e.preventDefault();
    if (els.commandDialog.open) closeCommand();
    else if (!document.querySelector('dialog[open]')) openCommand();
    return;
  }
  if (document.querySelector('dialog[open]')) return;
  if (state.exporting) return;
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (isEditableTarget(e.target)) return;

  if (state.immersive && key === 'Tab') {
    e.preventDefault();
    els.immersiveExit?.focus({ preventScroll: true });
    return;
  }

  if (key === 'Escape') {
    if (state.immersive) {
      e.preventDefault();
      exitImmersive();
      return;
    }
    if (state.tuning) {
      e.preventDefault();
      closeTune({ restoreFocus: true });
      return;
    }
    return;
  }
  if (key === '?') {
    e.preventDefault();
    openShortcuts();
    return;
  }
  if (lower === 'm') {
    e.preventDefault();
    toggleSound();
    return;
  }
  if (lower === 'g') {
    e.preventDefault();
    openArchive();
    return;
  }
  if (!stageRelevant()) return;

  if (key === ' ' || e.code === 'Space') {
    if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea, [role="button"], [contenteditable="true"]')) return;
    e.preventDefault();
    togglePause();
    return;
  }
  if (['1', '2', '3', '4'].includes(key)) {
    e.preventDefault();
    chooseMode(MODE_ORDER[Number(key) - 1]);
    return;
  }
  switch (lower) {
    case 'p':
      e.preventDefault();
      cyclePalette();
      break;
    case 'r':
      e.preventDefault();
      randomizeSeed();
      break;
    case 's':
      e.preventDefault();
      saveCurrent();
      break;
    case 'e':
      e.preventDefault();
      exportCurrent();
      break;
    case 'i':
      e.preventDefault();
      toggleImmersive();
      break;
    default:
      break;
  }
}

/* ── Footer clock ────────────────────────────────────────────────────────── */
function updateClock() {
  try {
    const fmt = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    });
    els.footerClock.textContent = fmt.format(new Date());
  } catch {
    els.footerClock.textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  }
}

/* ── Reveal-on-scroll ────────────────────────────────────────────────────── */
function setupReveal() {
  const targets = $$('.section-head, .plate, .notes__quote, .note, .stats, .craft, .colophon, .plates__foot');
  if (reducedMotion || !('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('is-inview'));
    return;
  }
  targets.forEach((el) => el.classList.add('will-reveal'));
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-inview');
          io.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.06, rootMargin: '0px 0px -6% 0px' }
  );
  targets.forEach((el) => io.observe(el));
}

/* ── Preloader ───────────────────────────────────────────────────────────── */
function setInert(on) {
  [els.topbar, $('#main'), els.footer, els.skipLink].forEach((el) => {
    if (!el) return;
    if (on) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  });
}

let preloaderRaf = 0;
let preloaderSkipHandler = null;

function startPreloader() {
  if (reducedMotion) {
    finishPreloader();
    window.setTimeout(() => showToast(TOASTS.reduced, { iconName: 'info', duration: 3600 }), 450);
    return;
  }
  els.html.classList.add('is-loading');
  setInert(true);
  let fontsReady = false;
  document.fonts?.ready?.then?.(() => {
    fontsReady = true;
  }).catch(() => {
    fontsReady = true;
  });
  window.setTimeout(() => {
    fontsReady = true;
  }, 1600);
  let visited = false;
  try {
    visited = sessionStorage.getItem('lumen.visited') === '1';
  } catch {
    /* noop */
  }
  const minDuration = visited ? 480 : 1050;
  const start = performance.now();
  let skip = false;

  const doSkip = () => {
    if (preloaderDone) return;
    skip = true;
  };
  preloaderSkipHandler = (e) => {
    if (e.type === 'keydown' && (e.metaKey || e.ctrlKey || e.altKey)) return;
    if (e.type === 'keydown') e.preventDefault();
    doSkip();
  };
  els.preloaderSkip.addEventListener('click', preloaderSkipHandler);
  window.addEventListener('keydown', preloaderSkipHandler, { capture: true });

  const cleanup = () => {
    els.preloaderSkip.removeEventListener('click', preloaderSkipHandler);
    window.removeEventListener('keydown', preloaderSkipHandler, { capture: true });
    cancelAnimationFrame(preloaderRaf);
    preloaderRaf = 0;
    preloaderSkipHandler = null;
  };

  const tick = (now) => {
    if (preloaderDone) return;
    const elapsed = now - start;
    const base = clamp(elapsed / minDuration, 0, 1);
    let pct = Math.round((1 - Math.pow(1 - base, 2)) * 100);
    if (!fontsReady) pct = Math.min(pct, 94);
    if (skip) pct = 100;
    els.preloaderNum.textContent = String(pct).padStart(2, '0');
    els.preloaderBar.style.transform = `scaleX(${pct / 100})`;
    if (pct >= 100 && (skip || (elapsed >= minDuration && fontsReady))) {
      els.preloaderLabel.textContent = '显影完成 / READY';
      finishPreloader();
      cleanup();
      return;
    }
    preloaderRaf = requestAnimationFrame(tick);
  };
  preloaderRaf = requestAnimationFrame(tick);
}

function finishPreloader() {
  if (preloaderDone) return;
  preloaderDone = true;
  els.html.classList.remove('is-loading');
  setInert(false);
  els.preloaderNum.textContent = '100';
  els.preloaderBar.style.transform = 'scaleX(1)';
  window.setTimeout(() => {
    els.preloader.classList.add('is-done');
  }, 110);
  window.setTimeout(() => {
    els.preloader.hidden = true;
  }, 1100);
  try {
    sessionStorage.setItem('lumen.visited', '1');
  } catch {
    /* noop */
  }
  booted = true;
  updateScrollState(true);
  window.setTimeout(() => updateScrollState(true), 60);
}

/* ── Event wiring ────────────────────────────────────────────────────────── */
function wireEvents() {
  // Navigation & scrolling.
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => {
    updateScrollState();
    hideCursorRing();
  }, { passive: true });
  window.addEventListener('load', () => updateScrollState(true));
  els.backToTop.addEventListener('click', () => scrollToSection('top'));

  // Header.
  els.soundToggle.addEventListener('click', () => toggleSound());
  els.archiveToggle.addEventListener('click', openArchive);
  els.commandToggle.addEventListener('click', openCommand);

  // Mode controls (delegated).
  for (const root of [els.rail, els.mModeStrip]) {
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      chooseMode(btn.dataset.mode);
    });
  }

  // Palette swatches (delegated).
  for (const root of [els.palettePicker, els.mPalettePicker]) {
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-palette]');
      if (!btn) return;
      applyPalette(btn.dataset.palette);
    });
  }

  // Sliders (input event bubbles).
  document.addEventListener('input', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || !input.dataset.param) return;
    applyParam(input.dataset.param, input.value);
  });

  // Seed & shutter buttons.
  els.randomizeBtn.addEventListener('click', randomizeSeed);
  els.mRandomizeTray.addEventListener('click', randomizeSeed);
  els.mRandomizeSheet.addEventListener('click', randomizeSeed);
  els.saveBtn.addEventListener('click', saveCurrent);
  els.mSaveBtn.addEventListener('click', saveCurrent);
  els.exportBtn.addEventListener('click', exportCurrent);
  els.mExportBtn.addEventListener('click', exportCurrent);
  els.pauseBtn.addEventListener('click', () => togglePause());
  els.mPauseBtn.addEventListener('click', () => togglePause());
  els.immersiveBtn.addEventListener('click', enterImmersive);
  els.mImmersiveBtn.addEventListener('click', enterImmersive);
  els.immersiveExit.addEventListener('click', () => exitImmersive());

  // Tune sheet.
  els.tuneToggle.addEventListener('click', toggleTune);
  els.tuneClose.addEventListener('click', () => closeTune({ restoreFocus: true }));
  document.addEventListener('pointerdown', (e) => {
    if (!state.tuning) return;
    if (e.target instanceof Element && e.target.closest('#tune-sheet, #tune-toggle')) return;
    closeTune();
  }, { capture: true });

  // Plates.
  els.plates.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open-mode]');
    if (!btn) return;
    const mode = btn.dataset.openMode;
    if (!MODES[mode]) return;
    const viaKeyboard = e.detail === 0;
    const cfg = presetFor(mode);
    applyConfig(cfg, { scrollTo: 'workbench', focusMode: true });
    showToast(`已打开印样 · ${MODES[mode].name} ${MODES[mode].en}`, { iconName: 'aperture', duration: 2100 });
    if (viaKeyboard) window.setTimeout(() => focusWorkbenchHeading(), 460);
  });

  // Footer actions.
  $$('[data-open-archive]').forEach((b) => b.addEventListener('click', openArchive));
  $$('[data-open-shortcuts]').forEach((b) => b.addEventListener('click', openShortcuts));
  $$('[data-open-command]').forEach((b) => b.addEventListener('click', openCommand));
  els.footerSound.addEventListener('click', () => toggleSound());

  // Dialogs.
  bindDialog(els.commandDialog);
  bindDialog(els.archiveDialog);
  bindDialog(els.shortcutsDialog);
  els.cmdClose.addEventListener('click', closeCommand);
  els.archiveClose.addEventListener('click', closeArchive);
  els.archiveWorkbench.addEventListener('click', () => {
    closeArchive();
    scrollToSection('workbench');
  });
  els.archiveBody.addEventListener('click', handleArchiveClick);
  els.shortcutsClose.addEventListener('click', () => els.shortcutsDialog.close());

  // Command palette interaction.
  els.cmdInput.addEventListener('input', () => {
    cmdQuery = els.cmdInput.value;
    cmdActive = 0;
    renderCommandList();
  });
  els.cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCommandActive(cmdActive + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCommandActive(cmdActive - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runCommand(cmdActive);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCommand();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setCommandActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setCommandActive(cmdFiltered.length - 1);
    }
  });
  els.cmdList.addEventListener('mousemove', (e) => {
    const item = e.target.closest('.cmd__item');
    if (!item) return;
    const idx = Number(item.dataset.index);
    if (Number.isFinite(idx) && idx !== cmdActive) setCommandActive(idx, false);
  });
  els.cmdList.addEventListener('click', (e) => {
    const item = e.target.closest('.cmd__item');
    if (!item) return;
    runCommand(Number(item.dataset.index));
  });

  // Global pointer / gesture handling.
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerCancel, { passive: true });
  window.addEventListener('blur', () => {
    if (pressState.active) finishPress(null, true);
    hideCursorRing();
    els.cursor.classList.remove('is-pressing');
  });
  document.documentElement.addEventListener('mouseleave', () => {
    hideCursorRing();
    if (pressState.active) finishPress(null, true);
    stage?.pointerLeave?.();
  });
  window.addEventListener('keydown', onGlobalKeydown);

  // Keep focus ring honest when the media queries change.
  reducedMotionQuery.addEventListener?.('change', (e) => {
    reducedMotion = e.matches;
    if (reducedMotion) hideCursorRing();
  });
  finePointerQuery.addEventListener?.('change', (e) => {
    finePointer = e.matches;
    if (!finePointer) hideCursorRing();
  });

  // Pause the light when the tab is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelExposure();
      hideCursorRing();
    }
  });
}

/* ── Boot ────────────────────────────────────────────────────────────────── */
function boot() {
  loadArchive();
  const initial = loadInitialState();
  state.mode = initial.mode;
  state.palette = initial.palette;
  state.seed = initial.seed;
  state.params = initial.params;
  state.paused = reducedMotion;

  buildModeControls();
  buildPalettes();
  buildSliders();
  buildPlates();
  buildNotes();
  buildShortcuts();

  stage = new Stage({
    canvas: els.canvas,
    ghost: els.ghost,
    initial: {
      mode: state.mode,
      palette: state.palette,
      seed: state.seed,
      params: state.params,
      paused: state.paused,
      reduced: reducedMotion,
    },
    onPalette: onPaletteChange,
  });

  syncAllUI();
  updateImmersiveButtons();
  wireEvents();
  setupReveal();

  // Live contact prints for the paper section.
  try {
    previews = new Previews({
      items: MODE_ORDER.map((id) => ({
        mode: id,
        palette: MODES[id].palette,
        seed: MODES[id].seed,
        params: { ...DEFAULT_PARAMS },
        canvas: document.querySelector(`[data-preview="${id}"]`),
      })).filter((it) => it.canvas),
      reducedMotion,
    });
  } catch (err) {
    console.warn('previews unavailable', err);
  }

  // Clock + initial scroll state.
  updateClock();
  clockTimer = window.setInterval(updateClock, 1000);
  updateScrollState(true);

  // A small public handle for inspection / automated checks.
  window.__LUMEN__ = {
    get state() {
      return { ...state, params: { ...state.params } };
    },
    get archive() {
      return archive.map((it) => ({ ...it, params: { ...it.params } }));
    },
    get act() {
      return activeAct;
    },
    get booted() {
      return booted;
    },
    actions: {
      chooseMode,
      applyPalette,
      applySeed,
      applyParam,
      randomizeSeed,
      togglePause,
      toggleSound,
      openArchive,
      openCommand,
      openShortcuts,
      enterImmersive,
      exitImmersive,
      saveCurrent,
      exportCurrent,
    },
  };

  startPreloader();
}

boot();
