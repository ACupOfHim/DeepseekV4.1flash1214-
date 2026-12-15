#!/usr/bin/env node
/* Builds the single-file, offline edition of LUMEN°.
 * - bundles src/main.js with esbuild (IIFE)
 * - inlines the stylesheet, every font and the grain texture as data URIs
 * - writes the final standalone index.html at the project root
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'index.html');

const MIME = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

function inlineAssetUrls(css) {
  let inlined = 0;
  const result = css.replace(/url\((['"]?)(\.\.\/assets\/[^)'"]+)\1\)/g, (match, _q, rel) => {
    const file = path.resolve(SRC, rel);
    if (!fs.existsSync(file)) throw new Error(`Missing asset referenced from CSS: ${rel}`);
    const mime = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const b64 = fs.readFileSync(file).toString('base64');
    inlined++;
    return `url("data:${mime};base64,${b64}")`;
  });
  return { css: result, inlined };
}

async function main() {
  const t0 = Date.now();
  const template = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  let css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8');
  const { css: withAssets, inlined } = inlineAssetUrls(css);

  const jsResult = await build({
    entryPoints: [path.join(SRC, 'main.js')],
    bundle: true,
    format: 'iife',
    minify: true,
    target: ['es2020'],
    charset: 'utf8',
    legalComments: 'none',
    write: false,
    logLevel: 'silent',
  });
  const js = jsResult.outputFiles[0].text;
  const cssMin = (await transform(withAssets, { loader: 'css', minify: true, target: 'chrome100' })).code;

  if (!template.includes('<link rel="stylesheet" href="./styles.css">')) throw new Error('CSS link placeholder not found');
  if (!template.includes('<script type="module" src="./main.js"></script>')) throw new Error('JS script placeholder not found');

  let html = template
    .replace('<link rel="stylesheet" href="./styles.css">', () => `<style>\n${cssMin}\n</style>`)
    .replace('<script type="module" src="./main.js"></script>', () => `<script>\n${js}\n</script>`);

  const banner = `<!--
  LUMEN° 流明 — 光学暗房 / The Optical Darkroom
  Built from source in /src by scripts/build.mjs — single file, offline, zero external requests.
  4 generative engines · Web Audio · 2× print export · ${inlined} embedded assets · built ${new Date().toISOString().slice(0, 10)}
-->\n`;
  html = banner + html;

  // Sanity: no lingering external resource references.
  const externalRefs = [...html.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+)["']/g)].map((m) => m[1]);
  if (externalRefs.length) throw new Error(`Unexpected external references: ${externalRefs.join(', ')}`);

  fs.writeFileSync(OUT, html, 'utf8');
  const bytes = Buffer.byteLength(html, 'utf8');
  const gz = zlib.gzipSync(html, { level: 9 }).length;
  const fontCount = fs.readdirSync(path.join(ROOT, 'assets/fonts')).filter((f) => f.endsWith('.woff2')).length;
  console.log('\n  LUMEN° built → index.html');
  console.log(`  size       ${(bytes / 1024).toFixed(0)} KB (${(gz / 1024).toFixed(0)} KB gzip)`);
  console.log(`  js         ${(Buffer.byteLength(js) / 1024).toFixed(0)} KB`);
  console.log(`  css        ${(Buffer.byteLength(cssMin) / 1024).toFixed(0)} KB`);
  console.log(`  assets     ${inlined} embedded URLs · ${fontCount} font files`);
  console.log(`  time       ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
