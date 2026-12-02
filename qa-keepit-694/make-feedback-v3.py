from pathlib import Path
import re,hashlib,json
r=Path('/home/user/Workspace/Keepit-OCR');s=Path('/home/user/Keepit-Feedback-demo-v2.html').read_text();s=s.replace('Demo v2','Demo v3').replace('demo v2','demo v3').replace('Demo HTML v2','Demo HTML v3').replace('HTML 데모 v2','HTML 데모 v3')
# Replace the previous overlay implementation, not layer a CSS correction over it.
a=s.index('.overlay{');b=s.index('.preview-card{',a)
s=s[:a]+'''/* Settings material and motion: derived from Keepit css/dashboard/settings.css. */
.keepit-material{--kp-glass:rgba(255,255,255,.78);--kp-tile:rgba(255,255,255,.55);--kp-line:rgba(0,0,0,.12);--kp-field:rgba(255,255,255,.6);--kp-field-line:rgba(0,0,0,.14);--kp-pop:rgba(255,255,255,.94);--kp-blur:blur(24px) saturate(1.6);isolation:isolate;background:transparent;border-color:var(--kp-line)}
html.dark .keepit-material{--kp-glass:rgba(24,24,28,.78);--kp-tile:rgba(255,255,255,.08);--kp-line:rgba(255,255,255,.12);--kp-field:rgba(255,255,255,.08);--kp-field-line:rgba(255,255,255,.14);--kp-pop:rgba(38,38,43,.96)}
.keepit-material::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:var(--kp-glass);-webkit-backdrop-filter:var(--kp-blur);backdrop-filter:var(--kp-blur);pointer-events:none}
.keepit-dialog{position:fixed;inset:0;margin:auto;width:min(720px,calc(100vw - 48px));height:min(720px,calc(100dvh - 48px));max-width:none;max-height:none;padding:0;overflow:hidden;border:1px solid var(--kp-line);border-radius:16px;color:var(--text);box-shadow:0 24px 64px rgba(0,0,0,.35);opacity:1;transform:none;transition:opacity .18s ease-out,transform .18s ease-out,display .3s allow-discrete,overlay .3s allow-discrete}
.keepit-dialog:not([open]){opacity:0;transform:scale(.97)}
@starting-style{.keepit-dialog[open]{opacity:0;transform:scale(.97)}}
.keepit-dialog::backdrop{background:rgba(0,0,0,.16);backdrop-filter:none;opacity:1;transition:opacity .3s,display .3s allow-discrete,overlay .3s allow-discrete}
.keepit-dialog:not([open])::backdrop{opacity:0}
@starting-style{.keepit-dialog[open]::backdrop{opacity:0}}
.keepit-dialog:focus{outline:none}
.feedback-popup{position:relative;display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden}
.feedback-popup>.section-head{height:48px;min-height:48px;flex-shrink:0;padding:0 16px;margin:0;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--kp-line);user-select:none}
.feedback-popup .section-head h1{font-size:17px;margin:0;font-weight:600}
.feedback-popup .icon-btn{flex-shrink:0;width:28px;height:28px;border-radius:6px;background:transparent;padding:0;color:var(--muted)}
.feedback-popup .icon-btn svg{width:15px;height:15px;stroke-width:1.8}
.feedback-popup .icon-btn:hover{background:var(--kp-tile);color:#ef4444}
.feedback-scroll{padding:24px 32px;overflow-x:hidden;overflow-y:auto;min-height:0;flex:1;overscroll-behavior:contain}
.feedback-intro{margin:0 0 6px;font-size:14px;color:var(--muted);line-height:1.5}
.feedback-popup .field{margin-bottom:17px;font-size:15px;font-weight:600}
.feedback-popup .field input,.feedback-popup .field select,.feedback-popup .field textarea{font-size:15px;background:var(--kp-field);border-color:var(--kp-field-line)}
.feedback-popup .field textarea{min-height:130px;resize:vertical}
.feedback-popup .btn:not(.primary),.feedback-popup .attachment,.feedback-popup .meta span{background:var(--kp-tile);border-color:var(--kp-line)}
.feedback-popup .recipient{padding:13px 0 18px}.feedback-popup .back{margin-bottom:0}.feedback-popup .privacy{margin-top:13px}.feedback-popup .meta{margin-bottom:12px}
.keepit-dialog.is-sheet{inset:auto 0 0 0;margin:0;width:100%;max-width:100%;height:96dvh;max-height:96dvh;border:0;border-radius:22px 22px 0 0;box-shadow:0 -12px 40px rgba(0,0,0,.28);opacity:1;transform:none;transition:transform .3s cubic-bezier(.2,.8,.2,1),display .3s allow-discrete,overlay .3s allow-discrete}
.keepit-dialog.is-sheet:not([open]){opacity:1;transform:translateY(100%)}
@starting-style{.keepit-dialog.is-sheet[open]{transform:translateY(100%)}}
.keepit-dialog.is-sheet::backdrop{background:rgba(0,0,0,.4)}
.keepit-dialog.is-sheet .feedback-popup{padding-top:14px}
.keepit-dialog.is-sheet .feedback-popup::before{content:"";position:absolute;top:7px;left:50%;width:38px;height:5px;margin-left:-19px;border-radius:3px;background:currentColor;opacity:.22;pointer-events:none}
.keepit-dialog.is-sheet .section-head{height:48px;min-height:48px;padding:0 16px;border:0;gap:6px}
.keepit-dialog.is-sheet .section-head h1{font-size:17px;font-weight:700}
.keepit-dialog.is-sheet .icon-btn{width:34px;height:34px;border-radius:50%;background:var(--kp-tile)}
.keepit-dialog.is-sheet .feedback-scroll{padding:8px max(16px,calc((100% - 680px)/2)) calc(28px + env(safe-area-inset-bottom,0px));scrollbar-width:none!important}
.keepit-dialog.is-sheet .feedback-scroll::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}
.keepit-dialog.is-sheet .twocol{grid-template-columns:1fr;gap:0}
.keepit-dialog.is-sheet .btn{min-height:44px}
.keepit-dialog.is-sheet .field :is(input,select,textarea){min-height:44px;border-radius:10px}
.phone-preview .keepit-dialog.is-sheet{left:max(0px,calc((100vw - 390px)/2));right:auto;width:min(390px,100vw);height:min(760px,96dvh)}
@media(pointer:coarse){.keepit-dialog .btn{min-height:44px;border-radius:10px}.keepit-dialog .field :is(input,select,textarea){min-height:44px;border-radius:10px}.keepit-dialog.is-sheet .icon-btn{width:40px;height:40px}}
''' +s[b:]
# The nested email preview shares the same native popup/sheet shell.
a=s.index('.preview-card{');b=s.index('.stage.phone{',a)
s=s[:a]+'''.preview-card{position:relative;display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden}.preview-card pre{font:12px/1.8 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;margin:0;padding:15px;background:var(--kp-tile);border:1px solid var(--kp-line);border-radius:9px}.preview-card .quiet{margin-top:12px}.preview-card textarea{width:100%;min-height:220px;background:var(--kp-field);color:var(--text);border:1px solid var(--kp-field-line);padding:12px;border-radius:8px}
'''+s[b:]
# Remove v2 media branches for the superseded overlay.
a=s.index('@media(orientation:portrait){');b=s.index('.review{',a)
s=s[:a]+'@media(orientation:portrait){'+s[b:]
s=s.replace('.preview-card{padding:18px}','')
s=s.replace('scrollbar-width:thin','scrollbar-width:auto')
s=s.replace('<section class="window"','<section class="window keepit-material"',1)
s=s.replace('<div class="overlay" id="feedbackOverlay" hidden><section id="feedbackPage" class="feedback-popup" role="dialog" aria-modal="true" aria-labelledby="feedbackTitle">','<dialog id="feedbackOverlay" class="keepit-dialog keepit-material" aria-labelledby="feedbackTitle" tabindex="-1"><section id="feedbackPage" class="feedback-popup">',1)
s=s.replace('<div><h1 id="feedbackTitle" data-t="sendFeedback">Gửi phản hồi</h1><p data-t="formSub">Bạn gặp vấn đề gì hoặc muốn Keepit cải thiện điều gì?</p></div>','<h1 id="feedbackTitle" data-t="sendFeedback">Gửi phản hồi</h1>',1)
s=s.replace('<div class="feedback-scroll"><div class="recipient">','<div class="feedback-scroll"><p class="feedback-intro" data-t="formSub">Bạn gặp vấn đề gì hoặc muốn Keepit cải thiện điều gì?</p><div class="recipient">',1)
s=s.replace('</form></div></section></div>','</form></div></section></dialog>',1)
s=s.replace('<div class="overlay" id="previewOverlay" hidden><section class="preview-card" role="dialog" aria-modal="true" aria-labelledby="previewTitle"><div class="preview-top">','<dialog id="previewOverlay" class="keepit-dialog keepit-material" aria-labelledby="previewTitle" tabindex="-1"><section class="preview-card feedback-popup"><div class="section-head">',1)
s=s.replace('</button></div><pre id="previewText">','</button></div><div class="feedback-scroll"><pre id="previewText">',1)
s=s.replace('</div></section></div>\n<script>','</div></div></section></dialog>\n<script>',1)
# Copy the shared implementation exactly; no reimplementation of touch/scroll physics.
sheet=(r/'js/shared/sheet-kit.js').read_text();assert '</script' not in sheet
s=s.replace('<script>\n\'use strict\';','<script data-keepit-shared="sheet-kit">\n'+sheet+'</script>\n<script>\n\'use strict\';',1)
# Use source scrollbar rules unchanged for desktop, then sheet-specific hiding above wins by specificity.
source=(r/'css/dashboard/dashboard.css').read_text();a=source.index('/* Dashboard scrollbars:');b=source.index('/* Preserve the original hidden scrollbar',a);scroll=source[a:b]
s=s.replace('@media(prefers-reduced-motion:reduce)',scroll+'\n@media(prefers-reduced-motion:reduce)',1)
s=s.replace("function openFeedback(){ $('#feedbackOverlay').hidden=false;$('.stage').inert=true;$('.review').inert=true;document.body.style.overflow='hidden';$('#kind').focus({preventScroll:true})}","function openFeedback(){syncPresentation();$('#feedbackOverlay').showModal();document.body.style.overflow='hidden';$('#feedbackOverlay').focus({preventScroll:true});LHN_SHEET.sync()}")
s=s.replace("function showAbout(){closePreview();$('#feedbackOverlay').hidden=true;$('#feedbackOverlay').inert=false;$('.stage').inert=false;$('.review').inert=false;document.body.style.overflow='';$('#startFeedback').focus({preventScroll:true})}","function showAbout(){closePreview();if($('#feedbackOverlay').open)$('#feedbackOverlay').close();document.body.style.overflow='';$('#startFeedback').focus({preventScroll:true});LHN_SHEET.sync()}")
s=s.replace("$('#previewOverlay').hidden=false;$('#feedbackOverlay').inert=true;$('#closePreview').focus();","syncPresentation();$('#previewOverlay').showModal();$('#previewOverlay').focus({preventScroll:true});LHN_SHEET.sync();")
s=s.replace("function closePreview(){if($('#previewOverlay').hidden)return;$('#previewOverlay').hidden=true;$('#feedbackOverlay').inert=false;if(lastFocus?.isConnected)lastFocus.focus()}","function closePreview(){if(!$('#previewOverlay').open)return;$('#previewOverlay').close();if(lastFocus?.isConnected)lastFocus.focus();LHN_SHEET.sync()}")
s=s.replace("if($('#previewOverlay').hidden)openPreview(true)","if(!$('#previewOverlay').open)openPreview(true)")
s=s.replace("$('#viewport').textContent=t($('#stage').classList.contains('phone')?'desktop':'phone')};", "$('#viewport').textContent=t($('#stage').classList.contains('phone')?'desktop':'phone');syncPresentation()};",1)
a=s.index("$('#previewOverlay').addEventListener('click'");b=s.index("document.querySelectorAll('.reference')",a)
s=s[:a]+'''const SHEET=matchMedia('(orientation: portrait), (orientation: landscape) and (max-height: 499.98px)');
function syncPresentation(){const sheet=SHEET.matches||document.body.classList.contains('phone-preview');for(const d of [$('#feedbackOverlay'),$('#previewOverlay')])d.classList.toggle('is-sheet',sheet);LHN_SHEET.sync()}
for(const d of [$('#feedbackOverlay'),$('#previewOverlay')]){const close=d.id==='feedbackOverlay'?showAbout:closePreview;d.addEventListener('cancel',e=>{e.preventDefault();close()});d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()});LHN_SHEET.attach(d,{isOpen:()=>d.open&&d.classList.contains('is-sheet'),close,watch:d})}
SHEET.addEventListener('change',syncPresentation);syncPresentation();
''' +s[b:]
# Keep the About context window and controls on the same glass material.
s=s.replace('.window{height:100%;background:var(--surface);border:1px solid var(--line);border-radius:17px;box-shadow:var(--shadow);', '.window{position:relative;height:100%;border:1px solid var(--kp-line);border-radius:16px;box-shadow:0 24px 64px rgba(0,0,0,.35);')
s=s.replace('background:var(--side);padding:25px 12px','background:transparent;padding:25px 12px')
s=s.replace('.topbar{height:60px;', '.topbar{height:48px;')
s=s.replace('background:var(--input);border:1px solid var(--line);border-radius:9px;padding:10px 12px','background:var(--input);border:1px solid var(--line);border-radius:9px;padding:10px 12px')
assert 'class="overlay"' not in s and "$('#feedbackOverlay').hidden" not in s
Path('/home/user/Keepit-Feedback-demo-v3.html').write_text(s)
Path('/home/user/qa-keepit-694/feedback-demo-v3-source-reuse.json').write_text(json.dumps({'sheet_kit_sha256':hashlib.sha256(sheet.encode()).hexdigest(),'sheet_kit_embedded_byte_exact':True,'desktop_scrollbar_block_embedded_byte_exact':True,'settings_source':'css/dashboard/settings.css: glass223–246, sheet98–115/613–630, scroll1373–1376','scope':'Standalone demo only; runtime source unchanged'},indent=2))
