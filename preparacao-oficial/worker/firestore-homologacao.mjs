import {createFirestoreRestClient} from '../homologacao/firestore-rest-client.mjs';
import {createGoogleDatastoreToken,isHomologationProject} from './google-oauth-hml.mjs';
export function buildHomologationFirestore(env,{fetchImpl=fetch,clock=Date.now}={}){
 const projectId=env?.FIREBASE_PROJECT_ID_HML,clientEmail=env?.FIREBASE_CLIENT_EMAIL_HML,privateKey=env?.FIREBASE_PRIVATE_KEY_HML;
 if(!isHomologationProject(projectId))throw Error('Use somente um projeto separado de homologação.');
 const accessToken=createGoogleDatastoreToken({projectId,clientEmail,privateKey,fetchImpl,clock});
 return createFirestoreRestClient({projectId,origin:'https://firestore.googleapis.com',accessToken,fetchImpl});
}
