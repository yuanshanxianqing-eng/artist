import {resolve,dirname} from 'node:path';

const E=process.env, PORT=Number(E.PORT||3000), local=E.ATLAS_LOCAL==='1', mock=E.ATLAS_MOCK==='1';
const bucket=E.SUPABASE_BUCKET||'atlas-private', root=(E.SUPABASE_URL||'').replace(/\/$/,''), key=E.SUPABASE_SERVICE_ROLE_KEY||'', token=E.NAI_TOKEN||'', password=E.ATLAS_PASSWORD||'', username=E.ATLAS_USER||'atlas';
const disk=resolve(E.ATLAS_DATA_DIR||'./data'), spool=resolve(E.ATLAS_SPOOL_DIR||'./spool');
if(!password||password.length<12||(!local&&(!root||!key))) throw new Error('Configure ATLAS_PASSWORD (12+ chars), SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
if(mock&&!local)throw new Error('Mock mode is local only.');

export { PORT, local, mock, bucket, root, key, token, password, username, disk, spool };
