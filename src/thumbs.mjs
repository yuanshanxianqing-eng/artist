import {getObject,putObject,imagePath,signedImageURL} from './storage.mjs';
import {fail} from './model.mjs';
const pending=new Map();let chain=Promise.resolve();
async function thumb(id){
  const path='thumbs/v1/'+id+'.webp';
  try{const signed=await signedImageURL(path);if(signed)return {signed}}catch{}
  if(pending.has(id))return pending.get(id);
  const work=chain.then(async()=>{
    const cached=await getObject(path);if(cached)return {data:cached};
    const original=await getObject(imagePath(id));if(!original)throw fail('图片不存在',404);
    try{const {default:sharp}=await import('sharp');sharp.cache(false);sharp.concurrency(1);
      const data=await sharp(original,{limitInputPixels:40000000}).rotate().resize({width:480,height:640,fit:'inside',withoutEnlargement:true}).webp({quality:76}).toBuffer();
      try{await putObject(path,data,'image/webp')}catch(e){console.warn('Preview save failed:',e.status||e.name)}
      return {data};
    }catch(e){console.warn('Preview conversion failed:',e.name);return {original:true}}
  });chain=work.catch(()=>{});pending.set(id,work);try{return await work}finally{pending.delete(id)}
}
export {thumb};
