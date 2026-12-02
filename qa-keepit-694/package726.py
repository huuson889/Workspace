from pathlib import Path
import zipfile,json,copy,hashlib,re
r=Path('/home/user/Workspace/Keepit-OCR');q=Path('/home/user/qa-keepit-694');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.725.zip';new=folder/'Keepit - Optimize Test-v3.5.726.zip';src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()};result=json.loads((q/'badge-results.json').read_text());assert result['version']=='3.5.726'and result['pass']==65 and result['fail']==0 and not result['errors'];baseline=json.loads((q/'badge-results-baseline.json').read_text());assert baseline['version']=='3.5.725' and baseline['fail']==32
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None;names=donor.namelist();assert set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));assert set(changed)=={'manifest.json','css/dashboard/dashboard.css','PROJECT.md','docs/changelog/v3.5.md','docs/modules/dashboard.md'},changed
 manifest=json.loads(donor.read('manifest.json'));manifest['version']='3.5.726';assert manifest==json.loads(src['manifest.json'].read_text())
 before=donor.read('css/dashboard/dashboard.css').decode();expected=before.replace('[data-plan="trial"],[data-plan="keyA"]','[data-plan="trial"],[data-plan="keyA"],[data-plan="pro"]').replace('[data-plan="keyB"]',':is([data-plan="keyB"],[data-plan="ultra"])').replace('/* Pro (trial / keyA) = vàng; Ultra (keyB) = tím,','/* Pro (trial / keyA / pro) = vàng; Ultra (keyB / ultra) = tím,');assert expected==src['css/dashboard/dashboard.css'].read_text()
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 assert all('.git'not in Path(n).parts and not n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
 report={'version':'3.5.726','changed':changed,'entries':len(names),'all_JS_backend_unchanged':True,'CSS_exact_alias_only':True,'CRC_manifest_fullbytes':'PASS','tests':{'baseline725':{'pass':baseline['pass'],'fail':baseline['fail']},'current726':{'pass':65,'fail':0,'errors':[]}},'native_acceptance':'NOT RUN. Production Dashboard HTTP/syntheticaccount,1512/390 light/dark using app button and computed styles. Not native unpacked screenshots/4x. User confirms admin grant works on725.','bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest()};(q/'release-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False,indent=2))
old.unlink();assert list(folder.glob('*.zip'))==[new]
