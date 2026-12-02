// Server-only draft. Do not expose these functions directly to a browser.
const ID=/^[A-Za-z0-9_-]{1,120}$/;
const SIZE='PP|P|M|G|GG';
const LINE=new RegExp('^([A-Za-z0-9_-]{1,120})(?:::|:)('+SIZE+')$');
const collection={orders:'pedidos',sku:'produtos',balance:'reservasSaldoOficial',holds:'reservasEstoqueOficial',evidence:'pagamentosEstoqueOficial',audit:'movimentosEmbalagemOficial'};
class EstoqueError extends Error {constructor(code,message){super(message);this.code=code;}}
const fail=(c,t)=>{throw new EstoqueError(c,t)};
const ref=(db,group,id)=>db.collection(collection[group]).doc(id);
const get=async(tx,ref)=>{const snap=await tx.get(ref);return snap.exists?snap.data():null};
const key=x=>x.produtoId+':'+x.tamanho;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const nonnegative=x=>Number.isSafeInteger(x)&&x>=0;
function checkId(id){if(typeof id!=='string'||!ID.test(id))fail('id-invalido','Pedido inválido.');}
export function normalizeOrderItems(itens){
  if(!Array.isArray(itens)||itens.length<1||itens.length>50)fail('itens-invalidos','Itens inválidos.');
  const grouped=new Map();
  for(const item of itens){
    const m=typeof item?.id==='string'&&LINE.exec(item.id);
    if(!m||!Number.isSafeInteger(item.qtd)||item.qtd<1||item.qtd>100)fail('itens-invalidos','Produto, tamanho ou quantidade inválidos.');
    const entry={produtoId:m[1],tamanho:m[2],qtd:item.qtd};
    const k=key(entry),old=grouped.get(k);
    if(old)entry.qtd+=old.qtd;
    if(entry.qtd>100)fail('itens-invalidos','Quantidade total do tamanho inválida.');
    grouped.set(k,entry);
  }
  const parsed=[...grouped.values()].sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
  if(new Set(parsed.map(e=>e.produtoId)).size>20)fail('itens-invalidos','Limite de 20 produtos distintos.');
  return parsed;
}
function fromHold(hold){
  if(!Array.isArray(hold?.itens))fail('reserva-inconsistente','Reserva inválida.');
  return normalizeOrderItems(hold.itens.map(o=>({id:key(o),qtd:o.qtd})));
}
function validateOrder(order){
  if(!order||('modo' in order && order.modo!=='producao'))fail('pedido-invalido','Pedido oficial não encontrado.');
  return normalizeOrderItems(order.itens);
}
function validateEvidence(e,orderId,hold,status){
  if(!e||e.modo!=='producao'||e.provedor!=='mercado-pago'||e.pedidoId!==orderId||
    e.status!==status||e.chaveReserva!==hold.chave||e.moeda!=='BRL'||
    !Number.isSafeInteger(e.valorCentavos)||e.valorCentavos!==hold.valorCentavos)
    fail('pagamento-nao-verificado','Sem confirmação financeira compatível no servidor.');
  if(status==='approved'&&(typeof e.pagamentoId!=='string'||!/^\d{1,30}$/.test(e.pagamentoId)))
    fail('pagamento-nao-verificado','Identificador de pagamento inválido.');
}
async function inventory(tx,db,items){
  const list=new Map();
  // Stable lock acquisition order, and all reads precede writes.
  for(const item of items){
    if(list.has(item.produtoId))continue;
    const product=ref(db,'sku',item.produtoId),reserved=ref(db,'balance',item.produtoId);
    const current=await get(tx,product),balance=await get(tx,reserved);
    if(!current||(!current.tamanhos||typeof current.tamanhos!=='object'||Array.isArray(current.tamanhos))||
       (balance&&(!balance.quantidades||typeof balance.quantidades!=='object'||Array.isArray(balance.quantidades))))
      fail('estoque-invalido','Cadastro ou saldo reservado inválido.');
    list.set(item.produtoId,{product,reserved,current,physical:{...current.tamanhos},qty:{...(balance?.quantidades??{})}});
  }
  return list;
}
// Called only after the server validates buyer/session and reprices products, coupon and shipping.
// chave is the server-generated, stable checkout idempotency key for this order, not customer input.
export async function holdBeforeCheckout(db,orderId,{chave,valorCentavos,itensValidados}={}){
  checkId(orderId);
  if(typeof chave!=='string'||!ID.test(chave)||!Number.isSafeInteger(valorCentavos)||valorCentavos<1||
     valorCentavos>10000000) fail('cotacao-invalida','Cotação oficial ausente ou inválida.');
  const sealed=normalizeOrderItems(itensValidados);
  return db.runTransaction(async tx=>{
    const oref=ref(db,'orders',orderId),href=ref(db,'holds',orderId);
    const order=await get(tx,oref), before=await get(tx,href);
    const items=validateOrder(order);
    if(!same(sealed,items))fail('pedido-alterado','Os itens não correspondem à cotação validada.');
    if(before){
      if(before.status==='reservada'&&before.chave===chave&&before.valorCentavos===valorCentavos&&same(items,fromHold(before)))
        return {status:'ja-reservada'};
      fail('reserva-existente','Pedido já possui outro estado ou outra reserva.');
    }
    if(order.status!=='Aguardando Pagamento')fail('pedido-invalido','Pedido não está aguardando pagamento.');
    const available=await inventory(tx,db,items);
    for(const item of items){
      const row=available.get(item.produtoId),n=row.physical[item.tamanho],r=row.qty[item.tamanho]??0;
      if(row.current.visivel===false||!nonnegative(n)||!nonnegative(r)||n-r<item.qtd)
        fail('estoque-insuficiente','Saldo disponível insuficiente no tamanho '+item.tamanho+'.');
      row.qty[item.tamanho]=r+item.qtd;
    }
    for(const row of available.values())tx.set(row.reserved,{quantidades:row.qty});
    tx.create(href,{pedidoId:orderId,chave,valorCentavos,status:'reservada',itens:items});
    return {status:'reservada'};
  });
}
// Caller must validate Firebase admin (UID, not a user-supplied actor), then invoke.
// Evidence is written by the verified financial integration, never received from a browser.
export async function confirmOfficialPacking(db,orderId,{adminUid}={}){
  checkId(orderId);
  if(typeof adminUid!=='string'||!ID.test(adminUid))fail('admin-ausente','Administrador autenticado obrigatório.');
  return db.runTransaction(async tx=>{
    const oref=ref(db,'orders',orderId),href=ref(db,'holds',orderId),aref=ref(db,'audit',orderId);
    const order=await get(tx,oref), hold=await get(tx,href), movement=await get(tx,aref);
    const current=validateOrder(order);
    if(hold?.status==='embalada'&&movement?.pedidoId===orderId&&order.embalagemConfirmada===true)
      return {status:'ja-confirmada'};
    if(!hold||hold.status!=='reservada'||hold.pedidoId!==orderId||movement||order.embalagemConfirmada===true)
      fail('reserva-inconsistente','Reserva ativa ou controle da embalagem indisponível.');
    const items=fromHold(hold);
    if(!same(items,current))fail('pedido-alterado','Os itens do pedido mudaram. Nenhuma baixa foi feita.');
    const payment=await get(tx,ref(db,'evidence',orderId));
    validateEvidence(payment,orderId,hold,'approved');
    const data=await inventory(tx,db,items),moves=[];
    for(const item of items){
      const row=data.get(item.produtoId),before=row.physical[item.tamanho],reserved=row.qty[item.tamanho]??0;
      if(!nonnegative(before)||!nonnegative(reserved)||reserved<item.qtd||before<reserved)
        fail('estoque-insuficiente','Saldo físico abaixo da reserva. Nenhuma baixa foi feita.');
      row.physical[item.tamanho]=before-item.qtd;
      row.qty[item.tamanho]=reserved-item.qtd;
      moves.push({...item,antes:before,depois:row.physical[item.tamanho]});
    }
    for(const row of data.values()){
      tx.update(row.product,{tamanhos:row.physical});
      tx.set(row.reserved,{quantidades:row.qty});
    }
    tx.update(href,{status:'embalada'});
    tx.update(oref,{embalagemConfirmada:true});
    tx.create(aref,{pedidoId:orderId,adminUid,pagamentoId:payment.pagamentoId,movimentos:moves});
    return {status:'confirmada',movimentos:moves};
  });
}
// Release an unfulfilled hold only after a trusted reconciliation says this checkout cannot still be paid.
export async function releaseClosedCheckout(db,orderId){
  checkId(orderId);
  return db.runTransaction(async tx=>{
    const href=ref(db,'holds',orderId),hold=await get(tx,href);
    if(!hold||hold.pedidoId!==orderId)fail('reserva-inconsistente','Reserva não encontrada.');
    if(hold.status==='liberada')return {status:'ja-liberada'};
    if(hold.status!=='reservada')fail('reserva-inconsistente','A baixa já ocorreu. Devolução exige conferência física.');
    const evidence=await get(tx,ref(db,'evidence',orderId));
    if(!['encerrado-sem-cobranca','estorno-integral-antes-envio'].includes(evidence?.status)||evidence.fimDefinitivo!==true)
      fail('pagamento-nao-verificado','O pedido ainda pode ser pago ou não tem encerramento financeiro definitivo.');
    validateEvidence(evidence,orderId,hold,evidence.status);
    const items=fromHold(hold), data=await inventory(tx,db,items);
    for(const item of items){
      const row=data.get(item.produtoId),r=row.qty[item.tamanho];
      if(!nonnegative(r)||r<item.qtd)fail('reserva-inconsistente','Saldo reservado inconsistente.');
      row.qty[item.tamanho]=r-item.qtd;
    }
    for(const row of data.values())tx.set(row.reserved,{quantidades:row.qty});
    tx.update(href,{status:'liberada'});
    return {status:'liberada'};
  });
}
