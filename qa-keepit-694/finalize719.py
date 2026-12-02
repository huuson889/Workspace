from pathlib import Path
import json,re
r=Path('/home/user/Workspace/Keepit-OCR');qa=Path('/home/user/qa-keepit-694');names=['connection','connection-mobile','connection-edge','connection-sql','connection-integration','auth','refresh','auth-mobile','auth-log','login-defaults','auth-ui','account-entry'];tests={}
for n in names:
 x=json.loads((qa/(n+'-results.json')).read_text());assert x['version']=='3.5.719' and x['fail']==0 and not x.get('errors'),(n,x);tests[n]=x['pass']
assert sum(tests.values())==798
p=r/'PROJECT.md';s=p.read_text();s=s.replace('- QA719 xem mục5 và deployment guide: WebCrypto thực, PostgreSQL WASM migration/ACL/RPC/CAS và HTTP auth/IDB với Google mock.','- QA719 **798PASS/0FAIL/errors[]** (12suites): WebCrypto thực, PostgreSQL WASM migration/ACL/RPC/CAS và HTTP auth/IDB với Google mock.',1)
header='## 5. Nhật ký\n';assert s.count(header)==1
entry='''
**2026-11-26 | v3.5.719 | Arena:**

- Tóm tắt: user chốt grant Drive lâu dài ở Supabase. Thêm encrypted vault AES-256-GCM/AAD owner+Google sub, RLS/table/RPC service-only, UUID CAS/tombstone, verify same-project Auth + Google sub/Drive email/appData; store/access không trả refresh. Đăng nhập thường select_account, ưu tiên server grant hợp lệ, migrate token707 nếu server thiếu, chỉ428 grant_required retry consent tối đa một lần cùng account. Mạng/config/404/429/5xx không ép consent; timer/status không OAuth. Logout giữ server grant; disconnect clear local/Auto trước network rồi server tombstone+revoke, báo revoke/network failure đúng; không xóa learning data. **Staged: CLOUD_DRIVE_CONNECTION=false, chưa deploy; cần user chạy SQL/Edge/secrets rồi bật cờ+bump bản tiếp.**
- File: js/background/auth.js; docs/supabase/{drive-connection.sql,drive-connection.ts,DRIVE_CONNECTION.md,DRIVE_REFRESH.md,SUPABASE_SYNC.md}; manifest.json719; README.md; docs/{INDEX.md,drive-sync.md,google-auth-test.md,modules/background.md}; PROJECT snapshot/open/architecture/history30; archive689 nguyên văn.
- Kiểm tra: **798PASS/0FAIL/errors[]** = enabled desktop80+Android-tab mock80+Edge/WebCrypto67+PostgreSQL WASM migration/ACL/CAS28+Edge↔SQL/WebCrypto integration27+staged auth68+refresh82+mobile38+safeLog48+loginDefaults149+authUI65+accountEntry66. Node syntax auth + hai Edge entries PASS. Exact migration/RPC execute trên PGlite, không chỉ grep SQL; native/platform/Google vẫn mock. Chưa hosted Supabase/PostgREST/Deno/Google/native unpacked/Edge phone/ảnh1512/390+4×, worker lifetime/rate/rotation thực. Không cloud/Git/push/reset. Giữ718 user xác nhận và714defaults/717pointer; manifest chỉ version; ZIP fullCRC/fullbytes/vendor giữ nguyên.
'''
s=s.replace(header,header+entry,1)
entries=list(re.finditer(r'^\*\*20\d\d-\d\d-\d\d \| v[\d.]+ \|.*$',s,re.M));assert len(entries)==31
start=entries[-1].start();old=s[start:];assert '| v3.5.689 |'in old[:100];a=r/'docs/changelog/v3.5.md';a.write_text(a.read_text()+old);s=s[:start];p.write_text(s)
assert len(re.findall(r'^\*\*20.*v3.5.',s,re.M))==30
print('QA798, PROJECT30 history, archive689 verbatim updated')
