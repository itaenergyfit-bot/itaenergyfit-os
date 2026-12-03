import {createFirestoreRestClient} from './firestore-rest-client.mjs';
export function createFirestoreRestForDemo({projectId,host,fetchImpl=fetch}={}){
 if(projectId!=='demo-ita-homologacao'||host!=='127.0.0.1:8092')
  throw Error('O adaptador só conecta ao emulador local de demonstração.');
 return createFirestoreRestClient({projectId,origin:'http://'+host,accessToken:async()=>'owner',fetchImpl});
}
