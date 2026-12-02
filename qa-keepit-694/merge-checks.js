'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const r='/home/user/Workspace/Keepit-OCR',q='/home/user/qa-keepit-694',version=JSON.parse(fs.readFileSync('/home/user/Workspace/Keepit-OCR/manifest.json')).version;
require(r+'/js/core/sync-payload.js');require(q+'/old688/js/core/sync-merge.js');const Before=KeepitSyncMerge;require(r+'/js/core/sync-merge.js');const P=KeepitSyncPayload,M=KeepitSyncMerge;
const tests=[],ok=(name,value)=>{tests.push({name,pass:!!value});assert(value,name);};
const id='a'.repeat(64),file={sha256:id,bytes:113271,mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
const doc=(fields={})=>({...P.project('document',id,{name:'A.docx',title:'A',type:'docx',format:'DOCX',bytes:113271,at:1,width:794,height:1123,pages:3,scan:false,...fields}),data:{...P.project('document',id,{name:'A.docx',title:'A',type:'docx',format:'DOCX',bytes:113271,at:1,width:794,height:1123,pages:3,scan:false,...fields}).data,file}});
const event=(opId,record,parents=[])=>({opId,record,parents,intent:'edit'});
const graph=(x,y,editX=false,editY=false)=>{
 const e=new Map();if(editX)e.set('base-x',event('base-x',doc()));if(editY)e.set('base-y',event('base-y',doc()));e.set('x',event('x',x,editX?['base-x']:[]));e.set('y',event('y',y,editY?['base-y']:[]));return e;
};
const base=doc(),layout=doc({width:793.984375,height:1122.9}),resolve=e=>M.documentImportResolution(e,['x','y']);
try{
 let e=graph(base,layout),found=resolve(e);ok('unchanged evaluator still exposes original688 layout conflict',M.evaluator(e).project(['x','y']).conflict?.reason==='concurrent-create');ok('narrow helper offers explicit resolution for same-file Word layout',!!found&&found.intent==='resolve');
 for(const fields of [{width:794.01},{height:1122.99},{pages:4},{scan:true},{width:873.4,height:1234.9,pages:4,scan:true}]){e=graph(base,doc(fields));found=resolve(e);ok('derived Word tuple may coalesce '+JSON.stringify(fields),!!found);ok('tuple selection deterministic '+JSON.stringify(fields),P.canonical(found.record)===P.canonical(M.documentImportResolution(new Map([...e].reverse()),['y','x']).record));}
 e=graph(base,layout);found=resolve(e);ok('resolution selects a whole measured layout tuple',[base,layout].some(r=>['width','height','pages','scan'].every(k=>found.record.data[k]===r.data[k])));
 for(const [name,x,y,editX,editY] of [
  ['divergent custom titles',doc({title:'One'}),doc({title:'Two',width:793})],
  ['divergent read positions',doc({at:2}),doc({at:3,width:793})],
  ['deliberate title reset',doc({title:'Custom'}),doc({width:793}),true,true],
  ['deliberate read reset',doc({at:3}),doc({width:793}),true,true],
  ['Trash versus active local edit',doc({deletedAt:123}),doc({at:3,width:793}),true,true],
  ['divergent Trash',doc({deletedAt:123}),doc({deletedAt:124,width:793})],
  ['purge versus live import',{...base,operation:'delete',data:null},layout],
  ['incompatible format',base,doc({format:'PDF'})],
  ['incompatible type',base,doc({type:'pdf'})],
  ['non-hash document identity',{...base,entityId:'old-id'},{...layout,entityId:'old-id'}],
  ['different content hash',base,{...layout,entityId:'b'.repeat(64)}],
  ['binary descriptor mismatch',base,{...layout,data:{...layout.data,file:{...file,bytes:113270}}}],
 ])ok('never auto-resolves '+name,!resolve(graph(x,y,editX,editY)));
 e=graph(doc({title:'Custom',at:3,width:794}),layout);found=resolve(e);ok('one custom title survives independent pristine import',found?.record.data.title==='Custom');ok('reading position survives independent pristine import',found?.record.data.at===3);
 const note={schema:1,entityType:'annotation',entityId:id,parentId:null,operation:'upsert',data:{source:{kind:'web',url:'https://example.test/'},note:'one'}};ok('never resolves user annotation conflicts',!resolve(graph(note,{...note,data:{...note.data,note:'two'}})));
 const shared=event('root',base);e=new Map([['root',shared],['x',event('x',doc({width:793}),['root'])],['y',event('y',doc({width:795}),['root'])]]);ok('does not invent import ancestry for edits with shared base',!resolve(e));
 e=graph(doc({type:'pdf',format:'PDF'}),doc({type:'pdf',format:'PDF',width:793}));ok('Word layout exemption does not affect other formats',!resolve(e));
 e=graph(base,doc({name:'B.docx',title:'B'}));found=resolve(e);ok('cached older import conflict can become normal edit over688 clean base',found?.intent==='edit');
 // Reading-position policy713 must author new resolutions, never change projection hashes.
 const read=(at,opened,fields={})=>doc({at,opened,pages:12,...fields});
 const readGraph=(records,root=read(1,1000))=>new Map([['root',event('root',root)],...records.map((record,i)=>['h'+i,event('h'+i,record,['root'])])]);
 const position=e=>M.documentPositionResolution(e,[...e.keys()].filter(k=>k!=='root'));
 let g=readGraph([read(9,2000),read(3,4000),read(6,3000)]),snapshot=P.canonical([...g]),chosen=position(g);
 ok('three-head position conflict still visible to unchanged evaluator',M.evaluator(g).project(['h0','h1','h2']).conflict.fields.join(',')==='at');
 ok('newest read can be an earlier page',chosen?.record.data.at===3&&chosen.record.data.opened===4000);ok('position helper requires explicit causal resolve intent',chosen?.intent==='resolve');ok('helper never mutates original event graph',P.canonical([...g])===snapshot);
 ok('position decision deterministic under head/map permutation',P.canonical(chosen)===P.canonical(M.documentPositionResolution(new Map([...g].reverse()),['h2','h0','h1'])));
 chosen.record.data.file.bytes=1;ok('returned record has no input alias',g.get('h0').record.data.file.bytes===113271);
 g=readGraph([read(9,2000,{title:'New title'}),read(3,4000)]);chosen=position(g);ok('independent title edit preserved by same evaluator',chosen?.record.data.title==='New title'&&chosen.record.data.at===3);
 g=readGraph([read(9,4000),read(9,4000),read(3,3000)]);ok('equal newest clocks with same page are unambiguous',position(g)?.record.data.at===9);
 for(const [label,records,root]of [
  ['tied clocks different pages',[read(2,4000),read(3,4000)]],
  ['missing clock',[read(2,2000),(()=>{const r=read(3,3000);delete r.data.opened;return r})()]],
  ['zero clock',[read(2,2000),read(3,0)]],['negative clock',[read(2,2000),read(3,-1)]],['fraction clock',[read(2,2000),read(3,3000.1)]],['NaN clock',[read(2,2000),({...read(3,3000),data:{...read(3,3000).data,opened:NaN}})]],
  ['invalid pagezero',[read(0,2000),read(3,4000)]],['page fraction',[read(2.5,2000),read(3,4000)]],['page beyond count',[read(13,2000),read(3,4000)]],
  ['title also conflicted',[read(2,2000,{title:'One'}),read(3,4000,{title:'Two'})]],
  ['Trash candidate',[read(2,2000,{deletedAt:123}),read(3,4000)]],
  ['Trash base',[read(2,2000),read(3,4000)],read(1,1000,{deletedAt:123})],
  ['purge versus read',[{...read(2,2000),operation:'delete',data:null},read(3,4000)]],
  ['restore versus restore',[read(2,2000),read(3,4000)],{...read(1,1000),operation:'delete',data:null}],
  ['descriptor changed',[read(2,2000),{...read(3,4000),data:{...read(3,4000).data,file:{...file,bytes:999}}}]],
 ])ok('position policy refuses '+label,!position(readGraph(records,root)));
 g=graph(read(2,2000),read(3,4000));ok('independent creates not resolved by reading clock',!M.documentPositionResolution(g,['x','y']));
 g=readGraph([read(2,2000),read(2,4000)]);ok('clean read merge creates no resolution',!position(g));
 g=readGraph([read(2,2000),read(3,4000)]);g.get('h0').record.entityType='ocr';ok('non-document candidate not resolved',!position(g));
 g=readGraph([read(2,2000),read(3,4000)]);for(const item of g.values())item.record.entityId='non-hash';ok('non-SHA identity not resolved',!position(g));
 for(const a of [2,3,9])for(const b of [1,4,8])for(const clock of [2000,4000]){g=readGraph([read(a,clock),read(b,3000)]);const beforeProjection=Before.evaluator(g).project(['h0','h1']);position(g);ok('reading helper leaves immutable base semantics '+a+'/'+b+'/'+clock,P.canonical(M.evaluator(g).project(['h0','h1']))===P.canonical(beforeProjection));}
 let count=0;for(const x of [base,layout,doc({at:3}),doc({title:'Custom'}),{...base,operation:'delete',data:null}])for(const y of [base,layout,doc({at:2}),doc({title:'Other'})]){
  e=graph(x,y);ok('688 base projection remains byte-identical '+(++count),P.canonical(M.evaluator(e).project(['x','y']))===P.canonical(Before.evaluator(e).project(['x','y'])));
 }
}catch(e){tests.push({name:'unexpected',pass:false,error:e.stack});}
const result={version,pass:tests.filter(t=>t.pass).length,fail:tests.filter(t=>!t.pass).length,tests,errors:[],scope:'Production merge/helper Node invariants and byte-exact688 evaluator compatibility; not browser/native acceptance'};fs.writeFileSync(q+'/merge-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify({pass:result.pass,fail:result.fail,failed:tests.filter(t=>!t.pass)},null,2));if(result.fail)process.exit(1);
