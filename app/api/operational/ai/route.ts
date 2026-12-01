import {authenticate,limited} from '@/lib/production-auth';
import {pool,row,localNow,errorResponse} from '@/lib/production-store';
import {requireSameOrigin} from '@/lib/session';
import {aiSettings,cloudKey,settingsSchema} from '@/lib/ai-settings';
import {checkTextModel,cloudModels} from '@/lib/cloudru';
import {answerQuestion} from '@/lib/ai-assistant';
export async function GET(request:Request){try{
 const p=await authenticate(request);if(!p.admin)throw Object.assign(Error('Требуются права администратора.'),{status:403});
 const usage=(await pool().query("SELECT model,sum(prompt_tokens)::bigint AS input,sum(completion_tokens)::bigint AS output,sum(audio_seconds)::bigint AS audio_seconds,count(*)::integer AS requests FROM operational_ai_usage WHERE created_at>=date_trunc('month',now()) GROUP BY model")).rows;
 return Response.json({settings:await aiSettings(),configured:!!cloudKey(),usage},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return errorResponse(e);}}
export async function POST(request:Request){try{
 requireSameOrigin(request);const p=await authenticate(request);if(!p.admin)throw Object.assign(Error('Требуются права администратора.'),{status:403});
 await limited(pool(),'ai-settings:'+p.employee,30);
 const raw=await request.text();if(raw.length>8000)throw Error('Слишком большой запрос.');const input=JSON.parse(raw);
 if(input.action==='models')return Response.json({models:await cloudModels(cloudKey())},{headers:{'Cache-Control':'no-store'}});
 if(input.action==='preview'){
  const settings=await aiSettings(),s=(await row()).payload;
  const diagnostic:unknown[]=[];let result;
  try{result=await answerQuestion({...s,...localNow()},p,String(input.question||''),cloudKey(),settings.textModel,undefined,value=>diagnostic.push(value));}
  catch(e){return Response.json({text:(e as Error).message,diagnostic},{headers:{'Cache-Control':'no-store'}});}
  await pool().query('INSERT INTO operational_ai_usage(employee,model,prompt_tokens,completion_tokens) VALUES($1,$2,$3,$4)',[p.employee,settings.textModel,result.usage?.prompt_tokens||0,result.usage?.completion_tokens||0]);
  return Response.json({...result,diagnostic},{headers:{'Cache-Control':'no-store'}});
 }
 const settings=settingsSchema.parse(input.settings);
 if(settings.enabled||input.action==='check')await checkTextModel(cloudKey(),settings.textModel);
 if(input.action==='save')await pool().query('INSERT INTO operational_ai_settings(id,payload,updated_by) VALUES(1,$1,$2) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload,updated_by=EXCLUDED.updated_by,updated_at=now()',[JSON.stringify(settings),p.employee]);
 else if(input.action!=='check')throw Error('Неизвестное действие.');
 return Response.json({ok:true,settings},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return errorResponse(e);}}
