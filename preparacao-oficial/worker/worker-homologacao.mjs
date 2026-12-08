// Preview Worker. Business routes stay inactive; a separately guarded login probe is optional.
import {isHomologationProject} from './google-oauth-hml.mjs';
import {buildHomologationFirebaseAuth} from './firebase-auth-hml.mjs';
import {HML_WORKER_ORIGIN, retornoPagamentoHml} from './retorno-pagamento-hml.mjs';
import {renderBrowserLoginHml} from './browser-login-hml.mjs';
export {buildHomologationFirebaseAuth};
export {buildHomologationFirestore} from './firestore-homologacao.mjs';

const origin=HML_WORKER_ORIGIN;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const respond=(value,status=200)=>Response.json(value,{headers,status});
const disabled=()=>respond({erro:'A homologação conectada ainda não foi habilitada.'},503);
export function createHomologationWorker({authFactory=buildHomologationFirebaseAuth}={}){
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
