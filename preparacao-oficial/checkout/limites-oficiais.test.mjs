import assert from 'node:assert/strict';
import {createAdmissionControl} from './limites-oficiais.mjs';
const storage=new Map();let rev=0;
const db={collection:name=>({doc:id=>name+'/'+id}),
 async runTransaction(fn){for(let tries=0;tries<12;tries++){
 const base=rev,cache=new Map(storage),writes=[];
 const allow=await fn({async get(id){assert.equal(writes.length,0);return{exists:cache.has(id),data:()=>cache.get(id)};},set:(id,value)=>writes.push([id,value])});
 if(rev!==base)continue;
 for(const pair of writes)storage.set(...pair);if(writes.length)rev++;return allow;
 }throw Error('conflito');}};
let now=1800000000000;
const policy={preparar:{window:60000,uid:2,edge:3},cobrar:{window:60000,uid:2,edge:3},embalar:{window:60000,uid:2,edge:3}};
const admit=createAdmissionControl({db,secret:'segredo-ficticio-longo-de-teste-local',readTrustedEdgeKey:req=>req?.verifiedKey,clock:()=>now,policy});
const ping=(uid,verifiedKey='rede-abcd',action='preparar')=>admit({action,uid,request:{verifiedKey}});
assert.equal(await admit({action:'preparar',uid:'ana',request:new Request('https://example.test',{headers:{'X-Forwarded-For':'rede-abcd'}})}),false);
const r=await Promise.all([ping('ana'),ping('ana'),ping('ana')]);
assert.equal(r.filter(Boolean).length,2);
assert.equal(await ping('bia'),true);
assert.equal(await ping('carla'),false);
assert.equal(await ping('carla','rede-outra'),true);
assert.equal(await ping('ana','rede-abcd','cobrar'),true);
assert.ok([...storage.keys()].every(k=>!k.includes('rede-abcd')&&!k.includes('ana')));
assert.equal([...storage.values()].every(v=>v.expiraEm instanceof Date),true);
now+=60000;assert.equal(await ping('ana'),true);
console.log('OK: limite por conta e rede, disputa concorrente, identificadores protegidos e janela renovada.');
