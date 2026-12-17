'use strict';
const $=id=>document.getElementById(id), slots=['blank','female','male','pair'], labels={blank:'空跑封面',female:'女生单人',male:'男生单人',pair:'双人'}, defaults=['国风','日漫','韩漫','欧美','平涂','半厚涂','厚涂','细线稿','粗线稿','萌系','成男','少女','华丽','清透','暗黑','高饱和','低饱和','氛围感'];
let db, artists=[], tags=[], selectedTags=new Set(), editId=null, uploadTarget=null, view=null, compare=false, onlyFav=false, toastTimer, busy=false, urls=new Map();
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2), count=a=>slots.reduce((n,k)=>n+(a.images[k]?.length||0),0), get=id=>artists.find(a=>a.id===id), el=(tag,cls,txt)=>{let x=document.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x}, btn=(txt,fn,cls='')=>{let x=el('button',cls,txt);x.type='button';x.addEventListener('click',fn);return x};
function toast(s){$('toast').textContent=s;$('toast').classList.remove('hide');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.add('hide'),3500)}
function request(r){return new Promise((ok,fail)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})}
function txDone(t){return new Promise((ok,fail)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>fail(t.error||new Error('存储失败'))})}
let effort='high',highParams=null,savedParams=null;let cloudRev=-1,cloudInfo=null,batch=false,multi=false,picked=new Set(),visibleArtists=[],quotaData=null;
async function run(fn){if(busy)return;busy=true;try{if(quickTagsBusy()){if(quickTagInFlight)throw Error('标签正在后台同步，请稍后操作');if(!await flushQuickTags()||quickTagsBusy())throw Error('请先完成标签同步')}await fn()}catch(e){console.error(e);toast('操作失败：'+(e?.name==='QuotaExceededError'?'存储空间不足，请先备份并清理。':e?.message||e))}finally{busy=false}}
function url(p){if(p.cloud)return '/api/images/'+encodeURIComponent(p.id);if(!urls.has(p.id))urls.set(p.id,URL.createObjectURL(p.blob));return urls.get(p.id)}function release(id){if(urls.has(id)){URL.revokeObjectURL(urls.get(id));urls.delete(id)}}
async function copyText(v){try{await navigator.clipboard.writeText(v);toast('已复制')}catch{prompt('复制画师串',v)}}
async function copyTag(name){let value=name.startsWith('artist:')?name:'artist:'+name;try{await navigator.clipboard.writeText(value)}catch{let i=el('textarea');i.value=value;document.body.append(i);i.select();let ok=document.execCommand('copy');i.remove();if(!ok){prompt('复制画师标签',value);return}}toast('已复制 '+value)}

const modelLabels={full:'V5 Full',curated:'V5 Curated',unknown:'未标记',both:'双模型对比'};
let libraryModel='full',recentModel='full';
function imageModel(p){const m=p?.model||p?.settings?.model;return m==='full'||m==='curated'?m:'unknown'}
const gallerySlots=['female','male','pair','blank'];
function galleryPriority(p,k){return k!=='blank'&&p.mode===k+'Role'?0:1}
function modelPics(a,k,m){return (a.images[k]||[]).filter(p=>imageModel(p)===m).sort((a,b)=>galleryPriority(a,k)-galleryPriority(b,k))}
function modelCount(a,m){return slots.reduce((n,k)=>n+modelPics(a,k,m).length,0)}
function modelCover(a,k,m){return a.modelCovers?.[m]?.[k]||a.covers?.[k]}
function modelTabs(id,value,options,onChange){const root=$(id);if(!root)return;root.replaceChildren(...options.map(m=>btn(modelLabels[m],()=>onChange(m),value===m?'primary':'')))}
function reconcile(root,entries,make){const existing=new Map([...root.children].map(n=>[n.dataset.key,n]));let cursor=root.firstElementChild;for(const e of entries){let n=existing.get(e.key);if(!n||n.dataset.sig!==e.sig){const fresh=make(e);fresh.dataset.key=e.key;fresh.dataset.sig=e.sig;if(n){if(n===cursor)cursor=n.nextElementSibling;n.replaceWith(fresh)}n=fresh}existing.delete(e.key);if(n!==cursor)root.insertBefore(n,cursor);cursor=n.nextElementSibling}for(const n of existing.values())n.remove()}
