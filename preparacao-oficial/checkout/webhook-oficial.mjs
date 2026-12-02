// Parse the signed Checkout Pro payment identifier only. Never trust status or amount in the webhook body.
const ID=/^\d{1,30}$/;
const hex=/^[0-9a-f]{64}$/i;
const enc=new TextEncoder();
export function createMercadoPagoWebhookVerifier(secret,{clock=Date.now,maxAgeMs=300000}={}){
 if(typeof secret!=='string'||secret.length<16||secret.trim()!==secret||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<60000||maxAgeMs>900000)throw Error('Configure a assinatura do webhook.');
 const key=crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return async request=>{
   const ids=new URL(request.url).searchParams.getAll('data.id');
   const header=request.headers.get('x-signature')??'',rid=request.headers.get('x-request-id')??'';
   if(ids.length!==1||!ID.test(ids[0])||header.length>250||!/^[A-Za-z0-9_.-]{1,120}$/.test(rid))return null;
   const parts=header.split(',').map(v=>v.trim());
   const ts=parts.filter(x=>/^ts=\d{10}(?:\d{3})?$/.test(x));
   const sig=parts.filter(x=>x.startsWith('v1=')&&hex.test(x.slice(3)));
   if(parts.length!==2||ts.length!==1||sig.length!==1)return null;
   const stamp=ts[0].slice(3),time=Number(stamp)*(stamp.length===10?1000:1),now=clock();
   if(!Number.isSafeInteger(now)||now-time>maxAgeMs||time-now>60000)return null;
   const bytes=Uint8Array.from(sig[0].slice(3).match(/../g),x=>parseInt(x,16));
   const data='id:'+ids[0]+';request-id:'+rid+';ts:'+stamp+';';
   return await crypto.subtle.verify('HMAC',await key,bytes,enc.encode(data))?ids[0]:null;
 };
}
