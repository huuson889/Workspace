import {readFile,writeFile} from 'node:fs/promises';import vm from 'node:vm';import assert from 'node:assert/strict';
const html=await readFile('/home/user/Keepit-Feedback-demo-v2.html','utf8'),code=html.match(/<script>([\s\S]*?)<\/script>/)[1],nodes=new Map();
function node(id){if(!nodes.has(id))nodes.set(id,{value:id==='#locale'?'vi':id==='#kind'?'bug':'',hidden:true,textContent:'',attributes:{},setAttribute(k,v){this.attributes[k]=v},removeAttribute(k){delete this.attributes[k]},focus(){},select(){},addEventListener(){},classList:{contains(){return false},toggle(){}},isConnected:true});return nodes.get(id)}
const ctx=vm.createContext({URL,encodeURIComponent,navigator:{},document:{querySelector:node,querySelectorAll:()=>[],body:{style:{},classList:{toggle(){}}},documentElement:{lang:'vi',classList:{contains(){return false},toggle(){}}},addEventListener(){}},alert(){}});vm.runInContext(code,ctx);const checks=[];const check=(name,fn)=>{fn();checks.push(name)};const run=x=>vm.runInContext(x,ctx);
check('No external asset dependencies',()=>assert.ok(!/(?:src|href)="https?:/.test(html)));
check('No network, persistence, automatic email opening or uploads',()=>assert.ok(!/\bfetch\(|XMLHttpRequest|localStorage|sessionStorage|window\.open|location\.href\s*=|type="file"/.test(code+html)));
check('Original logo embedded',()=>assert.equal((html.match(/data:image\/svg\+xml;base64,/g)||[]).length,2));
check('All three languages contain all translation keys',()=>assert.equal(run('JSON.stringify(Object.keys(TEXT).map(l=>Object.keys(TEXT.vi).every(k=>typeof TEXT[l][k]==="string"&&TEXT[l][k].length)))'),'[true,true,true]'));
check('Empty message rejected',()=>assert.equal(run('validate()'),false));
node('#message').value='   ';check('Whitespace message rejected',()=>assert.equal(run('validate()'),false));
node('#message').value='Tiếng Việt & 한국어 <script>safe text</script>\nBước 2';node('#subject').value='Lỗi & ý tưởng? #1';
for(const bad of ['javascript:alert(1)','data:text/plain,hi','file:///etc/passwd','https://u:p@example.com','not a url']){node('#link').value=bad;check('Reject unsafe link '+bad,()=>assert.equal(run('validate()'),false))}
node('#link').value='https://drive.google.com/file/d/example/view?x=1&y=2';check('HTTPS share link accepted',()=>assert.equal(run('validate()'),true));
check('Email recipient exactly matches user choice',()=>assert.ok(run('buildEmail().mailto').startsWith('mailto:huuson889@gmail.com?')));
check('Special characters encoded without altering subject',()=>assert.equal(new URL(run('buildEmail().mailto')).searchParams.get('subject'),'[Keepit 3.5.731] Lỗi & ý tưởng? #1'));
check('Unicode message and link retained in email',()=>{const body=new URL(run('buildEmail().mailto')).searchParams.get('body');assert.ok(body.includes(node('#message').value));assert.ok(body.includes(node('#link').value))});
check('Preview inserts text without HTML execution',()=>assert.ok(code.includes("$('#previewText').textContent=data.text")&&!code.includes('.innerHTML')));
for(const locale of ['vi','en','ko']){node('#locale').value=locale;run('applyLanguage()');check(locale+' email labels translated',()=>assert.ok(run('buildEmail().body').includes(run("TEXT[lang].bug"))))}
node('#subject').value='';check('Empty optional subject falls back to feedback type',()=>assert.equal(run('buildEmail().subject'),'[Keepit 3.5.731] 오류 신고'));
check('Required content limit and optional link limit defined',()=>assert.ok(html.includes('required maxlength="1500"')&&html.includes('maxlength="500"')));
check('Demo submit only previews and does not claim sent',()=>assert.ok(code.includes("status(t('demoMail'));openPreview()")));
check('Escape and focus trapping provided for preview',()=>assert.ok(code.includes("e.key==='Escape'")&&code.includes("e.key==='Tab'")&&code.includes('lastFocus.focus()')));
check('Feedback is a named modal overlay outside the About main',()=>assert.ok(html.indexOf('id="feedbackOverlay"')>html.indexOf('</main>')&&html.includes('aria-labelledby="feedbackTitle"')));
node('#aboutPage').hidden=false;run('openFeedback()');check('Opening popup keeps About visible behind it',()=>assert.equal(node('#aboutPage').hidden,false));
check('Opening popup isolates background controls',()=>assert.equal(node('.stage').inert,true));
check('Opening popup shows modal',()=>assert.equal(node('#feedbackOverlay').hidden,false));
run('openPreview()');check('Nested email preview isolates feedback form',()=>assert.equal(node('#feedbackOverlay').inert,true));
run('closePreview()');check('Closing preview restores feedback, not background',()=>{assert.equal(node('#feedbackOverlay').inert,false);assert.equal(node('.stage').inert,true)});
const draft=node('#message').value;run('showAbout()');check('Closing feedback restores About and preserves draft',()=>{assert.equal(node('#feedbackOverlay').hidden,true);assert.equal(node('.stage').inert,false);assert.equal(node('#message').value,draft)});
const report={artifact:'Keepit-Feedback-demo-v2.html',pass:checks.length,fail:0,checks,browser_manual:['About to feedback popup with About retained behind it','Nested email preview then Escape twice','Reopen retains typed draft','Required content blocks empty submit','Typed Unicode sample and opened email preview','Escape returns to editing','Phone layout toggle','Dark theme toggle'],limitations:'Standalone demo only. No extension source edits or native email sending. No real mailbox accessed.'};await writeFile('/home/user/qa-keepit-694/feedback-demo-v2-validation.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
