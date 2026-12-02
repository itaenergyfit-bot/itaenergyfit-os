// Reprices a saved order on the trusted server. The shipping adapter must obtain a fresh rate
// from the provider or approved tariff configuration; never echo the amount sent by the buyer.
import {normalizeOrderItems} from '../estoque/estoque-oficial.mjs';
const ID=/^[A-Za-z0-9_-]{1,120}$/;
const CODE=/^[A-Z0-9_-]{3,24}$/;
const invalid=(code,message)=>{throw Object.assign(new Error(message),{code});};
function catalogCents(input){
  let price=input;
  if(typeof input==='string'){
    const raw=input.trim().replace(/^R\$\s*/,'');
    if(/^\d+(\.\d{1,2})?$/.test(raw))price=Number(raw);
    else if(/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(raw))price=Number(raw.replace(/\./g,'').replace(',','.'));
    else price=NaN;
  }
  const n=Math.round(price*100);
  if(typeof price!=='number'||!Number.isFinite(price)||Math.abs(price*100-n)>1e-7||!Number.isSafeInteger(n)||n<1||n>10000000)
    invalid('preco-invalido','Preço do catálogo inválido.');
  return n;
}
const loc=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
export function buildOfficialQuote({db,quoteShipping}={}){
  if(!db||typeof quoteShipping!=='function')throw Error('Cotação de frete confiável obrigatória.');
  const read=async(collection,id)=>{const d=await db.collection(collection).doc(id).get();return d.exists?d.data():null;};
  return async function quoteOfficial(orderId){
    if(typeof orderId!=='string'||!ID.test(orderId))invalid('pedido-invalido','Pedido inválido.');
    const o=await read('pedidos',orderId);
    if(!o||('modo' in o&&o.modo!=='producao')||o.status!=='Aguardando Pagamento')invalid('pedido-invalido','Pedido não está disponível para cotação.');
    const items=normalizeOrderItems(o.itens),ids=[...new Set(items.map(x=>x.produtoId))];
    const products=new Map(await Promise.all(ids.map(async id=>[id,await read('produtos',id)])));
    let subtotalCentavos=0;
    for(const item of items){
      const p=products.get(item.produtoId);
      if(!p||p.visivel===false||!Number.isSafeInteger(p.tamanhos?.[item.tamanho])||p.tamanhos[item.tamanho]<item.qtd)
        invalid('produto-indisponivel','Produto ou tamanho indisponível.');
      subtotalCentavos+=catalogCents(p.preco)*item.qtd;
    }
    if(!Number.isSafeInteger(subtotalCentavos)||subtotalCentavos>10000000)invalid('valor-invalido','Pedido fora dos limites aceitos.');
    const coupon=String(o.cupom??'').trim().toUpperCase();
    let descontoCentavos=0;
    if(coupon){
      if(!CODE.test(coupon))invalid('cupom-invalido','Cupom inválido.');
      const d=await read('afiliadas',coupon),rate=d?.descontoPercentual??0;
      if(d?.ativa!==true||d.codigo!==coupon||typeof rate!=='number'||!Number.isFinite(rate)||rate<0||rate>=100)
        invalid('cupom-invalido','Cupom inválido ou inativo.');
      descontoCentavos=Math.min(subtotalCentavos-1,Math.round(subtotalCentavos*rate/100));
    }
    const cep=String(o.cep??'').trim();
    const id=String(o.frete?.id??'').trim();
    if(!/^\d{8}$/.test(cep)||!id||id.length>220)invalid('frete-invalido','Selecione um frete válido.');
    // Do not pass the customer-supplied price into the adapter.
    const rate=await quoteShipping({cep,selectedId:id,endereco:String(o.endereco??''),items:items.map(x=>({...x,catalogo:products.get(x.produtoId)}))});
    if(rate?.id!==id||!['transportadora','motoboy'].includes(rate.tipo)||!Number.isSafeInteger(rate.centavos)||rate.centavos<0||rate.centavos>50000)
      invalid('frete-invalido','Serviço de frete não confirmado. Refaça a cotação.');
    if(rate.tipo==='motoboy'&&(!loc(rate.bairroVerificado)||loc(rate.bairroVerificado)!==loc(rate.bairroTarifa)||rate.enderecoVerificado!==true))
      invalid('bairro-nao-confirmado','Bairro não confirmado para motoboy. Selecione uma transportadora.');
    const valorCentavos=subtotalCentavos-descontoCentavos+rate.centavos;
    if(valorCentavos>10000000)invalid('valor-invalido','Pedido fora dos limites aceitos.');
    return {itens:items.map(x=>({id:x.produtoId+':'+x.tamanho,qtd:x.qtd})),valorCentavos,subtotalCentavos,descontoCentavos,freteCentavos:rate.centavos,cupom:coupon};
  };
}
