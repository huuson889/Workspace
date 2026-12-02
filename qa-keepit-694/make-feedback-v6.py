from pathlib import Path
import json,re
s=Path('/home/user/Keepit-Feedback-demo-v5.html').read_text().replace('Demo v5','Demo v6').replace('demo v5','demo v6').replace('Demo HTML v5','Demo HTML v6').replace('HTML 데모 v5','HTML 데모 v6')
labels={
'vi':dict(detailsTitle='Nội dung phản hồi *',versionLabel='Phiên bản Keepit',versionAuto='Tự động kèm email',bugFeature='Tính năng gặp lỗi',bugFeaturePh='Ví dụ: Dịch tài liệu PDF',bugSteps='Các bước thực hiện',bugStepsPh='1. Mở tài liệu…\n2. Bấm…',bugActual='Kết quả thực tế',bugActualPh='Điều gì đã xảy ra?',bugExpected='Kết quả mong đợi',bugExpectedPh='Bạn mong điều gì xảy ra?',ideaGoal='Việc bạn muốn làm',ideaGoalPh='Mô tả nhu cầu của bạn…',ideaPain='Bất tiện hiện tại',ideaPainPh='Hiện bạn đang gặp khó khăn gì?',ideaSuggestion='Đề xuất của bạn',ideaSuggestionPh='Bạn muốn Keepit cải thiện thế nào?',otherTopic='Vấn đề cần trao đổi',otherTopicPh='Bạn muốn trao đổi về điều gì?',otherDetails='Nội dung chi tiết',otherDetailsPh='Chia sẻ thêm thông tin…',evidenceTitle='Ảnh / video',imageLink='Link ảnh (không bắt buộc)',videoLink='Link video (không bắt buộc)',imageShort='Ảnh',videoShort='Video',required='Vui lòng điền ít nhất một ô nội dung phản hồi.',tooLong='Nội dung tối đa 1.500 ký tự.',badLink='Link ảnh/video phải bắt đầu bằng https:// hoặc http:// và không chứa thông tin đăng nhập.',guideTitle='Cách gửi phản hồi',step1='Mở email',step1Sub='Nội dung và phiên bản điền sẵn.',step2='Đính kèm nếu cần',step2Sub='Thêm ảnh/video hoặc tệp log trong email.',step3='Kiểm tra và gửi',step3Sub='Xem lại rồi tự bấm Gửi.'),
'en':dict(detailsTitle='Feedback details *',versionLabel='Keepit version',versionAuto='Included in email automatically',bugFeature='Feature affected',bugFeaturePh='For example: PDF translation',bugSteps='Steps to reproduce',bugStepsPh='1. Open a document…\n2. Click…',bugActual='Actual result',bugActualPh='What happened?',bugExpected='Expected result',bugExpectedPh='What did you expect?',ideaGoal='What you want to do',ideaGoalPh='Describe your goal…',ideaPain='Current difficulty',ideaPainPh='What is getting in your way?',ideaSuggestion='Your suggestion',ideaSuggestionPh='How could Keepit improve?',otherTopic='Topic',otherTopicPh='What would you like to discuss?',otherDetails='Details',otherDetailsPh='Share more information…',evidenceTitle='Images / videos',imageLink='Image link (optional)',videoLink='Video link (optional)',imageShort='Image',videoShort='Video',required='Please fill in at least one feedback detail.',tooLong='Feedback details can contain up to 1,500 characters.',badLink='Image/video links must use https:// or http:// and contain no login credentials.',guideTitle='How to send feedback',step1='Open email',step1Sub='Message and version filled in.',step2='Attach if needed',step2Sub='Add images, videos or a log file in email.',step3='Review and send',step3Sub='Review it, then press Send yourself.'),
'ko':dict(detailsTitle='의견 내용 *',versionLabel='Keepit 버전',versionAuto='이메일에 자동 포함',bugFeature='문제가 있는 기능',bugFeaturePh='예: PDF 문서 번역',bugSteps='재현 단계',bugStepsPh='1. 문서 열기…\n2. 클릭…',bugActual='실제 결과',bugActualPh='어떤 일이 발생했나요?',bugExpected='예상 결과',bugExpectedPh='어떤 결과를 기대했나요?',ideaGoal='하고 싶은 작업',ideaGoalPh='원하는 작업을 설명하세요…',ideaPain='현재 불편한 점',ideaPainPh='어떤 어려움이 있나요?',ideaSuggestion='개선 제안',ideaSuggestionPh='어떻게 개선하면 좋을까요?',otherTopic='문의 주제',otherTopicPh='어떤 이야기를 나누고 싶으신가요?',otherDetails='상세 내용',otherDetailsPh='자세한 내용을 알려 주세요…',evidenceTitle='이미지 / 동영상',imageLink='이미지 링크 (선택)',videoLink='동영상 링크 (선택)',imageShort='이미지',videoShort='동영상',required='의견 항목을 하나 이상 작성해 주세요.',tooLong='의견은 최대 1,500자까지 작성할 수 있습니다.',badLink='이미지와 동영상 링크는 https:// 또는 http://로 시작해야 하며 로그인 정보를 포함할 수 없습니다.',guideTitle='의견 보내는 방법',step1='이메일 열기',step1Sub='내용과 버전이 자동 입력됩니다.',step2='필요시 파일 첨부',step2Sub='이메일에 이미지, 동영상, 로그 파일을 첨부하세요.',step3='확인 후 보내기',step3Sub='확인 후 직접 보내기를 누르세요.')}
# Remove the old single-editor scaffolding; only the labels still used by the About context are retained.
a=s.index('Object.assign(TEXT.vi,');b=s.index('const $=s=>',a)
s=s[:a]+'\n'.join('Object.assign(TEXT.'+l+','+json.dumps(v,ensure_ascii=False)+');' for l,v in labels.items())+'\n'+s[b:]
groups={'bug':['bugFeature','bugSteps','bugActual','bugExpected'],'idea':['ideaGoal','ideaPain','ideaSuggestion'],'other':['otherTopic','otherDetails']}
def field(key):
 kind='input' if key in ['bugFeature','otherTopic'] else 'textarea'
 control=(f'<input id="{key}" type="text" maxlength="120" data-ph="{key}Ph">' if kind=='input' else f'<textarea id="{key}" maxlength="1500" rows="3" data-ph="{key}Ph"></textarea>')
 return f'<label class="field"><span data-t="{key}"></span>{control}</label>'
