from pathlib import Path
import json,re
s=Path('/home/user/Keepit-Feedback-demo-v4.html').read_text().replace('Demo v4','Demo v5').replace('demo v4','demo v5').replace('Demo HTML v4','Demo HTML v5').replace('HTML 데모 v4','HTML 데모 v5')
labels={
'vi':dict(useTemplate='Dùng mẫu',templateReady='Điền sau dấu “:” hoặc xuống dòng; bỏ qua mục không liên quan.',templateKeep='Nội dung của bạn vẫn giữ nguyên. Bấm Dùng mẫu nếu muốn chuyển sang mẫu đang chọn.',templateAsk='Thay bằng mẫu mới sẽ xóa nội dung đang nhập. Bạn muốn tiếp tục?',keepDraft='Giữ nội dung',replaceTemplate='Thay bằng mẫu mới',evidenceHelp='Link ảnh, video và log đều không bắt buộc. Dán vào các đầu dòng trong nội dung, hoặc đính kèm tệp sau khi mở email.',logHelp='Nếu cần gửi log: Giới thiệu → Xuất log. Hãy kiểm tra trước khi gửi. Keepit không tự lấy log hay thông tin tài khoản.',guideTitle='Cách gửi phản hồi',step1='Mở email',step1Sub='Nội dung được điền sẵn.',step2='Thêm tệp nếu cần',step2Sub='Đính kèm ảnh, video hoặc log trong email.',step3='Kiểm tra và gửi',step3Sub='Bạn tự bấm Gửi để hoàn tất.',attachGuide='Không đính kèm tệp trực tiếp trong Keepit. Files cannot be attached directly in Keepit.',required='Vui lòng điền mô tả của bạn vào mẫu, không chỉ để các đầu mục.'),
'en':dict(useTemplate='Use template',templateReady='Write after each colon or on a new line. Skip anything that does not apply.',templateKeep='Your draft is unchanged. Choose Use template to replace it with the selected template.',templateAsk='Replacing the template will remove your current message. Continue?',keepDraft='Keep my draft',replaceTemplate='Replace with template',evidenceHelp='Image, video and log links are optional. Paste them under the headings, or attach files after opening your email app.',logHelp='To share a log: About → Export log. Review it before sending; no logs or account details are attached automatically.',guideTitle='How to send feedback',step1='Open email',step1Sub='Your message is filled in.',step2='Add files if needed',step2Sub='Attach images, videos or a log in your email app.',step3='Review and send',step3Sub='Press Send yourself to finish.',attachGuide='Files cannot be attached directly in Keepit.',required='Please add your own description, not just the template headings.'),
'ko':dict(useTemplate='양식 사용',templateReady='콜론 뒤나 다음 줄에 작성하세요. 해당하지 않는 항목은 건너뛰어도 됩니다.',templateKeep='작성 중인 내용은 유지됩니다. 선택한 양식으로 바꾸려면 양식 사용을 누르세요.',templateAsk='새 양식으로 바꾸면 작성 중인 내용이 삭제됩니다. 계속할까요?',keepDraft='내용 유지',replaceTemplate='새 양식으로 바꾸기',evidenceHelp='이미지, 동영상, 로그 링크는 선택 사항입니다. 해당 항목에 링크를 붙여 넣거나 이메일 앱에서 파일을 첨부하세요.',logHelp='로그를 보내려면 정보 → 로그 내보내기를 선택하세요. 전송 전에 확인하세요. 로그와 계정 정보는 자동 첨부되지 않습니다.',guideTitle='의견 보내는 방법',step1='이메일 열기',step1Sub='작성한 내용이 자동 입력됩니다.',step2='필요한 파일 첨부',step2Sub='이메일에서 이미지, 동영상 또는 로그를 첨부하세요.',step3='확인 후 보내기',step3Sub='직접 보내기를 눌러 완료하세요.',attachGuide='Keepit에서는 파일을 직접 첨부할 수 없습니다.',required='양식의 제목만 남기지 말고 의견 내용을 작성해 주세요.')}
labels['vi']['attachGuide']='Không đính kèm tệp trực tiếp trong Keepit.'
heads={
'vi':{'bug':['Tính năng gặp lỗi:','Các bước thực hiện:','Kết quả thực tế:','Kết quả mong đợi:'],'idea':['Việc bạn muốn làm:','Bất tiện hiện tại:','Đề xuất của bạn:'],'other':['Vấn đề cần trao đổi:','Nội dung chi tiết:'],'evidence':'Ảnh / video / log (không bắt buộc)','links':['Link ảnh:','Link video:','Link log:']},
'en':{'bug':['Feature affected:','Steps to reproduce:','Actual result:','Expected result:'],'idea':['What you want to do:','Current difficulty:','Your suggestion:'],'other':['Topic:','Details:'],'evidence':'Images / videos / log (optional)','links':['Image link:','Video link:','Log link:']},
'ko':{'bug':['문제가 있는 기능:','재현 단계:','실제 결과:','예상 결과:'],'idea':['하고 싶은 작업:','현재 불편한 점:','개선 제안:'],'other':['문의 주제:','상세 내용:'],'evidence':'이미지 / 동영상 / 로그 (선택 사항)','links':['이미지 링크:','동영상 링크:','로그 링크:']}}
templates={}
for lang,parts in heads.items():
 templates[lang]={}
 for kind in ['bug','idea','other']:
  lines=[]
  for h in parts[kind]:
   lines.append('• '+h+' ')
   if kind=='bug' and h==parts['bug'][1]:lines.extend(['1. ', '2. '])
  lines.extend(['',parts['evidence']]+['- '+x+' ' for x in parts['links']]);templates[lang][kind]='\n'.join(lines)
