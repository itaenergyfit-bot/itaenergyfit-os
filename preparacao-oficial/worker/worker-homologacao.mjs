// Deliberately inert preview entrypoint. No webhook, checkout, credentials or storage route is active.
import {isHomologationProject} from './google-oauth-hml.mjs';
export {buildHomologationFirebaseAuth} from './firebase-auth-hml.mjs';
export {buildHomologationFirestore} from './firestore-homologacao.mjs';

export default {
 async fetch(request,env={}){
  const path=new URL(request.url).pathname;
  const status={headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}};
  if(path==='/health'&&request.method==='GET'){
   return Response.json({ok:true,ambiente:'homologacao',operacional:false,
    projetoSeparadoConfigurado:isHomologationProject(env.FIREBASE_PROJECT_ID_HML)},status);
  }
  return Response.json({erro:'A homologação conectada ainda não foi habilitada.'},{...status,status:503});
 }
};

