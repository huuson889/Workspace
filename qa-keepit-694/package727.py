from pathlib import Path
import zipfile,json,copy,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');q=Path('/home/user/qa-keepit-694');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.726.zip';new=folder/'Keepit - Optimize Test-v3.5.727.zip';backend=Path('/home/user/Keepit-Backend-Enforcement-004.zip');stage=q/'enforcement-delivery'
assert old.is_file() and not new.exists(), 'Do not rerun over a packaged release'
expected={'enforcement-sql':28,'enforcement-edge':12,'enforcement-controller':25,'enforcement-ui':22,'split-auth':111,'split-auth-mobile':111};suites={}
for name,count in expected.items():
 x=json.loads((q/(name+'-results.json')).read_text());assert x['version']=='3.5.727' and x['pass']==count and x['fail']==0 and not x.get('errors'),(name,x);suites[name]={'pass':count,'fail':0}
assert sum(expected.values())==309
src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()}
assert not any('.git'in Path(n).parts or n.endswith(('.pem','.log','sync-watch.ps1','sync-state.txt','sync-watch.log')) for n in src)
js=[p for n,p in src.items()if n.startswith('js/')and p.suffix in ['.js','.mjs']]
for p in js:subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))<=30
assert (stage/'004_usage_enforcement.sql').read_bytes()==(r.parent/'Keepit-Admin/migrations/004_usage_enforcement.sql').read_bytes()
assert (stage/'keepit-usage/index.ts').read_bytes()==src['docs/supabase/usage-service.ts'].read_bytes()
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None;names=donor.namelist();assert len(names)==len(set(names));allnames=names+sorted(set(src)-set(names));assert len(allnames)==len(set(allnames))
 changed=sorted(n for n in src if n not in names or src[n].read_bytes()!=donor.read(n))
 previous=json.loads(donor.read('manifest.json'));manifest=json.loads(src['manifest.json'].read_text());assert manifest['version']=='3.5.727'
 for key in ['key','permissions','host_permissions','content_security_policy']:assert previous.get(key)==manifest.get(key),key
 assert manifest['background']['service_worker']=='js/background/background.js' and 'js/background/entitlements.js'in manifest['background']['scripts']
 refs=list(manifest['background']['scripts'])+[manifest['background']['service_worker']]
 for script in manifest.get('content_scripts',[]):refs+=script.get('js',[])+script.get('css',[])
 refs+=list(manifest.get('icons',{}).values())
 for name in refs:assert name in allnames,name
 assert all('.git'not in Path(n).parts and not n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in allnames)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
  for n in sorted(set(src)-set(names)):dest.write(src[n],n)
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==allnames
  for n in allnames:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
  for n in ['AGENTS.md','PROJECT.md','manifest.json']:assert dest.read(n)==src[n].read_bytes()
with zipfile.ZipFile(backend,'w',compression=zipfile.ZIP_DEFLATED)as dest:
 for p in sorted(stage.rglob('*')):
  if p.is_file():dest.write(p,p.relative_to(stage).as_posix())
with zipfile.ZipFile(backend)as dest:
 assert dest.testzip()is None and len(dest.namelist())==6
 for n in dest.namelist():assert dest.read(n)==(stage/n).read_bytes()
report={'version':'3.5.727','previous':'3.5.726','changed':changed,'entries':len(allnames),'syntax_files':len(js),'validation':'CRC, manifest ID/permissions/CSP, script references and every byte vs current source or unchanged donor PASS','tests':suites,'total_pass':309,'fail':0,'hosted_deployment':'NOT RUN; policy disabled by default; Edge must deploy before activation','native_acceptance':'NOT RUN; Chromium HTTP production UI with synthetic backend/Tesseract, injected Edge providers, SQLWASM and VM. Not native MV3/hosted JWT/provider/2profile acceptance.','ai_scoring':'Not implemented in product. No client AI service admission or pretend billing.','extension':{'path':str(new),'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest()},'backend':{'path':str(backend),'bytes':backend.stat().st_size,'sha256':hashlib.sha256(backend.read_bytes()).hexdigest()}}
(q/'release-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False,indent=2))
# Delete only the obsolete extension ZIP after both replacement deliverables validate.
old.unlink();assert list(folder.glob('*.zip'))==[new]
