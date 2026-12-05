import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAffiliateLinks} from './links-afiliadas.mjs';
import {buildOfficialQuote} from '../checkout/cotacao-oficial.mjs';
const old='https://itaenergyfit-bot.github.io/itaenergyfit-os/';
const target='https://vitrine.example.test/';
const links=createAffiliateLinks(target);
test('converts old badge variants to one new fixed destination, preserving only ref',()=>{
 assert.equal(links.legacyDestination(old+'?ref=eliana01'),target+'?ref=ELIANA01');
 assert.deepEqual(links.readStore(links.legacyDestination(old+'?ref=THAYSA02')),{status:'informado',code:'THAYSA02'});
 assert.equal(links.legacyDestination(old+'loja-teste/index.html?ref=THAYSA02&redirect=https://wrong.example#unused'),target+'?ref=THAYSA02');
 assert.equal(links.legacyDestination(old+'loja-teste/'),target);
 assert.equal(links.badge('THAYSA02'),target+'?ref=THAYSA02');
 assert.throws(()=>createAffiliateLinks(old));
});
test('wrong host, paths, duplicates and malformed values cannot bind an affiliate',()=>{
 for(const bad of [old+'sistema/?ref=THAYSA02',old+'?ref=ELIANA01&ref=THAYSA02',
  old+'?ref=%3Cb%3E','https://other.github.io/itaenergyfit-os/?ref=ELIANA01',old+'?ref=ABC%20']) {
  assert.equal(links.legacyDestination(bad),null);
 }
 assert.deepEqual(links.readStore(target+'?ref=ABC&ref=ABC'),{status:'invalido',code:null});
 assert.deepEqual(links.readStore(target+'admin/?ref=ABC'),{status:'invalido',code:null});
 assert.deepEqual(links.readStore(target),{status:'ausente',code:null});
 assert.deepEqual(links.readStore(target+'index.html?ref=ABC'),{status:'informado',code:'ABC'});
});
test('Eliana and Thaysa reference distinct validated coupons in the checkout quote',async()=>{
 const affiliateReads=[];
 const codes=new Map([['ELIANA01',{ativa:true,codigo:'ELIANA01',descontoPercentual:10}],
                      ['THAYSA02',{ativa:true,codigo:'THAYSA02',descontoPercentual:5}]]);
 const affiliates=['ELIANA01','THAYSA02'];
 const orders=new Map(affiliates.map((code,i)=>['pedido'+i,{
  cep:'01001000',cupom:links.readStore(links.legacyDestination(old+'loja-teste/?ref='+code)).code,
  status:'Aguardando Pagamento',itens:[{id:'peca::G',qtd:1}],frete:{id:'SEDEX'}
 }]));
 const records={pedidos:orders,afiliadas:codes,produtos:new Map([['peca',{preco:110,tamanhos:{G:6}}]])};
 const db={collection:col=>({doc:key=>({get:async()=>{
  if(col==='afiliadas')affiliateReads.push(key);
  return {exists:records[col].has(key),data:()=>records[col].get(key)};
 }})})};
 const quote=buildOfficialQuote({db,quoteShipping:async()=>({id:'SEDEX',centavos:1216,tipo:'transportadora'})});
 const quotes=await Promise.all([quote('pedido0'),quote('pedido1')]);
 assert.deepEqual(quotes.map(q=>[q.cupom,q.valorCentavos]),[['ELIANA01',11116],['THAYSA02',11666]]);
 assert.deepEqual(affiliateReads.sort(),affiliates);
 codes.get('THAYSA02').ativa=false;
 await assert.rejects(quote('pedido1'),{code:'cupom-invalido'});
});
