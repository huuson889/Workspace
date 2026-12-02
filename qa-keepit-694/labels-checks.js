const fs=require('fs'),vm=require('vm'),assert=require('assert'),R='/home/user/Workspace/Keepit-OCR',Q='/home/user/qa-keepit-694';
const load=p=>{const c={};vm.createContext(c);vm.runInContext(fs.readFileSync(p,'utf8'),c);return c.LHN_LANGUAGES;},before=load(Q+'/baseline/js/core/languages.js'),after=load(R+'/js/core/languages.js'),keys=['authLocalOnlyNote','profileTermsBody','profilePrivacyBody','driveConnectHelp','drivePermission'],tests=[];
const check=(name,p)=>{tests.push({name,pass:!!p});assert(p,name)};
for(const lang of ['en','vi','ko']){
 const a=after.MESSAGES[lang],b=before.MESSAGES[lang];
 check(lang+' no new or deleted i18n keys',JSON.stringify(Object.keys(a))===JSON.stringify(Object.keys(b)));
 for(const key of keys)check(lang+' '+key+' localized change',!!a[key]&&a[key]!==b[key]&&after.t(key,{},lang)===a[key]);
 check(lang+' no unrelated label changes',Object.keys(a).filter(k=>!keys.includes(k)).every(k=>a[k]===b[k]));
 check(lang+' notice discloses Drive',a.authLocalOnlyNote.includes('Drive'));
}
const result={version:'3.5.691',pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,errors:[],scope:'Production i18n static comparison, not native layout proof'};fs.writeFileSync(Q+'/labels-results.json',JSON.stringify(result,null,2));console.log(result.pass+' PASS / '+result.fail+' FAIL');
