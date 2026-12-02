// Portable <-> native mapping. No IO. Preserve device-only fields on updates.
(() => {
  'use strict';
  const P=globalThis.KeepitSyncPayload;
  const INDEX='dictation:session-index:v1', FAVORITES={ 'favorite-page':'lhnFavorites','favorite-note':'lhnFavoriteNotes','favorite-media':'lhnFavoriteVideos' };
  const fail=code=>{throw Object.assign(new Error(code),{code});};
  const webId=url=>{let hash=2166136261;for(const char of url)hash=Math.imul(hash^char.charCodeAt(0),16777619);return 'web-'+(hash>>>0).toString(16);};
  function address(record){
    const type=record.entityType,id=record.entityId;
    if(type==='annotation')return {group:'annotations',store:'annotations',id};
    if(['document','document-note','ocr'].includes(type))return {group:'documents',store:{document:'meta','document-note':'notes',ocr:'ocr'}[type],id};
    if(FAVORITES[type])return {group:'learning',store:FAVORITES[type],id};
    const source=id.startsWith('web:')?{kind:'web',url:id.slice(4)}:{kind:'youtube',videoId:id.slice(8)};
    const sid=source.kind==='web'?webId(source.url):source.videoId;
    if(type==='study-lesson')return {group:'learning',store:'dictation:'+sid,id:sid,source};
    if(type==='study-session')return {group:'learning',store:INDEX,id:source.kind+':'+sid,source};
    fail('incoming-unsupported-type');
  }
  const memberId=(key,item)=>key===INDEX?item?.sessionId||`${item?.sourceType}:${item?.sourceId}`:key==='lhnFavoriteVideos'?item?.videoId?'video:'+item.videoId:'url:'+item?.url:item;
  function storageEntries(key,value){
    if(key.startsWith('dictation:')&&key!==INDEX)return value===undefined?[]:[{type:'study-lesson',id:key.slice(10),value}];
    const type=key===INDEX?'study-session':Object.keys(FAVORITES).find(type=>FAVORITES[type]===key);
    if(!type)fail('incoming-storage-key');
    const list=key===INDEX?value?.sessions:value;if(list!==undefined&&!Array.isArray(list))fail('incoming-storage-list');
    return (list||[]).map(item=>({type,id:memberId(key,item),value:item}));
  }
  function storageKey(type,id){
    if(FAVORITES[type])return FAVORITES[type];if(type==='study-session')return INDEX;
    if(type==='study-lesson'&&/^[A-Za-z0-9_-]{6,256}$/.test(id))return 'dictation:'+id;
    fail('incoming-storage-key');
  }
  function value(record,old,prior,parent,{lifecycle=false}={}){
    if(record.operation==='delete')return undefined;
    const type=record.entityType,data=record.data,copy={...(old||{})};
    for(const key of Object.keys(prior?.data||{}))if(!['source','file','parentDeleted'].includes(key))delete copy[key];
    for(const [key,v]of Object.entries(data))if(!['source','file','parentDeleted'].includes(key))copy[key]=structuredClone(v);
    if(type==='favorite-page'||type==='favorite-note')return record.entityId;
    if(type==='favorite-media'){
      if(record.entityId.startsWith('video:')){copy.videoId=record.entityId.slice(6);delete copy.url;}else{copy.url=record.entityId.slice(4);delete copy.videoId;}return copy;
    }
    if(type==='study-lesson'||type==='study-session'){
      const a=address(record);copy.version??=1;
      if(a.source.kind==='web')copy.url=a.source.url;
      if(type==='study-session'){copy.sessionId=a.id;copy.sourceType=a.source.kind;copy.sourceId=a.id.slice(a.id.indexOf(':')+1);}
      return copy;
    }
    copy.id=record.entityId;
    if(type==='document'){
      if(!old&&(!data.name||!data.type))fail('incoming-document-metadata');
      copy.sourceKey=old?.sourceKey||crypto.randomUUID();
    }
    if(type==='annotation'){
      if(!lifecycle&&(data.parentDeleted||old?._keepitDocumentTrash))fail('incoming-parent-lifecycle');
      if(lifecycle){
        if(!!data.parentDeleted!==!!parent?.deletedAt)fail('incoming-lifecycle-incomplete');
        if(data.parentDeleted)copy._keepitDocumentTrash=record.parentId;else delete copy._keepitDocumentTrash;
      }
      if(data.source.kind==='web')copy.url=data.source.url;
      else{
        if(!parent||(!lifecycle&&parent.deletedAt))fail('incoming-missing-parent');
        const key=parent.sourceKey||parent.id;if(!/^[a-zA-Z0-9-]{16,80}$/.test(key))fail('incoming-parent-source-key');
        const url=new URL(browser.runtime.getURL('pages/dashboard.html'));url.searchParams.set('document',key);copy.url=url.href;
      }
    }
    return copy;
  }
  function replaceStorage(key,current,id,next){
    if(key.startsWith('dictation:')&&key!==INDEX)return next;
    const list=key===INDEX?current?.sessions:current,items=list||[];
    if(!Array.isArray(items))fail('incoming-storage-list');
    const out=items.slice(),index=out.findIndex(item=>memberId(key,item)===id);
    if(index>=0){if(next===undefined)out.splice(index,1);else out[index]=next;}else if(next!==undefined)out.push(next);
    return key===INDEX?{...(current||{}),version:current?.version||1,sessions:out}:out;
  }
  globalThis.KeepitSyncNative=Object.freeze({address,storageEntries,storageKey,value,replaceStorage,INDEX,FAVORITES});
})();
