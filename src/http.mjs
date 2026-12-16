import {createHash,timingSafeEqual,randomUUID,randomInt} from 'node:crypto';
import { username, password, local, token, mock } from './config.mjs';
import { state } from './state.mjs';
import { fail } from './model.mjs';
const digest=x=>createHash('sha256').update(x).digest();function auth(req){const a=req.headers.authorization||'';if(!a.startsWith('Basic '))return false;return timingSafeEqual(digest(Buffer.from(a.slice(6),'base64')),digest(username+':'+password))}
async function body(req,limit=5*1024*1024){let parts=[],n=0;for await(const c of req){n+=c.length;if(n>limit)throw fail('请求过大',413);parts.push(c)}return Buffer.concat(parts)}
async function json(req){try{return JSON.parse((await body(req)).toString())}catch(e){if(e.status)throw e;throw fail('无效 JSON')}}
const publicState=()=>({...state,cloud:!local,ready:!!token||mock,mock});
function send(res,status,x,headers={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(x))}

export { auth, body, json, publicState, send };
