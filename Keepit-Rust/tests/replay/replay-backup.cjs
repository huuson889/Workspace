// Replays a real Keepit JSON backup (Settings › Backup › Export JSON, format
// "local-highlight-notes") through the production JS and the Rust core (extension
// engine, `rust` mode) and compares every result. Prints counts, function names and
// error codes only — never any content from the backup. Keep backups OUTSIDE the repo.
// Run: node tests/replay/replay-backup.cjs /path/to/highlight-notes-YYYY-MM-DD.json
'use strict';
const fs = require('fs');
process.env.ENGINE = process.env.ENGINE || 'rust';
const H = require('../diff/harness.cjs');
const { P, M } = H.loadReference();
const R = H.loadRust();
const RP = R.payload, RM = R.merge;

const file = process.argv[2];
if (!file) { console.error('usage: node replay-backup.cjs <backup.json>'); process.exit(2); }
const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
const items = Array.isArray(raw.annotations) ? raw.annotations : [];
console.log(`backup: format=${raw.format || '?'} v${raw.version || '?'}, ${items.length} annotations, ${(raw.favorites || []).length} favorite pages, ${(raw.favoriteNoteIds || []).length} favorite notes, ${(raw.favoriteVideos || []).length} favorite videos`);

const stats = {}; let bad = 0;
const show = v => JSON.stringify(v, (k, x) => x instanceof Set ? [...x].sort() : x);
function cmp(fn, idx, a, b) {
  const s = stats[fn] || (stats[fn] = { n: 0, same: 0, jsErr: 0 });
  s.n++;
  const A = H.outcome(a), B = H.outcome(b);
  if (A.err) s.jsErr++;
  if (show(A) === show(B)) s.same++;
  else { bad++; if (bad <= 20) console.log(`  MISMATCH ${fn} #${idx}: js=${A.err || 'ok'} rust=${B.err || 'ok'}`); }
  return A.ok ? JSON.parse(A.ok === '<undefined>' ? 'null' : A.ok) : null;
}

(async () => {
  const records = [];
  items.forEach((item, i) => {
    const v = H.plain(item);
    cmp('canonical', i, () => P.canonical(v), () => RP.canonical(v));
    const id = typeof v?.id === 'string' ? v.id : 'n' + i;
    const rec = cmp('project(annotation)', i, () => P.project('annotation', id, v), () => RP.project('annotation', id, v));
    cmp('project(annotation, deleted)', i, () => P.project('annotation', id, undefined, { deleted: true }), () => RP.project('annotation', id, undefined, { deleted: true }));
    if (rec) { records.push(rec); cmp('validate', i, () => P.validate(rec), () => RP.validate(rec)); }
  });
  (raw.favorites || []).forEach((url, i) => {
    const v = H.plain({ url });
    cmp('project(favorite-page)', i, () => P.project('favorite-page', String(url), v), () => RP.project('favorite-page', String(url), v));
  });
  // hash (async in JS) — whole records, in batches
  for (let i = 0; i < records.length; i++) {
    const [a, b] = await Promise.all([P.hash(records[i]).then(x => ({ ok: x }), e => ({ err: e.code || 'Error' })), RP.hash(records[i]).then(x => ({ ok: x }), e => ({ err: e.code || 'Error' }))]);
    const s = stats.hash || (stats.hash = { n: 0, same: 0, jsErr: 0 }); s.n++; if (a.err) s.jsErr++;
    if (show(a) === show(b)) s.same++; else { bad++; if (bad <= 20) console.log(`  MISMATCH hash #${i}`); }
  }
  // merge: per record, a small causal graph of real edits (root → 2 concurrent heads → merge)
  records.slice(0, 2000).forEach((rec, i) => {
    const edit = (n) => ({ ...rec, data: rec.data && typeof rec.data === 'object' ? { ...rec.data, updatedAt: (rec.data.updatedAt || 0) + n } : rec.data });
    const g = new Map([
      ['r', H.plain({ opId: 'r', parents: [], record: rec, intent: 'edit' })],
      ['a', H.plain({ opId: 'a', parents: ['r'], record: edit(1), intent: 'edit' })],
      ['b', H.plain({ opId: 'b', parents: ['r'], record: edit(2), intent: 'edit' })],
      ['m', H.plain({ opId: 'm', parents: ['a', 'b'], record: edit(3), intent: 'resolve' })],
    ]);
    let je, re;
    try { je = M.evaluator(g); } catch { je = null; }
    try { re = RM.evaluator(g); } catch { re = null; }
    if (!je || !re) { cmp('merge.evaluator', i, () => M.evaluator(g) && 'ok', () => RM.evaluator(g) && 'ok'); return; }
    cmp('merge.frontier', i, () => je.frontier(['a', 'b']), () => re.frontier(['a', 'b']));
    cmp('merge.project(heads)', i, () => je.project(['a', 'b']), () => re.project(['a', 'b']));
    cmp('merge.project(merged)', i, () => je.project(['m']), () => re.project(['m']));
    cmp('merge.ancestors', i, () => [...je.ancestors('m')].sort(), () => [...re.ancestors('m')].sort());
  });

  console.log('function'.padEnd(32) + 'calls'.padStart(8) + 'same'.padStart(8) + 'jsErr'.padStart(8));
  for (const [fn, s] of Object.entries(stats)) console.log(fn.padEnd(32) + String(s.n).padStart(8) + String(s.same).padStart(8) + String(s.jsErr).padStart(8));
  console.log(bad ? `FAIL replay: ${bad} mismatches` : 'PASS replay: Rust identical to JS on this backup');
  process.exitCode = bad ? 1 : 0;
})().catch(e => { console.error('FAIL replay:', e.message); process.exit(1); });
