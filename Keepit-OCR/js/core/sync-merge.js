// Timestamp-neutral causal evaluator; explicit repair helpers author new events below.
(() => {
  'use strict';
  const P = globalThis.KeepitSyncPayload;
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  const equal = (a,b) => P.canonical(a) === P.canonical(b);
  // Re-importing byte-identical originals on separate devices is the same document,
  // not two different documents. Only default import metadata may coalesce without
  // ancestry. Divergent custom titles, reading positions or lifecycle stay conflicts.
  function sameOriginal(records,heads,{docxLayout=false}={}){
    const first=records[0],id=first.entityId;
    if(!/^[a-f0-9]{64}$/.test(id)||records.some(r=>r.entityType!=='document'||r.entityId!==id||r.operation!=='upsert'||r.data.file.sha256!==id||!equal(r.data.file,first.data.file)))return null;
    const values=records.map(r=>r.data),data={},baseName=name=>String(name||'').replace(/\.[^.]+$/,''),root=i=>!heads[i].parents.length&&heads[i].intent==='edit';
    const deleted=[...new Set(values.map(d=>Number(d.deletedAt)||0))],trashed=deleted.filter(Boolean);
    if(trashed.length>1)return null;
    if(deleted.length>1&&values.some((d,i)=>!d.deletedAt&&(!root(i)||(d.at||1)>1||(d.title&&d.title!==baseName(d.name)&&d.title!==d.name))))return null;
    const titles=[...new Set(values.filter(d=>d.title&&d.title!==baseName(d.name)&&d.title!==d.name).map(d=>d.title))];
    const positions=[...new Set(values.map(d=>d.at).filter(at=>Number.isFinite(at)&&at>1))];
    if(titles.length>1||positions.length>1)return null;
    // A default-looking value can also be a deliberate reset. Only a pristine
    // independent import may yield its default to the other device's edit.
    if(titles.length&&values.some((d,i)=>!root(i)&&d.title!==titles[0]))return null;
    if(positions.length&&values.some((d,i)=>!root(i)&&(d.at||1)!==positions[0]))return null;
    const layout=['width','height','pages','scan'],ignored=new Set(['title','at','opened','imported','updatedAt','deletedAt',...(docxLayout?layout:[])]);
    for(const key of [...new Set(values.flatMap(d=>Object.keys(d)))].sort()){
      if(ignored.has(key))continue;
      const variants=values.filter(d=>Object.hasOwn(d,key)).map(d=>d[key]);
      if(key!=='name'&&variants.some(v=>!equal(v,variants[0])))return null;
      data[key]=structuredClone(variants.sort((a,b)=>P.canonical(a)<P.canonical(b)?-1:P.canonical(a)>P.canonical(b)?1:0)[0]);
    }
    if(values.some(d=>Object.hasOwn(d,'title')))data.title=titles[0]||baseName(data.name);
    if(values.some(d=>Object.hasOwn(d,'at')))data.at=positions[0]||1;
    if(trashed[0])data.deletedAt=trashed[0];
    if(docxLayout){
      // These values come from the renderer, not user edits. Keep one complete,
      // deterministic layout tuple instead of mixing dimensions across profiles.
      const layouts=values.map(d=>Object.fromEntries(layout.filter(k=>Object.hasOwn(d,k)).map(k=>[k,d[k]])));
      layouts.sort((a,b)=>P.canonical(a)<P.canonical(b)?-1:P.canonical(a)>P.canonical(b)?1:0);
      Object.assign(data,layouts[0]);
    }
    const record={...first,data};try{return P.validate(record);}catch{return null;}
  }
  function evaluator(events,{sameOriginals=true}={}) {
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
          else if (!base.record) {const joined=sameOriginals?sameOriginal(records,heads.map(id=>events.get(id))):null;value=joined?{record:joined,conflict:null}:conflict('concurrent-create');}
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
  // Do NOT change evaluator semantics: existing immutable events hash their
  // projected bases. Offer a narrowly checked new causal event instead.
  function documentImportResolution(events,ids){
    const evaluation=evaluator(events),heads=evaluation.frontier(ids);
    if(heads.length<2)return null;
    const versions=heads.map(id=>events.get(id)),records=versions.map(e=>e.record);
    if(records.some(r=>r.entityType!=='document'))return null;
    let common=new Set(evaluation.ancestors(heads[0]));
    for(const head of heads.slice(1)){const ancestors=evaluation.ancestors(head);common=new Set([...common].filter(id=>ancestors.has(id)));}
    // Never auto-resolve divergent edits after a shared base, purge/edit,
    // unknown-base history, or a conflict in annotation/OCR content.
    if(common.size)return null;
    const projected=evaluation.project(heads);
    if(projected.conflict&&projected.conflict.reason!=='concurrent-create')return null;
    const docxLayout=records.every(r=>r.operation==='upsert'&&r.data.type==='docx'&&String(r.data.format).toUpperCase()==='DOCX');
    const record=sameOriginal(records,versions,{docxLayout});
    return record?{record,intent:projected.conflict?'resolve':'edit'}:null;
  }
  // User-approved policy: only a document read-position conflict may use its
  // saved reading clock. Never change evaluator semantics or immutable events.
  function documentPositionResolution(events, ids) {
    const evaluation = evaluator(events), heads = evaluation.frontier(ids);
    const conflict = evaluation.project(heads).conflict;
    if (conflict?.reason !== 'field-conflict' || !equal(conflict.fields, ['at'])) return null;
    const base = conflict.base, records = heads.map(id => events.get(id).record);
    if (!base || base.entityType !== 'document' || base.operation !== 'upsert' || base.parentId !== null || base.data?.deletedAt || !/^[a-f0-9]{64}$/.test(base.entityId)) return null;
    if (records.some(record => record.entityType !== 'document' || record.entityId !== base.entityId || record.operation !== 'upsert' || record.parentId !== null || record.data?.deletedAt ||
      !equal(record.data?.file, base.data.file) || record.data.file?.sha256 !== base.entityId ||
      !Number.isSafeInteger(record.data.at) || record.data.at < 1 || !Number.isSafeInteger(record.data.pages) || record.data.at > record.data.pages ||
      !Number.isSafeInteger(record.data.opened) || record.data.opened <= 0)) return null;
    const opened = Math.max(...records.map(record => record.data.opened));
    const latest = records.filter(record => record.data.opened === opened);
    const at = latest[0].data.at;
    if (latest.some(record => record.data.at !== at)) return null;
    // A scratch graph normalises just at/opened so the SAME field evaluator
    // merges all other metadata. It is never persisted or used as a hashed base.
    const scratch = new Map(events);
    for (const id of heads) {
      const event = events.get(id);
      scratch.set(id, { ...event, record:{ ...event.record, data:{ ...event.record.data, at, opened } } });
    }
    const joined = evaluator(scratch).project(heads);
    if (joined.conflict || !joined.record) return null;
    try { return { record:P.validate(structuredClone(joined.record)), intent:'resolve' }; } catch { return null; }
  }
  const E = globalThis.KeepitCoreEngine;
  globalThis.KeepitSyncMerge = Object.freeze(E ? { evaluator:E.routeEvaluator(evaluator),
    documentImportResolution:E.route('merge.documentImportResolution', documentImportResolution),
    documentPositionResolution:E.route('merge.documentPositionResolution', documentPositionResolution) }
    : { evaluator, documentImportResolution, documentPositionResolution });
})();
