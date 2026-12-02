// Causal three-way merge for the isolated inbox. No timestamps select a winner.
(() => {
  'use strict';
  const P = globalThis.KeepitSyncPayload;
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  const equal = (a,b) => P.canonical(a) === P.canonical(b);
  function evaluator(events) {
    const ancestry = new Map(), heights = new Map(), memo = new Map(), visiting = new Set();
    function ancestors(id, depth = 0) {
      if (ancestry.has(id)) return ancestry.get(id);
      if (depth > 256 || visiting.has(id)) fail('merge-causal-cycle-or-depth');
      const event = events.get(id); if (!event) fail('merge-missing-parent');
      visiting.add(id); const out = new Set([id]); let height = 0;
      for (const parent of event.parents) {
        for (const value of ancestors(parent, depth + 1)) out.add(value);
        height = Math.max(height, heights.get(parent) + 1);
      }
      if (height > 256) fail('merge-causal-cycle-or-depth');
      visiting.delete(id); heights.set(id,height); ancestry.set(id,out); return out;
    }
    function frontier(ids) {
      const unique = [...new Set(ids)].sort();
      if (unique.length > 256) fail('merge-frontier-limit');
      return unique.filter(id => !unique.some(other => id !== other && ancestors(other).has(id)));
    }
    function project(ids, depth = 0) {
      if (depth > 256) fail('merge-base-depth');
      const heads = frontier(ids), key = heads.join(','); if (memo.has(key)) return memo.get(key);
      if (heads.length > 64) fail('merge-frontier-limit');
      let value;
      if (!heads.length) value = { record:null, conflict:null };
      else if (heads.length === 1) value = { record:events.get(heads[0]).record, conflict:null };
      else {
        const records = heads.map(id => events.get(id).record);
        if (records.every(record => equal(record,records[0]))) value = { record:records[0], conflict:null };
        else {
          let common = new Set(ancestors(heads[0]));
          for (const head of heads.slice(1)) { const own = ancestors(head); common = new Set([...common].filter(id => own.has(id))); }
          const base = project(frontier([...common]), depth + 1);
          const conflict = (reason,fields=[]) => ({ record:null, conflict:{ reason, fields, base:base.record,
            candidates:heads.map((opId,index)=>({opId,record:records[index]})) } });
          if (base.conflict) value = conflict('unresolved-common-base');
          else if (!base.record) value = conflict('concurrent-create');
          else if (records.some(record=>record.operation==='delete')) value = conflict('delete-edit');
          else if (base.record.operation==='delete') value = conflict('concurrent-restore');
          else {
            const data = {}, fields = [], diagnostics = new Set(['updatedAt','opened','titleUpdatedAt']);
            const allFields = [...new Set([...Object.keys(base.record.data), ...records.flatMap(record=>Object.keys(record.data))])].sort();
            const field = (record,name) => Object.hasOwn(record.data,name) ? { present:true, value:record.data[name] } : { present:false };
            for (const name of allFields) {
              const prior = field(base.record,name), changed = records.map(record=>field(record,name)).filter(value=>!equal(value,prior));
              const unique = new Map(changed.map(value=>[P.canonical(value),value]));
              if (unique.size > 1) { if (!diagnostics.has(name)) fields.push(name); continue; }
              const selected = unique.size ? [...unique.values()][0] : prior;
              if (selected.present) Object.defineProperty(data,name,{ value:selected.value, enumerable:true, configurable:true, writable:true });
            }
            if (records.some(record=>record.parentId!==base.record.parentId)) fields.push('parentId');
            value = fields.length ? conflict('field-conflict',fields.sort()) : { record:{...base.record,data}, conflict:null };
            // A field merge can produce a semantically invalid combination (e.g.
            // bytes from one edit and a file descriptor from another). Preserve both.
            if (!value.conflict) { try { P.validate(value.record); } catch { value = conflict('incompatible-fields'); } }
          }
        }
      }
      memo.set(key,value);return value;
    }
    return Object.freeze({ ancestors, frontier, project });
  }
  globalThis.KeepitSyncMerge = Object.freeze({ evaluator });
})();
