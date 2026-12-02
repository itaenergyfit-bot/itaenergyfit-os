import assert from 'node:assert/strict';
import {Firestore} from '@google-cloud/firestore';
import {buildOfficialCheckout} from './checkout-oficial.mjs';
import {createMercadoPagoPreferences} from './mercado-pago-preferences.mjs';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8090')throw Error('Emulador local obrigatório.');
const db=new Firestore({projectId:'demo-ita-checkout-oficial',preferRest:false});
const table=(c,id)=>db.collection(c).doc(id),data=async(c,id)=>(await table(c,id).get()).data();
const apiCalls=[],makeUrl=id=>'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id='+id;
const clock=()=>Date.UTC(2026,11,2,20,0,0);
const adapt=createMercadoPagoPreferences({accessToken:'token-ficticio-somente',backUrls:{success:'https://shop.example.test/s',pending:'https://shop.example.test/p',failure:'https://shop.example.test/f'},notificationUrl:'https://api.example.test/webhook',clock,
 fetchImpl:async(url,opts)=>{apiCalls.push([url,opts]);return Response.json(url.endsWith('/checkout/preferences')?{id:'pref_a',init_point:makeUrl('pref_a')}:{id:765});}});
assert.deepEqual(await adapt.createPreference({reference:'A',amountCents:11116}),{id:'pref_a',url:makeUrl('pref_a')});
assert.equal(apiCalls[0][0],'https://api.mercadopago.com/checkout/preferences');
const sent=JSON.parse(apiCalls[0][1].body);
assert.equal(sent.items[0].unit_price,111.16);assert.equal(sent.external_reference,'A');assert.equal(sent.expires,true);
assert.equal((await adapt.getMerchantOrder('765')).id,765);
assert.equal((await adapt.verifyClosedUnpaid({})).reviewComplete,false);
const calls=[],byPayment=new Map(),byMerchant=new Map(),byClosed=new Map();
const provider={
 async createPreference({reference,amountCents}){
  const item=(await data('reservasEstoqueOficial',reference))?.itens[0];
  assert.equal((await data('reservasSaldoOficial',item.produtoId)).quantidades[item.tamanho],1,'reserva antes da preferência');
  calls.push({reference,amountCents});
  if(reference==='ambiguo')throw Error('Resposta perdida');
  return {id:'pref_'+reference,url:makeUrl('pref_'+reference)};
 },
 async getPayment(id){return byPayment.get(id);},
 async getMerchantOrder(id){return byMerchant.get(id);},
 async verifyClosedUnpaid({reference}){return byClosed.get(reference);}
};
const sku=id=>[{id:id+'::PP',qtd:1}];
const orderSku={A:'ultima',B:'ultima',ambiguous:'cautela',ambiguo:'cautela',fechar:'fechar',devolucao:'devolucao',outro:'fechar'};
const ctl=buildOfficialCheckout({db,provider,collectorId:'55',quoteOfficial:async id=>({itens:sku(orderSku[id]),valorCentavos:11116}),
 authorizeBuyer:async(context,id)=>context===id,authorizeOperator:async c=>c==='equipe'?{uid:'operador-1'}:null,authorizeReconcile:async c=>c==='servidor'});
