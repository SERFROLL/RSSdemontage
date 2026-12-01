import {runtime} from './store';
import {sendAccessOnce,telegramAccess} from './bot';
import {pool,row,localNow} from './production-store';
import {limited} from './production-auth';
import {accessMember,openAccountMarkup} from './observer-access';
import {aiSettings,cloudKey} from './ai-settings';
import {transcribe,CloudError} from './cloudru';
import {answerQuestion} from './ai-assistant';
import {workbook} from './xlsx';

export async function assistantMessage(update:any){
 const m=update.message,chat=String(m.from.id),key='ai:'+update.update_id;
 const settings=await aiSettings();
 if(!settings.enabled||!cloudKey()){await sendAccessOnce(key,chat,'ИИ-помощник пока выключен. Откройте учёт или обратитесь к администратору.',openAccountMarkup());return;}
 if(m.text==='/ask'||m.text==='Спросить по учёту'){
  await sendAccessOnce(key,chat,'Напишите вопрос или отправьте голосовое сообщение до 2 минут. Укажите склад или сотрудника и период. Например: «Сколько кабеля переработано на складе Дубовикова за ноябрь 2026 и сколько получено меди?» Для таблицы добавьте «Excel». Помощник только читает учётные данные. Для нового вопроса без контекста: /reset.',openAccountMarkup());return;
 }
 if(m.text==='/reset'){await pool().query('DELETE FROM operational_ai_context WHERE employee=$1',[(await accessMember(chat))?.employee]);await sendAccessOnce(key,chat,'Предыдущий вопрос сброшен. Напишите новый вопрос со складом и периодом.');return;}
 // Claim before paid calls. Duplicate webhook delivery does not call Cloud.ru twice.
 if(!await sendAccessOnce(key,chat,'Проверяю данные учёта…'))return;
 try{
  let member=await accessMember(chat);if(!member)throw Error('Доступ отключён.');
  await limited(pool(),'ai:'+member.employee,20);
  let question=String(m.text||''),seconds=0;
  if(m.voice){
   seconds=Number(m.voice.duration)||0;if(seconds>120||Number(m.voice.file_size)>5*1024*1024)throw Error('Отправьте голосовое сообщение до 2 минут и 5 МБ либо напишите вопрос текстом.');
   const file=await telegramAccess('getFile',{file_id:m.voice.file_id});
   if(!/^voice\/[-a-zA-Z0-9_.\/]+$/.test(file.file_path||''))throw Error('Не удалось получить голосовое сообщение. Отправьте вопрос текстом.');
   let response:Response;try{response=await fetch('https://api.telegram.org/file/bot'+runtime().TELEGRAM_BOT_TOKEN+'/'+file.file_path,{signal:AbortSignal.timeout(15000)});}catch{throw Error('Не удалось загрузить голос. Отправьте вопрос текстом.');}
   if(!response.ok)throw Error('Не удалось загрузить голосовое сообщение.');
   if(Number(response.headers.get('content-length'))>5*1024*1024)throw Error('Голосовое сообщение слишком большое.');
   const bytes=await response.arrayBuffer();if(bytes.byteLength>5*1024*1024)throw Error('Голосовое сообщение слишком большое.');
   question=await transcribe(cloudKey(),settings.audioModel,new Blob([bytes],{type:'audio/ogg'}));
   await pool().query('INSERT INTO operational_ai_usage(employee,model,audio_seconds) VALUES($1,$2,$3)',[member.employee,settings.audioModel,seconds]);
  }
  const prior=(await pool().query('SELECT query FROM operational_ai_context WHERE employee=$1 AND expires_at>now()',[member.employee])).rows[0]?.query;
  const {payload,revision}=await row();const p={employee:member.employee,admin:!!member.is_admin&&!member.is_observer,observer:!!member.is_observer};
  const result=await answerQuestion({...payload,...localNow()},p,question,cloudKey(),settings.textModel,prior);
  await pool().query('INSERT INTO operational_ai_usage(employee,model,prompt_tokens,completion_tokens) VALUES($1,$2,$3,$4)',[p.employee,settings.textModel,result.usage?.prompt_tokens||0,result.usage?.completion_tokens||0]);
  // Recheck both permissions and state after the remote model request.
  member=await accessMember(chat);const latest=await row();
  if(!member||member.employee!==p.employee||!!member.is_observer!==p.observer||(!!member.is_admin&&!member.is_observer)!==p.admin)throw Error('Права доступа изменились. Отправьте вопрос повторно.');
  if(latest.revision!==revision)throw Error('Учётные данные изменились во время расчёта. Повторите вопрос для актуального результата.');
  if('query' in result&&result.query)await pool().query("INSERT INTO operational_ai_context(employee,query,expires_at) VALUES($1,$2,now()+interval '15 minutes') ON CONFLICT(employee) DO UPDATE SET query=EXCLUDED.query,expires_at=EXCLUDED.expires_at",[p.employee,JSON.stringify(result.query)]);
  const evidence='evidence' in result?result.evidence||[]:[];
  const appendix=evidence.length?'\n\nДокументы-основания:\n'+evidence.slice(0,8).map(e=>`${e.date} · ${e.id} · ${e.description}`).join('\n')+(evidence.length>8?'\nПолный перечень — в приложенной таблице.':''):'';
  const text=(m.voice?'Распознано: '+question+'\n\n':'')+result.text+appendix+'\n\nМодель: '+settings.textModel;
  const chunks=text.match(/[\s\S]{1,3500}/g)||[];
  for(let i=0;i<chunks.length;i++)await sendAccessOnce(key+':answer:'+i,chat,chunks[i],i===chunks.length-1?openAccountMarkup():undefined);
  if('query' in result&&result.query&&(result.query.excel||evidence.length>8)){
   const bytes=workbook([{name:'Показатели',rows:[['Показатель','Значение'],...result.rows!.map(r=>[r.label,r.value]),['Период',result.query.from+' — '+result.query.to],['Редакция базы',revision]]},...(evidence.length?[{name:'Основания',rows:[['Документ','Дата','Описание'],...evidence.map(e=>[e.id,e.date,e.description])]}]:[])]);
   const form=new FormData();form.append('chat_id',chat);form.append('document',new Blob([new Uint8Array(bytes)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'uchet.xlsx');
   let ok=false;try{const r=await fetch('https://api.telegram.org/bot'+runtime().TELEGRAM_BOT_TOKEN+'/sendDocument',{method:'POST',body:form,signal:AbortSignal.timeout(15000)});ok=r.ok&&(await r.json()).ok;}catch{}
   if(!ok)await sendAccessOnce(key+':file-error',chat,'Ответ рассчитан, но таблицу доставить не удалось. Повторите запрос с указанием «Excel».');
  }
 }catch(e){await sendAccessOnce(key+':error',chat,e instanceof CloudError?e.message:/^(Отправьте|Не удалось|Голосовое|Доступ|Права|Учётные|Вопрос|Слишком)/.test((e as Error).message)?(e as Error).message:'Не удалось подготовить отчёт. Повторите вопрос позже.');}
}
