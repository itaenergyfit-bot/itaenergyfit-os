import {createGoogleIdentityToken,isHomologationProject} from './google-oauth-hml.mjs';

const KEYS='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const LOOKUP='https://identitytoolkit.googleapis.com/v1/projects/';
const tf=new TextDecoder('utf-8',{fatal:true});
const te=new TextEncoder();
const rsa={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
const reject=()=>{throw new Error('Login de homologação inválido ou indisponível.');};
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const segment=/^[A-Za-z0-9_-]+$/;
const uidOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v);
const epoch=v=>Number.isSafeInteger(v)&&v>0;

export function createHomologationFirebaseAuth(options={}){
 const {projectId,fetchImpl=(...args)=>globalThis.fetch(...args),clock=Date.now,report=()=>{}}=options;
 if(!isHomologationProject(projectId))reject();
 const identityToken=createGoogleIdentityToken({...options,fetchImpl});
 const lookupUrl=LOOKUP+encodeURIComponent(projectId)+'/accounts:lookup';
 let cache, loading;
 const now=()=>Math.floor(clock()/1000);
 async function refresh(){
  const r=await fetchImpl(KEYS,{redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!r.ok)reject();
  const data=await r.json();
  if(!Array.isArray(data?.keys)||!data.keys.length||data.keys.length>20)reject();
  const keys=new Map();
  for(const j of data.keys){
   if(j.kty!=='RSA'||typeof j.kid!=='string'||!segment.test(j.kid)||keys.has(j.kid)||
      typeof j.n!=='string'||j.n.length<342||j.n.length>1024||!segment.test(j.n)||
      typeof j.e!=='string'||!segment.test(j.e)||(j.alg&&j.alg!=='RS256')||(j.use&&j.use!=='sig'))reject();
   keys.set(j.kid,await crypto.subtle.importKey('jwk',{kty:'RSA',n:j.n,e:j.e},rsa,false,['verify']));
  }
  const maxAge=Number(/(?:^|,)\s*max-age=(\d+)/i.exec(r.headers.get('cache-control')||'')?.[1]||0);
  const age=Number(r.headers.get('age')||0);
  cache={keys,until:now()+Math.max(0,Math.min(86400,maxAge)-(Number.isSafeInteger(age)&&age>=0?age:86400))};
  return keys;
 }
 async function currentKeys(){
  if(cache&&now()<cache.until)return cache.keys;
  loading??=refresh().finally(()=>{loading=undefined;});
  return loading;
 }

 return async token=>{
  let stage=null, status=null;
  try{
   if(typeof token!=='string'||token.length>8192)reject();
   const parts=token.split('.');
   if(parts.length!==3||!parts.every(s=>segment.test(s)))reject();
   const [h,p,s]=parts;
   const header=JSON.parse(tf.decode(decode(h)));
   const claims=JSON.parse(tf.decode(decode(p)));
   const t=now();
   if(header?.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>128||
      !segment.test(header.kid)||header.crit!==undefined||header.b64!==undefined||
      !epoch(t)||claims?.aud!==projectId||claims.iss!=='https://securetoken.google.com/'+projectId||
      !uidOk(claims.sub)||!epoch(claims.iat)||!epoch(claims.exp)||!epoch(claims.auth_time)||
      claims.exp<=t||claims.exp<=claims.iat||claims.iat>t||claims.auth_time>claims.iat||
      claims.firebase?.tenant!==undefined||typeof claims.firebase?.sign_in_provider!=='string'||
      !claims.firebase.sign_in_provider||claims.firebase.sign_in_provider==='anonymous')reject();
   const key=(await currentKeys()).get(header.kid);
   if(!key||!await crypto.subtle.verify(rsa,key,decode(s),te.encode(h+'.'+p)))reject();
   stage='oauth';
   const access=await identityToken();
   stage='conta';
   const r=await fetchImpl(lookupUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
    headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
    body:JSON.stringify({localId:[claims.sub]})});
   status=r.status;
   if(!r.ok)reject();
   const d=await r.json(),user=d?.users?.[0];
   stage='estado-da-conta';
   const validSince=typeof user?.validSince==='string'&&/^\d{1,12}$/.test(user.validSince)?Number(user.validSince):NaN;
   if(!Array.isArray(d?.users)||d.users.length!==1||user.localId!==claims.sub||
      (user.disabled!==undefined&&user.disabled!==false)||!epoch(validSince)||claims.auth_time<validSince||
      claims.exp<=now())reject();
   return {uid:claims.sub,aud:projectId,iss:claims.iss,firebase:{sign_in_provider:claims.firebase.sign_in_provider},
    email:typeof user.email==='string'?user.email:null,
    email_verified:claims.email_verified===true&&user.emailVerified===true&&typeof user.email==='string'&&claims.email===user.email};
  }catch{
   if(stage)try{report({stage,status});}catch{}
   reject();
  }
 };
}

// Distinct service account from Firestore, with read-only Firebase Auth IAM.
export function buildHomologationFirebaseAuth(env,{fetchImpl=(...args)=>globalThis.fetch(...args),clock=Date.now,report}={}){
 if(env?.FIREBASE_AUTH_CLIENT_EMAIL_HML===env?.FIREBASE_CLIENT_EMAIL_HML)reject();
 return createHomologationFirebaseAuth({projectId:env?.FIREBASE_PROJECT_ID_HML,
  clientEmail:env?.FIREBASE_AUTH_CLIENT_EMAIL_HML,privateKey:env?.FIREBASE_AUTH_PRIVATE_KEY_HML,fetchImpl,clock,report});
}
