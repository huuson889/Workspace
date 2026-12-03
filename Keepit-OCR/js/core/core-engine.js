// Routes the pure sync functions (KeepitSyncPayload / KeepitSyncMerge) to the JS code or to
// keepit-core (Rust → WebAssembly, js/core/wasm/). The JS code always stays as the fallback.
// Mode in storage.local `keepitCoreEngine`:
//   'shadow' (default) — run both, RETURN JS, record any difference (no user data) in
//                        storage.local `keepitCoreEngineReport`;
//   'rust'             — return Rust; a non-domain WASM failure falls back to JS for good;
//   'js'               — never load the WASM.
// The report also keeps per-function timings in shadow mode (jsMs/rustMs summed over `timed` sync calls) and each
// mismatch/rustError is written to LHN_ERROR_LOGGER as `core.engine` (1st, 10th, 100th… per
// function), so Settings › About › Export log carries it. Never any user data.
// Only top-level calls are routed: a call made inside a routed call (e.g. the JS
// evaluator's own P.canonical) runs JS directly, so shadow mode compares whole results.
(() => {
  'use strict';
  const KEY = 'keepitCoreEngine', REPORT = 'keepitCoreEngineReport', MODES = ['js', 'shadow', 'rust'];
  const WASM = 'js/core/wasm/keepit_wasm_bg.wasm';
  const api = globalThis.browser || globalThis.chrome;
  let mode = 'shadow', core = null, loading = null, depth = 0, broken = false, flush = 0;
  const report = { version: '', calls: 0, mismatches: 0, rustErrors: 0, byFunction: {}, last: null };

  const note = (path, kind, detail) => {
    const entry = report.byFunction[path] || (report.byFunction[path] = { calls: 0, mismatches: 0, rustErrors: 0, timed: 0, jsMs: 0, rustMs: 0 });
    if (kind === 'call') { report.calls++; entry.calls++; }
    else if (kind === 'time') { entry.timed++; entry.jsMs += detail.jsMs; entry.rustMs += detail.rustMs; }
    else {
      report[kind]++; entry[kind]++;
      report.last = { path, kind, at: Date.now(), ...detail };
      if (entry[kind] === 1) console.warn('[Keepit core]', kind, path, detail);
      if (/^10*$/.test(String(entry[kind]))) logDiagnostic(path, kind, entry[kind], detail);
    }
    if (!flush) flush = setTimeout(() => { flush = 0; api?.storage?.local.set({ [REPORT]: { ...report, mode } }).catch(() => {}); }, 5000);
  };

  function logDiagnostic(path, kind, count, detail) {
    try {
      globalThis.LHN_ERROR_LOGGER?.append?.({
        component: typeof document === 'undefined' ? 'background' : 'dashboard', severity: 'warning', code: 'core.engine',
        diagnostic: { kind, path, count, mode, jsCode: detail?.jsCode || null, rustCode: detail?.rustCode || null, version: report.version },
      });
    } catch { /* logging must never break sync */ }
  }
  const now = () => globalThis.performance?.now?.() ?? Date.now();

  function load() {
    if (loading || broken || mode === 'js') return loading;
    if (typeof wasm_bindgen !== 'function' || !globalThis.KeepitCoreRust) { broken = true; return null; }
    loading = wasm_bindgen({ module_or_path: api.runtime.getURL(WASM) })
      .then(() => { core = KeepitCoreRust.install(wasm_bindgen); report.version = core.version; })
      .catch(error => { broken = true; note('load', 'rustErrors', { error: String(error?.message || error).slice(0, 200) }); });
    return loading;
  }
  // A host that already initialised the bindings (e.g. the app) needs no second fetch.
  try { if (typeof wasm_bindgen === 'function' && wasm_bindgen.coreVersion()) { core = KeepitCoreRust.install(wasm_bindgen); report.version = core.version; loading = Promise.resolve(); } } catch { core = null; }
  const ready = (async () => {
    try {
      const value = (await api.storage.local.get(KEY))[KEY];
      if (MODES.includes(value)) mode = value;
    } catch { /* keep default */ }
    await load();
  })();
  api?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEY]) return;
    mode = MODES.includes(changes[KEY].newValue) ? changes[KEY].newValue : 'shadow';
    load();
  });

  // Exact comparison: same JSON text in the same key order (Sets compared as sorted lists).
  const text = value => value instanceof Set ? JSON.stringify([...value].sort()) : JSON.stringify(value);
  const domain = error => error && typeof error.code === 'string' && !(error instanceof WebAssembly.RuntimeError);
  function disable(path, error) {
    core = null; broken = true;
    note(path, 'rustErrors', { error: String(error?.message || error).slice(0, 200) });
  }
  function compare(path, js, rust) {
    const same = js.error ? !!rust.error && rust.error.code === js.error.code : !rust.error && text(js.value) === text(rust.value);
    if (!same) note(path, 'mismatches', { jsCode: js.error?.code || null, rustCode: rust.error?.code || null });
    if (rust.error && !domain(rust.error)) disable(path, rust.error);
  }
  const run = (fn, args) => { const t = now(); try { return { value: fn(...args), ms: now() - t }; } catch (error) { return { error, ms: now() - t }; } };
  const settle = promise => promise.then(value => ({ value }), error => ({ error }));

  function call(path, jsFn, rustFn, args) {
    note(path, 'call');
    if (mode === 'rust') {
      const out = run(rustFn, args);
      if (!out.error) return out.value instanceof Promise ? out.value.catch(error => { if (domain(error)) throw error; disable(path, error); return jsFn(...args); }) : out.value;
      if (domain(out.error)) throw out.error;
      disable(path, out.error);
      return jsFn(...args);
    }
    const js = run(jsFn, args), rust = run(rustFn, args);
    if (js.value instanceof Promise || rust.value instanceof Promise) {
      const jsP = js.error ? Promise.reject(js.error) : Promise.resolve(js.value);
      const rustP = rust.error ? Promise.reject(rust.error) : Promise.resolve(rust.value);
      Promise.all([settle(jsP), settle(rustP)]).then(([a, b]) => compare(path, a, b));
      return jsP;
    }
    note(path, 'time', { jsMs: js.ms, rustMs: rust.ms });
    compare(path, js, rust);
    if (js.error) throw js.error;
    return js.value;
  }

  // Wraps a JS function; `path` names the keepit-core function ('payload.project', …).
  function route(path, jsFn) {
    const [group, name] = path.split('.');
    return function routed(...args) {
      if (depth || !core || mode === 'js') return jsFn(...args);
      depth++;
      try { return call(path, jsFn, core[group][name], args); } finally { depth--; }
    };
  }
  // The evaluator is stateful: shadow/route each method of a JS + Rust pair.
  function routeEvaluator(jsEvaluator) {
    return function evaluator(events, options) {
      if (depth || !core || mode === 'js') return jsEvaluator(events, options);
      let js, rust;
      depth++;
      try {
        js = mode === 'rust' ? null : jsEvaluator(events, options);
        try { rust = core.merge.evaluator(events, options); } catch (error) {
          if (mode === 'rust' && domain(error)) throw error;
          if (!domain(error)) disable('merge.evaluator', error);
          else note('merge.evaluator', 'mismatches', { jsCode: null, rustCode: error.code });
          return js || jsEvaluator(events, options);
        }
      } finally { depth--; }
      const lazyJs = () => js || (js = jsEvaluator(events, options));
      const method = name => (...args) => {
        if (!core) return lazyJs()[name](...args);
        depth++;
        try { return call('merge.' + name, (...a) => lazyJs()[name](...a), rust[name], args); } finally { depth--; }
      };
      return Object.freeze({ ancestors: method('ancestors'), frontier: method('frontier'), project: method('project') });
    };
  }

  globalThis.KeepitCoreEngine = Object.freeze({
    route, routeEvaluator, ready,
    status: () => ({ ...report, mode, loaded: !!core, broken }),
  });
})();
