// Persistent rate admission for a trusted server with a verified edge identity.
const COUNTERS='limitesCheckoutOficial';
const TTL_48H_MS=172800000;
const actions={
 preparar:{window:600000,uid:6,edge:30},
 cobrar:{window:600000,uid:6,edge:30},
 embalar:{window:60000,uid:20,edge:60}
};
const enc=new TextEncoder();
function policyValid(rule){
 return Number.isSafeInteger(rule?.window)&&rule.window>=30000&&rule.window<=3600000&&
   Number.isSafeInteger(rule.uid)&&rule.uid>=1&&Number.isSafeInteger(rule.edge)&&rule.edge>=rule.uid;
}
export function createAdmissionControl({db,readTrustedEdgeKey,secret,clock=Date.now,policy=actions}={}){
 if(!db||typeof readTrustedEdgeKey!=='function'||typeof secret!=='string'||enc.encode(secret).length<32||
    !Object.keys(actions).every(action=>policyValid(policy?.[action])))throw Error('Controle de tráfego mal configurado.');
 const key=crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const digest=async input=>{
  const raw=await crypto.subtle.sign('HMAC',await key,enc.encode(input));
  return Array.from(new Uint8Array(raw),x=>x.toString(16).padStart(2,'0')).join('');
 };
 const read=async(tx,ref)=>{const s=await tx.get(ref);return s.exists?s.data():null;};
 return async function admit({action,uid,request}={}){
  if(!Object.hasOwn(actions,action)||typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(uid))return false;
  const edge=await readTrustedEdgeKey(request);
  // Do not read X-Forwarded-For or other untrusted request headers here.
  if(typeof edge!=='string'||edge.length<1||edge.length>160||edge.trim()!==edge)return false;
  const rule=policy[action],now=clock();
  if(!Number.isSafeInteger(now)||now<1)return false;
  const window=Math.floor(now/rule.window);
  const identities=await Promise.all([digest(JSON.stringify(['usuario',uid])),digest(JSON.stringify(['rede',edge]))]);
  const refs=identities.map(k=>db.collection(COUNTERS).doc(action+'_'+k+'_'+window));
  try{
   return await db.runTransaction(async tx=>{
    const previous=[];for(const ref of refs)previous.push(await read(tx,ref));
    const count=previous.map(p=>p?.usos??0),limits=[rule.uid,rule.edge];
    if(count.some((n,i)=>!Number.isSafeInteger(n)||n<0||n>=limits[i]))return false;
    const until=new Date((window+1)*rule.window+TTL_48H_MS);
    for(const [i,ref] of refs.entries())tx.set(ref,{usos:count[i]+1,expiraEm:until});
    return true;
   });
  }catch{return false;}
 };
}
