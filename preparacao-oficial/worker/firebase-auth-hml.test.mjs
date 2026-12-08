import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createHomologationFirebaseAuth,buildHomologationFirebaseAuth} from './firebase-auth-hml.mjs';
import {createGoogleDatastoreToken} from './google-oauth-hml.mjs';

const p='itaenergyfit-html-2098', t=1796300000;
const pair=generateKeyPairSync('rsa',{modulusLength:2048});
const other=generateKeyPairSync('rsa',{modulusLength:2048});
const kid='key1', jwk={...pair.publicKey.export({format:'jwk'}),kid};
const privateKey=other.privateKey.export({format:'pem',type:'pkcs8'});
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const email='teste@example.com';
const claims={aud:p,iss:'https://securetoken.google.com/'+p,sub:'buyer1',iat:t-20,auth_time:t-30,exp:t+300,
 email,email_verified:true,firebase:{sign_in_provider:'password'}};
function token(patch={},signer=pair.privateKey,headerPatch={}){
 const start=b64({kid,alg:'RS256',...headerPatch})+'.'+b64({...claims,...patch});
 return start+'.'+sign('RSA-SHA256',Buffer.from(start),signer).toString('base64url');
}
function setup(){
 const calls=[],state={user:{localId:'buyer1',validSince:String(t-31),email,emailVerified:true},lookupOK:true};
 const options={projectId:p,clientEmail:'auth-hml@'+p+'.iam.gserviceaccount.com',privateKey,clock:()=>t*1000,
  fetchImpl:async (url,init)=>{
   assert.equal(init.redirect,'error');
   calls.push(url.split('/').at(-1));
   if(url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/'))return Response.json({keys:[jwk]},{headers:{'cache-control':'public, max-age=60'}});
   if(url==='https://oauth2.googleapis.com/token'){
    const [h,claim]=init.body.get('assertion').split('.');
    calls.push(JSON.parse(Buffer.from(claim,'base64url')).scope);
    return Response.json({access_token:'example_fixture_token',token_type:'Bearer',expires_in:3600});
   }
   assert.equal(url,'https://identitytoolkit.googleapis.com/v1/projects/'+p+'/accounts:lookup');
   assert.deepEqual(JSON.parse(init.body),{localId:['buyer1']});
   assert.equal(init.headers.Authorization,'Bearer example_fixture_token');
   return Response.json({users:state.user?[state.user]:[]},{status:state.lookupOK?200:503});
  }};
 return {verify:createHomologationFirebaseAuth(options),state,calls,options};
}
test('accepts only after Google key and current user checks, with separate OAuth scopes',async()=>{
 const {verify,calls,options}=setup();
 assert.deepEqual(await verify(token(),true),{uid:'buyer1',aud:p,iss:claims.iss,email,email_verified:true,
  firebase:{sign_in_provider:'password'}});
 assert.equal((await verify(token({email:'different@example.com'}))).email_verified,false);
 assert.deepEqual(calls,['securetoken@system.gserviceaccount.com','token','https://www.googleapis.com/auth/identitytoolkit','accounts:lookup','accounts:lookup']);
 await createGoogleDatastoreToken(options)();
 assert.equal(calls.at(-1),'https://www.googleapis.com/auth/datastore');
});
test('rejects unsupported credentials before account lookup',async()=>{
 const {verify,calls,options}=setup();
 assert.throws(()=>createHomologationFirebaseAuth({...options,projectId:'itaenergyfit-9bf92'}));
 assert.throws(()=>createHomologationFirebaseAuth({...options,clientEmail:'auth@other.iam.gserviceaccount.com'}));
 for(const raw of [token({aud:'itaenergyfit-9bf92'}),token({iss:'https://example.com'}),token({exp:t}),
  token({iat:t+1}),token({sub:'bad/uid'}),token({firebase:{tenant:'wrong',sign_in_provider:'password'}}),
  token({firebase:{sign_in_provider:'anonymous'}}),token({},other.privateKey),token({},pair.privateKey,{kid:'unknown'}),
  token({},pair.privateKey,{alg:'none'}), 'not-a-jwt']){
  await assert.rejects(verify(raw),/Login de homologação inválido ou indisponível/);
 }
 assert.deepEqual(calls,['securetoken@system.gserviceaccount.com']);
});
test('denies disabled, revoked, absent or unavailable accounts',async()=>{
 const {verify,state}=setup();
 const tkn=token(), baseline={...state.user};
 for(const entry of [{...baseline,disabled:true},{...baseline,validSince:String(t-29)},{...baseline,validSince:undefined},
  {...baseline,localId:'other'},null]){
   state.user=entry;
   await assert.rejects(verify(tkn));
 }
 state.user=baseline;
 state.lookupOK=false;
 await assert.rejects(verify(tkn));
});
test('requires a dedicated, same-project account for the Worker login',async()=>{
 const {options}=setup();
 const cfg={FIREBASE_PROJECT_ID_HML:p,FIREBASE_CLIENT_EMAIL_HML:'data@'+p+'.iam.gserviceaccount.com',
  FIREBASE_AUTH_CLIENT_EMAIL_HML:options.clientEmail,FIREBASE_AUTH_PRIVATE_KEY_HML:privateKey};
 const opts={fetchImpl:options.fetchImpl,clock:options.clock};
 assert.throws(()=>buildHomologationFirebaseAuth({...cfg,FIREBASE_CLIENT_EMAIL_HML:options.clientEmail},opts));
 assert.throws(()=>buildHomologationFirebaseAuth({...cfg,FIREBASE_PROJECT_ID_HML:'itaenergyfit-9bf92'},opts));
 assert.equal((await buildHomologationFirebaseAuth(cfg,opts)(token())).uid,'buyer1');
});
test('private diagnostic callback receives only stage and status after a valid signature',async()=>{
 const {options,state}=setup();
 const reports=[];
 const verify=createHomologationFirebaseAuth({...options,report:result=>reports.push(result)});
 await assert.rejects(verify('invalid-signature'));
 assert.deepEqual(reports,[]);
 state.lookupOK=false;
 await assert.rejects(verify(token()),/Login de homologação inválido ou indisponível/);
 assert.deepEqual(reports,[{stage:'conta',status:503}]);
});
