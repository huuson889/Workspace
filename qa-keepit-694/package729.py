from pathlib import Path
import zipfile,json,copy,hashlib,re,subprocess,difflib
r=Path('/home/user/Workspace/Keepit-OCR');q=Path('/home/user/qa-keepit-694');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.728.zip';new=folder/'Keepit - Optimize Test-v3.5.729.zip'
assert old.exists() and not new.exists()
suites={}
for name,count in [('enforcement-ui',46),('split-auth',111),('split-auth-mobile',111)]:
 x=json.loads((q/(name+'-results.json')).read_text());assert x['version']=='3.5.729' and x['pass']==count and x['fail']==0 and not x['errors'];suites[name]={'pass':count,'fail':0,'errors':[]}
src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};js=[p for n,p in src.items()if n.startswith('js/')and p.suffix in ['.js','.mjs']]
for p in js:subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None;names=donor.namelist();assert set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));assert set(changed)=={'manifest.json','PROJECT.md','docs/modules/dashboard.md','docs/changelog/v3.5.md','js/dashboard/drive-sync.js','js/dashboard/dashboard.js','js/dashboard/settings-ui.js'},changed
 m=json.loads(donor.read('manifest.json'));m['version']='3.5.729';assert m==json.loads(src['manifest.json'].read_text())
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 assert all('.git'not in Path(n).parts and not n.endswith(('.pem','.log','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 runtime=[n for n in changed if n.startswith('js/')]
 diff=''.join(''.join(difflib.unified_diff(donor.read(n).decode().splitlines(True),src[n].read_text().splitlines(True),fromfile='728/'+n,tofile='729/'+n))for n in runtime);(q/'release-runtime-diff.txt').write_text(diff)
 assert 'updateDrivePolicy' in src['js/dashboard/dashboard.js'].read_text() and 'policyRevision' in src['js/dashboard/drive-sync.js'].read_text()
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
report={'version':'3.5.729','previous':'3.5.728','changed':changed,'entries':len(names),'CRC_manifest_fullbytes':'PASS','runtime_scope':'Dashboard badge/account refresh -> settings facade -> DriveUI policy snapshot. Session/account/shape checks, stale policy reply fence. No Background/backend/SQL/CSS/layout/permissions/ID changes. No automatic enable of saved OFF preferences.','tests':suites,'total_pass':268,'fail':0,'syntax_files':len(js),'hosted_status':'No agent writes/deployment. User previously confirmed activation and Free block. Screenshot107 shows Pro badge vs stale Free controls on728.','native_acceptance':'729 unpacked1512/390lightdark+4x and actual hosted grant/revoke/expiry not run. Production UI HTTP with synthetic services is not native proof.','bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest()}
(q/'release-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False,indent=2));old.unlink();assert list(folder.glob('*.zip'))==[new]
