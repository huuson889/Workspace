import{readFile,writeFile}from'node:fs/promises';import vm from'node:vm';import assert from'node:assert/strict';
const awaitSource=await readFile('/home/user/Workspace/Keepit-OCR/js/shared/sheet-kit.js','utf8');
const html=await readFile('/home/user/Keepit-Feedback-demo-v5.html','utf8');const scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);const nodes=new Map();function node(id){if(!nodes.has(id))nodes.set(id,{value:id==='#locale'?'vi':id==='#kind'?'bug':'',hidden:true,textContent:'',setAttribute(){},removeAttribute(){},focus(){},select(){},addEventListener(){},classList:{contains(){return false},toggle(){}},style:{},isConnected:true});return nodes.get(id)}
const ctx=vm.createContext({URL,encodeURIComponent,navigator:{},document:{querySelector:node,querySelectorAll:()=>[],documentElement:{classList:{contains(){return false},toggle(){}}},body:{style:{},classList:{contains(){return false},toggle(){}}}},matchMedia:()=>({matches:false,addEventListener(){}}),LHN_SHEET:{sync(){},attach(){}},alert(){}});vm.runInContext(scripts[1],ctx);const run=x=>vm.runInContext(x,ctx),checks=[];function check(name,fn){fn();checks.push(name)}
check('Shared sheet module unchanged',()=>assert.equal(scripts[0].trim(),(awaitSource).trim()));
check('New labels complete in all languages',()=>assert.equal(run("JSON.stringify(Object.keys(TEXT).map(l=>Object.keys(TEXT.vi).every(k=>typeof TEXT[l][k]==='string')))"),'[true,true,true]'));
for(const l of ['vi','en','ko'])for(const kind of ['bug','idea','other']){
 const data=run(`TEMPLATES[${JSON.stringify(l)}][${JSON.stringify(kind)}]`);node('#message').value=data;
 check(l+' '+kind+' scaffold not a description',()=>assert.equal(run('validate()'),false));
 check(l+' '+kind+' three evidence link bullets',()=>assert.equal(data.split('\n').filter(x=>x.startsWith('- ')).length,3));
 node('#message').value=data+'\nMô tả thật & 한국어';check(l+' '+kind+' main description sufficient',()=>assert.equal(run('validate()'),true));
 const heads=run(`TEMPLATE_HEADS[${JSON.stringify(l)}]`);
 node('#message').value=data.replace('- '+heads.links[0],'- '+heads.links[0]+' https://example.test/image');check(l+' '+kind+' evidence alone not sufficient',()=>assert.equal(run('validate()'),false));
 node('#message').value=data.replace('• '+heads[kind][0], '• '+heads[kind][0]+' Một mô tả');check(l+' '+kind+' inline answer accepted',()=>assert.equal(run('validate()'),true));
}
node('#message').value='Mô tả <script>alert(1)</script> & 한국어';node('#subject').value='Đề xuất #1 & lỗi?';check('Encoded Unicode and punctuation round trip',()=>{const data=run('buildEmail()'),url=new URL(data.mailto);assert.equal(url.searchParams.get('body'),data.body);assert.equal(url.searchParams.get('subject'),data.subject);assert.ok(data.text.includes('huuson889@gmail.com'))});
check('Preview renders as text, not HTML',()=>assert.ok(scripts[1].includes("$('#previewText').textContent=data.text")&&!scripts[1].includes('.innerHTML')));
check('No actual mail opening, upload, persistence or network',()=>assert.ok(!/\bfetch\(|XMLHttpRequest|window\.open\(|localStorage|sessionStorage|type="file"/.test(html)));
check('No external resources',()=>assert.ok(!/(?:src|href)="https?:/.test(html)));
check('Guide is structured and not an upload control',()=>assert.ok(html.includes('class="guide-steps"')&&!html.includes('class="attachment"')&&!html.includes('id="link"')));
const report={artifact:'Keepit Feedback demo v5',pass:checks.length,fail:0,checks,scope:'Unit tests only. No email sent; extension unchanged.'};await writeFile('/home/user/qa-keepit-694/feedback-demo-v5-unit-validation.json',JSON.stringify(report,null,2));console.log(report.pass+' unit PASS');
