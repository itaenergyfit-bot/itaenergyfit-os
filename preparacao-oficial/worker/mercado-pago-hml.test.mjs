import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildHomologationMercadoPago} from './mercado-pago-hml.mjs';
const cfg={FIREBASE_PROJECT_ID_HML:'itaenergyfit-hml-loja1',MP_TEST_SELLER_ID:'12345',HML_RETURN_ENABLED:'true',MP_ACCESS_TOKEN_HML:'TEST-ficticio_apenas_teste_local'};
const pid='12345-fixture',link='https://www.mercadopago.com.br/checkout/v1/redirect?pref_id='+pid;
function setup(env=cfg){
 const hits=[],state={me:{id:12345,site_id:'MLB',email:'fixture@testuser.com'},
  preference:{id:pid,collector_id:12345,init_point:link},
  payment:{id:56789,collector_id:12345,live_mode:true},order:{id:98765,collector:{id:12345}}};
 const fetchImpl=async(raw,init)=>{
  const u=new URL(raw);hits.push(u.pathname);
  assert.equal(u.origin,'https://api.mercadopago.com');
  assert.equal(init.headers.Authorization,'Bearer '+cfg.MP_ACCESS_TOKEN_HML);
  assert.equal(init.redirect,'error');
  if(u.pathname==='/users/me')return state.me?Response.json(state.me):new Response('',{status:401});
  if(u.pathname==='/checkout/preferences'){
   const b=JSON.parse(init.body);
   assert.equal(b.items[0].unit_price,45.99);
   const ret='https://itaenergyfit-homologacao.itaenergyfit.workers.dev/retorno-pagamento/';
   assert.deepEqual(b.back_urls,{success:ret+'sucesso',failure:ret+'falha',pending:ret+'pendente'});
   assert.equal(b.notification_url,'https://itaenergyfit-homologacao.itaenergyfit.workers.dev/webhooks/mercado-pago');
   return Response.json(state.preference);
  }
  if(u.pathname==='/v1/payments/56789')return Response.json(state.payment);
  if(u.pathname==='/merchant_orders/98765')return Response.json(state.order);
  throw Error('Rota não esperada');
 };
 return {cfg,state,hits,...buildHomologationMercadoPago(env,{fetchImpl})};
}
const start=provider=>provider.createPreference({reference:'pedido-hml',amountCents:4599});
test('blocks preference creation before the preview return is enabled',async()=>{
 const {provider,hits}=setup({...cfg,HML_RETURN_ENABLED:'false'});
 await assert.rejects(start(provider),/Retorno do checkout/);
 assert.deepEqual(hits,[]);
});
test('does not create any preference for real, mismatched, foreign or unverifiable sellers',async()=>{
 assert.throws(()=>buildHomologationMercadoPago({...cfg,FIREBASE_PROJECT_ID_HML:'itaenergyfit-9bf92'}));
 for(const wrong of [{id:12345,site_id:'MLB',email:'vendedor@example.com'},{id:12346,site_id:'MLB',email:'fixture@testuser.com'},
  {id:12345,site_id:'MLA',email:'fixture@testuser.com'},null]){
  const {state,provider,hits}=setup();state.me=wrong;
  await assert.rejects(start(provider));assert.deepEqual(hits,['/users/me']);
 }
});
test('verifies seller before creation and denies a mismatched collector or preference link',async()=>{
 const {provider,state,hits}=setup();
 assert.deepEqual(await start(provider),{id:pid,url:link});
 assert.deepEqual(hits,['/users/me','/checkout/preferences']);
 const preset={...state.preference};
 for(const patch of [{collector_id:54321},{init_point:'https://example.com/checkout/v1/redirect?pref_id='+pid},
  {init_point:link+'&pref_id=fake'},{init_point:link.replace(pid,'other')}]) {
  state.preference={...preset,...patch};await assert.rejects(start(provider));
 }
});
test('rejects mismatched payment/order, keeps provider mode and does not release ambiguous Pix',async()=>{
 const {provider,state}=setup();
 assert.equal((await provider.getPayment('56789')).live_mode,true);
 state.payment.live_mode=false;
 assert.equal((await provider.getPayment('56789')).live_mode,false);
 state.payment.collector_id=32;
 await assert.rejects(provider.getPayment('56789'));
 assert.equal((await provider.getMerchantOrder('98765')).id,98765);
 state.order.collector.id=32;
 await assert.rejects(provider.getMerchantOrder('98765'));
 assert.deepEqual(await provider.verifyClosedUnpaid(),{reviewComplete:false,futurePaymentsBlocked:false,noPendingOrApprovedPayments:false});
});
