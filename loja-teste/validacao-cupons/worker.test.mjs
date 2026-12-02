import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import worker from './worker-v6.2.mjs';
const origin='https://example.test', base='https://worker.test', env={
 LOJA_URL:origin+'/repo/', FIREBASE_CLIENT_EMAIL:'fake@example.test', FIREBASE_PROJECT_ID:'fake',
 FIREBASE_PRIVATE_KEY:generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}).privateKey,
 MP_TESTE_ACCESS_TOKEN:'test', MP_TESTE_WEBHOOK_SECRET:'test'
};
let coupon='NOVO_03', active=true, rate=12.5, amount, saved, calls=0;
const pack=v=>typeof v==='string'?{stringValue:v}:typeof v==='number'?{doubleValue:v}:typeof v==='boolean'?{booleanValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(pack)}}:{mapValue:{fields:fields(v)}};
const fields=x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,pack(v)]));
const doc=x=>Response.json({fields:fields(x),updateTime:'2026-12-02T00:00:00Z'});
globalThis.fetch=async (input, options={})=>{
 const url=new URL(input);
 if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'fake'});
 if(url.hostname==='api.mercadopago.com'){calls++;amount=JSON.parse(options.body).items[0].unit_price;return Response.json({id:'TEST',init_point:'https://www.mercadopago.com.br/test'});}
 assert.equal(url.hostname,'firestore.googleapis.com');
 if(url.pathname.endsWith('/pedidosTeste/abc')){
  if(options.method==='PATCH'){saved=JSON.parse(options.body).fields;return Response.json({});}
  return doc({modo:'teste',itens:[{id:'P1:M',qtd:1}],subtotal:100,total:110,frete:{preco:10},cupom:coupon});
 }
 if(url.pathname.endsWith('/produtos/P1'))return doc({preco:100,tamanhos:{M:3}});
 if(url.pathname.endsWith('/afiliadas/NOVO_03'))return doc({codigo:'NOVO_03',ativa:active,percent:8,descontoPercentual:rate,whatsapp:'NÃO RETORNAR'});
 if(url.pathname.includes('/afiliadas/'))return new Response(null,{status:404});
 assert.fail('Chamada inesperada: '+url);
};
const post=(route,input,o=origin)=>worker.fetch(new Request(base+route,{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(input)}),env);
let r=await post('/cupom-teste',{cupom:' novo_03 '});
assert.deepEqual(await r.json(),{cupom:'NOVO_03',descontoPercentual:12.5});
assert.equal((await post('/cupom-teste',{cupom:'ITAVELHO'})).status,422);
assert.equal((await post('/cupom-teste',{cupom:'NOVO_03'},'https://other.test')).status,403);
active=false;assert.equal((await post('/cupom-teste',{cupom:coupon})).status,422);active=true;
assert.equal((await post('/criar-pagamento',{pedidoId:'abc',descontoPercentual:99})).status,409);
assert.equal(calls,0);
assert.equal((await post('/criar-pagamento',{pedidoId:'abc',descontoPercentual:12.5})).status,200);
assert.equal(amount,97.5);
assert.equal(saved.mp_subtotal_validado.doubleValue,87.5);
assert.equal(saved.mp_cupom_validado.mapValue.fields.commissionRate.integerValue,'8');
coupon='ITAVELHO';assert.equal((await post('/criar-pagamento',{pedidoId:'abc',descontoPercentual:12.5})).status,422);
assert.equal(calls,1);
coupon='';assert.equal((await post('/criar-pagamento',{pedidoId:'abc'})).status,200);assert.equal(amount,110);
console.log('OK: consulta dinâmica, cupom inválido/inativo, origem, valor e taxa inconsistentes, desconto exclui frete, compra sem cupom.');
