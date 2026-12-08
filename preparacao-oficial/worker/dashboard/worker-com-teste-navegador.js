/* ItaEnergyFit - Worker de homologação. Sem segredos. Recebe apenas health por padrão. Origem: 4f7c3684b5b2d3f7bf56da283f71b092f6088019. */
// Homologation-only IDs; a legacy spelling is accepted for isolated projects.
const isHomologationProject = id => typeof id === 'string' && (
  /^itaenergyfit-hml-[a-z0-9][a-z0-9-]{0,11}[a-z0-9]$/.test(id) || /^itaenergyfit-html-20[0-9]{2}$/.test(id)
);

const ENDPOINT='https://oauth2.googleapis.com/token';
const DATASTORE='https://www.googleapis.com/auth/datastore';
const IDENTITY='https://www.googleapis.com/auth/identitytoolkit';
const createGoogleDatastoreToken=options=>createGoogleToken(options,DATASTORE);
const createGoogleIdentityToken=options=>createGoogleToken(options,IDENTITY);
const encoder=new TextEncoder();
const b64url=bytes=>btoa(Array.from(new Uint8Array(bytes),n=>String.fromCharCode(n)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
const data=value=>b64url(encoder.encode(JSON.stringify(value)));
function createGoogleToken({projectId,clientEmail,privateKey,fetchImpl=fetch,clock=Date.now}={},scope){
 if(!isHomologationProject(projectId)||typeof clientEmail!=='string'||(clientEmail.split('@').length!==2||!clientEmail.endsWith('@'+projectId+'.iam.gserviceaccount.com'))||
    !/^[a-z][a-z0-9-]{1,63}@/.test(clientEmail)||typeof privateKey!=='string'||typeof fetchImpl!=='function')
  throw Error('Conta de serviço exclusiva de homologação obrigatória.');
 const pem=privateKey.replace(/\\r\\n|\\n/g,'\n').trim();
 const match=/^-----BEGIN PRIVATE KEY-----\s*([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----$/.exec(pem);
 if(!match||pem.length>20000)throw Error('Chave de homologação inválida.');
 const der=Uint8Array.from(atob(match[1].replace(/\s/g,'')),c=>c.charCodeAt(0));
 // Defer import until a request. Never log the key, assertion or resulting token.
 let key;
 let cached,pending;
 async function exchange(){
  const now=clock();
  if(!Number.isSafeInteger(now)||now<=0)throw Error('Relógio inválido.');
  key??=crypto.subtle.importKey('pkcs8',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const epoch=Math.floor(now/1000);
  const unsigned=data({alg:'RS256',typ:'JWT'})+'.'+data({iss:clientEmail,scope,aud:ENDPOINT,iat:epoch-5,exp:epoch+3500});
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',await key,encoder.encode(unsigned));
  const response=await fetchImpl(ENDPOINT,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+b64url(signature)})});
  if(!response.ok)throw Error('Não foi possível autenticar o serviço Google de homologação.');
  const d=await response.json();
  if(typeof d?.access_token!=='string'||!/^\S{16,8192}$/.test(d.access_token)||String(d.token_type).toLowerCase()!=='bearer'||
    !Number.isSafeInteger(d.expires_in)||d.expires_in<=60||d.expires_in>3600)throw Error('Credencial de homologação não reconhecida.');
  cached={token:d.access_token,validUntil:clock()+(d.expires_in-60)*1000};
  return cached.token;
 }
 return async()=>{
  if(cached&&clock()<cached.validUntil)return cached.token;
  pending??=exchange().finally(()=>{pending=undefined;});
  return pending;
 };
}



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

function createHomologationFirebaseAuth(options={}){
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
function buildHomologationFirebaseAuth(env,{fetchImpl=(...args)=>globalThis.fetch(...args),clock=Date.now,report}={}){
 if(env?.FIREBASE_AUTH_CLIENT_EMAIL_HML===env?.FIREBASE_CLIENT_EMAIL_HML)reject();
 return createHomologationFirebaseAuth({projectId:env?.FIREBASE_PROJECT_ID_HML,
  clientEmail:env?.FIREBASE_AUTH_CLIENT_EMAIL_HML,privateKey:env?.FIREBASE_AUTH_PRIVATE_KEY_HML,fetchImpl,clock,report});
}

const HML_WORKER_ORIGIN = 'https://itaenergyfit-homologacao.itaenergyfit.workers.dev';
const path = '/retorno-pagamento/';
const HML_PAYMENT_RETURN_URLS = Object.freeze({
  success: HML_WORKER_ORIGIN + path + 'sucesso',
  failure: HML_WORKER_ORIGIN + path + 'falha',
  pending: HML_WORKER_ORIGIN + path + 'pendente'
});

const guidance = new Map([
  [path + 'sucesso', 'Você voltou do checkout. Consulte o pedido antes de considerar o pagamento aprovado.'],
  [path + 'falha', 'Confira o pedido antes de tentar de novo, para não repetir um pagamento.'],
  [path + 'pendente', 'Aguarde a confirmação do pagamento antes de fazer outra tentativa.']
]);
const returnHeaders = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow'
};

// This page makes no payment decision and never renders provider query parameters.
function retornoPagamentoHml(request) {
  const url = new URL(request.url);
  const detail = guidance.get(url.pathname);
  if (request.method !== 'GET' || url.origin !== HML_WORKER_ORIGIN || !detail) return null;
  if (url.search) return new Response(null, {status: 303, headers: {...returnHeaders, Location: url.pathname}});
  return new Response(`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Retorno do checkout de teste | ItaEnergyFit</title>
</head>
<body>
<main>
<p>ItaEnergyFit · Ambiente de teste</p>
<h1>Retorno do checkout</h1>
<p>${detail}</p>
<p>Esta página não confirma pagamento. A confirmação do pedido é feita pelo sistema.</p>
</main>
</body>
</html>`, {headers: {...returnHeaders, 'Content-Type': 'text/html; charset=utf-8'}});
}

// Temporary browser UI, same origin as the guarded test verifier.
const browserLoginScript = "\"use strict\";\nconst form = document.querySelector(\"form\"), config = document.getElementById(\"cfg\");\nconst password = document.getElementById(\"pw\"), output = document.getElementById(\"result\");\nconst button = document.querySelector(\"button\"), project = document.body.dataset.project;\nconst buyer = \"comprador-ita@example.com\";\nconst say = message => { output.textContent = message; };\nconst field = (raw, name) => [...raw.matchAll(new RegExp(\"(?:^|[,{\\\\s])['\\\"]?\" + name + \"['\\\"]?\\\\s*:\\\\s*['\\\"]([A-Za-z0-9_-]+)['\\\"]\",\"g\"))];\nform.addEventListener(\"submit\", async event => {\n  event.preventDefault();\n  if (button.disabled) return;\n  const cfg = config.value, p = field(cfg, \"projectId\"), k = field(cfg, \"apiKey\");\n  if (p.length !== 1 || p[0][1] !== project || k.length !== 1 || !/^AIza[A-Za-z0-9_-]{35}$/.test(k[0][1])) {\n    say(\"Cole o bloco Config do Firebase de teste indicado acima.\");\n    return;\n  }\n  const pw = password.value;\n  password.value = \"\";\n  button.disabled = true;\n  let step = \"Firebase\";\n  const safe = { credentials: \"omit\", cache: \"no-store\", redirect: \"error\", referrerPolicy: \"no-referrer\" };\n  try {\n    say(\"Conferindo login no Firebase…\");\n    const login = await fetch(\"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=\" + encodeURIComponent(k[0][1]), {\n      ...safe, method:\"POST\", headers:{\"Content-Type\":\"application/json\"},\n      body:JSON.stringify({email:buyer,password:pw,returnSecureToken:true}), signal:AbortSignal.timeout(15000)\n    });\n    if (!login.ok) { say(\"O Firebase não confirmou o login (HTTP \" + login.status + \").\"); return; }\n    const data = await login.json(), token = data.idToken;\n    if (data.email !== buyer || typeof token !== \"string\" || !/^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$/.test(token) || token.length > 8192) {\n      say(\"O Firebase não retornou o comprador de teste esperado.\"); return;\n    }\n    const part = token.split(\".\")[1].replace(/-/g,\"+\").replace(/_/g,\"/\");\n    const claims = JSON.parse(atob(part));\n    if (claims.aud !== project || claims.iss !== \"https://securetoken.google.com/\" + project) {\n      say(\"O login não corresponde ao projeto de teste.\"); return;\n    }\n    step = \"Cloudflare\";\n    say(\"Firebase confirmou. Conferindo no Cloudflare…\");\n    const verify = await fetch(\"/diagnostico/login\", {...safe, headers:{Authorization:\"Bearer \"+token}, signal:AbortSignal.timeout(28000)});\n    if (!verify.ok) { say(\"Firebase confirmado. O Cloudflare não confirmou o login (HTTP \" + verify.status + \").\"); return; }\n    if ((await verify.json()).loginVerificado !== true) { say(\"O Cloudflare respondeu, mas não confirmou o login.\"); return; }\n    config.value = \"\";\n    say(\"Login de teste confirmado pelo Cloudflare.\");\n  } catch {\n    say(\"Não consegui concluir a etapa \" + step + \". Verifique a conexão e tente novamente.\");\n  } finally {\n    button.disabled = false;\n  }\n});\n";
const browserLoginStyle = ":root{color-scheme:dark}body{background:#12251d;color:#f3fff9;font:1rem/1.55 system-ui;margin:0 auto;padding:2rem 1rem;max-width:35rem}input,textarea,button{box-sizing:border-box;width:100%;font:inherit;padding:.65rem;margin:.25rem 0 1rem;border-radius:.4rem}textarea{min-height:7rem}button{border:0;background:#83efbb;color:#12251d;font-weight:700}h1{line-height:1.15}#result{min-height:3rem;font-weight:700}\n";
const browserLoginCsp = "default-src 'none'; script-src 'sha256-5VG1BK6YrLYmOzNRmbpPUh3AM2S6H3lz6FG0nrK7x7U='; style-src 'sha256-BRBspZFp5pMvHhjDW2CmYFva0cZE2PxQ7Nq7VRVFM90='; connect-src 'self' https://identitytoolkit.googleapis.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function renderBrowserLoginHml(projectId) {
 if(typeof projectId!=='string'||!/^itaenergyfit-(?:hml-[a-z0-9-]+|html-20[0-9]{2})$/.test(projectId))return null;
 return new Response(
`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ItaEnergyFit | Teste de login</title><style>${browserLoginStyle}</style></head>
<body data-project="${projectId}"><main><h1>Teste de login ItaEnergyFit</h1><p>Projeto de teste: <strong>${projectId}</strong>. Não use a senha da loja ou do Google.</p>
<form autocomplete="off"><label for="cfg">Bloco Config do app Web no Firebase de teste</label><textarea id="cfg" required spellcheck="false"></textarea>
<p>Comprador fictício: <strong>comprador-ita@example.com</strong></p>
<label for="pw">Senha do comprador fictício</label><input id="pw" type="password" autocomplete="off" required>
<button type="submit">Testar login</button></form>
<p id="result" role="status" aria-live="polite"></p><p>O navegador envia a senha diretamente ao Firebase. Não envia a senha ao Cloudflare.</p>
</main><script>${browserLoginScript}</script></body></html>`,
 {headers:{'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8','Content-Security-Policy':browserLoginCsp,'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}}
 );
}

// Preview Worker. Business routes stay inactive; a separately guarded login probe is optional.

const origin=HML_WORKER_ORIGIN;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const respond=(value,status=200)=>Response.json(value,{headers,status});
const disabled=()=>respond({erro:'A homologação conectada ainda não foi habilitada.'},503);
function createHomologationWorker({authFactory=buildHomologationFirebaseAuth}={}){
 let configured, verifier;
 return {
  async fetch(request,env={}){
   const url=new URL(request.url);
   if(url.pathname==='/health'&&request.method==='GET'){
    return respond({ok:true,ambiente:'homologacao',operacional:false,
     projetoSeparadoConfigurado:isHomologationProject(env.FIREBASE_PROJECT_ID_HML)});
   }
   if(env.HML_RETURN_ENABLED==='true'&&isHomologationProject(env.FIREBASE_PROJECT_ID_HML)){
    const retorno=retornoPagamentoHml(request);
    if(retorno)return retorno;
   }
   if(url.origin===origin&&url.pathname==='/diagnostico/testar-login'&&request.method==='GET'&&!url.search&&
      env.HML_DIAGNOSTICS_ENABLED==='true'&&isHomologationProject(env.FIREBASE_PROJECT_ID_HML)){
    return renderBrowserLoginHml(env.FIREBASE_PROJECT_ID_HML)??disabled();
   }
   if(url.origin!==origin||url.pathname!=='/diagnostico/login'||url.search||
      request.method!=='GET'||env.HML_DIAGNOSTICS_ENABLED!=='true'||
      !isHomologationProject(env.FIREBASE_PROJECT_ID_HML))return disabled();
   const supplied=request.headers.get('Authorization')||'';
   const match=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(supplied);
   if(!match||match[1].length>8192)return respond({loginVerificado:false},401);
   const cfg=[env.FIREBASE_PROJECT_ID_HML,env.FIREBASE_AUTH_CLIENT_EMAIL_HML,
    env.FIREBASE_AUTH_PRIVATE_KEY_HML,env.FIREBASE_CLIENT_EMAIL_HML];
   if(!verifier||!cfg.every((x,i)=>x===configured?.[i])){
    try{verifier=authFactory(env,{report:({stage,status})=>console.warn("login-hml",{stage,status})});configured=cfg;}catch{return disabled();}
   }
   try{
    const actor=await verifier(match[1]);
    if(!actor?.uid)return respond({loginVerificado:false},401);
    return respond({loginVerificado:true});
   }catch{return respond({loginVerificado:false},401);}
  }
 };
}
export default createHomologationWorker();
