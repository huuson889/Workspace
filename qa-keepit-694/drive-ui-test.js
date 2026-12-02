(async()=>{
const tests=[],errors=[],pending=new Map();
const check=(name,value)=>{tests.push({name,pass:!!value});if(!value)throw Error(name);},eq=(name,a,b)=>check(name,JSON.stringify(a)===JSON.stringify(b));
addEventListener('message',e=>{if(e.data?.type!=='qa-result')return;const p=pending.get(e.data.nonce);if(!p)return;pending.delete(e.data.nonce);e.data.error?p.reject(Error(e.data.error)):p.resolve(e.data.value);});
const call=(f,code)=>new Promise((resolve,reject)=>{const nonce=crypto.randomUUID();pending.set(nonce,{resolve,reject});f.contentWindow.postMessage({type:'qa-eval',nonce,code},'*');});
const boot=(width,query='')=>new Promise(resolve=>{const f=document.createElement('iframe');f.width=width;f.height=width===390?844:900;const listener=e=>{if(e.source===f.contentWindow&&e.data?.type==='qa-ready'){removeEventListener('message',listener);resolve(f);}};addEventListener('message',listener);f.src='/qa/drive-ui-frame.html'+query;document.getElementById('peers').append(f);});
try{
 for(const width of [1512,390]){
  const f=await boot(width);
  eq(width+' original files default off',await call(f,"document.getElementById('settingsDriveFiles').checked"),false);
  check(width+' automatic sync disabled',await call(f,"document.getElementById('settingsDriveAuto').disabled&&!document.getElementById('settingsDriveAuto').checked"));
  eq(width+' connect enabled',await call(f,"document.getElementById('settingsDriveSync').disabled"),false);
  await call(f,"QA.state.profile=null;QA.click('settingsDriveSync')");eq(width+' guest opens real sign-in hook',await call(f,'QA.state.authOpened'),1);eq(width+' guest makes no permission request',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_AUTH_DRIVE_CONNECT').length"),0);
  await call(f,"QA.state.profile={email:'account-A@example.test'};QA.click('settingsDriveSync')");check(width+' explicit permission explanation opens',await call(f,'QA.open()'));
  eq(width+' opening explanation does not request OAuth',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_AUTH_DRIVE_CONNECT').length"),0);
  await call(f,'QA.cancel()');eq(width+' Escape cancels permission',await call(f,'QA.open()'),false);eq(width+' cancelled consent does not request OAuth',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_AUTH_DRIVE_CONNECT').length"),0);
  await call(f,"QA.click('settingsDriveSync')");await call(f,'QA.accept()');eq(width+' accept requests separate Drive OAuth',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_AUTH_DRIVE_CONNECT').length"),1);
  eq(width+' connecting never starts sync',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_DRIVE_RUN').length"),0);
  check(width+' connected email shown',(await call(f,"QA.text('settingsDriveAccountName')")).includes('account-A@example.test'));
  await call(f,"QA.state.deferStatus=true;QA.sync()");
  await call(f,"QA.click('settingsDriveSync')");await call(f,'QA.releaseStatus()');check(width+' sync has separate merge confirmation',await call(f,'QA.open()'));check(width+' first bind and opt-out explained',(await call(f,"QA.text('settingsDriveDemoBody')")).includes('Lần đầu'));
  await call(f,'QA.cancel()');eq(width+' cancel does not send run',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_DRIVE_RUN').length"),0);eq(width+' cancels server proposal',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_DRIVE_CANCEL').length"),1);
  await call(f,'QA.changeFiles()');eq(width+' file opt-in stays device-local',await call(f,'QA.local.keepitDriveIncludeFiles'),true);
  await call(f,"QA.click('settingsDriveSync')");check(width+' file opt-in explicit in merge dialog',(await call(f,"QA.text('settingsDriveDemoBody')")).includes('tệp gốc'));
  await call(f,'QA.accept()');eq(width+' accepted plan uses nonce',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_DRIVE_RUN').at(-1).nonce"),'test-consent');check(width+' successful status shown',(await call(f,"QA.text('settingsDriveStatus')")).includes('hoàn tất'));check(width+' stale status cannot undo a newer connection',(await call(f,"QA.text('settingsDriveSync')")).includes('Đồng bộ ngay'));
  await call(f,"QA.state.holdRun=true;QA.click('settingsDriveSync')");await call(f,'QA.accept()');
  check(width+' progress track visible during actual pending request',await call(f,"!document.getElementById('settingsDriveProgress').hidden"));
  check(width+' unknown phase is indeterminate with no fake value',await call(f,"document.getElementById('settingsDriveProgress').classList.contains('is-indeterminate')&&!document.getElementById('settingsDriveProgress').hasAttribute('aria-valuenow')"));
  const request=await call(f,'QA.progressRequest()');
  await call(f,`QA.emitProgress({requestId:'${request}',sequence:1,phase:'downloading',completed:1,total:3})`);
  eq(width+' packet count is real stage count',await call(f,"document.getElementById('settingsDriveProgress').getAttribute('aria-valuenow')"),'1');eq(width+' stage maximum is packet total',await call(f,"document.getElementById('settingsDriveProgress').getAttribute('aria-valuemax')"),'3');
  check(width+' downloading label includes exact packet count',(await call(f,"QA.text('settingsDriveStatus')")).includes('1/3'));
  await call(f,`QA.emitProgress({requestId:'different',sequence:10,phase:'merging',completed:3,total:3});QA.emitProgress({requestId:'${request}',sequence:0,phase:'merging',completed:3,total:3});QA.emitProgress({requestId:'${request}',sequence:10,phase:'merging',completed:9,total:3});QA.emitProgress({requestId:'${request}',sequence:10,phase:'merging',completed:3,total:3},'other-extension')`);
  eq(width+' foreign/stale/malformed progress ignored',await call(f,"document.getElementById('settingsDriveProgress').getAttribute('aria-valuenow')"),'1');
  await call(f,`QA.emitProgress({requestId:'${request}',sequence:2,phase:'merging',completed:2,total:3})`);check(width+' real merge stage visible',(await call(f,"QA.text('settingsDriveStatus')")).includes('hợp nhất'));
  await call(f,`QA.emitProgress({requestId:'${request}',sequence:3,phase:'uploading',completed:0,total:0})`);check(width+' upload does not invent byte percentage',await call(f,"document.getElementById('settingsDriveProgress').classList.contains('is-indeterminate')&&!document.getElementById('settingsDriveProgress').hasAttribute('aria-valuenow')"));
  await call(f,'QA.releaseRun()');await new Promise(r=>setTimeout(r,80));check(width+' waiting originals reported separately from errors',(await call(f,"QA.text('settingsDriveStatus')")).includes('2 tài liệu'));
  check(width+' completed operation hides progress',await call(f,"document.getElementById('settingsDriveProgress').hidden"));
  await call(f,`QA.emitProgress({requestId:'${request}',sequence:99,phase:'downloading',completed:1,total:3})`);check(width+' late completed request cannot reopen progress',await call(f,"document.getElementById('settingsDriveProgress').hidden"));
  await call(f,"QA.state.conflicts=2;QA.click('settingsDriveSync')");await call(f,'QA.accept()');check(width+' conflicts not labelled clean success',(await call(f,"QA.text('settingsDriveStatus')")).includes('2 xung đột'));
  await call(f,"QA.state.fail='driveNetwork';QA.click('settingsDriveSync')");await call(f,'QA.accept()');check(width+' transfer error visible',(await call(f,"QA.text('settingsDriveStatus')")).includes('Truyền lỗi'));eq(width+' retry remains enabled',await call(f,"document.getElementById('settingsDriveSync').disabled"),false);
  await call(f,"QA.state.fail=null;QA.click('settingsDriveSync')");await call(f,'QA.authEvent()');eq(width+' auth change dismisses pending merge',await call(f,'QA.open()'),false);
  for(const lang of ['en','vi','ko']){
   await call(f,`QA.setLang('${lang}')`);await call(f,"QA.click('settingsDriveSync')");check(width+' '+lang+' translated permission text',!(await call(f,"QA.text('settingsDriveDemoBody')")).includes('drivePermissionHelp'));await call(f,'QA.cancel()');
  }
  await call(f,'QA.state.connected=true;QA.state.requiresConsent=false;QA.state.fail=null;QA.sync()');
  await call(f,"QA.click('settingsDriveSync')");
  eq(width+'690 bound library bypasses repeated dialog',await call(f,'QA.open()'),false);
  check(width+'690 bound run sent without fake approval',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_DRIVE_RUN').at(-1)?.confirmed===false"));
  await call(f,'QA.state.requiresConsent=true');await call(f,"QA.click('settingsDriveSync')");
  eq(width+'690 required consent still opens dialog',await call(f,'QA.open()'),true);
  await call(f,'QA.accept()');check(width+'690 accepted run sends approval',await call(f,"QA.calls.filter(m=>m.type==='KEEPIT_DRIVE_RUN').at(-1)?.confirmed===true"));
  eq(width+' component uncaught errors',await call(f,'QA.errors'),[]);f.remove();
 }
 const delayed=await boot(390,'?slow=1');await call(delayed,'QA.changeFiles(true)');await call(delayed,'QA.changeFiles(false)');await call(delayed,'QA.releaseSettings()');await new Promise(r=>setTimeout(r,80));eq('late saved file opt-in cannot override current user opt-out',await call(delayed,"document.getElementById('settingsDriveFiles').checked"),false);eq('file opt-out remains locally saved',await call(delayed,'QA.local.keepitDriveIncludeFiles'),false);eq('delayed setting fixture uncaught errors',await call(delayed,'QA.errors'),[]);delayed.remove();
}catch(e){tests.push({name:'unexpected',pass:false,error:e.stack});}
const result={version:'3.5.688',scope:'Actual Drive controls and extracted unchanged Settings DOM/CSS; native HTML dialog, synthetic runtime/backend, iframe1512/390 and en/vi/ko; not native extension screenshot acceptance',pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,errors,tests};document.getElementById('status').textContent=`${result.pass} PASS / ${result.fail} FAIL`;document.getElementById('log').textContent=JSON.stringify(tests.filter(t=>!t.pass),null,2);await fetch('/qa/drive-ui-results',{method:'POST',body:JSON.stringify(result)});
})();