const methods=['produtos','pedidos','checkoutEstoqueOficial','reservasEstoqueOficial','reservasSaldoOficial','pagamentosEstoqueOficial','pagamentosVinculadosOficial','movimentosEmbalagemOficial'];
try{
 for(const c of methods){const snap=await db.collection(c).get();const batch=db.batch();for(const d of snap.docs)batch.delete(d.ref);if(snap.size)await batch.commit();}
 for(const id of new Set(Object.values(orderSku)))await table('produtos',id).set({tamanhos:{PP:1}});
 for(const [id,skuId] of Object.entries(orderSku))await table('pedidos',id).set({status:'Aguardando Pagamento',itens:sku(skuId)});
 await assert.rejects(ctl.start('A','B'),{code:'nao-autorizado'});
 assert.equal(calls.length,0);
 const rs=await Promise.allSettled([ctl.start('A','A'),ctl.start('B','B')]);
 assert.equal(calls.length,1);
 assert.equal(rs.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(rs.find(r=>r.status==='rejected').reason.code,'estoque-insuficiente');
 const winner=calls[0].reference;
 assert.equal((await ctl.start(winner,winner)).status,'checkout-disponivel');
 assert.equal(calls.length,1);
 assert.equal((await data('produtos','ultima')).tamanhos.PP,1);
 await assert.rejects(ctl.pack(winner,winner),{code:'nao-autorizado'});
 await assert.rejects(ctl.pack(winner,'equipe'),{code:'pagamento-nao-verificado'});
 const payment=(reference,paymentId,merchantId,ext={})=>({id:Number(paymentId),external_reference:reference,live_mode:true,collector_id:55,currency_id:'BRL',order:{id:merchantId},transaction_amount:111.16,status:'approved',...ext});
 const merchant=(reference,paymentId,merchantId)=>({id:merchantId,external_reference:reference,preference_id:'pref_'+reference,payments:[{id:Number(paymentId)}]});
 await assert.rejects(ctl.reconcilePayment('122','B'),{code:'nao-autorizado'});
 byPayment.set('122',payment(winner,'122','432',{status:'pending'}));
 assert.equal((await ctl.reconcilePayment('122','servidor')).status,'nao-aprovado');
 assert.equal((await data('reservasSaldoOficial','ultima')).quantidades.PP,1);
 byPayment.set('122',payment(winner,'122','432',{transaction_amount:121.16}));
 byMerchant.set('432',merchant(winner,'122','432'));
 await assert.rejects(ctl.reconcilePayment('122','servidor'),{code:'pagamento-incompativel'});
 byPayment.set('122',payment(winner,'122','432',{live_mode:false}));
 await assert.rejects(ctl.reconcilePayment('122','servidor'),{code:'pagamento-incompativel'});
 byPayment.set('122',payment(winner,'122','432'));
 byMerchant.set('432',{...merchant(winner,'122','432'),preference_id:'outra'});
 await assert.rejects(ctl.reconcilePayment('122','servidor'),{code:'pagamento-incompativel'});
 byMerchant.set('432',merchant(winner,'122','432'));
 assert.equal((await ctl.reconcilePayment('122','servidor')).status,'aprovado');
 assert.equal((await ctl.reconcilePayment('122','servidor')).status,'ja-aprovado');
 assert.equal((await data('pedidos',winner)).status,'Pagamento Aprovado');
 assert.equal((await data('produtos','ultima')).tamanhos.PP,1);
 const packed=await Promise.all([ctl.pack(winner,'equipe'),ctl.pack(winner,'equipe')]);
 assert.deepEqual(packed.map(r=>r.status).sort(),['confirmada','ja-confirmada']);
 assert.equal((await data('produtos','ultima')).tamanhos.PP,0);
 await ctl.start('fechar','fechar');
 await assert.rejects(ctl.closeUnpaid('fechar','servidor'),{code:'checkout-ainda-pagavel'});
 byClosed.set('fechar',{reference:'fechar',preferenceId:'pref_fechar',futurePaymentsBlocked:true,noPendingOrApprovedPayments:true,reviewComplete:true});
 assert.equal((await ctl.closeUnpaid('fechar','servidor')).status,'liberada');
 assert.equal((await ctl.closeUnpaid('fechar','servidor')).status,'ja-liberada');
 assert.equal((await data('produtos','fechar')).tamanhos.PP,1);
 assert.equal((await ctl.start('outro','outro')).status,'checkout-disponivel');
 await ctl.start('devolucao','devolucao');
 byPayment.set('777',payment('devolucao','777','988'));
 byMerchant.set('988',merchant('devolucao','777','988'));
 assert.equal((await ctl.reconcilePayment('777','servidor')).status,'aprovado');
 byPayment.set('777',payment('devolucao','777','988',{status:'refunded',transaction_amount_refunded:111.16}));
 // No refund event was sent to the service yet. Packing itself must recheck the provider.
 await assert.rejects(ctl.pack('devolucao','equipe'),{code:'pagamento-nao-verificado'});
 assert.equal((await ctl.reconcilePayment('777','servidor')).status,'revisao-financeira');
 assert.equal((await data('produtos','devolucao')).tamanhos.PP,1);
 assert.equal((await ctl.start('ambiguo','ambiguo')).status,'checkout-em-revisao');
 assert.equal((await ctl.start('ambiguo','ambiguo')).status,'checkout-em-revisao');
 assert.equal(calls.filter(c=>c.reference==='ambiguo').length,1);
 assert.equal((await data('reservasSaldoOficial','cautela')).quantidades.PP,1);
 console.log('OK: reserva antes da preferência; aprovação oficial validada; saldo baixado uma vez; cancelamento comprovado libera; estorno bloqueia; timeout não cria segunda preferência.');
}finally{await db.terminate();}
