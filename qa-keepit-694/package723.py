from pathlib import Path
import zipfile,copy,json,hashlib,re,subprocess
r=Path('/home/user/Workspace/Keepit-OCR');folder=r.parent/'Keepit-OCR-Zip';old=folder/'Keepit - Optimize Test-v3.5.722.zip';new=folder/'Keepit - Optimize Test-v3.5.723.zip';q=Path('/home/user/qa-keepit-694');src={p.relative_to(r).as_posix():p for p in r.rglob('*') if p.is_file()};tests={}
for n in ['logout-menu','auth-ui','login-defaults','account-entry']:
 x=json.loads((q/(n+'-results.json')).read_text());assert x['version']=='3.5.723' and x['fail']==0 and not x.get('errors'),(n,x);tests[n]=x['pass']
assert sum(tests.values())==1003 and len(src)==239
baseline=json.loads((q/'logout-menu-baseline-results.json').read_text());assert baseline['version']=='3.5.722' and baseline['pass']==133 and baseline['fail']==36 and not baseline['errors'];assert len(baseline['evidence'])==12 and all(not e['hidden'] and e['guest'] and e['display']=='block' for e in baseline['evidence'])
result=json.loads((q/'logout-menu-results.json').read_text());assert len(result['evidence'])==48 and all(e['hidden'] and e['display']=='none' for e in result['evidence'])
pointer=json.loads((q/'logout-pointer-results.json').read_text());assert pointer['version']=='3.5.723' and pointer['records']==[{'trusted':True,'immediatelyHidden':True}] and pointer['held'] and pointer['guest'] and pointer['hidden'] and pointer['aria']=='false' and not pointer['errors']
subprocess.run(['node','--check',str(src['js/dashboard/dashboard.js'])],check=True)
with zipfile.ZipFile(old) as donor:
 assert donor.testzip() is None
 names=donor.namelist();assert len(names)==460 and set(src)<=set(names)
 changed=sorted(n for n in src if src[n].read_bytes()!=donor.read(n));expected={'js/dashboard/dashboard.js','manifest.json','PROJECT.md','README.md','docs/INDEX.md','docs/modules/dashboard.md','docs/google-auth-test.md','docs/changelog/v3.5.md'};assert set(changed)==expected,changed
 before=donor.read('js/dashboard/dashboard.js').decode();a='async function signOutDemoProfile(reason = "") {\n  if (reason === "delete") { toast(t("authProfileReadOnly")); return; }\n';assert before.count(a)==1;assert src['js/dashboard/dashboard.js'].read_text()==before.replace(a,a+'  closeMenus();\n',1),'Runtime is not exactly one added closeMenus call'
 manifest=json.loads(donor.read('manifest.json'));manifest['version']='3.5.723';assert manifest==json.loads(src['manifest.json'].read_text())
 previous=donor.read('PROJECT.md').decode();entry=previous[re.search(r'^\*\*.*\| v3.5.693 \|.*$',previous,re.M).start():];assert src['docs/changelog/v3.5.md'].read_text()==donor.read('docs/changelog/v3.5.md').decode()+entry
 assert len(re.findall(r'^\*\*20.*v3.5.',src['PROJECT.md'].read_text(),re.M))==30
 assert not any('.git' in Path(n).parts or n.endswith(('.pem','sync-watch.ps1','sync-state.txt','sync-watch.log')) for n in names)
 with zipfile.ZipFile(new,'w',compression=zipfile.ZIP_DEFLATED) as dest:
  for info in donor.infolist():dest.writestr(copy.copy(info),src[info.filename].read_bytes() if info.filename in src else donor.read(info.filename))
 with zipfile.ZipFile(new) as dest:
  assert dest.testzip() is None and dest.namelist()==names
  for n in names:assert dest.read(n)==(src[n].read_bytes() if n in src else donor.read(n)),n
  assert json.loads(dest.read('manifest.json'))['version']=='3.5.723'
 validation={'version':'3.5.723','changed':changed,'zip_entries':460,'source_files':239,'vendor_preserved':221,'bytes':new.stat().st_size,'sha256':hashlib.sha256(new.read_bytes()).hexdigest(),'CRC_manifest_fullbytes':'PASS','runtime_exactly_one_closeMenus_before_await':True,'manifest_version_only':True,'history_entries':30,'archive693_verbatim':True,'auth_backend_CSS_HTML_i18n_unchanged':True,'tests':tests,'total_pass':1003,'total_fail':0,'baseline722':{'pass':133,'expected_fail':36,'errors':[],'guest_menu_visible_while_response_held_states':12},'fixed723_held_states':48,'trusted_pointer':pointer,'syntax':'changed dashboard.js PASS','native_acceptance':'NOT RUN: native unpacked screenshots1512/390 light/dark+4x, actual Google/hosted/mobile. Automated production Dashboard/Home UI over HTTP with synthetic runtime/Auth/Google/Drive; app theme controls1512x900/390x844/844x390. Trusted pointer via browser HTTP, not native screenshot acceptance. Prior722680 tests are historical, not counted as rerun723.','cloud_operations':'None. No SQL/secret/deployment/Git/push/reset/reinstall changes.'}
 (q/'release-validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n');print(json.dumps(validation,ensure_ascii=False,indent=2))
old.unlink();assert list(folder.glob('*.zip'))==[new];print('Latest ZIP723 only after full validation.')
