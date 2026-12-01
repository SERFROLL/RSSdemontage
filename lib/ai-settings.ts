import {pool} from './production-store';
import {runtime} from './store';
import {z} from 'zod';
export const defaults={enabled:false,textModel:'ai-sage/GigaChat3-10B-A1.8B',audioModel:'openai/whisper-large-v3'};
export const settingsSchema=z.object({enabled:z.boolean(),textModel:z.string().min(3).max(150).regex(/^[a-zA-Z0-9/_.:-]+$/),audioModel:z.literal('openai/whisper-large-v3')}).strict();
export async function aiSettings(){
 const r=await pool().query('SELECT payload FROM operational_ai_settings WHERE id=1');
 return settingsSchema.parse({...defaults,enabled:runtime().CLOUDRU_ENABLED==='true',...r.rows[0]?.payload});
}
export const cloudKey=()=>String(runtime().CLOUDRU_API_KEY||'');
