// Loopback-only integration stack. Intentionally refuses live Firebase projects.
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {createFirestoreRestForDemo} from './firestore-rest-demo.mjs';
import {getFirestore} from 'firebase-admin/firestore';
import {createOfficialApi} from '../checkout/api-oficial.mjs';
import {buildOfficialQuote} from '../checkout/cotacao-oficial.mjs';
import {buildShippingAdapter} from '../checkout/frete-oficial.mjs';
import {createAdmissionControl} from '../checkout/limites-oficiais.mjs';

export const PROJECT='demo-ita-homologacao';
export const ORIGIN='https://loja.demo.invalid';
export const OPERATOR={uid:'admin-homolog',email:'admin@demo.invalid',password:'senha-emulador-nao-usar'};
export const HOOK_SECRET='segredo-webhook-somente-para-emulador';
const NETWORK_SECRET='segredo-de-rede-somente-para-emulador';
export function assertLocalEmulators(){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8092'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9092')throw Error('Este ambiente só executa nos emuladores locais (projeto demo).');
}
export async function startStage({clock=Date.now,freteConectado=false,firestoreRest=false}={}){
 assertLocalEmulators();
 const app=initializeApp({projectId:PROJECT},'ita-homologacao');
 const auth=getAuth(app),db=getFirestore(app),network=new WeakMap(),payments=new Map(),preferences=new Map();
 const backend=firestoreRest?createFirestoreRestForDemo({projectId:PROJECT,host:process.env.FIRESTORE_EMULATOR_HOST}):db;
 let requests=0;
 const sim={
  async createPreference({reference,amountCents}){
   requests++;
   const id='preferencia_'+requests;
   preferences.set(reference,{id,amountCents});
   return {id,url:'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id='+id};
  },
  async getPayment(id){return payments.get(id)?.payment;},
  async getMerchantOrder(id){return [...payments.values()].find(row=>String(row.order.id)===id)?.order;},
  async verifyClosedUnpaid(){return {reviewComplete:false};}
 };
 const shipping=buildShippingAdapter(freteConectado?{}:{fetchImpl:async(_,opts)=>{
  const b=JSON.parse(opts.body);
  if(b.length!==35||b.width!==25||b.height!==5||b.weight!==0.7||b.quantity!==1)throw Error('Medidas da compra fictícia divergentes.');
  return Response.json({options:[{id:2,price:12.16,name:'SEDEX'}]});
 }});
 const handler=createOfficialApi({enabled:true,db:backend,projectId:PROJECT,allowedOrigins:[ORIGIN],
  merchantEmail:OPERATOR.email,operatorUids:[OPERATOR.uid],webhookSecret:HOOK_SECRET,clock,
  collectorId:'501',provider:sim,verifyIdToken:(token,checkRevoked)=>auth.verifyIdToken(token,checkRevoked),
  admit:createAdmissionControl({db:backend,readTrustedEdgeKey:req=>network.get(req),secret:NETWORK_SECRET,clock}),
  quoteOfficial:buildOfficialQuote({db:backend,quoteShipping:shipping})
 });
 const server=createServer(async(req,res)=>{
  try{
   // Client address comes from the socket, not forwarding headers.
   if(!req.url?.startsWith('/')||req.url.startsWith('//')){res.writeHead(400).end();return;}
   const input=new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers,
    ...(['GET','HEAD'].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:'half'})});
   network.set(input,req.socket.remoteAddress);
   const response=await handler(input);
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }catch{if(!res.headersSent)res.writeHead(500);res.end();}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return {auth,db,url:'http://127.0.0.1:'+server.address().port,
  createdCount:()=>requests,
  registeredAmount:ref=>preferences.get(ref)?.amountCents,
  setPayment(ref,{id,status,refund=0}){
   const saved=preferences.get(ref);if(!saved)throw Error('Preferência fictícia ausente.');
   const oid=Number(id)+100000;
   payments.set(id,{payment:{id,order:{id:oid},external_reference:ref,live_mode:true,collector_id:501,
    currency_id:'BRL',transaction_amount:saved.amountCents/100,transaction_amount_refunded:refund,status},
    order:{id:oid,preference_id:saved.id,external_reference:ref,payments:[{id}]}});
  },
  async close(){await new Promise(resolve=>server.close(resolve));await db.terminate();await deleteApp(app);}
 };
}
