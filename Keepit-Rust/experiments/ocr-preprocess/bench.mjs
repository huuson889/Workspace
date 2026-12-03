// OCR pre-processing benchmark (run in a real browser; see README.md of Keepit-Rust).
// JS side = the production functions from Keepit-OCR/vendor/ocr/image-preprocess.mjs.
// Rust side = the same canvas steps in JS, with only the pixel loops replaced by keepit-image.
// Every Rust output is compared byte-for-byte with the JS output before timing.
const q = new URLSearchParams(location.search);
const VENDOR = q.get('vendor') || '../../../Keepit-OCR/vendor/ocr/';
const RUNS = Math.max(3, +q.get('runs') || 7);
const out = document.getElementById('out');
const lines = [];
const log = s => { lines.push(s); out.textContent = lines.join('\n'); };

const { imageVariant, preprocessV6 } = await import(new URL('image-preprocess.mjs', new URL(VENDOR, location.href)).href);
const scalar = await import('./pkg/keepit_image.js'); await scalar.default();
const simd = await import('./pkg-simd/keepit_image.js').then(async m => (await m.default(), m)).catch(() => null);

// ---------------------------------------------------------------- Rust-backed copies
// Identical canvas operations to image-preprocess.mjs; only the loops call WASM.
function variantRust(w, src, kind) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
  const p = x.getImageData(0, 0, c.width, c.height);
  if (kind !== 'gray') throw new Error('only gray is ported');
  w.grayOtsu(p.data);
  x.putImageData(p, 0, 0); return c;
}
function v6Rust(w, img) {
  const scale = Math.min(3, Math.max(1, 1800 / Math.min(img.width, img.height)));
  const boundedScale = Math.min(scale, Math.sqrt(20000000 / (img.width * img.height)));
  const W = Math.max(1, Math.round(img.width * boundedScale)), H = Math.max(1, Math.round(img.height * boundedScale));
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H);
  w.v6Binarize(px.data);
  ctx.putImageData(px, 0, 0); return canvas;
}
// Canvas-only cost (same draw/get/put, no pixel loop) → loop time = total − this.
function canvasOnlyGray(src) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
  const p = x.getImageData(0, 0, c.width, c.height); x.putImageData(p, 0, 0); return c;
}
function canvasOnlyV6(img) {
  const scale = Math.min(3, Math.max(1, 1800 / Math.min(img.width, img.height)));
  const b = Math.min(scale, Math.sqrt(20000000 / (img.width * img.height)));
  const W = Math.max(1, Math.round(img.width * b)), H = Math.max(1, Math.round(img.height * b));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, W, H);
  const p = x.getImageData(0, 0, W, H); x.putImageData(p, 0, 0); return c;
}

// ---------------------------------------------------------------- test images (synthetic, no user data)
function makeImage(w, h, { dark = false, seed = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, dark ? '#1b1f2a' : '#f4efe4'); g.addColorStop(1, dark ? '#2c3444' : '#d9d2c3');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  x.fillStyle = dark ? '#e9e9e9' : '#1a1a1a';
  const size = Math.round(h / 40);
  x.font = `${size}px serif`;
  for (let y = size * 2; y < h - size; y += size * 1.6) {
    let line = ''; while (line.length < w / (size * 0.55)) line += ['Keepit', 'OCR', 'đọc', 'tiếng', 'Việt', 'the', 'quick', 'brown', 'fox', '2026', 'page'][Math.floor(rnd() * 11)] + ' ';
    x.fillText(line, size, y);
  }
  const p = x.getImageData(0, 0, w, h), d = p.data; // sensor-like noise
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 24; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(p, 0, 0); return c;
}

const bytes = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
function same(a, b) { if (a.width !== b.width || a.height !== b.height) return false; const x = bytes(a), y = bytes(b); if (x.length !== y.length) return false; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; }
const median = a => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
async function time(fn) { for (let i = 0; i < 2; i++) { const c = await fn(); c.width = c.height = 0; } const t = []; for (let i = 0; i < RUNS; i++) { const s = performance.now(); const c = await fn(); t.push(performance.now() - s); c.width = c.height = 0; } return median(t); }
const f = n => n.toFixed(1).padStart(8);

