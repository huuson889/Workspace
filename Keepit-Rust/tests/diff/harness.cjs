'use strict';
// Loads the production JS modules (reference) and the Rust/WASM core side by side.
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const OCR = process.env.KEEPIT_OCR || path.resolve(ROOT, '../Keepit-OCR');

function loadReference() {
  // The JS modules are classic IIFEs that publish on globalThis (same realm, so
  // the `Object.getPrototypeOf(value) === Object.prototype` checks behave normally).
  for (const file of ['js/core/sync-payload.js', 'js/core/sync-merge.js']) require(path.join(OCR, file));
  return { P: globalThis.KeepitSyncPayload, M: globalThis.KeepitSyncMerge };
}

// ENGINE=shadow|rust: the "Rust" side becomes the extension's own routed globals
// (core-engine.js + js/core/wasm glue/adapter/optimised .wasm), exactly as the background loads them.
let engine = null;
function loadRouted(mode) {
  const fs = require('fs'), vm = require('vm');
  for (const file of ['js/core/sync-payload.js', 'js/core/sync-merge.js']) delete require.cache[require.resolve(path.join(OCR, file))];
  const saved = { P: globalThis.KeepitSyncPayload, M: globalThis.KeepitSyncMerge };
  const listeners = [];
  globalThis.browser = {
    runtime: { getURL: p => path.join(OCR, p) },
    storage: { local: { get: async () => ({ keepitCoreEngine: mode }), set: async () => {} }, onChanged: { addListener: fn => listeners.push(fn) } },
  };
  for (const file of ['js/core/wasm/keepit_wasm.js', 'js/core/wasm/keepit-core.js']) vm.runInThisContext(fs.readFileSync(path.join(OCR, file), 'utf8'), { filename: file });
  vm.runInThisContext('wasm_bindgen.initSync({ module: require("fs").readFileSync(' + JSON.stringify(path.join(OCR, 'js/core/wasm/keepit_wasm_bg.wasm')) + ') })')
  vm.runInThisContext(fs.readFileSync(path.join(OCR, 'js/core/core-engine.js'), 'utf8'), { filename: 'core-engine.js' });
  for (const fn of listeners) fn({ keepitCoreEngine: { newValue: mode } }, 'local');
  engine = globalThis.KeepitCoreEngine;
  if (!engine.status().loaded) throw new Error('core-engine did not load the WASM');
  for (const file of ['js/core/sync-payload.js', 'js/core/sync-merge.js']) require(path.join(OCR, file));
  const routed = { payload: globalThis.KeepitSyncPayload, merge: globalThis.KeepitSyncMerge };
  globalThis.KeepitSyncPayload = saved.P; globalThis.KeepitSyncMerge = saved.M;
  process.on('exit', code => {
    const s = engine.status();
    const ok = s.mode === mode && s.loaded && s.mismatches === 0 && s.rustErrors === 0 && s.calls > 0;
    console.log(`${ok ? 'PASS' : 'FAIL'} core-engine[${mode}]: ${s.calls} routed calls, ${s.mismatches} mismatches, ${s.rustErrors} WASM errors`);
    if (!ok) { console.log(JSON.stringify(s.last)); process.exitCode = 1; }
  });
  return routed;
}

function loadRust() {
  if (process.env.ENGINE) {
    globalThis.require = require;
    const routed = loadRouted(process.env.ENGINE);
    const direct = require(path.join(ROOT, 'js/keepit-core.js')).install(require(path.join(ROOT, 'wasm-pkg/node/keepit_wasm.js')));
    return { version: direct.version, payload: routed.payload, merge: routed.merge, outbox: direct.outbox };
  }
  const bindings = require(path.join(ROOT, 'wasm-pkg/node/keepit_wasm.js'));
  return require(path.join(ROOT, 'js/keepit-core.js')).install(bindings);
}

// Normalise through JSON (the same transport the adapter uses) so both sides see identical inputs.
const plain = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));

function outcome(fn) {
  try {
    const value = fn();
    return { ok: value === undefined ? '<undefined>' : JSON.stringify(value) };
  } catch (e) {
    return { err: e && e.code ? e.code : '!' + (e && e.constructor && e.constructor.name || 'Error') };
  }
}

// Deterministic PRNG (mulberry32).
function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const int = n => Math.floor(next() * n);
  const pick = list => list[int(list.length)];
  const chance = p => next() < p;
  return { next, int, pick, chance };
}

class Report {
  constructor(name) { this.name = name; this.total = 0; this.failures = []; }
  compare(label, input, a, b, canonicalOnly = false) {
    this.total++;
    const same = canonicalOnly ? JSON.stringify(a.err ?? null) === JSON.stringify(b.err ?? null) && (a.err !== undefined || a.ok === b.ok)
      : JSON.stringify(a) === JSON.stringify(b);
    if (!same && this.failures.length < 25) this.failures.push({ label, input, js: a, rust: b });
    else if (!same) this.failures.push(null);
  }
  print() {
    const bad = this.failures.length;
    console.log(`${bad ? 'FAIL' : 'PASS'} ${this.name}: ${this.total - bad}/${this.total} identical`);
    for (const f of this.failures.filter(Boolean).slice(0, 8)) console.log(JSON.stringify(f, null, 1).slice(0, 2500));
    return bad === 0;
  }
}

module.exports = { loadReference, loadRust, plain, outcome, rng, Report, OCR };
