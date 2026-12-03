// Benchmark: production JS (Keepit-OCR/js/core/sync-*.js) vs keepit-core WASM through the
// js/keepit-core.js adapter (wasm-pkg/node from scripts/build-wasm.sh), so the JS↔WASM
// transport (JSON in/out) is included. Outputs are checked equal first.
// Run: node tests/bench/bench.cjs [--quick] [--json out.json]
'use strict';
const path = require('path');
const H = require('../diff/harness.cjs');
globalThis.require = require;

const quick = process.argv.includes('--quick');
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const { P, M } = H.loadReference();
const fs = require('fs');
const R = H.loadRust(); // wasm-pkg/node bindings through js/keepit-core.js (JSON transport)
const RP = R.payload, RM = R.merge;

// ---------------------------------------------------------------- datasets
const r = H.rng(7);
const words = 'keepit note highlight flashcard reader page dịch tiếng việt 한국어 the quick brown fox'.split(' ');
const sentence = n => Array.from({ length: n }, () => words[r.int(words.length)]).join(' ');
const note = i => ({ note: sentence(12), color: ['red', 'blue', 'yellow'][i % 3], url: `https://example.test/p/${i}`, text: sentence(20), createdAt: 1700000000000 + i, tags: ['a', 'b'] });
const smallNotes = Array.from({ length: 200 }, (_, i) => H.plain(note(i)));
const bigDoc = H.plain({ title: 'Big', text: sentence(40000), highlights: Array.from({ length: 2000 }, (_, i) => ({ i, start: i * 10, end: i * 10 + 5, color: 'red', note: sentence(6) })) });
const records = smallNotes.map((v, i) => H.plain(P.project('annotation', 'n' + i, v)));
const sha = 'a'.repeat(64), file = { sha256: sha, bytes: 1000, mime: 'application/pdf' };
const docRec = i => { const p = P.project('document', sha, { name: 'A.pdf', type: 'pdf', format: 'PDF', bytes: 1000, pages: 12, at: i, opened: i, title: 'T' + (i % 4) }); return { ...p, data: { ...p.data, file } }; };
function chain(n) { const g = new Map(); for (let i = 0; i < n; i++) g.set('e' + i, H.plain({ opId: 'e' + i, parents: i ? ['e' + (i - 1)] : [], record: docRec(i), intent: 'edit' })); return g; }
function wide(heads) { const g = new Map([['root', H.plain({ opId: 'root', parents: [], record: docRec(0), intent: 'edit' })]]); for (let i = 0; i < heads; i++) g.set('h' + i, H.plain({ opId: 'h' + i, parents: ['root'], record: docRec(i + 1), intent: 'edit' })); return g; }
const chain200 = chain(200), wide32 = wide(32);
const wideHeads = [...wide32.keys()].filter(k => k !== 'root');

const cases = [
  { name: 'canonical · 200 small notes', run: X => smallNotes.map(v => X.P.canonical(v)) },
  { name: 'canonical · 1 large document (~300 KB)', run: X => X.P.canonical(bigDoc) },
  { name: 'hash · 200 small notes', run: X => Promise.all(smallNotes.map(v => X.P.hash(v))) },
  { name: 'hash · 1 large document', run: X => X.P.hash(bigDoc) },
  { name: 'project · 200 annotations', run: X => smallNotes.map((v, i) => X.P.project('annotation', 'n' + i, v)) },
  { name: 'validate · 200 records', run: X => records.map(rec => X.P.validate(rec)) },
  { name: 'merge · evaluator+project, chain of 200 edits', run: X => X.M.evaluator(chain200).project(['e199']) },
  { name: 'merge · evaluator+frontier, 32 concurrent heads', run: X => X.M.evaluator(wide32).frontier(wideHeads) },
  { name: 'merge · positionResolution, 32 heads', run: X => X.M.documentPositionResolution(wide32, wideHeads) },
];

const now = () => Number(process.hrtime.bigint()) / 1e6;
const show = v => v instanceof Set ? JSON.stringify([...v].sort()) : JSON.stringify(v, (k, x) => x instanceof Set ? [...x].sort() : x);
async function time(fn, minMs) {
  for (let i = 0; i < 3; i++) await fn(); // warm-up (JIT / WASM tier-up)
  const samples = []; const end = now() + minMs;
  while (now() < end || samples.length < 5) { const t = now(); await fn(); samples.push(now() - t); }
  samples.sort((a, b) => a - b);
  return { median: samples[samples.length >> 1], p90: samples[Math.floor(samples.length * 0.9)], n: samples.length };
}

(async () => {
  const JS = { P, M }, RS = { P: RP, M: RM };
  const rows = [];
  for (const c of cases) {
    const a = await c.run(JS), b = await c.run(RS);
    if (show(a) !== show(b)) { console.log(`FAIL bench: outputs differ for "${c.name}"`); process.exit(1); }
    const js = await time(() => c.run(JS), quick ? 150 : 1000);
    const rs = await time(() => c.run(RS), quick ? 150 : 1000);
    rows.push({ case: c.name, jsMs: +js.median.toFixed(3), rustMs: +rs.median.toFixed(3), ratio: +(js.median / rs.median).toFixed(2), samples: [js.n, rs.n] });
  }
  const pad = (s, n) => String(s).padEnd(n), lpad = (s, n) => String(s).padStart(n);
  console.log(`Keepit core benchmark — node ${process.version}, core ${R.version}, median of ≥5 runs after warm-up`);
  console.log(pad('case', 50) + lpad('JS ms', 10) + lpad('Rust ms', 10) + lpad('JS/Rust', 9));
  for (const x of rows) console.log(pad(x.case, 50) + lpad(x.jsMs, 10) + lpad(x.rustMs, 10) + lpad(x.ratio + '×', 9));
  console.log('(JS/Rust > 1 ⇒ Rust faster; < 1 ⇒ JS faster)');
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ node: process.version, rows }, null, 2));
  console.log('PASS bench: outputs identical for all cases');
  process.exit(0);
})().catch(e => { console.error('FAIL bench:', e); process.exit(1); });
