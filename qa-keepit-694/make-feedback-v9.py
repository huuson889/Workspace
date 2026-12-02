from pathlib import Path
import re,json
root=Path('/home/user');src=(root/'Keepit-Feedback-demo-v8.html').read_text();s=src.replace('v8','v9')
updates={
'vi':{'copy':'Sao chép có định dạng','copied':'Đã sao chép có định dạng. Trong nội dung thư Gmail, chọn tất cả rồi dán để thay thế. Tắt chế độ văn bản thuần nếu mất định dạng.','copiedPlain':'Chỉ sao chép được văn bản thuần trên trình duyệt này. Dán vào nội dung thư Gmail để thay thế bản cũ.','manual':'Không thể sao chép tự động. Hãy chọn và sao chép văn bản thuần trong ô bên dưới, rồi dán thay nội dung thư Gmail.','previewNote':'Gmail mở sẵn bằng văn bản thuần. Muốn giữ chữ đậm, dùng Sao chép có định dạng rồi dán thay nội dung thư.'},
'en':{'copy':'Copy with formatting','copied':'Copied with formatting. Select all within the Gmail message body and paste to replace it. Turn off plain text mode if formatting is lost.','copiedPlain':'Only plain text could be copied in this browser. Paste into the Gmail message body to replace the old content.','manual':'Automatic copying is unavailable. Select and copy the plain text below, then paste to replace the Gmail message body.','previewNote':'Gmail opens with plain text. For bold headings, use Copy with formatting and paste to replace the message body.'},
'ko':{'copy':'서식 포함 복사','copied':'서식과 함께 복사했습니다. Gmail 본문 안에서 전체 선택 후 붙여 넣어 교체하세요. 서식이 사라지면 일반 텍스트 모드를 끄세요.','copiedPlain':'이 브라우저에서는 일반 텍스트만 복사되었습니다. Gmail 본문에 붙여 넣어 기존 내용을 교체하세요.','manual':'자동 복사를 사용할 수 없습니다. 아래 일반 텍스트를 선택하여 복사한 후 Gmail 본문을 교체하세요.','previewNote':'Gmail에는 일반 텍스트가 입력됩니다. 굵은 제목을 유지하려면 서식 포함 복사 후 본문을 교체하여 붙여 넣으세요.'}}
# Update effective values in existing declarations, not an appended override block.
for lang,values in updates.items():
    for key,value in values.items():
        # Baseline keys are single-quoted in the original TEXT object.
        start=s.index('const TEXT=');end=s.index('const FEATURE_IDS=')
        marker={'vi':'vi:{','en':'en:{','ko':'ko:{'}[lang]
        a=s.index(marker,start)+len(marker);b=s.index('},'+('en' if lang=='vi' else 'ko')+':{',a) if lang!='ko' else s.index('}};',a)
        part=s[a:b]
        pattern=re.escape(key)+r":'[^']*'"
        if re.search(pattern,part):part=re.sub(pattern,key+':'+json.dumps(value,ensure_ascii=False),part)
        else:part+=','+key+':'+json.dumps(value,ensure_ascii=False)
        s=s[:a]+part+s[b:]
    # Later Gmail-specific previewNote is the effective one.
    pattern=r'(Object.assign\(TEXT\.'+lang+r',\{[^\n]*"openMail": "(?:Gửi qua Gmail|Send via Gmail|Gmail로 보내기)"[^\n]*"previewNote": )"[^"]*"'
    s,n=re.subn(pattern,lambda m:m[1]+json.dumps(values['previewNote'],ensure_ascii=False),s);assert n==1
s=s.replace('>Sao chép nội dung</button>','>Sao chép có định dạng</button>')
s=s.replace('<pre id="previewText"></pre>','<pre id="previewText"></pre><p class="inline-status" id="copyStatus" role="status" hidden></p>')
insert='''function escapeHTML(value){return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
function buildRichBody(){const esc=escapeHTML;const sections=currentDetails().filter(x=>x.value).map((x,i)=>'<div style="margin:18px 0"><strong>'+esc((i+1)+'. '+x.label.toLocaleUpperCase(lang))+'</strong><div style="margin:6px 0 0 18px">'+esc(x.value).replace(/\\n/g,'<br>')+'</div></div>');const evidence=[];for(const [id,key]of [['imageLink','imageShort'],['videoLink','videoShort']]){const value=$('#'+id).value.trim();if(value&&validShareLink(value))evidence.push('<div>'+esc(t(key))+': <a href="'+esc(value)+'">'+esc(value)+'</a></div>')}if(evidence.length)sections.push('<div style="margin:18px 0"><strong>'+esc(t('evidenceTitle').toLocaleUpperCase(lang))+'</strong><div style="margin:6px 0 0 18px">'+evidence.join('')+'</div></div>');return '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6"><strong>KEEPIT</strong><br>'+esc(t('versionLabel'))+': '+esc(VERSION)+'<br>'+esc(t('type'))+': '+esc(t($('#kind').value))+sections.join('')+'</div>'}
'''
s=s.replace('function openPreview(manual=false){',insert+"function openPreview(manual=false){$('#copyStatus').hidden=true;")
s=s.replace("$('#manualCopy').value=data.text;","$('#manualCopy').value=data.body;")
a=s.index('async function copyContent()');b=s.index("\n$('#startFeedback')",a)
s=s[:a]+'''function copyStatus(key){const message=t(key);status(message);$('#copyStatus').textContent=message;$('#copyStatus').hidden=false}
async function copyContent(){if(!validate())return;const data=buildEmail();try{if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('rich clipboard');await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([buildRichBody()],{type:'text/html'}),'text/plain':new Blob([data.body],{type:'text/plain'})})]);copyStatus('copied');return}catch{}try{if(!navigator.clipboard?.writeText)throw Error('plain clipboard');await navigator.clipboard.writeText(data.body);copyStatus('copiedPlain')}catch{if(!$('#previewOverlay').open)openPreview(true);else{$('#previewText').hidden=true;$('#manualCopy').hidden=false;$('#manualCopy').value=data.body;$('#manualCopy').focus();$('#manualCopy').select()}copyStatus('manual')}}
'''+s[b:]
(root/'Keepit-Feedback-demo-v9.html').write_text(s)
for i,code in enumerate(re.findall(r'<script[^>]*>([\s\S]*?)</script>',s)):(root/f'qa-keepit-694/feedback-v9-script-{i}.js').write_text(code)
print('Built v9')
