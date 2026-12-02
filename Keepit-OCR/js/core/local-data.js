// Explicit client for learning data only. Settings continue using storage.local directly.
(() => {
  'use strict';
  async function call(action, body = {}) {
    const result = await LHN_MESSAGING.sendMessage({ type:'KEEPIT_LOCAL_DATA', action, ...body });
    if (!result?.ok) throw new Error(result?.error === 'conflict' ? 'Local learning data changed; reload and retry.' : 'Could not save local learning data.');
    return result.value;
  }
  globalThis.LHN_LOCAL_DATA = Object.freeze({
    ready:() => call('recover'),
    get:keys => call('get', { keys }),
    set:(values, before = {}, options = {}) => call('set', { values, before, removeSessions:options.removeSessions === true, requestId:crypto.randomUUID() }),
    remove:keys => call('remove', { keys, requestId:crypto.randomUUID() })
  });
})();
