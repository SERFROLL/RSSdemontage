// Explicit paid smoke test, never part of CI. Uses synthetic data only.
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),cache={};
function load(name){if(cache[name])return cache[name];const m={exports:{}};cache[name]=m.exports;new Function('require','module','exports',ts.transpileModule(readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>id.startsWith('./')?load(id.slice(2)):require(id),m,m.exports);return cache[name]=m.exports;}
const s={version:7,today:'2026-12-01',hour:12,employees:[{id:'test',name:'Дубовиков Тест',active:true}],warehouses:[{id:'test-warehouse',name:'Тестовый склад Дубовикова',owner:'test',pid:'',kind:'master'}],materials:[{id:'test-cable',name:'Тестовый кабель',kind:'cable'}],replacements:[],pids:[],tasks:[],assignments:[],generated:[],measurements:[],standards:[],templates:[],documents:[{id:'test-document',kind:'work',date:'2026-11-20',taskId:'test-task',assignment:{id:'test-assignment',warehouse:'test-warehouse',material:'test-cable',work:'strip',active:true},versions:[{version:1,qty:10,mode:'work',metals:[2,1,0],actor:'test',at:'',reason:'',crew:[],rate:0,norm:[]}]}]};
// Catalog-shaped fixture: operational quantities remain synthetic.
if(process.argv.includes('--catalog')){
 const owners=['Казарян Евгений Валерьевич','Пищальский Андрей Алексеевич','Кечаев Дмитрий Анатольевич','Фокин Дмитрий Игоревич','Дубовиков Владимир Анатольевич','Савельев Николай Александрович'];
 const entries=[[0,'095386'],[1,'095427'],[2,'Основной склад'],[3,'Склад реализации'],[4,'Склад мастера разделки'],[5,'095357'],...[ '095357','095309','095343','095320','095319','095312','095311','095310','095399','095308','095307'].map(pid=>[0,pid]),[1,'095413'],[1,'095412']];
 s.employees=owners.map((name,i)=>({id:'E'+i,name,active:true}));
 s.warehouses=entries.map(([i,pid],j)=>({id:'W'+String(j+1).padStart(3,'0'),name:owners[i]+' · '+(/^\d/.test(pid)?'ПИД'+pid:pid),owner:'E'+i,pid:/^\d/.test(pid)?pid:'',kind:'master'}));
 s.materials=['МКСБ 4х4х1,2','МКБ 4х4х1,2','МКСБпШп 4х4х1,2','МКСАБп 4х4х1,2','МКСАБпШп 4х4х1,2'].map((name,i)=>({id:['M004','M005','M007','M008','M009'][i],name,kind:'cable'}));
 s.materials.push(...['copper','lead','aluminium'].map((id,i)=>({id,name:['Медь','Свинец','Алюминий'][i],kind:'metal'})));
 s.documents[0].assignment.warehouse='W005';s.documents[0].assignment.material='M007';
}
try{
 if(process.argv.includes('--voice')){
  const audio=readFileSync(new URL('../../work/cloudru-test-voice.wav',import.meta.url));
  const text=await load('cloudru').transcribe(process.env.CLOUDRU_API_KEY,'openai/whisper-large-v3',new Blob([audio],{type:'audio/wav'}));
  assert.match(text,/кабел|ноябр/i);console.log(JSON.stringify({voice:true,recognized:text}));
 }
 const r=await load('ai-assistant').answerQuestion(s,{employee:process.argv.includes('--catalog')?'E3':'test',admin:true},'Сколько кабеля переработал Дубовиков за ноябрь 2026 и сколько меди, свинца и алюминия получено? Дай Excel.',process.env.CLOUDRU_API_KEY,'ai-sage/GigaChat3-10B-A1.8B',undefined,value=>console.log(JSON.stringify({diagnostic:value})));
 assert.equal(r.query?.kind,'work');assert.equal(r.query.work,'strip');assert.equal(r.query.from,'2026-11-01');assert.equal(r.query.to,'2026-11-30');assert.equal(r.rows[0].value,10);assert.equal(r.rows[1].value,2);assert.equal(r.evidence[0].id,'test-document');
 console.log(JSON.stringify({ok:true,scenario:'Cloud.ru live request + synthetic processing + document evidence',query:r.query,usage:r.usage}));
}catch(e){console.error('Live Cloud.ru check failed:',e.name,String(e.message).replaceAll(process.env.CLOUDRU_API_KEY||'__absent__','[redacted]').slice(0,600));process.exitCode=1;}