log(`${navigator.userAgent}\nruns=${RUNS} (median after 2 warm-ups), simd=${!!simd}\n`);
const cases = [
  { name: 'photo 1600×1200 (v6 upscales to 2400×1800)', img: makeImage(1600, 1200, { seed: 3 }) },
  { name: 'dark photo 1600×1200', img: makeImage(1600, 1200, { dark: true, seed: 5 }) },
  { name: 'scan A4 300dpi 2480×3508', img: makeImage(2480, 3508, { seed: 7 }) },
];
const result = { ua: navigator.userAgent, runs: RUNS, rows: [] };
log('case / step'.padEnd(52) + '   JS ms  Rust ms  RustSIMD   canvas-only   loop JS→Rust');
for (const { name, img } of cases) {
  for (const step of ['gray', 'v6']) {
    const js = step === 'gray' ? () => imageVariant(img, 'gray') : () => preprocessV6(img);
    const rs = w => step === 'gray' ? () => variantRust(w, img, 'gray') : () => v6Rust(w, img);
    const base = step === 'gray' ? () => canvasOnlyGray(img) : () => canvasOnlyV6(img);
    const ref = await js();
    const okScalar = same(ref, await rs(scalar)()), okSimd = simd ? same(ref, await rs(simd)()) : null;
    if (!okScalar || okSimd === false) { log(`FAIL ${name} ${step}: output differs (scalar=${okScalar}, simd=${okSimd})`); continue; }
    const tj = await time(js), tr = await time(rs(scalar)), ts = simd ? await time(rs(simd)) : NaN, tb = await time(base);
    const loopJs = Math.max(0, tj - tb), loopRs = Math.max(0, Math.min(tr, ts || tr) - tb);
    result.rows.push({ case: name, step, jsMs: +tj.toFixed(2), rustMs: +tr.toFixed(2), rustSimdMs: +ts.toFixed(2), canvasOnlyMs: +tb.toFixed(2) });
    log(`${(name + ' · ' + step).padEnd(52)}${f(tj)}${f(tr)}${f(ts)}${f(tb).padStart(13)}   ${loopJs.toFixed(1)}→${loopRs.toFixed(1)} ms`);
  }
}
log('\nAll Rust outputs byte-identical to JS: ' + (lines.some(l => l.startsWith('FAIL')) ? 'NO' : 'YES'));

// ---------------------------------------------------------------- Tesseract, for scale
if (q.get('tess') !== '0') {
  try {
    log('\nTesseract (vendor tess-v9, eng, psm 3) on the 1600×1200 photo, for scale:');
    await import(new URL('tess-v9/tesseract.min.js', new URL(VENDOR, location.href)).href).catch(() => null);
    if (!globalThis.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('tess-v9/tesseract.min.js', new URL(VENDOR, location.href)).href; s.onload = ok; s.onerror = no; document.head.append(s); });
    const a = p => new URL(p, new URL(VENDOR, location.href)).href;
    let t0 = performance.now();
    const worker = await Tesseract.createWorker(['eng'], 1, { workerPath: a('tess-v9/worker.min.js'), corePath: a('tess-v9/core/'), langPath: a('tess-v9-data/'), workerBlobURL: false, cacheMethod: 'none', gzip: false });
    const init = performance.now() - t0;
    await worker.setParameters({ tessedit_pageseg_mode: '3' });
    const blob = c => new Promise(ok => c.toBlob(ok, 'image/png'));
    const img = await blob(cases[0].img), recog = [];
    for (let i = 0; i < 2; i++) { t0 = performance.now(); await worker.recognize(img); recog.push(performance.now() - t0); }
    const v6img = await blob(await preprocessV6(cases[0].img)); t0 = performance.now(); await worker.recognize(v6img); const recogV6 = performance.now() - t0;
    await worker.terminate();
    result.tesseract = { initMs: Math.round(init), recognizeMs: recog.map(Math.round), recognizeV6Ms: Math.round(recogV6) };
    log(`  init ${init.toFixed(0)} ms · recognize raw ${recog.map(x => x.toFixed(0)).join(' / ')} ms · recognize v6 image ${recogV6.toFixed(0)} ms`);
  } catch (e) { log('  Tesseract skipped: ' + (e && e.message || e)); }
}
log('\nJSON ' + JSON.stringify(result));
document.title = 'ocr-bench-done';
