'use strict';
// Differential fuzzing: js/core/sync-merge.js vs keepit-core (WASM), plus the
// production scenario suite (adapted from qa-keepit-694/merge-checks.js) run on Rust.
const assert = require('assert');
const { loadReference, loadRust, plain, outcome, rng, Report } = require('./harness.cjs');

const { P, M } = loadReference();
const R = loadRust();
const RM = R.merge;
const GRAPHS = Number(process.env.GRAPHS || 1500);
const r = rng(Number(process.env.SEED || 713));

// ------------------------------------------------------------ scenario suite (Rust)
const scenario = new Report('merge scenarios (production assertions on Rust)');
const ok = (name, value) => { scenario.total++; if (!value) scenario.failures.push({ label: name }); };
{
  const id = 'a'.repeat(64), file = { sha256: id, bytes: 113271, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  const doc = (fields = {}) => { const p = P.project('document', id, { name: 'A.docx', title: 'A', type: 'docx', format: 'DOCX', bytes: 113271, at: 1, width: 794, height: 1123, pages: 3, scan: false, ...fields }); return { ...p, data: { ...p.data, file } }; };
  const event = (opId, record, parents = []) => ({ opId, record, parents, intent: 'edit' });
  const graph = (x, y, editX = false, editY = false) => { const e = new Map(); if (editX) e.set('base-x', event('base-x', doc())); if (editY) e.set('base-y', event('base-y', doc())); e.set('x', event('x', x, editX ? ['base-x'] : [])); e.set('y', event('y', y, editY ? ['base-y'] : [])); return e; };
  const base = doc(), layout = doc({ width: 793.984375, height: 1122.9 }), resolve = e => RM.documentImportResolution(e, ['x', 'y']);
  let e = graph(base, layout), found = resolve(e);
  ok('unchanged evaluator still exposes original688 layout conflict', RM.evaluator(e).project(['x', 'y']).conflict?.reason === 'concurrent-create');
  ok('narrow helper offers explicit resolution for same-file Word layout', !!found && found.intent === 'resolve');
  for (const fields of [{ width: 794.01 }, { height: 1122.99 }, { pages: 4 }, { scan: true }, { width: 873.4, height: 1234.9, pages: 4, scan: true }]) {
    e = graph(base, doc(fields)); found = resolve(e);
    ok('derived Word tuple may coalesce ' + JSON.stringify(fields), !!found);
    ok('tuple selection deterministic ' + JSON.stringify(fields), P.canonical(found.record) === P.canonical(RM.documentImportResolution(new Map([...e].reverse()), ['y', 'x']).record));
  }
  e = graph(base, layout); found = resolve(e);
  ok('resolution selects a whole measured layout tuple', [base, layout].some(x => ['width', 'height', 'pages', 'scan'].every(k => found.record.data[k] === x.data[k])));
  for (const [name, x, y, editX, editY] of [
    ['divergent custom titles', doc({ title: 'One' }), doc({ title: 'Two', width: 793 })],
    ['divergent read positions', doc({ at: 2 }), doc({ at: 3, width: 793 })],
    ['deliberate title reset', doc({ title: 'Custom' }), doc({ width: 793 }), true, true],
    ['deliberate read reset', doc({ at: 3 }), doc({ width: 793 }), true, true],
    ['Trash versus active local edit', doc({ deletedAt: 123 }), doc({ at: 3, width: 793 }), true, true],
    ['divergent Trash', doc({ deletedAt: 123 }), doc({ deletedAt: 124, width: 793 })],
    ['purge versus live import', { ...base, operation: 'delete', data: null }, layout],
    ['incompatible format', base, doc({ format: 'PDF' })],
    ['incompatible type', base, doc({ type: 'pdf' })],
    ['non-hash document identity', { ...base, entityId: 'old-id' }, { ...layout, entityId: 'old-id' }],
    ['different content hash', base, { ...layout, entityId: 'b'.repeat(64) }],
    ['binary descriptor mismatch', base, { ...layout, data: { ...layout.data, file: { ...file, bytes: 113270 } } }],
  ]) ok('never auto-resolves ' + name, !resolve(graph(x, y, editX, editY)));
  e = graph(doc({ title: 'Custom', at: 3, width: 794 }), layout); found = resolve(e);
  ok('one custom title survives independent pristine import', found?.record.data.title === 'Custom');
  ok('reading position survives independent pristine import', found?.record.data.at === 3);
  const note = { schema: 1, entityType: 'annotation', entityId: id, parentId: null, operation: 'upsert', data: { source: { kind: 'web', url: 'https://example.test/' }, note: 'one' } };
  ok('never resolves user annotation conflicts', !resolve(graph(note, { ...note, data: { ...note.data, note: 'two' } })));
  const shared = event('root', base); e = new Map([['root', shared], ['x', event('x', doc({ width: 793 }), ['root'])], ['y', event('y', doc({ width: 795 }), ['root'])]]);
  ok('does not invent import ancestry for edits with shared base', !resolve(e));
  e = graph(doc({ type: 'pdf', format: 'PDF' }), doc({ type: 'pdf', format: 'PDF', width: 793 }));
  ok('Word layout exemption does not affect other formats', !resolve(e));
  e = graph(base, doc({ name: 'B.docx', title: 'B' })); found = resolve(e);
  ok('cached older import conflict can become normal edit over688 clean base', found?.intent === 'edit');
  const read = (at, opened, fields = {}) => doc({ at, opened, pages: 12, ...fields });
  const readGraph = (records, root = read(1, 1000)) => new Map([['root', event('root', root)], ...records.map((record, i) => ['h' + i, event('h' + i, record, ['root'])])]);
  const position = e => RM.documentPositionResolution(e, [...e.keys()].filter(k => k !== 'root'));
  let g = readGraph([read(9, 2000), read(3, 4000), read(6, 3000)]), snapshot = P.canonical([...g]), chosen = position(g);
  ok('three-head position conflict still visible to unchanged evaluator', RM.evaluator(g).project(['h0', 'h1', 'h2']).conflict.fields.join(',') === 'at');
  ok('newest read can be an earlier page', chosen?.record.data.at === 3 && chosen.record.data.opened === 4000);
  ok('position helper requires explicit causal resolve intent', chosen?.intent === 'resolve');
  ok('helper never mutates original event graph', P.canonical([...g]) === snapshot);
  ok('position decision deterministic under head/map permutation', P.canonical(chosen) === P.canonical(RM.documentPositionResolution(new Map([...g].reverse()), ['h2', 'h0', 'h1'])));
  chosen.record.data.file.bytes = 1; ok('returned record has no input alias', g.get('h0').record.data.file.bytes === 113271);
  g = readGraph([read(9, 2000, { title: 'New title' }), read(3, 4000)]); chosen = position(g);
  ok('independent title edit preserved by same evaluator', chosen?.record.data.title === 'New title' && chosen.record.data.at === 3);
  g = readGraph([read(9, 4000), read(9, 4000), read(3, 3000)]); ok('equal newest clocks with same page are unambiguous', position(g)?.record.data.at === 9);
  for (const [label, records, root] of [
    ['tied clocks different pages', [read(2, 4000), read(3, 4000)]],
    ['missing clock', [read(2, 2000), (() => { const x = read(3, 3000); delete x.data.opened; return x; })()]],
    ['zero clock', [read(2, 2000), read(3, 0)]], ['negative clock', [read(2, 2000), read(3, -1)]], ['fraction clock', [read(2, 2000), read(3, 3000.1)]],
    ['NaN clock', [read(2, 2000), ({ ...read(3, 3000), data: { ...read(3, 3000).data, opened: NaN } })]],
    ['invalid pagezero', [read(0, 2000), read(3, 4000)]], ['page fraction', [read(2.5, 2000), read(3, 4000)]], ['page beyond count', [read(13, 2000), read(3, 4000)]],
    ['title also conflicted', [read(2, 2000, { title: 'One' }), read(3, 4000, { title: 'Two' })]],
    ['Trash candidate', [read(2, 2000, { deletedAt: 123 }), read(3, 4000)]],
    ['Trash base', [read(2, 2000), read(3, 4000)], read(1, 1000, { deletedAt: 123 })],
    ['purge versus read', [{ ...read(2, 2000), operation: 'delete', data: null }, read(3, 4000)]],
    ['restore versus restore', [read(2, 2000), read(3, 4000)], { ...read(1, 1000), operation: 'delete', data: null }],
    ['descriptor changed', [read(2, 2000), { ...read(3, 4000), data: { ...read(3, 4000).data, file: { ...file, bytes: 999 } } }]],
  ]) ok('position policy refuses ' + label, !position(readGraph(records, root)));
  g = graph(read(2, 2000), read(3, 4000)); ok('independent creates not resolved by reading clock', !RM.documentPositionResolution(g, ['x', 'y']));
  g = readGraph([read(2, 2000), read(2, 4000)]); ok('clean read merge creates no resolution', !position(g));
}

// ------------------------------------------------------------ random causal graphs
const diff = new Report('merge differential (random causal graphs)');
const sha = 'a'.repeat(64), file = { sha256: sha, bytes: 1000, mime: 'application/pdf' };
const ID_POOL = ['a', 'b', 'B', 'c', 'Z', 'é', '😀', 'ｚ', 'op-10', 'op-2', 'x:y', '0', '10', '9'];
function docRecord() {
  const fields = { name: r.pick(['A.pdf', 'A.docx', 'B.pdf']), type: r.pick(['pdf', 'docx']), format: r.pick(['PDF', 'DOCX', 'docx']), bytes: 1000, pages: r.pick([3, 12]), at: r.pick([1, 1, 2, 3, 9, 13, 2.5]), opened: r.pick([1000, 2000, 3000, 4000, 0, -1]), width: r.pick([794, 793.984375]), height: 1123, scan: r.chance(0.2) };
  if (r.chance(0.5)) fields.title = r.pick(['A', 'Custom', 'Other', 'B']);
  if (r.chance(0.15)) fields.deletedAt = r.pick([123, 124, null]);
  if (r.chance(0.3)) fields.updatedAt = r.pick([1, 2, 3]);
  const p = P.project('document', r.chance(0.92) ? sha : 'old-id', fields);
  const rec = { ...p, data: { ...p.data, file: r.chance(0.9) ? file : { ...file, bytes: 999 } } };
  if (r.chance(0.08)) return { ...rec, operation: 'delete', data: null };
  if (r.chance(0.05)) return { ...rec, parentId: 'p1' };
  return rec;
}
function annotationRecord() {
  return P.project('annotation', 'n1', { note: r.pick(['one', 'two', 'three']), color: r.pick(['red', 'blue']), url: 'https://example.test/' });
}
for (let gi = 0; gi < GRAPHS; gi++) {
  const n = 2 + r.int(6), ids = [];
  const pool = [...ID_POOL].sort(() => r.next() - 0.5);
  const events = new Map();
  const kind = r.chance(0.85) ? docRecord : annotationRecord;
  for (let i = 0; i < n; i++) {
    const id = pool[i]; const parents = [];
    for (let k = r.int(3); k--;) if (ids.length) parents.push(r.pick(ids));
    if (r.chance(0.03)) parents.push(r.chance(0.5) ? 'missing' : pool[n - 1]); // missing parent / possible cycle
    events.set(id, { opId: id, parents: [...new Set(parents)], record: kind(), intent: r.chance(0.85) ? 'edit' : 'resolve' });
    ids.push(id);
  }
  const graphIn = new Map([...events].map(([k, v]) => [k, plain(v)]));
  const subset = () => ids.filter(() => r.chance(0.6)).concat(r.chance(0.1) ? [ids[0]] : []);
  const queries = Array.from({ length: 4 }, subset);
  // Same call sequence on one evaluator instance per side (memo/visiting state matters).
  const ja = (() => { try { return M.evaluator(graphIn); } catch (e) { return null; } })();
  const rb = RM.evaluator(graphIn);
  for (const id of ids) diff.compare('ancestors', { gi, id }, outcome(() => [...ja.ancestors(id)].sort()), outcome(() => [...rb.ancestors(id)].sort()));
  for (const q of queries) {
    diff.compare('frontier', { gi, q }, outcome(() => ja.frontier(q)), outcome(() => rb.frontier(q)));
    diff.compare('project', { gi, q, graph: [...graphIn] }, outcome(() => ja.project(q)), outcome(() => rb.project(q)));
    diff.compare('importResolution', { gi, q }, outcome(() => M.documentImportResolution(graphIn, q)), outcome(() => RM.documentImportResolution(graphIn, q)));
    diff.compare('positionResolution', { gi, q }, outcome(() => M.documentPositionResolution(graphIn, q)), outcome(() => RM.documentPositionResolution(graphIn, q)));
  }
  // Structured position-conflict graphs (root + several heads) exercise the read-clock policy.
  if (gi % 3 === 0) {
    const root = docRecord(); const heads = Array.from({ length: 2 + r.int(3) }, docRecord);
    const g = new Map([['root', { opId: 'root', parents: [], record: root, intent: 'edit' }], ...heads.map((rec, i) => ['h' + i, { opId: 'h' + i, parents: ['root'], record: rec, intent: 'edit' }])]);
    const gp = new Map([...g].map(([k, v]) => [k, plain(v)])), hq = heads.map((_, i) => 'h' + i);
    diff.compare('positionResolution*', { gi }, outcome(() => M.documentPositionResolution(gp, hq)), outcome(() => RM.documentPositionResolution(gp, hq)));
    diff.compare('importResolution*', { gi }, outcome(() => M.documentImportResolution(gp, hq)), outcome(() => RM.documentImportResolution(gp, hq)));
    diff.compare('project*', { gi }, outcome(() => M.evaluator(gp).project(hq)), outcome(() => RM.evaluator(gp).project(hq)));
  }
  // Near-miss families: heads differ from one base only in a few fields, so the
  // resolution helpers produce real (non-null) answers as well as refusals.
  {
    const base = { name: 'A.docx', title: 'A', type: r.pick(['docx', 'pdf']), format: r.pick(['DOCX', 'PDF']), bytes: 1000, at: 1, opened: 1000, width: 794, height: 1123, pages: 12, scan: false };
    const mk = extra => { const p = P.project('document', sha, { ...base, ...extra }); return plain({ ...p, data: { ...p.data, file } }); };
    const tweak = () => {
      const x = {};
      if (r.chance(0.8)) x.at = r.pick([1, 2, 3, 9, 12, 13, 2.5, 0]);
      if (r.chance(0.8)) x.opened = r.pick([2000, 3000, 4000, 4000, 0, 3000.1]);
      if (r.chance(0.2)) x.title = r.pick(['A', 'Custom', 'Two']);
      if (r.chance(0.3)) x.width = r.pick([793, 793.984375, 795]);
      if (r.chance(0.1)) x.pages = 13;
      if (r.chance(0.08)) x.deletedAt = r.pick([123, 124]);
      if (r.chance(0.1)) x.name = 'B.docx';
      return x;
    };
    const k = 2 + r.int(3), rooted = r.chance(0.6);
    const g = new Map(rooted ? [['root', { opId: 'root', parents: [], record: mk({}), intent: 'edit' }]] : []);
    for (let i = 0; i < k; i++) g.set('h' + i, { opId: 'h' + i, parents: rooted ? ['root'] : [], record: mk(tweak()), intent: r.chance(0.9) ? 'edit' : 'resolve' });
    const hq = [...g.keys()].filter(x => x !== 'root');
    diff.compare('positionResolution~', { gi }, outcome(() => M.documentPositionResolution(g, hq)), outcome(() => RM.documentPositionResolution(g, hq)));
    diff.compare('importResolution~', { gi }, outcome(() => M.documentImportResolution(g, hq)), outcome(() => RM.documentImportResolution(g, hq)));
    diff.compare('project~', { gi }, outcome(() => M.evaluator(g).project(hq)), outcome(() => RM.evaluator(g).project(hq)));
  }
}
const okAll = [scenario.print(), diff.print()].every(Boolean);
process.exitCode = okAll ? 0 : 1;
