// Shared manual/opt-in automatic Drive transport. Immutable appData packets; never patch/delete a remote file.
(() => {
  'use strict';
  const API='https://www.googleapis.com/drive/v3/',UPLOAD='https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,version,md5Checksum';
  const MAX=138*1024*1024,HEADER=9*1024*1024,TOTAL=512*1024*1024;
  const tag=row=>typeof row?.version==='string'&&/^[0-9]+$/.test(row.version)&&/^[a-f0-9]{32}$/.test(row.md5Checksum||'')?row.version+':'+row.md5Checksum:null;
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,HASH=/^[0-9a-f]{64}$/;
  const P=KeepitSyncPayload,FILES_CONSENT='keepitDriveFilesConsent';
  let busy=false,proposal=null,metrics=null,diagnostic=null,automaticGuard=null;
  const step=(stage,values={})=>{if(diagnostic)Object.assign(diagnostic,{stage},values);};
  const fail=(code,reason)=>{if(reason&&diagnostic)diagnostic.reason=reason;throw Object.assign(new Error(code),{code});};
  const alive=access=>{if(automaticGuard&&!automaticGuard())fail('driveCancelled');if(!LHN_AUTH.isDriveCurrent(access))fail('driveExpired');};
  const digest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
  async function limited(response,max){
    if(Number(response.headers.get('Content-Length'))>max)fail('driveLimit');
    const reader=response.body?.getReader();if(!reader)fail('driveNetwork');
    const parts=[];let bytes=0;
    try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>max)fail('driveLimit');parts.push(next.value);}}
    catch(error){await reader.cancel().catch(()=>{});throw error;}
    finally{reader.releaseLock();}
    return new Blob(parts);
  }
  async function request(access,url,options={},binary=false){
    alive(access);
    if(metrics){metrics.requests++;if(options.body instanceof Blob)metrics.uploadBytes+=options.body.size;}
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
    const fence=setInterval(()=>{if(!LHN_AUTH.isDriveCurrent(access)||(automaticGuard&&!automaticGuard()))controller.abort();},250);
    try{
      const response=await fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+access.token},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
      step(diagnostic?.stage||'access',{httpStatus:response.status});
      if(!response.ok){
        const text=await (await limited(response,65536)).text();let body;try{body=JSON.parse(text);}catch{}
        const reasons=(body?.error?.errors||[]).map(e=>e.reason);
        if(response.status===401){await LHN_AUTH.forgetDrive(access);fail('driveExpired');}
        if(response.status===507||reasons.includes('storageQuotaExceeded'))fail('driveQuota');
        if(response.status===429||reasons.some(r=>['rateLimitExceeded','userRateLimitExceeded','dailyLimitExceeded'].includes(r)))fail('driveRate');
        if(response.status===403){await LHN_AUTH.forgetDrive(access);fail('drivePermission');}
        fail('driveNetwork');
      }
      const blob=await limited(response,binary?MAX:1024*1024);if(metrics){if(binary){metrics.downloadBytes+=blob.size;metrics.downloadPackets++;}else metrics.listBytes+=blob.size;}alive(access);
      return binary?blob:JSON.parse(await blob.text());
    }catch(error){if(typeof error.code==='string')throw error;alive(access);fail('driveNetwork');}
    finally{clearTimeout(timer);clearInterval(fence);}
  }
  async function listing(access){
    step('listing',{namespaceFiltered:true});
    const owner=String(access.accountId).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
    const rows=[];let pageToken='',pages=0;
    do{
      const url=new URL(API+'files');
      for(const [key,value]of Object.entries({spaces:'appDataFolder',q:"trashed = false and appProperties has { key='keepitManual' and value='1' } and appProperties has { key='accountId' and value='"+owner+"' }",pageSize:'100',fields:'nextPageToken,incompleteSearch,files(id,size,version,md5Checksum,appProperties)',...(pageToken?{pageToken}:{})}))url.searchParams.set(key,value);
      step('listing',{page:pages+1});
      const result=await request(access,url.href);
      if(!Array.isArray(result.files)||result.incompleteSearch){step('listing',{hasFiles:Array.isArray(result.files),incompleteSearch:result.incompleteSearch===true});fail('driveFormat','list.response');}
      for(const row of result.files){
        const p=row.appProperties;
        if(!/^[A-Za-z0-9_-]{1,200}$/.test(row.id)||!p||p.accountId!==access.accountId||!UUID.test(p.datasetId)||!HASH.test(p.packetId)||!HASH.test(p.contentHash)||!Number.isSafeInteger(Number(row.size))||Number(row.size)<4||Number(row.size)>MAX){
          step('listing',{row:rows.length+1,validId:/^[A-Za-z0-9_-]{1,200}$/.test(row.id),hasProperties:!!p,hasAccount:Object.prototype.hasOwnProperty.call(p||{},'accountId'),validAccount:typeof p?.accountId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(p.accountId),accountMatches:p?.accountId===access.accountId,validDataset:UUID.test(p?.datasetId),validPacket:HASH.test(p?.packetId),validHash:HASH.test(p?.contentHash),validSize:Number.isSafeInteger(Number(row.size))&&Number(row.size)>=4&&Number(row.size)<=MAX});
          fail('driveFormat','list.row');
        }
        rows.push(row);
      }
      pageToken=result.nextPageToken||'';
      if(++pages>20||rows.length>256||rows.reduce((n,r)=>n+Number(r.size),0)>TOTAL)fail('driveLimit');
    }while(pageToken);
    step('listing',{remotePackets:rows.length});return rows;
  }
  async function dataset(rows,state,access){
    const ids=[...new Set(rows.map(row=>row.appProperties.datasetId))];
    if(state.status==='account-mismatch')fail('scope-account-mismatch');
    if(!['bound','unbound'].includes(state.status))fail('scope-signed-out');
    if(ids.length>1||(state.status==='bound'&&ids.length&&ids[0]!==state.datasetId))fail('driveDataset');
    if(ids.length)return ids[0];
    if(state.status==='bound')return state.datasetId;
    // Same first dataset on simultaneous fresh devices, without a remote mutable manifest.
    const h=await P.hash({application:'keepit-drive-manual-v1',accountId:access.accountId});
    return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);
  }
  function select(packet,blobs,files){return {packet,blobs:files?blobs:[]};}
  async function encode(out){
    const files=out.blobs.map(item=>({sha256:item.sha256,bytes:item.blob.size}));
    const header=new TextEncoder().encode(JSON.stringify({schema:3,packet:out.packet,files,requires:out.requires}));
    if(header.byteLength>HEADER)fail('driveLimit');
    const size=new Uint8Array(4);new DataView(size.buffer).setUint32(0,header.byteLength);
    const result=new Blob([size,header,...out.blobs.map(b=>b.blob)],{type:'application/octet-stream'});
    if(result.size>MAX)fail('driveLimit');return result;
  }
  async function decode(blob,row,access,id){
    if(blob.size!==Number(row.size))fail('driveFormat','envelope.size');
    if(await digest(blob)!==row.appProperties.contentHash)fail('driveFormat','envelope.hash');
    const length=new DataView(await blob.slice(0,4).arrayBuffer()).getUint32(0);
    if(length>HEADER||length+4>blob.size)fail('driveFormat','header.length');
    let header;try{header=JSON.parse(await blob.slice(4,length+4).text());}catch{fail('driveFormat','header.json');}
    const packet=header?.packet;
    step('decoding',{envelopeSchema:Number.isSafeInteger(header?.schema)?header.schema:0,packetSchema:Number.isSafeInteger(packet?.schema)?packet.schema:0,events:Array.isArray(packet?.events)?packet.events.length:0,binaries:Array.isArray(header?.files)?header.files.length:0,requires:Array.isArray(header?.requires)?header.requires.length:0,accountMatches:packet?.scope?.accountId===access.accountId,datasetMatches:packet?.scope?.datasetId===id,epochMatches:packet?.scope?.datasetEpoch===1,packetMatches:packet?.packetId===row.appProperties.packetId});
    if(![1,2,3].includes(header?.schema)||!Array.isArray(header.files)||header.files.length>1000||!packet||packet.schema!==2||packet.scope?.accountId!==access.accountId||packet.scope?.datasetId!==id||packet.scope?.datasetEpoch!==1||packet.packetId!==row.appProperties.packetId||!Array.isArray(packet.events)||packet.events.length>1000||!Array.isArray(packet.files))fail('driveFormat','header.fields');
    const requires=header.schema===3?header.requires:[];
    if(!Array.isArray(requires)||requires.length>256||requires.some(h=>!HASH.test(h)||h===row.appProperties.contentHash)||new Set(requires).size!==requires.length)fail('driveFormat','dependency.fields');
    const {packetId,...body}=packet;if(await P.hash(body)!==packetId)fail('driveFormat','packet.hash');
    let offset=length+4;const blobs=[],seen=new Set();
    for(const file of header.files){
      if(!HASH.test(file.sha256)||seen.has(file.sha256)||!Number.isSafeInteger(file.bytes)||file.bytes<0||offset+file.bytes>blob.size)fail('driveFormat','binary.fields');
      const descriptor=packet.files.find(d=>d.sha256===file.sha256);
      if(!descriptor||descriptor.bytes!==file.bytes)fail('driveFormat','binary.descriptor');
      const original=blob.slice(offset,offset+file.bytes);
      if(await digest(original)!==file.sha256)fail('driveFormat','binary.hash');
      blobs.push({sha256:file.sha256,blob:original});offset+=file.bytes;seen.add(file.sha256);
    }
    if(offset!==blob.size||(header.schema===1&&seen.size!==packet.files.length))fail('driveFormat','envelope.trailing');return {packet,blobs,requires};
  }
  function uniqueRows(rows){
    const map=new Map();for(const row of rows){
      const hash=row.appProperties.contentHash,old=map.get(hash);
      if(old&&(old.appProperties.packetId!==row.appProperties.packetId||Number(old.size)!==Number(row.size)))fail('driveFormat','list.duplicate');
      map.set(hash,row);
    }return [...map.values()];
  }
  function ordered(entries){
    const remaining=new Map(entries.map(row=>[row.hash,row])),done=new Set(),result=[];
    if(entries.some(row=>row.requires.some(hash=>!remaining.has(hash))))fail('driveFormat','dependency.missing');
    while(remaining.size){
      let advanced=false;
      for(const [hash,row]of remaining)if(row.requires.every(parent=>done.has(parent))){result.push(row);done.add(hash);remaining.delete(hash);advanced=true;}
      if(!advanced)fail('driveFormat','dependency.cycle');
    }return result;
  }
  async function delta(all,entries,includeFiles){
    const known=new Set(entries.flatMap(row=>row.events)),remoteFiles=new Set(entries.flatMap(row=>row.files));
    const events=new Map(all.packet.events.filter(e=>!known.has(e.opId)).map(e=>[e.opId,e]));
    const blobs=includeFiles?all.blobs.filter(b=>!remoteFiles.has(b.sha256)):[];
    for(const blob of blobs){
      const source=all.packet.events.find(e=>e.record.entityType==='document'&&e.record.operation==='upsert'&&e.record.data.file.sha256===blob.sha256);
      if(!source)fail('driveFormat','delta.original');events.set(source.opId,source);
    }
    if(!events.size&&!blobs.length)return null;
    const files=new Map();for(const e of events.values())if(e.record.entityType==='document'&&e.record.operation==='upsert')files.set(e.record.data.file.sha256,e.record.data.file);
    const body={schema:2,scope:all.packet.scope,events:[...events.values()].sort((a,b)=>a.opId<b.opId?-1:1),files:[...files.values()].sort((a,b)=>a.sha256<b.sha256?-1:1)};
    const referenced=new Set(entries.flatMap(row=>row.requires)),requires=entries.map(row=>row.hash).filter(hash=>!referenced.has(hash)).sort();
    return {packet:{...body,packetId:await P.hash(body)},blobs,requires};
  }
  const checkpoint=(row,out,includeFiles)=>({hash:row.appProperties.contentHash,bytes:Number(row.size),tag:tag(row),packet:out.packet,files:out.blobs.map(b=>b.sha256).sort(),retainedFiles:includeFiles?out.blobs.map(b=>b.sha256).sort():[],requires:out.requires});
  async function prepare(includeFiles,progress){
    step('access',{includeFiles:includeFiles===true});
    if(typeof includeFiles!=='boolean')fail('driveFormat','input.files');
    await globalThis.KeepitEntitlements?.sync(includeFiles);
    progress('checking');
    const access=await LHN_AUTH.driveAccess(),state=await KeepitSyncScope.inspect();
    await dataset([],state,access); // Reject another local owner before querying their Drive namespace.
    const rows=await listing(access),id=await dataset(rows,state,access);
    alive(access);
    const binding=state.status==='unbound'?await KeepitSyncScope.proposeBinding(id):null;
    const saved=(await browser.storage.local.get(FILES_CONSENT))[FILES_CONSENT];
    const filesApproved=saved?.accountId===access.accountId&&saved?.datasetId===id&&saved?.datasetEpoch===state.datasetEpoch&&saved?.includeFiles===true;
    const requiresConsent=!!binding||(includeFiles&&!filesApproved);
    proposal={nonce:crypto.randomUUID(),access,datasetId:id,binding,includeFiles,requiresConsent,expires:Math.min(Date.now()+300000,access.expires)};
    return {nonce:proposal.nonce,email:access.email,adopting:!!binding,remotePackets:rows.length,includeFiles,requiresConsent};
  }
  async function run(nonce,progress,confirmed){
    const plan=proposal;proposal=null;
    if(!plan||plan.nonce!==nonce||plan.expires<=Date.now()||(plan.requiresConsent&&confirmed!==true))fail('driveConsent');
    step('access',{includeFiles:plan.includeFiles});
    await globalThis.KeepitEntitlements?.sync(plan.includeFiles);
    const access=plan.access;alive(access);progress('checking');
    const state=await KeepitSyncScope.inspect(),rows=await listing(access),id=await dataset(rows,state,access);
    if(id!==plan.datasetId)fail('driveConsent');
    let context,library;
    try{
      if(!plan.binding){context=await KeepitSyncScope.capture();library=await KeepitSyncLibrary.open(context);}
      step('checkpoint');
      const saved=library?await library.driveState(context):{entries:[],files:[]},localFiles=new Set(saved.files),unique=uniqueRows(rows),entries=[],downloaded=new Map();
      const wanted=unique.filter(row=>{
        const entry=saved.entries.find(e=>e.hash===row.appProperties.contentHash&&e.packetId===row.appProperties.packetId&&e.bytes===Number(row.size)&&e.tag&&e.tag===tag(row));
        if(entry&&(!plan.includeFiles||entry.files.every(hash=>localFiles.has(hash)))){entries.push(entry);return false;}
        return true;
      });
      step('downloading',{remotePackets:unique.length,pendingPackets:wanted.length,downloaded:0,cached:entries.length});
      progress('downloading',0,wanted.length);
      for(const row of wanted){
        for(const key of ['envelopeSchema','packetSchema','events','binaries','requires','accountMatches','datasetMatches','epochMatches','packetMatches'])delete diagnostic[key];
        step('downloading',{row:unique.indexOf(row)+1});
        await globalThis.KeepitEntitlements?.sync(plan.includeFiles);
        const blob=await request(access,API+'files/'+encodeURIComponent(row.id)+'?alt=media',{},true),out=await decode(blob,row,access,id),entry=checkpoint(row,out,plan.includeFiles);
        entries.push({...entry,events:out.packet.events.map(e=>e.opId),packetId:out.packet.packetId});downloaded.set(entry.hash,{row,out});step('decoding',{downloaded:downloaded.size});progress('downloading',downloaded.size,wanted.length);
      }
      // New deltas have explicit immutable envelope dependencies, not wall-clock order.
      // Validate even cached dependency links before touching sources or adopting.
      step('dependencies');
      const order=ordered(entries),packets=order.filter(e=>downloaded.has(e.hash)).map(e=>select(downloaded.get(e.hash).out.packet,downloaded.get(e.hash).out.blobs,plan.includeFiles));
      alive(access);
      if(plan.binding){step('binding');await KeepitSyncScope.confirmBinding(plan.binding);context=await KeepitSyncScope.capture();library=await KeepitSyncLibrary.open(context);}
      step(packets.length?'receiving':'exporting');progress(packets.length?'merging':'preparing',0,packets.length);
      await globalThis.KeepitEntitlements?.sync(plan.includeFiles);
      const all=await library.exchange(packets,context);alive(access);
      try { const review=globalThis.LHN_ERROR_LOGGER?.summarizeReview?.(all); if(review)diagnostic.review=review; } catch { /* Optional diagnostics never alter the transfer or merge result. */ }
      if(packets.length){
        progress('merging',packets.length,packets.length);step('checkpoint');
        for(const {row,out}of downloaded.values()){alive(access);if(tag(row))await library.rememberDrive(checkpoint(row,out,plan.includeFiles),context);}
      }
      step('delta');progress('preparing');const out=await delta(all,entries,plan.includeFiles);
      let uploaded=false;
      if(out){
        step('encoding');const blob=await encode(out),hash=await digest(blob);
        step('uploading');progress('uploading');const boundary='keepit-'+crypto.randomUUID();
        const metadata={name:'keepit-'+out.packet.packetId+'.bin',parents:['appDataFolder'],appProperties:{keepitManual:'1',accountId:access.accountId,datasetId:id,packetId:out.packet.packetId,contentHash:hash}};
        const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);
        alive(access);await KeepitSyncScope.validate(context);
        await globalThis.KeepitEntitlements?.sync(plan.includeFiles);
        const created=await request(access,UPLOAD,{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
        if(typeof created?.id!=='string'||!created.id)fail('driveFormat','upload.response');uploaded=true;
        step('checkpoint');
        if(tag(created))await library.rememberDrive(checkpoint({...created,size:blob.size,appProperties:metadata.appProperties},out,true),context);
      }
      alive(access);await KeepitSyncScope.validate(context);
      if(plan.includeFiles&&plan.requiresConsent){
        // Device-local approval only. A failed preference write merely asks again.
        await browser.storage.local.set({[FILES_CONSENT]:{accountId:context.accountId,datasetId:id,datasetEpoch:context.datasetEpoch,includeFiles:true}}).catch(()=>{});
      }
      return {completedAt:Date.now(),received:downloaded.size,uploaded,conflicts:all.conflicts.length,blocked:all.blocked.length,waiting:all.waiting.length,includeFiles:plan.includeFiles};
    }finally{await library?.close();}
  }
  async function handle(message,sender){
    if(!['KEEPIT_DRIVE_PREPARE','KEEPIT_DRIVE_RUN','KEEPIT_DRIVE_CANCEL','KEEPIT_DRIVE_ATTACH'].includes(message?.type))return;
    const page=sender?.url?.split(/[?#]/,1)[0];
    const allowed=message.type==='KEEPIT_DRIVE_ATTACH'?['pages/dashboard.html','pages/documents.html']:['pages/dashboard.html'];
    if(sender?.id!==browser.runtime.id||!allowed.some(path=>page===browser.runtime.getURL(path)))return {ok:false,error:'authForbidden'};
    if(message.type==='KEEPIT_DRIVE_ATTACH'){
      // Replay only already-consented, durable data after local import. No token/network/upload.
      if(!HASH.test(message.documentId))return {ok:false,error:'driveFormat'};
      try{
        const state=await KeepitSyncScope.inspect();if(state.status!=='bound')return {ok:true,skipped:true};
        const context=await KeepitSyncScope.capture(),library=await KeepitSyncLibrary.open(context);
        try{
          const result=await library.recover(context),id=message.documentId;
          const belongs=item=>item.key[0]==='document'?item.key[1]===id:item.documentId===id||item.projection?.record?.parentId===id||item.candidates?.some(c=>c.record.parentId===id)||item.projection?.conflict?.candidates?.some(c=>c.record.parentId===id);
          return {ok:true,waiting:result.waiting.includes(id)?1:0,blocked:result.blocked.filter(belongs).length,conflicts:result.conflicts.filter(belongs).length};
        }finally{await library.close();}
      }catch(error){return {ok:false,error:error.code||'driveFailed'};}
    }
    return execute(message);
  }
  async function execute(message,grant=null){
    if(busy||(grant&&proposal&&proposal.expires>Date.now()))return {ok:false,error:'driveBusy'};
    if(message.type==='KEEPIT_DRIVE_CANCEL'){proposal=null;return {ok:true};}
    busy=true;
    automaticGuard=grant?.isCurrent||null;
    // Keep alive only while a transfer is running; alarms own scheduling.
    const timer=setInterval(()=>{browser.runtime.getPlatformInfo?.().catch(()=>{});},20000);
    const requestId=typeof message.requestId==='string'&&UUID.test(message.requestId)?message.requestId:null;
    diagnostic={operation:message.type==='KEEPIT_DRIVE_PREPARE'?'prepare':'run',stage:'access',automatic:!!grant};
    const started=performance.now();metrics={requests:0,downloadBytes:0,downloadPackets:0,uploadBytes:0,listBytes:0,phaseMs:{}};let phaseStarted=started,phase='checking';
    const finishMetrics=()=>{const now=performance.now();metrics.phaseMs[phase]=(metrics.phaseMs[phase]||0)+now-phaseStarted;metrics.elapsedMs=now-started;return metrics;};
    let sequence=0;
    const progress=(next,completed=0,total=0)=>{
      const now=performance.now();metrics.phaseMs[phase]=(metrics.phaseMs[phase]||0)+now-phaseStarted;phase=next;phaseStarted=now;
      if(requestId)browser.runtime.sendMessage({type:'KEEPIT_DRIVE_PROGRESS',requestId,sequence:++sequence,phase:next,completed,total}).catch(()=>{});
    };
    const log=async(outcome)=>{
      const detail={...diagnostic,outcome,...finishMetrics(),elapsedMs:Math.round(performance.now()-started)};
      try{await globalThis.LHN_ERROR_LOGGER?.append({component:'background',severity:outcome==='ok'?'info':'error',code:'sync.drive',diagnostic:detail});}catch{/* Diagnostics must never change sync outcome. */}
    };
    try{
      let result;
      if(grant){
        await grant.validate();
        const state=await KeepitSyncScope.inspect();
        if(state.status!=='bound'||state.accountId!==grant.accountId||state.datasetId!==grant.datasetId||state.datasetEpoch!==grant.datasetEpoch)fail('driveConsent');
        const plan=await prepare(message.includeFiles,progress);
        if(plan.requiresConsent)fail('driveConsent');
        await grant.validate();
        result=await run(plan.nonce,progress,false);
      }else result=await (message.type==='KEEPIT_DRIVE_PREPARE'?prepare(message.includeFiles,progress):run(message.nonce,progress,message.confirmed));
      await log('ok');return {ok:true,...result,metrics};
    }catch(error){await log(error.authCode||error.code||'driveFailed');return {ok:false,error:error.authCode||error.code||'driveFailed'};}
    finally{clearInterval(timer);if(grant)proposal=null;automaticGuard=null;metrics=null;diagnostic=null;busy=false;}
  }
  globalThis.KeepitDriveSync=Object.freeze({handle,automatic:grant=>execute({type:'KEEPIT_DRIVE_RUN',includeFiles:grant.includeFiles},grant)});
})();
