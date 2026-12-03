// Keepit core (Rust → WebAssembly) adapter.
// Exposes the SAME API shapes as js/core/sync-payload.js (KeepitSyncPayload),
// js/core/sync-merge.js (KeepitSyncMerge) and the pure decisions of
// js/core/local-outbox.js, backed by keepit-core compiled to WASM.
//
// Usage (classic script / service worker, wasm-bindgen --target no-modules):
//   importScripts('keepit_wasm.js', 'keepit-core.js');
//   await wasm_bindgen({ module_or_path: browser.runtime.getURL('.../keepit_wasm_bg.wasm') });
//   const core = KeepitCoreRust.install(wasm_bindgen);
//   core.payload.validate(record); core.merge.evaluator(eventsMap).project(ids);
// Node (wasm-bindgen --target nodejs):
//   const core = require('./keepit-core.js').install(require('./pkg-node/keepit_wasm.js'));
(function (root) {
  'use strict';
  // JSON transport. `undefined` crosses as "" (Rust: None). NaN/Infinity become
  // null exactly like JSON.stringify, which is what the JS validators reject anyway.
  const enc = value => value === undefined ? '' : JSON.stringify(value);
  const dec = text => JSON.parse(text);
  const eventsJson = events => JSON.stringify(events instanceof Map ? [...events] : Object.entries(events || {}));
  const idsJson = ids => JSON.stringify([...ids]);

  function install(w) {
    if (!w || typeof w.validate !== 'function') throw new Error('keepit-core: WASM bindings are not initialised');
    const payload = Object.freeze({
      project: (type, id, value, options = {}) => dec(w.project(enc(type), enc(id), enc(value), enc(options))),
      canonical: value => value === undefined ? undefined : w.canonical(JSON.stringify(value)),
      // Same signatures as JS: both return Promises.
      digest: async value => w.digest(value instanceof Uint8Array ? value : new Uint8Array(ArrayBuffer.isView(value) ? value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) : value)),
      hash: async value => w.hash(enc(value)),
      validate: record => dec(w.validate(JSON.stringify(record))),
    });
    function evaluator(events, { sameOriginals = true } = {}) {
      const inner = new w.Evaluator(eventsJson(events), sameOriginals !== false);
      return Object.freeze({
        ancestors: id => new Set(dec(inner.ancestors(String(id)))),
        frontier: ids => dec(inner.frontier(idsJson(ids))),
        project: ids => dec(inner.project(idsJson(ids))),
        free: () => inner.free(),
      });
    }
    const merge = Object.freeze({
      evaluator,
      documentImportResolution: (events, ids) => dec(w.documentImportResolution(eventsJson(events), idsJson(ids))),
      documentPositionResolution: (events, ids) => dec(w.documentPositionResolution(eventsJson(events), idsJson(ids))),
    });
    // Pure outbox decisions; the caller applies the returned writes in its own transaction.
    const outbox = Object.freeze({
      STATE: 'keepit-sync-state', OUTBOX: 'keepit-sync-outbox',
      mark: ({ state, pending, row, replicaId, entityType, entityId, opId = crypto.randomUUID(), now = Date.now() }) =>
        dec(w.outboxMark(enc(state), enc(pending), JSON.stringify(row || {}), JSON.stringify(replicaId ?? null), entityType, entityId, opId, now)),
      settle: ({ state, pending, offer, previous, expected, checkpoint, completing }) =>
        dec(w.outboxSettle(enc(state), enc(pending), enc(offer), enc(previous), JSON.stringify(expected), JSON.stringify(checkpoint), !!completing)),
      receive: ({ current, identity, entry, opId = crypto.randomUUID() }) =>
        dec(w.outboxReceive(enc(current), enc(identity), JSON.stringify(entry), opId)),
    });
    return Object.freeze({ version: w.coreVersion(), payload, merge, outbox });
  }

  const api = Object.freeze({ install });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KeepitCoreRust = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