# Integrate the template toolbar and one editor; keep link headings inside the message, not duplicate inputs.
a=s.index('<label class="field"><span class="field-line">');b=s.index('<button class="back" type="button" id="showPreview">',a)
s=s[:a]+'''<div class="field message-field"><div class="field-line"><label for="message" data-t="message">Nội dung *</label><span class="count" id="count">0 / 1500</span></div><div class="template-toolbar"><span id="templateHint" class="template-hint" role="status" aria-live="polite"></span><button class="btn template-button" type="button" id="useTemplate" data-t="useTemplate">Dùng mẫu</button></div><div class="template-confirm" id="templateConfirm" role="group" aria-labelledby="replaceQuestion" hidden><p id="replaceQuestion" data-t="templateAsk"></p><div class="actions"><button class="btn" type="button" id="keepDraft" data-t="keepDraft"></button><button class="btn" type="button" id="replaceTemplate" data-t="replaceTemplate"></button></div></div><textarea id="message" required maxlength="1500" aria-describedby="evidenceHelp logHelp"></textarea><small id="evidenceHelp" data-t="evidenceHelp"></small><small id="logHelp" data-t="logHelp"></small></div>''' +s[b:]
guide='''<section class="send-guide" aria-labelledby="guideTitle"><h2 id="guideTitle" data-t="guideTitle">Cách gửi phản hồi</h2><ol class="guide-steps">'''
for i in [1,2,3]:guide+=f'''<li><span class="step-number" aria-hidden="true">{i:02}</span><strong data-t="step{i}"></strong><span class="step-description" data-t="step{i}Sub"></span></li>'''
guide+='''</ol><p class="guide-note" data-t="attachGuide"></p></section>'''
s=s.replace('<div class="actions"><button class="btn primary" type="submit">',guide+'<div class="actions"><button class="btn primary" type="submit">',1)
s=re.sub(r'<p class="privacy" data-t="attachGuide">[\s\S]*?</p>','',s,count=1)
s=s.replace('.feedback-popup .field textarea{min-height:130px;resize:vertical}', '.feedback-popup .field textarea{min-height:330px;resize:vertical;line-height:1.65}')
pos=s.index('.keepit-dialog.is-sheet{')
css='''.message-field .field-line label{font-weight:600}.template-toolbar{display:flex;gap:14px;align-items:center;justify-content:space-between;margin:1px 0 3px}.template-hint{font-size:12px;line-height:1.5;font-weight:400;color:var(--muted)}.feedback-popup .template-button{font-size:12px;min-height:32px;padding:5px 10px;flex-shrink:0}.template-confirm{padding:12px 14px;background:var(--kp-tile);border:1px solid var(--kp-line);border-radius:10px;font-size:13px;font-weight:400}.template-confirm p{margin:0}.template-confirm .actions{margin-top:10px}.send-guide{margin:20px 0 0;padding:16px;border:1px solid var(--kp-line);border-radius:12px;background:var(--kp-tile)}.send-guide h2{font-size:14px;font-weight:600;margin:0 0 14px}.guide-steps{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.guide-steps li{display:grid;grid-template-columns:26px 1fr;align-items:start;gap:4px 8px;min-width:0}.step-number{display:grid;place-items:center;width:25px;height:25px;border-radius:50%;color:var(--accent);background:var(--tint);font-size:10px;font-weight:650;grid-row:span 2}.guide-steps strong{font-size:12px;font-weight:600;line-height:1.5;padding-top:3px}.step-description{font-size:12px;line-height:1.55;color:var(--muted)}.guide-note{font-size:12px;color:var(--muted);border-top:1px solid var(--kp-line);padding-top:11px;margin:14px 0 0}.keepit-dialog.is-sheet .guide-steps{grid-template-columns:1fr;gap:14px}.keepit-dialog.is-sheet .template-toolbar{align-items:flex-start}.keepit-dialog.is-sheet .message-field textarea{scrollbar-width:none}.keepit-dialog.is-sheet .message-field textarea::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}
'''
s=s[:pos]+css+s[pos:]
# New text uses the existing demo localization object; runtime source is not modified.
pos=s.index("const $=s=>")
extra='\n'.join('Object.assign(TEXT.'+lang+','+json.dumps(values,ensure_ascii=False)+');' for lang,values in labels.items())
extra+='\nconst TEMPLATE_HEADS='+json.dumps(heads,ensure_ascii=False)+';\nconst TEMPLATES='+json.dumps(templates,ensure_ascii=False)+';\nlet lastTemplate="";\n'
s=s[:pos]+extra+s[pos:]
# Drop unused URL-field labels from the old dictionary.
for key in ['link','linkHelp','badLink','messagePh']:
 s=re.sub(r"\b"+key+r":'[^']*',",'',s)
