from pathlib import Path
import zipfile,copy,json,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.716.zip';new=folder/'Keepit - Optimize Test-v3.5.717.zip';qa=Path('/home/user/qa-keepit-694');src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};tests={}
for n in ['profile-ui','profile-router','profile-auth','avatar-entry']:
 x=json.loads((qa/(n+'-results.json')).read_text());assert x['version']=='3.5.717'and x['fail']==0 and not x.get('errors'),n;tests[n]=x['pass']
assert sum(tests.values())==778 and len(src)==236
subprocess.run(['node','--check',str(src['js/shared/profile-menu.js'])],check=True)
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None
 names=donor.namelist();assert set(src)<=set(names)and len(names)==457
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));assert set(changed)=={'js/shared/profile-menu.js','manifest.json','PROJECT.md','README.md','docs/INDEX.md','docs/modules/shared.md','docs/changelog/v3.5.md'},changed
 previous=donor.read('PROJECT.md').decode();entry=previous[previous.index('**2026-11-26 | v3.5.687 |'):];assert src['docs/changelog/v3.5.md'].read_text().endswith(entry)
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 manifest=json.loads(donor.read('manifest.json'));manifest['version']='3.5.717';assert manifest==json.loads(src['manifest.json'].read_text())
 assert not any('.git'in Path(n).parts or n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
  assert json.loads(dest.read('manifest.json'))['version']=='3.5.717'
 validation={'version':'3.5.717','changed':changed,'zip_entries':457,'source_files':236,'vendor_preserved':221,'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest(),'CRC_manifest_fullbytes':'PASS','manifest_version_only':True,'history_entries':30,'archive687_verbatim':True,'tests':tests,'total_pass':778,'total_fail':0,'trusted_mouse_actions':9,'trusted_baseline716_reproduced':True,'syntax':'profile-menu.js PASS','native_acceptance':'NOT RUN: unpacked extension/Edge phone/touch hardware/Google/4x screenshots. Actual browser trusted mouse in HTTP production Home, mocked runtime/auth; automatic pointer sequences mouse/touch are synthetic. Browser viewed1512scaled/390 light-dark; no native visual acceptance claim.','cloud_operations':'NONE'}
 (qa/'release-validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n');print(json.dumps(validation,ensure_ascii=False,indent=2))
old.unlink();assert list(folder.glob('*.zip'))==[new];print('Latest ZIP717 only after full validation.')
