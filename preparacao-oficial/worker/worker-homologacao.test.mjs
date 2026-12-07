import assert from 'node:assert/strict';
import {generateKeyPairSync,verify} from 'node:crypto';
import {createFirestoreRestClient} from '../homologacao/firestore-rest-client.mjs';
import {buildHomologationFirestore} from './firestore-homologacao.mjs';
import {createGoogleDatastoreToken} from './google-oauth-hml.mjs';
import worker from './worker-homologacao.mjs';

const env={FIREBASE_PROJECT_ID_HML:'itaenergyfit-html-2098',FIREBASE_CLIENT_EMAIL_HML:'ita-service@itaenergyfit-html-2098.iam.gserviceaccount.com'};
const keys=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
env.FIREBASE_PRIVATE_KEY_HML=keys.privateKey.replace(/\n/g,'\\n');
let now=Date.UTC(2026,11,3),exchange=0,network=[];
const ref='projects/itaenergyfit-html-2098/databases/(default)/documents/produtos/peca';
const mock=async(url,opts)=>{
 network.push(url);
 assert.equal(opts.redirect,'error');
 if(url==='https://oauth2.googleapis.com/token'){
  exchange++;
  assert.equal(opts.method,'POST');
  assert.equal(opts.body.get('grant_type'),'urn:ietf:params:oauth:grant-type:jwt-bearer');
  const a=opts.body.get('assertion').split('.');
  assert.equal(a.length,3);assert.ok(verify('RSA-SHA256',Buffer.from(a[0]+'.'+a[1]),keys.publicKey,Buffer.from(a[2],'base64url')));
  const p=JSON.parse(Buffer.from(a[1],'base64url'));
  assert.deepEqual(Object.keys(p).sort(),['aud','exp','iat','iss','scope']);
  assert.equal(p.aud,url);assert.equal(p.iss,env.FIREBASE_CLIENT_EMAIL_HML);assert.equal(p.scope,'https://www.googleapis.com/auth/datastore');
  assert.ok(p.exp-p.iat<3600);
  return Response.json({access_token:'tok_ficticio_hml_'+exchange,token_type:'Bearer',expires_in:3600});
 }
 assert.ok(url.startsWith('https://firestore.googleapis.com/v1/projects/itaenergyfit-html-2098/'));
 assert.equal(opts.headers.Authorization,'Bearer tok_ficticio_hml_'+exchange);
 if(url.endsWith('/produtos/peca'))return Response.json({name:ref,fields:{tamanhos:{mapValue:{fields:{PP:{integerValue:'5'}}}}}});
 if(url.endsWith(':beginTransaction'))return Response.json({transaction:'transacao-ficticia'});
 if(url.endsWith(':batchGet')){
   assert.deepEqual(JSON.parse(opts.body),{documents:[ref],transaction:'transacao-ficticia'});
   return Response.json([{found:{name:ref,fields:{tamanhos:{mapValue:{fields:{PP:{integerValue:'5'}}}}}}}]);
 }
 if(url.endsWith(':commit')){
   const b=JSON.parse(opts.body);
   assert.equal(b.transaction,'transacao-ficticia');assert.equal(b.writes.length,1);assert.equal(b.writes[0].update.name,ref);
   assert.deepEqual(b.writes[0].currentDocument,{exists:true});
   assert.deepEqual(b.writes[0].updateMask,{fieldPaths:['tamanhos']});
   return Response.json({});
 }
 if(url.endsWith(':rollback'))return Response.json({});
 throw Error('URL inesperada');
};
assert.throws(()=>buildHomologationFirestore({...env,FIREBASE_PROJECT_ID_HML:'itaenergyfit-9bf92'},{fetchImpl:mock}),/separado/);
assert.throws(()=>buildHomologationFirestore({...env,FIREBASE_CLIENT_EMAIL_HML:'conta@producao.iam.gserviceaccount.com'},{fetchImpl:mock}),/exclusiva/);
assert.throws(()=>createFirestoreRestClient({projectId:env.FIREBASE_PROJECT_ID_HML,origin:'https://wrong.example.test',accessToken:async()=>'não usar',fetchImpl:mock}),/só podem/);
assert.equal(network.length,0);
const db=buildHomologationFirestore(env,{fetchImpl:mock,clock:()=>now}),d=db.collection('produtos').doc('peca');
const first=await Promise.all([d.get(),d.get()]);
assert.equal(exchange,1);
assert.equal(first[0].data().tamanhos.PP,5);
await db.runTransaction(async tx=>{const p=await tx.get(d);tx.update(d,{tamanhos:{PP:p.data().tamanhos.PP-1}});});
assert.equal(exchange,1);
await db.runTransaction(async tx=>{await tx.get(d);});
assert.ok(network.some(u=>u.endsWith(':rollback')));
now+=3541*1000;await d.get();assert.equal(exchange,2);
const fail=createGoogleDatastoreToken({projectId:env.FIREBASE_PROJECT_ID_HML,clientEmail:env.FIREBASE_CLIENT_EMAIL_HML,privateKey:keys.privateKey,clock:()=>now,
 fetchImpl:async()=>Response.json({erro:'resposta privada não pode vazar'},{status:401})});
await assert.rejects(fail,e=>!e.message.includes('resposta privada'));
assert.throws(()=>buildHomologationFirestore({...env,FIREBASE_PROJECT_ID_HML:'itaenergyfit-html-outra'},{fetchImpl:mock}),/separado/);
const h=await worker.fetch(new Request('https://demo.invalid/health'),env);
assert.deepEqual(await h.json(),{ok:true,ambiente:'homologacao',operacional:false,projetoSeparadoConfigurado:true});
for(const p of ['/checkout/preparar','/webhooks/mercado-pago','/embalagens/confirmar']){
 assert.equal((await worker.fetch(new Request('https://demo.invalid'+p,{method:'POST'}),env)).status,503);
}
console.log('OK: projeto oficial vetado, assinatura OAuth e transações conferidas, cache e rotas desligadas por padrão.');
