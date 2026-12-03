// Diagnostics of js/core/core-engine.js + js/core/error-logger.js (no user data):
//  - shadow mode records per-function timings (timed/jsMs/rustMs);
//  - a mismatch / WASM error is appended to LHN_ERROR_LOGGER as `core.engine` (1st, 10th, 100th…);
//  - exportData() carries a sanitised `coreEngine` report; unknown fields / user text are dropped.
// Run: node tests/diff/diagnostics.cjs  (needs js/core/wasm/* from scripts/sync-extension.sh)
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const OCR = path.resolve(__dirname, '../../../Keepit-OCR');
globalThis.require = require;

const store = {};
const listeners = [];
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
globalThis.browser = {
  runtime: { getURL: p => p, getManifest: () => ({ version: '9.9.9.9' }) },
  storage: {
    local: {
      get: async keys => { const out = {}; for (const k of [].concat(keys)) if (k in store) out[k] = clone(store[k]); return out; },
      set: async obj => { Object.assign(store, clone(obj)); },
    },
    onChanged: { addListener: f => listeners.push(f) },
  },
};
store.keepitCoreEngine = 'shadow';

const load = f => vm.runInThisContext(fs.readFileSync(path.join(OCR, f), 'utf8'), { filename: f });
load('js/core/error-logger.js');
for (const f of ['js/core/wasm/keepit_wasm.js', 'js/core/wasm/keepit-core.js']) load(f);
vm.runInThisContext(`wasm_bindgen.initSync({ module: require('fs').readFileSync(${JSON.stringify(path.join(OCR, 'js/core/wasm/keepit_wasm_bg.wasm'))}) })`);
const realInstall = KeepitCoreRust.install;
let sabotage = false;
globalThis.KeepitCoreRust = { install: b => { const c = realInstall(b); return { ...c, payload: { ...c.payload, canonical: v => sabotage ? '"wrong"' : c.payload.canonical(v) } }; } };
load('js/core/core-engine.js');
require(path.join(OCR, 'js/core/sync-payload.js'));
const P = globalThis.KeepitSyncPayload;

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} diagnostics: ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failed++; };

(async () => {
  await KeepitCoreEngine.ready;
  check('engine loaded in shadow mode', KeepitCoreEngine.status().loaded && KeepitCoreEngine.status().mode === 'shadow');

  for (let i = 0; i < 50; i++) P.canonical({ b: i, a: [i, 'x'] });
  let f = KeepitCoreEngine.status().byFunction['payload.canonical'];
  check('timings recorded for every shadow call', f.timed === 50 && f.jsMs > 0 && f.rustMs > 0, `jsMs=${f.jsMs.toFixed(3)} rustMs=${f.rustMs.toFixed(3)}`);

  sabotage = true;
  const results = [];
  for (let i = 0; i < 12; i++) results.push(P.canonical({ secret: 'user text ' + i }));
  sabotage = false;
  check('shadow still returns JS during mismatches', results.every((r, i) => r === `{"secret":"user text ${i}"}`));
  check('12 mismatches counted', KeepitCoreEngine.status().mismatches === 12);

  // let the logger queue and the 5 s report flush settle
  await new Promise(r => setTimeout(r, 5200));
  const log = await LHN_ERROR_LOGGER.exportData();
  const core = log.entries.filter(e => e.code === 'core.engine');
  check('logger got core.engine at the 1st and 10th mismatch only', core.length === 2 && core[0].diagnostic.count === 1 && core[1].diagnostic.count === 10,
    JSON.stringify(core.map(e => e.diagnostic.count)));
  check('log entry fields', core[0] && core[0].diagnostic.path === 'payload.canonical' && core[0].diagnostic.kind === 'mismatches' && core[0].diagnostic.mode === 'shadow');
  check('export carries coreEngine report', log.coreEngine && log.coreEngine.mismatches === 12 && log.coreEngine.byFunction['payload.canonical'].timed === 62);
  check('no user data anywhere in the export', !JSON.stringify(log).includes('user text'));

  // sanitiser: hostile/unknown values are dropped
  await LHN_ERROR_LOGGER.append({ component: 'background', severity: 'warning', code: 'core.engine', diagnostic: { kind: 'mismatches', path: 'note: my diary', count: 1 } });
  await LHN_ERROR_LOGGER.append({ component: 'background', severity: 'warning', code: 'core.engine', diagnostic: { kind: 'mismatches', path: 'payload.canonical', count: 3, jsCode: 'has spaces = user text', extra: 'user text' } });
  store.keepitCoreEngineReport.byFunction['bad path!'] = { calls: 1 };
  store.keepitCoreEngineReport.last = { path: 'x', note: 'user text' };
  const log2 = await LHN_ERROR_LOGGER.exportData();
  const core2 = log2.entries.filter(e => e.code === 'core.engine');
  check('sanitiser drops bad path, strips bad codes/extra keys', core2.length === 3 && core2[2].diagnostic.jsCode === null && !('extra' in core2[2].diagnostic));
  check('report sanitiser drops bad keys and `last`', !('bad path!' in log2.coreEngine.byFunction) && !('last' in log2.coreEngine) && !JSON.stringify(log2).includes('user text'));

  console.log(failed ? `FAIL diagnostics: ${failed} check(s)` : 'PASS diagnostics: all checks');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('FAIL diagnostics:', e); process.exit(1); });
