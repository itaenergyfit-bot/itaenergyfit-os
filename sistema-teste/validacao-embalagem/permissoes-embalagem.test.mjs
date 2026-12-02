import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment,assertFails } from '@firebase/rules-unit-testing';
import { doc,getDocFromServer,runTransaction,setDoc,updateDoc } from 'firebase/firestore';
import { ADMIN_EMAIL,preparePacking,confirmPreparedPacking,packingView,userIsAdmin } from './ensaio-embalagem.mjs';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8089')throw Error('Emulador de demonstração obrigatório.');
const extra=fs.readFileSync(new URL('./regras-baixa-isolada.fragment',import.meta.url),'utf8');
const rules="rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { "+extra+" match /pedidosTeste/{id} { allow read: if adminBaixaIsolada(); } } }";
const env=await initializeTestEnvironment({projectId:'demo-ita-embalagem',firestore:{host:'127.0.0.1',port:8089,rules}});
import { bindPackingPanel } from './painel-embalagem.mjs';
const wrap=s=>({exists:s.exists(),data:()=>s.data()});
const bridge=db=>({
 collection:name=>({doc:id=>({ref:doc(db,name,id),get:async()=>wrap(await getDocFromServer(doc(db,name,id)))})}),
 runTransaction:f=>runTransaction(db,t=>f({get:async x=>wrap(await t.get(x.ref)),set:(x,d)=>t.set(x.ref,d),update:(x,d)=>t.update(x.ref,d)}))
});
const id='pedido-simulacao', order={modo:'teste',mp_modo:'teste',mp_status:'approved',mp_payment_id:'12345',status:'Pagamento Aprovado',itens:[{id:'A:PP',qtd:1},{id:'A:PP',qtd:1},{id:'B:M',qtd:1}]};
const adminDoc=env.authenticatedContext('uid-admin',{email:ADMIN_EMAIL,email_verified:true}).firestore();
const admin=bridge(adminDoc);
const other=env.authenticatedContext('uid-outro',{email:'outro@example.test',email_verified:true}).firestore();
const unverified=env.authenticatedContext('uid-nao-verificado',{email:ADMIN_EMAIL,email_verified:false}).firestore();
const publicDb=env.unauthenticatedContext().firestore();
async function putOrder(key,data){await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'pedidosTeste',key),data));}
try{
 assert.equal(userIsAdmin({email:ADMIN_EMAIL,email_verified:true}),true);
 assert.equal(userIsAdmin({email:ADMIN_EMAIL,email_verified:false}),false);
 await putOrder(id,order);
 await putOrder('pendente',{...order,mp_status:'pending'});
 await assert.rejects(preparePacking(admin,'pendente'),/aprovado/);
 for(const outsider of [other,unverified,publicDb]){
   await assertFails(getDocFromServer(doc(outsider,'embalagemPedidosTeste',id)));
   await assertFails(setDoc(doc(outsider,'embalagemMovimentosTeste',id),{pedidoId:id,ambiente:'isolado'}));
   await assertFails(preparePacking(bridge(outsider),id));
 }
 assert.deepEqual(await preparePacking(admin,id),{status:'preparado'});
 assert.deepEqual(await preparePacking(admin,id),{status:'ja-preparado'});
 assert.deepEqual((await packingView(admin,id)).rows.map(x=>x.saldo),[5,4]);
 await assertFails(updateDoc(doc(adminDoc,'embalagemProdutosTeste','fixture_0_'+id),{tamanhos:{PP:0}}));
 await assertFails(updateDoc(doc(adminDoc,'pedidosTeste',id),{embalagemConfirmada:true}));
 await putOrder(id,{...order,itens:[{id:'A:PP',qtd:3}]});
 await assert.rejects(confirmPreparedPacking(admin,id),/itens ou o pagamento mudaram/);
 assert.equal((await packingView(admin,id)).rows[0].saldo,5);
 await putOrder(id,order);
 const result=await Promise.all([confirmPreparedPacking(admin,id),confirmPreparedPacking(admin,id)]);
 assert.deepEqual(result.map(x=>x.status).sort(),['confirmada','ja-confirmada']);
 const view=await packingView(admin,id);
 assert.equal(view.confirmado,true);
 assert.deepEqual(view.rows.map(x=>x.saldo),[3,3]);
 assert.equal((await getDocFromServer(doc(adminDoc,'pedidosTeste',id))).data().embalagemConfirmada,undefined);
 await assertFails(getDocFromServer(doc(other,'embalagemProdutosTeste','fixture_0_'+id)));
 const uiOrder='pedido-para-botoes';
 await putOrder(uiOrder,order);
 const elements=new Map();
 const element=()=>({textContent:'',disabled:false,value:'',children:[],events:{},addEventListener(n,f){this.events[n]=f;},appendChild(e){this.children.push(e);},replaceChildren(){this.children=[];}});
 for(const name of ['real-order','preparar-ensaio','confirmar-ensaio','ensaio-aviso','ensaio-saldos'])elements.set('ita-pack-'+name,element());
 const by=n=>elements.get('ita-pack-'+n);
 globalThis.MutationObserver=class{observe(){}};
 bindPackingPanel({doc:{getElementById:id=>elements.get(id),createElement:element},auth:{currentUser:{getIdTokenResult:async()=>({claims:{email:ADMIN_EMAIL,email_verified:true}})}},db:admin});
 const pick=by('real-order'),prep=by('preparar-ensaio'),confirm=by('confirmar-ensaio');
 pick.value=uiOrder;
 await pick.events.change();
 assert.equal(prep.disabled,false);
 assert.equal(confirm.disabled,true);
 await prep.events.click();
 assert.match(by('ensaio-saldos').children[0].textContent,/saldo atual: 5/);
 assert.equal(confirm.disabled,false);
 await confirm.events.click();
 assert.match(by('ensaio-saldos').children[0].textContent,/saldo atual: 3/);
 await confirm.events.click();
 assert.match(by('ensaio-aviso').textContent,/saldo não mudou/);
 assert.match(by('ensaio-saldos').children[0].textContent,/saldo atual: 3/);
 console.log('OK: botões de preparar, confirmar e repetir integrados ao emulador.');
 console.log('OK: admin verificado; público, outro usuário e e-mail não verificado bloqueados; pedido existente reaproveitado; baixa única; pedido original não alterado.');
}finally{await env.cleanup();}
