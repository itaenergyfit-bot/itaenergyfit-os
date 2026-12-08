import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHomologationWorker} from './worker-homologacao.mjs';
import {HML_WORKER_ORIGIN} from './retorno-pagamento-hml.mjs';

const buyer='comprador-ita@example.com', project='itaenergyfit-hml-test1';
const env={FIREBASE_PROJECT_ID_HML:project,HML_DIAGNOSTICS_ENABLED:'true'};
const worker=createHomologationWorker();
const page=HML_WORKER_ORIGIN+'/diagnostico/testar-login';
const get=(url=page, conf=env)=>worker.fetch(new Request(url),conf);
const code=(html,tag)=>html.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
test('browser login exists only on the gated test Worker and locks down content',async()=>{
 const response=await get(),html=await response.text();
 assert.equal(response.status,200);
 const csp=response.headers.get('Content-Security-Policy');
 for(const tag of ['script','style'])assert.ok(csp.includes(createHash('sha256').update(code(html,tag)).digest('base64')));
 assert.match(csp,/form-action 'none'; frame-ancestors 'none'/);
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.match(html,/type="password"/);
 assert.equal((await get(page,{...env,HML_DIAGNOSTICS_ENABLED:'false'})).status,503);
 assert.equal((await get(page,{...env,FIREBASE_PROJECT_ID_HML:'itaenergyfit-9bf92'})).status,503);
 assert.equal((await get(page+'?senha=fixture')).status,503);
 assert.equal((await get(page.replace(HML_WORKER_ORIGIN,'https://example.com'))).status,503);
 assert.equal((await worker.fetch(new Request(page,{method:'POST'}),env)).status,503);
});
async function login({projectInConfig=project,tokenProject=project,workerResponse=200}={}){
 const response=await get(),script=code(await response.text(),'script');
 const calls=[], apiKey='AIza'+'a'.repeat(35);
 const token='fake.'+Buffer.from(JSON.stringify({aud:tokenProject,iss:'https://securetoken.google.com/'+tokenProject})).toString('base64url')+'.fixture';
 const fields={cfg:{value:JSON.stringify({projectId:projectInConfig,apiKey})},pw:{value:'fixture-nao-real'},result:{}};
 const button={disabled:false};let handler;
 runInNewContext(script,{
  document:{querySelector:s=>s==='button'?button:{addEventListener:(n,fn)=>{assert.equal(n,'submit');handler=fn;}},
   getElementById:id=>fields[id],body:{dataset:{project}}},
  atob,AbortSignal,encodeURIComponent,
  fetch:async (url,options)=>{
   calls.push(url);assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
   if(url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=')){
    assert.equal(options.method,'POST');assert.equal(JSON.parse(options.body).password,'fixture-nao-real');
    return Response.json({email:buyer,idToken:token});
   }
   assert.equal(url,'/diagnostico/login');
   assert.equal(options.headers.Authorization,'Bearer '+token);assert.equal(options.body,undefined);
   return Response.json({loginVerificado:workerResponse===200},{status:workerResponse});
  }
 });
 await handler({preventDefault(){}});
 return {calls,fields};
}
test('test password goes to Firebase only; Cloudflare gets only the matching temporary token',async()=>{
 const {calls,fields}=await login();assert.equal(calls.length,2);
 assert.equal(fields.pw.value,'');assert.equal(fields.cfg.value,'');
 assert.equal(fields.result.textContent,'Login de teste confirmado pelo Cloudflare.');
 const wrong=await login({tokenProject:'itaenergyfit-9bf92'});assert.equal(wrong.calls.length,1);
 const invalid=await login({projectInConfig:'itaenergyfit-9bf92'});assert.equal(invalid.calls.length,0);
 const rejected=await login({workerResponse:401});assert.match(rejected.fields.result.textContent,/Firebase confirmado.*401/);
});
test('standalone dashboard build matches the gated browser entry point',async()=>{
 const source=readFileSync(new URL('./dashboard/worker-com-teste-navegador.js',import.meta.url),'utf8');
 const {default:dash}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const response=await dash.fetch(new Request(page),env);
 assert.equal(response.status,200);
 assert.equal(await response.text(),await(await get()).text());
 assert.equal((await dash.fetch(new Request(HML_WORKER_ORIGIN+'/diagnostico/login'),env)).status,401);
 assert.equal((await dash.fetch(new Request(HML_WORKER_ORIGIN+'/retorno-pagamento/sucesso'),env)).status,503);
});
