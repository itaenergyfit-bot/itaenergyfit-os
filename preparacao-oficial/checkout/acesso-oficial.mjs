import {normalizeOrderItems} from '../estoque/estoque-oficial.mjs';
const UID=/^[A-Za-z0-9_-]{1,120}$/;
const KEY=/^[a-zA-Z0-9_-]{20,100}$/;
const BEARER=/^Bearer ([A-Za-z0-9_.-]{20,8192})$/;
const SOURCE='checkout-oficial-v1';
const DRAFT_KEYS=new Set(['cliente','whatsapp','cep','endereco','cupom','itens','freteId']);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const denied=()=>fail('nao-autorizado','Operação não autorizada.');
const text=(s,min,max)=>{if(typeof s!=='string'||s.trim().length<min||s.trim().length>max||/[\u0000-\u001f\u007f]/.test(s))fail('pedido-invalido','Dados do pedido inválidos.');return s.trim();};
const alias=(id)=>'ITA-'+id.slice(0,10).toUpperCase();
async function digest(value){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
function cleanDraft(d){
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!DRAFT_KEYS.has(k)))
    fail('pedido-invalido','Envie apenas dados de contato, itens e a opção de frete.');
  const cliente=text(d.cliente,3,119),endereco=text(d.endereco,8,399),freteId=text(d.freteId,1,220);
  if(typeof d.whatsapp!=='string'||!/^\d{10,11}$/.test(d.whatsapp)||typeof d.cep!=='string'||!/^\d{8}$/.test(d.cep))
    fail('pedido-invalido','WhatsApp ou CEP inválidos.');
  const cupom=text(d.cupom??'',0,24).toUpperCase();
  if(cupom&&!/^[A-Z0-9_-]{3,24}$/.test(cupom))fail('pedido-invalido','Formato de cupom inválido.');
  if(!Array.isArray(d.itens)||d.itens.some(x=>!x||Object.keys(x).some(k=>!['id','qtd'].includes(k))))fail('pedido-invalido','Itens inválidos.');
  const itens=normalizeOrderItems(d.itens).map(x=>({id:x.produtoId+':'+x.tamanho,qtd:x.qtd}));
  return {cliente,endereco,whatsapp:d.whatsapp,cep:d.cep,cupom,itens,frete:{id:freteId}};
}
export function createOrderAccess({db,verifyIdToken,operatorUids,merchantEmail,projectId,clock=Date.now}={}){
  if(!db||typeof verifyIdToken!=='function'||!UID.test(projectId??'')||!Array.isArray(operatorUids)||!operatorUids.length||operatorUids.some(x=>typeof x!=='string'||!UID.test(x))||
     typeof merchantEmail!=='string'||!merchantEmail.includes('@'))throw Error('Configure a verificação oficial do Firebase e os operadores.');
  const operators=new Set(operatorUids);
  const trustedBuyer=new WeakSet(),trustedOperator=new WeakSet();
  const order=id=>db.collection('pedidos').doc(id);
  async function authenticate(request){
    const match=BEARER.exec(request.headers.get('Authorization')??'');
    if(!match)denied();
    let c;try{c=await verifyIdToken(match[1],true);}catch{denied();}
    if(!c||typeof c.uid!=='string'||!UID.test(c.uid)||c.aud!==projectId||c.iss!=='https://securetoken.google.com/'+projectId||!c.firebase?.sign_in_provider)denied();
    const actor=Object.freeze({uid:c.uid});
    trustedBuyer.add(actor);
    if(c.email_verified===true&&c.email===merchantEmail&&c.firebase.sign_in_provider!=='anonymous'&&operators.has(c.uid))trustedOperator.add(actor);
    return actor;
  }
  async function stageDraft(actor,requestKey,draft){
    if(!trustedBuyer.has(actor))denied();
    if(typeof requestKey!=='string'||!KEY.test(requestKey))fail('pedido-invalido','Identificador da tentativa inválido.');
    const data=cleanDraft(draft);
    const id='ord_'+await digest(JSON.stringify([actor.uid,requestKey]));
    const hash=await digest(JSON.stringify(data));
    const r=order(id),time=clock();
    return db.runTransaction(async tx=>{
      const snap=await tx.get(r);
      if(snap.exists){
        const o=snap.data();
        if(o.origem!==SOURCE||o.compradorUid!==actor.uid||o.tentativaHash!==hash)fail('pedido-inconsistente','Já existe um pedido diferente para esta tentativa.');
        return {pedidoId:id,numero:o.numero};
      }
      tx.create(r,{...data,numero:alias(id.slice(4)),origem:SOURCE,compradorUid:actor.uid,tentativaHash:hash,modo:'producao',status:'Aguardando Pagamento',criado:time});
      return {pedidoId:id,numero:alias(id.slice(4))};
    });
  }
  async function authorizeBuyer(actor,id){
    if(!trustedBuyer.has(actor)||typeof id!=='string'||!/^ord_[a-f0-9]{64}$/.test(id))return false;
    const snap=await order(id).get();
    return snap.exists&&snap.data().origem===SOURCE&&snap.data().modo==='producao'&&snap.data().compradorUid===actor.uid;
  }
  const authorizeOperator=async actor=>trustedOperator.has(actor)?actor:null;
  return Object.freeze({authenticate,stageDraft,authorizeBuyer,authorizeOperator});
}
