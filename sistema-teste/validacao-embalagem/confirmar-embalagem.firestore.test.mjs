import assert from 'node:assert/strict';
import { Firestore } from '@google-cloud/firestore';
import { confirmPacking } from './confirmar-embalagem.mjs';

if (!/^127\.0\.0\.1:\d{1,5}$/.test(process.env.FIRESTORE_EMULATOR_HOST||'')) {
  throw Error('Este teste só pode usar um emulador em 127.0.0.1.');
}
const db=new Firestore({projectId:'demo-ita-embalagem',preferRest:false});
const stock=db.collection('embalagemProdutosTeste').doc('produto-p');
const stock2=db.collection('embalagemProdutosTeste').doc('produto-q');
const orders=db.collection('embalagemPedidosTeste');
const ledger=db.collection('embalagemMovimentosTeste');
const original=db.collection('produtos').doc('produto-p'); // also in demo only, tests isolation
const paid={ambiente:'isolado',mp_status:'approved',itens:[{id:'produto-p:PP',qtd:2}]};
const balance=async()=>(await stock.get()).data().tamanhos.PP;
try {
  const batch=db.batch();
  batch.set(stock,{ambiente:'isolado',tamanhos:{PP:5,M:9}});
  batch.set(stock2,{ambiente:'isolado',tamanhos:{GG:1}});
  batch.set(original,{tamanhos:{PP:21}});
  batch.set(orders.doc('pedido-ok'),{...paid,mp_status:'pending'});
  batch.set(orders.doc('pedido-saldo'),{...paid,itens:[...paid.itens,{id:'produto-q:GG',qtd:2}]});
  for(const id of ['pedido-ok','pedido-saldo'])batch.delete(ledger.doc(id));
  await batch.commit();
  await assert.rejects(confirmPacking(db,'pedido-ok'),/sem pagamento/);
  await orders.doc('pedido-ok').update({mp_status:'approved'});
  assert.equal(await balance(),5);
  await assert.rejects(confirmPacking(db,'pedido-saldo'),/insuficiente/);
  assert.equal(await balance(),5);
  assert.equal((await ledger.doc('pedido-saldo').get()).exists,false);
  const result=await Promise.all([confirmPacking(db,'pedido-ok'),confirmPacking(db,'pedido-ok')]);
  assert.deepEqual(result.map(x=>x.status).sort(),['confirmada','ja-confirmada']);
  assert.equal(await balance(),3);
  assert.equal((await confirmPacking(db,'pedido-ok')).status,'ja-confirmada');
  assert.equal(await balance(),3);
  assert.equal((await stock.get()).data().tamanhos.M,9);
  assert.equal((await original.get()).data().tamanhos.PP,21);
  assert.deepEqual((await ledger.doc('pedido-ok').get()).data().movimentos,[{produtoId:'produto-p',tamanho:'PP',quantidade:2,antes:5,depois:3}]);
  console.log('Firestore emulado: 5 após pagar, 3 após embalar, 3 após repetir. Saldo insuficiente e catálogo fora do teste intactos.');
} finally { await db.terminate(); }
