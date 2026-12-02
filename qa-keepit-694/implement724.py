from pathlib import Path
r=Path('/home/user/Workspace/Keepit-OCR');p=r/'js/dashboard/documents.js';s=p.read_text();a=s.index('// Opening progress uses');b=s.index('function errorMessage(',a)
s=s[:a]+'''// Progress and errors share Login's native host dialog, never the library iframe's vh.
const opening=$('#openWrap'),errorDialog=$('#errWrap'),dialogHomes=new Map(),dialogContexts=new Map();
for(const dialog of [opening,errorDialog]){const home=document.createComment('document-dialog-home');dialog.before(home);dialogHomes.set(dialog,home);}
let openingWanted=false;
const openingField=id=>opening.querySelector(id),errorField=id=>errorDialog.querySelector(id);
function documentDialogHost(){
 try{if(EMBEDDED&&parent.document.getElementById('dashboardDocumentsFrame')?.contentWindow===window)return parent;}catch{}
 return window;
}
function localizeOpening(){
 opening.classList.toggle('is-dark',document.documentElement.classList.contains('dark'));
 opening.style.setProperty('--document-open-green',getComputedStyle(document.documentElement).getPropertyValue('--green'));
 for(const el of opening.querySelectorAll('[data-doc-label]'))el.textContent=t(el.dataset.docLabel);
}
function localizeError(){
 errorDialog.classList.toggle('is-dark',document.documentElement.classList.contains('dark'));
 errorDialog.style.setProperty('--document-dialog-green',getComputedStyle(document.documentElement).getPropertyValue('--green'));
 for(const el of errorDialog.querySelectorAll('[data-doc-label]'))el.textContent=t(el.dataset.docLabel);
}
function closeDocumentDialog(dialog){
 const context=dialogContexts.get(dialog);if(!context)return;dialogContexts.delete(dialog);
 if(dialog.open)dialog.close();context.host.LHN_SHEET?.detach(dialog);
 for(const [el,property,value,priority]of context.overflow){if(value)el.style.setProperty(property,value,priority);else el.style.removeProperty(property);}
 dialogHomes.get(dialog).after(dialog);
 if(context.focus?.isConnected)context.focus.focus({preventScroll:true});
}
function openDocumentDialog(dialog,close,focus){
 if(dialog.open)return;
 const host=documentDialogHost(),doc=host.document;
 const targets=[doc.documentElement,doc.body,doc.getElementById('dashboardScroller')].filter(Boolean);
 const overflow=targets.flatMap(el=>['overflow-x','overflow-y'].map(property=>[el,property,el.style.getPropertyValue(property),el.style.getPropertyPriority(property)]));
 dialogContexts.set(dialog,{host,overflow,focus:document.activeElement});
 for(const [el,property]of overflow)el.style.setProperty(property,'hidden','important');
 doc.body.append(dialog);
 host.LHN_SHEET?.attach(dialog,{isOpen:()=>dialog.open,close,drag:false});
 try{dialog.showModal();host.LHN_SHEET?.sync();focus.focus({preventScroll:true});}
 catch(error){closeDocumentDialog(dialog);throw error;}
}
const closeOpening=()=>closeDocumentDialog(opening);
function openOpening(){localizeOpening();openingField('#oIco').style.color=getComputedStyle(openingField('#oIco')).getPropertyValue('--file-solid');openDocumentDialog(opening,cancelOpening,openingField('#oCancel'));}
function openErrorDialog(){localizeError();openDocumentDialog(errorDialog,()=>showModal('#errWrap',false),errorField('#errOk'));}
const documentModalOpen=()=>errorDialog.classList.contains('show')||!!$('.modalWrap.show');
function showModal(id,on){
 if(id==='#openWrap'){
  openingWanted=on;opening.classList.toggle('show',on);
  if(on&&!documentModalOpen())openOpening();else closeOpening();return;
 }
 if(id==='#errWrap'){
  errorDialog.classList.toggle('show',on);
  if(on){closeOpening();if(!$('.modalWrap.show'))openErrorDialog();}
  else{closeDocumentDialog(errorDialog);if(openingWanted&&!$('.modalWrap.show'))openOpening();}
  return;
 }
 // Local password controls suspend native dialogs so their input remains usable.
 if(on){closeOpening();closeDocumentDialog(errorDialog);}$(id).classList.toggle('show',on);
 if(!on&&!$('.modalWrap.show')){if(errorDialog.classList.contains('show'))openErrorDialog();else if(openingWanted)openOpening();}
}
function cancelOpening(){++importCycle;showModal('#openWrap',false);finishPassword(null);}
opening.addEventListener('cancel',event=>{event.preventDefault();cancelOpening();});
errorDialog.addEventListener('cancel',event=>{event.preventDefault();showModal('#errWrap',false);});
addEventListener('pagehide',()=>{errorDialog.classList.remove('show');closeDocumentDialog(errorDialog);if(openingWanted)cancelOpening();else closeOpening();});
'''+s[b:]
import re
s=re.sub(r"\$\(('#err[^']*')\)",r'errorField(\1)',s) # all descendants keep references when adopted
s=s.replace('function localize(){localizeRestorePrompt();localizeOpening();','function localize(){localizeRestorePrompt();localizeOpening();localizeError();',1)
# Only the error dialog actions change from document-only buttons to Login's buttons.
lines=s.splitlines(True)
for i,line in enumerate(lines):
 if line.startswith(('function showError(','function showPdfFallback(')):
  lines[i]=line.replace("'btnP'","'profile-auth-submit'").replace("'btnG'","'profile-google-button'")
