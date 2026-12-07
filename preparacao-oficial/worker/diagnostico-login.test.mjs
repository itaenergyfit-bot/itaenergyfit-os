import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHomologationWorker} from './worker-homologacao.mjs';
const base='https://itaenergyfit-homologacao.itaenergyfit.workers.dev';
const auth={Authorization:'Bearer aa.bb.cc'};
const env={HML_DIAGNOSTICS_ENABLED:'true',FIREBASE_PROJECT_ID_HML:'itaenergyfit-html-2098',FIREBASE_AUTH_PRIVATE_KEY_HML:'fixture'};
const req=(options={})=>{
 const {root=base,path='/diagnostico/login',headers=auth,method='GET'}=options;
 return new Request(root+path,{headers,method});
};
test('diagnostic is disabled until the separate project, method and exact origin are configured',async()=>{
 const w=createHomologationWorker({authFactory:()=>assert.fail('no authentication or network for disabled routes')});
 assert.equal((await w.fetch(req(),{...env,HML_DIAGNOSTICS_ENABLED:'false'})).status,503);
 assert.equal((await w.fetch(req(),{...env,FIREBASE_PROJECT_ID_HML:'itaenergyfit-9bf92'})).status,503);
 for(const options of [{root:'https://loja.example.com'},{method:'POST'},{path:'/diagnostico/login?extra=1'},{path:'/checkout/preparar'},
 {path:'/webhooks/mercado-pago',method:'POST'}]){
  assert.equal((await w.fetch(req(options),env)).status,503);
 }
 assert.equal((await w.fetch(req({headers:{}}),env)).status,401);
});
test('returns only the authentication outcome and rebuilds the verifier after a config change',async()=>{
 let made=0,calls=[];
 const w=createHomologationWorker({authFactory:()=>{made++;return async token=>{
  calls.push(token);if(token!=='aa.bb.cc')throw Error('sensitive provider error');
  return {uid:'do not output',email:'hidden@example.com'};
 };}});
 const first=await w.fetch(req(),env);
 assert.equal(first.status,200);
 assert.deepEqual(await first.json(),{loginVerificado:true});
 assert.equal(first.headers.get('Cache-Control'),'no-store');
 assert.equal(first.headers.get('Access-Control-Allow-Origin'),null);
 const bad=await w.fetch(req({headers:{Authorization:'Bearer xx.yy.zz'}}),env);
 assert.equal(bad.status,401);
 assert.deepEqual(await bad.json(),{loginVerificado:false});
 assert.deepEqual(calls,['aa.bb.cc','xx.yy.zz']);
 assert.equal(made,1);
 await w.fetch(req(),{...env,FIREBASE_AUTH_PRIVATE_KEY_HML:'changed'});
 assert.equal(made,2);
});
