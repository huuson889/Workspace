// v3.5.796: study days behind the header streak. Stores local day keys only ("2026-12-05"),
// never counts, cards or lesson content. A day counts when a card is graded, a dictation
// sentence is solved (lesson record gains solved sentences), and since v3.5.797 when a
// highlight/note is saved, Ask AI is sent, or a document page is OCR'd / noted. Pro/Ultra devices see each other's
// days through the already-synced cards (review.reviewedAt) and lesson records; the list itself
// stays local so older Keepit versions never receive an unknown sync entity.
(() => {
  'use strict';
  const KEY = 'keepit-study-days:v1', BACKFILL = 'keepit-study-days-backfill:v1', MAX = 1500;
  const INDEX = 'dictation:session-index:v1', LESSON = /^dictation:[A-Za-z0-9_-]{6,256}$/;
  const pad = n => String(n).padStart(2, '0');
  function dayKey(stamp) {
    const ts = Number(stamp);
    if (!Number.isFinite(ts) || ts <= 0 || ts > Date.now() + 12 * 3600000) return '';
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const valid = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day);
  const clean = value => [...new Set((Array.isArray(value?.days) ? value.days : []).filter(valid))].sort().slice(-MAX);
  async function read() { return clean((await browser.storage.local.get(KEY))[KEY]); }
  let queue = Promise.resolve();
  function add(stamps) {
    const next = queue.catch(() => {}).then(async () => {
      const fresh = [...new Set((stamps || []).map(dayKey).filter(Boolean))];
      const days = await read();
      const known = new Set(days), added = fresh.filter(day => !known.has(day));
      if (!added.length) return days;
      const list = [...days, ...added].sort().slice(-MAX);
      await browser.storage.local.set({ [KEY]: { version:1, days:list } });
      return list;
    });
    queue = next;
    return next;
  }
  // Solved sentences across typing + speaking (legacy records only have `solved`).
  function solvedCount(record) {
    if (!record || typeof record !== 'object') return 0;
    const size = list => Array.isArray(list) ? new Set(list).size : 0, modes = record.progressByMode || {};
    return Math.max(size(modes.typing?.solved) + size(modes.speaking?.solved), size(record.solved));
  }
  function lessonStamp(change) {
    const next = change?.newValue;
    if (!next || solvedCount(next) <= solvedCount(change.oldValue)) return 0;
    const at = Number(next.titleUpdatedAt) || 0;
    // A brand-new key (sync, restore) only counts on its own timestamp, never as "today".
    return change.oldValue === undefined ? at : at || Date.now();
  }
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const stamps = [];
    for (const [key, change] of Object.entries(changes)) if (key !== INDEX && LESSON.test(key)) { const at = lessonStamp(change); if (at) stamps.push(at); }
    if (stamps.length) add(stamps).catch(error => console.warn('Could not save study day', error));
  });
  let derivedAt = 0;
  async function derived() {
    if (Date.now() - derivedAt < 30000) return read();
    derivedAt = Date.now();
    const stamps = [];
    try {
      for (const item of await globalThis.LHN_ANNOTATIONS.getAll()) if (Number(item?.review?.reviewedAt) > 0) stamps.push(Number(item.review.reviewedAt));
    } catch (error) { console.warn('Study days: cards unavailable', error); }
    const flag = (await browser.storage.local.get(BACKFILL))[BACKFILL];
    if (!flag) {
      // One-time backfill from dictation sessions that already have solved sentences.
      const index = (await browser.storage.local.get(INDEX))[INDEX];
      for (const session of Array.isArray(index?.sessions) ? index.sessions : []) {
        if (!session?.deletedAt && Number(session?.solvedCount) > 0 && Number(session?.updatedAt) > 0) stamps.push(Number(session.updatedAt));
      }
    }
    let days = await add(stamps);
    // v3.5.797: first run (new install or update with no study yet) starts the streak at 1 today.
    if (!flag && !days.length) days = await add([Date.now()]);
    if (!flag) await browser.storage.local.set({ [BACKFILL]: { version:1, at:Date.now() } });
    return days;
  }
  globalThis.KeepitStudyDays = Object.freeze({ KEY, dayKey, solvedCount, lessonStamp, read, get:derived, record:stamp => add([stamp]) });
})();
