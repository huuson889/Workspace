'use strict';
// Differential test: js/core/local-outbox.js (IndexedDB) vs keepit-core outbox
// decisions applied by a reference host (`hostRust` below — the same pattern the
// Tauri app / a future extension integration uses). Both run on fake-indexeddb and
// the full contents of both stores are compared after every step.
// Requires: npm install fake-indexeddb (path via FAKE_IDB or ~/.cache/qa-deps).
const path = require('path'), os = require('os');
const { loadRust, rng, Report, OCR } = require('./harness.cjs');
const fakeDir = process.env.FAKE_IDB || path.join(os.homedir(), '.cache/qa-deps/node_modules/fake-indexeddb');
const { IDBFactory } = require(path.join(fakeDir, 'build/cjs/index.js'));

const core = loadRust();
const r = rng(Number(process.env.SEED || 705));
const STEPS = Number(process.env.STEPS || 2500);

// Deterministic UUID/time, reset identically for both sides before each step.
let uuidSeq = 0, clock = 1000;
const realCrypto = globalThis.crypto;
Object.defineProperty(globalThis, 'crypto', { value: { subtle: realCrypto.subtle, getRandomValues: a => realCrypto.getRandomValues(a), randomUUID: () => 'uuid-' + (++uuidSeq) }, configurable: true });
Date.now = () => clock;
require(path.join(OCR, 'js/core/local-outbox.js'));
const L = globalThis.KeepitLocalOutbox;
const { STATE, OUTBOX } = L;

const req = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
const done = tx => new Promise(ok => { tx.oncomplete = () => ok('complete'); tx.onabort = () => ok('abort'); tx.onerror = () => {}; });
async function open(factory) {
  const q = factory.open('keepit', 1);
  q.onupgradeneeded = () => L.upgrade(q.result, q.transaction);
  return req(q);
}
async function dump(db) {
  const tx = db.transaction([STATE, OUTBOX]);
  const [s, o] = await Promise.all([req(tx.objectStore(STATE).getAll()), req(tx.objectStore(OUTBOX).getAll())]);
  return JSON.stringify({ s, o });
}

// ---- reference JS side
async function jsMark(db, ops) {
  const tx = db.transaction(L.stores([]), 'readwrite'), end = done(tx);
  for (const op of ops) L.mark(tx, op.entityType, op.entityId, op);
  return end;
}
async function jsSettle(db, expected, checkpoint, completing) {
  const tx = db.transaction(L.stores([]), 'readwrite'), end = done(tx);
  const result = await (completing ? L.acknowledge : L.offer)(tx, expected, checkpoint);
  return [result, await end];
}
async function jsReceive(db, entry) {
  const tx = db.transaction(L.stores([]), 'readwrite'), end = done(tx);
  L.receive(tx, entry);
  return end;
}

// ---- Rust host: reads rows, asks the core, applies the returned writes in the same transaction.
function apply(tx, writes) {
  for (const w of writes) w.op === 'put' ? tx.objectStore(w.store).put(w.value) : tx.objectStore(w.store).delete(w.key);
}
async function rustMark(db, ops) {
  const tx = db.transaction([STATE, OUTBOX], 'readwrite'), end = done(tx);
  const identity = await req(tx.objectStore(STATE).get(['$', 'replica']));
  if (!identity?.replicaId) { tx.abort(); return end; }
  // IndexedDB resolves each entity's reads in request order, so marks issued
  // synchronously in one transaction apply grouped per entity (first-seen order).
  const groups = new Map();
  for (const op of ops) { const t = JSON.stringify([op.entityType, op.entityId]); groups.set(t, [...(groups.get(t) || []), op]); }
  const entries = new Map();
  for (const op of [...groups.values()].flat()) {
    const key = [op.entityType, op.entityId], token = JSON.stringify(key);
    let entry = entries.get(token);
    if (!entry) entry = { state: await req(tx.objectStore(STATE).get(key)), pending: await req(tx.objectStore(OUTBOX).get(key)) };
    try {
      const next = core.outbox.mark({ ...entry, row: op, replicaId: identity.replicaId, entityType: op.entityType, entityId: op.entityId, opId: crypto.randomUUID(), now: Date.now() });
      tx.objectStore(STATE).put(next.state); tx.objectStore(OUTBOX).put(next.pending);
      entries.set(token, next);
    } catch { tx.abort(); break; }
  }
  return end;
}
async function rustSettle(db, expected, checkpoint, completing) {
  const tx = db.transaction([STATE, OUTBOX], 'readwrite'), end = done(tx);
  const key = [expected.entityType, expected.entityId], s = tx.objectStore(STATE);
  const [state, pending, offer, previous] = await Promise.all([req(s.get(key)), req(tx.objectStore(OUTBOX).get(key)), req(s.get(['$offer', ...key])), req(s.get(['$ack', ...key]))]);
  const { result, writes } = core.outbox.settle({ state, pending, offer, previous, expected, checkpoint, completing });
  apply(tx, writes);
  return [result, await end];
}
async function rustReceive(db, entry) {
  const tx = db.transaction([STATE, OUTBOX], 'readwrite'), end = done(tx);
  const s = tx.objectStore(STATE);
  const [current, identity] = await Promise.all([req(s.get(entry.key)), req(s.get(['$', 'replica']))]);
  try { apply(tx, core.outbox.receive({ current, identity, entry, opId: crypto.randomUUID() })); } catch { tx.abort(); }
  return end;
}

