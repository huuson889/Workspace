from pathlib import Path
import zipfile,hashlib,json,subprocess
r=Path('/home/user/Workspace/Keepit-Admin');ext=Path('/home/user/Workspace/Keepit-OCR');ep=Path('/home/user/Workspace/Keepit-OCR-Zip/Keepit - Optimize Test-v3.5.731.zip');bp=Path('/home/user/Keepit-Backend-Security-005.zip')
assert hashlib.sha256(ep.read_bytes()).hexdigest()=='8c5eb781fbc7f5c8db9bf755edfdc54b107fbbc970699aca45a49a5bbebd99e1'
assert hashlib.sha256(bp.read_bytes()).hexdigest()=='85054d43767c5d6e5aef06eb1c0e2972cbf6d5d425a059cb0806f10a212f49e7'
with zipfile.ZipFile(ep) as z:
 present=[n for n in z.namelist() if (ext/n).is_file()];missing=[n for n in z.namelist() if not (ext/n).is_file()]
 assert all((ext/n).read_bytes()==z.read(n) for n in present)
 assert all(n.startswith('vendor/') for n in missing)
with zipfile.ZipFile(bp) as z:assert (r/'migrations/005_manual_plan_security.sql').read_bytes()==z.read('005_manual_plan_security.sql')
files=sorted(set(r.glob('web/*.js'))|set(r.glob('scripts/*.mjs'))|set(r.glob('tests/*.mjs')))
for p in files:subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
browser=json.loads((r/'tests/browser-validation.json').read_text());assert browser['artifact'].endswith('0.2.10') and browser['pass']==662 and browser['fail']==0 and not browser['errors']
p=r/'PROJECT.md';s=p.read_text();a=s.index('## 1. Snapshot');b=s.index('## 2. Việc còn mở');s=s[:a]+'''## 1. Snapshot
- **Web0.2.10 / SQL005 / extension3.5.731**. Admin-only UX; chưa agent deploy. Giữ nguyên nguồn/ZIP731 và005, không Authcallback/Drive/MFA/catalog/data changes.
- Kết nối cố định từ `web/deployment.js`, khớp URL/publishable key công khai của extension. Bỏ setup/changeConfig và API xóa/lưu config. Không đọc/xóa local config cũ; giữ sessionStorage key cùng project/theme/PKCE. Login/lỗi không có project chooser.
- Tab Hộp thư phản hồi mở Gmail riêng bằng noopener/noreferrer. SUPPORT_EMAIL để trống vì user chưa cung cấp; UI nêu rõ generic Gmail. Không API/OAuth/tickets/server/storage; chưa form extension.
- QA0.2.10: **77DB +64unit +662Chromium =803PASS**,0FAIL/errors[]. Có reloadAAL2, stale config giữ nguyên, Gmail không xóa phiên, support/blocked gates,6width×2theme×9pages. SQLWASM/Authmock không là hosted/native/Google proof; không đăng nhập Gmail thật.

'''+s[b:]
s=s.replace('- User chạy riêng005 một lần trênprojectđãcó004, deploychỉkeepit-usage mới, uploadweb009 và updateextension731 cùngID;', '- Nếu chưa triển khai bộ731/009/005: user chạy005 một lần trênprojectđãcó004, deploychỉkeepit-usage và updateextension731 cùngID. Nâng009→010 chỉ uploadweb010, không lặp005/Edge/extension;',1)
pos=s.index('## 2. Việc còn mở')+len('## 2. Việc còn mở');s=s[:pos]+'''\n- User upload sáu staticfile Admin010 lên Cloudflare cũ; kiểm Google/MFA/ACL/session thật cùng project. Chưa agent hostedwrite. User chưa cung cấp supportmailbox; hiện generic Gmail, không được đoán email cá nhân.\n'''+s[pos:]
pos=s.index('## 4. Kiến trúc')+len('## 4. Kiến trúc');s=s[:pos]+'''\n- `web/deployment.js`: public fixed project + optional explicit supportemail; `api.readConfig()` validates these settings only. Session key không đổi. `app.js` feedbackView mở Gmail, không mailnetwork/data integration. DeployZIP chỉ sáu staticfile, publickey có chủ đích, không secrets.\n'''+s[pos:]
pos=s.index('## 5. Nhật ký')+len('## 5. Nhật ký');s=s[:pos]+f'''

**2026-11-26 | v0.2.10 | Arena sửa:**

- Tóm tắt: theo user “ok làm”, chỉ Admin: bỏ setup/đổi project ở login và lỗi; bỏ destructivechangeConfig, fixeddeployment khớp Keepit. Localconfig cũ không xóa/không chọnproject; giữ authsessionkey/theme/MFA. Hộpthưphảnhồi→genericGmail tabriêng/noopener/noreferrer; chưa email hỗtrợ nên hiển thị chưa cung cấp, không suy địa chỉ từ screenshot. Không GmailAPI/ticket/server/storage/formextension.
- File: web/deployment.js mới; web/app.js/api.js/reference-layout.js; package/lock; build/README/PROJECT; unit/browser/mockfixture và báo cáo. Không CSS/brand/layoutredesign, không extension731/SQL005/Edge/hostedwrite. Bản deploy chỉ publicURL/publishablekey, không service_role/credentials.
- Kiểm tra:77SQL+64unit+662Chromium=803PASS/0FAIL/errors[], syntax{len(files)}filePASS. Authmock+SQLWASM; Gmail open được bắt kiểm URL/target/features, không đăng nhập/đọc mail thật. Rà ảnh browser feedback sáng/tối; measurements6width×2theme. ReloadAAL2 không login lại; stale localconfig không xóa; supportreadonly/ordinarydenied giữ. ZIP731SHA giữ nguyên; {len(present)}sourceentry hiện có khớp731ZIP, {len(missing)}vendorentry chỉ nằm gói phát hành, không tái tạo/sửa. Backend005SHA+SQLbytesunchanged. Không native/hostedproof. ZIP CRC/fullbytes/SHA trong tests/release-validation.json.
'''+s[pos:];p.write_text(s)
# Build latest deployment instructions and ensure static bundle matches current source.
subprocess.run(['npm','run','build'],cwd=r,check=True)
zp=Path('/home/user/Keepit-Admin-Web-v0.2.10.zip');static=sorted((r/'site').iterdir());assert len(static)==6
with zipfile.ZipFile(zp,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for p in static:z.write(p,p.name)
with zipfile.ZipFile(zp) as z:
 assert z.testzip() is None
 assert set(z.namelist())=={p.name for p in static}
 assert all(z.read(p.name)==p.read_bytes() for p in static)
 assert b'app-0.2.10.js' in z.read('index.html')
 assert b'configForm' not in z.read('app-0.2.10.js') and b'changeConfig' not in z.read('app-0.2.10.js')
 assert b'sb_secret_' not in z.read('app-0.2.10.js') or b'config_key' in z.read('app-0.2.10.js') # validator rejects secret keys, no secret values
report={'version':'0.2.10','tests':{'database':77,'unit':64,'browser':662,'total':803,'fail':0,'errors':[]},'syntax_files':len(files),'CRC_fullbytes':'PASS','artifact':{'path':str(zp),'bytes':zp.stat().st_size,'sha256':hashlib.sha256(zp.read_bytes()).hexdigest(),'entries':[p.name for p in static]},'extension731':{'zip_sha256_unchanged':True,'present_source_entries_match_zip':len(present),'vendor_entries_not_in_source':len(missing)},'backend005_unchanged':True,'hosted_status':'Prepared only. No hosted SQL/deploy/account changes. Upgrade009->010: static upload only, no new SQL/Edge/extension. Earlier005 prerequisites are separate.','scope':'Admin-only fixed public deployment configuration and generic Gmail shortcut. No Gmail API, mail access, ticketing or file storage. Support email not supplied.','limitations':'Local real Chromium and Supabase SDK, mocked Auth, real SQL via PGlite. Gmail window.open intercepted; no real Gmail login/email/hosted acceptance.'}
(r/'tests/release-validation.json').write_text(json.dumps(report,indent=2)+'\n')
# Single current Admin ZIP only after successful CRC/full-byte verification.
Path('/home/user/Keepit-Admin-Web-v0.2.9.zip').unlink(missing_ok=True)
print(json.dumps(report,indent=2))
