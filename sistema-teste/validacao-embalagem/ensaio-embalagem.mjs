import { confirmPacking } from './confirmar-embalagem.mjs';

export const ADMIN_EMAIL='itaenergyfit@gmail.com';
const ID=/^[A-Za-z0-9_-]{1,80}$/;
const SKU=/^([A-Za-z0-9_-]{1,120}):(PP|P|M|G|GG)$/;
const stock='embalagemProdutosTeste', orders='embalagemPedidosTeste', ledger='embalagemMovimentosTeste';
const idOk=id=>{if(typeof id!=='string'||!ID.test(id))throw Error('Selecione um pedido de teste.');};
export function userIsAdmin(claims){
  return claims?.email===ADMIN_EMAIL && claims?.email_verified===true;
}
function paid(snap){
  const d=snap.data();
  if(!snap.exists||d.modo!=='teste'||d.mp_modo!=='teste'||d.mp_status!=='approved'||
    typeof d.mp_payment_id!=='string'||!/^\d{1,30}$/.test(d.mp_payment_id)||
    /ESTORN|REFUND|CHARGEBACK|REEMBOLS|CANCEL/i.test(String(d.status??'')))throw Error('Selecione um pedido de teste aprovado e não cancelado.');
  return d;
}
function itemsOf(o){
  if(!Array.isArray(o.itens)||!o.itens.length||o.itens.length>40)throw Error('Itens do pedido inválidos.');
  const products=new Map(), rows=[];
  for(const item of o.itens){
    const m=typeof item?.id==='string'&&SKU.exec(item.id),n=item?.qtd;
    if(!m||!Number.isSafeInteger(n)||n<1||n>100)throw Error('Item ou quantidade do pedido inválida.');
    if(!products.has(m[1]))products.set(m[1],new Map());
    const sizes=products.get(m[1]);sizes.set(m[2],(sizes.get(m[2])??0)+n);
    rows.push({id:item.id,qtd:n});
  }
  if(products.size>8)throw Error('Este ensaio aceita até 8 produtos diferentes.');
  return {products,signature:JSON.stringify(rows)};
}
export async function preparePacking(db,id){
  idOk(id);
  const fixture=db.collection(orders).doc(id), source=db.collection('pedidosTeste').doc(id);
  const run=()=>db.runTransaction(async tx=>{
    const original=paid(await tx.get(source));
    const {products,signature}=itemsOf(original);
    const current=await tx.get(fixture);
    if(current.exists){
      if(current.data().pagamentoOrigem!==original.mp_payment_id||current.data().assinaturaItens!==signature)
        throw Error('O pedido mudou desde a preparação; nenhum saldo foi alterado.');
      return {status:'ja-preparado'};
    }
    const prior=await tx.get(db.collection(ledger).doc(id));
    if(prior.exists)throw Error('Já há um movimento para este pedido; nenhuma preparação foi feita.');
    const byProduct=[],itens=[],simulacao=[];
    for (const [,sizes] of products){
      const codigo='fixture_'+byProduct.length+'_'+id,ref=db.collection(stock).doc(codigo),tamanhos={};
      if((await tx.get(ref)).exists)throw Error('Já há saldo para este pedido; nenhuma preparação foi feita.');
      for(const [tamanho,qtd] of sizes){
        const saldo=qtd+3;
        tamanhos[tamanho]=saldo;
        itens.push({id:codigo+':'+tamanho,qtd});
        simulacao.push({produtoId:codigo,tamanho,quantidade:qtd,antes:saldo,depois:3});
      }
      byProduct.push([ref,{ambiente:'isolado',pedidoId:id,tamanhos}]);
    }
    for(const [ref,value] of byProduct)tx.set(ref,value);
    tx.set(fixture,{ambiente:'isolado',mp_status:'approved',origemPedido:id,pagamentoOrigem:original.mp_payment_id,assinaturaItens:signature,itens,simulacao,embalagemConfirmada:false});
    return {status:'preparado'};
  });
  try{return await run();}catch(e){
    if(e.code==='permission-denied'&&await packingView(db,id).catch(()=>null))return run();
    throw e;
  }
}
export async function confirmPreparedPacking(db,id){
  idOk(id);
  const run=()=>confirmPacking(db,id,{async verifySource(tx,fixture,fixtureId){
    if(fixture.origemPedido!==fixtureId)throw Error('Vínculo do pedido de teste ausente.');
    const original=paid(await tx.get(db.collection('pedidosTeste').doc(fixtureId)));
    if(original.mp_payment_id!==fixture.pagamentoOrigem||itemsOf(original).signature!==fixture.assinaturaItens)
      throw Error('Os itens ou o pagamento mudaram desde a preparação; nenhuma baixa foi feita.');
  }});
  try{return await run();}catch(e){
    // If a second tab committed first, the rules may reject the stale transaction.
    // Only repeat the verified no-op path when a committed movement is visible.
    if(e.code==='permission-denied'&&(await packingView(db,id).catch(()=>null))?.confirmado)return run();
    throw e;
  }
}
export async function packingView(db,id){
  idOk(id);
  const status=await db.collection(orders).doc(id).get({source:'server'});
  if(!status.exists)return null;
  const d=status.data();
  if(d.ambiente!=='isolado'||d.origemPedido!==id||!Array.isArray(d.simulacao))throw Error('Ensaio não reconhecido.');
  const movement=await db.collection(ledger).doc(id).get({source:'server'});
  if(movement.exists!==d.embalagemConfirmada)throw Error('Confirmação em andamento ou registro inconsistente. Consulte de novo.');
  const rows=await Promise.all(d.simulacao.map(async row=>{
    const p=await db.collection(stock).doc(row.produtoId).get({source:'server'});
    const saldo=p.data()?.tamanhos?.[row.tamanho];
    if(!p.exists||p.data().pedidoId!==id||!Number.isSafeInteger(saldo))throw Error('Saldo de teste não encontrado.');
    return {...row,saldo};
  }));
  return {confirmado:d.embalagemConfirmada,rows};
}
