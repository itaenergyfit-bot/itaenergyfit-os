// Draft for a trusted server. Not imported by any live page or Worker.
import {holdBeforeCheckout,confirmOfficialPacking,releaseClosedCheckout} from '../estoque/estoque-oficial.mjs';
const ID=/^[A-Za-z0-9_-]{1,120}$/;
const MPID=/^\d{1,30}$/;
const ALLOWED_HOSTS=new Set(['mercadopago.com.br','www.mercadopago.com.br','mercadopago.com','www.mercadopago.com']);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const check=(id,re=ID)=>{if(typeof id!=='string'||!re.test(id))fail('id-invalido','Identificador inválido.');};
const read=async(tx,ref)=>{const d=await tx.get(ref);return d.exists?d.data():null;};
const validLink=value=>{
  if(typeof value!=='string'||value.length>2048)return false;
  try{const u=new URL(value);return u.protocol==='https:'&&ALLOWED_HOSTS.has(u.hostname)&&!u.port&&!u.username&&!u.password&&u.pathname.startsWith('/checkout/');}catch{return false;}
};
const money=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v*100-Math.round(v*100))<1e-7?Math.round(v*100):null;
const denied=()=>fail('nao-autorizado','Operação não autorizada.');
export function buildOfficialCheckout({db,provider,quoteOfficial,authorizeBuyer,authorizeOperator,authorizeReconcile,collectorId}={}){
  if(!db||!provider||[quoteOfficial,authorizeBuyer,authorizeOperator,authorizeReconcile,provider.createPreference,provider.getPayment,provider.getMerchantOrder,provider.verifyClosedUnpaid].some(x=>typeof x!=='function'))throw Error('Adaptadores de servidor obrigatórios.');
  check(collectorId,MPID);
  const ctx=id=>db.collection('checkoutEstoqueOficial').doc(id);
  const hold=id=>db.collection('reservasEstoqueOficial').doc(id);
  const order=id=>db.collection('pedidos').doc(id);
  const proof=id=>db.collection('pagamentosEstoqueOficial').doc(id);
  const bind=id=>db.collection('pagamentosVinculadosOficial').doc(id);
  const intro=state=>{
    if(state.fase==='aberto')return {status:'checkout-disponivel',url:state.url};
    if(state.fase==='pago')return {status:'pagamento-aprovado'};
    if(state.fase==='encerrado')return {status:'checkout-encerrado'};
    if(state.fase==='bloqueado')return {status:'revisao-financeira'};
    return {status:'checkout-em-revisao'};
  };
  const context=async id=>db.runTransaction(tx=>read(tx,ctx(id)));
  async function start(orderId,authContext){
    check(orderId);if(await authorizeBuyer(authContext,orderId)!==true)denied();
    const previous=await context(orderId);
    if(previous)return intro(previous);
    const quote=await quoteOfficial(orderId);
    const expected={chave:orderId,valorCentavos:quote?.valorCentavos,itensValidados:quote?.itens};
    await holdBeforeCheckout(db,orderId,expected);
    const claim=await db.runTransaction(async tx=>{
      const old=await read(tx,ctx(orderId)),reserve=await read(tx,hold(orderId));
      if(old)return {call:false,state:old};
      if(!reserve||reserve.status!=='reservada'||reserve.chave!==orderId||reserve.pedidoId!==orderId||reserve.valorCentavos!==quote.valorCentavos)
        fail('reserva-ausente','Não existe uma reserva válida para a cobrança.');
      const state={fase:'criando',pedidoId:orderId,chaveReserva:reserve.chave,valorCentavos:reserve.valorCentavos};
      tx.create(ctx(orderId),state);
      return {call:true,state};
    });
    if(!claim.call)return intro(claim.state);
    try{
      const p=await provider.createPreference({reference:orderId,amountCents:claim.state.valorCentavos});
      if(!p||typeof p.id!=='string'||!ID.test(p.id)||!validLink(p.url))throw Error('Preferência inválida.');
      const state=await db.runTransaction(async tx=>{
        const current=await read(tx,ctx(orderId));
        if(current?.fase!=='criando')fail('checkout-inconsistente','Checkout exige revisão.');
        const patch={fase:'aberto',preferenciaId:p.id,url:p.url};
        tx.update(ctx(orderId),patch);
        return {...current,...patch};
      });
      return intro(state);
    }catch{
      // A response can be lost after the provider created the preference. Never retry creation blindly.
      await db.runTransaction(async tx=>{
        const current=await read(tx,ctx(orderId));
        if(current?.fase==='criando')tx.update(ctx(orderId),{fase:'revisao'});
      });
      const state=await context(orderId);
      return state?intro(state):{status:'checkout-em-revisao'};
    }
  }
  async function reconcilePayment(paymentId,authContext){
    check(paymentId,MPID);if(await authorizeReconcile(authContext)!==true)denied();
    return reconcileTrusted(paymentId);
  }
  async function reconcileTrusted(paymentId){
    check(paymentId,MPID);
    const p=await provider.getPayment(paymentId);
    const orderId=p?.external_reference;
    if(typeof orderId!=='string'||!ID.test(orderId)||String(p.id)!==paymentId||p.live_mode!==true||
       String(p.collector_id)!==collectorId||p.currency_id!=='BRL')
      fail('pagamento-incompativel','Pagamento não corresponde à operação oficial.');
    const financialBlock=['refunded','charged_back','in_mediation'].includes(p.status)||money(p.transaction_amount_refunded)>0;
    if(p.status!=='approved'&&!financialBlock)return {status:'nao-aprovado'}; // A failed/pending attempt is not a definitive close.
    const moId=String(p.order?.id??'');
    check(moId,MPID);
    const mo=await provider.getMerchantOrder(moId);
    if(String(mo?.id)!==moId||mo.external_reference!==orderId||
      typeof mo.preference_id!=='string'||!Array.isArray(mo.payments)||!mo.payments.some(x=>String(x.id)===paymentId))
      fail('pagamento-incompativel','Pagamento não está vinculado à preferência do pedido.');
    return db.runTransaction(async tx=>{
      const state=await read(tx,ctx(orderId)),reserve=await read(tx,hold(orderId)),seen=await read(tx,proof(orderId)),linked=await read(tx,bind(paymentId)),sale=await read(tx,order(orderId));
      if(!state||!['aberto','pago','bloqueado'].includes(state.fase)||!reserve||!['reservada','embalada'].includes(reserve.status)||
         !sale||('modo' in sale&&sale.modo!=='producao')||state.preferenciaId!==mo.preference_id||
         reserve.chave!==state.chaveReserva||money(p.transaction_amount)!==state.valorCentavos||
         (p.transaction_amount_refunded!=null&&(money(p.transaction_amount_refunded)===null||money(p.transaction_amount_refunded)<0)))
        fail('pagamento-incompativel','Pedido, valor ou reserva não corresponde ao pagamento.');
      if(financialBlock){
        if((seen&&seen.pagamentoId!==paymentId)||(linked&&linked.pedidoId!==orderId))fail('pagamento-inconsistente','Confirmação financeira divergente.');
        if(seen?.status==='bloqueio-financeiro'&&state.fase==='bloqueado')return {status:'revisao-financeira',pedidoId:orderId};
        tx.set(proof(orderId),{modo:'producao',provedor:'mercado-pago',pedidoId:orderId,status:'bloqueio-financeiro',chaveReserva:state.chaveReserva,moeda:'BRL',valorCentavos:state.valorCentavos,pagamentoId:paymentId});
        if(!linked)tx.create(bind(paymentId),{pedidoId:orderId});
        tx.update(ctx(orderId),{fase:'bloqueado'});
        tx.update(order(orderId),{status:'Revisão financeira'});
        return {status:'revisao-financeira',pedidoId:orderId};
      }
      if(seen?.status==='approved'&&seen.pagamentoId===paymentId&&linked?.pedidoId===orderId&&state.fase==='pago')
        return {status:'ja-aprovado',pedidoId:orderId};
      if(seen||linked||state.fase!=='aberto'||reserve.status!=='reservada')
        fail('pagamento-inconsistente','Já existe uma confirmação diferente ou o pedido está encerrado.');
      tx.create(proof(orderId),{modo:'producao',provedor:'mercado-pago',pedidoId:orderId,status:'approved',chaveReserva:state.chaveReserva,moeda:'BRL',valorCentavos:state.valorCentavos,pagamentoId:paymentId});
      tx.create(bind(paymentId),{pedidoId:orderId});
      tx.update(ctx(orderId),{fase:'pago'});
      tx.update(order(orderId),{status:'Pagamento Aprovado'});
      return {status:'aprovado',pedidoId:orderId};
    });
  }
  async function closeUnpaid(orderId,authContext){
    check(orderId);if(await authorizeReconcile(authContext)!==true)denied();
    const state=await context(orderId);
    if(state?.fase==='encerrado')return releaseClosedCheckout(db,orderId);
    if(state?.fase!=='aberto')fail('checkout-em-revisao','Checkout não está aberto ou exige revisão.');
    const result=await provider.verifyClosedUnpaid({reference:orderId,preferenceId:state.preferenciaId});
    // Must be server-verified and definitive, including no pending Pix and no possible late charge.
    if(result?.preferenceId!==state.preferenciaId||result.reference!==orderId||result.futurePaymentsBlocked!==true||
       result.noPendingOrApprovedPayments!==true||result.reviewComplete!==true)fail('checkout-ainda-pagavel','Não há encerramento definitivo no provedor.');
    await db.runTransaction(async tx=>{
      const current=await read(tx,ctx(orderId)),reserve=await read(tx,hold(orderId)),seen=await read(tx,proof(orderId)),sale=await read(tx,order(orderId));
      if(current?.fase==='encerrado'&&seen?.status==='encerrado-sem-cobranca')return;
      if(current?.fase!=='aberto'||current.preferenciaId!==state.preferenciaId||!reserve||reserve.status!=='reservada'||seen||!sale)
        fail('checkout-inconsistente','Pedido já alterado. Nenhuma reserva foi liberada.');
      tx.create(proof(orderId),{modo:'producao',provedor:'mercado-pago',pedidoId:orderId,status:'encerrado-sem-cobranca',chaveReserva:current.chaveReserva,moeda:'BRL',valorCentavos:current.valorCentavos,fimDefinitivo:true});
      tx.update(ctx(orderId),{fase:'encerrado'});
      tx.update(order(orderId),{status:'Cancelado sem pagamento'});
    });
    return releaseClosedCheckout(db,orderId);
  }
  async function pack(orderId,authContext){
    check(orderId);const actor=await authorizeOperator(authContext);
    if(!actor||typeof actor.uid!=='string'||!ID.test(actor.uid))denied();
    const current=await db.runTransaction(async tx=>({reserve:await read(tx,hold(orderId)),payment:await read(tx,proof(orderId))}));
    if(current.reserve?.status!=='embalada'){
      if(current.payment?.status!=='approved'||typeof current.payment.pagamentoId!=='string'||!MPID.test(current.payment.pagamentoId))
        fail('pagamento-nao-verificado','Sem confirmação financeira compatível no servidor.');
      const verified=await reconcileTrusted(current.payment.pagamentoId);
      if(!['aprovado','ja-aprovado'].includes(verified.status))fail('pagamento-nao-verificado','O provedor ainda não confirma o pagamento.');
    }
    return confirmOfficialPacking(db,orderId,{adminUid:actor.uid});
  }
  return Object.freeze({start,reconcilePayment,closeUnpaid,pack});
}
