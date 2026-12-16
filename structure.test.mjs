import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {execFileSync} from 'node:child_process';
test('All split scripts parse; HTML loads each frontend file once',async()=>{const html=await readFile('public/index.html','utf8');const scripts=[...html.matchAll(/src="\/js\/([^"]+)"/g)].map(x=>x[1]);assert.deepEqual([...scripts].sort(),(await readdir('public/js')).sort());const contents=await Promise.all(scripts.map(n=>readFile('public/js/'+n,'utf8')));new Script(contents.join('\n'));for(const file of await readdir('src'))execFileSync(process.execPath,['--check','src/'+file]);});
