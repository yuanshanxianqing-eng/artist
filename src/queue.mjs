import {readFile,writeFile,mkdir,rename,unlink} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import { spool } from './config.mjs';
import { state, mutate } from './state.mjs';
import { artist, modes, fail, txt, normalizeSettings } from './model.mjs';
import { getObject, putObject, imagePath } from './storage.mjs';
import { checkQuota, generate, payload } from './nai.mjs';
let worker=false;
const getJob=(s,id)=>s.jobs.find(j=>j.id===id);
async function work(){if(worker)return;worker=true;try{while(true){let j=state.jobs.find(j=>j.status==='queued'||j.status==='running');if(!j)break;let t=j.tasks.find(t=>t.status==='pending');if(!t){await mutate(s=>{let x=getJob(s,j.id);x.status=x.tasks.every(y=>y.status==='done'||y.status==='skipped')?'done':'paused'});continue}const jid=j.id,tid=t.id;try{const taskSettings=normalizeSettings({...j.settings,model:t.model||j.settings.model||'full'});await mutate(s=>{let x=getJob(s,jid);if(x.status==='paused')throw fail('已暂停');const task=x.tasks.find(y=>y.id===tid);if(task.status!=='pending')throw Object.assign(fail('已跳过'),{skipped:true});x.status='running';task.status='running'});const file=resolve(spool,tid+'.png');let data=await getObject(imagePath(tid));if(!data){try{data=await readFile(file)}catch(e){if(e.code!=='ENOENT')throw e}if(!data){try{await checkQuota(taskSettings)}catch(e){e.preflight=true;throw e}data=await generate(payload(t.chain||j.chain,t.mode,taskSettings,t.seed));await mkdir(spool,{recursive:true});await writeFile(file,data)}await putObject(imagePath(tid),data,'image/png')}
await mutate(s=>{let x=getJob(s,jid),task=x.tasks.find(y=>y.id===tid),a=artist(s,task.artistId||x.artistId);if(!a)throw fail('归档目标不存在');let [k,label]=modes[task.mode];if(!a.images[k].some(p=>p.id===tid))a.images[k].push({id:tid,filename:`${task.mode}-${task.seed}.png`,seed:String(task.seed),note:'',added:Date.now(),cloud:true,type:'image/png',mode:task.mode,modeLabel:label,chain:task.chain||x.chain,model:taskSettings.model,settings:{...taskSettings},jobId:jid});if(!a.params)a.params=task.chain||x.chain;a.updated=Date.now();a.version++;task.status='done';task.error='';if(x.status!=='paused'&&x.tasks.every(y=>y.status==='done'||y.status==='skipped'))x.status='done'});await unlink(file).catch(()=>{});
}catch(e){if(e.skipped)continue;console.error('Queue task:',e.message);try{await mutate(s=>{let x=getJob(s,jid),task=x.tasks.find(y=>y.id===tid);x.status='paused';x.error=txt(e.message,500);if(task.status!=='done'){task.status=e.preflight?'pending':'uncertain';task.error=x.error}})}catch(e2){console.error('Could not persist queue error:',e2.message);break}}}}finally{worker=false}}

export { worker, getJob, work };