s=''.join(lines)
s=s.replace("!$('.modalWrap.show, .document-open-dialog[open]')","!documentModalOpen()&&!opening.open").replace("||$('.modalWrap.show, .document-open-dialog[open]')","||documentModalOpen()||opening.open")
p.write_text(s)
p=r/'pages/documents.html';s=p.read_text();a=s.index('<div class="modalWrap" id="errWrap">');b=s.index('<div class="toast"',a)
s=s[:a]+'''<dialog class="profile-auth-dialog document-error-dialog" id="errWrap" aria-labelledby="errTitle" aria-describedby="errMsg"><form method="dialog" id="errModal">
<div class="profile-auth-head"><div class="document-error-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/></svg></div><h2 class="profile-auth-title" id="errTitle"></h2></div>
<div class="profile-auth-body"><p id="errMsg"></p><div class="pdfAccessSteps" hidden id="errAccessSteps"><div class="pdfAccessStep"><span class="accessNum">1</span><span><span data-doc-label="pdfAccessStep1Before">Mở </span><b data-doc-label="pdfAccessExtensions">Tiện ích</b><span data-doc-label="pdfAccessStep1After"> trên Chrome, chọn </span><b data-doc-label="pdfAccessKeepit">Keepit.</b></span></div><div class="pdfAccessStep"><span class="accessNum">2</span><span><span data-doc-label="pdfAccessStep2Before">Bật </span><b data-doc-label="pdfAccessFileUrls">Cho phép truy cập URL tệp.</b></span></div></div><div class="hint" id="errHint"></div>
<div class="document-restore-actions"><button class="profile-auth-submit" hidden id="errChoose" type="button"><span data-doc-label="pdfChooseFile">Chọn PDF</span></button><button class="profile-google-button" id="errOk" type="button"><span data-doc-label="understood">Đã hiểu</span></button></div>
</div></form></dialog>
'''+s[b:];p.write_text(s)
p=r/'css/dashboard/settings.css';s=p.read_text();a='  /* Import progress shares Login';at=s.index(a);s=s[:at]+'''  /* File errors/permission guidance use Login's host card and existing tokens. */
  .document-error-dialog [hidden] { display: none !important; }
  .document-error-dialog #errMsg { margin: 0; color: var(--au-mu); font-size: 13.5px; overflow-wrap: anywhere; }
  .document-error-dialog .hint, .document-error-dialog .pdfAccessStep { padding: 9px 11px; border: 1px solid var(--au-field-line); border-radius: 11px; background: var(--au-field); color: var(--au-mu); font-size: 12.5px; }
  .document-error-dialog .document-error-icon { width: 40px; height: 40px; margin: 0 auto 10px; display: grid; place-items: center; border-radius: 12px; background: color-mix(in srgb, var(--au-err) 9%, transparent); color: var(--au-err); }
  .document-error-dialog .document-error-icon svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .document-error-dialog .pdfAccessModal .document-error-icon { color: var(--document-dialog-green); background: color-mix(in srgb, var(--document-dialog-green) 9%, transparent); }
  .document-error-dialog .pdfAccessSteps { display: grid; gap: 8px; }
  .document-error-dialog .pdfAccessStep { display: flex; align-items: center; gap: 10px; }
  .document-error-dialog .accessNum { flex: none; color: var(--document-dialog-green); font-weight: 700; }
  .document-error-dialog .document-restore-actions button { width: auto; min-width: 64px; }

'''+s[at:];p.write_text(s)
p=r/'css/dashboard/documents.css';s=p.read_text();a=s.index('.errIco{');b=s.index('\n',s.index('.pdfAccessModal #errOk.btnP',a));s=s[:a]+s[b+1:];p.write_text(s)
p=r/'manifest.json';s=p.read_text();assert '"version": "3.5.723"' in s;p.write_text(s.replace('"version": "3.5.723"','"version": "3.5.724"',1))
