#!/usr/bin/env node
/* Rebuilds the Noto Serif SC / Noto Sans SC subsets from the exact characters
 * used in the project (Google Fonts `text=` subsetting). Latin fonts are
 * vendored from Fontsource and do not need to be fetched.
 *
 * Usage: npm run fonts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'assets', 'fonts');

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(html|js|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(SRC);
let text = '';
for (const f of files) text += '\n' + fs.readFileSync(f, 'utf8');

// Keep every non-ASCII character that could appear in the UI, plus basic ASCII.
const chars = new Set();
for (const ch of text) {
  if (ch === '\n' || ch === '\r' || ch === '\t') continue;
  if (/[\x20-\x7E\u00A0-\u024F\u2000-\u206F\u2190-\u21FF\u2300-\u23FF\u25A0-\u27BF\u3000-\u9FFF\uFF00-\uFFEF]/.test(ch)) chars.add(ch);
}
const subset = [...chars].sort().join('');
console.log(`Subsetting ${chars.size} characters for Noto SC…`);

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function fetchFamily(family, weights, outBase) {
  const range = `${weights[0]}..${weights[weights.length - 1]}`;
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${range}&display=swap&text=${encodeURIComponent(subset)}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${family}: HTTP ${res.status}`);
  const css = await res.text();
  const blocks = [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)].map((m) => m[1]);
  let count = 0;
  for (const block of blocks) {
    const wm = block.match(/font-weight:\s*([\d ]+)/);
    const um = block.match(/url\((https:[^)]+)\)/);
    if (!wm || !um) continue;
    const buf = Buffer.from(await (await fetch(um[1], { headers: { 'User-Agent': UA } })).arrayBuffer());
    // One variable subset covers the whole 400..500 range.
    const file = path.join(OUT, `${outBase}.woff2`);
    fs.writeFileSync(file, buf);
    console.log(`  ${path.basename(file)}  ${(buf.length / 1024).toFixed(1)} KB`);
    count++;
  }
  if (!count) throw new Error(`${family}: no font faces found`);
}

fs.mkdirSync(OUT, { recursive: true });
try {
  await fetchFamily('Noto Serif SC', [400, 500], 'NotoSerifSC');
  await fetchFamily('Noto Sans SC', [400, 500], 'NotoSansSC');
  console.log('Done. Run `npm run build` to re-inline the new subsets.');
} catch (err) {
  console.error('Font fetch failed:', err.message);
  console.error('The previously vendored subsets in assets/fonts are untouched if the failure happened before writing.');
  process.exitCode = 1;
}
