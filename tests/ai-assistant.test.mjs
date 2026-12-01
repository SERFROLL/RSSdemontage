import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),cache={};
function load(name){if(cache[name])return cache[name];const module={exports:{}};cache[name]=module.exports;new Function('require','module','exports',ts.transpileModule(readFileSync('lib/'+name+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>id.startsWith('./')?load(id.slice(2)):require(id),module,module.exports);return cache[name]=module.exports;}
const {analyticsReport,validateQuery}=load('ai-reports');
const base={version:7,today:'2026-12-01',hour:12,employees:[{id:'a',name:'А',active:true},{id:'b',name:'Б',active:true}],warehouses:[{id:'wa',name:'А',owner:'a',pid:'1',kind:'master'},{id:'wb',name:'Б',owner:'b',pid:'2',kind:'master'}],materials:[{id:'c',name:'Кабель',kind:'cable'}],replacements:[],pids:[],tasks:[],assignments:[],documents:[],generated:[],measurements:[],standards:[],templates:[]};
const p={employee:'a',admin:false},query={kind:'work',work:'strip',from:'2026-11-01',to:'2026-11-30',warehouses:['wa'],materials:[],excel:false};
const work=(id,warehouse,versions)=>({id,kind:'work',date:'2026-11-20',taskId:id,assignment:{id,warehouse,material:'c',work:'strip',active:true},versions});
const v=(qty,mode='work')=>({version:1,qty,mode,metals:[qty*.2,qty*.1,0],actor:'a',at:'',reason:'',crew:[],rate:0,norm:[]});
test('Processing counts current versions once and excludes idle, other warehouses and cancelled history',()=>{
 const s={...base,documents:[work('1','wa',[v(10),{...v(4),version:2}]),work('2','wa',[v(8,'idle')]),work('3','wb',[v(100)])]};
 const r=analyticsReport(s,p,query);assert.equal(r.rows[0].value,4);assert.equal(r.rows[1].value,.8);assert.equal(r.documentCount,1);assert.equal(r.evidence[0].id,'1');
});
test('Warehouse permissions enforced independently of model and active delegation works',()=>{
 assert.throws(()=>validateQuery(base,p,{...query,warehouses:['wb']}),/доступа/);
 assert.doesNotThrow(()=>validateQuery({...base,replacements:[{warehouse:'wb',deputy:'a',active:true}]},p,{...query,warehouses:['wb']}));
 assert.throws(()=>validateQuery(base,p,{...query,to:'2026-02-30'}));
 assert.throws(()=>validateQuery(base,p,{...query,to:'2027-01-01'}));
});
test('Receipt uses actual receipt date and excludes pending and cancelled transfers',()=>{
 const transfer={id:'t',kind:'transfer',date:'2026-10-01',from:'wb',to:'wa',actor:'b',weights:[],reason:'',items:[{material:'c',sent:10,received:9}],receivedAt:'2026-11-20'};
 const s={...base,documents:[transfer,{...transfer,id:'cancel',cancelled:true},{...transfer,id:'pending',receivedAt:undefined,items:[{material:'c',sent:10,received:null}]}]};
 const r=analyticsReport(s,p,{...query,kind:'variance'});assert.equal(r.rows[2].value,-1);assert.equal(r.documentCount,1);
});
test('Observers get totals without document details; disabled employees get nothing',()=>{
 const s={...base,documents:[work('secret-doc','wa',[v(2)])]};
 const r=analyticsReport(s,{...p,observer:true},query);assert.equal(r.rows[0].value,2);assert.deepEqual(r.evidence,[]);assert.ok(!JSON.stringify(r).includes('secret-doc'));
 assert.throws(()=>analyticsReport({...s,employees:[]},p,query),/отключён/);
});
test('Provider errors do not expose secrets; model tool cannot select unauthorized warehouse',async()=>{
 const old=globalThis.fetch;const {cloudRequest}=load('cloudru'),{answerQuestion}=load('ai-assistant');
 try{globalThis.fetch=async()=>{throw Error('secret-token')};await assert.rejects(cloudRequest('secret-token','/chat/completions',{}),e=>!e.message.includes('secret-token'));
 globalThis.fetch=async()=>Response.json({choices:[{message:{tool_calls:[{function:{name:'read_accounting_report',arguments:JSON.stringify({report:'strip',from:query.from,to:query.to,warehouses:['wb'],materials:[],excel:false})}}]}}]});
 await assert.rejects(answerQuestion(base,p,'Чужой склад','key','model'),/доступный склад/);
 }finally{globalThis.fetch=old;}
});
test('Single report type determines work; output metals do not filter out input cable',async()=>{
 const old=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({choices:[{message:{tool_calls:[{function:{name:'read_accounting_report',arguments:JSON.stringify({report:'strip',from:query.from,to:query.to,warehouses:['wa'],materials:['copper']})}}]}}]});
  const s={...base,materials:[...base.materials,{id:'copper',name:'Медь',kind:'metal'}],documents:[work('1','wa',[v(10)])]};
  const r=await load('ai-assistant').answerQuestion(s,p,'Переработка и медь','key','model');
  assert.equal(r.query.work,'strip');assert.deepEqual(r.query.materials,[]);assert.equal(r.rows[0].value,10);assert.equal(r.rows[1].value,2);
 }finally{globalThis.fetch=old;}
});
