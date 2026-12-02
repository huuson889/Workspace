from pathlib import Path
import re
r=Path('/home/user');s=(r/'Keepit-Feedback-demo-v10.html').read_text().replace('v10','v11')
s=s.replace('.keepit-material::before{content:', '.keepit-material:not(.keepit-dialog)::before,.dialog-glass{content:')
s=s.replace('.keepit-dialog{position:fixed;', '.dialog-glass{z-index:0;contain:strict;transform:translateZ(0);will-change:transform}\nhtml.feedback-modal-open .window::before,.keepit-dialog.glass-covered>.dialog-glass{-webkit-backdrop-filter:none;backdrop-filter:none}\n.keepit-dialog{position:fixed;')
s=s.replace('.feedback-popup{position:relative;', '.feedback-popup{position:relative;z-index:1;contain:layout paint;isolation:isolate;transform:translateZ(0);')
s=re.sub(r'(<dialog id="(?:feedbackOverlay|previewOverlay)"[^>]*>)',r'\1<div class="dialog-glass" aria-hidden="true"></div>',s)
a=s.index('function openFeedback()');s=s[:a]+'''function syncGlassLayers(){const feedback=$('#feedbackOverlay'),preview=$('#previewOverlay');document.documentElement.classList.toggle('feedback-modal-open',feedback.open||preview.open);feedback.classList.toggle('glass-covered',preview.open)}
'''+s[a:]
s=s.replace("$('#feedbackOverlay').showModal();", "$('#feedbackOverlay').showModal();syncGlassLayers();")
s=s.replace("$('#feedbackOverlay').close();document.body", "$('#feedbackOverlay').close();syncGlassLayers();document.body")
s=s.replace("$('#previewOverlay').showModal();", "$('#previewOverlay').showModal();syncGlassLayers();")
s=s.replace("$('#previewOverlay').close();if(lastFocus", "$('#previewOverlay').close();syncGlassLayers();if(lastFocus")
s=s.replace("SHEET.addEventListener('change',syncPresentation);syncPresentation();", "const glassObserver=new MutationObserver(syncGlassLayers);for(const d of [$('#feedbackOverlay'),$('#previewOverlay')])glassObserver.observe(d,{attributes:true,attributeFilter:['open']});\nSHEET.addEventListener('change',syncPresentation);syncPresentation();syncGlassLayers();")
(r/'Keepit-Feedback-demo-v11.html').write_text(s)
for i,code in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>',s)):(r/f'qa-keepit-694/feedback-v11-script-{i}.js').write_text(code)
print('Built v11')
