'use strict';
// Differential fuzzing: js/core/sync-payload.js vs keepit-core (WASM).
const { loadReference, loadRust, plain, outcome, rng, Report } = require('./harness.cjs');

const { P } = loadReference();
const R = loadRust();
const N = Number(process.env.CASES || 4000);
const r = rng(Number(process.env.SEED || 694));

const STRINGS = ['', 'a', 'A note', 'Tiêu đề tiếng Việt', '한국어', '😀 emoji', '\u2028sep', 'line\nbreak', '\u0001ctl', ' ', 'ｚ', '"q\\', 'A.docx', 'A', 'a.b.pdf', '.env', 'x'.repeat(300), '\u{1F600}\uFF5E'];
const NUMBERS = [0, -0, 1, 2, 3, 12, 1.5, 1e21, 1e-7, 2 ** 53, 2 ** 53 + 2, -1, 793.984375, 0.1 + 0.2, 123456789.123, 1000, 4000, 64 * 1024 * 1024, 64 * 1024 * 1024 + 1];
const URLS = ['https://example.com/a?b=1#h', 'http://x.y/?token=1', 'https://u:p@x.com/', 'ftp://x.com/', 'https://EXAMPLE.com:443/./a/../b', 'https://ex.com/?Code=1', 'https://ex.com/?zipcode=1',
  'https://ex.com/ path', 'https://xn--n3h.com/', 'https://☃.net/', 'not a url', 'https://ex.com/?a&sig', 'https://ex.com/?q=%74oken', 'https://ex.com/?%74oken=1', 'https://ex.com/?api+key=1', 'https://ex.com/?api_key=1',
  'https://ex.com/#', 'https://ex.com', 'HTTPS://Ex.COM/Path?X=1', 'https://ex.com/?jwt', 'https://ex.com/?AccessKey=z', 'https://ex.com/a b?c d#e', 'https://[::1]:8080/x', 'https://ex.com/?session_id=1', 'https://ex.com/ünï?ç=1', '  https://ex.com/trim  ', 'https://ex.com/%zz'];
const IDS = ['n1', 'note-1', 'a'.repeat(64), 'b'.repeat(64), 'bad id', '', 'x'.repeat(513), 'doc:1.2_3', 'web-1a', 'web-ffffffff', 'web-123456789', 'youtube-id_1', 'abcdef', 'abc', 'web:web-1a', 'youtube:dQw4w9WgXcQ', 'web:x', 'video:dQw4w9WgXcQ', 'video:bad', 'url:https://ex.com/', 'url:ftp://x', 'https://ex.com/p', 'favorite'];
const TYPES = ['annotation', 'document', 'document-note', 'ocr', 'favorite-note', 'study-lesson', 'study-session', 'favorite-page', 'favorite-media', 'unknown', 'Document'];

const str = () => r.pick(STRINGS), num = () => r.pick(NUMBERS);
function scalar() { return r.pick([str, num, () => r.chance(0.5), () => null, () => r.pick(URLS), () => [], () => ({})])(); }
function segment() { return { page: num(), index: num(), paragraphIndex: num(), logicalParagraph: r.chance(0.5), start: num(), end: num(), quote: str() }; }
function wordStats() {
  const words = {};
  for (let i = r.int(3); i--;) words['w:' + r.pick(['don\'t', 'café', '😀', 'a\nb', ''])] = { word: str(), errors: num(), lastErrorType: r.pick(['spelling', 'grammar', 'x y']), variants: { ['v:' + r.pick(['', 'x'])]: { text: str(), count: num(), typeCounts: { spelling: 1 } } }, occurrences: { [r.pick(['o:1:2:abc', 'o:1:x:abc', 'o:3:4:'])]: { pending: r.chance(0.5), wrongStreak: num(), errorType: 'typo' } }, typeCounts: { [r.pick(['grammar', 'word_form', '9bad'])]: 2 }, errorContext: r.pick([null, { before: str(), typed: str(), lastAt: num() }]), errorExamples: {} };
  return { version: r.pick([3, 3, 3, 2]), words };
}
function valueFor(type, parentId) {
  switch (type) {
    case 'annotation': {
      const v = { quote: str(), note: str(), tags: [str(), str()], createdAt: num(), updatedAt: num(), color: r.pick(['yellow', 'red']), review: { dueAt: num(), reps: num() }, url: r.pick(URLS) };
      if (r.chance(0.3)) v.thumbnailUrl = r.pick([...URLS, 'data:image/png;base64,xx', 5]);
      if (r.chance(0.3)) v.documentAnchor = { documentId: r.pick([parentId, 'other', '']), page: num(), segments: [segment()] };
      if (r.chance(0.2)) v._keepitDocumentTrash = r.pick([true, 'p1', 0]);
      if (r.chance(0.2)) v.extra = scalar();
      return v;
    }
    case 'document': return { name: str(), title: str(), type: r.pick(['pdf', 'docx']), format: r.pick(['PDF', 'DOCX']), bytes: num(), pages: num(), at: num(), opened: num(), width: num(), height: num(), scan: r.chance(0.5), deletedAt: r.pick([null, num(), undefined]), file: { sha256: 'a'.repeat(64) } };
    case 'document-note': return { documentId: r.pick([parentId, 'x']), page: num(), kind: 'note', quote: str(), note: str(), segments: [segment()] };
    case 'ocr': return { documentId: r.pick([parentId, 'x']), page: num(), schema: r.pick([1, 1, 2, undefined]), engine: 'tesseract', updatedAt: num(), result: { text: str(), edited: r.chance(0.5), mode: 'page', boxes: [{ text: str(), rect: r.pick([[1, 2, 3, 4], [1, 2, 3], [1, 2, 3, 'x']]) }] } };
    case 'study-lesson': return { version: r.pick([1, 1, 2, undefined]), title: str(), current: num(), solved: [num(), num()], progressByMode: { typing: { current: num(), solved: [1] } }, notes: { [r.pick(['1', '10', '2', 'x'])]: { note: str() } }, unifiedScores: { typing: { '1': num(), '12': num(), '3': num() } }, wrongWordStats: r.chance(0.5) ? wordStats() : undefined, url: r.pick(URLS) };
    case 'study-session': return { version: r.pick([1, undefined, 3]), title: str(), currentIndex: num(), totalCount: num(), status: 'active', url: r.pick(URLS) };
    case 'favorite-media': return { title: str(), channel: str(), addedAt: num() };
    default: return r.chance(0.7) ? {} : scalar();
  }
}
// Random structural mutation of a JSON value.
function mutate(v, depth = 0) {
  if (v === null || typeof v !== 'object' || depth > 4) return r.chance(0.5) ? scalar() : v;
  const copy = Array.isArray(v) ? [...v] : { ...v };
  const keys = Object.keys(copy);
  const op = r.int(4);
  if (op === 0 && keys.length) delete copy[r.pick(keys)];
  else if (op === 1) copy[Array.isArray(copy) ? copy.length : r.pick(['extra', '__proto__', '10', '2', 'title', 'data', 'url'])] = scalar();
  else if (keys.length) { const k = r.pick(keys); copy[k] = mutate(copy[k], depth + 1); }
  return copy;
}

