from pathlib import Path
import zipfile,copy,json,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.723.zip';new=folder/'Keepit - Optimize Test-v3.5.724.zip';q=Path('/home/user/qa-keepit-694');src={p.relative_to(r).as_posix():p for p in r.rglob('*') if p.is_file()};tests={}
for n in ['error-dialog','opening','restore']:
 x=json.loads((q/(n+'-results.json')).read_text());assert x['version']=='3.5.724' and x['fail']==0 and not x.get('errors'),(n,x);tests[n]=x['pass']
assert sum(tests.values())==740 and len(src)==239
subprocess.run(['node','--check',str(src['js/dashboard/documents.js'])],check=True)
with zipfile.ZipFile(old) as donor:
 assert donor.testzip() is None
 names=donor.namelist();assert len(names)==460 and set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));expected={'js/dashboard/documents.js','pages/documents.html','css/dashboard/settings.css','css/dashboard/documents.css','manifest.json','PROJECT.md','README.md','docs/INDEX.md','docs/documents.md','docs/changelog/v3.5.md'};assert set(changed)==expected,changed
 manifest=json.loads(donor.read('manifest.json'));manifest['version']='3.5.724';assert manifest==json.loads(src['manifest.json'].read_text())
 previous=donor.read('PROJECT.md').decode();entry=previous[re.search(r'^\*\*.*\| v3.5.694 \|.*$',previous,re.M).start():];assert src['docs/changelog/v3.5.md'].read_text()==donor.read('docs/changelog/v3.5.md').decode()+entry
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 assert re.findall(r'@media[^\{]+',donor.read('css/dashboard/settings.css').decode())==re.findall(r'@media[^\{]+',src['css/dashboard/settings.css'].read_text())
 assert not any('.git' in Path(n).parts or n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log')) for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED) as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes() if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new) as dest:
  assert dest.testzip() is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes() if n in src else donor.read(n)),n
  assert json.loads(dest.read('manifest.json'))['version']=='3.5.724'
 validation={'version':'3.5.724','changed':changed,'zip_entries':460,'source_files':239,'vendor_preserved':221,'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest(),'CRC_manifest_fullbytes':'PASS','manifest_version_only':True,'history_entries':30,'archive694_verbatim':True,'auth_backend_renderers_store_unchanged':True,'no_new_media_breakpoints':True,'tests':tests,'total_pass':740,'total_fail':0,'syntax':'changed documents.js PASS','native_acceptance':'NOT RUN: native unpacked screenshots1512/390 light/dark+4x, actual PDF/Office/Google/hosted/mobile. Automated production Dashboard/Documents UI over HTTP with synthetic runtime, real IDB/image importer; app theme controls1512x900/390x844/844x390. Prior7231003 tests are historical, not counted as rerun724.','cloud_operations':'None. No SQL/secret/deployment/Git/push/reset/reinstall changes.'}
 (q/'release-validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n');print(json.dumps(validation,ensure_ascii=False,indent=2))
old.unlink();assert list(folder.glob('*.zip'))==[new];print('Latest ZIP724 only after full validation.')
