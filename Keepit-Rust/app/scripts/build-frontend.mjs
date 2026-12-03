#!/usr/bin/env node
// Assembles app/dist from the UNCHANGED extension sources (Keepit-OCR) for Tauri.
//  * copies manifest, pages, js, css, assets, licenses and vendor (OCR/PDF/Office libs);
//  * injects host/keepit-host.js as the first script of every extension page;
//  * generates host/background.html from manifest.background.scripts;
//  * applies the same small HTTP-adapter edits the QA harness uses, on the COPY only.
// Usage: node scripts/build-frontend.mjs   (env KEEPIT_OCR=<path> to override the source)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, '..');
const SRC = path.resolve(process.env.KEEPIT_OCR || path.join(APP, '../../Keepit-OCR'));
const DIST = path.join(APP, 'dist');
const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
for (const item of ['manifest.json', 'pages', 'js', 'css', 'assets', 'licenses', 'vendor', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'PRIVACY-POLICY.md']) {
  const from = path.join(SRC, item);
  if (fs.existsSync(from)) fs.cpSync(from, path.join(DIST, item), { recursive: true });
  else if (item === 'vendor') console.warn('! Keepit-OCR/vendor is missing (sparse checkout?). PDF/Office/OCR will not work. Run: python tools/workspace.py hydrate ocr-assets');
}
fs.mkdirSync(path.join(DIST, 'host'), { recursive: true });
// Chromium extension ID derived from manifest.key (same ID as the unpacked extension).
const extensionId = manifest.key ? [...createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)].map(c => String.fromCharCode(97 + parseInt(c, 16))).join('') : '';
fs.writeFileSync(path.join(DIST, 'host/keepit-host.js'), fs.readFileSync(path.join(APP, 'host/keepit-host.js'), 'utf8').replaceAll('__KEEPIT_EXTENSION_ID__', extensionId));

const HOST_TAG = '<script src="/host/keepit-host.js"></script>';
let pages = 0;
for (const name of fs.readdirSync(path.join(DIST, 'pages'))) {
  if (!name.endsWith('.html')) continue;
  const file = path.join(DIST, 'pages', name);
  const html = fs.readFileSync(file, 'utf8');
  if (!/<head[^>]*>/i.test(html)) throw new Error('No <head> in ' + name);
  fs.writeFileSync(file, html.replace(/<head([^>]*)>/i, m => m + HOST_TAG));
  pages++;
}

const scripts = manifest.background?.scripts || [];
if (!scripts.length) throw new Error('manifest.background.scripts is empty');
fs.writeFileSync(path.join(DIST, 'host/background.html'), `<!doctype html>
<html><head><meta charset="utf-8"><title>Keepit background</title>
${HOST_TAG}
${scripts.map(s => `<script src="/${s.replace(/^\/+/, '')}"></script>`).join('\n')}
</head><body></body></html>
`);

fs.writeFileSync(path.join(DIST, 'index.html'), `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Keepit</title><script>location.replace('/pages/dashboard.html' + location.search + location.hash);</script>
</head><body></body></html>
`);

// The extension checks its own protocol in two adapters; the app is an extension-equivalent context.
const patches = [
  ['js/dashboard/documents-context.js',
    "if (location.protocol !== 'chrome-extension:' && location.protocol !== 'moz-extension:') return;",
    "if (!globalThis.__KEEPIT_APP__ && location.protocol !== 'chrome-extension:' && location.protocol !== 'moz-extension:') return;"],
  ['js/content/keepit-bar.js', /\/\^\(chrome\|moz\)-extension:\$\/\.test\(location\.protocol\)/g,
    '(globalThis.__KEEPIT_APP__||/^(chrome|moz)-extension:$/.test(location.protocol))'],
];
for (const [rel, from, to] of patches) {
  const file = path.join(DIST, rel);
  const text = fs.readFileSync(file, 'utf8');
  const next = text.replace(from, to);
  if (next === text) throw new Error(`Adapter patch no longer matches ${rel}; review it against the current source.`);
  fs.writeFileSync(file, next);
}

console.log(`Keepit app frontend ${manifest.version} (id ${extensionId || 'none'}): ${pages} pages, ${scripts.length} background scripts → ${path.relative(process.cwd(), DIST)}`);
