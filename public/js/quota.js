'use strict';
function estimateCost(s){let [w,h]=s.size.split('x').map(Number);return Math.max(2,Math.ceil(1.5*Math.ceil(w*h*(2.951823174884865e-6+5.753298233447344e-7*s.steps))))}
function showQuota(){
  const box=$('quotaBox');box.replaceChildren();const q=quotaData;
  if(!q){box.textContent='尚未读取额度';return}
  if(q.error){box.textContent=q.error;return}
  const s=settings(),p=estimateCost(s),[w,h]=s.size.split('x').map(Number);
  const normal=q.percent==null?null:Math.max(0,q.percent),extra=q.purchasedPercent==null?null:Math.max(0,q.purchasedPercent);
  const combined=normal==null?null:normal+(extra??0);
  const free=q.active&&q.tier>=3&&q.negative===false&&combined!=null&&w*h<=1048576&&s.steps<=28;
  const n=free?Math.max(0,Math.floor(combined*17.3*estimateCost({size:'1024x1024',steps:23})/p)):0;
  const total=q.fixed!=null&&q.purchased!=null?q.fixed+q.purchased:null;
  function bar(label,value,max){
    box.append(el('strong','',label+' '+(value==null?'未知':value+'%')));
    if(value!=null){const meter=el('progress');meter.max=Math.max(max,value);meter.value=value;meter.style.width='100%';box.append(meter)}
  }
  bar((q.mock?'模拟数据 · ':'')+'V5 普通电量'+(q.negative?'（接口标记透支）':''),normal,100);
  bar('补充包电量 · Extra Usage',extra,400);
  box.append(el('p','', '当前合计：'+(combined==null?'未知':combined+'%'+(extra==null?'（补充包未返回，暂仅计算普通电量）':''))),el('p','', '按当前尺寸/步数估计：'+(combined==null?'未知':n+' 张不扣 Anlas 的图')+' · 约 '+p+' Anlas/付费张'),el('p','', 'Anlas：'+(total==null?'未知':total.toLocaleString()+'（约 '+Math.floor(total/p)+' 张付费图）')),el('p','', '订阅 '+(q.fixed??'未知')+' · 购买 '+(q.purchased??'未知')+(q.next>0?' · 普通电量每恢复1%约 '+Math.ceil(q.next/60)+' 分钟':'')),el('small','','只计已激活的补充包，不含库存未使用的 Boost 或未来回充。查询时间 '+new Date(q.checked).toLocaleTimeString()+' · 张数为估算'));
}
async function refreshQuota(){try{quotaData=await api('quota?refresh=1')}catch(e){quotaData={error:e.message}}showQuota()}
