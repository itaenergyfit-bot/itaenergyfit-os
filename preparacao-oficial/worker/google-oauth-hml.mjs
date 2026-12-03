const ENDPOINT='https://oauth2.googleapis.com/token';
const DATASTORE='https://www.googleapis.com/auth/datastore';
const IDENTITY='https://www.googleapis.com/auth/identitytoolkit';
export const createGoogleDatastoreToken=options=>createGoogleToken(options,DATASTORE);
export const createGoogleIdentityToken=options=>createGoogleToken(options,IDENTITY);
const encoder=new TextEncoder();
const b64url=bytes=>btoa(Array.from(new Uint8Array(bytes),n=>String.fromCharCode(n)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
const data=value=>b64url(encoder.encode(JSON.stringify(value)));
export const isHomologationProject=id=>typeof id==='string'&&/^itaenergyfit-hml-[a-z0-9][a-z0-9-]{0,11}[a-z0-9]$/.test(id);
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

