
const slots=['blank','female','male','pair'], modes={blank:['blank','纯空跑','',[]],female:['female','女生 · 无角色','1girl, solo',[]],femaleRole:['female','女生 · 带角色','1girl, solo',['female']],male:['male','男生 · 无角色','1boy, solo',[]],maleRole:['male','男生 · 带角色','1boy, solo',['male']],pair:['pair','双人 · 无角色','1girl, 1boy',[]],pairRole:['pair','双人 · 带角色','1girl, 1boy',['female','male']]};
const testOrder=['femaleRole','maleRole','pairRole','female','male','pair','blank'];
const orderTests=chosen=>testOrder.filter(mode=>chosen.includes(mode));
const defaultTags=['国风','日漫','韩漫','欧美','平涂','半厚涂','厚涂','细线稿','粗线稿','萌系','成男','少女','华丽','清透','暗黑','高饱和','低饱和','氛围感'];
const defaults={female:'',male:'',negative:'',model:'full',effort:'high',size:'832x1216',steps:28,scale:4,rescale:0,sampler:'k_euler',schedule:'karras',seed:'0',sameSeed:true,repeats:1,quality:'off',furry:false,background:false,transparent:false,textEnabled:false,renderText:'',allowPaid:false,preset:'screenshot'};
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const safeId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x); const txt=(x,n=16000)=>String(x??'').slice(0,n);
const clone=x=>structuredClone(x); const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const artist=(s,id)=>s.artists.find(a=>a.id===id);const newArtist=(id,name)=>({id,name,created:Date.now(),updated:Date.now(),version:0,status:'未测试',role:'',favorite:false,tags:[],note:'',params:'',images:Object.fromEntries(slots.map(k=>[k,[]])),covers:{}});
function normalizeSettings(x){let s={...defaults,...x};for(const k of ['female','male','negative'])s[k]=txt(s[k]);if(!['full','curated'].includes(s.model)||!['high','medium'].includes(s.effort))throw fail('模型或 Effort 无效');if(s.model==='curated')s.effort='high';let dim=String(s.size).match(/^(\d+)x(\d+)$/),[w,h]=dim?dim.slice(1).map(Number):[0,0];if([w,h].some(n=>n<64||n>2048||n%64!==0)||w*h>3145728)throw fail('尺寸须为64的倍数，单边64–2048，总像素不超过3MP');s.steps=Number(s.steps);s.scale=Number(s.scale);s.rescale=Number(s.rescale);s.repeats=Number(s.repeats);if(!Number.isInteger(s.steps)||s.steps<1||s.steps>50||!Number.isFinite(s.scale)||s.scale<1||s.scale>10||!Number.isFinite(s.rescale)||s.rescale<0||s.rescale>1||!Number.isInteger(s.repeats)||s.repeats<1||s.repeats>8)throw fail('生成参数超范围');if(!['k_euler','k_euler_ancestral','k_dpmpp_2m','k_dpmpp_sde','k_dpmpp_2s_ancestral','k_dpmpp_2m_sde','ddim_v3'].includes(s.sampler)||!['karras','native','exponential','polyexponential'].includes(s.schedule))throw fail('不支持的采样设置');s.quality=s.quality===true?'standard':s.quality===false?'off':s.quality;if(!['off','light','standard'].includes(s.quality))throw fail('Quality Tags 无效');for(const k of ['allowPaid','furry','background','transparent','textEnabled','sameSeed'])s[k]=s[k]===true;s.variety=false;s.seed=txt(s.seed,20).trim();if(s.seed!==''&&(!/^\d+$/.test(s.seed)||Number(s.seed)>4294967295))throw fail('Seed 必须为 0–4294967295');if(Number(s.seed)===0)s.seed='0';s.renderText=txt(s.renderText,8000);if(s.textEnabled&&(!s.renderText.trim()||Array.from(s.renderText).length>(s.model==='curated'?374:750)))throw fail('Text Rendering 内容为空或超过模型字数上限');if(s.effort==='medium'){s.steps=14;s.sampler='k_euler_ancestral';s.rescale=0;}return s}
// Extract names without changing the original mixed prompt.
function namesFrom(chain){return [...new Set([...chain.matchAll(/(?:^|[,:\s])artist:\s*([^,\n:]+?)(?=,|::|$)/gi)].map(m=>m[1].trim()).filter(Boolean))]}
const singleChain=n=>`1.3::artist:${n},::`;
const normName=n=>String(n??'').trim().toLowerCase().replace(/^artist:\s*/,'').replace(/[\s_]+/g,' ').trim();
function findTestArtist(state,entry){
  const named=state.artists.filter(a=>normName(a.name)===normName(entry.name));
  const explicit=safeId(entry.artistId)?artist(state,entry.artistId):null;
  const tags=namesFrom(entry.chain);
  const sameSingle=tags.length===1?state.artists.filter(a=>{const old=namesFrom(a.params||'');return old.length===1&&normName(old[0])===normName(tags[0])}):[];
  const candidates=[...new Map([...named,...sameSingle,...(explicit?[explicit]:[])].map(a=>[a.id,a])).values()];
  const target=explicit||named[0]||sameSingle[0]||null;
  return {target,candidates}
}
function completedTest(a,mode,model){
  const k=modes[mode][0];
  return (a.images?.[k]||[]).filter(p=>{
    const actual=p.model||p.settings?.model;
    // Only legacy blank images have an unambiguous test type without a mode.
    const actualMode=p.mode||(k==='blank'?'blank':null);
    return actual===model&&actualMode===mode;
  }).length;
}
function planTests(state,entries,chosen,models,isBatch){
  const blocked=new Set(state.artists.filter(a=>a.status==='无效画师').flatMap(a=>{const tags=namesFrom(a.params||'');return [normName(a.name),...(tags.length===1?[normName(tags[0])]:[])]}));
  const groups=[],skippedArtists=[],duplicates=[];
  for(const entry of entries){
    const {target,candidates}=findTestArtist(state,entry);
    const excluded=namesFrom(entry.chain).filter(n=>blocked.has(normName(n)));
    if(candidates.some(a=>a.status==='无效画师')||excluded.length){if(isBatch){skippedArtists.push(entry.name);continue}throw fail('画师串含全局无效画师：'+(excluded.join('、')||target?.name||entry.name)+'。请移除后再测试，或先恢复档案。',409)}
    const items=[];
    for(const mode of orderTests(chosen))for(const model of models){
      const count=candidates.reduce((sum,a)=>sum+completedTest(a,mode,model),0);
      const item={mode,model,count};
      items.push(item);
      if(count)duplicates.push({name:entry.name,mode,model,count});
    }
    groups.push({entry,target,items});
  }
  return {groups,skippedArtists,duplicates};
}
function batchNames(raw){const names=[];for(let line of txt(raw,50000).split(/\r?\n/)){line=line.trim();if(!line)continue;let name=line.replace(/^artist:\s*/i,'').trim();if(!name||name.length>180||/[:,]/.test(name))throw fail('批量导入每行只填写一个画师名：'+line.slice(0,80));if(!names.some(n=>normName(n)===normName(name)))names.push(name)}if(!names.length||names.length>200)throw fail('每批支持 1–200 位画师');return names}
function price(s){const [w,h]=s.size.split('x').map(Number);return Math.max(2,Math.ceil(1.5*Math.ceil(w*h*(2.951823174884865e-6+5.753298233447344e-7*s.steps))))}
function eligible(s){const [w,h]=s.size.split('x').map(Number);return w*h<=1048576&&s.steps<=28}

export { slots, modes, defaultTags, defaults, fail, safeId, txt, clone, sleep, artist, newArtist, normalizeSettings, namesFrom, singleChain, normName, batchNames, price, eligible, planTests, completedTest, findTestArtist, orderTests };