a=s.index('function validate()');b=s.index('function buildEmail()',a)
s=s[:a]+'''function descriptionOnly(value){
 const structure=new Set(),prefixes=[],linkPrefixes=[];
 const normalize=x=>x.trim().replace(/^[•*\\-]\\s*/, '').replace(/^\\d+[.)]\\s*/, '').trim();
 for(const parts of Object.values(TEMPLATE_HEADS)){for(const kind of ['bug','idea','other'])for(const label of parts[kind]){structure.add(label);prefixes.push(label)}structure.add(parts.evidence);linkPrefixes.push(...parts.links)}
 return String(value).split('\\n').map(normalize).filter(line=>line&&!structure.has(line)&&!linkPrefixes.some(p=>line.startsWith(p))).map(line=>{for(const p of prefixes)if(line.startsWith(p))return line.slice(p.length).trim();return line}).filter(Boolean).join('\\n');
}
function refreshEditor(){ $('#count').textContent=$('#message').value.length+' / 1500';$('#formError').hidden=true;$('#message').removeAttribute('aria-invalid');$('#status').hidden=true; }
function insertTemplate(){lastTemplate=TEMPLATES[lang][$('#kind').value];$('#message').value=lastTemplate;$('#templateConfirm').hidden=true;$('#templateHint').textContent=t('templateReady');refreshEditor()}
function syncTemplateForSelection(){ $('#templateConfirm').hidden=true;if(!$('#message').value.trim()||$('#message').value===lastTemplate)insertTemplate();else $('#templateHint').textContent=t('templateKeep'); }
function requestTemplate(){if($('#message').value.trim()&&$('#message').value!==lastTemplate){$('#templateConfirm').hidden=false;$('#keepDraft').focus()}else{insertTemplate();$('#message').focus()}}
function validate(){const valid=!!descriptionOnly($('#message').value).trim();$('#formError').textContent=valid?'':t('required');$('#formError').hidden=valid;$('#message').setAttribute('aria-invalid',String(!valid));if(!valid)$('#message').focus();return valid}
''' +s[b:]
s=s.replace("+($('#link').value.trim()?'\\n\\n'+t('link')+':\\n'+$('#link').value.trim():'')",'')
# Synchronize only an untouched generated template on language/type changes; typed drafts remain protected.
old="[lang]);}\nfunction openFeedback()";new="[lang]);syncTemplateForSelection();}\nfunction openFeedback()";assert old in s;s=s.replace(old,new,1)
a=s.index("$('#message').oninput=");b=s.index("$('#showPreview').onclick",a)
s=s[:a]+"$('#message').oninput=refreshEditor;$('#kind').onchange=syncTemplateForSelection;$('#useTemplate').onclick=requestTemplate;$('#keepDraft').onclick=()=>{$('#templateConfirm').hidden=true;$('#useTemplate').focus()};$('#replaceTemplate').onclick=()=>{insertTemplate();$('#message').focus()};"+s[b:]
assert "$('#link')" not in s and 'id="link"' not in s
assert 'data-t="attachGuide"' in s and s.count('data-t="attachGuide"')==1
Path('/home/user/Keepit-Feedback-demo-v5.html').write_text(s)
for i,code in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>',s)):Path(f'/home/user/qa-keepit-694/feedback-v5-script-{i}.js').write_text(code)
