import {createMercadoPagoPreferences} from '../checkout/mercado-pago-preferences.mjs';
import {isHomologationProject} from './google-oauth-hml.mjs';

const API='https://api.mercadopago.com';
const ID=/^\d{1,24}$/;
const TEST_EMAIL=/^[A-Za-z0-9._+-]+@testuser\.com$/i;
const RET='https://itaenergyfit-bot.github.io/itaenergyfit-os/homologacao-automacao/';
const NOTIFY='https://itaenergyfit-homologacao.itaenergyfit.workers.dev/webhooks/mercado-pago';
const HOSTS=new Set(['www.mercadopago.com.br','mercadopago.com.br','www.mercadopago.com','mercadopago.com']);
const unavailable=()=>{throw Error('Conta de teste do Mercado Pago não verificada.');};
const expectedId=(received,id)=>(typeof received==='string'||Number.isSafeInteger(received))&&String(received)===id;
function validCheckoutLink(value,id){
 try{
  const u=new URL(value);
  return u.href.length<=2048&&u.protocol==='https:'&&HOSTS.has(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.hash&&
   u.pathname==='/checkout/v1/redirect'&&u.searchParams.getAll('pref_id').length===1&&u.searchParams.get('pref_id')===id;
 }catch{return false;}
}
async function requireJson(r){
 if(!r.ok)unavailable();
 try{return await r.json();}catch{unavailable();}
}

export function buildHomologationMercadoPago(env,{fetchImpl=fetch,clock=Date.now}={}){
 const {FIREBASE_PROJECT_ID_HML:projectId,MP_TEST_SELLER_ID:collectorId,MP_ACCESS_TOKEN_HML:accessToken} = env??{};
 if(!isHomologationProject(projectId)||typeof collectorId!=='string'||!ID.test(collectorId)||
  typeof accessToken!=='string'||!/^(?:TEST|APP_USR)-[A-Za-z0-9_-]{12,256}$/.test(accessToken))unavailable();
 // Do not infer test mode from a credential prefix or from the checkout URL.
 // Verify the identity against the provider before each preference creation.
 async function checkSeller(){
  const r=await fetchImpl(API+'/users/me',{method:'GET',redirect:'error',signal:AbortSignal.timeout(5000),
   headers:{Authorization:'Bearer '+accessToken,Accept:'application/json'}});
  const me=await requireJson(r);
  if(!expectedId(me?.id,collectorId)||me.site_id!=='MLB'||typeof me.email!=='string'||!TEST_EMAIL.test(me.email))unavailable();
  return {collectorId};
 }
 const inner=createMercadoPagoPreferences({accessToken,clock,
  backUrls:{success:RET+'?retorno=sucesso',failure:RET+'?retorno=falha',pending:RET+'?retorno=pendente'},
  notificationUrl:NOTIFY,
  fetchImpl:async (target,options)=>{
   const url=new URL(target),path=url.pathname,method=options.method;
   if(url.origin!==API||url.search||url.hash)unavailable();
   if(method==='POST'&&path==='/checkout/preferences'){
    await checkSeller();
    const p=await requireJson(await fetchImpl(target,options));
    if(!expectedId(p?.collector_id,collectorId)||typeof p.id!=='string'||!validCheckoutLink(p.init_point,p.id))unavailable();
    return Response.json(p);
   }
   if(method==='GET'&&/^\/(v1\/payments|merchant_orders)\/\d{1,30}$/.test(path)){
    await checkSeller();
    const data=await requireJson(await fetchImpl(target,options));
    const owner=path.startsWith('/v1/payments/')?data?.collector_id:data?.collector?.id;
    if(!expectedId(owner,collectorId)||!expectedId(data?.id,path.split('/').at(-1)))unavailable();
    // Pass live_mode from Mercado Pago through unchanged, never pretend it's sandbox.
    return Response.json(data);
   }
   unavailable();
  }
 });
 return Object.freeze({checkSeller,provider:inner,collectorId});
}
