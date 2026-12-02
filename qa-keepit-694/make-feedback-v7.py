from pathlib import Path
import json,re
s=Path('/home/user/Keepit-Feedback-demo-v6.html').read_text().replace('Demo v6','Demo v7').replace('demo v6','demo v7').replace('Demo HTML v6','Demo HTML v7').replace('HTML 데모 v6','HTML 데모 v7')
labels={
'vi':dict(demoSub='Demo HTML v7 · Thử mở email, không tự gửi',bugFeature='Tính năng gặp lỗi *',featureChoose='Chọn tính năng',feature_translate='Dịch',feature_speech='Đọc văn bản',feature_documents='Tài liệu / PDF / OCR',feature_notes='Tô sáng & ghi chú',feature_video='Học video',feature_login='Đăng nhập',feature_sync='Đồng bộ',feature_other='Khác',featureOtherLabel='Tính năng khác *',featureOtherPh='Nhập tên tính năng…',featureRequired='Vui lòng chọn tính năng gặp lỗi.',featureOtherRequired='Vui lòng nhập tên tính năng khác.',required='Vui lòng mô tả vấn đề, không chỉ chọn tên tính năng.',openMail='Gửi qua email',step1='Gửi qua email',step1Sub='Chuyển sang thư đã điền sẵn.',composeRequested='Đã yêu cầu mở trình soạn email; thư chưa được gửi. Nếu không mở được, dùng Sao chép nội dung.',previewNote='Bản xem trước. Thư chỉ được gửi khi bạn bấm Gửi trong ứng dụng email.'),
'en':dict(demoSub='HTML demo v7 · Opens email, does not send automatically',bugFeature='Feature affected *',featureChoose='Choose a feature',feature_translate='Translation',feature_speech='Text to speech',feature_documents='Documents / PDF / OCR',feature_notes='Highlights & notes',feature_video='Video learning',feature_login='Sign-in',feature_sync='Synchronization',feature_other='Other',featureOtherLabel='Other feature *',featureOtherPh='Enter the feature name…',featureRequired='Please choose the affected feature.',featureOtherRequired='Please enter the other feature name.',required='Please describe the issue, not just select a feature.',openMail='Send via email',step1='Send via email',step1Sub='Continue to a prefilled email.',composeRequested='Requested your email composer; nothing has been sent. If it does not open, use Copy content.',previewNote='Preview only. The message is sent only when you press Send in your email app.'),
'ko':dict(demoSub='HTML 데모 v7 · 이메일 열기, 자동 전송 안 함',bugFeature='문제가 있는 기능 *',featureChoose='기능 선택',feature_translate='번역',feature_speech='텍스트 읽기',feature_documents='문서 / PDF / OCR',feature_notes='강조 표시 및 메모',feature_video='동영상 학습',feature_login='로그인',feature_sync='동기화',feature_other='기타',featureOtherLabel='기타 기능 *',featureOtherPh='기능 이름을 입력하세요…',featureRequired='문제가 있는 기능을 선택하세요.',featureOtherRequired='기타 기능 이름을 입력하세요.',required='기능을 선택한 후 문제 내용을 설명해 주세요.',openMail='이메일로 보내기',step1='이메일로 보내기',step1Sub='내용이 채워진 이메일로 이동합니다.',composeRequested='이메일 앱 열기를 요청했습니다. 아직 전송되지 않았습니다. 앱이 열리지 않으면 내용 복사를 사용하세요.',previewNote='미리 보기입니다. 이메일 앱에서 직접 보내기를 눌러야 전송됩니다.')}
featureIds=['translate','speech','documents','notes','video','login','sync','other']
old='<input id="bugFeature" type="text" maxlength="120" data-ph="bugFeaturePh">'
select='<select id="bugFeature"><option value="" data-t="featureChoose">Chọn tính năng</option>'+''.join(f'<option value="{v}" data-t="feature_{v}">{labels["vi"]["feature_"+v]}</option>' for v in featureIds)+'</select>'
assert old in s;s=s.replace(old,select,1)
needle=select+'</label>'
s=s.replace(needle,needle+'<label class="field" id="bugFeatureOtherField" hidden><span data-t="featureOtherLabel">Tính năng khác *</span><input id="bugFeatureOther" type="text" maxlength="120" data-ph="featureOtherPh"></label>',1)
s=s.replace('id="imageLink" type="url" inputmode="url" maxlength="500" placeholder="https://…"','id="imageLink" type="url" inputmode="url" maxlength="500" placeholder="https://drive.google.com/file/d/…"',1)
s=s.replace('id="videoLink" type="url" inputmode="url" maxlength="500" placeholder="https://…"','id="videoLink" type="url" inputmode="url" maxlength="500" placeholder="https://drive.google.com/…"',1)
# The primary action is now a real user-initiated mailto link, not a preview-only submit.
s=s.replace('<button class="btn primary" type="submit">','<a class="btn primary" id="sendEmail" href="mailto:huuson889@gmail.com">',1)
s=s.replace('<span data-t="openMail">Mở email</span></button>','<span data-t="openMail">Gửi qua email</span></a>',1)
pos=s.index('const $=s=>')
s=s[:pos]+'\n'.join('Object.assign(TEXT.'+l+','+json.dumps(v,ensure_ascii=False)+');' for l,v in labels.items())+'\nconst FEATURE_IDS='+json.dumps(featureIds)+';\n'+s[pos:]
s=s.replace("function currentDetails(){return DETAIL_FIELDS[$('#kind').value].map(id=>({id,label:t(id),value:$('#'+id).value.trim()}))}","""function featureValue(){const key=$('#bugFeature').value;if(!FEATURE_IDS.includes(key))return '';if(key==='other'){const custom=$('#bugFeatureOther').value.trim();return custom?t('feature_other')+': '+custom:''}return t('feature_'+key)}
function currentDetails(){return DETAIL_FIELDS[$('#kind').value].map(id=>({id,label:id==='bugFeature'?t(id).replace(/\\s*\\*$/,''):t(id),value:id==='bugFeature'?featureValue():$('#'+id).value.trim()}))}
function syncFeature(){ $('#bugFeatureOtherField').hidden=$('#bugFeature').value!=='other';refreshDetails() }""",1)
s=s.replace("group.hidden=group.dataset.detailGroup!==$('#kind').value;refreshDetails()}","group.hidden=group.dataset.detailGroup!==$('#kind').value;syncFeature()}",1)
a=s.index('function validate()');b=s.index('function buildEmail()',a)
s=s[:a]+'''function validate(){let error='',target=null;const details=currentDetails(),bug=$('#kind').value==='bug';if(bug&&!FEATURE_IDS.includes($('#bugFeature').value)){error=t('featureRequired');target=$('#bugFeature')}else if(bug&&$('#bugFeature').value==='other'&&!$('#bugFeatureOther').value.trim()){error=t('featureOtherRequired');target=$('#bugFeatureOther')}else if(!details.some(x=>x.id!=='bugFeature'&&x.value)){error=t('required');target=$('#'+(bug?'bugActual':details[0].id))}else if(detailLength()>1500){error=t('tooLong');target=$('#'+details.find(x=>x.id!=='bugFeature'&&x.value).id)}else for(const id of ['imageLink','videoLink'])if($('#'+id).value.trim()&&!validShareLink($('#'+id).value.trim())){error=t('badLink');target=$('#'+id);break}$('#formError').textContent=error;$('#formError').hidden=!error;if(target){target.setAttribute('aria-invalid','true');target.focus()}return !error}
function prepareEmail(){if(!validate())return false;$('#sendEmail').href=buildEmail().mailto;status(t('composeRequested'));return true}
''' +s[b:]
s=s.replace("$('#kind').onchange=syncDetailGroups;", "$('#kind').onchange=syncDetailGroups;$('#bugFeature').onchange=syncFeature;",1)
s=s.replace("$('#feedbackForm').onsubmit=e=>{e.preventDefault();if(!validate())return;status(t('demoMail'));openPreview()};", "$('#sendEmail').onclick=e=>{if(!prepareEmail())e.preventDefault()};$('#feedbackForm').onsubmit=e=>{e.preventDefault();$('#sendEmail').click()};",1)
# Remove stale preview-only send text, so the demo's description matches its real action.
s=re.sub(r"\bdemoMail:'[^']*',",'',s)
s=re.sub(r'(<p class="quiet" data-t="previewNote">)[\s\S]*?(</p>)',lambda m:m[1]+labels['vi']['previewNote']+m[2],s,count=1)
assert 'id="sendEmail"' in s and 'type="submit"' not in s
assert 'Link log' not in s and 'id="bugFeatureOther"' in s
Path('/home/user/Keepit-Feedback-demo-v7.html').write_text(s)
for i,code in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>',s)):Path(f'/home/user/qa-keepit-694/feedback-v7-script-{i}.js').write_text(code)
