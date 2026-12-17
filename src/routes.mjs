import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {createHash,randomUUID,randomInt,randomBytes} from 'node:crypto';
import sharp from 'sharp';
import {PORT,local,mock,token} from './config.mjs';
import {state,load,mutate} from './state.mjs';
import {fail,txt,slots,safeId,artist,newArtist,normalizeSettings,modes,batchNames,singleChain,namesFrom,normName,planTests} from './model.mjs';
import {getObject,putObject,imagePath,imageType} from './storage.mjs';
import {quota} from './nai.mjs';
import {thumb,cleanDownload} from './thumbs.mjs';
import {worker,getJob,work} from './queue.mjs';
import {auth,body,json,publicState,send} from './http.mjs';
const staticPaths=new Set(["/css/app.css", "/js/core.js", "/js/cloud.js", "/js/quota.js", "/js/library.js", "/js/gallery.js", "/js/backup.js", "/js/workbench.js", "/js/parameters.js", "/js/queue.js", "/js/main.js"]);


/* Read-only, explicitly granted gallery review. Grants exist only in this process,
 * expire after 30 minutes, and cannot authenticate any other route. */
const reviewGrants=new Map(), reviewTTL=30*60*1000, reviewPageSize=12;
const reviewHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; img-src 'self' blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
const escReview=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reviewLabels={female:'女生单人',male:'男生单人',pair:'双人',blank:'空跑'};
function reviewHtml(res,title,content){
  res.writeHead(200,{...reviewHeaders,'Content-Type':'text/html; charset=utf-8'});
  return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escReview(title)+'</title><style>body{font:15px system-ui,sans-serif;background:#f6f7fa;color:#263044;max-width:980px;margin:24px auto;padding:0 16px}h1{font-size:24px}label{display:block;margin:12px 0}button,select,input{font:inherit;padding:8px;max-width:100%}button{cursor:pointer}a{color:#345da7}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px}article{background:white;padding:8px;border:1px solid #ddd;border-radius:8px;overflow-wrap:anywhere}img{display:block;width:100%;aspect-ratio:2/3;object-fit:contain;background:#eef0f3}small{display:block;color:#667}#result{overflow-wrap:anywhere}nav{margin:16px 0}button{margin:4px}</style>'+content+'</html>');
}
function expireReviews(){for(const [k,v] of reviewGrants)if(v.expires<=Date.now())reviewGrants.delete(k)}
function reviewRows(opts){
  const kind=Object.hasOwn(reviewLabels,opts.slot)?opts.slot:'all';
  const wanted=kind==='all'?['female','male','pair','blank']:[kind];
  const rows=[];
  for(const a of state.artists){
    if(!opts.invalid&&a.status==='无效画师')continue;
    if(opts.favorites&&!a.favorite)continue;
    if(opts.tag&&!(a.tags||[]).includes(opts.tag))continue;
    for(const slot of wanted){
      const candidates=(a.images?.[slot]||[]).filter(p=>p.cloud===true&&safeId(p.id)&&(opts.model==='full'||opts.model==='curated'?(p.model||p.settings?.model)===opts.model:true));
      const selected=opts.every?candidates:[candidates.find(p=>p.id===a.covers?.[slot])||candidates[candidates.length-1]].filter(Boolean);
      for(const p of selected)rows.push({id:p.id,artistId:a.id,name:String(a.name||''),slot,model:p.model||p.settings?.model||'unknown',tags:(a.tags||[]).map(String)});
    }
  }
  return rows;
}
function reviewAdmin(res){
  const tagOptions=(state.tags||[]).map(t=>'<option value="'+escReview(t)+'">'+escReview(t)+'</option>').join('');
  return reviewHtml(res,'图库只读授权','<h1>图库只读授权 / AI 分析</h1><p><a href="/">返回画师档案</a></p><p>主动生成后才会开放所选范围，30 分钟有效。任何持有链接的人都可读取授权范围，请只发给你信任的人。重启或撤销后链接失效。图片为重新编码的预览图，不含原始生成元数据，不提供画师串、密钥、角色词、负面词或修改权限。</p><label>图位 <select id="slot"><option value="female">女生单人</option><option value="male">男生单人</option><option value="pair">双人</option><option value="blank">空跑</option><option value="all">全部图位</option></select></label><label>模型 <select id="model"><option value="all">全部模型</option><option value="full">V5 Full</option><option value="curated">V5 Curated</option></select></label><label>标签 <select id="tag"><option value="">不限</option>'+tagOptions+'</select></label><label><input type="checkbox" id="favorites"> 仅收藏</label><label><input type="checkbox" id="invalid"> 包含无效画师</label><label><input type="checkbox" id="every"> 每个图位全部图片（默认每位每图位一张）</label><button id="grant">生成临时只读链接</button><button id="revoke">撤销全部授权</button><p id="result" role="status"></p><p id="links"></p><script>const $=id=>document.getElementById(id);async function act(action){const result=$("result"),links=$("links");result.textContent="处理中…";links.replaceChildren();try{const r=await fetch("/api/gallery-review/"+action,{method:"POST",headers:{"Content-Type":"application/json","X-Atlas-Request":"1"},body:JSON.stringify({slot:$("slot").value,model:$("model").value,tag:$("tag").value,favorites:$("favorites").checked,invalid:$("invalid").checked,every:$("every").checked})});const x=await r.json();if(!r.ok)throw Error(x.error||r.status);if(action==="revoke"){result.textContent="全部链接已撤销。";return}const url=new URL(x.path,location.origin).href;result.textContent="已授权 "+x.count+" 张预览图。链接 30 分钟有效。";const a=document.createElement("a");a.href=url;a.textContent="打开只读图库 / 下载拼图";links.append(a,document.createElement("br"));const b=document.createElement("button");b.textContent="复制授权链接";b.onclick=async()=>{try{await navigator.clipboard.writeText(url);result.textContent="已复制授权链接。"}catch{prompt("复制链接",url)}};links.append(b);const input=document.createElement("input");input.readOnly=true;input.value=url;input.style.width="95%";links.append(input)}catch(e){result.textContent="操作失败："+e.message}}$("grant").onclick=()=>act("grant");$("revoke").onclick=()=>{if(confirm("撤销全部临时只读授权？"))act("revoke")};</script>');
}
function reviewGallery(res,grant,path,page){
  const total=Math.max(1,Math.ceil(grant.rows.length/reviewPageSize));
  const p=Math.min(total,Math.max(1,page||1));
  const rows=grant.rows.slice((p-1)*reviewPageSize,p*reviewPageSize);
  const nav='<nav>'+(p>1?'<a href="?page='+(p-1)+'">上一页</a> · ':'')+'第 '+p+' / '+total+' 页'+(p<total?' · <a href="?page='+(p+1)+'">下一页</a>':'')+'</nav>';
  const cards=rows.map((r,i)=>'<article data-label="'+escReview(r.name+' · '+reviewLabels[r.slot]+' · '+r.model)+'"><img src="'+path+'/image/'+encodeURIComponent(r.id)+'" alt="'+escReview(r.name)+'"><strong>'+((p-1)*reviewPageSize+i+1)+'. '+escReview(r.name)+'</strong><small>'+escReview(reviewLabels[r.slot]+' · '+r.model)+'</small><small>'+escReview(r.tags.join(' / '))+'</small></article>').join('');
  return reviewHtml(res,'只读画师图库','<h1>只读画师图库</h1><p>授权 '+grant.rows.length+' 张预览图。有效至 '+escReview(new Date(grant.expires).toISOString())+' (UTC)。</p><p><a href="'+path+'/index.json?page='+p+'">本页 JSON</a> · <button id="sheet">下载本页 AI 分析拼图</button></p><p id="status" role="status"></p>'+nav+'<main>'+cards+'</main>'+nav+'<script>document.getElementById("sheet").onclick=async()=>{const s=document.getElementById("status"),items=[...document.querySelectorAll("article")];try{if(!items.length)throw Error("没有图片");s.textContent="正在整理拼图…";const c=document.createElement("canvas"),cols=3,w=400,h=590;c.width=cols*w;c.height=Math.ceil(items.length/cols)*h;const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);for(let i=0;i<items.length;i++){const el=items[i],im=el.querySelector("img");await im.decode();const x=i%cols*w,y=Math.floor(i/cols)*h,ratio=Math.min((w-16)/im.naturalWidth,(h-76)/im.naturalHeight),iw=im.naturalWidth*ratio,ih=im.naturalHeight*ratio;ctx.drawImage(im,x+(w-iw)/2,y+8,iw,ih);ctx.fillStyle="#222";ctx.font="17px sans-serif";const title=el.querySelector("strong").textContent;ctx.fillText(title.slice(0,40),x+8,y+h-48,w-16);ctx.font="14px sans-serif";ctx.fillText(el.querySelector("small").textContent,x+8,y+h-24,w-16)}const a=document.createElement("a");a.download="artist-review-page-'+p+'.png";a.href=c.toDataURL("image/png");a.click();s.textContent="拼图已生成，可以上传给 ChatGPT 分析。"}catch(e){s.textContent="拼图失败："+e.message}}</script>');
}
async function handleReview(req,res,u,p,m){
  if(p==='/gallery-review'||p.startsWith('/api/gallery-review/')){
    if(!auth(req))return send(res,401,{error:'请登录私人工作台'},{'WWW-Authenticate':'Basic realm="Artist Atlas", charset="UTF-8"'});
    if(p==='/gallery-review'&&m==='GET')return reviewAdmin(res);
    if(m!=='POST'||req.headers['x-atlas-request']!=='1')return send(res,403,{error:'拒绝操作'},reviewHeaders);
    expireReviews();
    if(p==='/api/gallery-review/revoke'){reviewGrants.clear();return send(res,200,{ok:true},reviewHeaders)}
    if(p==='/api/gallery-review/grant'){
      const opts=await json(req);if(!opts||typeof opts!=='object')throw fail('授权范围无效');
      const rows=reviewRows(opts);if(!rows.length)throw fail('该范围没有可用图片');
      if(rows.length>12000)throw fail('图片过多，请缩小授权范围');
      if(reviewGrants.size>=8)throw fail('授权数量过多，请先撤销旧链接');
      const id=randomBytes(24).toString('base64url');const expires=Date.now()+reviewTTL;
      reviewGrants.set(id,{expires,rows,ids:new Set(rows.map(r=>r.id))});
      return send(res,200,{path:'/review/'+id,count:rows.length,expires},reviewHeaders);
    }
    return send(res,404,{error:'未找到'},reviewHeaders);
  }
  if(!p.startsWith('/review/'))return false;
  if(m!=='GET')return send(res,405,{error:'只读接口'},reviewHeaders);
  expireReviews();
  const match=p.match(/^\/review\/([A-Za-z0-9_-]{32})(?:\/(index\.json|image\/([A-Za-z0-9_-]{1,100})))?$/);
  const grant=match&&reviewGrants.get(match[1]);
  if(!grant)return send(res,404,{error:'链接无效或授权已过期'},reviewHeaders);
  const path='/review/'+match[1],page=Math.max(1,Math.min(Math.ceil(grant.rows.length/reviewPageSize),parseInt(u.searchParams.get('page')||'1',10)||1));
  if(match[2]==='index.json')return send(res,200,{expires:grant.expires,total:grant.rows.length,page,pageSize:reviewPageSize,images:grant.rows.slice((page-1)*reviewPageSize,page*reviewPageSize).map(r=>({name:r.name,slot:r.slot,model:r.model,tags:r.tags,image:path+'/image/'+r.id}))},reviewHeaders);
  if(match[3]){
    const id=match[3];if(!grant.ids.has(id))return send(res,404,{error:'图片不在授权范围'},reviewHeaders);
    const b=await getObject(imagePath(id));if(!b)return send(res,404,{error:'图片不存在'},reviewHeaders);
    const data=await sharp(b,{limitInputPixels:20000000}).rotate().resize({width:720,height:960,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();
    res.writeHead(200,{...reviewHeaders,'Content-Type':'image/webp','Content-Length':data.length});return res.end(data);
  }
  return reviewGallery(res,grant,path,page);
}

const index=Buffer.from((await readFile(new URL('../public/index.html',import.meta.url),'utf8')).replace('<span id="cloudState"','<a href="/gallery-review" style="font-size:13px;padding:8px">图库只读授权</a><span id="cloudState"'));await load();
http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost'),p=u.pathname,m=req.method;if(p==='/health'){return send(res,200,{ok:true})}if(p==='/gallery-review'||p.startsWith('/api/gallery-review/')||p.startsWith('/review/'))return await handleReview(req,res,u,p,m);if(!auth(req))return send(res,401,{error:'请登录私人工作台'},{'WWW-Authenticate':'Basic realm="Artist Atlas", charset="UTF-8"'});if(m!=='GET'&&req.headers['x-atlas-request']!=='1')throw fail('缺少请求校验',403);if(p==='/'&&m==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});return res.end(index)}if(m==='GET'&&staticPaths.has(p)){const asset=await readFile(new URL('../public'+p,import.meta.url));res.writeHead(200,{'Content-Type':p.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(asset)}if(p==='/api/state'&&m==='GET')return send(res,200,publicState());
if(p==='/api/quota'&&m==='GET'){const q=await quota(u.searchParams.get('refresh')==='1');return send(res,200,q)}
if(p==='/api/param-preset'&&m==='PUT'){const s=normalizeSettings(await json(req));await mutate(x=>{x.paramPreset=s});return send(res,200,publicState())}
if(p==='/api/settings'&&m==='PUT'){const s=normalizeSettings(await json(req));await mutate(x=>{x.settings=s});return send(res,200,publicState())}
if(p==='/api/tags'&&m==='PUT'){const v=await json(req);if(!Array.isArray(v.tags))throw fail('标签无效');await mutate(s=>{s.tags=[...new Set(v.tags.map(t=>txt(t,40)).filter(Boolean))];for(const a of s.artists){const next=a.tags.filter(t=>s.tags.includes(t));if(next.length!==a.tags.length){a.tags=next;a.version++}}});return send(res,200,publicState())}
let match=p.match(/^\/api\/images\/([a-zA-Z0-9_-]{1,100})$/);if(match){const id=match[1];if(m==='PUT'){const b=await body(req,32*1024*1024),type=imageType(b);const old=await getObject(imagePath(id));if(old&&!old.equals(b))throw fail('图片 ID 冲突',409);if(!old)await putObject(imagePath(id),b,type);return send(res,200,{id,type})}if(m==='GET'){if(u.searchParams.get('clean')==='1'){const b=await cleanDownload(id);res.writeHead(200,{'Content-Type':'image/png','Content-Length':b.length,'Content-Disposition':'attachment; filename="share-clean.png"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(b)}if(u.searchParams.get('thumb')==='1'||u.searchParams.get('preview')==='1'){const t=await thumb(id,u.searchParams.get('preview')==='1');if(t.signed){res.writeHead(302,{'Location':t.signed,'Cache-Control':'private, max-age=600','Referrer-Policy':'no-referrer'});return res.end()}if(t.data){res.writeHead(200,{'Content-Type':'image/webp','Content-Length':t.data.length,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(t.data)}throw fail('预览图不可用',502)}const b=await getObject(imagePath(id));if(!b)throw fail('图片不存在',404);res.writeHead(200,{'Content-Type':imageType(b),'Content-Length':b.length,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(b)}}
match=p.match(/^\/api\/artists\/([a-zA-Z0-9_-]{1,100})$/);if(match){const id=match[1];if(m==='DELETE'){await mutate(s=>{if(s.jobs.some(j=>(j.artistId===id||j.tasks.some(t=>t.artistId===id&&['pending','running','uncertain'].includes(t.status)))&&['queued','running','paused'].includes(j.status)))throw fail('先完成或取消该画师的测试队列',409);s.artists=s.artists.filter(a=>a.id!==id)});return send(res,200,publicState())}if(m==='PUT'){const a=await json(req);if(a.id!==id||!txt(a.name,180).trim()||!a.images||!Array.isArray(a.tags))throw fail('档案无效');for(const k of slots){if(!Array.isArray(a.images[k])||a.images[k].some(p=>!safeId(p.id)||p.cloud!==true))throw fail('图片记录无效')}await mutate(s=>{const old=artist(s,id);if(old&&old.version!==a.version)throw fail('档案在其他页面或队列中已更新，请刷新后重试',409);if(s.artists.some(x=>x.id!==id&&x.name.trim().toLowerCase().replace(/^artist:\s*/,'')===a.name.trim().toLowerCase().replace(/^artist:\s*/,'')))throw fail('同名档案已存在',409);const next={...a,name:txt(a.name,180),version:(old?.version??0)+1,updated:Date.now()};s.artists=old?s.artists.map(x=>x.id===id?next:x):[...s.artists,next];s.tags=[...new Set([...s.tags,...a.tags])]});return send(res,200,publicState())}}
if(p==='/api/artists/tag-changes'&&m==='POST'){const v=await json(req);if(!Array.isArray(v.changes)||!v.changes.length||v.changes.length>1000||v.changes.some(op=>!op||!safeId(op.id)||typeof op.tag!=='string'||!op.tag.trim()||op.tag.trim().length>40||typeof op.selected!=='boolean'))throw fail('标签操作无效');const ids=[...new Set(v.changes.map(op=>op.id))];const result=await mutate(s=>{const byId=new Map(s.artists.filter(a=>ids.includes(a.id)).map(a=>[a.id,a]));if(byId.size!==ids.length)throw fail('部分画师已不存在，请刷新',409);const changed=new Set();for(const op of v.changes){const a=byId.get(op.id),tag=op.tag.trim();if(op.selected&&!s.tags.includes(tag)&&!a.tags.includes(tag))throw fail('标签不存在，请刷新',409);const next=op.selected?[...new Set([...a.tags,tag])]:a.tags.filter(t=>t!==tag);if(next.length!==a.tags.length){a.tags=next;changed.add(a.id)}}for(const id of changed){const a=byId.get(id);a.version=(a.version??0)+1}return [...byId.values()].map(a=>({id:a.id,tags:a.tags,version:a.version}))});return send(res,200,{artists:result,rev:state.rev})}
const tagMatch=p.match(/^\/api\/artists\/([a-zA-Z0-9_-]{1,100})\/tags$/);if(tagMatch&&m==='POST'){const v=await json(req);if(typeof v.tag!=='string'||!v.tag.trim()||v.tag.trim().length>40||typeof v.selected!=='boolean')throw fail('标签操作无效');const tag=v.tag.trim();await mutate(s=>{const a=artist(s,tagMatch[1]);if(!a)throw fail('画师不存在',404);if(v.selected&&!s.tags.includes(tag)&&!a.tags.includes(tag))throw fail('标签不存在，请刷新',409);const next=v.selected?[...new Set([...a.tags,tag])]:a.tags.filter(t=>t!==tag);if(next.length!==a.tags.length){a.tags=next;a.version=(a.version??0)+1}});return send(res,200,publicState())}
if(p==='/api/artists/add-tags'&&m==='POST'){const v=await json(req);if(!Array.isArray(v.ids)||!v.ids.length||v.ids.some(id=>!safeId(id))||!Array.isArray(v.tags)||!v.tags.length||v.tags.some(t=>typeof t!=='string'||!t.trim()||t.trim().length>40))throw fail('请选择有效画师与标签');const ids=new Set(v.ids),add=[...new Set(v.tags.map(t=>t.trim()))];await mutate(s=>{const selected=s.artists.filter(a=>ids.has(a.id)&&a.status!=='无效画师');if(selected.length!==ids.size)throw fail('部分画师已移除或标记无效，请刷新选择',409);s.tags=[...new Set([...s.tags,...add])];for(const a of selected){const next=[...new Set([...a.tags,...add])];if(next.length!==a.tags.length){a.tags=next;a.version=(a.version??0)+1;a.updated=Date.now()}}});return send(res,200,publicState())}
if(p==='/api/artists/invalidate'&&m==='POST'){const v=await json(req);if(!Array.isArray(v.ids)||!v.ids.length)throw fail('请选择画师');await mutate(s=>{for(const a of s.artists.filter(a=>v.ids.includes(a.id))){a.status='无效画师';a.version++;a.updated=Date.now();for(const j of s.jobs)for(const t of j.tasks)if(t.status==='pending'&&((t.artistId||j.artistId)===a.id||namesFrom(t.chain||j.chain||'').some(n=>normName(n)===normName(a.name))))t.status='skipped';}});return send(res,200,publicState())}
if(p==='/api/jobs'&&m==='POST'){if(!token&&!mock)throw fail('请先设置服务端 NAI_TOKEN',503);const v=await json(req),s=normalizeSettings(v.settings),chosen=[...new Set(v.modes||[])],models=Array.isArray(v.models)?[...new Set(v.models)]:[s.model];if(!models.length||models.some(m=>!['full','curated'].includes(m)))throw fail('无效模型');if(models.length>1&&s.effort==='medium')throw fail('双模型须使用 High');for(const model of models)normalizeSettings({...s,model});if(!chosen.length||chosen.some(k=>!Object.hasOwn(modes,k)))throw fail('勾选测试项');for(const k of chosen)for(const r of modes[k][3])if(!s[r].trim())throw fail('请先填写'+(r==='female'?'女生':'男生')+'角色词');let entries;if(v.batch!==undefined){entries=batchNames(v.batch).map(name=>({name,chain:singleChain(name)}))}else{let chain=txt(v.chain).trim(),names=namesFrom(chain),name=txt(v.name,180).trim()||names.join(' + ');if(!chain||!names.length||!name)throw fail('画师串中没有可识别的 artist: 标签');if(name.length>180)name=name.slice(0,160)+'…'+createHash('sha256').update(chain).digest('hex').slice(0,8);entries=[{name,chain,artistId:v.artistId}]};const isBatch=v.batch!==undefined;
const preflight=planTests(state,entries,chosen,models,isBatch);
const summarize=plan=>({duplicates:plan.duplicates,skippedArtists:plan.skippedArtists,total:plan.groups.reduce((n,g)=>n+g.items.length,0)*s.repeats,repeated:plan.duplicates.length*s.repeats});
if(v.preview===true)return send(res,200,summarize(preflight));
const id=randomUUID();await mutate(x=>{
  if(x.jobs.some(j=>['running','queued','paused'].includes(j.status)))throw fail('请先结束或继续现有队列',409);
  const plan=planTests(x,entries,chosen,models,isBatch);
  if(plan.duplicates.length&&!['skip','keep'].includes(v.duplicatePolicy))throw fail('检测到已测试项目，请重新预览并选择去除或保留合并',409);
  if(plan.duplicates.length&&JSON.stringify(plan.duplicates)!==JSON.stringify(v.reviewedDuplicates))throw fail('图库测试记录已变化，请重新点击开始测试确认重复项目',409);
  let tasks=[],targets=[],skippedTests=[];
  const rounds=Array.from({length:s.repeats},(_,i)=>(!s.seed||Number(s.seed)===0)?randomInt(1,4294967296):(Number(s.seed)+i)>>>0);
  for(const {entry,target,items} of plan.groups){
    const selected=items.filter(item=>{if(item.count&&v.duplicatePolicy==='skip'){skippedTests.push({name:entry.name,...item});return false}return true});
    if(!selected.length)continue;
    let a=target;
    if(!a){a=newArtist(randomUUID(),entry.name);a.params=entry.chain;x.artists.push(a)}
    if(a.params&&a.params!==entry.chain&&v.allowDifferent!==true&&!isBatch)throw fail('档案画师串已不同：'+a.name+'；确认追加或另存新档',409);
    targets.push(a);
    for(let i=0;i<s.repeats;i++){const seeds=new Map();for(const {mode,model} of selected){
      if(!seeds.has(mode))seeds.set(mode,s.sameSeed?rounds[i]:(!s.seed||Number(s.seed)===0)?randomInt(1,4294967296):(rounds[i]+tasks.length)>>>0);
      tasks.push({id:randomUUID(),artistId:a.id,artistName:a.name,chain:entry.chain,mode,model,seed:seeds.get(mode),status:'pending'})
    }}
  }
  if(!tasks.length)throw fail('没有需要生成的项目：已测试项目及无效画师均已排除，未消耗额度。',409);
  if(tasks.length>6000)throw fail('一次最多 6000 张，请拆分批次');
  x.settings=s;x.jobs.unshift({id,artistId:targets.length===1?targets[0].id:null,name:targets.length===1?targets[0].name:'批量测试 · '+targets.length+' 位画师',chain:targets.length===1?tasks[0].chain:'',settings:s,tasks,skippedArtists:plan.skippedArtists,skippedTests,status:'queued',created:Date.now()});x.jobs=x.jobs.slice(0,30)
});void work();return send(res,202,publicState())}

match=p.match(/^\/api\/jobs\/([a-zA-Z0-9_-]+)\/(pause|resume|skip|retry|cancel)$/);if(match&&m==='POST'){const [,id,action]=match;const v=await json(req);await mutate(s=>{const j=getJob(s,id);if(!j)throw fail('任务不存在',404);if(action==='pause'){if(['queued','running'].includes(j.status)){j.status='paused';if(!worker)for(const t of j.tasks)if(t.status==='running')t.status='uncertain'}}else{if(worker)throw fail('正在处理当前图，请稍后操作',409);if(action==='cancel'){j.status='cancelled';for(const t of j.tasks)if(t.status==='pending'||t.status==='uncertain')t.status='skipped'}else if(j.status==='paused'){let t=j.tasks.find(t=>t.status==='uncertain');if(action==='retry'&&t)t.status='pending';else if(action==='skip'&&t)t.status='skipped';else if(t)throw fail('存在中断项，请选择重试或跳过');if(v.allowPaid===true)j.settings.allowPaid=true;j.error='';j.status='queued'}}});void work();return send(res,200,publicState())}throw fail('未找到',404)}catch(e){if(!res.headersSent)send(res,e.status||500,{error:txt(e.message,500)});else res.end()}}).listen(PORT,()=>console.log(`Artist Atlas :${PORT} (${local?'local':'cloud'}${mock?', mock':''})`));
