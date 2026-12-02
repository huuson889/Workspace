from pathlib import Path
import zipfile,json,copy,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');q=Path('/home/user/qa-keepit-694');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.729.zip';new=folder/'Keepit - Optimize Test-v3.5.730.zip'
assert old.exists() and not new.exists()
suites={}
for name,count in [('cost',27),('account',20),('enforcement-controller',25),('auto-scheduler',130),('enforcement-ui',48),('profile-ui',240),('split-auth',111),('split-auth-mobile',111)]:
 x=json.loads((q/(name+'-results.json')).read_text());assert x['version']=='3.5.730' and x['pass']==count and x['fail']==0 and not x.get('errors');suites[name]={'pass':count,'fail':0,'errors':x.get('errors',[])}
src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};js=[p for n,p in src.items()if n.startswith('js/')and p.suffix in ['.js','.mjs']]
for p in js:subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
assert len(js)==117
expected={'manifest.json','PROJECT.md','README.md','docs/changelog/v3.5.md','docs/modules/dashboard.md','docs/modules/background.md','docs/drive-sync.md','docs/supabase/USAGE_ENFORCEMENT.md','docs/pending-notes.md','js/dashboard/dashboard.js','js/background/usage-limits.js','js/background/entitlements.js','js/background/background.js','js/background/drive-auto-sync.js','js/shared/profile-menu.js'}
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None;names=donor.namelist();assert set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));assert set(changed)==expected,changed
 m=json.loads(donor.read('manifest.json'));m['version']='3.5.730';assert m==json.loads(src['manifest.json'].read_text())
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 assert all('.git'not in Path(n).parts and not n.endswith(('.pem','.log','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
report={'version':'3.5.730','previous':'3.5.729','date':'2026-11-26','changed':changed,'entries':len(names),'CRC_manifest_fullbytes':'PASS','runtime_scope':'Shared 5min display cache/coalescing; no Realtime; visible/expiry refresh, usage totals only Upgrade. Auto plan-paused checks throttled 5min persisted. Fresh sync account and trusted quota/proxy still online. Same-snapshot badge/control behavior and saved OFF preserved.','tests':suites,'total_pass':sum(v['pass']for v in suites.values()),'fail':0,'syntax_files':len(js),'hosted_status':'No agent writes/deployment. No new SQL or backend deploy needed on activated004. RPC counts are synthetic evidence, not hosted billing estimates.','native_acceptance':'Unpacked1512/390lightdark+4x, actual Google/JWT/provider/two-profile grant/revoke/expiry not run. HTTP fixtures are not native proof.','bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest()}
(q/'release-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False,indent=2));old.unlink();assert list(folder.glob('*.zip'))==[new]
