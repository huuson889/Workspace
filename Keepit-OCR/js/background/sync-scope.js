// Account/dataset fence. Manual Drive caller supplies consent; this module never handles tokens or network.
(() => {
  'use strict';
  const DB = 'keepit-sync-scope', STORE = 'scope', LOCK = 'keepit-sync-scope:v1';
  const bootId = crypto.randomUUID(), proposals = new Map(), tickets = new Map();
  const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  const account = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
  const fail = code => Object.assign(new Error(code), { code });
  let opening, queue = Promise.resolve(), lastIdentity = null;
  function valid(row) {
    return row?.id === 'local' && Object.keys(row).length === 7 && row.schema === 1 && uuid(row.installationId) && uuid(row.datasetId) && row.datasetEpoch === 1 &&
      Number.isSafeInteger(row.bindingRevision) && ((row.accountId === null && row.bindingRevision === 0) || (account(row.accountId) && row.bindingRevision === 1));
  }
  function open() {
    return opening ||= new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1); let blocked = false;
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath:'id' }).put({ id:'local', schema:1,
        installationId:crypto.randomUUID(), datasetId:crypto.randomUUID(), datasetEpoch:1, accountId:null, bindingRevision:0 });
      r.onsuccess = () => {
        if (blocked) { r.result.close(); return; }
        r.result.onversionchange = () => { r.result.close(); opening = null; proposals.clear(); tickets.clear(); };
        resolve(r.result);
      };
      r.onerror = () => { opening = null; reject(fail('scope-storage')); };
      r.onblocked = () => { blocked = true; opening = null; reject(fail('scope-blocked')); };
    });
  }
  async function state(change) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, change ? 'readwrite' : 'readonly'), store = tx.objectStore(STORE), r = store.get('local');
      let value, error;
      tx.oncomplete = () => resolve(value);
      tx.onabort = tx.onerror = () => reject(error || fail('scope-storage'));
      r.onsuccess = () => {
        try {
          if (!valid(r.result)) throw fail('scope-corrupt');
          value = r.result;
          if (change) { value = change(value); if (!valid(value)) throw fail('scope-corrupt'); store.put(value); }
        } catch (e) { error = e; tx.abort(); }
      };
    });
  }
  function locked(run) {
    const next = queue.catch(() => {}).then(() => navigator.locks?.request ? navigator.locks.request(LOCK, run) : run());
    queue = next; return next;
  }
  const current = identity => identity && account(identity.accountId) && typeof identity.sessionEpoch === 'string' &&
    Number.isFinite(identity.expiresAt) && identity.expiresAt > Date.now() && globalThis.LHN_AUTH?.isIdentityCurrent(identity) === true;
  async function identity() {
    const value = await globalThis.LHN_AUTH?.localIdentity();
    const key = current(value) ? value.accountId + ':' + value.sessionEpoch : null;
    if (key !== lastIdentity) { proposals.clear(); tickets.clear(); lastIdentity = key; }
    return key ? value : null;
  }
  const fields = (row, who) => ({ installationId:row.installationId, datasetId:row.datasetId, datasetEpoch:row.datasetEpoch,
    bindingRevision:row.bindingRevision, accountId:who.accountId, sessionEpoch:who.sessionEpoch, bootId });
  const matches = (a, b) => Object.keys(b).every(key => a?.[key] === b[key]) && Object.keys(a || {}).length === Object.keys(b).length;
  function remember(map, value) {
    // Bounded ephemeral proposals/contexts, never credentials or source payload.
    while (map.size >= 128) map.delete(map.keys().next().value);
    map.set(value.nonce, value); return Object.freeze({ ...value });
  }
  function requireIdentity(who) { if (!current(who)) throw fail('scope-signed-out'); }
  function requireBinding(row, who) {
    requireIdentity(who);
    if (row.accountId === null) throw fail('scope-unbound');
    if (row.accountId !== who.accountId) throw fail('scope-account-mismatch');
  }
  async function inspect() {
    return locked(async () => {
      const who = await identity(), row = await state();
      const signedIn = current(who);
      return Object.freeze({ ...row, status:!signedIn ? 'signed-out' : row.accountId === null ? 'unbound' : row.accountId === who.accountId ? 'bound' : 'account-mismatch', transportEnabled:false });
    });
  }
  async function proposeBinding(datasetId) {
    return locked(async () => {
      const who = await identity(), row = await state(); requireIdentity(who);
      if (datasetId !== undefined && !uuid(datasetId)) throw fail('scope-dataset');
      if (row.accountId !== null) throw fail('scope-already-bound');
      return remember(proposals, { ...fields(row, who), targetDatasetId:datasetId || row.datasetId, nonce:crypto.randomUUID(), expiresAt:Math.min(who.expiresAt, Date.now() + 300000) });
    });
  }
  async function confirmBinding(proposal) {
    return locked(async () => {
      const who = await identity(); requireIdentity(who);
      const saved = proposals.get(proposal?.nonce);
      if (!saved || !matches(proposal, saved) || saved.expiresAt <= Date.now()) throw fail('scope-stale-confirmation');
      proposals.delete(proposal.nonce);
      const row = await state(row => {
        requireIdentity(who);
        if (row.accountId !== null || !matches(saved, { ...fields(row, who), targetDatasetId:saved.targetDatasetId, nonce:saved.nonce, expiresAt:saved.expiresAt })) throw fail('scope-stale-confirmation');
        return { ...row, datasetId:saved.targetDatasetId, accountId:who.accountId, bindingRevision:1 };
      });
      requireIdentity(who); tickets.clear(); proposals.clear();
      return Object.freeze({ ...row, transportEnabled:false });
    });
  }
  async function capture() {
    return locked(async () => {
      const who = await identity(), row = await state(); requireBinding(row, who);
      return remember(tickets, { ...fields(row, who), nonce:crypto.randomUUID(), expiresAt:Math.min(who.expiresAt, Date.now() + 300000) });
    });
  }
  async function validate(ticket) {
    return locked(async () => {
      const who = await identity(), row = await state(); requireBinding(row, who);
      const saved = tickets.get(ticket?.nonce);
      if (!saved || !matches(ticket, saved) || saved.expiresAt <= Date.now() ||
          !matches(saved, { ...fields(row, who), nonce:saved.nonce, expiresAt:saved.expiresAt })) throw fail('scope-stale-context');
      requireIdentity(who); return true;
    });
  }
  // Manual Drive UI explains adoption before the background confirms a saved proposal.
  // targetDatasetId can change only the still-unbound dataset, never its owner. A context is
  // not network permission or a transaction spanning auth/scope/source databases.
  globalThis.KeepitSyncScope = Object.freeze({ inspect, proposeBinding, confirmBinding, capture, validate });
  void inspect().catch(() => {});
})();
