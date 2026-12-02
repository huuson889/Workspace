from pathlib import Path
import zipfile,copy,json,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.719.zip';new=folder/'Keepit - Optimize Test-v3.5.720.zip';qa=Path('/home/user/qa-keepit-694');src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};tests={}
for n in ['connection','connection-mobile','connection-edge','connection-sql','connection-integration','login-defaults','auth-ui','account-entry']:
 x=json.loads((qa/(n+'-results.json')).read_text());assert x['version']=='3.5.720'and x['fail']==0 and not x.get('errors'),n;tests[n]=x['pass']
assert sum(tests.values())==562 and len(src)==239
subprocess.run(['node','--check',str(src['js/background/auth.js'])],check=True)
for n in ['docs/supabase/drive-connection.ts','docs/supabase/drive-token-refresh.ts']:subprocess.run(['node','--check'],input=src[n].read_bytes(),check=True)
assert 'const CLOUD_DRIVE_CONNECTION = true;' in src['js/background/auth.js'].read_text()
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None
 names=donor.namelist();assert len(names)==460 and set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));expected={'js/background/auth.js','manifest.json','PROJECT.md','README.md','docs/INDEX.md','docs/drive-sync.md','docs/google-auth-test.md','docs/modules/background.md','docs/supabase/DRIVE_REFRESH.md','docs/supabase/SUPABASE_SYNC.md','docs/changelog/v3.5.md','docs/supabase/DRIVE_CONNECTION.md'};assert set(changed)==expected,changed
 for n in ['docs/supabase/drive-connection.ts','docs/supabase/drive-connection.sql']:assert src[n].read_bytes()==donor.read(n)
 a=donor.read('js/background/auth.js').decode().replace('// Enable ONLY after deploying docs/supabase/DRIVE_CONNECTION.md on this project.','// Admin confirmed SQL, Edge deployment and Secrets; see docs/supabase/DRIVE_CONNECTION.md.').replace('const CLOUD_DRIVE_CONNECTION = false;','const CLOUD_DRIVE_CONNECTION = true;');assert a==src['js/background/auth.js'].read_text()
 previous=donor.read('PROJECT.md').decode();entry=previous[previous.index('**2026-11-26 | v3.5.690 |'):];assert src['docs/changelog/v3.5.md'].read_text().endswith(entry)
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 manifest=json.loads(donor.read('manifest.json'));manifest['version']='3.5.720';assert manifest==json.loads(src['manifest.json'].read_text())
 assert not any('.git'in Path(n).parts or n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
  assert json.loads(dest.read('manifest.json'))['version']=='3.5.720'
 validation={'version':'3.5.720','changed':changed,'zip_entries':460,'source_files':239,'vendor_preserved':221,'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest(),'CRC_manifest_fullbytes':'PASS','manifest_version_only':True,'history_entries':30,'archive690_verbatim':True,'runtime_activation_only':True,'backend_SQL_Edge_unchanged':True,'cloud_drive_connection_enabled':True,'backend_deployment_evidence':'User reported SQL, secrets and Edge deployment complete; screenshot43 shows legacy JWT OFF. Not independently authenticated/validated hosted Supabase/Google by agent.','tests':tests,'total_pass':562,'total_fail':0,'syntax':'auth.js + both Edge entries PASS','native_acceptance':'NOT RUN: native unpacked/Google OAuth/Edge phone/4x screenshots. Auth source true served unchanged. Enabled desktop/Android-tab and real-IDB Dashboard tests; synthetic Google/HTTP transport. Exact SQL/ACL/RLS/RPC/CAS in PostgreSQL WASM with real AES-GCM integration; not hosted.','cloud_operations':'No authenticated cloud operations or real credentials entered by agent; setup performed by user. QA external HTTPS not explicitly mocked is now blocked.'}
 (qa/'release-validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n');print(json.dumps(validation,ensure_ascii=False,indent=2))
old.unlink();assert list(folder.glob('*.zip'))==[new];print('Latest ZIP720 only after full validation.')
