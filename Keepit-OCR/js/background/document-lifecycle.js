// Durable local saga: document payload/journal commit first, annotations commit
// second, then acknowledge. No cross-database atomicity or Drive access is assumed.
(() => {
  'use strict';
  const Store = globalThis.KeepitDocumentsStore, Journal = Store.lifecycle;
  const Notes = globalThis.LHN_ANNOTATIONS._documents;
  let cleanupTimer, fallback = Promise.resolve();
  async function complete(record) {
    await Notes.apply(record);
    const finished = await Journal.finish(record);
    Journal.notify(record.id);
    LHN_ANNOTATIONS.notifyAnnotationsChanged({ type:'refresh' });
    if (finished.undoUntil) {
      clearTimeout(cleanupTimer);
      // Worker timers are best effort. Every subsequent access also removes expired
      // payloads; tombstone/revision headers remain after bytes are reclaimed.
      cleanupTimer = setTimeout(() => { void recover().catch(() => {}); }, 6100);
    }
    return finished;
  }
  async function recoverLocked() {
    let records = await Journal.records();
    for (const record of records) if (record.phase === 'pending') await complete(record);
    await Journal.cleanup();
    // v674 and earlier could trash a document without hiding its common annotations.
    // Repair lazily without recreating files, changing IDs or restarting retention.
    records = await Journal.records();
    const byId = new Map(records.map(record => [record.id, record]));
    for (const meta of await Store.allExisting()) {
      if (!(Number(meta.deletedAt) > 0) || byId.get(meta.id)?.state === 'trashed') continue;
      const record = await Journal.prepare(meta.id, 'trash', []);
      if (record) await complete(record);
    }
  }
  const recover = () => Journal.withLock(recoverLocked);
  async function withAnnotations(run, name, args) {
    if (!globalThis.navigator?.locks?.request) {
      // Older engines may keep using ordinary local notes. New cross-DB operations
      // stay disabled; an existing pending intent must never be bypassed.
      const next = fallback.catch(() => {}).then(async () => {
        if ((await Journal.records()).some(record => record.phase === 'pending')) throw new Error('documentsStorageFailed');
        await Notes.guard(name, args); return run();
      });
      fallback = next; return next;
    }
    return Journal.withLock(async () => {
      await recoverLocked();
      await Notes.guard(name, args);
      return run();
    });
  }
  async function perform(action, id, options = {}) {
    if (!['trash', 'restore', 'purge', 'purgeBatch', 'undo', 'recover'].includes(action)) throw new Error('documentsStorageFailed');
    return Journal.withLock(async () => {
      await recoverLocked();
      if (action === 'recover') return true;
      if (action === 'purgeBatch') {
        if (!Array.isArray(id) || id.some(value => typeof value !== 'string' || !value || value.length > 256)) throw new Error('documentsStorageFailed');
        const ids = [...new Set(id)], tokens = []; let failed = 0;
        for (let index = 0; index < ids.length; index++) {
          const documentId = ids[index];
          try {
            const record = await Journal.prepare(documentId, 'purge', await Notes.rows(documentId), { snapshot:true });
            if (!record) { failed++; continue; }
            const finished = await complete(record);
            tokens.push({ documentId, opId:finished.opId });
          } catch {
            failed++;
            // Do not start another mutation behind an incomplete durable intent.
            if ((await Journal.records()).some(record => record.phase === 'pending')) { failed += ids.length - index - 1; break; }
          }
        }
        // Start the shared Undo window AFTER all successful payloads were captured,
        // not six seconds after the first item of a large selection.
        return { tokens:await Journal.activate(tokens), failed };
      }
      if (typeof id !== 'string' || !id || id.length > 256) throw new Error('documentsStorageFailed');
      if (action === 'undo') {
        if (options?.documentId !== id || typeof options?.opId !== 'string') return false;
        // Refuse unknown tokens without creating/upgrading an absent database.
        if (!(await Journal.records()).some(r => r.id === id && r.opId === options.opId && r.action === 'purge')) return false;
        const record = await Journal.prepareUndo(options);
        if (!record) return false;
        await complete(record); return true;
      }
      const annotations = action === 'purge' ? await Notes.rows(id) : [];
      const record = await Journal.prepare(id, action, annotations, {
        snapshot:options?.snapshot === true,
        expiredBefore:Number.isFinite(options?.expiredBefore) ? options.expiredBefore : null
      });
      if (!record) return action === 'purge' ? null : false;
      const finished = await complete(record);
      return action === 'purge' ? (finished.undoUntil ? { documentId:id, opId:finished.opId, undoUntil:finished.undoUntil } : true) : true;
    });
  }
  async function handle(message, sender) {
    // Only bundled library/dashboard pages may mutate document ownership. Content
    // scripts and remote pages retain their existing annotation API, not this API.
    const url = sender?.url;
    const allowed = ['pages/dashboard.html', 'pages/documents.html'].some(path => {
      try { const actual = new URL(url), expected = new URL(browser.runtime.getURL(path)); return !actual.username && !actual.password && actual.origin === expected.origin && actual.protocol === expected.protocol && actual.host === expected.host && actual.pathname === expected.pathname; }
      catch { return false; }
    });
    if (sender?.id !== browser.runtime.id || !allowed) return { ok:false };
    try { return { ok:true, value:await perform(message.action, message.id, message.options) }; }
    catch { return { ok:false }; } // Do not serialize journal payloads or raw errors.
  }
  globalThis.LHN_DOCUMENT_LIFECYCLE = Object.freeze({ handle, recover, withAnnotations, applyIncoming:async (plan,current) => complete(await Journal.prepareIncoming(plan,current)) });
  // A worker may be restarted without onStartup; replay on every module load too.
  void recover().catch(() => {});
})();
