from pathlib import Path
import re,json
s=Path('/home/user/Keepit-Feedback-demo-v7.html').read_text().replace('Demo v7','Demo v8').replace('demo v7','demo v8').replace('Demo HTML v7','Demo HTML v8').replace('HTML 데모 v7','HTML 데모 v8')
labels={
'vi':dict(openMail='Gửi qua Gmail',step1='Mở Gmail',step1Sub='Nội dung và phiên bản điền sẵn.',step2Sub='Thêm ảnh/video hoặc tệp log trong Gmail.',step3Sub='Xem lại rồi bấm Gửi trong Gmail.',composeRequested='Đã yêu cầu mở Gmail ở tab mới; thư chưa được gửi. Nếu chưa đăng nhập, hãy đăng nhập Gmail của bạn.',demoSub='Demo HTML v8 · Soạn thư Gmail, không tự gửi',previewNote='Bản xem trước. Thư chỉ được gửi khi bạn bấm Gửi trong Gmail.',aboutNote='Phản hồi được soạn trong Gmail của bạn. Keepit không tự gửi thư.'),
'en':dict(openMail='Send via Gmail',step1='Open Gmail',step1Sub='Message and version filled in.',step2Sub='Add images, videos or a log file in Gmail.',step3Sub='Review it, then press Send in Gmail.',composeRequested='Requested Gmail in a new tab; nothing has been sent. Sign in to your own Gmail account if needed.',demoSub='HTML demo v8 · Gmail compose, no automatic sending',previewNote='Preview only. The message is sent only when you press Send in Gmail.',aboutNote='Feedback is composed in your own Gmail account. Keepit does not send it automatically.'),
'ko':dict(openMail='Gmail로 보내기',step1='Gmail 열기',step1Sub='내용과 버전이 자동 입력됩니다.',step2Sub='Gmail에서 이미지, 동영상, 로그 파일을 첨부하세요.',step3Sub='내용을 확인하고 Gmail에서 보내기를 누르세요.',composeRequested='새 탭에서 Gmail 열기를 요청했습니다. 아직 전송되지 않았습니다. 필요한 경우 본인의 Gmail 계정으로 로그인하세요.',demoSub='HTML 데모 v8 · Gmail 작성, 자동 전송 안 함',previewNote='미리 보기입니다. Gmail에서 직접 보내기를 눌러야 전송됩니다.',aboutNote='본인의 Gmail 계정에서 의견을 작성합니다. Keepit은 자동으로 전송하지 않습니다.')}
old='id="sendEmail" href="mailto:huuson889@gmail.com"'
new='id="sendEmail" href="https://mail.google.com/mail/?view=cm&amp;fs=1&amp;to=huuson889%40gmail.com" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"'
assert old in s;s=s.replace(old,new,1)
s=s.replace('<span data-t="openMail">Gửi qua email</span>', '<span data-t="openMail">Gửi qua Gmail</span>',1)
s=s.replace("$('#sendEmail').href=buildEmail().mailto;", "$('#sendEmail').href=buildEmail().gmail;",1)
old="return {subject,body,text,mailto:'mailto:'+RECIPIENT+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)}"
new="const gmail=new URL('https://mail.google.com/mail/');gmail.searchParams.set('view','cm');gmail.searchParams.set('fs','1');gmail.searchParams.set('to',RECIPIENT);gmail.searchParams.set('su',subject);gmail.searchParams.set('body',body);return {subject,body,text,gmail:gmail.href}"
assert old in s;s=s.replace(old,new,1)
pos=s.index('const $=s=>');s=s[:pos]+'\n'.join('Object.assign(TEXT.'+l+','+json.dumps(v,ensure_ascii=False)+');' for l,v in labels.items())+'\n'+s[pos:]
s=re.sub(r'(<p class="quiet" data-t="previewNote">)[\s\S]*?(</p>)',lambda m:m[1]+labels['vi']['previewNote']+m[2],s,count=1)
assert 'mailto:' not in s and '.mailto' not in s
Path('/home/user/Keepit-Feedback-demo-v8.html').write_text(s)
for i,code in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>',s)):Path(f'/home/user/qa-keepit-694/feedback-v8-script-{i}.js').write_text(code)
