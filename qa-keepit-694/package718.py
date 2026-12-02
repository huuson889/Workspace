from pathlib import Path
import zipfile,copy,json,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.717.zip';new=folder/'Keepit - Optimize Test-v3.5.718.zip';qa=Path('/home/user/qa-keepit-694');src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};tests={}
for n in ['account-entry','profile-ui','profile-router','login-defaults','auth-ui','avatar-entry','profile-auth']:
 x=json.loads((qa/(n+'-results.json')).read_text());assert x['version']=='3.5.718'and x['fail']==0 and not x.get('errors'),n;tests[n]=x['pass']
assert sum(tests.values())==1064 and len(src)==236
for n in ['js/dashboard/dashboard.js','js/background/background.js']:subprocess.run(['node','--check',str(src[n])],check=True)
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None
 names=donor.namelist();assert set(src)<=set(names)and len(names)==457
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));assert set(changed)=={'js/dashboard/dashboard.js','js/background/background.js','manifest.json','PROJECT.md','README.md','docs/INDEX.md','docs/modules/dashboard.md','docs/google-auth-test.md','docs/changelog/v3.5.md'},changed
 previous=donor.read('PROJECT.md').decode();entry=previous[previous.index('**2026-11-26 | v3.5.688 |'):];assert src['docs/changelog/v3.5.md'].read_text().endswith(entry)
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 manifest=json.loads(donor.read('manifest.json'));manifest['version']='3.5.718';assert manifest==json.loads(src['manifest.json'].read_text())
 assert not any('.git'in Path(n).parts or n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
  assert json.loads(dest.read('manifest.json'))['version']=='3.5.718'
 validation={'version':'3.5.718','changed':changed,'zip_entries':457,'source_files':236,'vendor_preserved':221,'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest(),'CRC_manifest_fullbytes':'PASS','manifest_version_only':True,'history_entries':30,'archive688_verbatim':True,'tests':tests,'total_pass':1064,'total_fail':0,'syntax':'Dashboard/background2JS PASS','native_acceptance':'NOT RUN: unpacked extension/Edge phone/Google/touch hardware/4x screenshots. Full HTTP Dashboard delayed mocked STATUS verifies signed Account-only vs guest Auth-only, stale UI/duplicates/logout/network failures. Browser view guest Login only, no Settings behind it. Other717 suites not rerun not counted.','cloud_operations':'NONE'}
 (qa/'release-validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n');print(json.dumps(validation,ensure_ascii=False,indent=2))
old.unlink();assert list(folder.glob('*.zip'))==[new];print('Latest ZIP718 only after full validation.')
