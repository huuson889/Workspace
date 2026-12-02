from pathlib import Path
import re
s=Path('/home/user/Keepit-Feedback-demo-v3.html').read_text()
s=s.replace('Demo v3','Demo v4').replace('demo v3','demo v4').replace('Demo HTML v3','Demo HTML v4').replace('HTML 데모 v3','HTML 데모 v4')
a=s.index('<div class="attachment">');b=s.index('<button class="back"',a);s=s[:a]+s[b:]
guides={'vi':'Sau khi mở email, bạn có thể đính kèm ảnh/video rồi bấm Gửi. Không đính kèm tệp trực tiếp trong Keepit.','en':'After opening your email app, attach images or videos there, then press Send. Files cannot be attached directly in Keepit.','ko':'이메일 앱을 연 후 앱에서 이미지나 동영상을 첨부하고 보내기를 누르세요. Keepit에서는 파일을 직접 첨부할 수 없습니다.'}
notes={'vi':'Nếu ứng dụng email không mở, chọn Sao chép nội dung và gửi thủ công. Không gửi mật khẩu, mã OTP hoặc khóa bí mật.','en':'If your email app does not open, choose Copy content and send it manually. Never send passwords, OTPs or secret keys.','ko':'이메일 앱이 열리지 않으면 내용 복사를 선택하여 직접 보내세요. 비밀번호, 인증 코드 또는 비밀 키를 보내지 마세요.'}
links={'vi':'Với video lớn, dán đường dẫn chia sẻ và kiểm tra quyền xem.','en':'For large videos, paste a share link and check viewing permissions.','ko':'큰 동영상은 공유 링크를 붙여 넣고 열람 권한을 확인하세요.'}
s=s.replace('<p class="privacy" data-t="sendNote">','<p class="privacy" data-t="attachGuide">'+guides['vi']+'</p><p class="privacy" data-t="sendNote">',1)
for key,values in [('sendNote',notes),('linkHelp',links)]:
 matches=list(re.finditer(r"\b"+key+r":'[^']*'",s));assert len(matches)==3
 for m,lang in reversed(list(zip(matches,['vi','en','ko']))):s=s[:m.start()]+key+":'"+values[lang]+"'"+s[m.end():]
for lang,text in guides.items():
 idx=s.index(lang+':{')+len(lang+':{');s=s[:idx]+"attachGuide:'"+text+"',"+s[idx:]
for key in ['attachment','attachmentSub','metaNote']:
 s,n=re.subn(r"\b"+key+r":'[^']*',",'',s);assert n==3
s=s.replace('.feedback-popup .btn:not(.primary),.feedback-popup .attachment,.feedback-popup .meta span{','.feedback-popup .btn:not(.primary){')
# Match complete standalone selectors only; preserve all popup/material/sheet rules.
for selector in ['.attachment','.attachment svg','.attachment b','.meta','.meta span','.feedback-popup .meta']:
 pattern=r'(?<![\w,. -])'+re.escape(selector)+r'\{[^}]*\}'
 s=re.sub(pattern,'',s)
s=re.sub(r'(<p class="privacy" data-t="sendNote">)[\s\S]*?(</p>)',lambda m:m[1]+notes['vi']+m[2],s,count=1)
s=re.sub(r'(<small data-t="linkHelp">)[\s\S]*?(</small>)',lambda m:m[1]+links['vi']+m[2],s,count=1)
assert 'class="attachment"' not in s and 'class="meta"' not in s
assert '.keepit-dialog.is-sheet{' in s and '.feedback-popup .btn:not(.primary){background:var(--kp-tile);border-color:var(--kp-line)}' in s
Path('/home/user/Keepit-Feedback-demo-v4.html').write_text(s)
for i,code in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>',s)):Path(f'/home/user/qa-keepit-694/feedback-v4-script-{i}.js').write_text(code)
