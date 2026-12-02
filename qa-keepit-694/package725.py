from pathlib import Path
import zipfile,json,hashlib,copy,subprocess,re
r=Path('/home/user/Workspace/Keepit-OCR');q=Path('/home/user/qa-keepit-694');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.724.zip';new=folder/'Keepit - Optimize Test-v3.5.725.zip';src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};tests={}
for n in ['account','account-sql','account-ui','split-auth','split-auth-mobile']:
 x=json.loads((q/(n+'-results.json')).read_text());assert x['version']=='3.5.725' and x['fail']==0 and not x.get('errors'),n;tests[n]=x['pass']
assert sum(tests.values())==288
for name,p in src.items():
 if name.endswith('.js'):subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
expected={'manifest.json','PROJECT.md','README.md','pages/dashboard.html','docs/INDEX.md','docs/modules/dashboard.md','docs/modules/background.md','docs/changelog/v3.5.md','css/shared/profile-menu.css','css/dashboard/settings.css','js/core/languages.js','js/shared/profile-menu.js','js/dashboard/dashboard.js','js/background/usage-limits.js','js/background/background.js','js/background/auth.js'}
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None
 names=donor.namelist();assert set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));assert set(changed)==expected,changed
 manifest=json.loads(donor.read('manifest.json'));manifest['version']='3.5.725';assert manifest==json.loads(src['manifest.json'].read_text())
 assert all('.git'not in Path(n).parts and not n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 assert re.findall(r'@media[^\{]+',donor.read('css/dashboard/settings.css').decode())==re.findall(r'@media[^\{]+',src['css/dashboard/settings.css'].read_text())
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
  assert json.loads(dest.read('manifest.json'))['version']=='3.5.725'
validation={'version':'3.5.725','changed':changed,'zip_entries':len(names),'source_files':len(src),'vendor_preserved':len(names)-len(src),'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest(),'CRC_manifest_fullbytes':'PASS','manifest_version_only':True,'all_source_JS_syntax':'PASS','history_entries':30,'no_new_media_breakpoints':True,'tests':tests,'total_pass':288,'total_fail':0,'errors':[],'native_acceptance':'NOT RUN: isolated browser cannot load unpacked extension. Chromium HTTP production Dashboard/Auth/IDB, synthetic session/RPC/Google/Drive. 1512/390 light-dark DOM/overflow, manual HTTP390 view, no native screenshots/4x. Hosted JWT/claim not exercised. Actual SQL001–003 provider contract exercised with isolated PostgreSQL WASM.','excluded_obsolete_suite':'auth691 old immediate-Drive expectation:1pass2fail, superseded by account-first722; current split-auth desktop/mobile111each PASS.','scope':'Account catalog/badges/explicit gift claim only. No sync gating/toggle changes, no server usage enforcement.','cloud_operations':'None. Existing SQL003 reused, no migration/secret/deployment/Git/push/reset/reinstall.'}
(q/'release-validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n');print(json.dumps(validation,ensure_ascii=False,indent=2));old.unlink();assert list(folder.glob('*.zip'))==[new]
