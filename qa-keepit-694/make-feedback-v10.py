from pathlib import Path
import re,json
r=Path('/home/user');s=(r/'Keepit-Feedback-demo-v9.html').read_text().replace('v9','v10')
# Opt-in native scrolling for the standalone form; keep shared gesture decisions for the header.
s=s.replace('let on = false, g = null, eatUntil = 0, fling = 0, poll = 0;', 'let on = false, g = null, eatUntil = 0, fling = 0, poll = 0, listenerMode = "";\n  let nativeTargets = [];')
a=s.index('  function sync() {');b=s.index('  // el = the moving sheet/popover;',a)
s=s[:a]+'''  function bindNativeHeaders(active) {
    const f = active ? 'addEventListener' : 'removeEventListener';
    for (const target of nativeTargets) {
      target[f]('touchstart', onStart, {capture:true,passive:true});
      target[f]('touchmove', onMove, {capture:true,passive:false});
      target[f]('touchend', onEnd, {capture:true,passive:true});
      target[f]('touchcancel', onEnd, {capture:true,passive:true});
    }
  }
  function bindGlobal(active) {
    const f = active ? addEventListener : removeEventListener;
    f('touchstart', onStart, {capture:true,passive:true});
    f('touchmove', onMove, {capture:true,passive:false});
    f('touchend', onEnd, {capture:true,passive:true});
    f('touchcancel', onEnd, {capture:true,passive:true});
    f('wheel', onWheel, {capture:true,passive:false});
  }
  function sync() {
    const list = openList(), want = list.length > 0;
    const mode = !want ? '' : list.every(([,o])=>o.nativeScroll) ? 'native' : 'global';
    const targets = mode === 'native' ? list.flatMap(([el])=>[el.querySelector('.section-head'),el.querySelector('.sheet-drag-zone')]).filter(Boolean) : [];
    if (mode === listenerMode && targets.length === nativeTargets.length && targets.every((el,i)=>el===nativeTargets[i])) return;
    if (listenerMode === 'native') bindNativeHeaders(false);
    if (listenerMode === 'global') bindGlobal(false);
    removeEventListener('keydown', onKey, false); removeEventListener('click', onClick, true);
    nativeTargets = targets; listenerMode = mode; on = want;
    if (mode === 'native') bindNativeHeaders(true);
    if (mode === 'global') bindGlobal(true);
    if (want) { addEventListener('keydown', onKey, false); addEventListener('click', onClick, true); }
    clearInterval(poll); poll = mode === 'global' ? setInterval(sync, 600) : 0;
    if (!want) { g = null; stopFling(); }
  }
'''+s[b:]
s=s.replace('close,watch:d})','close,watch:d,nativeScroll:true})')
s=s.replace('.feedback-scroll{padding:24px 32px;overflow-x:hidden;overflow-y:auto;min-height:0;flex:1;overscroll-behavior:contain}', '.feedback-scroll{padding:24px 32px;overflow-x:hidden;overflow-y:auto;min-height:0;flex:1;overscroll-behavior:contain;scroll-behavior:auto;transform:translateZ(0)}')
s=s.replace('.keepit-dialog.is-sheet .section-head{height:48px;', '.keepit-dialog.is-sheet .section-head{touch-action:pan-x pinch-zoom;height:48px;')
# Keep feedback outside the scroll flow and in each dialog's own top layer.
s=s.replace('.keepit-dialog.is-sheet .feedback-popup::before{', '.sheet-drag-zone{display:none}.keepit-dialog.is-sheet .sheet-drag-zone{display:block;position:absolute;top:0;left:0;right:0;height:14px;touch-action:pan-x pinch-zoom}.keepit-dialog.is-sheet .feedback-popup::before{')
s=s.replace('.error{color:var(--danger);font-size:12px;margin:10px 0}', '''.error{color:var(--danger);font-size:12px;margin:10px 0}.copy-toast{position:absolute;z-index:5;top:64px;left:16px;right:16px;width:max-content;max-width:calc(100% - 32px);margin:0 auto;padding:10px 14px;border:1px solid var(--accent);border-radius:10px;background:var(--surface);color:var(--text);box-shadow:var(--shadow);font-size:13px;font-weight:600;pointer-events:none}.btn[data-copy-state=success],.btn[data-copy-state=plain]{border-color:var(--accent);background:var(--tint);color:var(--accent);animation:copy-confirm .24s ease-out}.btn[data-copy-state=manual]{border-color:var(--danger);color:var(--danger)}.btn[data-copy-state=success]::before,.btn[data-copy-state=plain]::before{content:'✓'}.btn[data-copy-state=manual]::before{content:'!'}.btn[data-copy-state=busy]::before{content:'…'}@keyframes copy-confirm{from{transform:scale(.97)}to{transform:scale(1)}}''')
s=s.replace('*{transition:none!important;scroll-behavior:auto!important}', '*{transition:none!important;animation:none!important;scroll-behavior:auto!important}')
s=s.replace('<section id="feedbackPage" class="feedback-popup">','<section id="feedbackPage" class="feedback-popup"><div class="sheet-drag-zone" aria-hidden="true"></div><p class="copy-toast" id="feedbackToast" role="status" aria-live="polite" hidden></p>')
s=s.replace('<section class="preview-card feedback-popup">','<section class="preview-card feedback-popup"><div class="sheet-drag-zone" aria-hidden="true"></div><p class="copy-toast" id="previewToast" role="status" aria-live="polite" hidden></p>')
s=s.replace('<button class="btn" id="copyPreview" data-t="copy">','<button class="btn" id="copyPreview"><span data-t="copy">').replace('Sao chép có định dạng</button><button class="btn" id="returnEdit"','Sao chép có định dạng</span></button><button class="btn" id="returnEdit"')
labels={'vi':{'copyBusy':'Đang sao chép','copyDone':'Đã sao chép','copyPlain':'Đã chép văn bản thuần','copyManual':'Chưa sao chép được','toastDone':'Đã sao chép có định dạng','toastPlain':'Đã sao chép — chỉ văn bản thuần','toastManual':'Chưa sao chép được — hãy sao chép trong ô bên dưới'},'en':{'copyBusy':'Copying','copyDone':'Copied','copyPlain':'Plain text copied','copyManual':'Copy unavailable','toastDone':'Copied with formatting','toastPlain':'Copied — plain text only','toastManual':'Not copied — select and copy the text below'},'ko':{'copyBusy':'복사 중','copyDone':'복사됨','copyPlain':'일반 텍스트 복사됨','copyManual':'복사하지 못함','toastDone':'서식과 함께 복사됨','toastPlain':'일반 텍스트만 복사됨','toastManual':'복사하지 못했습니다 — 아래 텍스트를 직접 복사하세요'}}
for lang,values in labels.items():
 a=s.index(lang+':{',s.index('const TEXT='))+len(lang)+2;b=s.index('},'+('en' if lang=='vi' else 'ko')+':{',a) if lang!='ko' else s.index('}};',a)
 s=s[:b]+','+','.join(k+':'+json.dumps(v,ensure_ascii=False) for k,v in values.items())+s[b:]
