from pathlib import Path
import zipfile,copy,json,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.720.zip';new=folder/'Keepit - Optimize Test-v3.5.721.zip';qa=Path('/home/user/qa-keepit-694');src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};tests={}
for n in ['login-latency','connection','connection-mobile','connection-edge','connection-sql','connection-integration','login-defaults','auth-ui','account-entry']:
 x=json.loads((qa/(n+'-results.json')).read_text());assert x['version']=='3.5.721'and x['fail']==0 and not x.get('errors'),n;tests[n]=x['pass']
assert sum(tests.values())==587 and len(src)==239
subprocess.run(['node','--check',str(src['js/background/auth.js'])],check=True)
for n in ['docs/supabase/drive-connection.ts','docs/supabase/drive-token-refresh.ts']:subprocess.run(['node','--check'],input=src[n].read_bytes(),check=True)
assert 'const CLOUD_DRIVE_CONNECTION = true;' in src['js/background/auth.js'].read_text()
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None
 names=donor.namelist();assert len(names)==460 and set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));expected={'js/background/auth.js','manifest.json','PROJECT.md','README.md','docs/INDEX.md','docs/drive-sync.md','docs/google-auth-test.md','docs/modules/background.md','docs/supabase/SUPABASE_SYNC.md','docs/changelog/v3.5.md','docs/supabase/DRIVE_CONNECTION.md'};assert set(changed)==expected,changed
 for n in ['docs/supabase/drive-connection.ts','docs/supabase/drive-connection.sql','docs/supabase/drive-token-refresh.ts']:assert src[n].read_bytes()==donor.read(n)
 before=donor.read('js/background/auth.js').decode();after=src['js/background/auth.js'].read_text();assert (qa/'baseline/js/background/auth720.js').read_text()==before
 def omitted(s):
  for a,b in [('  async function completeLogin(', '  async function status()'),('  async function cloudDrive(session,','  async function logout()')]:
   start=s.index(a);end=s.index(b,start);s=s[:start]+s[end:]
  return s
 assert omitted(before)==omitted(after),'Runtime edits outside completeLogin/cloudDrive'
 previous=donor.read('PROJECT.md').decode();entry=previous[re.search(r'^\*\*.*\| v3.5.691 \|.*$',previous,re.M).start():];assert src['docs/changelog/v3.5.md'].read_text().endswith(entry)
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 manifest=json.loads(donor.read('manifest.json'));manifest['version']='3.5.721';assert manifest==json.loads(src['manifest.json'].read_text())
 assert not any('.git'in Path(n).parts or n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
  assert json.loads(dest.read('manifest.json'))['version']=='3.5.721'
 latency=json.loads((qa/'login-latency-results.json').read_text());assert latency['evidence'][0]['clientProbes']==['about','appData','about','appData'] and latency['evidence'][1]['clientProbes']==[]
 validation={'version':'3.5.721','changed':changed,'zip_entries':460,'source_files':239,'vendor_preserved':221,'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest(),'CRC_manifest_fullbytes':'PASS','manifest_version_only':True,'history_entries':30,'archive691_verbatim':True,'runtime_functions_changed':['completeLogin','cloudDrive'],'backend_SQL_Edge_unchanged':True,'cloud_drive_connection_enabled':True,'tests':tests,'total_pass':587,'total_fail':0,'syntax':'auth.js + both Edge entries PASS','performance_evidence':latency['evidence'],'native_acceptance':'NOT RUN: real Google/backend latency, native unpacked/Edge phone/4x screenshots. Request counts/order from exact720 ZIP baseline vs721 source, synthetic80ms per client probe, not real speed. Enabled desktop/Android, HTTP Dashboard real IDB, actual WebCrypto/PostgreSQL WASM with mocked Auth/Google/transport. Server subject/email/appData validation unchanged; local response/lifetime/atomic/generation fences retained.','cloud_operations':'No authenticated cloud operations or real credentials entered; no redeploy/secrets/SQL changes needed.'}
 (qa/'release-validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n');print(json.dumps(validation,ensure_ascii=False,indent=2))
old.unlink();assert list(folder.glob('*.zip'))==[new];print('Latest ZIP721 only after full validation.')