(async () => {
  const report = new Report('outbox (IndexedDB JS vs Rust decisions)');
  uuidSeq = 0; const a = await open(new IDBFactory());
  uuidSeq = 0; const b = await open(new IDBFactory());
  report.compare('upgrade', null, { ok: await dump(a) }, { ok: await dump(b) });
  const ENT = [['document', 'd1'], ['annotation', 'n1'], ['ocr', 'd1:1'], ['annotation', 'n2']];
  const CHECKPOINTS = [{ payloadHash: 'h1', datasetId: 'ds', datasetEpoch: 1, accountId: 'acc' }, { payloadHash: 'h2', datasetId: 'ds', datasetEpoch: 1, accountId: 'acc' }, { payloadHash: 'h1', datasetId: 'ds', datasetEpoch: 2, accountId: null }];
  const stale = [];
  for (let step = 0; step < STEPS; step++) {
    const kind = r.pick(['mark', 'mark', 'offer', 'ack', 'receive']);
    const t0 = uuidSeq, c0 = ++clock;
    const run = async (db, fns) => {
      uuidSeq = t0; clock = c0;
      if (kind === 'mark') return fns.mark(db, ops);
      if (kind === 'offer' || kind === 'ack') return fns.settle(db, expected, checkpoint, kind === 'ack');
      return fns.receive(db, entry);
    };
    const [et, ei] = r.pick(ENT), key = [et, ei];
    const ops = Array.from({ length: 1 + r.int(3) }, () => { const [t, i] = r.chance(0.7) ? [et, ei] : r.pick(ENT); return { entityType: t, entityId: i, deleted: r.chance(0.25), parentId: r.pick([null, 'p1', 'p2', undefined, 5]), source: r.pick([null, undefined, { url: 'https://ex.com/' }, { url: 5 }]) }; });
    const tx = a.transaction([STATE, OUTBOX]);
    const current = await req(tx.objectStore(STATE).get(key));
    if (current && r.chance(0.3)) stale.push(current);
    const expected = r.chance(0.75) && current ? current : (stale.length ? r.pick(stale) : { entityType: et, entityId: ei, replicaId: 'x', revision: 1, opId: 'nope' });
    const checkpoint = r.pick(CHECKPOINTS);
    const entry = { key, expectedState: r.chance(0.7) ? current : (stale.length ? r.pick(stale) : undefined), changed: r.chance(0.6), source: r.pick([undefined, { url: 'https://src.example/' }]), checkpoint: { ...checkpoint, record: { parentId: r.pick([null, 'p1']), operation: r.pick(['upsert', 'delete']) } } };
    const ja = await run(a, { mark: jsMark, settle: jsSettle, receive: jsReceive });
    const rb = await run(b, { mark: rustMark, settle: rustSettle, receive: rustReceive });
    report.compare(kind + ' result', { step, kind }, { ok: JSON.stringify(ja) }, { ok: JSON.stringify(rb) });
    report.compare(kind + ' stores', { step, kind, ops, expected, entry }, { ok: await dump(a) }, { ok: await dump(b) });
  }
  const ok = report.print();
  console.log(`(final store: ${JSON.parse(await dump(a)).s.length} state rows, ${JSON.parse(await dump(a)).o.length} pending rows)`);
  process.exitCode = ok ? 0 : 1;
})();