const projectReport = new Report('project'), validateReport = new Report('validate'), hashReport = new Report('canonical+hash');
const valid = [];
for (let i = 0; i < N; i++) {
  const type = r.chance(0.95) ? r.pick(TYPES) : r.pick([5, null, undefined]);
  const parentId = r.pick([null, null, 'p1', 'doc:1', 'bad parent', 5, undefined, 'a'.repeat(64)]);
  let id = r.chance(0.9) ? r.pick(IDS) : r.pick([5, null, undefined, {}]);
  let value = r.chance(0.92) ? valueFor(type, parentId) : scalar();
  if (r.chance(0.25)) value = mutate(value);
  const options = { deleted: r.chance(0.15) ? r.pick([true, 1, 'yes']) : r.pick([false, undefined, 0]), parentId, source: r.chance(0.2) ? r.pick([{ url: r.pick(URLS) }, null, { url: 5 }]) : undefined };
  const input = plain({ type, id, value, options });
  const a = outcome(() => P.project(input.type, input.id, input.value, input.options));
  const b = outcome(() => R.payload.project(input.type, input.id, input.value, input.options));
  projectReport.compare('project', input, a, b);
  if (a.ok) valid.push(JSON.parse(a.ok));
}
// Records accepted by JS project, plus mutations, plus document file descriptors.
const records = [];
for (const rec of valid) {
  if (rec.entityType === 'document' && rec.operation === 'upsert') rec.data.file = r.pick([{ sha256: 'a'.repeat(64), bytes: rec.data.bytes ?? 10, mime: 'application/pdf' }, { sha256: ['a'.repeat(64)], bytes: 3, mime: 'x/y' }, { sha256: 'A'.repeat(64), bytes: 1, mime: 'a/b' }, { sha256: 'a'.repeat(64), bytes: 1.5, mime: 'a/b' }]);
  records.push(rec);
  for (let k = 0; k < 3; k++) records.push(mutate(rec));
}
for (const rec of records) {
  const input = plain(rec);
  validateReport.compare('validate', input, outcome(() => P.validate(input)), outcome(() => R.payload.validate(input)));
}
// canonical + hash over every generated value.
(async () => {
  for (const rec of records.slice(0, 3000)) {
    const input = plain(rec);
    hashReport.compare('canonical', input, outcome(() => P.canonical(input)), outcome(() => R.payload.canonical(input)));
    const [h1, h2] = await Promise.all([P.hash(input), R.payload.hash(input)]);
    hashReport.compare('hash', input, { ok: h1 }, { ok: h2 });
  }
  const bytes = new TextEncoder().encode('Keepit ✓ ' + 'x'.repeat(5000));
  hashReport.compare('digest', 'bytes', { ok: await P.digest(bytes) }, { ok: await R.payload.digest(bytes) });
  const accepted = records.filter(x => { try { P.validate(plain(x)); return true; } catch { return false; } }).length;
  console.log(`(generated ${valid.length} valid projections, ${records.length} incoming records, ${accepted} accepted by JS validate)`);
  const ok = [projectReport.print(), validateReport.print(), hashReport.print()].every(Boolean);
  process.exitCode = ok ? 0 : 1;
})();
