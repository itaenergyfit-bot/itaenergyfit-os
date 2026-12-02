import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {Firestore} from '@google-cloud/firestore';
import {createOfficialApi} from './api-oficial.mjs';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8091')throw Error('Emulador obrigatório.');
const projectId='demo-ita-acesso-oficial',db=new Firestore({projectId});
const origin='https://shop.example.test',base='https://api.example.test';
const secret='segredo-ficticio-somente-testes',mail='admin@example.test',now=Date.UTC(2026,11,2,20);
const TOK={Ana:'demo_Ana_1234567890123456',Bia:'demo_Bia_1234567890123456',Admin:'demo_Admin1234567890123456',Clone:'demo_Clone1234567890123456',Outsider:'demo_Outsider123456789012',Wrong:'demo_Wrong1234567890123456',Revoked:'demo_Revoked123456789012'};
const claim=(uid,over={})=>({uid,aud:projectId,iss:'https://securetoken.google.com/'+projectId,firebase:{sign_in_provider:'anonymous'},...over});
const logged=new Map([[TOK.Ana,claim('ana')],[TOK.Bia,claim('bia')],[TOK.Admin,claim('admin',{email:mail,email_verified:true,firebase:{sign_in_provider:'password'}})],[TOK.Clone,claim('clone',{email:mail,email_verified:true,firebase:{sign_in_provider:'password'}})],[TOK.Outsider,claim('admin',{email:mail,email_verified:false,firebase:{sign_in_provider:'password'}})],[TOK.Wrong,claim('ana',{aud:'other'})]]);
const doc=(c,id)=>db.collection(c).doc(id);
let calls=0,lookups=0,deniedUid='',ref='';
const handler=createOfficialApi({enabled:true,db,projectId,merchantEmail:mail,operatorUids:['admin'],webhookSecret:secret,allowedOrigins:[origin],clock:()=>now,collectorId:'55',
 async verifyIdToken(token,revocation){assert.equal(revocation,true);if(!logged.has(token))throw Error('Token recusado');return logged.get(token);},
 async admit({uid}){return uid!==deniedUid;},
 quoteOfficial:async id=>({itens:(await doc('pedidos',id).get()).data()?.itens,valorCentavos:11116}),
 provider:{
  async createPreference({reference,amountCents}){calls++;ref=reference;assert.equal(amountCents,11116);return {id:'preferencia',url:'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=preferencia'};},
  async getPayment(id){lookups++;return {id,external_reference:ref,live_mode:true,collector_id:55,currency_id:'BRL',transaction_amount:111.16,status:'approved',order:{id:7}};},
  async getMerchantOrder(){return {id:7,external_reference:ref,preference_id:'preferencia',payments:[{id:6}]};},
  async verifyClosedUnpaid(){return {reviewComplete:false};}
 }});
const order={cliente:'Cliente teste',whatsapp:'11000000000',cep:'01001000',endereco:'Endereço fictício 100',cupom:'',freteId:'2',itens:[{id:'produto::G',qtd:1}]};
const path='/checkout/preparar',prepare={key:'chave-de-teste-1234567890'};
const req=(p,b,token,opt={})=>new Request(base+p,{method:opt.method??'POST',headers:{'Content-Type':'application/json',Origin:opt.origin??origin,...(token?{Authorization:'Bearer '+token}:{}),...(opt.key?{'X-Idempotency-Key':opt.key}:{})},...(opt.method==='OPTIONS'?{}:{body:JSON.stringify(b)})});
const send=(...x)=>handler(req(...x));
const hook=(id,bodyId=id,opts={})=>{
 const ts=String(opts.time??now/1000), rid='req-19';
 const signed=createHmac('sha256',secret).update('id:'+id+';request-id:'+rid+';ts:'+ts+';').digest('hex');
 return new Request(base+'/webhooks/mercado-pago?data.id='+id,{method:'POST',headers:{'Content-Type':'application/json','x-signature':'ts='+ts+',v1='+signed,'x-request-id':opts.rid??rid},body:JSON.stringify({type:'payment',data:{id:bodyId},status:'dados do navegador não são prova'})});
};
try{
 assert.equal((await createOfficialApi()()).status,503);
 const res=await send(path,null,null,{method:'OPTIONS'});
 assert.equal(res.status,204);assert.equal(res.headers.get('Access-Control-Allow-Origin'),origin);
 assert.equal((await send(path,order,TOK.Ana,{origin:'https://other.example.test',...prepare})).status,403);
 assert.equal((await send(path,order,null,prepare)).status,403);
 assert.equal((await send(path,order,TOK.Wrong,prepare)).status,403);
 assert.equal((await send(path,order,TOK.Revoked,prepare)).status,403);
 deniedUid='ana';assert.equal((await send(path,order,TOK.Ana,prepare)).status,429);deniedUid='';
 assert.equal((await send(path,{...order,total:1},TOK.Ana,prepare)).status,400);
 assert.equal((await send(path,{...order,endereco:'x'.repeat(20000)},TOK.Ana,prepare)).status,413);
 await doc('produtos','produto').set({tamanhos:{G:1}});
 const first=await send(path,order,TOK.Ana,prepare);assert.equal(first.status,200);
 const a=await first.json();
 assert.deepEqual(await (await send(path,order,TOK.Ana,prepare)).json(),a);
 assert.equal((await send(path,{...order,endereco:'Endereço diferente'},TOK.Ana,prepare)).status,409);
 const p=(await doc('pedidos',a.pedidoId).get()).data();
 assert.equal(p.compradorUid,'ana');assert.equal(p.total,undefined);
 assert.equal((await send('/checkout/redirecionar',{pedidoId:a.pedidoId},TOK.Bia)).status,403);
 assert.equal(calls,0);
 assert.equal((await send('/checkout/redirecionar',{pedidoId:a.pedidoId},TOK.Ana)).status,200);
 assert.equal(calls,1);
 assert.equal((await handler(hook('6','6',{rid:'alterado'}))).status,401);
 assert.equal((await handler(hook('6','7'))).status,400);
 assert.equal((await handler(hook('6','6',{time:now/1000-306}))).status,401);
 assert.equal(lookups,0);
 for(const token of [TOK.Ana,TOK.Clone,TOK.Outsider])assert.equal((await send('/embalagens/confirmar',{pedidoId:a.pedidoId},token)).status,403);
 assert.equal((await send('/embalagens/confirmar',{pedidoId:a.pedidoId},TOK.Admin)).status,409);
 assert.deepEqual(await (await handler(hook('6'))).json(),{recebido:true});
 assert.deepEqual(await (await handler(hook('6'))).json(),{recebido:true});
 const proof=(await doc('pagamentosEstoqueOficial',a.pedidoId).get()).data();
 assert.equal(proof.pagamentoId,'6');
 assert.deepEqual(await (await send('/embalagens/confirmar',{pedidoId:a.pedidoId},TOK.Admin)).json(),{status:'confirmada'});
 assert.deepEqual(await (await send('/embalagens/confirmar',{pedidoId:a.pedidoId},TOK.Admin)).json(),{status:'ja-confirmada'});
 assert.equal((await doc('produtos','produto').get()).data().tamanhos.G,0);
 console.log('OK: sessão vinculada ao pedido, operador autorizado por UID, webhook verificado, baixa única, API desligada por padrão.');
}finally{await db.terminate();}
