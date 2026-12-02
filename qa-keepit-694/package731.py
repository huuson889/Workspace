from pathlib import Path
import zipfile,json,copy,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');a=Path('/home/user/Workspace/Keepit-Admin');q=Path('/home/user/qa-keepit-694');folder=r.parent/'Keepit-OCR-Zip'
old=folder/'Keepit - Optimize Test-v3.5.730.zip';new=folder/'Keepit - Optimize Test-v3.5.731.zip'
admin=Path('/home/user/Keepit-Admin-Web-v0.2.9.zip');backend=Path('/home/user/Keepit-Backend-Security-005.zip')
assert old.exists() and all(not p.exists()for p in[new,admin,backend])
suites={}
for name,count in [('cost',27),('account',26),('enforcement-controller',25),('auto-scheduler',142),('enforcement-ui',53),('profile-ui',240),('split-auth',111),('split-auth-mobile',111),('enforcement-edge',16),('enforcement-sql',28),('security005',27)]:
 x=json.loads((q/(name+'-results.json')).read_text());assert x['version']=='3.5.731'and x['pass']==count and x['fail']==0 and not x.get('errors'),(name,x.get('version'),x['pass'],x['fail']);suites[name]={'pass':count,'fail':0,'errors':x.get('errors',[])}
assert sum(v['pass']for v in suites.values())==806
b=json.loads((a/'tests/browser-validation.json').read_text());assert b['artifact']=='Keepit Admin web 0.2.9'and b['pass']==605 and b['fail']==0 and not b['errors']
u=json.loads((a/'tests/frontend-unit-validation.json').read_text());assert u['pass']==51 and u['fail']==0
v=json.loads((a/'tests/validation.json').read_text());assert v['pass']==77 and v['fail']==0
src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};js=[p for n,p in src.items()if n.startswith('js/')and p.suffix in['.js','.mjs']]
for p in js:subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
assert len(js)==117
admin_syntax=[p for directory in['web','scripts','tests']for p in(a/directory).rglob('*')if p.suffix in['.js','.mjs']]
for p in admin_syntax:subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
expected={'manifest.json','PROJECT.md','README.md','docs/changelog/v3.5.md','docs/modules/dashboard.md','docs/modules/background.md','docs/drive-sync.md','docs/supabase/USAGE_ENFORCEMENT.md','docs/supabase/usage-service.ts','js/background/usage-limits.js','js/background/drive-auto-sync.js','js/background/auth.js','js/core/languages.js','js/dashboard/drive-sync.js','js/dashboard/dashboard.js','js/shared/profile-menu.js'}
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None;names=donor.namelist();assert set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));assert set(changed)==expected,changed
 m=json.loads(donor.read('manifest.json'));m['version']='3.5.731';assert m==json.loads(src['manifest.json'].read_text())
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 assert all('.git'not in Path(n).parts and not n.endswith(('.pem','.log','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 with zipfile.ZipFile(new,'x',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
site={p.name:p.read_bytes()for p in(a/'site').iterdir()if p.is_file()}
assert set(site)=={'index.html','app-0.2.9.js','styles-0.2.9.css','_headers','DEPLOY.txt','THIRD-PARTY-NOTICES.txt'}
assert json.loads((a/'package.json').read_text())['version']=='0.2.9'
assert b'app-0.2.9.js'in site['index.html'] and b'styles-0.2.9.css'in site['index.html']
assert b'Admin 0.2.8'not in site['app-0.2.9.js'] and b'keepit-admin-web-0.2.9'in site['app-0.2.9.js']
assert 'set_manual_plan'in site['app-0.2.9.js'].decode() and b'sb_secret_'not in site['DEPLOY.txt']
with zipfile.ZipFile(admin,'x',compression=zipfile.ZIP_DEFLATED)as z:
 for n,data in site.items():z.writestr(n,data)
with zipfile.ZipFile(admin)as z:
 assert z.testzip()is None and set(z.namelist())==set(site)
 for n,data in site.items():assert z.read(n)==data
server={'005_manual_plan_security.sql':(a/'migrations/005_manual_plan_security.sql').read_bytes(),'keepit-usage/index.ts':(r/'docs/supabase/usage-service.ts').read_bytes(),'README.md':(q/'security005-README.md').read_bytes()}
assert b'create or replace function public.keepit_admin_v1_grant'in server['005_manual_plan_security.sql']
assert b'usage_rate_limit'in server['keepit-usage/index.ts']and b'ACTIVATE'not in '\n'.join(server).encode()
with zipfile.ZipFile(backend,'x',compression=zipfile.ZIP_DEFLATED)as z:
 for n,data in server.items():z.writestr(n,data)
with zipfile.ZipFile(backend)as z:
 assert z.testzip()is None and set(z.namelist())==set(server)
 for n,data in server.items():assert z.read(n)==data
artifact=lambda p:{'path':str(p),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
report={'version':'3.5.731','previous':'3.5.730','admin':'0.2.9','migration':'005_manual_plan_security.sql','date':'2026-11-26','changed':changed,'entries':len(names),'CRC_manifest_fullbytes':'PASS','tests':suites,'total_pass':806,'admin_tests':{'database':77,'unit':51,'browser':605,'total':733,'fail':0,'errors':[]},'combined_pass':1539,'fail':0,'syntax_files':len(js),'admin_syntax_files':len(admin_syntax),'runtime_scope':'Server-verified snapshot restricts actual Auto/originals config before badge; Free OFF/locked, Pro data-only/originals OFF, upgrade no old ON restore. Local PLAN_CHANGED notification to reread cache, no server Realtime. Manual replacement/Free, old RPC and stale replay/revoke guarded; paid/trial/claimed gifts preserved. Online account rate60/min+12held; Edge/body/state/timeouts and auth labels. No manifest ID/permissions, layout/CSS or Drive protocol changes.','hosted_status':'PREPARED ONLY: user must apply005 once, deploy keepit-usage, upload Admin009 and update extension731. No agent hosted SQL/deploy/account changes, no new secrets, no004 rerun/activation/bootstrap.','native_acceptance':'No unpacked1512/390lightdark+4x screenshots, hostedJWT/gateway/provider/multiple DB-session race or immediate revoked-token proof. HTTP/mock Auth/SQLWASM is not hosted or native proof. Local OCR/PDF/direct user Drive is not DRM.','artifacts':{'extension':artifact(new),'admin':artifact(admin),'backend':artifact(backend)}}
(q/'release-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');(a/'tests/release-validation.json').write_text(json.dumps({'version':'0.2.9','tests':report['admin_tests'],'syntax_files':len(admin_syntax),'CRC_fullbytes':'PASS','artifact':artifact(admin),'backend':artifact(backend),'hosted_status':report['hosted_status'],'scope':'Static-only Admin ZIP, no SQL/fixtures/source maps/credentials; backend005 separate.'},ensure_ascii=False,indent=2)+'\n')
# Remove only previous assistant-created release artifacts, and only after all three validate.
old.unlink()
for p in[Path('/home/user/Keepit-Admin-Web-v0.2.8.zip'),Path('/home/user/Keepit-Backend-Enforcement-004.zip')]:
 if p.exists():p.unlink()
assert list(folder.glob('*.zip'))==[new]
print(json.dumps(report,ensure_ascii=False,indent=2))
