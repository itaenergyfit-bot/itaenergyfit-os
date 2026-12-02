// Server adapter for the existing ItaEnergyFit freight Worker. No secrets in the browser.
const FREIGHT='https://itaenergyfit-fret.itaenergyfit.workers.dev/';
const ORIGIN='https://itaenergyfit-bot.github.io';
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const norm=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
const series=/^[A-Za-z0-9_-]{1,100}$/;
const exactNumber=x=>{
 if(typeof x==='number'&&Number.isFinite(x))return x;
 if(typeof x==='string'&&/^\d+(?:[.,]\d{1,3})?$/.test(x.trim()))return Number(x.trim().replace(',','.'));
 return NaN;
};
const cents=value=>{
 const n=exactNumber(value),r=Math.round(n*100);
 return Number.isSafeInteger(r)&&r>=0&&r<=50000&&Math.abs(n*100-r)<1e-7?r:null;
};
const roundUp=(x,precision)=>Math.ceil((x-1e-9)*precision)/precision;
export function packageFromCatalog(items){
 if(!Array.isArray(items)||!items.length||items.length>50)fail('itens-invalidos','Itens do frete inválidos.');
 let length=0,width=0,height=0,weight=0,units=0;
 for(const row of items){
  const d=row?.catalogo,dim=d?.dim;
  const standard=[d?.peso,dim?.c,dim?.l,dim?.a].map(exactNumber);
  const cm=[d?.peso_kg,d?.comprimento_cm,d?.largura_cm,d?.altura_cm].map(exactNumber);
  const valid=v=>v.every(x=>Number.isFinite(x)&&x>0);
  if(valid(standard)&&valid(cm)&&standard.some((x,i)=>Math.abs(x-cm[i])>1e-7))
    fail('medidas-divergentes','Um produto tem medidas diferentes em dois cadastros.');
  const m=valid(standard)?standard:cm;
  if(!Number.isSafeInteger(row?.qtd)||row.qtd<1||row.qtd>100||m.some(x=>!Number.isFinite(x)||x<=0))
   fail('medidas-ausentes','Um produto não tem peso ou dimensões válidos no catálogo.');
  if(m[0]>30||m.slice(1).some(x=>x>100))fail('medidas-invalidas','Medidas fora dos limites do pacote.');
  units+=row.qtd;
  weight+=m[0]*row.qtd;
  length=Math.max(length,m[1]);width=Math.max(width,m[2]);height+=m[3]*row.qtd;
 }
 // Conservative single box: stacking without compression. Smaller packages use this adapter’s conservative minimum dimensions.
 const box={quantity:1,weight:roundUp(weight,1000),length:Math.max(16,roundUp(length,10)),width:Math.max(11,roundUp(width,10)),height:Math.max(2,roundUp(height,10))};
 if(units>100||box.weight>30||box.length>100||box.width>100||box.height>100||box.length+box.width+box.height>200)
   fail('pacote-fora-do-limite','O pacote não cabe em uma remessa automática.');
 return box;
}
export function buildShippingAdapter({fetchImpl=fetch,verifyAddress,readLocalTariff}={}){
 if(typeof fetchImpl!=='function')throw Error('Cliente HTTP obrigatório.');
 return async function quoteShipping({cep,selectedId,endereco,items}={}){
  if(typeof cep!=='string'||!/^\d{8}$/.test(cep)||typeof selectedId!=='string'||selectedId.length>220)
   fail('frete-invalido','CEP ou serviço de frete inválido.');
  if(selectedId.startsWith('local:')){
   if(typeof verifyAddress!=='function'||typeof readLocalTariff!=='function')fail('bairro-nao-confirmado','Motoboy precisa de bairro confirmado. Selecione outra entrega.');
   const address=await verifyAddress({cep,endereco});
   if(address?.verified!==true||address.cep!==cep||!norm(address.bairro)||!norm(address.municipio)||!/^[A-Z]{2}$/.test(address.uf??''))
    fail('bairro-nao-confirmado','O endereço não tem bairro confirmado. Selecione outra entrega.');
   const expected='local:'+norm(address.municipio)+'|'+address.uf.toLowerCase()+':'+norm(address.bairro);
   if(selectedId!==expected)fail('bairro-nao-confirmado','A opção de motoboy não corresponde ao endereço.');
   const rate=await readLocalTariff({municipio:address.municipio,uf:address.uf,bairro:address.bairro});
   if(rate?.ativo!==true||norm(rate.bairro)!==norm(address.bairro)||norm(rate.municipio)!==norm(address.municipio)||rate.uf!==address.uf||
     !Number.isSafeInteger(rate.centavos)||rate.centavos<0||rate.centavos>50000)
      fail('frete-invalido','Tarifa local não confirmada.');
   return {id:selectedId,tipo:'motoboy',centavos:rate.centavos,bairroVerificado:address.bairro,bairroTarifa:rate.bairro,enderecoVerificado:true};
  }
  if(!series.test(selectedId))fail('frete-invalido','Serviço de transportadora inválido.');
  const box=packageFromCatalog(items);
  const res=await fetchImpl(FREIGHT,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
   headers:{'Content-Type':'application/json',Origin:ORIGIN,Accept:'application/json'},body:JSON.stringify({cep,...box})});
  if(!res.ok)fail('frete-indisponivel','A transportadora não devolveu uma cotação.');
  let body;try{body=await res.json();}catch{fail('frete-indisponivel','Retorno de frete inválido.');}
  const match=Array.isArray(body?.options)?body.options.filter(x=>String(x?.id??'')===selectedId):[];
  if(match.length!==1)fail('frete-invalido','A opção escolhida não está disponível na nova cotação.');
  const amount=cents(match[0].price);
  if(amount===null||amount<=0)fail('frete-invalido','Valor do frete não confirmado.');
  return {id:selectedId,tipo:'transportadora',centavos:amount};
 };
}
