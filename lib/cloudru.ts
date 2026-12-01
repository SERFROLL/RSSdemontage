const BASE='https://foundation-models.api.cloud.ru/v1';
export class CloudError extends Error{}
export async function cloudRequest(key:string,path:string,body:unknown,form=false){
 if(!key)throw new CloudError('Cloud.ru ещё не подключён. Сообщите администратору.');
 try{
  const response=await fetch(BASE+path,{method:'POST',headers:{Authorization:'Bearer '+key,...(!form?{'Content-Type':'application/json'}:{})},body:form?body as FormData:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  if(!response.ok)throw new CloudError(response.status===429?'Достигнут лимит Cloud.ru. Повторите позже или сообщите администратору.':response.status===401||response.status===403?'Ключ Cloud.ru истёк или не разрешает выбранную модель. Сообщите администратору.':'Cloud.ru временно не отвечает. Повторите вопрос позже.');
  return await response.json();
 }catch(e){if(e instanceof CloudError)throw e;throw new CloudError('Нет ответа от Cloud.ru. Повторите вопрос позже.');}
}
export async function cloudModels(key:string){
 if(!key)return [];
 try{const r=await fetch(BASE+'/models',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error();const data=await r.json();return (data.data||[]).map((m:any)=>String(m.id)).filter((id:string)=>id.length<150);}catch{throw new CloudError('Не удалось получить каталог моделей.');}
}
export async function checkTextModel(key:string,model:string){
 const r=await cloudRequest(key,'/chat/completions',{model,messages:[{role:'user',content:'Ответь: OK'}],max_tokens:20,temperature:0});
 if(!r.choices?.[0]?.message?.content)throw new CloudError('Модель не вернула текстовый ответ.');
 return r.usage;
}
export async function transcribe(key:string,model:string,audio:Blob){
 const form=new FormData();form.append('file',audio,'question.ogg');form.append('model',model);form.append('language','ru');
 const r=await cloudRequest(key,'/audio/transcriptions',form,true);
 if(typeof r.text!=='string'||!r.text.trim())throw new CloudError('Не удалось распознать речь. Отправьте вопрос текстом.');
 return r.text.trim();
}
