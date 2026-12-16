import { getObject, putObject } from './storage.mjs';
import { clone, defaultTags, defaults } from './model.mjs';
const statePath='library.json'; let state, lock=Promise.resolve();
const empty=()=>({version:2,rev:0,artists:[],tags:defaultTags,settings:defaults,jobs:[]});
async function load(){let b=await getObject(statePath);if(b){state=JSON.parse(b);if(state.version!==2)throw Error('Unexpected library version');}else {state=empty();await putObject(statePath,Buffer.from(JSON.stringify(state)),'application/json')}let has=false;for(const j of state.jobs)if(j.status==='running'||j.status==='queued'){j.status='paused';j.error='服务曾重启，请检查中断项后手动继续。';for(const t of j.tasks)if(t.status==='running')t.status='uncertain';has=true}if(has){state.rev++;await putObject(statePath,Buffer.from(JSON.stringify(state)),'application/json')}}
async function mutate(fn){const p=lock.then(async()=>{const next=clone(state);const result=fn(next);const day=new Date().toISOString().slice(0,10);if(state.backupDay!==day){await putObject('backups/'+day+'.json',Buffer.from(JSON.stringify(state)),'application/json');next.backupDay=day}next.rev=state.rev+1;await putObject(statePath,Buffer.from(JSON.stringify(next)),'application/json');state=next;return result});lock=p.catch(()=>{});return p}

export { state, load, mutate };