s=s.replace("let lang='vi',lastFocus=null;", "let lang='vi',lastFocus=null,copyTimer=0,copyPending=false;")
s=s.replace("function refreshDetails(){ $('#count')", "function refreshDetails(){ if(!copyPending)resetCopyFeedback();$('#count')")
a=s.index('function copyStatus(key)');b=s.index("\n$('#startFeedback')",a)
s=s[:a]+'''function resetCopyFeedback(){clearTimeout(copyTimer);for(const id of ['copy','copyPreview']){const button=$('#'+id);button.querySelector('[data-t=copy]').textContent=t('copy');button.removeAttribute('data-copy-state');button.disabled=false;button.removeAttribute('aria-busy')}for(const id of ['feedbackToast','previewToast'])$('#'+id).hidden=true}
function copyFeedback(state){clearTimeout(copyTimer);const label={busy:'copyBusy',success:'copyDone',plain:'copyPlain',manual:'copyManual'}[state];for(const id of ['copy','copyPreview']){const button=$('#'+id);button.querySelector('[data-t=copy]').textContent=t(label);button.setAttribute('data-copy-state',state);button.disabled=state==='busy';button.setAttribute('aria-busy',String(state==='busy'))}for(const id of ['feedbackToast','previewToast'])$('#'+id).hidden=true;if(state!=='busy'){const toast=$($('#previewOverlay').open?'#previewToast':'#feedbackToast');toast.textContent=t({success:'toastDone',plain:'toastPlain',manual:'toastManual'}[state]);toast.hidden=false;copyTimer=setTimeout(resetCopyFeedback,5000)}}
function copyStatus(key){const message=t(key);status(message);$('#copyStatus').textContent=message;$('#copyStatus').hidden=false;copyFeedback({copied:'success',copiedPlain:'plain',manual:'manual'}[key])}
async function copyContent(){if(copyPending||!validate())return;copyPending=true;copyFeedback('busy');const data=buildEmail();try{try{if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('rich clipboard');await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([buildRichBody()],{type:'text/html'}),'text/plain':new Blob([data.body],{type:'text/plain'})})]);copyStatus('copied');return}catch{}try{if(!navigator.clipboard?.writeText)throw Error('plain clipboard');await navigator.clipboard.writeText(data.body);copyStatus('copiedPlain')}catch{if(!$('#previewOverlay').open)openPreview(true);else{$('#previewText').hidden=true;$('#manualCopy').hidden=false;$('#manualCopy').value=data.body;$('#manualCopy').focus();$('#manualCopy').select()}copyStatus('manual')}}finally{copyPending=false}}
'''+s[b:]
# Demo-level documentation: extension source is intentionally untouched.
s=s.replace('// Keepit shared sheet behaviour (v3.5.161).', '// Keepit sheet behaviour with demo-only nativeScroll/header-gesture opt-in.\n// Keepit shared sheet behaviour (v3.5.161).',1)
(r/'Keepit-Feedback-demo-v10.html').write_text(s)
for i,code in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>',s)):(r/f'qa-keepit-694/feedback-v10-script-{i}.js').write_text(code)
print('Built v10')
