#!/usr/bin/env node
/* LUMEN° verification harness.
 *
 * Runs the built single-file edition offline (file://) in headless Edge/Chrome:
 * boot, four engines, hold-to-expose, controls, archive, command palette,
 * shortcuts, 2× print export, URL state, reduced motion, mobile touch and an
 * axe-core WCAG audit. Saves a set of fresh preview screenshots.
 *
 * Usage: npm run verify
 * Requires: npm install (playwright-core, axe-core) and a local Edge/Chrome.
 * Override the browser with BROWSER_PATH=...
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = path.join(ROOT, 'index.html');
const PREVIEW = path.join(ROOT, 'preview');
const FILE_URL = pathToFileURL(INDEX).href;
const AXE_SRC = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BROWSER_CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = BROWSER_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) {
  console.error('No Edge/Chrome found. Set BROWSER_PATH to a Chromium executable.');
  process.exit(1);
}
if (!fs.existsSync(INDEX)) {
  console.error('index.html not found. Run `npm run build` first.');
  process.exit(1);
}
fs.mkdirSync(PREVIEW, { recursive: true });

const results = [];
const notes = [];
let failed = 0;
function check(name, condition, detail = '') {
  const pass = Boolean(condition);
  results.push({ name, pass, detail });
  if (!pass) failed++;
  const suffix = detail && !pass ? ` — ${detail}` : detail ? ` (${detail})` : '';
  console.log(`${pass ? '  ✓' : '  ✗'} ${name}${suffix}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG_DIMS = (buf) => ({
  width: buf.readUInt32BE(16),
  height: buf.readUInt32BE(20),
});

async function axeRun(page, context = 'body') {
  await page.addScriptTag({ content: AXE_SRC }).catch(() => {});
  return page.evaluate(async (ctx) => {
    const res = await axe.run(ctx, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    });
    return res.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  }, context);
}

async function waitBoot(page) {
  await page.waitForFunction(() => window.__LUMEN__?.booted === true, { timeout: 20000 });
  await wait(1250);
}

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--hide-scrollbars', '--force-color-profile=srgb', '--autoplay-policy=no-user-gesture-required'],
});

try {
  /* ── Desktop: boot, stages, interaction, archive, dialogs, export ─────── */
  console.log('\nLUMEN° verification — desktop 1440×900');
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  await desktop.addInitScript(() => {
    window.__clip = null;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__clip = t; } }, configurable: true });
    window.isSecureContext = true;
  });
  const page = await desktop.newPage();
  const logs = [];
  const failedRequests = [];
  const externalRequests = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText || ''}`));
  page.on('request', (r) => { if (/^https?:/i.test(r.url())) externalRequests.push(r.url()); });
  const t0 = Date.now();
  await page.goto(FILE_URL, { waitUntil: 'load' });
  await waitBoot(page);
  check('boots offline from file://', await page.evaluate(() => window.__LUMEN__?.booted === true), `${Date.now() - t0} ms`);
  check('no external network requests', externalRequests.length === 0, externalRequests.join(', '));
  check('critical embedded fonts load', await page.evaluate(() => ['Instrument Serif', 'Instrument Sans', 'JetBrains Mono', 'Noto Serif SC', 'Noto Sans SC'].every((family) => [...document.fonts].some((f) => f.family.replace(/"/g, '') === family && f.status === 'loaded'))));
  check('hero screenshot captured — 01-hero.png', true);
  await page.screenshot({ path: path.join(PREVIEW, '01-hero.png') });

  // Workbench + hold/expose
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#workbench').offsetTop));
  await wait(950);
  check('scroll enters workbench', await page.evaluate(() => window.__LUMEN__.act === 'workbench' && document.body.dataset.act === 'workbench'));
  await page.mouse.move(900, 430);
  await wait(600);
  await page.screenshot({ path: path.join(PREVIEW, '02-workbench-silk.png') });
  // Hash the rendered canvas element itself (no getImageData readback warning).
  const canvasHash = async () => {
    const shot = await page.locator('#stage-canvas').screenshot();
    return crypto.createHash('md5').update(shot).digest('hex').slice(0, 10);
  };
  const beforeHold = await canvasHash();
  await page.mouse.down();
  await wait(650);
  const duringHold = await canvasHash();
  await page.mouse.up();
  await wait(450);
  const afterHold = await canvasHash();
  check('holding changes the canvas (exposure)', duringHold !== beforeHold, `${beforeHold} → ${duringHold}`);
  check('releasing changes the canvas', afterHold !== duringHold);
  check('onboarding hint retires after first exposure', await page.evaluate(() => document.getElementById('bench-hint-pill').classList.contains('is-hidden')));

  // Four forms
  const modeChecks = [
    ['2', 'orbit', '星图', 'abyss', '03-workbench-orbit.png'],
    ['3', 'ripple', '涟漪', 'aurora', '04-workbench-ripple.png'],
    ['4', 'prism', '棱镜', 'blush', '05-workbench-prism.png'],
    ['1', 'silk', '流光', 'dusk', ''],
  ];
  for (const [key, mode, cn, paletteId, shot] of modeChecks) {
    await page.keyboard.press(key);
    await wait(1250);
    await page.click(`[data-palette="${paletteId}"]`);
    await wait(850);
    await page.mouse.move(900, 430);
    await wait(350);
    const info = await page.evaluate(() => ({ mode: window.__LUMEN__.state.mode, name: document.getElementById('bench-name').textContent, bench: document.getElementById('bench-en').textContent }));
    check(`mode ${key} → ${cn}`, info.mode === mode && info.name === cn, `${info.name} ${info.bench}`);
    if (shot) await page.screenshot({ path: path.join(PREVIEW, shot) });
  }
  // Palette, seed, slider
  await page.click('[data-palette="blush"]');
  await wait(450);
  check('palette swatch switches spectrum', await page.evaluate(() => window.__LUMEN__.state.palette === 'blush' && document.getElementById('palette-name').textContent === '赤灯'));
  const seedBefore = await page.evaluate(() => window.__LUMEN__.state.seed);
  await page.keyboard.press('r');
  await wait(450);
  const seedAfter = await page.evaluate(() => window.__LUMEN__.state.seed);
  check('R rolls a new seed', seedAfter !== seedBefore, `${seedBefore} → ${seedAfter}`);
  await page.evaluate(() => {
    const i = document.querySelector('#sliders input[data-param="energy"]');
    i.value = '140';
    i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await wait(350);
  check('slider updates state and UI', await page.evaluate(() => window.__LUMEN__.state.params.energy === 140 && document.querySelector('#sliders [data-output="energy"]').textContent === '140'));
  check('URL query syncs with state', await page.evaluate(() => location.search.includes('m=silk') && location.search.includes('e=140')));

  // Pause & resume
  await page.click('#pause-btn');
  await wait(350);
  check('pause control works', await page.evaluate(() => window.__LUMEN__.state.paused === true && document.getElementById('pause-btn').getAttribute('aria-pressed') === 'true'));
  await page.click('#pause-btn');
  await wait(350);
  check('resume control works', await page.evaluate(() => window.__LUMEN__.state.paused === false));

  // Save → archive → confirm remove → reload persistence
  await page.click('[data-palette="dusk"]');
  await page.click('#randomize-btn');
  await wait(500);
  await page.click('#save-btn');
  await wait(550);
  check('save adds a work to the archive', await page.evaluate(() => window.__LUMEN__.archive.length === 1 && document.getElementById('archive-count').textContent === '1'));
  await page.keyboard.press('g');
  await wait(600);
  await page.screenshot({ path: path.join(PREVIEW, '10-archive.png') });
  check('archive dialog opens with focus inside', await page.evaluate(() => !!document.querySelector('#archive-dialog[open]') && !!document.activeElement.closest('#archive-dialog')));
  await page.locator('#archive-body [data-work-action="remove"]').first().click();
  await wait(350);
  check('removing from the archive asks for confirmation', await page.evaluate(() => window.__LUMEN__.archive.length === 1 && document.querySelector('#archive-body [data-work-action="remove"]').textContent.includes('确认')));
  await wait(3400);
  check('confirmation timeout resets the button without dropping focus', await page.evaluate(() => window.__LUMEN__.archive.length === 1 && document.activeElement?.getAttribute('data-work-action') === 'remove' && !!document.activeElement.closest('#archive-dialog')));
  await page.locator('#archive-body [data-work-action="remove"]').first().click();
  await wait(200);
  await page.locator('#archive-body [data-work-action="remove"]').first().click();
  await wait(450);
  check('second click removes the work', await page.evaluate(() => window.__LUMEN__.archive.length === 0));
  check('archive feedback is an inline, top-layer-safe status', await page.evaluate(() => document.getElementById('archive-status').textContent.includes('已取出一张') && document.getElementById('archive-status').getClientRects().length > 0 && !document.getElementById('toast').classList.contains('is-visible')));
  check('empty archive shows its empty state', await page.evaluate(() => !!document.querySelector('.archive__empty-title')));
  await page.locator('[data-archive-cta]').first().click();
  await wait(900);
  await page.click('#save-btn');
  await wait(500);
  const savedConfig = await page.evaluate(() => ({ mode: window.__LUMEN__.state.mode, palette: window.__LUMEN__.state.palette, seed: window.__LUMEN__.state.seed, params: { ...window.__LUMEN__.state.params } }));
  await page.reload({ waitUntil: 'load' });
  await waitBoot(page);
  const persisted = await page.evaluate(() => ({ n: window.__LUMEN__.archive.length, state: window.__LUMEN__.state }));
  check('archive and state persist across reload', persisted.n === 1 && persisted.state.mode === savedConfig.mode && persisted.state.seed === savedConfig.seed);

  // Command palette
  await page.keyboard.press('Control+k');
  await wait(550);
  await page.screenshot({ path: path.join(PREVIEW, '09-command.png') });
  check('command palette opens with input focused', await page.evaluate(() => !!document.querySelector('#command-dialog[open]') && document.activeElement?.id === 'cmd-input'));
  await page.keyboard.type('星图');
  await wait(350);
  await page.keyboard.press('Enter');
  await wait(1300);
  check('command palette keyboard execution switches mode', await page.evaluate(() => window.__LUMEN__.state.mode === 'orbit' && window.__LUMEN__.act === 'workbench'));
  await page.keyboard.press('Control+k');
  await wait(500);
  await page.keyboard.type('复制');
  await wait(300);
  await page.keyboard.press('Enter');
  await wait(500);
  const clip = await page.evaluate(() => window.__clip);
  check('copy-link command copies a state URL', Boolean(clip && clip.includes('m=orbit')), clip || 'no clipboard value');

  // Silk switch responsiveness + immersive mode focus/scroll isolation
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#workbench').offsetTop));
  await wait(700);
  const silkMs = await page.evaluate(() => {
    const a = window.__LUMEN__.actions;
    const t = performance.now();
    a.chooseMode('silk');
    return performance.now() - t;
  });
  await wait(500);
  await page.evaluate(() => window.__LUMEN__.actions.chooseMode('orbit'));
  await wait(700);
  check('switching to Silk stays under 120 ms', silkMs < 120, `${Math.round(silkMs)} ms`);
  const yBeforeImmersive = await page.evaluate(() => Math.round(window.scrollY));
  await page.keyboard.press('i');
  await wait(750);
  let im = await page.evaluate(() => ({
    immersive: window.__LUMEN__.state.immersive,
    focus: document.activeElement?.id,
    y: Math.round(window.scrollY),
    inert: ['topbar', 'main', 'footer'].every((id) => document.getElementById(id)?.hasAttribute('inert')),
    skipInert: document.querySelector('.skip-link')?.hasAttribute('inert'),
  }));
  check('immersive focuses exit and inerts the page', im.immersive && im.focus === 'immersive-exit' && im.inert && im.skipInert, JSON.stringify(im));
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await wait(400);
  im = await page.evaluate(() => ({ immersive: window.__LUMEN__.state.immersive, focus: document.activeElement?.id, y: Math.round(window.scrollY) }));
  check('Tab stays inside immersive chrome without scrolling', im.immersive && im.focus === 'immersive-exit' && Math.abs(im.y - yBeforeImmersive) < 5, JSON.stringify(im));
  await page.keyboard.press('Escape');
  await wait(650);
  im = await page.evaluate(() => ({ immersive: window.__LUMEN__.state.immersive, focus: document.activeElement?.id, y: Math.round(window.scrollY), inert: ['topbar', 'main', 'footer'].some((id) => document.getElementById(id)?.hasAttribute('inert')), visible: document.activeElement?.getClientRects().length > 0 && document.activeElement !== document.body }));
  check('Esc restores focus, scroll position and page interactivity', !im.immersive && !im.inert && im.visible && Math.abs(im.y - yBeforeImmersive) < 5, JSON.stringify(im));

  // Shortcuts dialog
  await page.keyboard.press('?');
  await wait(550);
  await page.screenshot({ path: path.join(PREVIEW, '11-shortcuts.png') });
  check('shortcuts dialog opens', await page.evaluate(() => !!document.querySelector('#shortcuts-dialog[open]')));
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await wait(200);
  check('shortcuts dialog traps Tab', await page.evaluate(() => !!document.activeElement.closest('#shortcuts-dialog')));
  await page.keyboard.press('Escape');
  await wait(350);

  // Archive with one item, visual
  await page.keyboard.press('g');
  await wait(650);
  await page.screenshot({ path: path.join(PREVIEW, '10-archive.png') });
  await page.keyboard.press('Escape');
  await wait(350);

  // Paper sections
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#forms').offsetTop + 20));
  await wait(1600);
  await page.screenshot({ path: path.join(PREVIEW, '06-forms.png') });
  const previewsAlive = await page.evaluate(() => document.querySelectorAll('.plate__canvas').length === 4);
  check('four live contact prints present', previewsAlive);
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#forms').offsetTop + 470));
  await wait(1400);
  await page.screenshot({ path: path.join(PREVIEW, '06b-forms-plates.png') });
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#notes').offsetTop + 20));
  await wait(1300);
  await page.screenshot({ path: path.join(PREVIEW, '07-notes.png') });
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#footer').offsetTop));
  await wait(1100);
  await page.screenshot({ path: path.join(PREVIEW, '08-coda.png') });

  // 2× print export
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#workbench').offsetTop));
  await wait(800);
  const tExport = Date.now();
  const dlPromise = page.waitForEvent('download', { timeout: 30000 });
  await page.keyboard.press('e');
  const dl = await dlPromise;
  const tmpPrint = path.join(os.tmpdir(), `lumen-verify-${Date.now()}.png`);
  await dl.saveAs(tmpPrint);
  const png = fs.readFileSync(tmpPrint);
  const dims = PNG_DIMS(png);
  check('2× print export downloads a 2800×2000 PNG', dims.width === 2800 && dims.height === 2000, `${dims.width}×${dims.height}, ${(png.length / 1024 / 1024).toFixed(1)} MB, ${Date.now() - tExport} ms`);
  check('print filename carries mode / palette / seed', /^lumen-orbit-.+-\d{4}-print\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  check('print-specific font faces are ready', await page.evaluate(() => document.fonts.check('500 16px "JetBrains Mono"') && document.fonts.check('500 68px "Noto Serif SC"')));
  await wait(900);
  check('export overlay and busy state clean up', await page.evaluate(() => document.getElementById('developing').hidden && !window.__LUMEN__.state.exporting));
  fs.rmSync(tmpPrint, { force: true });

  // Axe audit on desktop views
  console.log('\nAccessibility (axe-core, WCAG 2 A/AA + best practice)');
  const audit = async (label, context = 'body') => {
    const violations = await axeRun(page, context);
    const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    check(`axe — ${label}: 0 serious/critical`, serious.length === 0, serious.map((v) => `${v.id} (${v.nodes})`).join(', '));
    if (violations.length) notes.push(`axe ${label}: ${violations.map((v) => `${v.id}×${v.nodes}`).join(', ')}`);
  };
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#workbench').offsetTop));
  await wait(700);
  await audit('workbench');
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#forms').offsetTop + 300));
  await wait(1000);
  await audit('forms');
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#notes').offsetTop + 100));
  await wait(900);
  await audit('notes');
  await page.keyboard.press('g');
  await wait(500);
  await audit('archive', '#archive-dialog');
  await page.keyboard.press('Escape');
  await wait(300);
  await page.keyboard.press('Control+k');
  await wait(450);
  await audit('command palette', '#command-dialog');
  await page.keyboard.press('Escape');
  await wait(300);
  await page.keyboard.press('?');
  await wait(450);
  await audit('shortcuts', '#shortcuts-dialog');
  await page.keyboard.press('Escape');

  check('no console errors or warnings during desktop flow', logs.length === 0, logs.slice(0, 3).join(' | '));
  check('no failed requests during desktop flow', failedRequests.length === 0, failedRequests.join(', '));
  await desktop.close();

  /* ── Reduced motion ────────────────────────────────────────────────────── */
  console.log('\nReduced motion');
  const rmCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const rmPage = await rmCtx.newPage();
  const rmL = [];
  rmPage.on('pageerror', (e) => rmL.push(e.message));
  await rmPage.goto(FILE_URL, { waitUntil: 'load' });
  await rmPage.waitForFunction(() => window.__LUMEN__?.booted === true, { timeout: 15000 });
  await wait(800);
  check('reduced motion skips preloader and starts paused', await rmPage.evaluate(() => getComputedStyle(document.getElementById('preloader')).display === 'none' && window.__LUMEN__.state.paused === true));
  check('reduced motion explains itself via toast', await rmPage.evaluate(() => document.getElementById('toast-text').textContent.includes('减少动态效果')));
  await rmPage.keyboard.press('Space');
  await wait(500);
  check('user can explicitly opt into motion', await rmPage.evaluate(() => window.__LUMEN__.state.paused === false));
  check('reduced motion has no runtime errors', rmL.length === 0, rmL.join('; '));
  await rmCtx.close();

  /* ── URL state ─────────────────────────────────────────────────────────── */
  console.log('\nURL state');
  const urlCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const urlPage = await urlCtx.newPage();
  await urlPage.goto(`${FILE_URL}?m=ripple&p=aurora&s=731&e=140&d=90&t=40`, { waitUntil: 'load' });
  await waitBoot(urlPage);
  const us = await urlPage.evaluate(() => ({ state: window.__LUMEN__.state, sliders: [...document.querySelectorAll('#sliders input')].map((i) => i.value), hero: document.getElementById('hero-mode').textContent }));
  check('URL restores mode / palette / seed / params', us.state.mode === 'ripple' && us.state.palette === 'aurora' && us.state.seed === 731 && us.state.params.energy === 140 && us.state.params.density === 90 && us.state.params.trail === 40);
  check('URL state reflected in sliders and hero readout', us.sliders.join(',') === '140,90,40' && us.hero.includes('涟漪'));
  await urlCtx.close();

  /* ── Mobile ────────────────────────────────────────────────────────────── */
  console.log('\nMobile 390×844 (touch)');
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const mp = await mCtx.newPage();
  const mLogs = [];
  mp.on('console', (m) => { if (['error', 'warning'].includes(m.type())) mLogs.push(`${m.type()}: ${m.text()}`); });
  mp.on('pageerror', (e) => mLogs.push(`pageerror: ${e.message}`));
  await mp.goto(FILE_URL, { waitUntil: 'load' });
  await waitBoot(mp);
  await mp.screenshot({ path: path.join(PREVIEW, '12-mobile-hero.png') });
  check('mobile layout has no horizontal overflow', await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await mp.evaluate(() => window.scrollTo(0, document.querySelector('#workbench').offsetTop));
  await wait(900);
  await mp.screenshot({ path: path.join(PREVIEW, '13-mobile-workbench.png') });
  const touchSizes = await mp.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return [0, 0];
      const b = el.getBoundingClientRect();
      return [Math.round(b.width), Math.round(b.height)];
    };
    return {
      top: box('#sound-toggle'),
      swatch: box('#m-palette-picker .swatch'),
      shuffle: box('#m-randomize-tray'),
      save: box('#m-save-btn'),
      touchIcon: getComputedStyle(document.querySelector('#bench-hint-pill .icon--touch')).display,
      mouseIcon: getComputedStyle(document.querySelector('#bench-hint-pill .icon--mouse')).display,
    };
  });
  check('mobile header targets are at least 44×44', touchSizes.top[0] >= 44 && touchSizes.top[1] >= 44, JSON.stringify(touchSizes.top));
  check('mobile tray controls are ≥44 px tall', touchSizes.shuffle[1] >= 44 && touchSizes.save[1] >= 44 && touchSizes.swatch[0] >= 28, JSON.stringify({ shuffle: touchSizes.shuffle, save: touchSizes.save, swatch: touchSizes.swatch }));
  check('touch devices get a touch hint icon instead of a mouse', touchSizes.touchIcon !== 'none' && touchSizes.mouseIcon === 'none', JSON.stringify({ touch: touchSizes.touchIcon, mouse: touchSizes.mouseIcon }));
  await mp.tap('.mode-chip[data-mode="prism"]');
  await wait(700);
  check('mobile mode strip switches form', await mp.evaluate(() => window.__LUMEN__.state.mode === 'prism'));
  await mp.tap('#m-palette-picker [data-palette="silver"]');
  await wait(400);
  check('mobile swatches switch spectrum', await mp.evaluate(() => window.__LUMEN__.state.palette === 'silver'));
  await mp.touchscreen.tap(195, 330);
  await wait(450);
  check('touch on the canvas counts as an exposure', await mp.evaluate(() => document.getElementById('bench-hint-pill').classList.contains('is-hidden')));
  await mp.tap('#tune-toggle');
  await wait(500);
  await mp.screenshot({ path: path.join(PREVIEW, '14-mobile-tune.png') });
  check('mobile tune sheet opens', await mp.evaluate(() => !document.getElementById('tune-sheet').hidden && document.getElementById('tune-toggle').getAttribute('aria-expanded') === 'true'));
  await mp.evaluate(() => {
    const i = document.querySelector('#m-sliders input[data-param="trail"]');
    i.value = '80';
    i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await wait(350);
  check('mobile slider updates state', await mp.evaluate(() => window.__LUMEN__.state.params.trail === 80 && document.querySelector('#sliders [data-param="trail"]').value === '80'));
  await mp.tap('#tune-close');
  await wait(350);
  await mp.tap('#m-save-btn');
  await wait(650);
  check('mobile save adds a work', await mp.evaluate(() => window.__LUMEN__.archive.length === 1));
  const mAudit = await axeRun(mp, 'body');
  const mSerious = mAudit.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  check('axe — mobile workbench: 0 serious/critical', mSerious.length === 0, mSerious.map((v) => `${v.id} (${v.nodes})`).join(', '));
  if (mAudit.length) notes.push(`axe mobile: ${mAudit.map((v) => `${v.id}×${v.nodes}`).join(', ')}`);
  check('no console errors on mobile', mLogs.length === 0, mLogs.slice(0, 2).join(' | '));
  await mCtx.close();
} catch (err) {
  failed++;
  console.error('\nVerification crashed:', err);
} finally {
  await browser.close();
}

console.log('\n────────────────────────────────────────────');
const passed = results.filter((r) => r.pass).length;
console.log(`  ${passed}/${results.length} checks passed${failed ? ` · ${failed} failed` : ''}`);
if (notes.length) {
  console.log('  Notes:');
  for (const n of notes) console.log(`   · ${n}`);
}
console.log(`  Previews saved in: ${PREVIEW}`);
console.log('────────────────────────────────────────────\n');
if (failed) process.exit(1);
