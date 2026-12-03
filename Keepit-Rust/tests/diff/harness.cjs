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

function loadRust() {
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
