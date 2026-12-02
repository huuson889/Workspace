// Manual-only Drive transport. Immutable appData packets; never patch/delete a remote file.
(() => {
  'use strict';
  const API='https://www.googleapis.com/drive/v3/',UPLOAD='https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
  const MAX=138*1024*1024,HEADER=9*1024*1024,TOTAL=512*1024*1024;
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,HASH=/^[0-9a-f]{64}$/;
  const P=KeepitSyncPayload,FILES_CONSENT='keepitDriveFilesConsent';
  let busy=false,proposal=null;
  const fail=code=>{throw Object.assign(new Error(code),{code});};
  const alive=access=>{if(!LHN_AUTH.isDriveCurrent(access))fail('driveExpired');};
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
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
    const fence=setInterval(()=>{if(!LHN_AUTH.isDriveCurrent(access))controller.abort();},250);
    try{
      const response=await fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+access.token},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
      if(!response.ok){
        const text=await (await limited(response,65536)).text();let body;try{body=JSON.parse(text);}catch{}
        const reasons=(body?.error?.errors||[]).map(e=>e.reason);
        if(response.status===401){await LHN_AUTH.forgetDrive(access);fail('driveExpired');}
        if(response.status===507||reasons.includes('storageQuotaExceeded'))fail('driveQuota');
        if(response.status===429||reasons.some(r=>['rateLimitExceeded','userRateLimitExceeded','dailyLimitExceeded'].includes(r)))fail('driveRate');
        if(response.status===403){await LHN_AUTH.forgetDrive(access);fail('drivePermission');}
        fail('driveNetwork');
      }
      const blob=await limited(response,binary?MAX:1024*1024);alive(access);
      return binary?blob:JSON.parse(await blob.text());
    }catch(error){if(typeof error.code==='string')throw error;fail(LHN_AUTH.isDriveCurrent(access)?'driveNetwork':'driveExpired');}
    finally{clearTimeout(timer);clearInterval(fence);}
  }
  async function listing(access){
    const rows=[];let pageToken='',pages=0;
    do{
      const url=new URL(API+'files');
      for(const [key,value]of Object.entries({spaces:'appDataFolder',q:"trashed = false and appProperties has { key='keepitManual' and value='1' }",pageSize:'100',fields:'nextPageToken,incompleteSearch,files(id,size,appProperties)',...(pageToken?{pageToken}:{})}))url.searchParams.set(key,value);
      const result=await request(access,url.href);
      if(!Array.isArray(result.files)||result.incompleteSearch)fail('driveFormat');
      for(const row of result.files){
        const p=row.appProperties;
        if(!/^[A-Za-z0-9_-]{1,200}$/.test(row.id)||!p||p.accountId!==access.accountId||!UUID.test(p.datasetId)||!HASH.test(p.packetId)||!HASH.test(p.contentHash)||!Number.isSafeInteger(Number(row.size))||Number(row.size)<4||Number(row.size)>MAX)fail('driveFormat');
        rows.push(row);
      }
      pageToken=result.nextPageToken||'';
      if(++pages>20||rows.length>256||rows.reduce((n,r)=>n+Number(r.size),0)>TOTAL)fail('driveLimit');
    }while(pageToken);
    return rows;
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
    const header=new TextEncoder().encode(JSON.stringify({schema:2,packet:out.packet,files}));
    if(header.byteLength>HEADER)fail('driveLimit');
    const size=new Uint8Array(4);new DataView(size.buffer).setUint32(0,header.byteLength);
    const result=new Blob([size,header,...out.blobs.map(b=>b.blob)],{type:'application/octet-stream'});
    if(result.size>MAX)fail('driveLimit');return result;
  }
  async function decode(blob,row,access,id){
    if(blob.size!==Number(row.size)||await digest(blob)!==row.appProperties.contentHash)fail('driveFormat');
    const length=new DataView(await blob.slice(0,4).arrayBuffer()).getUint32(0);
    if(length>HEADER||length+4>blob.size)fail('driveFormat');
    let header;try{header=JSON.parse(await blob.slice(4,length+4).text());}catch{fail('driveFormat');}
    const packet=header?.packet;
    if(![1,2].includes(header?.schema)||!Array.isArray(header.files)||header.files.length>1000||!packet||packet.schema!==2||packet.scope?.accountId!==access.accountId||packet.scope?.datasetId!==id||packet.scope?.datasetEpoch!==1||packet.packetId!==row.appProperties.packetId||!Array.isArray(packet.events)||packet.events.length>1000||!Array.isArray(packet.files))fail('driveFormat');
    const {packetId,...body}=packet;if(await P.hash(body)!==packetId)fail('driveFormat');
    let offset=length+4;const blobs=[],seen=new Set();
    for(const file of header.files){
      if(!HASH.test(file.sha256)||seen.has(file.sha256)||!Number.isSafeInteger(file.bytes)||file.bytes<0||offset+file.bytes>blob.size)fail('driveFormat');
      const descriptor=packet.files.find(d=>d.sha256===file.sha256);
      if(!descriptor||descriptor.bytes!==file.bytes)fail('driveFormat');
      const original=blob.slice(offset,offset+file.bytes);
      if(await digest(original)!==file.sha256)fail('driveFormat');
      blobs.push({sha256:file.sha256,blob:original});offset+=file.bytes;seen.add(file.sha256);
    }
    if(offset!==blob.size||(header.schema===1&&seen.size!==packet.files.length))fail('driveFormat');return {packet,blobs};
  }
  async function prepare(includeFiles,progress){
    if(typeof includeFiles!=='boolean')fail('driveFormat');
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
    const access=plan.access;alive(access);progress('checking');
    const state=await KeepitSyncScope.inspect(),rows=await listing(access),id=await dataset(rows,state,access);
    if(id!==plan.datasetId)fail('driveConsent');
    // Download and check envelopes before binding/applying. A failure is safe to retry.
    const packets=[],seen=new Set(),unique=rows.filter(row=>{const h=row.appProperties.contentHash;if(seen.has(h))return false;seen.add(h);return true;});
    progress('downloading',0,unique.length);
    for(const row of unique){
      const blob=await request(access,API+'files/'+encodeURIComponent(row.id)+'?alt=media',{},true);
      const out=await decode(blob,row,access,id);packets.push(select(out.packet,out.blobs,plan.includeFiles));progress('downloading',packets.length,unique.length);
    }
    alive(access);
    if(plan.binding)await KeepitSyncScope.confirmBinding(plan.binding);
    const context=await KeepitSyncScope.capture(),library=await KeepitSyncLibrary.open(context);
    try{
      progress('merging',0,packets.length);let merged=0;
      for(const out of packets){alive(access);await KeepitSyncScope.validate(context);await library.receive(out.packet,out.blobs,context);progress('merging',++merged,packets.length);}
      progress('preparing');
      alive(access);const all=await library.export(context),out=await select(all.packet,all.blobs,plan.includeFiles);
      let uploaded=false;
      const blob=await encode(out),hash=await digest(blob);
      if(!rows.some(row=>row.appProperties.contentHash===hash)){
        progress('uploading');const boundary='keepit-'+crypto.randomUUID();
        const metadata={name:'keepit-'+out.packet.packetId+'.bin',parents:['appDataFolder'],appProperties:{keepitManual:'1',accountId:access.accountId,datasetId:id,packetId:out.packet.packetId,contentHash:hash}};
        const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);
        alive(access);await KeepitSyncScope.validate(context);
        const created=await request(access,UPLOAD,{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
        if(typeof created?.id!=='string'||!created.id)fail('driveFormat');uploaded=true;
      }
      alive(access);await KeepitSyncScope.validate(context);
      if(plan.includeFiles&&plan.requiresConsent){
        // Device-local approval only. A failed preference write merely asks again.
        await browser.storage.local.set({[FILES_CONSENT]:{accountId:context.accountId,datasetId:id,datasetEpoch:context.datasetEpoch,includeFiles:true}}).catch(()=>{});
      }
      return {completedAt:Date.now(),received:packets.length,uploaded,conflicts:all.conflicts.length,blocked:all.blocked.length,waiting:all.waiting.length,includeFiles:plan.includeFiles};
    }finally{await library.close();}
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
    if(busy)return {ok:false,error:'driveBusy'};
    if(message.type==='KEEPIT_DRIVE_CANCEL'){proposal=null;return {ok:true};}
    busy=true;
    // MV3 keepalive during an explicitly requested manual transfer only; not a scheduler.
    const timer=setInterval(()=>{browser.runtime.getPlatformInfo?.().catch(()=>{});},20000);
    const requestId=typeof message.requestId==='string'&&UUID.test(message.requestId)?message.requestId:null;
    let sequence=0;
    const progress=(phase,completed=0,total=0)=>{
      if(requestId)browser.runtime.sendMessage({type:'KEEPIT_DRIVE_PROGRESS',requestId,sequence:++sequence,phase,completed,total}).catch(()=>{});
    };
    try{return {ok:true,...await (message.type==='KEEPIT_DRIVE_PREPARE'?prepare(message.includeFiles,progress):run(message.nonce,progress,message.confirmed))};}
    catch(error){return {ok:false,error:error.authCode||error.code||'driveFailed'};}
    finally{clearInterval(timer);busy=false;}
  }
  globalThis.KeepitDriveSync=Object.freeze({handle});
})();
