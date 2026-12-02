import assert from 'node:assert/strict';
import {buildOfficialQuote} from './cotacao-oficial.mjs';
const state=new Map([
 ['pedidos/X',{status:'Aguardando Pagamento',cep:'88850000',endereco:'Endereço de teste',cupom:'ELIANA01',itens:[{id:'A::G',qtd:1,preco:1}],subtotal:1,total:2,frete:{id:'sedex',preco:1}}],
 ['produtos/A',{preco:'R$ 110,00',tamanhos:{G:3}}],
 ['afiliadas/ELIANA01',{ativa:true,codigo:'ELIANA01',descontoPercentual:10}]
]);
const db={collection:c=>({doc:id=>({get:async()=>({exists:state.has(c+'/'+id),data:()=>state.get(c+'/'+id)})})})};
let selected={id:'sedex',tipo:'transportadora',centavos:1216};
const q=buildOfficialQuote({db,quoteShipping:async opts=>{assert.equal(opts.cep,'88850000');assert.ok(!('preco' in opts));return selected;}});
assert.deepEqual(await q('X'),{itens:[{id:'A:G',qtd:1}],valorCentavos:11116,subtotalCentavos:11000,descontoCentavos:1100,freteCentavos:1216,cupom:'ELIANA01'});
state.get('afiliadas/ELIANA01').ativa=false;
await assert.rejects(q('X'),{code:'cupom-invalido'});
state.get('afiliadas/ELIANA01').ativa=true;
state.get('pedidos/X').frete.id='motoboy';
selected={id:'motoboy',tipo:'motoboy',centavos:1000,bairroTarifa:'Centro',bairroVerificado:'Outra região',enderecoVerificado:true};
await assert.rejects(q('X'),{code:'bairro-nao-confirmado'});
selected={...selected,bairroVerificado:'Centro',enderecoVerificado:false};
await assert.rejects(q('X'),{code:'bairro-nao-confirmado'});
selected={...selected,enderecoVerificado:true};
assert.equal((await q('X')).valorCentavos,10900);
console.log('OK: preço falso e frete do navegador ignorados; desconto só nos produtos; motoboy incompatível recusado.');
