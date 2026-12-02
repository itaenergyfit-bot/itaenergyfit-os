// Mercado Pago Checkout Pro Preferences adapter, disabled until configured on a trusted server.
const API='https://api.mercadopago.com';
const url=s=>{try{const u=new URL(s);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!u.port)return u.href;}catch{}throw Error('URL HTTPS da integração inválida.');};
const paymentId=s=>{if(typeof s==='string'&&/^\d{1,30}$/.test(s))return s;throw Error('Identificador inválido.');};
export function createMercadoPagoPreferences({accessToken,backUrls,notificationUrl,preferenceMinutes=30,fetchImpl=fetch,clock=Date.now}={}){
  if(typeof accessToken!=='string'||accessToken.trim()!==accessToken||accessToken.length<16)throw Error('Credencial do servidor ausente.');
  if(!Number.isSafeInteger(preferenceMinutes)||preferenceMinutes<10||preferenceMinutes>120)throw Error('Vigência inválida.');
  const urls={success:url(backUrls?.success),failure:url(backUrls?.failure),pending:url(backUrls?.pending)};
  if(new Set(Object.values(urls).map(s=>new URL(s).origin)).size!==1)throw Error('Use um único domínio de retorno.');
  const notify=url(notificationUrl);
  async function request(path,body){
    const r=await fetchImpl(API+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+accessToken,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    if(!r.ok)throw Error('Mercado Pago retornou HTTP '+r.status+'.');
    return r.json();
  }
  return Object.freeze({
    async createPreference({reference,amountCents}){
      if(typeof reference!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(reference)||!Number.isSafeInteger(amountCents)||amountCents<1)throw Error('Cotação inválida.');
      const now=clock();
      const p=await request('/checkout/preferences',{
        items:[{id:reference,title:'Pedido ItaEnergyFit '+reference,quantity:1,currency_id:'BRL',unit_price:amountCents/100}],
        external_reference:reference,
        back_urls:urls,notification_url:notify,auto_return:'approved',
        expires:true,expiration_date_from:new Date(now-60000).toISOString(),
        expiration_date_to:new Date(now+preferenceMinutes*60000).toISOString()
      });
      return {id:p.id,url:p.init_point};
    },
    async getPayment(id){return request('/v1/payments/'+paymentId(id));},
    async getMerchantOrder(id){return request('/merchant_orders/'+paymentId(id));},
    // A local timeout, an expired preference, or a single rejected payment are not enough
    // to rule out an in-flight Pix. Keep the reservation until definitive reconciliation exists.
    async verifyClosedUnpaid(){return {reviewComplete:false,futurePaymentsBlocked:false,noPendingOrApprovedPayments:false};}
  });
}