markup='<section class="detail-block" aria-labelledby="detailsTitle"><div class="detail-heading"><h2 id="detailsTitle" data-t="detailsTitle">Nội dung phản hồi *</h2><span class="count" id="count" aria-live="polite">0 / 1500</span></div>'
for k,keys in groups.items():
 markup+=f'<div data-detail-group="{k}"'+(' hidden' if k!='bug' else '')+'>'
 for key in keys[:-2]:markup+=field(key)
 if k=='other':markup+=''.join(field(key) for key in keys)
 else:markup+='<div class="twocol">'+''.join(field(key) for key in keys[-2:])+'</div>'
 markup+='</div>'
markup+='</section><section class="evidence-block" aria-labelledby="evidenceTitle"><h2 class="block-title" id="evidenceTitle" data-t="evidenceTitle">Ảnh / video</h2><div class="twocol"><label class="field"><span data-t="imageLink"></span><input id="imageLink" type="url" inputmode="url" maxlength="500" placeholder="https://…"></label><label class="field"><span data-t="videoLink"></span><input id="videoLink" type="url" inputmode="url" maxlength="500" placeholder="https://…"></label></div></section>'
a=s.index('<div class="field message-field">');b=s.index('<button class="back" type="button" id="showPreview">',a);s=s[:a]+markup+s[b:]
# Bug Steps and idea Goal are full width; actual/expected and pain/suggestion share a row.
# Version is visible, read-only metadata (the example build version stays explicit in this demo).
pos=s.index('<form id="feedbackForm"');s=s[:pos]+'''<div class="version-row"><span data-t="versionLabel">Phiên bản Keepit</span><strong id="appVersion">3.5.731</strong><span class="version-auto" data-t="versionAuto">Tự động kèm email</span></div>'''+s[pos:]
s=re.sub(r'<p class="guide-note" data-t="attachGuide">[\s\S]*?</p>','',s,count=1)
s=re.sub(r'<p class="privacy" data-t="sendNote">[\s\S]*?</p>','',s,count=1)
# Replace the old template-only CSS; preserve glass, sheet and scrollbar primitives unchanged.
a=s.index('.message-field .field-line');b=s.index('.send-guide{',a)
s=s[:a]+'''.version-row{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:12px;padding:0 0 18px;color:var(--muted)}.version-row strong{font-weight:650;color:var(--text)}.version-auto{margin-left:auto;font-size:11px}.detail-block{border-top:1px solid var(--kp-line);padding-top:17px}.detail-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 14px}.detail-heading h2,.block-title{margin:0;font-size:13px;font-weight:650;letter-spacing:.04em;text-transform:uppercase}.block-title{margin-bottom:12px}.evidence-block{border-top:1px solid var(--kp-line);padding-top:16px}.feedback-popup .field{font-size:13px}.feedback-popup .field>span{font-weight:650}.feedback-popup .field [aria-invalid="true"]{border-color:var(--danger)}
'''+s[b:]
s=s.replace('.feedback-popup .field textarea{min-height:330px;resize:vertical;line-height:1.65}', '.feedback-popup .field textarea{min-height:88px;resize:vertical;line-height:1.6}')
for selector in ['.guide-note','.keepit-dialog.is-sheet .template-toolbar','.keepit-dialog.is-sheet .message-field textarea','.keepit-dialog.is-sheet .message-field textarea::-webkit-scrollbar']:
 s=re.sub(re.escape(selector)+r'\{[^}]*\}', '',s)
