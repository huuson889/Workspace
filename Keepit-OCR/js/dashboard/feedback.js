/* In-app feedback and preview dialogs from approved demo v16. No feedback tab or backend. */
(() => {
'use strict';
const dialogs=[document.getElementById('feedbackOverlay'),document.getElementById('previewOverlay')];
const $=selector=>dialogs.map(d=>d.matches(selector)?d:d.querySelector(selector)).find(Boolean);
const RECIPIENT='huuson889@gmail.com';
const FEATURE_IDS=['translate','speech','documents','notes','video','login','sync','other'];
let lang='en',lastFocus=null,copyTimer=0,copyPending=false,returnFocus=null,scrollSnapshot=null,opened=false;
const version=()=>browser.runtime.getManifest().version;
const t=key=>LHN_LANGUAGES.t('feedback_'+key,{},lang);
function applyLanguage(){
 for(const d of dialogs){
  d.lang=lang;
  d.querySelectorAll('[data-t]').forEach(el=>{const txt=t(el.dataset.t);el.textContent=txt.endsWith(' *')?txt.slice(0,-1):txt;if(txt.endsWith(' *')){const req=document.createElement('span');req.className='req';req.textContent='*';el.append(req)}});
  d.querySelectorAll('[data-ph]').forEach(el=>el.placeholder=t(el.dataset.ph));
  d.querySelectorAll('[data-feedback-aria]').forEach(el=>el.setAttribute('aria-label',t(el.dataset.feedbackAria)));
 }
 syncDetailGroups();
 if($('#previewOverlay').open){const data=buildEmail();$('#previewText').textContent=data.text;$('#manualCopy').value=data.body;}
}
function syncGlassLayers(){
 const feedback=$('#feedbackOverlay'),preview=$('#previewOverlay');
 document.documentElement.classList.toggle('feedback-modal-open',feedback.open||preview.open);
 feedback.classList.toggle('glass-covered',preview.open);
}
const SHEET=matchMedia('(orientation: portrait), (orientation: landscape) and (max-height: 499.98px)');
function syncPresentation(){for(const d of dialogs)d.classList.toggle('is-sheet',SHEET.matches);globalThis.LHN_SHEET?.sync()}
const DETAIL_FIELDS={"bug": ["bugFeature", "bugSteps", "bugActual", "bugExpected"], "idea": ["ideaGoal", "ideaPain", "ideaSuggestion"], "other": ["otherTopic", "otherDetails"]};
function featureValue(){const key=$('#bugFeature').value;if(!FEATURE_IDS.includes(key))return '';if(key==='other'){const custom=$('#bugFeatureOther').value.trim();return custom?t('feature_other')+': '+custom:''}return t('feature_'+key)}
function currentDetails(){return DETAIL_FIELDS[$('#kind').value].map(id=>({id,label:id==='bugFeature'?t(id).replace(/\s*\*$/,''):t(id),value:id==='bugFeature'?featureValue():$('#'+id).value.trim()}))}
function syncFeature(){ $('#bugFeatureOtherField').hidden=$('#bugFeature').value!=='other';refreshDetails() }
function detailLength(){return currentDetails().reduce((sum,x)=>sum+x.value.length,0)}
function refreshDetails(){ if(!copyPending)resetCopyFeedback();$('#feedbackCount').textContent=detailLength()+' / 1500';$('#formError').hidden=true;$('#status').hidden=true;for(const el of document.querySelectorAll('#feedbackForm [aria-invalid]'))el.removeAttribute('aria-invalid') }
function syncDetailGroups(){for(const group of document.querySelectorAll('[data-detail-group]'))group.hidden=group.dataset.detailGroup!==$('#kind').value;syncFeature()}
function validShareLink(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password}catch{return false}}
function validate(){let error='',target=null;const details=currentDetails(),bug=$('#kind').value==='bug';if(bug&&!FEATURE_IDS.includes($('#bugFeature').value)){error=t('featureRequired');target=$('#bugFeature')}else if(bug&&$('#bugFeature').value==='other'&&!$('#bugFeatureOther').value.trim()){error=t('featureOtherRequired');target=$('#bugFeatureOther')}else if(!details.some(x=>x.id!=='bugFeature'&&x.value)){error=t('required');target=$('#'+(bug?'bugActual':details[0].id))}else if(detailLength()>1500){error=t('tooLong');target=$('#'+details.find(x=>x.id!=='bugFeature'&&x.value).id)}else for(const id of ['imageLink','videoLink']){const v=$('#'+id).value.trim();if(!v){error=t('linkRequired');target=$('#'+id);break}if(!validShareLink(v)){error=t('badLink');target=$('#'+id);break}}$('#formError').textContent=error;$('#formError').hidden=!error;if(target){target.setAttribute('aria-invalid','true');target.focus()}return !error}
function prepareEmail(){if(!validate())return false;$('#sendEmail').href=buildEmail().gmail;status(t('composeRequested'));return true}
function buildEmail(){const kind=t($('#kind').value),title=$('#subject').value.trim(),parts=[kind.toLocaleUpperCase(lang)];if($('#kind').value==='bug'){const fv=featureValue();if(fv)parts.push(fv.toLocaleUpperCase(lang))}if(title)parts.push(title);const subject='[KEEPIT '+version()+'] '+parts.join(' - ');const sections=currentDetails().filter(x=>x.value).map((x,i)=>(i+1)+'. '+x.label.toLocaleUpperCase(lang)+'\n'+x.value.split('\n').map(line=>'  '+line).join('\n'));const evidence=[];for(const [id,key]of [['imageLink','imageShort'],['videoLink','videoShort']])if($('#'+id).value.trim())evidence.push(t(key)+': '+$('#'+id).value.trim());if(evidence.length)sections.push((sections.length+1)+'. '+t('evidenceTitle').toLocaleUpperCase(lang)+'\n'+evidence.join('\n'));const body='KEEPIT\n'+t('versionLabel')+': '+version()+'\n'+t('type')+': '+kind+'\n\n'+sections.join('\n\n')+'\n\n'+t('logReminder');const text=t('to')+': '+RECIPIENT+'\n'+t('subject')+': '+subject+'\n\n'+body;const gmail=new URL('https://mail.google.com/mail/');gmail.searchParams.set('view','cm');gmail.searchParams.set('fs','1');gmail.searchParams.set('to',RECIPIENT);gmail.searchParams.set('su',subject);gmail.searchParams.set('body',body);return {subject,body,text,gmail:gmail.href}}
function escapeHTML(value){return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
function buildRichBody(){const esc=escapeHTML;const sections=currentDetails().filter(x=>x.value).map((x,i)=>'<div style="margin:18px 0"><strong>'+esc((i+1)+'. '+x.label.toLocaleUpperCase(lang))+'</strong><div style="margin:6px 0 0 18px">'+esc(x.value).replace(/\n/g,'<br>')+'</div></div>');const evidence=[];for(const [id,key]of [['imageLink','imageShort'],['videoLink','videoShort']]){const value=$('#'+id).value.trim();if(value&&validShareLink(value))evidence.push('<div>'+esc(t(key))+': <a href="'+esc(value)+'">'+esc(value)+'</a></div>')}if(evidence.length)sections.push('<div style="margin:18px 0"><strong>'+esc((sections.length+1)+'. '+t('evidenceTitle').toLocaleUpperCase(lang))+'</strong><div style="margin:6px 0 0 18px">'+evidence.join('')+'</div></div>');return '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6"><strong>KEEPIT</strong><br>'+esc(t('versionLabel'))+': '+esc(version())+'<br>'+esc(t('type'))+': '+esc(t($('#kind').value))+sections.join('')+'<div style="margin-top:18px;color:#ff0000;font-weight:700">'+esc(t('logReminder'))+'</div></div>'}
function openPreview(manual=false){$('#copyStatus').hidden=true;lastFocus=document.activeElement;const data=buildEmail();$('#previewText').textContent=data.text;$('#manualCopy').value=data.body;$('#previewText').hidden=manual;$('#manualCopy').hidden=!manual;syncPresentation();$('#previewOverlay').showModal();syncGlassLayers();$('#previewOverlay').focus({preventScroll:true});globalThis.LHN_SHEET?.sync();if(manual){$('#manualCopy').focus();$('#manualCopy').select()}}
function closePreview(){if(!$('#previewOverlay').open)return;$('#previewOverlay').close();syncGlassLayers();if(lastFocus?.isConnected)lastFocus.focus();globalThis.LHN_SHEET?.sync()}
function status(text){$('#status').textContent=text;$('#status').hidden=false}
function resetCopyFeedback(){clearTimeout(copyTimer);for(const id of ['copy','copyPreview']){const button=$('#'+id);button.querySelector('[data-t=copy]').textContent=t('copy');button.removeAttribute('data-copy-state');button.disabled=false;button.removeAttribute('aria-busy')}for(const id of ['feedbackToast','previewToast'])$('#'+id).hidden=true}
function copyFeedback(state){clearTimeout(copyTimer);const label={busy:'copyBusy',success:'copyDone',plain:'copyPlain',manual:'copyManual'}[state];for(const id of ['copy','copyPreview']){const button=$('#'+id);button.querySelector('[data-t=copy]').textContent=t(label);button.setAttribute('data-copy-state',state);button.disabled=state==='busy';button.setAttribute('aria-busy',String(state==='busy'))}for(const id of ['feedbackToast','previewToast'])$('#'+id).hidden=true;if(state!=='busy'){const toast=$($('#previewOverlay').open?'#previewToast':'#feedbackToast');toast.textContent=t({success:'toastDone',plain:'toastPlain',manual:'toastManual'}[state]);toast.hidden=false;copyTimer=setTimeout(resetCopyFeedback,5000)}}
function copyStatus(key){const message=t(key);status(message);$('#copyStatus').textContent=message;$('#copyStatus').hidden=false;copyFeedback({copied:'success',copiedPlain:'plain',manual:'manual'}[key])}
async function copyContent(){if(copyPending||!validate())return;copyPending=true;copyFeedback('busy');const data=buildEmail();try{try{if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('rich clipboard');await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([buildRichBody()],{type:'text/html'}),'text/plain':new Blob([data.body],{type:'text/plain'})})]);copyStatus('copied');return}catch{}try{if(!navigator.clipboard?.writeText)throw Error('plain clipboard');await navigator.clipboard.writeText(data.body);copyStatus('copiedPlain')}catch{if(!$('#previewOverlay').open)openPreview(true);else{$('#previewText').hidden=true;$('#manualCopy').hidden=false;$('#manualCopy').value=data.body;$('#manualCopy').focus();$('#manualCopy').select()}copyStatus('manual')}}finally{copyPending=false}}


