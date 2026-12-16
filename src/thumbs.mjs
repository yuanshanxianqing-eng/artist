import {getObject,putObject,imagePath,signedImageURL} from './storage.mjs';
import {fail} from './model.mjs';
const pending=new Map();let chain=Promise.resolve();
async function serial(fn){const p=chain.then(fn);chain=p.catch(()=>{});return p}
async function thumb(id,large=false){
  const path=large?'previews/v1/'+id+'.webp':'thumbs/v1/'+id+'.webp';
  if(pending.has(path))return pending.get(path);
  const work=(async()=>{
    try{const signed=await signedImageURL(path);if(signed)return {signed}}catch{}
    return serial(async()=>{
      const cached=await getObject(path);if(cached)return {data:cached};
      const original=await getObject(imagePath(id));if(!original)throw fail('图片不存在',404);
      try{const {default:sharp}=await import('sharp');sharp.cache(false);sharp.concurrency(1);
        const data=await sharp(original,{limitInputPixels:40000000}).rotate().resize({width:large?800:480,height:large?1000:640,fit:'inside',withoutEnlargement:true}).webp({quality:large?82:76}).toBuffer();
        try{await putObject(path,data,'image/webp')}catch(e){console.warn('Preview save failed:',e.status||e.name)}
        return {data};
      }catch(e){console.warn('Preview conversion failed:',e.name);throw fail('预览图暂时无法生成，请稍后重试',502)}
    });
  })();pending.set(path,work);try{return await work}finally{pending.delete(path)}
}
// Normalize low bits in RGB and alpha to destroy common pixel-carried prompt payloads.
// 254/255 alpha values become fully opaque; genuine transparency stays within one level.
function cleanPixels(data){
  let opaque=true;
  for(let i=0;i<data.length;i+=4){data[i]&=254;data[i+1]&=254;data[i+2]&=254;data[i+3]=data[i+3]>=254?255:data[i+3]&254;if(data[i+3]!==255)opaque=false}
  return opaque;
}
// Retain only image-critical PNG chunks. Never copy original metadata or unknown ancillary chunks.
function cleanPNGChunks(png){
  const signature=Buffer.from([137,80,78,71,13,10,26,10]);
  if(!png.subarray(0,8).equals(signature))throw fail('清理结果格式异常',502);
  let out=[png.subarray(0,8)],end=false;
  for(let i=8;i+12<=png.length;){const len=png.readUInt32BE(i),next=i+12+len;if(next>png.length)throw fail('清理结果不完整',502);
    const type=png.toString('ascii',i+4,i+8);if(['IHDR','PLTE','IDAT','IEND','tRNS'].includes(type))out.push(png.subarray(i,next));
    i=next;if(type==='IEND'){end=true;break}}
  if(!end)throw fail('清理结果不完整',502);return Buffer.concat(out)
}
async function cleanDownload(id){
  return serial(async()=>{
    const source=await getObject(imagePath(id));if(!source)throw fail('图片不存在',404);
    try{const {default:sharp}=await import('sharp');sharp.cache(false);sharp.concurrency(1);
      const {data,info}=await sharp(source,{limitInputPixels:16000000}).rotate().toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
      if(info.channels!==4)throw Error('Unexpected channels');
      const opaque=cleanPixels(data);let output=sharp(data,{raw:{width:info.width,height:info.height,channels:4}});
      if(opaque)output=output.removeAlpha();
      return cleanPNGChunks(await output.png({compressionLevel:6,palette:false}).toBuffer());
    }catch(e){console.warn('Clean PNG export failed:',e.name);throw fail('去元数据下载失败，未返回未经清理的原图。',502)}
  })
}
export {thumb,cleanDownload};