# Keep textarea scrolling unobtrusive on sheets just like the sheet scrollport.
s=s.replace('.keepit-dialog.is-sheet .field :is(input,select,textarea)', '.keepit-dialog.is-sheet .field :is(input,select,textarea)',1)
# Behavior now reads actual input values; no generated headings are treated as user content.
s=s.replace('syncTemplateForSelection();}', 'syncDetailGroups();}',1)
a=s.index('function descriptionOnly(');b=s.index('function openPreview(',a)
logic='''const DETAIL_FIELDS=GROUPS;
function currentDetails(){return DETAIL_FIELDS[$('#kind').value].map(id=>({id,label:t(id),value:$('#'+id).value.trim()}))}
function detailLength(){return currentDetails().reduce((sum,x)=>sum+x.value.length,0)}
function refreshDetails(){ $('#count').textContent=detailLength()+' / 1500';$('#formError').hidden=true;$('#status').hidden=true;for(const el of document.querySelectorAll('#feedbackForm [aria-invalid]'))el.removeAttribute('aria-invalid') }
function syncDetailGroups(){for(const group of document.querySelectorAll('[data-detail-group]'))group.hidden=group.dataset.detailGroup!==$('#kind').value;refreshDetails()}
function validShareLink(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password}catch{return false}}
function validate(){let error='',target=null;const details=currentDetails();if(!details.some(x=>x.value)){error=t('required');target=$('#'+details[0].id)}else if(detailLength()>1500){error=t('tooLong');target=$('#'+details.find(x=>x.value).id)}else for(const id of ['imageLink','videoLink'])if($('#'+id).value.trim()&&!validShareLink($('#'+id).value.trim())){error=t('badLink');target=$('#'+id);break}$('#formError').textContent=error;$('#formError').hidden=!error;if(target){target.setAttribute('aria-invalid','true');target.focus()}return !error}
function buildEmail(){const kind=t($('#kind').value),title=$('#subject').value.trim()||kind;const subject='[Keepit '+VERSION+'] '+title;const sections=currentDetails().filter(x=>x.value).map((x,i)=>(i+1)+'. '+x.label.toLocaleUpperCase(lang)+'\\n'+x.value.split('\\n').map(line=>'  '+line).join('\\n'));const evidence=[];for(const [id,key]of [['imageLink','imageShort'],['videoLink','videoShort']])if($('#'+id).value.trim())evidence.push(t(key)+': '+$('#'+id).value.trim());if(evidence.length)sections.push(t('evidenceTitle').toLocaleUpperCase(lang)+'\\n'+evidence.join('\\n'));const body='KEEPIT\\n'+t('versionLabel')+': '+VERSION+'\\n'+t('type')+': '+kind+'\\n\\n'+sections.join('\\n\\n');const text=t('to')+': '+RECIPIENT+'\\n'+t('subject')+': '+subject+'\\n\\n'+body;return {subject,body,text,mailto:'mailto:'+RECIPIENT+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)}}
'''.replace('GROUPS',json.dumps(groups))
s=s[:a]+logic+s[b:]
a=s.index("$('#message').oninput=");b=s.index("$('#showPreview').onclick",a)
s=s[:a]+"for(const el of document.querySelectorAll('#feedbackForm input,#feedbackForm textarea'))el.addEventListener('input',refreshDetails);$('#kind').onchange=syncDetailGroups;"+s[b:]
s=s.replace("document.querySelectorAll('.reference').forEach", "$('#appVersion').textContent=VERSION;document.querySelectorAll('.reference').forEach",1)
# Discard unused old template and attachment explanations from the base dictionary too.
for key in ['attachGuide','message','required','sendNote']:
 s=re.sub(r"\b"+key+r":'[^']*',",'',s)
assert 'Link log' not in s and 'TEMPLATES' not in s and 'id="message"' not in s
assert s.count('id="bugSteps"')==1 and s.count('id="otherTopic"')==1
Path('/home/user/Keepit-Feedback-demo-v6.html').write_text(s)
for i,code in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>',s)):Path(f'/home/user/qa-keepit-694/feedback-v6-script-{i}.js').write_text(code)
