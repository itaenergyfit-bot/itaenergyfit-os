import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HML_WORKER_ORIGIN, HML_PAYMENT_RETURN_URLS} from './retorno-pagamento-hml.mjs';
import {createHomologationWorker} from './worker-homologacao.mjs';

const env = {FIREBASE_PROJECT_ID_HML:'itaenergyfit-html-2026',HML_RETURN_ENABLED:'true'};
const worker = createHomologationWorker({authFactory:()=>{assert.fail('Retorno não deve inicializar autenticação');}});
const get = (url, config=env) => worker.fetch(new Request(url),config);

test('return renders all outcomes without loading resources or declaring a payment approved',async()=>{
 for(const url of Object.values(HML_PAYMENT_RETURN_URLS)){
  const response = await get(url);
  assert.equal(response.status,200);
  assert.match(response.headers.get('Content-Type'),/^text\/html/);
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.match(response.headers.get('Content-Security-Policy'),/default-src 'none'/);
  const page = await response.text();
  assert.match(page,/name="viewport"/);
  assert.match(page,/Ambiente de teste/);
  assert.match(page,/Esta página não confirma pagamento/);
  assert.doesNotMatch(page,/<script|<input|<iframe|https?:\/\//i);
 }
});
test('return discards provider data and arbitrary redirects in a same-origin 303',async()=>{
 const url=HML_PAYMENT_RETURN_URLS.success;
 const response=await get(url+'?payment_id=70123&status=approved&redirect=https://example.com');
 assert.equal(response.status,303);
 assert.equal(response.headers.get('Location'),new URL(url).pathname);
 assert.equal(await response.text(),'');
});
test('return and business routes remain closed outside their explicit test scope',async()=>{
 const url=HML_PAYMENT_RETURN_URLS.pending;
 for(const config of [{},{...env,HML_RETURN_ENABLED:'false'},{...env,FIREBASE_PROJECT_ID_HML:'itaenergyfit-9bf92'}]){
  assert.equal((await get(url,config)).status,503);
 }
 assert.equal((await get(url.replace(HML_WORKER_ORIGIN,'https://example.com'))).status,503);
 assert.equal((await worker.fetch(new Request(url,{method:'POST'}),env)).status,503);
 for(const path of ['/criar-pagamento','/webhooks/mercado-pago','/']){
  assert.equal((await get(HML_WORKER_ORIGIN+path)).status,503);
 }
});

test('dashboard copy has the same return gate and leaves login guarded',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('./dashboard/worker-com-retorno.js',import.meta.url),'utf8');
 const {default:dashboard}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const url=HML_PAYMENT_RETURN_URLS.success;
 assert.equal((await dashboard.fetch(new Request(url),env)).status,200);
 assert.equal((await dashboard.fetch(new Request(url),{...env,HML_RETURN_ENABLED:'false'})).status,503);
 assert.equal((await dashboard.fetch(new Request(HML_WORKER_ORIGIN+'/diagnostico/login'),{...env,HML_DIAGNOSTICS_ENABLED:'true'})).status,401);
});
