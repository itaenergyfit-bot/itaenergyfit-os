const SAFE=/^[A-Za-z0-9_-]{1,120}$/;
const SIZES=new Set(['PP','P','M','G','GG']);

// Isolated fixtures only. No dependency on the live catalog or paid order documents.
export async function confirmPacking(db, fixtureId, {verifySource}={}) {
  if (typeof fixtureId!=='string'||!SAFE.test(fixtureId)) throw Error('Identificador de teste inválido.');
  const order=db.collection('embalagemPedidosTeste').doc(fixtureId);
  const ledger=db.collection('embalagemMovimentosTeste').doc(fixtureId);
  const stock=db.collection('embalagemProdutosTeste');
  return db.runTransaction(async tx=>{
    const snap=await tx.get(order);
    if (!snap.exists||snap.data().ambiente!=='isolado') throw Error('Pedido isolado não encontrado.');
    const o=snap.data();
    if (o.mp_status!=='approved'||o.estornado===true||o.cancelado===true) throw Error('Pedido sem pagamento aprovado.');
    if (verifySource) await verifySource(tx,o,fixtureId);
    const previous=await tx.get(ledger);
    if (o.embalagemConfirmada===true&&previous.exists) return {status:'ja-confirmada'};
    if (o.embalagemConfirmada===true||previous.exists) throw Error('Controle de baixa inconsistente; nenhuma alteração feita.');
    if (!Array.isArray(o.itens)||o.itens.length<1||o.itens.length>40) throw Error('Itens inválidos.');
    const required=new Map();
    for (const item of o.itens) {
      const m=typeof item?.id==='string'&&/^([A-Za-z0-9_-]{1,120}):([A-Z]{1,2})$/.exec(item.id);
      if (!m||!SIZES.has(m[2])||!Number.isSafeInteger(item.qtd)||item.qtd<1||item.qtd>100) throw Error('Item ou tamanho inválido.');
      const bySize=required.get(m[1])??new Map();
      bySize.set(m[2],(bySize.get(m[2])??0)+item.qtd);
      required.set(m[1],bySize);
    }
    const changes=[], movements=[];
    for (const [id, bySize] of required) {
      const ref=stock.doc(id), product=await tx.get(ref);
      if(!product.exists||product.data().ambiente!=='isolado') throw Error('Produto isolado não encontrado.');
      const tamanhos={...product.data().tamanhos};
      for (const [size, qty] of bySize) {
        const before=tamanhos[size];
        if (!Number.isSafeInteger(before)||before<qty) throw Error('Estoque insuficiente no tamanho '+size+'.');
        tamanhos[size]=before-qty;
        movements.push({produtoId:id,tamanho:size,quantidade:qty,antes:before,depois:before-qty});
      }
      changes.push([ref,tamanhos]);
    }
    for (const [ref,tamanhos] of changes) tx.update(ref,{tamanhos});
    tx.update(order,{embalagemConfirmada:true});
    tx.set(ledger,{ambiente:'isolado',pedidoId:fixtureId,movimentos:movements});
    return {status:'confirmada',movimentos:movements};
  });
}
