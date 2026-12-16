import {readFile,writeFile,mkdir,rename,unlink} from 'node:fs/promises';
import {createHash,timingSafeEqual,randomUUID,randomInt} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import { local, bucket, root, key, disk } from './config.mjs';
import { fail } from './model.mjs';
function objectURL(path){return `${root}/storage/v1/object/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`}
async function getObject(path){if(local){try{return await readFile(resolve(disk,path))}catch(e){if(e.code==='ENOENT')return null;throw e}}const r=await fetch(objectURL(path).replace('/object/','/object/authenticated/'),{headers:{Authorization:'Bearer '+key,apikey:key}});if(r.status===404)return null;if(!r.ok){const msg=await r.text();if(r.status===400&&/not found|no such key|does not exist/i.test(msg))return null;throw fail('云端读取失败 '+r.status,502)}return Buffer.from(await r.arrayBuffer())}
async function putObject(path,data,type='application/octet-stream'){if(local){const p=resolve(disk,path);await mkdir(dirname(p),{recursive:true});const tmp=p+'.'+randomUUID()+'.tmp';await writeFile(tmp,data);await rename(tmp,p);return}const r=await fetch(objectURL(path),{method:'POST',headers:{Authorization:'Bearer '+key,apikey:key,'Content-Type':type,'x-upsert':'true'},body:data});if(!r.ok)throw fail('云端保存失败 '+r.status+'：'+(await r.text()).slice(0,250),502)}
const imagePath=id=>`images/${id}`;
function imageType(b){if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return'image/png';if(b[0]===255&&b[1]===216)return'image/jpeg';if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return'image/webp';if(/^GIF8[79]a/.test(b.subarray(0,6).toString()))return'image/gif';throw fail('仅支持 PNG/JPEG/WebP/GIF 图片')}

export { getObject, putObject, imagePath, imageType };

async function signedImageURL(path){
  if(local)return null;
  const r=await fetch(objectURL(path).replace('/object/','/object/sign/'),{method:'POST',headers:{Authorization:'Bearer '+key,apikey:key,'Content-Type':'application/json'},body:JSON.stringify({expiresIn:3600}),signal:AbortSignal.timeout(8000)});
  if(!r.ok)return null;
  const {signedURL}=await r.json();if(typeof signedURL!=='string'||!signedURL.startsWith('/object/sign/'))return null;
  return root+'/storage/v1'+signedURL;
}
export { signedImageURL };
