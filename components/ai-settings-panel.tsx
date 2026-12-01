'use client';
import {useEffect,useState} from 'react';
import {Button} from './ui/button';
export function AiSettingsPanel(){
 const [diagnostic,setDiagnostic]=useState('');
 const [settings,setSettings]=useState({enabled:false,textModel:'ai-sage/GigaChat3-10B-A1.8B',audioModel:'openai/whisper-large-v3'}),[configured,setConfigured]=useState(false),[models,setModels]=useState<string[]>([]),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[usage,setUsage]=useState<any[]>([]);
 async function api(body?:unknown){const r=await fetch('/api/operational/ai',{method:body?'POST':'GET',credentials:'same-origin',headers:{'Content-Type':'application/json','x-telegram-init-data':window.Telegram?.WebApp.initData||''},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(60000)});const data=await r.json();if(!r.ok)throw Error(data.error||'Не удалось выполнить запрос.');return data;}
 useEffect(()=>{void api().then(d=>{setSettings(d.settings);setConfigured(d.configured);setUsage(d.usage)}).catch(e=>setStatus(e.message));},[]);
 async function action(kind:string){setBusy(true);setStatus('');try{const r=await api({action:kind,settings,question});if(kind==='models')setModels(r.models);else if(kind==='preview'){setAnswer(r.text+('\n\n'+(r.evidence||[]).map((e:any)=>e.date+' · '+e.id+' · '+e.description).join('\n')));setDiagnostic(JSON.stringify(r.diagnostic||[],null,2));}setStatus(kind==='save'?'Настройки сохранены. Новые вопросы используют выбранную модель.':kind==='check'?'Подключение к текстовой модели проверено.':'Готово.');}catch(e){setStatus((e as Error).message)}finally{setBusy(false)}}
 return <details className="c-card"><summary><strong>ИИ-помощник · модели и подключение</strong></summary><div className="c-form">
 <p>{configured?'Ключ Cloud.ru установлен на сервере.':'Ключ Cloud.ru ещё не установлен на сервере.'}</p>
 <label><input type="checkbox" checked={settings.enabled} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/> Включить вопросы по учёту в Telegram для сотрудников с доступом</label>
 <label>Основная модель<input className="c-input" list="ai-models" value={settings.textModel} onChange={e=>setSettings({...settings,textModel:e.target.value})}/></label><datalist id="ai-models">{models.map(id=><option key={id} value={id}/>)}</datalist>
 <Button variant="outline" disabled={busy||!configured} onClick={()=>void action('models')}>Получить каталог моделей</Button>
 <p>Распознавание речи: {settings.audioModel}. Каталог может содержать модели, не разрешённые ключу. Перед сохранением выполняется пробный платный запрос к выбранной текстовой модели.</p>
 <p>Модель общая для сотрудников, доступ к складам проверяется отдельно. Смена действует со следующего вопроса. Денежный лимит и срок ключа задаются в Cloud.ru; здесь они не изменяются.</p>
 <div className="c-actions"><Button disabled={busy||!configured} onClick={()=>void action('check')}>Проверить подключение</Button><Button disabled={busy||!configured} onClick={()=>void action('save')}>Сохранить</Button></div>
 <label>Проверочный вопрос<input className="c-input" value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Переработка Дубовикова за ноябрь 2026"/></label><Button disabled={busy||!configured||!question.trim()} onClick={()=>void action('preview')}>Проверить ответ по базе</Button>
 {status&&<p role="status">{status}</p>}{answer&&<pre style={{whiteSpace:'pre-wrap'}}>{answer}</pre>}{diagnostic&&<details><summary>Диагностика разбора вопроса · для администратора</summary><pre style={{whiteSpace:'pre-wrap'}}>{diagnostic}</pre></details>}
 <p>Потребление за текущий месяц (успешные запросы помощника; окончательные списания смотрите в Cloud.ru):</p>{usage.map(u=><p key={u.model}>{u.model}: запросов {u.requests}, входных токенов {u.input}, выходных {u.output}, аудио {u.audio_seconds} с.</p>)}
 <p>В боте: /ask — инструкция, /reset — сброс предыдущего вопроса. Можно написать вопрос обычным сообщением или прислать голос до двух минут. Для выгрузки добавьте «Excel».</p>
 </div></details>;
}