// Same local key as 732, so previously entered drafts migrate without loss.
const DRAFT_KEY='keepitFeedbackDraftV1';
const FIELDS=['kind','subject','bugFeature','bugFeatureOther','bugSteps','bugActual','bugExpected','ideaGoal','ideaPain','ideaSuggestion','otherTopic','otherDetails','imageLink','videoLink'];
let progress={scrollTop:0,field:'',start:0,end:0},writeRevision=0,savedRevision=0,readOnlyDuringRestore=true;
function captureProgress(){
 if(!$('#feedbackOverlay').open)return;
 progress.scrollTop=$('#feedbackOverlay .feedback-scroll').scrollTop;
 const el=document.activeElement;
 if(el && FIELDS.includes(el.id)){progress.field=el.id;progress.start=el.selectionStart||0;progress.end=el.selectionEnd||0;}
}
function persistDraft(){
 if(readOnlyDuringRestore)return;
 captureProgress();
 const snapshot=Object.fromEntries(FIELDS.map(id=>[id,$('#'+id).value]));snapshot._progress={...progress};
 const revision=++writeRevision;
 // Invoke storage immediately in the input/close event, not a debounced write lost on dismissal.
 try{return browser.storage.local.set({[DRAFT_KEY]:snapshot}).then(()=>{savedRevision=Math.max(savedRevision,revision)}).catch(()=>{if(revision>savedRevision)status(t('saveFailed'))})}
 catch{status(t('saveFailed'))}
}
async function restoreDraft(){
 try{
  const saved=(await browser.storage.local.get(DRAFT_KEY))[DRAFT_KEY];
  if(saved && typeof saved==='object' && !Array.isArray(saved)){
   for(const id of FIELDS){const el=$('#'+id),v=saved[id];if(typeof v!=='string')continue;if(el.tagName==='SELECT'){if([...el.options].some(o=>o.value===v))el.value=v}else el.value=v.slice(0,el.maxLength>0?el.maxLength:1500)}
   const p=saved._progress;
   if(p && typeof p==='object')progress={scrollTop:Math.max(0,Math.min(100000,Number(p.scrollTop)||0)),field:FIELDS.includes(p.field)?p.field:'',start:Math.max(0,Number(p.start)||0),end:Math.max(0,Number(p.end)||0)};
  }
 }catch{status(t('saveFailed'))}
 finally{readOnlyDuringRestore=false;syncDetailGroups()}
}
function lockPage(){
 if(scrollSnapshot)return;
 scrollSnapshot=['overflow-x','overflow-y'].map(p=>[p,document.body.style.getPropertyValue(p),document.body.style.getPropertyPriority(p)]);
 document.body.style.setProperty('overflow','hidden');
}
function unlockPage(){if(!scrollSnapshot)return;for(const [p,v,priority]of scrollSnapshot){if(v)document.body.style.setProperty(p,v,priority);else document.body.style.removeProperty(p)}scrollSnapshot=null}
async function openFeedback(){
 await ready;
 if($('#feedbackOverlay').open)return;
 returnFocus=document.activeElement;
 try{lang=LHN_LANGUAGES.languageFor(await LHN_SETTINGS.get())}catch{ /* Retain current language if settings storage fails. */ }
 applyLanguage();syncPresentation();lockPage();
 $('#feedbackOverlay').showModal();opened=true;syncGlassLayers();globalThis.LHN_SHEET?.sync();
 const sc=$('#feedbackOverlay .feedback-scroll');
 sc.scrollTop=progress.scrollTop;
 const field=progress.field && $('#'+progress.field);
 if(field && !field.closest('[hidden]')){field.focus({preventScroll:true});try{field.setSelectionRange(progress.start,progress.end)}catch{}}
 else $('#feedbackOverlay').focus({preventScroll:true});
 sc.scrollTop=progress.scrollTop;
}
function finishClose(){
 if(!opened || $('#feedbackOverlay').open)return;
 opened=false;closePreview();unlockPage();syncGlassLayers();globalThis.LHN_SHEET?.sync();
 if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
}
function closeFeedback(){
 persistDraft();closePreview();
 if($('#feedbackOverlay').open)$('#feedbackOverlay').close();
 finishClose();
}
const ready=restoreDraft();
$('#appVersion').textContent=version();
$('#closeFeedback').addEventListener('click',closeFeedback);
for(const el of $('#feedbackForm').querySelectorAll('input,textarea,select')){
 const changed=()=>{refreshDetails();persistDraft()};el.addEventListener('input',changed);el.addEventListener('change',changed);
}
$('#kind').addEventListener('change',syncDetailGroups);$('#bugFeature').addEventListener('change',syncFeature);
$('#showPreview').addEventListener('click',()=>{if(validate())openPreview()});
$('#sendEmail').addEventListener('click',e=>{persistDraft();if(!prepareEmail())e.preventDefault()});
$('#feedbackForm').addEventListener('submit',e=>{e.preventDefault();$('#sendEmail').click()});
$('#copy').addEventListener('click',copyContent);$('#copyPreview').addEventListener('click',copyContent);
$('#closePreview').addEventListener('click',closePreview);$('#returnEdit').addEventListener('click',closePreview);
for(const d of dialogs){
 const close=d.id==='feedbackOverlay'?closeFeedback:closePreview;
 d.addEventListener('cancel',e=>{e.preventDefault();close()});
 d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()});
 d.addEventListener('close',()=>{syncGlassLayers();if(d.id==='feedbackOverlay'){persistDraft();finishClose()}globalThis.LHN_SHEET?.sync()});
 globalThis.LHN_SHEET?.attach(d,{isOpen:()=>d.open&&d.classList.contains('is-sheet'),close,watch:d,nativeScroll:true});
}
$('#feedbackOverlay .feedback-scroll').addEventListener('scroll',()=>{if($('#feedbackOverlay').open)persistDraft()},{passive:true});
document.addEventListener('selectionchange',()=>{if($('#feedbackOverlay').open && FIELDS.includes(document.activeElement?.id))persistDraft()});
window.addEventListener('pagehide',persistDraft);
LHN_SETTINGS.subscribe(next=>{lang=LHN_LANGUAGES.languageFor(next);applyLanguage()});
SHEET.addEventListener('change',syncPresentation);syncPresentation();
// Opening is only allowed through the existing About action, never a new tab.
document.getElementById('openFeedback').addEventListener('click',openFeedback);
})();
