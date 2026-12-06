import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {buildStorefront} from './empacotar-vitrine.mjs';

const icons=['icon-192.png','icon-512.png','icon-maskable-512.png'];
const png=Buffer.from([137,80,78,71,13,10,26,10,0]);
const html='<!doctype html><html><head><link rel="manifest" href="./manifest.webmanifest"></head><body>Vitrine de teste</body></html>';
async function setup(t) {
 const root=await fs.mkdtemp(join(tmpdir(),'ita-vitrine-')), from=join(root,'input'), to=join(root,'output');
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.mkdir(from);
 await fs.writeFile(join(from,'index.html'),html);
 await fs.writeFile(join(from,'manifest.webmanifest'),JSON.stringify({name:'ItaEnergyFit',start_url:'/itaenergyfit-os/',scope:'/itaenergyfit-os/',icons:icons.map(src=>({src,type:'image/png'}))}));
 for(const icon of icons)await fs.writeFile(join(from,icon),png);
 await fs.mkdir(join(from,'sistema'));
 await fs.writeFile(join(from,'sistema','index.html'),'não copiar');
 await fs.writeFile(join(from,'sw.js'),'não copiar');
 await fs.writeFile(join(from,'manifest.json'),'não copiar');
 return {from,to};
}
test('packs only the public allowlist and rewrites launch and scope to a relative path',async t=>{
 const {from,to}=await setup(t), built=await buildStorefront(from,to);
 assert.equal(built.files.length,5);
 assert.deepEqual((await fs.readdir(to)).sort(),[...built.files].sort());
 const m=JSON.parse(await fs.readFile(join(to,'manifest.webmanifest'),'utf8'));
 assert.equal(m.start_url,'./'); assert.equal(m.scope,'./');
 await assert.rejects(buildStorefront(from,to),/saída/);
});
test('blocks the old bundled panel, obsolete path and service worker without creating output',async t=>{
 const {from,to}=await setup(t);
 for(const [inject,error] of [
  ['<a href="#admin">Admin</a>',/painel/],
  ['<a href="/itaenergyfit-os/">Home</a>',/antigo/],
  ['<script>navigator.serviceWorker.register("./sw.js")</script>',/cache antigo/]
 ]){
  await fs.writeFile(join(from,'index.html'),html.replace('</body>',inject+'</body>'));
  await assert.rejects(buildStorefront(from,to),error);
  await assert.rejects(fs.stat(to),{code:'ENOENT'});
 }
});
test('rejects linked inputs and nested outputs',async t=>{
 const {from,to}=await setup(t);
 await assert.rejects(buildStorefront(from,join(from,'nested')),/saída/);
 await fs.unlink(join(from,icons[0]));
 await fs.symlink(join(from,icons[1]),join(from,icons[0]));
 await assert.rejects(buildStorefront(from,to),/arquivo|Arquivo/);
});
