import assert from 'node:assert/strict';
import { confirmPacking } from './confirmar-embalagem.mjs';
const O='embalagemPedidosTeste/pedido-a', P='embalagemProdutosTeste/peca-a', Q='embalagemProdutosTeste/peca-b', M='embalagemMovimentosTeste/pedido-a';
const order=(mp_status='approved',itens=[{id:'peca-a:PP',qtd:2}])=>({ambiente:'isolado',mp_status,itens});
function fixture(o=order()) {
  const data=new Map([[O,o],[P,{ambiente:'isolado',tamanhos:{PP:5,M:4}}],[Q,{ambiente:'isolado',tamanhos:{M:1}}],['produtos/peca-a',{tamanhos:{PP:100}}]]);
  const collections=new Set(), copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
  let version=0,retries=0;
  const db={collection(name){collections.add(name);return {doc:id=>name+'/'+id}},
    async runTransaction(f){for(let attempts=0;attempts<5;attempts++){
      const v=version,shadow=new Map([...data].map(([key,val])=>[key,copy(val)])),pending=[];
      const result=await f({async get(ref){assert.equal(pending.length,0,'todas as leituras antes das escritas');return {exists:shadow.has(ref),data:()=>copy(shadow.get(ref))}},
        update(ref,fields){assert.ok(shadow.has(ref));pending.push([ref,{...shadow.get(ref),...copy(fields)}]);},
        set(ref,fields){pending.push([ref,copy(fields)]);}});
      if(v!==version){retries++;continue;}
      for(const [ref,value] of pending)data.set(ref,value);
      if(pending.length)version++;
      return result;
    }throw Error('Concorrência não resolvida');}};
  return {data,db,collections,get retries(){return retries}};
}
const x=fixture(order('pending'));
assert.equal(x.data.get(P).tamanhos.PP,5);
await assert.rejects(confirmPacking(x.db,'pedido-a'),/sem pagamento aprovado/);
x.data.set(O,order()); // Simula confirmação do pagamento sem tocar no estoque.
assert.equal(x.data.get(P).tamanhos.PP,5);
assert.equal((await confirmPacking(x.db,'pedido-a')).status,'confirmada');
assert.equal(x.data.get(P).tamanhos.PP,3);
assert.equal((await confirmPacking(x.db,'pedido-a')).status,'ja-confirmada');
assert.equal(x.data.get(P).tamanhos.PP,3);
assert.equal(x.data.get(M).movimentos[0].quantidade,2);
assert.equal(x.data.get('produtos/peca-a').tamanhos.PP,100);
assert.deepEqual([...x.collections].sort(),['embalagemMovimentosTeste','embalagemPedidosTeste','embalagemProdutosTeste']);
const y=fixture(order('approved',[{id:'peca-a:PP',qtd:2},{id:'peca-b:M',qtd:2}]));
await assert.rejects(confirmPacking(y.db,'pedido-a'),/insuficiente/);
assert.equal(y.data.get(P).tamanhos.PP,5);
assert.equal(y.data.get(O).embalagemConfirmada,undefined);
assert.equal(y.data.has(M),false);
const z=fixture(order('approved',[{id:'peca-a:PP',qtd:1},{id:'peca-a:PP',qtd:1}]));
assert.deepEqual((await Promise.all([confirmPacking(z.db,'pedido-a'),confirmPacking(z.db,'pedido-a')])).map(r=>r.status).sort(),['confirmada','ja-confirmada']);
assert.equal(z.data.get(P).tamanhos.PP,3);
assert.equal(z.data.get(M).movimentos.length,1);
assert.ok(z.retries>0);
const c=fixture({...order(),estornado:true});
await assert.rejects(confirmPacking(c.db,'pedido-a'),/sem pagamento aprovado/);
assert.equal(c.data.get(P).tamanhos.PP,5);
console.log('OK: pagamento não baixa; embalagem baixa 5 → 3 uma vez; PP, quantidade agrupada, concorrência, pendência, estorno e rollback.');
