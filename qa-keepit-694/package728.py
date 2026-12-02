from pathlib import Path
import zipfile,json,copy,hashlib,re
r=Path('/home/user/Workspace/Keepit-OCR');q=Path('/home/user/qa-keepit-694');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.727.zip';new=folder/'Keepit - Optimize Test-v3.5.728.zip'
assert old.exists() and not new.exists()
x=json.loads((q/'enforcement-ui-results.json').read_text());assert x['version']=='3.5.728' and x['pass']==30 and x['fail']==0 and not x['errors']
src={p.relative_to(r).as_posix():p for p in r.rglob('*')if p.is_file()}
with zipfile.ZipFile(old)as donor:
 assert donor.testzip()is None;names=donor.namelist();assert set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));assert set(changed)=={'manifest.json','PROJECT.md','docs/supabase/USAGE_ENFORCEMENT.md','docs/modules/dashboard.md','docs/changelog/v3.5.md','js/dashboard/drive-sync.js'},changed
 m=json.loads(donor.read('manifest.json'));m['version']='3.5.728';assert m==json.loads(src['manifest.json'].read_text())
 # Bound the runtime change to the reviewed Free UI locks, dimming and disabled handlers.
 expected=donor.read('js/dashboard/drive-sync.js').decode().replace('(policy.active&&!policy.syncData&&!auto.enabled)','(policy.active&&!policy.syncData)',1).replace('(policy.active&&!policy.syncOriginals&&!includeFiles)','(policy.active&&(!policy.syncData||(!policy.syncOriginals&&!includeFiles)))',1).replace("      const track=$('settingsDriveProgress')", "      for(const id of ['settingsDriveAuto','settingsDriveFiles'])$(id).closest('.settings-preference-row').classList.toggle('is-disabled',$(id).disabled);\n      const track=$('settingsDriveProgress')",1).replace("if(autoBusy||busy)return;revision++;const enabled=$('settingsDriveAuto').checked", "if(autoBusy||busy||$('settingsDriveAuto').disabled){render();return;}revision++;const enabled=$('settingsDriveAuto').checked",1).replace("$('settingsDriveFiles').onchange=async()=>{\n      if(autoBusy||busy)return;", "$('settingsDriveFiles').onchange=async()=>{\n      if(autoBusy||busy||$('settingsDriveFiles').disabled){render();return;}",1)
 assert expected==src['js/dashboard/drive-sync.js'].read_text()
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 assert all('.git'not in Path(n).parts and not n.endswith(('.pem','.log','sync-watch.ps1','sync-state.txt','sync-watch.log'))for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED)as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes()if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new)as dest:
  assert dest.testzip()is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes()if n in src else donor.read(n)),n
report={'version':'3.5.728','previous':'3.5.727','changed':changed,'entries':len(names),'CRC_manifest_fullbytes':'PASS','runtime_scope':'Only Dashboard Drive UI locks and dimming. Pro can turn off previously ON originals. No background/SQL/Edge/CSS/layout/permissions/key changes.','tests':{'Chromium_HTTP_production_UI_synthetic_backend':{'pass':30,'fail':0,'errors':[]},'syntax_JS_MJS':117},'hosted_status':'User screenshots105 active:true and106 Free sync paused on727. No agent hosted writes. No backend redeploy for728.','native_acceptance':'728 unpacked1512/390lightdark+4x not run; automated HTTP is not native proof.','bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest()}
(q/'release-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False,indent=2));old.unlink();assert list(folder.glob('*.zip'))==[new]
