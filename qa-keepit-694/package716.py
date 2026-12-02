from pathlib import Path
import zipfile,copy,json,hashlib,re
r=Path('/home/user/Workspace/Keepit-OCR');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.715.zip';new=folder/'Keepit - Optimize Test-v3.5.716.zip';qa=Path('/home/user/qa-keepit-694');src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};tests={}
for n in ['profile-ui','profile-auth','profile-router','auth','auth-mobile','login-defaults','avatar-entry','notes-ready','auto-scheduler','refresh-edge']:
 x=json.loads((qa/(n+'-results.json')).read_text());assert x['version']=='3.5.716'and x['fail']==0 and not x.get('errors'),n;tests[n]=x['pass']
assert sum(tests.values())==1096 and len(src)==236
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None
 names=donor.namelist();added=sorted(set(src)-set(names));assert added==['css/shared/profile-menu.css','js/shared/profile-menu.js'];assert len(names)==455
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 previous=donor.read('PROJECT.md').decode();entry=previous[previous.index('**2026-11-26 | v3.5.686 |'):];assert src['docs/changelog/v3.5.md'].read_text().endswith(entry)
 changed=sorted(n for n in src if n not in names or src[n].read_bytes()!=donor.read(n));manifest=json.loads(src['manifest.json'].read_text());assert manifest['version']=='3.5.716'
 for scripts in manifest.get('content_scripts',[]):
  if 'js/content/keepit-bar.js'in scripts.get('js',[]):assert scripts['js'].index('js/shared/profile-menu.js')<scripts['js'].index('js/content/keepit-bar.js')
 for entrypoint in ['pages/home.html','pages/dashboard.html','pages/documents.html']:
  html=src[entrypoint].read_text();assert html.index('<script src="../js/shared/profile-menu.js"')<html.index('<script src="../js/content/keepit-bar.js"')
 assert not any('.git'in Path(n).parts or n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names+added)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
  for n in added:dest.writestr(n,src[n].read_bytes())
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and len(dest.namelist())==457 and len(set(dest.namelist()))==457
  for n in dest.namelist():assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
  assert json.loads(dest.read('manifest.json'))['version']=='3.5.716'
 validation={'version':'3.5.716','changed':changed,'added':added,'zip_entries':457,'source_files':236,'vendor_preserved':221,'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest(),'CRC_manifest_fullbytes':'PASS','history_entries':30,'archive686_verbatim':True,'tests':tests,'total_pass':1096,'total_fail':0,'syntax':'10productionJS PASS','native_acceptance':'NOT RUN: unpacked Chrome/Edge/Firefox/phone, Google OAuth, screenshots1512-390 light-dark4x. HTTP app view/real IDB and mocked runtime/provider/clock/alarms; source-based router in Node VM. No native acceptance claim.','cloud_operations':'NONE','user_confirmation_previous715':'sửa ok rồi'}
 (qa/'release-validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n');print(json.dumps(validation,ensure_ascii=False,indent=2))
old.unlink();assert list(folder.glob('*.zip'))==[new]
print('Latest ZIP716 only;715 removed AFTER full validation.')
