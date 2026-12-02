// Live library synchronization boundary. Explicit internal API only; no UI,
// runtime receiver, automatic binding, scheduler or network transport.
(() => {
  'use strict';
  const P=KeepitSyncPayload,M=KeepitSyncMerge,I=KeepitSyncInbox,S=KeepitSyncSources;
  const equal=(a,b)=>P.canonical(a??null)===P.canonical(b??null),token=key=>P.canonical(key);
  const fail=code=>{throw Object.assign(new Error(code),{code});};
  const scope=ctx=>({accountId:ctx.accountId,datasetId:ctx.datasetId,datasetEpoch:ctx.datasetEpoch});
  async function packetFor(events,ctx){
    const files=new Map();for(const e of events)if(e.record.entityType==='document'&&e.record.operation==='upsert')files.set(e.record.data.file.sha256,e.record.data.file);
    const body={schema:2,scope:scope(ctx),events:[...events].sort((a,b)=>a.opId<b.opId?-1:a.opId>b.opId?1:0),files:[...files.values()].sort((a,b)=>a.sha256<b.sha256?-1:1)};
    return {...body,packetId:await P.hash(body)};
  }
  async function open(context){
    const initial=structuredClone(context);await KeepitSyncScope.validate(initial);
    const replica=await I.open('library',initial,{deferredFiles:true});let closed=false;
    const locked=(ctx,run,finish=result=>result)=>{
      const active=structuredClone(ctx);
      return navigator.locks.request('keepit-sync-library:v1',async()=>{
        if(closed)fail('library-closed');await KeepitSyncScope.validate(active);
        const result=await S.withSources(active,sources=>run(active,sources));
        // Replica-only export needs the library lock, not the native source locks.
        // Later native edits retain their outbox markers for the next capture.
        return finish(result,active);
      });
    };
    async function capture(ctx,sources,reuse=null){
      const before=await replica.export(ctx),events=new Map(before.packet.events.map(e=>[e.opId,e])),evaluate=M.evaluator(events),wire=[],blobs=new Map(),selected=[];
      for(const row of sources.rows){
        if(equal(row.checkpoint?.record,row.record))continue;
        let old=events.get(row.state.opId);
        if(old&&!equal(old.record,row.record)&&row.record.entityType==='annotation'){
          const withoutThumb=value=>{const next=structuredClone(value);if(next?.data)delete next.data.thumbnailUrl;return next;};
          if(equal(withoutThumb(old.record),withoutThumb(row.record))){await sources.reviseThumbnail(row);old=null;}
        }
        if(old){if(!equal(old.record,row.record))fail('library-untracked-source-mutation');selected.push({row,heads:[old.opId]});continue;}
        const parents=[...(row.checkpoint?.heads||[])].sort(),base=evaluate.project(parents);
        if(base.conflict)fail('library-unresolved-local-base');
        const intent=row.record.operation==='delete'?'delete':base.record?.operation==='delete'?'restore':'edit';
        const event={schema:2,opId:row.state.opId,replicaId:row.state.replicaId,seq:row.state.revision,parents,baseHash:await P.hash(base),intent,record:row.record,sourceHash:null};
        wire.push({...event,hash:await P.hash({scope:scope(ctx),event})});selected.push({row,heads:[event.opId]});
        if(row.blob)blobs.set(row.record.data.file.sha256,{sha256:row.record.data.file.sha256,blob:row.blob});
      }
      if(wire.length)await replica.receive(await packetFor(wire,ctx),[...blobs.values()],ctx);
      // Checkpoint only after the causal events are durable. Native source/state
      // and local pending markers are unchanged by this capture checkpoint.
      for(const {row,heads}of selected)await sources.commit(row,row.record,heads,row.blob);
      if(reuse&&!wire.length)reuse.exported=before;
      return wire.length;
    }
    async function apply(ctx,sources,exported=null){
      // A matching locally imported file can satisfy previously deferred binary dependencies.
      const pending=exported||await replica.export(ctx),hydrated=[];
      for(const descriptor of pending.missingFiles){
        for(const row of sources.rows)if(row.record.entityType==='document'&&row.record.entityId===descriptor.sha256&&row.blob&&row.record.data?.file?.sha256===descriptor.sha256){hydrated.push({sha256:descriptor.sha256,blob:row.blob});break;}
      }
      if(hydrated.length)await replica.receive(pending.packet,hydrated,ctx);
      let state=await replica.state(ctx),out=hydrated.length?await replica.export(ctx):pending;
      const files=new Map(out.blobs.map(b=>[b.sha256,b.blob])),blocked=[],applied=[],waiting=[];
      let reconciled=false;
      for(const item of state.entities){
        if(item.key[0]!=='document'||!item.projection.conflict||!files.has(item.key[1]))continue;
        const events=new Map(out.packet.events.map(e=>[e.opId,e])),resolution=M.documentImportResolution(events,item.heads)||M.documentPositionResolution(events,item.heads);
        if(!resolution)continue;
        // Exact heads CAS and the normal inbox writer preserve history/hash/scope.
        // Also repairs cached pre-688 import conflicts without deleting receipts.
        await replica.write(resolution.record,ctx,{expectedHeads:item.heads,intent:resolution.intent});
        reconciled=true;
      }
      if(reconciled){state=await replica.state(ctx);out=await replica.export(ctx);}
      const families=new Map(),ordinary=[];
      for(const item of state.entities){
        const record=item.projection.record||item.record||item.projection.conflict?.candidates?.[0]?.record;
        const id=item.key[0]==='document'?item.key[1]:record?.parentId;
        if(id){if(!families.has(id))families.set(id,[]);families.get(id).push(item);}else ordinary.push(item);
      }
      for(const [id,items]of families){
        if(items.some(item=>item.projection.conflict)){
          for(const item of items)blocked.push({key:item.key,reason:item.projection.conflict?'conflict':'family-conflict',projection:item.projection});continue;
        }
        const parent=items.find(item=>item.key[0]==='document')?.projection.record;
        if(parent?.operation==='upsert'&&!files.has(parent.data.file.sha256)){waiting.push(id);continue;}
        try{applied.push(...await sources.commitFamily(items,files));}
        catch(error){
          // Once the coordinator prepared a journal, do not process any other
          // family/source behind it. Recovery completes that accepted plan first.
          if([...sources.maps.lifecycle.values()].some(h=>h?.phase==='pending')||!(error.code||error.message||'').startsWith('incoming-'))throw error;
          // A prepare/annotations/finish failure may have happened after the
          // snapshot; inspect the durable header, not only the old in-memory map.
          const headers=await KeepitDocumentsStore.lifecycle.records();if(headers.some(h=>h.phase==='pending'))throw error;
          for(const item of items)blocked.push({key:item.key,reason:error.code||error.message,documentId:id});
        }
      }
      for(const item of ordinary){
        if(item.projection.conflict){blocked.push({key:item.key,reason:'conflict',projection:item.projection});continue;}
        const record=item.projection.record;if(!record)continue;
        try{
          const row=sources.locate(record);if(equal(row.checkpoint?.heads,item.heads)&&equal(row.record,record))continue;
          await sources.commit(row,record,item.heads,null);applied.push(item.key);
        }catch(error){blocked.push({key:item.key,reason:error.code||error.message||'source-write'});if(!String(error.code||error.message).startsWith('incoming-'))throw error;}
      }
      if(applied.length){
        LHN_ANNOTATIONS.notifyAnnotationsChanged({type:'refresh'});
        KeepitDocumentsStore.changes?.postMessage({documentId:null});
      }
      return {applied,blocked,waiting,conflicts:state.conflicts.map(c=>({key:c.key,heads:c.heads,projectionHash:c.projectionHash,reason:c.reason,fields:c.fields,candidates:c.candidates,base:c.base}))};
    }
    const api={
      driveState:ctx=>replica.driveState(structuredClone(ctx)),
      rememberDrive:(entry,ctx)=>replica.rememberDrive(entry,structuredClone(ctx)),
      // One source snapshot/lock boundary for a full transport exchange, including no-op polls.
      exchange:(packets,ctx)=>{const input=structuredClone(packets);return locked(ctx,async(active,sources)=>{
        const reuse={};await capture(active,sources,reuse);
        for(const out of input)await replica.receive(out.packet,out.blobs,active);
        return apply(active,sources,input.length?null:reuse.exported);
      },async(result,active)=>({...await replica.export(active),...result}));},
      receiveMany:(packets,ctx)=>{const input=structuredClone(packets);return locked(ctx,async(active,sources)=>{
        await capture(active,sources);
        for(const out of input)await replica.receive(out.packet,out.blobs,active);
        return apply(active,sources);
      });},
      capture:ctx=>locked(ctx,async(active,sources)=>{const captured=await capture(active,sources);return {captured,...await apply(active,sources)};}),
      receive:(packet,blobs,ctx)=>{const input=structuredClone(packet),binary=structuredClone(blobs);return locked(ctx,async(active,sources)=>{
        const captured=await capture(active,sources),received=await replica.receive(input,binary,active);return {captured,received,...await apply(active,sources)};
      });},
      export:ctx=>locked(ctx,async(active,sources)=>{await capture(active,sources);const result=await apply(active,sources);return {...await replica.export(active),...result};}),
      recover:ctx=>locked(ctx,async(active,sources)=>{await capture(active,sources);await replica.recover(active);return apply(active,sources);}),
      state:ctx=>replica.state(structuredClone(ctx)),
      resolve:(key,record,expectedHeads,ctx)=>{
        const identity=structuredClone(key),value=P.validate(structuredClone(record)),heads=structuredClone(expectedHeads);
        return locked(ctx,async(active,sources)=>{
          await capture(active,sources);
          if(!equal(identity,[value.entityType,value.entityId]))fail('library-resolution-identity');
          const current=await replica.read(...identity,active);if(!current?.projection.conflict)fail('library-not-conflicted');
          await replica.write(value,active,{expectedHeads:heads,intent:'resolve'});return apply(active,sources);
        });
      },
      close:()=>navigator.locks.request('keepit-sync-library:v1',async()=>{closed=true;await replica.close();})
    };
    return Object.freeze(api);
  }
  globalThis.KeepitSyncLibrary=Object.freeze({open});
})();
