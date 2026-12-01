import * as M from './concise-model';
import type {Principal} from './production-domain';
import {z} from 'zod';

const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
export const querySchema=z.object({kind:z.enum(['work','balance','sent','received','variance']),from:day,to:day,warehouses:z.array(z.string()).min(1),materials:z.array(z.string()).default([]),work:z.enum(['dig','extract','wind','strip']).default('strip'),excel:z.boolean().default(false)}).strict();
export type AnalyticsQuery=z.infer<typeof querySchema>;
export function allowedWarehouses(s:M.State,p:Principal){
 if(!s.employees.some(e=>e.id===p.employee&&e.active))throw Error('Сотрудник отключён.');
 // Observers have company statistics, as in the existing statistics screen.
 return s.warehouses.filter(w=>p.admin||p.observer||M.canManageWarehouse(s,w.id,p.employee));
}
export function validateQuery(s:M.State,p:Principal,input:unknown){
 if((input as any)?.kind==='work'&&!(input as any)?.work)throw Error('Укажите вид работы.');
 const q=querySchema.parse(input),allowed=new Set(allowedWarehouses(s,p).map(w=>w.id));
 if(q.from>q.to||q.to>s.today)throw Error('Проверьте период: конечная дата должна быть не позже сегодня.');
 if(q.warehouses.some(w=>!allowed.has(w)))throw Error('Нет доступа к выбранному складу.');
 if(q.materials.some(id=>!s.materials.some(m=>m.id===id)))throw Error('Неизвестный материал.');
 return {...q,warehouses:[...new Set(q.warehouses)]};
}
export function analyticsReport(s:M.State,p:Principal,input:unknown){
 const q=validateQuery(s,p,input),wh=new Set(q.warehouses),mat=(id:string)=>!q.materials.length||q.materials.includes(id),period=(date:string)=>date>=q.from&&date<=q.to;
 const totals=new Map<string,number>(),evidence:{id:string;date:string;description:string}[]=[];
 const add=(label:string,value:number)=>totals.set(label,M.round((totals.get(label)||0)+value));
 const source=(id:string,date:string,description:string)=>evidence.push({id,date,description});
 for(const d of s.documents){
  if(q.kind==='work'&&d.kind==='work'&&d.assignment.work===q.work&&wh.has(d.assignment.warehouse)&&mat(d.assignment.material)&&period(d.date)){
   const v=M.current(d);if(v.mode!=='work')continue;
   const unit=M.works[q.work].unit;
   add(M.works[q.work].name+' · '+M.material(s,d.assignment.material)+' ('+unit+')',v.qty);
   if(q.work==='strip')for(const [i,name] of ['Медь','Свинец','Алюминий'].entries())add(name+' (т)',v.metals?.[i]||0);
   source(d.id,d.date,`${M.warehouse(s,d.assignment.warehouse)}; ${M.works[q.work].name}; ${M.fmt(v.qty,6)} ${unit}; версия ${v.version}`);
  }
  if(['sent','received','variance'].includes(q.kind)&&d.kind==='transfer'&&!d.cancelled){
   const received=q.kind!=='sent',date=received?d.receivedAt:d.date;
   if(!date||!period(date)||!wh.has(received?d.to:d.from))continue;
   const items=d.items.filter(i=>mat(i.material)&&(!received||i.received!==null));if(!items.length)continue;
   for(const i of items){const label=M.material(s,i.material);if(q.kind==='variance'){
    add(label+' · отправлено (т)',i.sent);add(label+' · принято (т)',i.received!);add(label+' · расхождение, принято − отправлено (т)',M.round(i.received!-i.sent));
   }else add(label+' (т)',received?i.received!:i.sent);}
   source(d.id,date,`${M.warehouse(s,d.from)} → ${M.warehouse(s,d.to)}`);
  }
 }
 if(q.kind==='balance'){
  for(const m of M.movements(s).filter(m=>wh.has(m.warehouse)&&mat(m.material)&&m.date<=q.to)){
   add(M.warehouse(s,m.warehouse)+' · '+M.material(s,m.material)+' (т)',m.qty);
   source(m.docId,m.date,`${M.warehouse(s,m.warehouse)}; ${M.material(s,m.material)}; ${M.fmt(m.qty,6)} т`);
  }
 }
 const rows=[...totals].map(([label,value])=>({label,value})),titles={work:M.works[q.work].name,balance:'Остатки на '+q.to,sent:'Отправлено',received:'Подтверждённая приёмка',variance:'Расхождения при приёмке'};
 const unique=[...new Map(evidence.map(e=>[e.id,e])).values()];
 const scope=allowedWarehouses(s,p).filter(w=>wh.has(w.id)).map(w=>w.name).join('; ');
 const text=[titles[q.kind],q.kind==='balance'?'На дату '+q.to:`Период: ${q.from} — ${q.to}`,'Склады: '+scope,
  ...rows.map(r=>`${r.label}: ${M.fmt(r.value,6)}`),!unique.length?'Подтверждённых документов по выбранным условиям нет. Это не подтверждает отсутствие фактических работ.':`Основание: ${unique.length} документов, учтены действующие версии.`,
  q.kind==='work'&&q.work==='strip'?'Количество переработки относится к складу и его учётным документам, а не доказывает личное выполнение работ владельцем склада.':'',
  q.kind==='balance'?'Остатки рассчитаны по движениям на дату; период «с» для остатков не применяется.':''].filter(Boolean).join('\n');
 // Observers may receive aggregate statistics, but not document IDs or details.
 return {query:q,text,rows,evidence:p.observer?[]:unique,documentCount:unique.length};
}
